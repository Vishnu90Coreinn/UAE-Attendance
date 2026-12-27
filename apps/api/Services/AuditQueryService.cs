using System.Globalization;
using ClosedXML.Excel;
using HrPayroll.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

public sealed record AuditFilter(string? From, string? To, string? User, string? Source, string? EntityType, string? EntityId, string? CorrelationId,
    string? Q = null, string? Category = null, bool IncludeSystem = true);

/// <summary><see cref="Source"/> is "Event" for a named action and "Change" for a record's old and new values.</summary>
public sealed class AuditRow
{
    public string Source { get; set; } = "";
    public long Id { get; set; }
    public DateTime TimestampUtc { get; set; }
    public string? User { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public string? ActorRole { get; set; }
    public string? CorrelationId { get; set; }
    public string Action { get; set; } = "";
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? DetailsJson { get; set; }

    /// <summary>Field, then id, to the record's name today. Filled for the rows being shown.</summary>
    public Dictionary<string, Dictionary<string, string>>? Names { get; set; }
}

public sealed record AuditPage(List<AuditRow> Rows, int Total, int Page, int PageSize);

public sealed record AuditUser(string Username, string? Role);

public sealed record AuditOptions(List<AuditUser> Users, List<string> EntityTypes, long DataSizeMb);

/// <summary>The figures above the list. "Day" is the UAE calendar day; the rest are the last 24 hours.</summary>
public sealed record AuditSummary(int Today, int FailedSignIns, int LockedAccounts, int ValueChanges, int SystemEntries);

public static class AuditCategories
{
    public const string Security = "security";
    public const string Data = "data";
    public const string System = "system";

    /// <summary>Sign-ins, accounts, roles and files taken out of the app.</summary>
    public static readonly string[] SecurityActions =
    [
        "LoginSucceeded", "LoginFailed", "AccountLocked", "PasswordChanged", "PasswordReset", "PasswordChangeRequired", "PasswordChangeRequestCancelled", "UserCreated", "UserDeleted", "BackupDownloadStarted", "BackupCompleted", "BackupFailed", "BackupSettingsChanged",
        "UserRoleChanged", "UserActivated", "UserDeactivated", "RoleCreated", "RoleChanged", "RoleDeleted", "FileDownloaded",
    ];

    public static readonly string[] SecurityRecords = ["User", "AccessRole", "AccessRolePermission"];
}

public static class AuditSources
{
    public const string Event = "Event";
    public const string Change = "Change";
}

/// <summary>Reads the log. Nothing here, or anywhere else, changes it.</summary>
public sealed class AuditQueryService(AppDbContext db, TimeProvider time)
{
    public const int DefaultPageSize = 50;
    public const int MaxExportRows = 20_000;

    // The business runs on UAE time, which has no daylight saving.
    private static readonly TimeSpan Uae = TimeSpan.FromHours(4);

    public async Task<AuditPage> PageAsync(AuditFilter filter, int page, int pageSize, CancellationToken ct)
    {
        pageSize = pageSize is 25 or 50 or 100 ? pageSize : DefaultPageSize;
        page = Math.Clamp(page, 1, 100_000);
        var query = Query(filter);
        var total = await query.CountAsync(ct);
        var rows = await Ordered(query).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        await AuditNames.FillAsync(db, rows, ct);
        return new(rows.Select(AsUtc).ToList(), total, page, pageSize);
    }

    public async Task<AuditOptions> OptionsAsync(CancellationToken ct)
    {
        var users = await db.AuditLogs.Where(a => a.ActorUsername != null).Select(a => a.ActorUsername!)
            .Union(db.DataChanges.Where(c => c.ActorUsername != null).Select(c => c.ActorUsername!)).ToListAsync(ct);
        var types = await db.AuditLogs.Where(a => a.EntityType != null).Select(a => a.EntityType!)
            .Union(db.DataChanges.Select(c => c.EntityType)).ToListAsync(ct);
        // Data files only: that is what the SQL Server Express limit counts.
        var size = await db.Database.SqlQueryRaw<long>("SELECT CAST(SUM(CAST(size AS bigint)) * 8 / 1024 AS bigint) AS [Value] FROM sys.database_files WHERE type = 0").ToListAsync(ct);
        var roles = await db.Users.AsNoTracking().ToDictionaryAsync(u => u.Username, u => u.Role, StringComparer.OrdinalIgnoreCase, ct);
        return new(users.Order(StringComparer.OrdinalIgnoreCase).Select(u => new AuditUser(u, roles.GetValueOrDefault(u))).ToList(), types.Order(StringComparer.Ordinal).ToList(), size.Single());
    }

