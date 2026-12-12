using System.Globalization;
using System.Text;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Staff;

namespace HrPayroll.Api.Services.Finance;

/// <summary>Excel, PDF and CSV of the books. Each file is cut from the same data the screen shows, so the figures cannot differ.</summary>
public sealed class FinanceLedgerExportService(FinanceLedgerService ledger, StaffExportService staffExports)
{
    private const string Footer = "Confidential: company books for internal use only.";

    private static string Money(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);
    private static string Plain(decimal value) => value.ToString("0.00", CultureInfo.InvariantCulture);
    private static string Day(string iso) => DateOnly.ParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture).ToString("dd MMM yyyy", CultureInfo.InvariantCulture);

    private static string Cell(string? text)
    {
        var value = text ?? "";
        // Text that starts like a formula would run when opened in Excel; plain numbers such as -250.00 are left alone.
        if (value.Length > 0 && value[0] is '=' or '+' or '-' or '@' or '\t' or '\r' && !decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out _)) value = "'" + value;
        return value.IndexOfAny([',', '"', '\r', '\n']) >= 0 ? "\"" + value.Replace("\"", "\"\"") + "\"" : value;
    }

    private static byte[] Csv(IEnumerable<string[]> rows) =>
        [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(string.Join("\r\n", rows.Select(r => string.Join(',', r.Select(Cell)))) + "\r\n")];

    private async Task<FinReportFile> FileAsync(StaffExportService.Table table, IReadOnlyList<string[]> csv, string stem, string sheet, FinReportFormat format, CancellationToken ct)
    {
        if (format == FinReportFormat.Csv) return new(Csv(csv), stem + ".csv", "text/csv; charset=utf-8");
        var (company, phone) = await staffExports.FinanceCompanyAsync(ct);
        return format == FinReportFormat.Pdf
            ? new(staffExports.BuildPdf([table], company, Footer, phone), stem + ".pdf", AttendanceExportService.PdfType)
            : new(StaffExportService.Workbook([(sheet, table)], company), stem + ".xlsx", AttendanceExportService.ExcelType);
    }

    public async Task<FinReportFile> TrialBalanceAsync(string? asOf, FinReportFormat format, CancellationToken ct)
    {
        var date = FinanceRules.TryParseDate(asOf, out var d) ? d : (DateOnly?)null;
        var t = await ledger.TrialBalanceAsync(date, ct);
        var stem = $"Trial_Balance_{t.AsOf}";
        var rows = t.Accounts.Select(a => new[] { a.Code, a.Name, a.Type, Money(a.Debit), Money(a.Credit) }).Append(["", "Total", "", Money(t.TotalDebit), Money(t.TotalCredit)]).ToList();
        var table = new StaffExportService.Table("TRIAL BALANCE", $"As at {Day(t.AsOf)}  |  AED", stem,
            [("CODE", 0.8, false), ("ACCOUNT", 3, false), ("TYPE", 1, false), ("DEBIT", 1.3, true), ("CREDIT", 1.3, true)], rows,
            [t.Balanced ? "Total debits equal total credits." : "Total debits and credits differ: the books need attention."]);
        var csv = new List<string[]> { new[] { "Trial balance", t.AsOf, "AED" }, new[] { "Code", "Account", "Type", "Debit", "Credit" } };
        csv.AddRange(t.Accounts.Select(a => new[] { a.Code, a.Name, a.Type, Plain(a.Debit), Plain(a.Credit) }));
        csv.Add(["", "Total", "", Plain(t.TotalDebit), Plain(t.TotalCredit)]);
        return await FileAsync(table, csv, stem, "Trial balance", format, ct);
    }

    public async Task<FinResult<FinReportFile>> StatementAsync(int accountId, string? from, string? to, FinReportFormat format, CancellationToken ct)
    {
        var result = await ledger.StatementAsync(accountId, from, to, ct);
        if (result.Status != 200) return new(result.Status, Errors: result.Errors, Title: result.Title);
        var s = result.Value!;
        var stem = $"Ledger_{s.Account.Code}_{s.From}_{s.To}";
        var rows = new List<string[]> { new[] { "", "", $"Opening balance on {Day(s.From)}", "", "", Money(s.Opening) } };
        rows.AddRange(s.Lines.Select(l => new[] { Day(l.Date), l.JournalNumber, l.Description, Money(l.Debit), Money(l.Credit), Money(l.Balance) }));
        rows.Add(["", "", $"Closing balance on {Day(s.To)}", "", "", Money(s.Closing)]);
        var table = new StaffExportService.Table($"LEDGER: {s.Account.Code} {s.Account.Name}".ToUpperInvariant(), $"{Day(s.From)} to {Day(s.To)}  |  AED", stem,
            [("DATE", 1, false), ("JOURNAL", 1.1, false), ("DESCRIPTION", 3, false), ("DEBIT", 1.2, true), ("CREDIT", 1.2, true), ("BALANCE", 1.3, true)], rows,
            [$"{s.Account.Type} account. The balance grows with a {(s.Account.Type is "Asset" or "Expense" ? "debit" : "credit")}."]);
        var csv = new List<string[]> { new[] { "Ledger", s.Account.Code, s.Account.Name, s.From, s.To }, new[] { "Date", "Journal", "Description", "Debit", "Credit", "Balance" }, new[] { "", "", "Opening balance", "", "", Plain(s.Opening) } };
        csv.AddRange(s.Lines.Select(l => new[] { l.Date, l.JournalNumber, l.Description, Plain(l.Debit), Plain(l.Credit), Plain(l.Balance) }));
        csv.Add(["", "", "Closing balance", "", "", Plain(s.Closing)]);
        return FinResult<FinReportFile>.Ok(await FileAsync(table, csv, stem, "Ledger", format, ct));
    }

    private static void Section(List<string[]> rows, List<string[]> csv, string title, IReadOnlyList<StatementLine> lines, string totalLabel, decimal total)
    {
        rows.Add([title.ToUpperInvariant(), "", ""]);
        csv.Add([title, "", ""]);
        foreach (var l in lines) { rows.Add([l.Code, l.Name, Money(l.Amount)]); csv.Add([l.Code, l.Name, Plain(l.Amount)]); }
        rows.Add(["", totalLabel, Money(total)]);
        csv.Add(["", totalLabel, Plain(total)]);
    }

    private const int MonthsPerPdfTable = 6;

    private static string Percent(decimal part, decimal whole) => whole == 0m ? "" : (part / whole * 100m).ToString("0.0", CultureInfo.InvariantCulture) + "%";

    /// <summary>
    /// The Profit &amp; Loss as the screen lays it out: each section with its accounts and total, then the running result (gross profit, operating profit, net profit).
    /// A single period carries a share of revenue; a comparison carries the earlier period and the change; monthly carries one column a month and a total.
    /// </summary>
    public async Task<FinResult<FinReportFile>> ProfitAndLossAsync(string? from, string? to, string? columns, FinReportFormat format, CancellationToken ct)
    {
        var result = await ledger.ProfitAndLossAsync(from, to, columns, ct);
        if (result.Status != 200) return new(result.Status, Errors: result.Errors, Title: result.Title);
        var p = result.Value!;
        var compare = p.CompareFrom is not null;
        var monthly = p.Months is not null;
        var pdf = format == FinReportFormat.Pdf;
        // By month, the PDF prints six months to a table and shows whole dirhams so every figure fits an A4 page; the Excel and CSV keep one wide sheet with the fils.
        string Show(decimal v) => monthly && pdf ? v.ToString("N0", CultureInfo.InvariantCulture) : Money(v);
        var periodLabel = $"{Day(p.From)} to {Day(p.To)}";
        var compareLabel = compare ? $"{Day(p.CompareFrom!)} to {Day(p.CompareTo!)}" : "";

        (string, double, bool)[] head = monthly
            ? [("ACCOUNT", 2.6, false), .. p.Months!.Select(m => (m.Label.ToUpperInvariant(), 1.0, true)), ("TOTAL", 1.2, true)]
            : compare
                ? [("CODE", 0.7, false), ("ACCOUNT", 2.6, false), ("THIS PERIOD", 1.3, true), ("COMPARED WITH", 1.3, true), ("CHANGE", 1.2, true), ("CHANGE %", 0.9, true)]
                : [("CODE", 0.7, false), ("ACCOUNT", 2.8, false), ("AMOUNT", 1.4, true), ("% OF REVENUE", 1.1, true)];
        string[] csvHead = monthly
            ? ["Code", "Account", .. p.Months!.Select(m => m.Label), "Total"]
            : compare ? ["Code", "Account", "This period", "Compared with", "Change", "Change %"] : ["Code", "Account", "Amount", "% of revenue"];

        string[] Cells(string code, string name, decimal amount, decimal? earlier, IReadOnlyList<decimal>? months, bool plain)
        {
            Func<decimal, string> fmt = plain ? Plain : Show;
            // The CSV carries percentages as plain numbers (its header says %), so a spreadsheet reads them as numbers.
            Func<decimal, decimal, string> pct = plain ? (a, b) => Percent(a, b).TrimEnd('%') : Percent;
            return monthly
            ? [.. (pdf ? new[] { string.IsNullOrEmpty(code) ? name : $"{code} {name}" } : [code, name]), .. months!.Select(fmt), fmt(amount)]
            : compare
                ? [code, name, fmt(amount), fmt(earlier ?? 0m), fmt(amount - (earlier ?? 0m)), pct(amount - (earlier ?? 0m), Math.Abs(earlier ?? 0m))]
                : [code, name, fmt(amount), pct(amount, p.Revenue)];
        }

        var rows = new List<string[]>();
        var csv = new List<string[]> { new[] { "Profit and loss", p.From, p.To, "AED" } };
        if (compare) csv.Add(["Compared with", p.CompareFrom!, p.CompareTo!, ""]);
        csv.Add(csvHead);
        foreach (var b in p.Blocks)
        {
            if (b.Kind == "section")
            {
                rows.Add(monthly && pdf ? [b.Title.ToUpperInvariant()] : ["", b.Title.ToUpperInvariant()]);
                csv.Add(["", b.Title]);
                foreach (var l in b.Lines)
                {
                    rows.Add(Cells(l.Code, l.Name, l.Amount, l.Compare, l.Months, false));
                    csv.Add(Cells(l.Code, l.Name, l.Amount, l.Compare, l.Months, true));
                }
                if (b.Lines.Count == 0) { rows.Add(monthly && pdf ? ["Nothing in this period."] : ["", "Nothing in this period."]); }
                rows.Add(Cells("", "Total " + b.Title.ToLowerInvariant(), b.Amount, b.Compare, b.Months, false));
                csv.Add(Cells("", "Total " + b.Title.ToLowerInvariant(), b.Amount, b.Compare, b.Months, true));
            }
            else
            {
                rows.Add(Cells("", b.Title, b.Amount, b.Compare, b.Months, false));
                csv.Add(Cells("", b.Title, b.Amount, b.Compare, b.Months, true));
            }
        }

        // Rows shorter than the header (section headings) are padded so every row has a cell per column.
        rows = rows.Select(r => r.Length < head.Length ? [.. r, .. Enumerable.Repeat("", head.Length - r.Length)] : r).ToList();
        var notes = new List<string>();
        if (p.Revenue != 0m && !monthly) notes.Add($"Gross margin {Percent(p.GrossProfit, p.Revenue)} and net margin {Percent(p.NetProfit, p.Revenue)} of revenue.");
        if (compare) notes.Add($"Compared with {compareLabel}.");
        if (monthly && pdf) notes.Add("Amounts are rounded to whole dirhams; the Excel and CSV files carry the fils.");
        if (p.TaxEstimate is { } t)
        {
            // Two short lines: a PDF note is one line and does not wrap.
            notes.Add($"Corporate Tax estimate: AED {Money(t.Estimate)}, 9% of the profit before tax above AED {Money(t.Threshold)}" +
                      (t.Days < t.YearDays ? $" (AED 375,000 a year, for {t.Days} of {t.YearDays} days)." : "."));
            notes.Add("The estimate is not deducted above. The accountant confirms the real figure, including any relief.");
        }
        if (p.ManualJournals > 0) notes.Add($"Includes {p.ManualJournals} journal{(p.ManualJournals == 1 ? "" : "s")} posted by hand in this period.");
        if (p.TaxEstimate is { } te) csv.Add(["", "Corporate Tax estimate (not deducted)", Plain(te.Estimate)]);

        var stem = $"Profit_and_Loss_{p.From}_{p.To}";
        var subtitle = $"{periodLabel}{(compare ? $"  vs  {compareLabel}" : "")}  |  AED";
        var table = new StaffExportService.Table("PROFIT AND LOSS", subtitle, stem, head, rows, [.. notes]);
        if (!(monthly && pdf && p.Months!.Count > MonthsPerPdfTable))
            return FinResult<FinReportFile>.Ok(await FileAsync(table, csv, stem, "Profit and loss", format, ct));

        // Each row is [account, one cell a month, total]: cut it into tables of six months, the last carrying the total and the notes.
        var chunks = p.Months!.Select((m, i) => (m, i)).Chunk(MonthsPerPdfTable).ToList();
        var tables = chunks.Select((chunk, n) =>
        {
            var last = n == chunks.Count - 1;
            var columnsOf = chunk.Select(c => 1 + c.i).Concat(last ? [head.Length - 1] : []).ToArray();
            (string, double, bool)[] cols = [head[0], .. columnsOf.Select(c => head[c])];
            var cut = rows.Select(r => (string[])[r[0], .. columnsOf.Select(c => r[c])]).ToList();
            var title = n == 0 ? "PROFIT AND LOSS" : $"{chunk[0].m.Label} to {chunk[^1].m.Label}, with the total".ToUpperInvariant();
            return new StaffExportService.Table(title, subtitle, stem, cols, cut, last ? [.. notes] : []);
        }).ToList();
        var (company, phone) = await staffExports.FinanceCompanyAsync(ct);
        return FinResult<FinReportFile>.Ok(new(staffExports.BuildPdf(tables, company, Footer, phone), stem + ".pdf", AttendanceExportService.PdfType));
    }

    public async Task<FinReportFile> BalanceSheetAsync(string? asOf, FinReportFormat format, CancellationToken ct)
    {
        var b = await ledger.BalanceSheetAsync(asOf, ct);
        var stem = $"Balance_Sheet_{b.AsOf}";
        var rows = new List<string[]>();
        var csv = new List<string[]> { new[] { "Balance sheet", b.AsOf, "AED" }, new[] { "Code", "Account", "Amount" } };
        Section(rows, csv, "Assets", b.Assets, "Total assets", b.TotalAssets);
        Section(rows, csv, "Liabilities", b.Liabilities, "Total liabilities", b.TotalLiabilities);
        var equity = b.Equity.Append(new StatementLine("", "Profit retained to date", b.RetainedProfit)).ToList();
        Section(rows, csv, "Equity", equity, "Total equity", b.TotalEquity);
        rows.Add(["", "Total liabilities and equity", Money(b.TotalLiabilitiesAndEquity)]);
        csv.Add(["", "Total liabilities and equity", Plain(b.TotalLiabilitiesAndEquity)]);
        var table = new StaffExportService.Table("BALANCE SHEET", $"As at {Day(b.AsOf)}  |  AED", stem, [("CODE", 0.8, false), ("ACCOUNT", 3, false), ("AMOUNT", 1.4, true)], rows,
            [b.Balanced ? "Assets equal liabilities plus equity." : "Assets and liabilities plus equity differ: the books need attention.", "Profit retained to date is every revenue less every expense; there is no year-end closing yet."]);
        return await FileAsync(table, csv, stem, "Balance sheet", format, ct);
    }

    public async Task<FinReportFile> JournalsAsync(string? from, string? to, FinReportFormat format, CancellationToken ct)
    {
        var list = await ledger.JournalsAsync(from, to, null, null, ct);
        var stem = $"Journals_{(string.IsNullOrWhiteSpace(from) ? "start" : from)}_{(string.IsNullOrWhiteSpace(to) ? "today" : to)}";
        var flat = list.Items.Reverse().SelectMany(j => j.Lines.Select(l => (J: j, L: l))).ToList();
        var rows = flat.Select(x => new[] { Day(x.J.Date), x.J.Number, x.J.Description, $"{x.L.AccountCode} {x.L.AccountName}", x.L.Debit > 0 ? Money(x.L.Debit) : "", x.L.Credit > 0 ? Money(x.L.Credit) : "" }).ToList();
        var table = new StaffExportService.Table("JOURNALS", $"{list.Count} journals  |  AED", stem,
            [("DATE", 1, false), ("JOURNAL", 1.1, false), ("DESCRIPTION", 2.6, false), ("ACCOUNT", 2.4, false), ("DEBIT", 1.1, true), ("CREDIT", 1.1, true)], rows,
            list.Truncated ? ["Only the newest 500 journals are included. Narrow the dates for the rest."] : []);
        var csv = new List<string[]> { new[] { "Date", "Journal", "Description", "Account code", "Account", "Debit", "Credit", "Posted by hand" } };
        csv.AddRange(flat.Select(x => new[] { x.J.Date, x.J.Number, x.J.Description, x.L.AccountCode, x.L.AccountName, x.L.Debit > 0 ? Plain(x.L.Debit) : "", x.L.Credit > 0 ? Plain(x.L.Credit) : "", x.J.IsManual ? "Yes" : "No" }));
        return await FileAsync(table, csv, stem, "Journals", format, ct);
    }
}
