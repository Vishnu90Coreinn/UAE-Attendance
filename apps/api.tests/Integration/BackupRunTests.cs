using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services;
using HrPayroll.Api.Tests.Helpers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace HrPayroll.Api.Tests.Integration;

/// <summary>
/// Stands in for SQL Server, which in CI cannot write where the tests can read. The real BACKUP DATABASE command was
/// tried by hand against a SQL Server sharing the folder.
/// </summary>
public sealed class BackupRunFixture : ApiFixture
{
    public string Folder { get; } = Path.Combine(Path.GetTempPath(), $"backup-run-{Guid.NewGuid():N}");
    public string Receipts { get; } = Path.Combine(Path.GetTempPath(), $"backup-receipts-{Guid.NewGuid():N}");

    protected override IReadOnlyDictionary<string, string?> ExtraConfig => new Dictionary<string, string?>
    {
        ["Backups:Path"] = Folder, ["Finance:ReceiptsPath"] = Receipts, ["Backups:Scheduler"] = "false",
    };

    protected override void ConfigureTestServices(IServiceCollection services) => services.AddSingleton<IDatabaseBackup, FakeDatabaseBackup>();

    private sealed class FakeDatabaseBackup : IDatabaseBackup
    {
        public async Task<bool> WriteAsync(string path, CancellationToken ct)
        {
            await File.WriteAllTextAsync(path, "database", ct);
            return true;
        }
    }
}

