using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Services;
using HrPayroll.Api.Services.Push;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>Emirates ID, passport and visa dates, the list of what is running out, and the phone reminders.</summary>
public class DocumentExpiryTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly DateOnly Today = DocumentExpiryService.Today(TimeProvider.System);
    private static string D(int days) => Today.AddDays(days).ToString("yyyy-MM-dd");

    private async Task<string> TokenAsync(string role) => (await TestWorkers.SignInAsync(api, role)).Token;

    private async Task<HttpResponseMessage> SaveAsync(int id, string token, object documents)
    {
        var worker = await (await api.GetAsync($"/api/workers/{id}", token)).Content.ReadFromJsonAsync<Dictionary<string, object?>>();
        foreach (var p in documents.GetType().GetProperties()) worker![p.Name] = p.GetValue(documents);
        return await api.SendAsync(HttpMethod.Put, $"/api/workers/{id}", worker, token);
    }

    [Fact]
    public async Task DocumentsInsideAMonthOrExpired_AreListedSoonestFirst()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString, fullName: "Document Holder");
        var saved = await SaveAsync(worker.Id, token, new { emiratesIdIssue = D(-700), emiratesIdExpiry = D(30), passportExpiry = D(31), visaIssue = D(-800), visaExpiry = D(-2) });
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);

        var list = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/workers/expiring-documents", token));
        var mine = list.EnumerateArray().Where(d => d.GetProperty("workerId").GetInt32() == worker.Id)
            .Select(d => (d.GetProperty("document").GetString(), d.GetProperty("daysLeft").GetInt32())).ToList();
        Assert.Equal([("Visa", -2), ("Emirates ID", 30)], mine);
    }

    [Fact]
    public async Task AnExpiryBeforeItsIssueDate_OrAMistypedYear_IsRefused()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString);
        var refused = await SaveAsync(worker.Id, token, new { visaIssue = D(0), visaExpiry = D(-1), passportExpiry = "0027-01-01" });
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        var errors = (await TestWorkers.ReadJsonAsync(refused)).GetProperty("errors");
        Assert.True(errors.TryGetProperty("visaExpiry", out _));
        Assert.True(errors.TryGetProperty("passportExpiry", out _));
    }

    [Fact]
    public async Task TheListIsForThoseWhoKeepTheRecords()
    {
        var response = await api.GetAsync("/api/workers/expiring-documents", await TokenAsync(Roles.Supervisor));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData(30, true)]
    [InlineData(29, false)]
    [InlineData(7, true)]
    [InlineData(0, true)]
    [InlineData(-6, false)]
    [InlineData(-7, true)]
    public void RemindersFallOnSetDays(int daysLeft, bool due) =>
        Assert.Equal(due, DocumentReminders.IsDue(Today.AddDays(daysLeft), Today.AddDays(-1), Today));

    [Fact]
    public void ADayTheSiteWasDown_IsCaughtUp() => Assert.True(DocumentReminders.IsDue(Today.AddDays(29), Today.AddDays(-2), Today));

    private sealed class Sent : IPushNotifier
    {
        public List<(string Key, PushMessage Message)> Messages { get; } = [];
        public Task NotifyPermissionAsync(string key, PushMessage message, int? exceptUserId = null, CancellationToken ct = default, string? unlessHolding = null)
        {
            Messages.Add((key, message));
            return Task.CompletedTask;
        }
        public Task NotifyUserAsync(int userId, PushMessage message, CancellationToken ct = default) => Task.CompletedTask;
        public Task NotifyUsernameAsync(string username, PushMessage message, CancellationToken ct = default) => Task.CompletedTask;
    }

    private sealed class At(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    [Fact]
    public async Task APhoneReminderGoesOnceADay_AfterEightInTheMorning()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString, fullName: "Visa Holder");
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(worker.Id, token, new { visaExpiry = "2040-03-31" })).StatusCode);

        var sent = new Sent();
        async Task TickAsync(string utc)
        {
            var time = new At(DateTimeOffset.Parse(utc));
            var services = new ServiceCollection().AddSingleton<IPushNotifier>(sent).AddSingleton<TimeProvider>(time);
            services.AddDbContext<HrPayroll.Api.Data.AppDbContext>(o => Microsoft.EntityFrameworkCore.SqlServerDbContextOptionsExtensions.UseSqlServer(o, api.ConnectionString));
            await using var provider = services.AddScoped<DocumentExpiryService>().BuildServiceProvider();
            await new DocumentReminders(provider.GetRequiredService<IServiceScopeFactory>(), time, new ConfigurationBuilder().Build(), NullLogger<DocumentReminders>.Instance)
                .TickAsync(CancellationToken.None);
        }

        await TickAsync("2040-03-01T03:00:00Z"); // 7 in the morning in the UAE: too early
        Assert.Empty(sent.Messages);
        await TickAsync("2040-03-01T05:00:00Z"); // 30 days before
        await TickAsync("2040-03-01T09:00:00Z");
        var (key, message) = Assert.Single(sent.Messages, m => m.Message.Body.Contains("expire"));
        Assert.Equal(Permissions.Workers.Edit, key);
        Assert.Equal("/today", message.Url);
    }
}
