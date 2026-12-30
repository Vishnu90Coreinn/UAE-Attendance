using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services.Push;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>A document that has expired or soon will. <c>DaysLeft</c> is negative once it has expired.</summary>
public sealed record ExpiringDocument(int WorkerId, string WorkerCode, string WorkerName, string Document, DateOnly Expiry, int DaysLeft);

public sealed class DocumentExpiryService(AppDbContext db, TimeProvider time)
{
    /// <summary>How long before expiry a document is listed: a month.</summary>
    public const int WarningDays = 30;

    public static DateOnly Today(TimeProvider time) => DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime.AddHours(4));

    /// <summary>Every active worker's and office employee's documents inside the warning window or past it.</summary>
    public async Task<List<ExpiringDocument>> ListAsync(CancellationToken ct)
    {
        var today = Today(time);
        var until = today.AddDays(WarningDays);
        var workers = await db.Workers.AsNoTracking()
            .Where(w => w.IsActive && (w.EmiratesIdExpiry <= until || w.PassportExpiry <= until || w.VisaExpiry <= until || w.LabourCardExpiry <= until))
            .Select(w => new { w.Id, w.WorkerCode, w.FullName, w.EmiratesIdExpiry, w.PassportExpiry, w.VisaExpiry, w.LabourCardExpiry })
            .ToListAsync(ct);
        return workers
            .SelectMany(w => new[] { ("Emirates ID", w.EmiratesIdExpiry), ("Passport", w.PassportExpiry), ("Visa", w.VisaExpiry), ("Labour card", w.LabourCardExpiry) }
                .Where(d => d.Item2 <= until)
                .Select(d => new ExpiringDocument(w.Id, w.WorkerCode, w.FullName, d.Item1, d.Item2!.Value, d.Item2.Value.DayNumber - today.DayNumber)))
            .OrderBy(d => d.Expiry).ThenBy(d => d.WorkerCode, StringComparer.Ordinal).ThenBy(d => d.Document, StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>Active people with a document expired or expiring within a month, or with any of the copies not yet uploaded.</summary>
    public async Task<List<int>> NeedingAttentionAsync(CancellationToken ct)
    {
        var until = Today(time).AddDays(WarningDays);
        return await db.Workers.AsNoTracking()
            .Where(w => w.IsActive && (w.EmiratesIdExpiry <= until || w.PassportExpiry <= until || w.VisaExpiry <= until || w.LabourCardExpiry <= until
                || db.WorkerDocumentFiles.Where(f => f.WorkerId == w.Id && f.ReplacedUtc == null).Select(f => f.Type).Distinct().Count() < WorkerDocumentTypes.All.Length))
            .Select(w => w.Id)
            .ToListAsync(ct);
    }
}

/// <summary>
/// Sends a phone notification as documents come up: 30, 14, 7, 3 and 1 days before expiry, on the day, and every week
/// after. It looks once an hour and sends from 8 in the morning UAE time, covering any days the site missed.
/// </summary>
public sealed class DocumentReminders(IServiceScopeFactory scopes, TimeProvider time, IConfiguration configuration, ILogger<DocumentReminders> logger) : BackgroundService
{
    private static readonly int[] Marks = [30, 14, 7, 3, 1, 0];

    /// <summary>Whether a reminder for this expiry falls after <paramref name="after"/>, up to and including <paramref name="today"/>.</summary>
    public static bool IsDue(DateOnly expiry, DateOnly after, DateOnly today)
    {
        for (var day = after.AddDays(1); day <= today; day = day.AddDays(1))
        {
            var left = expiry.DayNumber - day.DayNumber;
            if (Marks.Contains(left) || (left < 0 && left % 7 == 0)) return true;
        }
        return false;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("Documents:Reminders", true)) return;
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1), time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await TickAsync(stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "Document reminders could not be sent");
            }
        }
    }

    public async Task TickAsync(CancellationToken ct)
    {
        if (time.GetUtcNow().UtcDateTime.AddHours(4).Hour < 8) return;
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if ((await db.Database.GetPendingMigrationsAsync(ct)).Any()) return;
        var today = DocumentExpiryService.Today(time);
        var state = await db.DocumentReminderState.SingleOrDefaultAsync(s => s.Id == DocumentReminderState.SingletonId, ct);
        if (state is null) db.DocumentReminderState.Add(state = new() { Id = DocumentReminderState.SingletonId, SentThrough = today.AddDays(-1) });
        if (state.SentThrough >= today) return;
        // After a long stop, one message says what is current; a month back is as far as there is anything to say.
        var after = state.SentThrough < today.AddDays(-31) ? today.AddDays(-31) : state.SentThrough;
        var due = (await scope.ServiceProvider.GetRequiredService<DocumentExpiryService>().ListAsync(ct)).Where(d => IsDue(d.Expiry, after, today)).ToList();
        state.SentThrough = today;
        await db.SaveChangesAsync(ct);
        if (due.Count == 0) return;
        var first = due[0];
        var body = $"{first.WorkerName}: {first.Document} {(first.DaysLeft < 0 ? $"expired {-first.DaysLeft} days ago" : first.DaysLeft == 0 ? "expires today" : $"expires in {first.DaysLeft} days")}"
            + (due.Count > 1 ? $", and {due.Count - 1} more." : ".");
        await scope.ServiceProvider.GetRequiredService<IPushNotifier>().NotifyPermissionAsync(Permissions.Workers.Edit, new("Documents expiring", body, "/today"), ct: ct);
    }
}
