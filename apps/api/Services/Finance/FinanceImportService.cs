using System.Globalization;
using ClosedXML.Excel;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace HrPayroll.Api.Services.Finance;

/// <summary>
/// Expenses or income from an Excel file, for the entries that were kept elsewhere before this app. The file is checked row by row first;
/// the import saves every good row at once, or nothing. Imported rows carry no receipt (they are marked "No receipt" until one is added by a correction).
/// </summary>
public sealed class FinanceImportService(AppDbContext db, IAuditLogger audit, IHttpContextAccessor http, TimeProvider time, FinancePeriodService periods)
{
    public const int MaxRows = 1000;
    public const long MaxBytes = 5 * 1024 * 1024;
    private const string LegacySource = "Excel import";

    private static string SourceFor(string kind) => kind == FinEntryKinds.Income ? "Excel income" : "Excel expenses";

    private static readonly string[] DateFormats = ["yyyy-MM-dd", "dd/MM/yyyy", "d/M/yyyy", "dd-MM-yyyy", "d-M-yyyy", "dd.MM.yyyy", "d MMM yyyy", "dd MMM yyyy"];

    private static string[] Headers(string kind) => ["Date", kind == FinEntryKinds.Income ? "Received from" : "Paid to", "Category", "Account", "Amount", "Reference", "Notes", "Source ID", "VAT treatment", "VAT type", "Amount includes VAT", "VAT recovery %"];

    /// <summary>An empty sheet with the right columns and one example row, so the person filling it in sees what is expected.</summary>
    public async Task<byte[]> TemplateAsync(string kind, CancellationToken ct)
    {
        var vatTypes = await db.FinTaxTypes.AsNoTracking().Where(t => t.IsActive).OrderBy(t => t.SortOrder).Select(t => t.Name).ToListAsync(ct);
        return Template(kind, vatTypes);
    }

