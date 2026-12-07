using System.Globalization;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

// The two statements an accountant signs: Profit & Loss for a period and the Balance Sheet at a date. Both come from the journals alone.
public sealed partial class FinanceLedgerService
{
    private sealed record Row(int Id, string Code, string Name, string Type, string? PnlGroup, decimal Debit, decimal Credit);

    private async Task<List<Row>> RowsAsync(DateOnly? from, DateOnly? to, CancellationToken ct, bool withoutClosing = false)
    {
        var lines = db.JournalLines.AsNoTracking().AsQueryable();
        if (from is { } f) lines = lines.Where(l => l.Journal.Date >= f);
        if (to is { } t) lines = lines.Where(l => l.Journal.Date <= t);
        if (withoutClosing) lines = lines.Where(l => l.Journal.SourceType != JournalSources.YearEnd);   // a closed year's Profit & Loss still shows its income and expenses
        var grouped = await lines.GroupBy(l => new { l.LedgerAccountId, l.LedgerAccount.Code, l.LedgerAccount.Name, l.LedgerAccount.Type, l.LedgerAccount.PnlGroup })
            .Select(g => new { g.Key.LedgerAccountId, g.Key.Code, g.Key.Name, g.Key.Type, g.Key.PnlGroup, Debit = g.Sum(l => l.Debit), Credit = g.Sum(l => l.Credit) }).ToListAsync(ct);
        return grouped.Select(g => new Row(g.LedgerAccountId, g.Code, g.Name, g.Type, g.PnlGroup, g.Debit, g.Credit)).OrderBy(r => r.Code, StringComparer.Ordinal).ToList();
    }

    private static List<StatementLine> Section(IEnumerable<Row> rows, string type) =>
        rows.Where(r => r.Type == type).Select(r => new StatementLine(r.Code, r.Name, Balance(type, r.Debit, r.Credit))).Where(l => l.Amount != 0m).ToList();

    // ---- Profit & Loss ---------------------------------------------------------------------------------------------

    public static class PnlColumns
    {
        public const string Single = "single";
        public const string Previous = "previous";
        public const string LastYear = "lastYear";
        public const string Monthly = "monthly";
        public static readonly string[] All = [Single, Previous, LastYear, Monthly];
    }

    /// <summary>UAE Corporate Tax: 9% on taxable income above AED 375,000 a year.</summary>
    public const decimal CorporateTaxRate = 0.09m;
    public const decimal CorporateTaxThreshold = 375_000m;
    public const int MaxMonthlyColumns = 12;

    private static bool IsMonthEnd(DateOnly d) => d.AddDays(1).Day == 1;
    private static DateOnly MonthEnd(DateOnly d) => new(d.Year, d.Month, DateTime.DaysInMonth(d.Year, d.Month));

    /// <summary>Moves a date by whole months; the last day of a month stays the last day of a month (31 March, a year back, is 31 March; 30 April a month on is 31 May).</summary>
    private static DateOnly ShiftMonths(DateOnly d, int months) => IsMonthEnd(d) ? MonthEnd(d.AddMonths(months)) : d.AddMonths(months);

    /// <summary>
    /// The period a range is compared with. "previous" is the same number of months just before when the range starts on the 1st (so 1 to 7 December is
    /// compared with 1 to 7 November, and a whole year with the year before), otherwise the same number of days just before. "lastYear" is the same dates a year earlier.
    /// </summary>
    public static (DateOnly From, DateOnly To) ComparePeriod(DateOnly start, DateOnly end, string columns)
    {
        if (columns == PnlColumns.LastYear) return (ShiftMonths(start, -12), ShiftMonths(end, -12));
        if (start.Day == 1)
        {
            var months = (end.Year - start.Year) * 12 + end.Month - start.Month + 1;
            return (start.AddMonths(-months), ShiftMonths(end, -months));
        }

        var days = end.DayNumber - start.DayNumber + 1;
        return (start.AddDays(-days), start.AddDays(-1));
    }

    /// <summary>One column per calendar month the range touches, each cut to the range.</summary>
    public static List<(DateOnly From, DateOnly To)> MonthsOf(DateOnly start, DateOnly end)
    {
        var list = new List<(DateOnly, DateOnly)>();
        for (var first = new DateOnly(start.Year, start.Month, 1); first <= end; first = first.AddMonths(1))
            list.Add((first < start ? start : first, MonthEnd(first) > end ? end : MonthEnd(first)));
        return list;
    }

