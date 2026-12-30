using System.Net;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Services.Finance;
using HrPayroll.Api.Services.Push;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace HrPayroll.Api.Tests.Integration;

public class FinanceReminderTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly DateOnly Today = new(2040, 3, 1);

    [Theory]
    [InlineData(5, true)]
    [InlineData(4, false)]
    [InlineData(0, true)]
    [InlineData(-7, true)]
    [InlineData(-3, false)]
    public void RemindersFallOnSetDays(int daysLeft, bool due) =>
        Assert.Equal(due, FinanceReminders.IsDue(Today.AddDays(daysLeft), Today.AddDays(-1), Today, [5, 0], weekly: true));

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
    public async Task ChequesAreAnnouncedOnceADay_ToFundFiveDaysBefore_AndToDepositOnTheirDate()
    {
        var token = (await TestWorkers.SignInAsync(api, Roles.Manager)).Token;
        var account = await TestFinance.AddAccountAsync(api.ConnectionString, opening: 10_000m, openingDate: new(2030, 1, 1));
        async Task AddAsync(string direction, string serial, string party, string due) =>
            Assert.Equal(HttpStatusCode.Created, (await api.SendAsync(HttpMethod.Post, "/api/finance/cheques",
                new { direction, serial, amount = 150m, partyName = party, issueDate = "2030-02-01", dueDate = due, accountId = account.Id }, token)).StatusCode);
        await AddAsync("Issued", "R-1", "Landlord", "2040-03-06");
        await AddAsync("Received", "R-2", "Builder", "2040-03-01");

        var sent = new Sent();
        async Task TickAsync(string utc)
        {
            var time = new At(DateTimeOffset.Parse(utc));
            var services = new ServiceCollection().AddSingleton<IPushNotifier>(sent);
            services.AddDbContext<HrPayroll.Api.Data.AppDbContext>(o => o.UseSqlServer(api.ConnectionString));
            await using var provider = services.BuildServiceProvider();
            await new FinanceReminders(provider.GetRequiredService<IServiceScopeFactory>(), time, new ConfigurationBuilder().Build(), NullLogger<FinanceReminders>.Instance)
                .TickAsync(CancellationToken.None);
        }

        await TickAsync("2040-03-01T03:00:00Z"); // 7 in the morning in the UAE: too early
        Assert.Empty(sent.Messages);
        await TickAsync("2040-03-01T05:00:00Z");
        await TickAsync("2040-03-01T09:00:00Z");

        Assert.Equal(2, sent.Messages.Count);
        Assert.All(sent.Messages, m => Assert.Equal(Permissions.Finance.ChequesView, m.Key));
        Assert.Contains(sent.Messages, m => m.Message.Body == $"AED 150.00 to Landlord from {account.Name} is due in 5 days. Keep funds in the bank.");
        Assert.Contains(sent.Messages, m => m.Message.Body == "AED 150.00 from Builder, dated 1 Mar.");
    }
}