public class BackupRunTests(BackupRunFixture api) : IClassFixture<BackupRunFixture>
{
    private async Task<string> AdminAsync()
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Administrator);
        return await TestUsers.LoginAsync(api.Client, user.Username);
    }

    private BackupRunner Runner => api.Services.GetRequiredService<BackupRunner>();

    private void Receipt()
    {
        Directory.CreateDirectory(api.Receipts);
        File.WriteAllText(Path.Combine(api.Receipts, "a.pdf"), "receipt");
    }

    private async Task<string> RunAsync(string token, string contents)
    {
        var response = await api.SendAsync(HttpMethod.Post, "/api/backups/run", new { contents }, token);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        await Runner.Completion;
        Assert.Null(Runner.Latest!.Error);
        return Runner.Latest.FileName!;
    }

    private string[] Entries(string name)
    {
        using var zip = ZipFile.OpenRead(Path.Combine(api.Folder, name));
        return zip.Entries.Select(e => e.FullName).Order().ToArray();
    }

    [Theory]
    [InlineData("Full", new[] { "database/HrPayroll.bak", "receipts/a.pdf" })]
    [InlineData("Database", new[] { "database/HrPayroll.bak" })]
    [InlineData("Files", new[] { "receipts/a.pdf" })]
    public async Task ABackupHoldsWhatWasAskedFor_WithItsChecksum_AndLeavesNothingElse(string contents, string[] expected)
    {
        Receipt();
        var name = await RunAsync(await AdminAsync(), contents);

        Assert.Contains($"_manual_{contents.ToLowerInvariant()}_", name);
        Assert.Equal(expected, Entries(name));
        var checksum = File.ReadAllText(Path.Combine(api.Folder, name + ".sha256")).Split(' ')[0];
        Assert.Equal(Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(Path.Combine(api.Folder, name)))).ToLowerInvariant(), checksum);
        Assert.Empty(Directory.GetFiles(api.Folder, "*.tmp"));
        Assert.Empty(Directory.GetFiles(api.Folder, "*.partial"));
    }

    [Theory]
    [InlineData(Roles.HR)]
    [InlineData(Roles.Supervisor)]
    public async Task OtherRolesNeitherStartNorSchedule(string role)
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: role);
        var token = await TestUsers.LoginAsync(api.Client, user.Username);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Post, "/api/backups/run", new { contents = "Full" }, token)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Put, "/api/backups/settings", Settings(), token)).StatusCode);
    }

    [Fact]
    public async Task AManagerStartsABackup_ButCannotChangeTheSchedule()
    {
        var user = await TestUsers.CreateAsync(api.ConnectionString, role: Roles.Manager);
        var token = await TestUsers.LoginAsync(api.Client, user.Username);
        await RunAsync(token, "Database");
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Put, "/api/backups/settings", Settings(), token)).StatusCode);
    }

    [Fact]
    public async Task TwoBackupsInTheSameSecond_BothSucceed()
    {
        var token = await AdminAsync();

        var first = await RunAsync(token, "Database");
        var second = await RunAsync(token, "Database");
        var third = await RunAsync(token, "Database");

        Assert.Equal(3, new[] { first, second, third }.Distinct().Count());
        Assert.All(new[] { first, second, third }, name => Assert.True(File.Exists(Path.Combine(api.Folder, name))));
    }

    private static object Settings(string? folder = null, int keep = 5, string time = "02:00") =>
        new { folder, scheduleEnabled = true, frequency = "Daily", dayOfWeek = 0, time, contents = "Full", keep };

    [Fact]
    public async Task WithNothingSaved_ItIsDailyAtTwo_BothTogether_KeepingFive()
    {
        await using (var db = TestUsers.NewContext(api.ConnectionString)) await db.BackupSettings.ExecuteDeleteAsync();
        var list = await (await api.GetAsync("/api/backups", await AdminAsync())).Content.ReadFromJsonAsync<JsonElement>();
        var s = list.GetProperty("settings");
        Assert.True(s.GetProperty("scheduleEnabled").GetBoolean());
        Assert.Equal(("Daily", "02:00", "Full", 5), (s.GetProperty("frequency").GetString(), s.GetProperty("time").GetString(), s.GetProperty("contents").GetString(), s.GetProperty("keep").GetInt32()));
    }

    [Theory]
    [InlineData("relative/folder")]
    [InlineData(@"\\server\share")]
    [InlineData("/")]
    public async Task AFolderThatCannotBeUsedIsRefused(string folder)
    {
        var response = await api.SendAsync(HttpMethod.Put, "/api/backups/settings", Settings(folder), await AdminAsync());
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("folder", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task AChosenFolderIsUsed_ButNeverOneInsideTheReceipts()
    {
        var token = await AdminAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await api.SendAsync(HttpMethod.Put, "/api/backups/settings", Settings(Path.Combine(api.Receipts, "b")), token)).StatusCode);
        var chosen = api.Folder + "-chosen";
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, "/api/backups/settings", Settings(chosen), token)).StatusCode);
        var response = await api.SendAsync(HttpMethod.Post, "/api/backups/run", new { contents = "Database" }, token);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        await Runner.Completion;
        Assert.True(File.Exists(Path.Combine(chosen, Runner.Latest!.FileName!)));
        Assert.Equal(HttpStatusCode.OK, (await api.SendAsync(HttpMethod.Put, "/api/backups/settings", Settings(), token)).StatusCode);
    }

    [Fact]
    public void TheScheduleIsReadInUaeTime()
    {
        var daily = new BackupSettings();   // 02:00 UAE is 22:00 UTC the day before
        var now = new DateTime(2026, 12, 27, 23, 0, 0, DateTimeKind.Utc);
        Assert.Equal(new DateTime(2026, 12, 27, 22, 0, 0, DateTimeKind.Utc), BackupScheduler.LatestDue(daily, now));
        Assert.Equal(new DateTime(2026, 12, 26, 22, 0, 0, DateTimeKind.Utc), BackupScheduler.LatestDue(daily, now.AddHours(-2)));
        var weekly = new BackupSettings { Frequency = "Weekly", DayOfWeek = (int)DayOfWeek.Friday };   // Friday 25 December 2026
        Assert.Equal(new DateTime(2026, 12, 24, 22, 0, 0, DateTimeKind.Utc), BackupScheduler.LatestDue(weekly, now));
        Assert.Equal(new DateTime(2026, 12, 31, 22, 0, 0, DateTimeKind.Utc), BackupScheduler.NextDue(weekly, now));
    }

    [Fact]
    public async Task AMissedBackupIsMadeUpOnce_AndOnlyOldAutomaticOnesAreRemoved()
    {
        Receipt();
        var token = await AdminAsync();
        var scheduler = api.Services.GetRequiredService<BackupScheduler>();
        await api.SendAsync(HttpMethod.Put, "/api/backups/settings", Settings(keep: 2), token);
        Directory.CreateDirectory(api.Folder);
        var old = Enumerable.Range(1, 3).Select(d => Path.Combine(api.Folder, $"{Runner.Prefix(true)}full_2020-01-0{d}_020000.zip")).ToArray();
        foreach (var path in old) File.WriteAllText(path, "old");
        var manual = await RunAsync(token, "Database");
        var other = Path.Combine(api.Folder, "someone-elses.zip");
        File.WriteAllText(other, "x");
        string[] Automatic() => Directory.GetFiles(api.Folder, $"{Runner.Prefix(true)}*.zip");

        // Nothing is due just after saving.
        await scheduler.TickAsync(default);
        Assert.Equal(3, Automatic().Length);

        await using (var db = TestUsers.NewContext(api.ConnectionString))
            await db.BackupSettings.ExecuteUpdateAsync(s => s.SetProperty(x => x.ScheduledThroughUtc, DateTime.UtcNow.AddDays(-3)));
        await scheduler.TickAsync(default);
        await scheduler.TickAsync(default);

        Assert.Equal(2, Automatic().Length);          // the new one and the newest old one
        Assert.Contains(old[2], Automatic());
        Assert.True(File.Exists(Path.Combine(api.Folder, manual)));
        Assert.True(File.Exists(other));
        await using var check = TestUsers.NewContext(api.ConnectionString);
        var saved = await check.BackupSettings.SingleAsync();
        Assert.Null(saved.LastRunError);
        Assert.Contains("_auto_full_", saved.LastRunFile);
    }
}