    public async Task<AuditSummary> SummaryAsync(CancellationToken ct)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var dayStart = (now + Uae).Date - Uae;
        var since = now.AddHours(-24);
        var today = await db.AuditLogs.CountAsync(a => a.TimestampUtc >= dayStart && a.ActorUsername != AuditCategories.System, ct);
        var failed = await db.AuditLogs.CountAsync(a => a.TimestampUtc >= since && a.Action == "LoginFailed", ct);
        var locked = await db.Users.CountAsync(u => u.LockoutEndUtc != null && u.LockoutEndUtc > now, ct);
        var changes = await db.DataChanges.CountAsync(c => c.TimestampUtc >= since && c.ActorUsername != AuditCategories.System, ct);
        var system = await db.DataChanges.CountAsync(c => c.TimestampUtc >= since && c.ActorUsername == AuditCategories.System, ct)
            + await db.AuditLogs.CountAsync(a => a.TimestampUtc >= since && a.ActorUsername == AuditCategories.System, ct);
        return new(today, failed, locked, changes, system);
    }

    /// <summary>One line per entry, for spreadsheets and other tools.</summary>
    public async Task<byte[]> CsvAsync(AuditFilter filter, CancellationToken ct)
    {
        var rows = await Ordered(Query(filter)).Take(MaxExportRows).ToListAsync(ct);
        var text = new System.Text.StringBuilder("When (UAE time),User,Action,Record type,Record id,Details,IP address,Request id\r\n");
        foreach (var row in rows)
        {
            string?[] cells = [(row.TimestampUtc + Uae).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture), row.User, row.Action,
                row.EntityType, row.EntityId, row.DetailsJson, row.IpAddress, row.CorrelationId];
            text.AppendJoin(',', cells.Select(Csv)).Append("\r\n");
        }