    /// <summary>The template, with the active VAT type names as a dropdown on the VAT type column.</summary>
    public static byte[] Template(string kind, IReadOnlyList<string> vatTypes)
    {
        using var book = new XLWorkbook();
        var sheet = book.Worksheets.Add(kind == FinEntryKinds.Income ? "Income" : "Expenses");
        var headers = Headers(kind);
        for (var i = 0; i < headers.Length; i++)
        {
            sheet.Cell(1, i + 1).Value = headers[i];
            sheet.Cell(1, i + 1).Style.Font.Bold = true;
        }

        sheet.Cell(2, 1).Value = "2026-09-25";
        sheet.Cell(2, 2).Value = kind == FinEntryKinds.Income ? "One by Binghatti" : "M S K Luxuries Properties";
        sheet.Cell(2, 3).Value = kind == FinEntryKinds.Income ? "Other income" : "Worker Accommodation Rent";
        sheet.Cell(2, 4).Value = "Main bank account";
        sheet.Cell(2, 5).Value = 12000;
        sheet.Cell(2, 6).Value = "Cheque 000004";
        sheet.Cell(2, 7).Value = "Example row: delete it before importing";
        sheet.Cell(2, 8).Value = "EXAMPLE-000004";
        sheet.Cell(2, 9).Value = "No VAT";
        // Pick from the list: the sheet only offers the values the import understands.
        sheet.Range(2, 9, 1000, 9).CreateDataValidation().List("\"No VAT,With VAT\"", true);
        if (vatTypes.Count > 0)
        {
            // The names live on their own sheet, so the dropdown always matches the VAT types set up in the app.
            var lists = book.Worksheets.Add("Lists");
            lists.Cell(1, 1).Value = "VAT types";
            lists.Cell(1, 1).Style.Font.Bold = true;
            for (var i = 0; i < vatTypes.Count; i++) lists.Cell(i + 2, 1).Value = vatTypes[i];
            lists.Column(1).AdjustToContents();
            var validation = sheet.Range(2, 10, 1000, 10).CreateDataValidation();
            validation.List(lists.Range(2, 1, vatTypes.Count + 1, 1), true);
            validation.IgnoreBlanks = true;
        }

        sheet.Range(2, 11, 1000, 11).CreateDataValidation().List("\"Yes,No\"", true);
        sheet.Cell(1, 10).CreateComment().AddText("Only for With VAT rows. Use the name of a VAT type exactly as it appears in the entry form, for example Standard rated 5%. Left empty, the single standard rated type is used.");
        sheet.Cell(1, 11).CreateComment().AddText("Only for With VAT rows. Yes: the Amount already contains the VAT. No: VAT is added on top of the Amount. Left empty means Yes.");
        sheet.Cell(1, 12).CreateComment().AddText("Only for With VAT expenses. The share of the VAT the company can reclaim, 0 to 100. Left empty means 100.");
        // A second example shows a row with VAT: the amount is VAT-inclusive, 100% of the VAT is reclaimed.
        sheet.Cell(3, 1).Value = "2026-09-26";
        sheet.Cell(3, 2).Value = kind == FinEntryKinds.Income ? "One by Binghatti" : "Office supplies trading";
        sheet.Cell(3, 3).Value = kind == FinEntryKinds.Income ? "Other income" : "Office Rent";
        sheet.Cell(3, 4).Value = "Main bank account";
        sheet.Cell(3, 5).Value = 105;
        sheet.Cell(3, 6).Value = "INV-1001";
        sheet.Cell(3, 7).Value = "Example row: delete it before importing";
        sheet.Cell(3, 8).Value = "EXAMPLE-INV-1001";
        sheet.Cell(3, 9).Value = "With VAT";
        sheet.Cell(3, 10).Value = "Standard Rated (VAT)";
        sheet.Cell(3, 11).Value = "Yes";
        if (kind != FinEntryKinds.Income) sheet.Cell(3, 12).Value = 100;
        sheet.Columns().AdjustToContents();

        var help = book.Worksheets.Add("How to fill");
        string[][] lines =
        [
            ["Column", "What to enter"],
            ["Date", "The transaction date, for example 2026-09-25. It cannot be in the future, before the account opened, or in a locked month."],
            [kind == FinEntryKinds.Income ? "Received from" : "Paid to", "The name of the " + (kind == FinEntryKinds.Income ? "payer" : "payee") + ", up to 120 characters."],
            ["Category", "The name of an active " + (kind == FinEntryKinds.Income ? "income" : "expense") + " category, exactly as in the app."],
            ["Account", "The name of an active account, exactly as in the app."],
            ["Amount", "A positive number. With VAT rows, see Amount includes VAT."],
            ["Reference / Notes", "Optional. Reference up to 60 characters, notes up to 2,000."],
            ["Source ID", "Required. The original invoice or transaction number, unique for each transaction (up to 40 characters). It stops the same row being imported twice."],
            ["VAT treatment", "Required. Choose No VAT (the amount is saved as it is) or With VAT (the VAT is worked out and recorded for the VAT return)."],
            ["VAT type", "With VAT rows only. The VAT type name as it appears in the entry form, such as Standard Rated (VAT), Zero Rated, Exempt or Reverse Charges (VAT). Empty uses the single Standard rated type."],
            ["Amount includes VAT", "With VAT rows only. Yes: the Amount already contains the VAT (the total paid). No: VAT is added on top of the Amount. Empty means Yes."],
            ["VAT recovery %", "With VAT expenses only. The share of the VAT the company can reclaim, from 0 to 100. Empty means 100."],
            ["", ""],
            ["Before you import", "Delete the two example rows. Nothing is imported unless every row is correct."],
        ];
        for (var r = 0; r < lines.Length; r++)
        {
            help.Cell(r + 1, 1).Value = lines[r][0];
            help.Cell(r + 1, 2).Value = lines[r][1];
        }

        help.Row(1).Style.Font.Bold = true;
        help.Column(1).Width = 24;
        help.Column(2).Width = 110;
        help.Column(2).Style.Alignment.WrapText = true;
        help.Column(1).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
        help.Column(2).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
        sheet.SetTabActive();
        using var stream = new MemoryStream();
        book.SaveAs(stream);
        return stream.ToArray();
    }

    private static string? Text(IXLCell cell) => cell.IsEmpty() ? null : FinanceRules.Clean(cell.GetFormattedString());

