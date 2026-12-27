using System.Text.RegularExpressions;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>
/// Makes the scheduled backup. It looks once a minute, so a time that passed while the site was asleep or stopped is
/// made up as soon as it is awake again, once however many were missed.
/// </summary>
public sealed class BackupScheduler(IServiceScopeFactory scopes, BackupStore store, BackupRunner runner, TimeProvider time,
    IConfiguration configuration, ILogger<BackupScheduler> logger) : BackgroundService
{
    private static readonly TimeSpan Uae = TimeSpan.FromHours(4);

    /// <summary>The latest scheduled moment that is not after <paramref name="now"/>.</summary>
    public static DateTime LatestDue(BackupSettings s, DateTime now)
    {
        var local = now + Uae;
        var due = local.Date + s.Time.ToTimeSpan();
        if (s.Frequency == BackupFrequencies.Weekly) due = due.AddDays(-(((int)local.DayOfWeek - s.DayOfWeek + 7) % 7));
        if (due > local) due = due.AddDays(s.Frequency == BackupFrequencies.Weekly ? -7 : -1);
        return DateTime.SpecifyKind(due - Uae, DateTimeKind.Utc);
    }

    public static DateTime NextDue(BackupSettings s, DateTime now) => LatestDue(s, now).AddDays(s.Frequency == BackupFrequencies.Weekly ? 7 : 1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("Backups:Scheduler", true)) return;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await TickAsync(stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "The scheduled backup could not be looked at");
            }
        }
    }

    /// <summary>Runs the backup if one is due, and waits for it.</summary>
    public async Task TickAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if ((await db.Database.GetPendingMigrationsAsync(ct)).Any()) return;
        var settings = await db.BackupSettings.SingleOrDefaultAsync(s => s.Id == BackupSettings.SingletonId, ct);
        var now = time.GetUtcNow().UtcDateTime;
        if (settings is null) db.BackupSettings.Add(settings = new BackupSettings { Id = BackupSettings.SingletonId });
        // The first look only marks the place, so installing this does not start a backup at whatever hour it is.
        if (settings.ScheduledThroughUtc is not { } through)
        {
            settings.ScheduledThroughUtc = now;
            await db.SaveChangesAsync(ct);
            return;
        }
        var due = LatestDue(settings, now);
        if (!settings.ScheduleEnabled || through >= due) return;

        var folder = store.FolderOf(settings);
        if (!runner.Start(folder, settings.Contents, "scheduler", scheduled: true)) return;   // one by hand is running; look again
        await runner.Completion.WaitAsync(ct);
        var run = runner.Latest!;

        // Read again: an Administrator may have saved new settings while it ran.
        await db.Entry(settings).ReloadAsync(ct);
        settings.ScheduledThroughUtc = settings.ScheduledThroughUtc > due ? settings.ScheduledThroughUtc : due;
        settings.LastRunUtc = time.GetUtcNow().UtcDateTime;
        settings.LastRunFile = run.FileName;
        settings.LastRunError = run.Error is { Length: > 1000 } long_ ? long_[..1000] : run.Error;
        await db.SaveChangesAsync(ct);
        if (run.Error is null) Prune(folder, settings.Keep);
    }

    /// <summary>Removes scheduled backups beyond the newest <paramref name="keep"/>. Nothing else in the folder is touched.</summary>
    private void Prune(string folder, int keep)
    {
        var ours = new Regex($"^{Regex.Escape(runner.Prefix(scheduled: true))}(full|database|files)_(\\d{{4}}-\\d{{2}}-\\d{{2}}_\\d{{6}})\\.zip$");
        var old = Directory.EnumerateFiles(folder)
            .Select(path => (path, match: ours.Match(Path.GetFileName(path))))
            .Where(f => f.match.Success)
            .OrderByDescending(f => f.match.Groups[2].Value, StringComparer.Ordinal)
            .Skip(keep);
        foreach (var (path, _) in old.ToList())
        {
            try
            {
                File.Delete(path);
                File.Delete(path + ".sha256");
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                logger.LogWarning(e, "Could not remove the old backup {Path}", path);   // being downloaded, perhaps; next time
            }
        }
    }
}