        return [.. System.Text.Encoding.UTF8.GetPreamble(), .. System.Text.Encoding.UTF8.GetBytes(text.ToString())];
    }

    /// <summary>Quoted, and a leading =, +, - or @ is defused so a spreadsheet does not run it as a formula.</summary>
    private static string Csv(string? value)
    {
        var text = value ?? "";
        if (text.Length > 0 && "=+-@\t\r".Contains(text[0])) text = "'" + text;
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }

    /// <returns>The workbook, and whether older rows had to be left out.</returns>
    public async Task<(byte[] File, bool Truncated)> ExportAsync(AuditFilter filter, CancellationToken ct)
    {
        var rows = await Ordered(Query(filter)).Take(MaxExportRows + 1).ToListAsync(ct);
        var truncated = rows.Count > MaxExportRows;

        using var book = new XLWorkbook();
        var sheet = book.AddWorksheet("Audit log");
        string[] headings = ["When (UAE time)", "User", "Action", "Record type", "Record id", "Details", "IP address", "Request id"];
        for (var i = 0; i < headings.Length; i++) sheet.Cell(1, i + 1).Value = headings[i];
        sheet.Row(1).Style.Font.SetBold();
        var line = 2;
        foreach (var row in rows.Take(MaxExportRows))
        {
            sheet.Cell(line, 1).Value = row.TimestampUtc + Uae;
            sheet.Cell(line, 1).Style.DateFormat.Format = "dd mmm yyyy hh:mm:ss";
            // Text cells: ClosedXML never reads an assigned string as a formula.
            string?[] cells = [row.User, row.Action, row.EntityType, row.EntityId, Cut(row.DetailsJson), row.IpAddress, row.CorrelationId];
            for (var i = 0; i < cells.Length; i++) sheet.Cell(line, i + 2).Value = cells[i] ?? "";
            line++;
        }

        if (truncated) sheet.Cell(line, 1).Value = $"Only the newest {MaxExportRows} rows are listed. Narrow the dates for the rest.";
        sheet.Columns(1, 5).Width = 22;
        sheet.Column(6).Width = 100;
        sheet.Columns(7, 8).Width = 24;
        sheet.SheetView.FreezeRows(1);
        using var stream = new MemoryStream();
        book.SaveAs(stream);
        return (stream.ToArray(), truncated);
    }

    private static string? Cut(string? text) => text is { Length: > 32_000 } ? text[..32_000] + "…" : text;

    private IQueryable<AuditRow> Query(AuditFilter filter)
    {
        var events = db.AuditLogs.AsNoTracking().AsQueryable();
        var changes = db.DataChanges.AsNoTracking().AsQueryable();

        if (Date(filter.From) is { } from)
        {
            var start = from.ToDateTime(TimeOnly.MinValue) - Uae;
            events = events.Where(a => a.TimestampUtc >= start);
            changes = changes.Where(c => c.TimestampUtc >= start);
        }

        if (Date(filter.To) is { } to)
        {
            var end = to.AddDays(1).ToDateTime(TimeOnly.MinValue) - Uae;
            events = events.Where(a => a.TimestampUtc < end);
            changes = changes.Where(c => c.TimestampUtc < end);
        }

        if (!string.IsNullOrWhiteSpace(filter.User))
        {
            events = events.Where(a => a.ActorUsername == filter.User);
            changes = changes.Where(c => c.ActorUsername == filter.User);
        }

        if (!string.IsNullOrWhiteSpace(filter.EntityType))
        {
            events = events.Where(a => a.EntityType == filter.EntityType);
            changes = changes.Where(c => c.EntityType == filter.EntityType);
        }

        if (!string.IsNullOrWhiteSpace(filter.EntityId))
        {
            events = events.Where(a => a.EntityId == filter.EntityId);
            changes = changes.Where(c => c.EntityId == filter.EntityId);
        }

        if (!string.IsNullOrWhiteSpace(filter.CorrelationId))
        {
            events = events.Where(a => a.CorrelationId == filter.CorrelationId);
            changes = changes.Where(c => c.CorrelationId == filter.CorrelationId);
        }

        if (!string.IsNullOrWhiteSpace(filter.Q))
        {
            var q = filter.Q.Trim();
            events = events.Where(a => (a.ActorUsername != null && a.ActorUsername.Contains(q)) || a.Action.Contains(q)
                || (a.EntityType != null && a.EntityType.Contains(q)) || a.EntityId == q || (a.DetailsJson != null && a.DetailsJson.Contains(q)));
            changes = changes.Where(c => (c.ActorUsername != null && c.ActorUsername.Contains(q)) || c.Operation.Contains(q)
                || c.EntityType.Contains(q) || c.EntityId == q || c.ChangesJson.Contains(q));
        }

        var security = AuditCategories.SecurityActions;
        var records = AuditCategories.SecurityRecords;
        switch (filter.Category)
        {
            case AuditCategories.Security:
                events = events.Where(a => security.Contains(a.Action));
                changes = changes.Where(c => records.Contains(c.EntityType));
                break;
            case AuditCategories.Data:
                events = events.Where(a => !security.Contains(a.Action));
                changes = changes.Where(c => !records.Contains(c.EntityType));
                break;
            case AuditCategories.System:
                events = events.Where(a => a.ActorUsername == AuditCategories.System);
                changes = changes.Where(c => c.ActorUsername == AuditCategories.System);
                break;
        }

        if (!filter.IncludeSystem && filter.Category != AuditCategories.System)
        {
            events = events.Where(a => a.ActorUsername != AuditCategories.System);
            changes = changes.Where(c => c.ActorUsername != AuditCategories.System);
        }

        var named = events.Select(a => new AuditRow
        {
            Source = AuditSources.Event, Id = a.Id, TimestampUtc = a.TimestampUtc, User = a.ActorUsername, IpAddress = a.IpAddress, UserAgent = a.UserAgent, ActorRole = a.ActorRole,
            CorrelationId = a.CorrelationId, Action = a.Action, EntityType = a.EntityType, EntityId = a.EntityId, DetailsJson = a.DetailsJson,
        });
        var values = changes.Select(c => new AuditRow
        {
            Source = AuditSources.Change, Id = c.Id, TimestampUtc = c.TimestampUtc, User = c.ActorUsername, IpAddress = c.IpAddress, UserAgent = c.UserAgent, ActorRole = c.ActorRole,
            CorrelationId = c.CorrelationId, Action = c.Operation, EntityType = c.EntityType, EntityId = c.EntityId, DetailsJson = c.ChangesJson,
        });

        return filter.Source switch
        {
            AuditSources.Event => named,
            AuditSources.Change => values,
            _ => named.Concat(values),
        };
    }

    private static IQueryable<AuditRow> Ordered(IQueryable<AuditRow> query) =>
        query.OrderByDescending(r => r.TimestampUtc).ThenByDescending(r => r.Source).ThenByDescending(r => r.Id);

    private static AuditRow AsUtc(AuditRow row)
    {
        row.TimestampUtc = DateTime.SpecifyKind(row.TimestampUtc, DateTimeKind.Utc);
        return row;
    }

    private static DateOnly? Date(string? text) =>
        DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) && date.Year is > 2000 and < 3000 ? date : null;
}
