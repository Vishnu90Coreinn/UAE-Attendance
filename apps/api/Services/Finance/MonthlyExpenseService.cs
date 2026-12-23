using System.Globalization;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Staff;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

public sealed class MonthlyExpenseService(AppDbContext db, PayrollService payroll, StaffAttendanceService staff, IHttpContextAccessor http, TimeProvider time)
{
    public const string SalaryLineName = "Salary";
    private const int MaxLines = 50;
    private const int MaxItems = 100;
    private const decimal MaxAmount = 1_000_000_000m;

    private static readonly string[] StandardLines =
        [SalaryLineName, "Labor Accommodation", "Labor Transportation", "DU Telecommunication SIM", "Software", "Office Supplies"];

    private static string Key(int year, int month) => $"{year:0000}-{month:00}";

    public static string Label(DateOnly month) => month.ToString("MMMM yyyy", CultureInfo.InvariantCulture);

    private IQueryable<MonthlyExpenseSheet> Sheets() =>
        db.MonthlyExpenseSheets.AsNoTracking().Include(s => s.Lines).ThenInclude(l => l.Items).AsSplitQuery();

    public async Task<MonthlyExpenseResponse> ReadAsync(DateOnly month, bool withSalary, CancellationToken ct)
    {
        var sheet = await Sheets().SingleOrDefaultAsync(s => s.Year == month.Year && s.Month == month.Month, ct);
        var previous = await Sheets()
            .Where(s => s.Year < month.Year || s.Year == month.Year && s.Month < month.Month)
            .OrderByDescending(s => s.Year).ThenByDescending(s => s.Month).FirstOrDefaultAsync(ct);
        var salary = withSalary ? await SalaryAsync(month, ct) : null;

        var source = sheet ?? previous;
        var lines = source is null
            ? StandardLines.Select(name => new MonthlyExpenseLineData(name, "", 0, [])).ToList()
            : Lines(source);
        if (sheet is null && salary is { Amount: > 0 })
        {
            lines = lines.Select(l => IsSalary(l.Name) && l.Items is not { Count: > 0 } ? l with { Amount = salary.Amount } : l).ToList();
        }

        var previousKey = previous is null ? null : Key(previous.Year, previous.Month);
        return new(
            Key(month.Year, month.Month), Label(month), sheet is not null, sheet is null ? previousKey : null,
            sheet?.UpdatedBy, sheet is null ? null : DateTime.SpecifyKind(sheet.UpdatedUtc, DateTimeKind.Utc),
            lines, lines.Sum(l => l.Amount), previousKey, previous?.Lines.Sum(l => l.Amount), salary);
    }

    /// <summary>Replaces the month's sheet with what was sent.</summary>
    public async Task<FinResult<bool>> SaveAsync(DateOnly month, MonthlyExpenseRequest request, CancellationToken ct)
    {
        var sent = request.Lines ?? [];
        var error = Check(sent);
        if (error is not null) return FinResult<bool>.Invalid("lines", error);

        var lines = sent.Select((line, order) =>
        {
            var items = (line.Items ?? []).Select((item, i) => new MonthlyExpenseItem
            {
                SortOrder = i, Name = Clean(item.Name), Reference = Clean(item.Reference), Amount = item.Amount,
            }).ToList();
            return new MonthlyExpenseLine
            {
                SortOrder = order, Name = Clean(line.Name), Note = Clean(line.Note), Items = items,
                Amount = items.Count > 0 ? items.Sum(i => i.Amount) : line.Amount,
            };
        }).ToList();

        var sheet = await db.MonthlyExpenseSheets.Include(s => s.Lines).ThenInclude(l => l.Items)
            .SingleOrDefaultAsync(s => s.Year == month.Year && s.Month == month.Month, ct);
        if (sheet is null)
        {
            sheet = new MonthlyExpenseSheet { Year = month.Year, Month = month.Month };
            db.MonthlyExpenseSheets.Add(sheet);
        }
        else
        {
            db.RemoveRange(sheet.Lines);
            sheet.Lines.Clear();
        }

        sheet.Lines.AddRange(lines);
        sheet.UpdatedBy = http.HttpContext?.User.Identity?.Name ?? "";
        sheet.UpdatedUtc = time.GetUtcNow().UtcDateTime;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return FinResult<bool>.Conflict("Someone else saved this month at the same time. Reload and try again."); }
        return FinResult<bool>.Ok(true);
    }

    private static string Clean(string? text) => (text ?? "").Trim();

    private static bool IsSalary(string? name) => string.Equals(Clean(name), SalaryLineName, StringComparison.OrdinalIgnoreCase);

    private static string? Check(List<MonthlyExpenseLineData> lines)
    {
        if (lines.Count == 0) return "Add at least one line.";
        if (lines.Count > MaxLines) return $"A month can have up to {MaxLines} lines.";
        foreach (var line in lines)
        {
            if (line is null || Clean(line.Name).Length == 0) return "Give every line a name.";
            var name = Clean(line.Name);
            if (name.Length > 100) return "A line name can be up to 100 characters.";
            if (Clean(line.Note).Length > 200) return $"{name}: the note can be up to 200 characters.";
            if (!IsMoney(line.Amount)) return $"{name}: enter an amount of zero or more, with up to two decimals.";
            var items = line.Items ?? [];
            if (items.Count > MaxItems) return $"{name}: up to {MaxItems} entries.";
            if (items.Any(i => i is null || Clean(i.Name).Length == 0)) return $"{name}: give every entry a name.";
            if (items.Any(i => Clean(i.Name).Length > 100 || Clean(i.Reference).Length > 50)) return $"{name}: an entry's name or number is too long.";
            if (items.Any(i => !IsMoney(i.Amount))) return $"{name}: enter amounts of zero or more, with up to two decimals.";
        }

        return null;
    }

    private static bool IsMoney(decimal value) => value is >= 0 and <= MaxAmount && decimal.Round(value, 2) == value;

    private static List<MonthlyExpenseLineData> Lines(MonthlyExpenseSheet sheet) =>
        sheet.Lines.OrderBy(l => l.SortOrder).Select(l => new MonthlyExpenseLineData(
            l.Name, l.Note, l.Amount,
            l.Items.OrderBy(i => i.SortOrder).Select(i => new MonthlyExpenseItemData(i.Name, i.Reference, i.Amount)).ToList())).ToList();

    private async Task<MonthlyExpenseSalary?> SalaryAsync(DateOnly month, CancellationToken ct)
    {
        if (payroll.IsFutureMonth(month)) return null;
        var site = await payroll.ReadAsync(month, ct);
        var office = await staff.PayrollSummaryAsync(Key(month.Year, month.Month), ct);
        var finalised = IsFinal(site.Status) && (office.Value is null || office.Value.Rows.Count == 0 || IsFinal(office.Value.Status));
        return new(site.Totals.NetPay + (office.Value?.TotalNet ?? 0), finalised);
    }

    private static bool IsFinal(string status) => string.Equals(status, "Finalised", StringComparison.OrdinalIgnoreCase);
}
