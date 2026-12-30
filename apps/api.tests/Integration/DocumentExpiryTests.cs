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

    private async Task<HttpResponseMessage> SaveAsync(int id, string token, string type, string? issue, string? expiry, string? number = null, params (string Name, byte[] Content)[] files)
    {
        var form = new MultipartFormDataContent();
        if (number is not null) form.Add(new StringContent(number), "number");
        if (issue is not null) form.Add(new StringContent(issue), "issueDate");
        if (expiry is not null) form.Add(new StringContent(expiry), "expiryDate");
        foreach (var (name, content) in files) form.Add(new ByteArrayContent(content), "files", name);
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/workers/{id}/documents/{type}") { Content = form };
        request.Headers.Authorization = new("Bearer", token);
        return await api.Client.SendAsync(request);
    }

    private static readonly byte[] Pdf = "%PDF-1.4 sample"u8.ToArray();

    private async Task<JsonElement> DocumentAsync(int id, string token, string type) =>
        (await TestWorkers.ReadJsonAsync(await api.GetAsync($"/api/workers/{id}/documents", token))).EnumerateArray().Single(d => d.GetProperty("type").GetString() == type);

    private async Task<bool> NeedsAttentionAsync(int id, string token) =>
        (await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/workers/documents-attention", token))).EnumerateArray().Any(e => e.GetInt32() == id);

    [Fact]
    public async Task ARenewal_MakesTheNewCopyCurrent_AndKeepsTheOldOne()
    {
        var token = await TokenAsync(Roles.HR);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString);
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(worker.Id, token, "EmiratesId", D(-700), D(10), "784-1", ("front.pdf", Pdf), ("back.pdf", Pdf))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(worker.Id, token, "EmiratesId", D(-1), D(700), "784-1", ("new.pdf", Pdf))).StatusCode);
        // Changing only the dates leaves the copy where it is.
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(worker.Id, token, "EmiratesId", D(-1), D(701), "784-1")).StatusCode);

        var document = await DocumentAsync(worker.Id, token, "EmiratesId");
        Assert.Equal(D(701), document.GetProperty("expiryDate").GetString());
        var current = Assert.Single(document.GetProperty("files").EnumerateArray());
        Assert.Equal("new.pdf", current.GetProperty("fileName").GetString());
        Assert.Equal(2, document.GetProperty("previous").GetArrayLength());

        var download = await api.GetAsync($"/api/workers/{worker.Id}/documents/files/{current.GetProperty("id").GetInt32()}", token);
        Assert.Equal("application/pdf", download.Content.Headers.ContentType!.MediaType);
        Assert.Equal(Pdf, await download.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task ACopyUploadedByMistake_CanBeRemoved_AndOnlyFromItsOwnWorker()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString);
        var other = await TestWorkers.CreateAsync(api.ConnectionString);
        await SaveAsync(worker.Id, token, "Passport", null, null, "N1", ("p.pdf", Pdf));
        var id = (await DocumentAsync(worker.Id, token, "Passport")).GetProperty("files")[0].GetProperty("id").GetInt32();

        Assert.Equal(HttpStatusCode.NotFound, (await api.GetAsync($"/api/workers/{other.Id}/documents/files/{id}", token)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await api.SendAsync(HttpMethod.Delete, $"/api/workers/{other.Id}/documents/files/{id}", null, token)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await api.SendAsync(HttpMethod.Delete, $"/api/workers/{worker.Id}/documents/files/{id}", null, token)).StatusCode);
        Assert.Equal(0, (await DocumentAsync(worker.Id, token, "Passport")).GetProperty("files").GetArrayLength());
    }

    [Fact]
    public async Task OtherKindsOfFileAreRefused_AndNothingIsChanged()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString);
        var refused = await SaveAsync(worker.Id, token, "Visa", null, D(5), null, ("visa.pdf", "not a pdf"u8.ToArray()));
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal(JsonValueKind.Null, (await DocumentAsync(worker.Id, token, "Visa")).GetProperty("expiryDate").ValueKind);
    }

    [Fact]
    public async Task SomeoneWithAllFourCopiesAndNothingDue_NeedsNoAttention()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString);
        foreach (var type in new[] { "Passport", "Visa", "EmiratesId" }) await SaveAsync(worker.Id, token, type, null, D(400), null, ("c.pdf", Pdf));
        Assert.True(await NeedsAttentionAsync(worker.Id, token));
        await SaveAsync(worker.Id, token, "LabourCard", null, D(400), "10", ("c.pdf", Pdf));
        Assert.False(await NeedsAttentionAsync(worker.Id, token));
    }

    [Fact]
    public async Task DocumentsInsideAMonthOrExpired_AreListedSoonestFirst()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString, fullName: "Document Holder");
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(worker.Id, token, "EmiratesId", D(-700), D(30))).StatusCode);
        await SaveAsync(worker.Id, token, "Passport", null, D(31));
        await SaveAsync(worker.Id, token, "Visa", D(-800), D(-2));
        await SaveAsync(worker.Id, token, "LabourCard", null, D(4), "555");

        var list = await TestWorkers.ReadJsonAsync(await api.GetAsync("/api/workers/expiring-documents", token));
        var mine = list.EnumerateArray().Where(d => d.GetProperty("workerId").GetInt32() == worker.Id)
            .Select(d => (d.GetProperty("document").GetString(), d.GetProperty("daysLeft").GetInt32())).ToList();
        Assert.Equal([("Visa", -2), ("Labour card", 4), ("Emirates ID", 30)], mine);
    }

    [Fact]
    public async Task AnExpiryBeforeItsIssueDate_OrAMistypedYear_IsRefused()
    {
        var token = await TokenAsync(Roles.Manager);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString);
        var refused = await SaveAsync(worker.Id, token, "Visa", D(0), D(-1));
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.True((await TestWorkers.ReadJsonAsync(refused)).GetProperty("errors").TryGetProperty("expiryDate", out _));
        Assert.Equal(HttpStatusCode.BadRequest, (await SaveAsync(worker.Id, token, "Passport", null, "0027-01-01")).StatusCode);
    }

    [Fact]
    public async Task TheListIsForThoseWhoKeepTheRecords()
    {
        var token = await TokenAsync(Roles.Supervisor);
        var worker = await TestWorkers.CreateAsync(api.ConnectionString);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/workers/expiring-documents", token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync($"/api/workers/{worker.Id}/documents", token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SaveAsync(worker.Id, token, "Visa", null, D(5))).StatusCode);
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
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(worker.Id, token, "Visa", null, "2040-03-31")).StatusCode);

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
