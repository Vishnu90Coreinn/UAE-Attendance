using System.Globalization;
using System.Text.Json;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace HrPayroll.Api.Data.Audit;

/// <summary>
/// Turns what the change tracker is about to save into <see cref="DataChange"/> rows. Secrets and file contents never
/// enter the log, and identity and bank numbers keep only their last four characters.
/// </summary>
internal static class ChangeCapture
{
    private static readonly HashSet<string> Secrets = ["PasswordHash", "SecurityStamp"];

    private static readonly HashSet<string> Numbers =
        ["BankAccountNumber", "AccountNumber", "Iban", "CardNumber", "ExchangeAccountNumber", "EmiratesId", "PassportNumber"];

    // Bookkeeping that moves by itself: a change to only these is not worth a row.
    private static readonly HashSet<string> Ignored = ["UpdatedUtc", "UpdatedBy", "FailedLoginCount", "LockoutEndUtc", "LastSignInUtc"];

    // Copied beside the changes so a row can be read without looking up its record.
    private static readonly string[] Subject =
        ["Name", "Username", "WorkerCode", "FullName", "WorkerId", "WorkDate", "Year", "Month", "Number", "EntryNo", "TransferNo", "BillNo",
            "InvoiceId", "EntryId", "BillId", "JournalId", "ReportId", "PeriodId", "RoleId"];

    /// <summary>One entry waiting for its save, so that ids the database assigns can be read afterwards.</summary>
    public sealed record Pending(EntityEntry Entry, string Operation, Dictionary<string, object?> Original, string[] Properties)
    {
        public DataChange? Complete(AuditActor actor, DateTime now)
        {
            var changes = new Dictionary<string, FieldChange>();
            foreach (var name in Properties)
            {
                var old = Operation == DataOperations.Added ? null : Original[name];
                var @new = Operation == DataOperations.Deleted ? null : Entry.Property(name).CurrentValue;
                if (Operation != DataOperations.Changed && IsEmpty(old) && IsEmpty(@new)) continue;
                changes[name] = new FieldChange(Safe(name, old), Safe(name, @new));
            }

            if (changes.Count == 0) return null;

            var subject = new Dictionary<string, object?>();
            foreach (var name in Subject)
            {
                if (Entry.Metadata.FindProperty(name) is null) continue;
                subject[name] = Safe(name, Operation == DataOperations.Deleted ? Original[name] : Entry.Property(name).CurrentValue);
            }

            var key = Entry.Metadata.FindPrimaryKey()!.Properties
                .Select(p => Convert.ToString(Operation == DataOperations.Deleted ? Original[p.Name] : Entry.Property(p.Name).CurrentValue, CultureInfo.InvariantCulture));

            return new DataChange
            {
                TimestampUtc = now,
                ActorUsername = actor.Username,
                ActorUserId = actor.UserId,
                IpAddress = actor.IpAddress,
                UserAgent = actor.UserAgent,
                ActorRole = actor.Role,
                CorrelationId = actor.CorrelationId,
                Operation = Operation,
                EntityType = Entry.Metadata.ClrType.Name,
                EntityId = string.Join("/", key),
                ChangesJson = JsonSerializer.Serialize(new { subject, changes }),
            };
        }
    }

    public static List<Pending> Capture(DbContext db)
    {
        db.ChangeTracker.DetectChanges();
        var pending = new List<Pending>();
        foreach (var entry in db.ChangeTracker.Entries())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted) || IsExcluded(entry)) continue;

            var operation = entry.State switch
            {
                EntityState.Added => DataOperations.Added,
                EntityState.Deleted => DataOperations.Deleted,
                _ => DataOperations.Changed,
            };
            var properties = entry.Properties
                .Where(p => !Ignored.Contains(p.Metadata.Name) && !p.Metadata.IsPrimaryKey())
                .Where(p => entry.State != EntityState.Modified
                    || (p.IsModified && !p.Metadata.GetValueComparer().Equals(p.OriginalValue, p.CurrentValue)))
                .Select(p => p.Metadata.Name)
                .ToArray();
            if (properties.Length == 0 && entry.State == EntityState.Modified) continue;

            // Read now: a deleted entry is gone from the tracker once it is saved.
            var original = entry.Properties.ToDictionary(p => p.Metadata.Name, p => entry.State == EntityState.Added ? null : p.OriginalValue);
            pending.Add(new Pending(entry, operation, original, properties));
        }

        return pending;
    }

    private static bool IsExcluded(EntityEntry entry) => entry.Entity switch
    {
        // The log itself, and phone push keys.
        AuditLog or DataChange or PushDevice => true,
        // Journals the books derive from other records; those records are logged. The accountant's own journals are kept.
        Journal journal => journal.SourceType != JournalSources.Manual,
        JournalLine => entry.Reference(nameof(JournalLine.Journal)).TargetEntry?.Entity is Journal { SourceType: not JournalSources.Manual },
        _ => false,
    };

    private static bool IsEmpty(object? value) => value is null or "";

    private static object? Safe(string name, object? value)
    {
        if (value is null) return null;
        if (Secrets.Contains(name)) return "(hidden)";
        if (value is byte[] bytes) return $"(file, {bytes.Length} bytes)";
        if (Numbers.Contains(name) && value is string text && text.Length > 0) return text.Length <= 4 ? "****" : "****" + text[^4..];
        return value;
    }
}