    private static readonly (string Key, string Title, string? Group)[] PnlLayout =
    [
        ("revenue", "Revenue", PnlGroups.Revenue),
        ("costOfRevenue", "Cost of revenue", PnlGroups.CostOfRevenue),
        ("grossProfit", "Gross profit", null),
        ("operating", "Operating expenses", PnlGroups.Operating),
        ("operatingProfit", "Operating profit", null),
        ("otherIncome", "Other income", PnlGroups.OtherIncome),
        ("financeCosts", "Finance costs", PnlGroups.FinanceCost),
        ("profitBeforeTax", "Profit before tax", null),
        ("incomeTax", "Corporate tax", PnlGroups.IncomeTax),
        ("netProfit", "Net profit", null),
    ];

    private static bool IsIncome(string group) => group is PnlGroups.Revenue or PnlGroups.OtherIncome;

    public async Task<FinResult<ProfitAndLoss>> ProfitAndLossAsync(string? from, string? to, CancellationToken ct) => await ProfitAndLossAsync(from, to, null, ct);

    public async Task<FinResult<ProfitAndLoss>> ProfitAndLossAsync(string? from, string? to, string? columns, CancellationToken ct)
    {
        var today = FinanceRules.Today(time);
        var end = FinanceRules.TryParseDate(to, out var e) ? e : today;
        var start = FinanceRules.TryParseDate(from, out var s) ? s : new DateOnly(end.Year, end.Month, 1);
        var view = string.IsNullOrWhiteSpace(columns) ? PnlColumns.Single : columns.Trim();
        var errors = new Dictionary<string, string[]>();
        if (!string.IsNullOrWhiteSpace(from) && !FinanceRules.TryParseDate(from, out _)) errors["from"] = ["Use the date form yyyy-MM-dd."];
        if (!string.IsNullOrWhiteSpace(to) && !FinanceRules.TryParseDate(to, out _)) errors["to"] = ["Use the date form yyyy-MM-dd."];
        if (errors.Count == 0 && start > end) errors["to"] = ["The end date cannot be before the start date."];
        if (!PnlColumns.All.Contains(view)) errors["columns"] = ["Choose single, previous, lastYear or monthly."];
        if (errors.Count == 0 && view == PnlColumns.Monthly && MonthsOf(start, end).Count > MaxMonthlyColumns) errors["columns"] = [$"Monthly columns cover at most {MaxMonthlyColumns} months. Choose a shorter period."];
        if (errors.Count > 0) return FinResult<ProfitAndLoss>.Invalid(errors);

        // Every column is read the same way; an account appears when any column has an amount for it.
        var main = await RowsAsync(start, end, ct, withoutClosing: true);
        (DateOnly From, DateOnly To)? compare = view is PnlColumns.Previous or PnlColumns.LastYear ? ComparePeriod(start, end, view) : null;
        var compareRows = compare is { } c ? await RowsAsync(c.From, c.To, ct, withoutClosing: true) : null;
        var months = view == PnlColumns.Monthly ? MonthsOf(start, end) : null;
        var monthRows = new List<List<Row>>();
        if (months is not null) foreach (var m in months) monthRows.Add(await RowsAsync(m.From, m.To, ct, withoutClosing: true));

        static bool OnPnl(Row r) => r.Type is LedgerTypes.Revenue or LedgerTypes.Expense;
        static decimal Amount(IEnumerable<Row>? rows, int id) => rows?.Where(r => r.Id == id).Sum(r => Balance(r.Type, r.Debit, r.Credit)) ?? 0m;
        var accounts = main.Concat(compareRows ?? []).Concat(monthRows.SelectMany(m => m)).Where(OnPnl)
            .GroupBy(r => r.Id).Select(g => g.First()).OrderBy(r => r.Code, StringComparer.Ordinal).ToList();
        var lines = accounts.Select(a => (Group: PnlGroups.Effective(a.Type, a.PnlGroup)!, Line: new PnlLine(a.Id, a.Code, a.Name, Amount(main, a.Id),
                compareRows is null ? null : Amount(compareRows, a.Id), months is null ? null : monthRows.Select(m => Amount(m, a.Id)).ToList())))
            .Where(x => x.Line.Amount != 0m || (x.Line.Compare ?? 0m) != 0m || (x.Line.Months?.Any(v => v != 0m) ?? false)).ToList();

        // Running results, column by column: each section adds (income) or takes away (cost) from the result so far.
        var width = months?.Count ?? 0;
        decimal run = 0m, runCompare = 0m;
        var runMonths = new decimal[width];
        var blocks = new List<PnlBlock>();
        var subtotals = new Dictionary<string, decimal>();
        foreach (var (key, title, group) in PnlLayout)
        {
            if (group is not null)
            {
                var own = lines.Where(x => x.Group == group).Select(x => x.Line).ToList();
                var total = own.Sum(l => l.Amount);
                var totalCompare = compareRows is null ? (decimal?)null : own.Sum(l => l.Compare ?? 0m);
                var totalMonths = months is null ? null : Enumerable.Range(0, width).Select(i => own.Sum(l => l.Months![i])).ToList();
                var sign = IsIncome(group) ? 1m : -1m;
                run += sign * total;
                runCompare += sign * (totalCompare ?? 0m);
                for (var i = 0; i < width; i++) runMonths[i] += sign * totalMonths![i];
                var always = key is "revenue" or "costOfRevenue" or "operating";
                if (always || own.Count > 0) blocks.Add(new PnlBlock(key, "section", title, own, total, totalCompare, totalMonths));
                continue;
            }

            subtotals[key] = run;
            // Profit before tax is only worth a line when a tax line follows it; otherwise it would repeat the operating profit or the net profit.
            if (key == "profitBeforeTax" && !lines.Any(x => x.Group == PnlGroups.IncomeTax)) continue;
            blocks.Add(new PnlBlock(key, "total", key == "netProfit" && run < 0 ? "Net loss" : title, [], run, compareRows is null ? null : runCompare, months is null ? null : runMonths.ToList()));
        }

        var revenue = lines.Where(x => x.Group == PnlGroups.Revenue).Sum(x => x.Line.Amount);
        var totalRevenue = lines.Where(x => IsIncome(x.Group)).Sum(x => x.Line.Amount);
        var totalExpenses = lines.Where(x => !IsIncome(x.Group)).Sum(x => x.Line.Amount);
        var manual = await db.Journals.AsNoTracking().CountAsync(j => j.SourceType == JournalSources.Manual && j.Part == "Post" && j.Date >= start && j.Date <= end, ct);

        // A tax estimate makes sense within one financial year (1 January to 31 December), and only until the accountant books the real figure.
        PnlTaxEstimate? tax = null;
        if (start.Year == end.Year && !lines.Any(x => x.Group == PnlGroups.IncomeTax && x.Line.Amount != 0m))
        {
            var pbt = subtotals["profitBeforeTax"];
            var yearDays = DateTime.IsLeapYear(start.Year) ? 366 : 365;
            var days = end.DayNumber - start.DayNumber + 1;
            var threshold = days >= yearDays ? CorporateTaxThreshold : Math.Round(CorporateTaxThreshold * days / yearDays, 2);
            tax = new PnlTaxEstimate(pbt, threshold, CorporateTaxRate, Math.Round(Math.Max(0m, pbt - threshold) * CorporateTaxRate, 2), days, yearDays);
        }

        return FinResult<ProfitAndLoss>.Ok(new(FinanceRules.Format(start), FinanceRules.Format(end), view,
            compare is { } cp ? FinanceRules.Format(cp.From) : null, compare is { } cq ? FinanceRules.Format(cq.To) : null,
            months?.Select(m => new PnlMonth(m.From.ToString("MMM yyyy", CultureInfo.InvariantCulture), FinanceRules.Format(m.From), FinanceRules.Format(m.To))).ToList(),
            blocks, revenue, totalRevenue, totalExpenses, subtotals["grossProfit"], run, tax, manual));
    }

    public async Task<BalanceSheet> BalanceSheetAsync(string? asOf, CancellationToken ct)
    {
        var date = FinanceRules.TryParseDate(asOf, out var d) ? d : FinanceRules.Today(time);
        var rows = await RowsAsync(null, date, ct);
        var assets = Section(rows, LedgerTypes.Asset);
        var liabilities = Section(rows, LedgerTypes.Liability);
        var equity = Section(rows, LedgerTypes.Equity);
        var retained = Section(rows, LedgerTypes.Revenue).Sum(l => l.Amount) - Section(rows, LedgerTypes.Expense).Sum(l => l.Amount);
        var totalAssets = assets.Sum(l => l.Amount);
        var totalLiabilities = liabilities.Sum(l => l.Amount);
        var totalEquity = equity.Sum(l => l.Amount) + retained;
        return new(FinanceRules.Format(date), assets, totalAssets, liabilities, totalLiabilities, equity, retained, totalEquity, totalLiabilities + totalEquity, totalAssets == totalLiabilities + totalEquity);
    }
}