    private static bool TryDate(IXLCell cell, out DateOnly date)
    {
        date = default;
        if (cell.IsEmpty()) return false;
        if (cell.DataType == XLDataType.DateTime) { date = DateOnly.FromDateTime(cell.GetDateTime()); return true; }
        return DateOnly.TryParseExact(cell.GetFormattedString().Trim(), DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out date);
    }

    private static bool TryAmount(IXLCell cell, out decimal amount)
    {
        amount = 0;
        if (cell.IsEmpty()) return false;
        if (cell.DataType == XLDataType.Number) { amount = Convert.ToDecimal(cell.GetDouble(), CultureInfo.InvariantCulture); return true; }
        var text = cell.GetFormattedString().Replace("AED", "", StringComparison.OrdinalIgnoreCase).Replace(",", "").Trim();
        return decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out amount);
    }

    private static bool TryYesNo(string? text, out bool value)
    {
        value = true;
        if (text is null) return true;
        if (text.Equals("Yes", StringComparison.OrdinalIgnoreCase) || text.Equals("Y", StringComparison.OrdinalIgnoreCase)) return true;
        if (text.Equals("No", StringComparison.OrdinalIgnoreCase) || text.Equals("N", StringComparison.OrdinalIgnoreCase)) { value = false; return true; }
        return false;
    }

    public async Task<FinResult<FinImportResult>> RunAsync(string kind, Stream file, bool commit, CancellationToken ct)
    {
        XLWorkbook book;
        try { book = new XLWorkbook(file); }
        catch (Exception ex) when (ex is not OperationCanceledException) { return FinResult<FinImportResult>.Invalid("file", "That file could not be read. Use an Excel .xlsx file."); }

        using (book)
        {
            var sheet = book.Worksheets.FirstOrDefault();
            var headerRow = sheet?.FirstRowUsed();
            if (sheet is null || headerRow is null) return FinResult<FinImportResult>.Invalid("file", "The file is empty.");

            // Columns are found by their heading, so their order does not matter.
            var columns = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (var cell in headerRow.CellsUsed()) columns.TryAdd(cell.GetString().Trim(), cell.Address.ColumnNumber);
            var partyHeader = Headers(kind)[1];
            var required = new[] { "Date", partyHeader, "Category", "Account", "Amount", "Source ID", "VAT treatment" };
            var missing = required.Where(h => !columns.ContainsKey(h)).ToList();
            if (missing.Count > 0) return FinResult<FinImportResult>.Invalid("file", $"The first row must have these headings: {string.Join(", ", required)}. Missing: {string.Join(", ", missing)}.");

            var dataRows = sheet.RowsUsed().Where(r => r.RowNumber() > headerRow.RowNumber()).ToList();
            if (dataRows.Count == 0) return FinResult<FinImportResult>.Invalid("file", "The file has no rows under the headings.");
            if (dataRows.Count > MaxRows) return FinResult<FinImportResult>.Invalid("file", $"Import at most {MaxRows} rows at a time.");

            var categories = await db.FinCategories.AsNoTracking().Where(c => c.Kind == kind).ToListAsync(ct);
            var accounts = await db.FinAccounts.AsNoTracking().ToListAsync(ct);
            var taxTypes = await db.FinTaxTypes.AsNoTracking().Where(t => t.IsActive).OrderBy(t => t.SortOrder).ToListAsync(ct);
            var today = FinanceRules.Today(time);
            var lockedCache = new Dictionary<(int, int), string?>();

            string? Cell(IXLRow r, string heading) => columns.TryGetValue(heading, out var c) ? Text(r.Cell(c)) : null;
            var parsed = new List<(IXLRow Row, DateOnly? Date, string? Party, FinCategory? Category, FinAccount? Account, decimal? Amount, string? Reference, string? Notes, string? SourceId, List<string> Problems, FinTaxType? Tax, bool Inclusive, decimal Recovery, decimal TaxAmount)>();
            foreach (var row in dataRows)
            {
                var problems = new List<string>();
                DateOnly? date = null;
                if (!TryDate(row.Cell(columns["Date"]), out var d)) problems.Add("The date is missing or not a date.");
                else if (d > today) problems.Add("The date is in the future.");
                else date = d;

                var party = Cell(row, partyHeader);
                if (party is null) problems.Add(kind == FinEntryKinds.Income ? "Who it was received from is missing." : "Who was paid is missing.");
                else if (party.Length > 120) problems.Add("The name is longer than 120 characters.");

                var categoryName = Cell(row, "Category");
                var category = categoryName is null ? null : categories.FirstOrDefault(c => string.Equals(c.Name, categoryName, StringComparison.OrdinalIgnoreCase));
                if (categoryName is null) problems.Add("The category is missing.");
                else if (category is null) problems.Add($"There is no {kind.ToLowerInvariant()} category called \"{categoryName}\".");
                else if (!category.IsActive) problems.Add($"The category \"{category.Name}\" is switched off.");

                var accountName = Cell(row, "Account");
                var account = accountName is null ? null : accounts.FirstOrDefault(a => string.Equals(a.Name, accountName, StringComparison.OrdinalIgnoreCase));
                if (accountName is null) problems.Add("The account is missing.");
                else if (account is null) problems.Add($"There is no account called \"{accountName}\".");
                else if (!account.IsActive) problems.Add($"The account \"{account.Name}\" is switched off.");
                else if (date is { } dd && dd < account.OpeningDate) problems.Add($"{account.Name} opens on {FinanceRules.Format(account.OpeningDate)}. The date cannot be earlier.");

                decimal? amount = null;
                if (!TryAmount(row.Cell(columns["Amount"]), out var a)) problems.Add("The amount is missing or not a number.");
                else if (FinanceRules.AmountError(a) is { } amountError) problems.Add(amountError);
                else amount = a;
                var typedAmount = amount;

                var reference = Cell(row, "Reference");
                if (reference?.Length > 60) problems.Add("The reference is longer than 60 characters.");
                var notes = Cell(row, "Notes");
                if (notes?.Length > 2000) problems.Add("The notes are longer than 2,000 characters.");

                if (date is { } when)
                {
                    var key = (when.Year, when.Month);
                    if (!lockedCache.TryGetValue(key, out var locked)) lockedCache[key] = locked = await periods.LockedMessageAsync(when, ct);
                    if (locked is not null) problems.Add(locked);
                }

                var sourceId = Cell(row, "Source ID")?.ToUpperInvariant();
                if (sourceId is null || sourceId.Length > 40)
                    problems.Add("Enter the original transaction ID (up to 40 characters).");
                // VAT: "No VAT" saves the amount as it is. "With VAT" needs a VAT type; the amount is then split into net and VAT the way the entry form does it.
                var vatTreatment = Cell(row, "VAT treatment");
                var vatTypeName = Cell(row, "VAT type");
                FinTaxType? tax = null;
                var inclusive = true;
                var recovery = 100m;
                var taxAmount = 0m;
                if (string.Equals(vatTreatment, "No VAT", StringComparison.OrdinalIgnoreCase))
                {
                    if (vatTypeName is not null) problems.Add("A VAT type is filled in, but VAT treatment is No VAT. Change VAT treatment to With VAT, or clear the VAT type.");
                }
                else if (string.Equals(vatTreatment, "With VAT", StringComparison.OrdinalIgnoreCase))
                {
                    var names = string.Join(", ", taxTypes.Select(t => t.Name));
                    if (vatTypeName is null)
                    {
                        var standard = taxTypes.Where(t => t.Treatment == FinTaxTreatments.Standard).ToList();
                        if (standard.Count == 1) tax = standard[0];
                        else problems.Add($"Choose the VAT type. Available: {names}.");
                    }
                    else
                    {
                        tax = taxTypes.FirstOrDefault(t => string.Equals(t.Name, vatTypeName, StringComparison.OrdinalIgnoreCase));
                        if (tax is null) problems.Add($"There is no VAT type called \"{vatTypeName}\". Available: {names}.");
                    }

                    if (!TryYesNo(Cell(row, "Amount includes VAT"), out inclusive)) problems.Add("Amount includes VAT must be Yes or No.");

                    var recoveryText = Cell(row, "VAT recovery %");
                    if (recoveryText is not null)
                    {
                        if (!decimal.TryParse(recoveryText.Replace("%", "").Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out recovery) || recovery < 0m || recovery > 100m || !FinanceCalculator.IsMoney(recovery))
                            problems.Add("VAT recovery % must be a number from 0 to 100.");
                        else if (kind == FinEntryKinds.Income && recovery != 100m) problems.Add("VAT recovery applies only to expenses.");
                    }

                    if (tax is not null && typedAmount is { } typed && problems.Count == 0)
                    {
                        (var gross, _, taxAmount) = FinanceCalculator.Vat(typed, tax.Treatment, tax.Rate, inclusive);
                        if (FinanceRules.AmountError(gross) is { } grossError) problems.Add(grossError);
                        else amount = gross;
                    }
                }
                else problems.Add(vatTreatment is null
                    ? "VAT treatment is empty. Choose No VAT or With VAT."
                    : $"VAT treatment \"{vatTreatment}\" is not recognised. Choose No VAT or With VAT.");

                parsed.Add((row, date, party, category, account, amount, reference, notes, sourceId, problems, tax, inclusive, recovery, taxAmount));
            }

            var source = SourceFor(kind);
            var sourceIds = parsed.Where(p => p.SourceId is not null).Select(p => p.SourceId!).Distinct().ToArray();
            var imported = (await db.FinEntries.AsNoTracking().Where(e => e.ExternalSource == source && e.ExternalId != null && sourceIds.Contains(e.ExternalId))
                .ToListAsync(ct)).ToDictionary(e => e.ExternalId!, StringComparer.OrdinalIgnoreCase);
            // Old imports have generated IDs. Surface possible matches for reconciliation rather than guessing they are duplicates.
            var minDate = parsed.Min(p => p.Date);
            var maxDate = parsed.Max(p => p.Date);
            var legacy = minDate.HasValue && maxDate.HasValue
                ? await db.FinEntries.AsNoTracking().Where(e => e.ExternalSource == LegacySource && e.Kind == kind &&
                    e.Status != FinStatuses.Voided && e.EntryDate >= minDate.Value && e.EntryDate <= maxDate.Value).ToListAsync(ct)
                : [];
            var legacyKeys = legacy.Select(e => (e.EntryDate, e.AccountId, e.Amount, e.Party.ToUpperInvariant())).ToHashSet();

            var seen = new Dictionary<string, (DateOnly Date, string Party, int Category, int Account, decimal Amount, string Reference, string Notes)>(StringComparer.OrdinalIgnoreCase);
            var result = new List<FinImportRow>();
            var ready = new List<(DateOnly Date, string Party, FinCategory Category, FinAccount Account, decimal Amount, string? Reference, string? Notes, string SourceId, FinTaxType? Tax, bool Inclusive, decimal Recovery, decimal TaxAmount)>();
            foreach (var p in parsed)
            {
                var status = "Ready";
                var problems = p.Problems;
                if (problems.Count > 0) status = "Error";
                else
                {
                    var sourceId = p.SourceId!;
                    var row = (p.Date!.Value, p.Party!.ToUpperInvariant(), p.Category!.Id, p.Account!.Id, p.Amount!.Value, p.Reference ?? "", p.Notes ?? "");
                    if (imported.TryGetValue(sourceId, out var prior))
                    {
                        var priorRow = (prior.EntryDate, prior.Party.ToUpperInvariant(), prior.CategoryId, prior.AccountId, prior.Amount, prior.Reference ?? "", prior.Notes ?? "");
                        if (row == priorRow) { status = "Duplicate"; problems = ["This source ID has already been imported."]; }
                        else
                        {
                            status = "Error";
                            var differs = new List<string>();
                            if (row.Item1 != priorRow.EntryDate) differs.Add($"date (saved {FinanceRules.Format(prior.EntryDate)})");
                            if (row.Item2 != priorRow.Item2) differs.Add($"name (saved \"{prior.Party}\")");
                            if (row.Item3 != prior.CategoryId) differs.Add("category");
                            if (row.Item4 != prior.AccountId) differs.Add("account");
                            if (row.Item5 != prior.Amount) differs.Add($"amount (saved {prior.Amount:N2})");
                            if (row.Item6 != priorRow.Item6) differs.Add("reference");
                            if (row.Item7 != priorRow.Item7) differs.Add("notes");
                            problems = [$"Source ID {sourceId} is already saved as {prior.EntryNo} and differs in: {string.Join(", ", differs)}. " +
                                "If it is the same transaction, remove this row. If it is a different one, give it its own Source ID."];
                        }
                    }
                    else if (legacyKeys.Contains((row.Item1, row.Item4, row.Item5, row.Item2)))
                    {
                        status = "Error";
                        problems = ["This may match an older import without a source ID. Reconcile it against the existing books before importing."];
                    }
                    else if (seen.TryGetValue(sourceId, out var earlier))
                    {
                        status = earlier == row ? "Duplicate" : "Error";
                        problems = [earlier == row ? "This source ID repeats the same transaction in this file." : $"Source ID {sourceId} is used on a different transaction earlier in this file. Give each transaction its own Source ID."];
                    }
                    else
                    {
                        seen.Add(sourceId, row);
                        ready.Add((p.Date.Value, p.Party, p.Category, p.Account, p.Amount.Value, p.Reference, p.Notes, sourceId, p.Tax, p.Inclusive, p.Recovery, p.TaxAmount));
                    }
                }

                result.Add(new FinImportRow(
                    p.Row.RowNumber(), p.Date is { } d ? FinanceRules.Format(d) : null, p.Party, p.Category?.Name, p.Account?.Name, p.Amount, p.Reference, p.Notes, status, problems));
            }

            var errors = result.Count(r => r.Status == "Error");
            var summary = new FinImportResult(result, ready.Count, result.Count(r => r.Status == "Duplicate"), errors, ready.Sum(r => r.Amount), 0);
            if (!commit) return FinResult<FinImportResult>.Ok(summary);
            if (errors > 0) return FinResult<FinImportResult>.Invalid("file", $"{errors} row{(errors == 1 ? " has a" : "s have")} problem{(errors == 1 ? "" : "s")}. Fix {(errors == 1 ? "it" : "them")} in the file and upload it again. Nothing was imported.");
            if (ready.Count == 0) return FinResult<FinImportResult>.Invalid("file", "There is nothing new to import.");

            var actor = FinanceRules.Actor(http);
            var now = DateTime.UtcNow;
            var batch = Guid.NewGuid().ToString("N")[..10];
            var (sequence, prefix) = kind == FinEntryKinds.Income ? ("FinIncomeNo", "INC-") : ("FinExpenseNo", "EXP-");
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            foreach (var r in ready)
            {
                await using var command = db.Database.GetDbConnection().CreateCommand();
                command.Transaction = transaction.GetDbTransaction();
                command.CommandText = $"SELECT NEXT VALUE FOR {sequence}";   // one of two constants above
                var number = Convert.ToInt32(await command.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
                var entry = new FinEntry
                {
                    Kind = kind, EntryNo = prefix + number.ToString("000000"), EntryDate = r.Date, CategoryId = r.Category.Id, Party = r.Party, AccountId = r.Account.Id,
                    Amount = r.Amount, Reference = r.Reference, Notes = r.Notes, CreatedBy = actor, CreatedUtc = now, ExternalSource = source, ExternalId = r.SourceId,
                    TaxTypeId = r.Tax?.Id, TaxRate = r.Tax?.Rate ?? 0m, TaxAmount = r.TaxAmount, TaxInclusive = r.Inclusive, RecoverableTaxPercent = r.Recovery,
                    NoVatChosen = r.Tax is null,   // the sheet requires "No VAT" or "With VAT" on every row
                };
                entry.Lines.Add(new FinEntryLine { CategoryId = r.Category.Id, Amount = r.Amount });
                db.FinEntries.Add(entry);
            }

            audit.Write("FinImportCompleted", entityType: nameof(FinEntry), entityId: batch,
                details: new { kind, imported = ready.Count, skippedDuplicates = summary.Duplicates, total = summary.ReadyTotal });
            try
            {
                await db.SaveChangesAsync(ct);
                await transaction.CommitAsync(ct);
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
            {
                return FinResult<FinImportResult>.Conflict("Another import saved one of these source IDs. Preview the file again. Nothing from this attempt was imported.");
            }
            return FinResult<FinImportResult>.Ok(summary with { Imported = ready.Count });
        }
    }
}
