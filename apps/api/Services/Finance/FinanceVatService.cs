using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

/// <summary>The VAT return figures for a period: what was charged on sales, what was paid on purchases, and the difference.</summary>
public sealed class FinanceVatService(AppDbContext db, TimeProvider time)
{
    public async Task<FinResult<FinVatReport>> BuildAsync(string? from, string? to, CancellationToken ct)
    {
        var today = FinanceRules.Today(time);
        var errors = new Dictionary<string, string[]>();
        var end = today;
        var start = new DateOnly(today.Year, today.Month, 1);
        if (!string.IsNullOrWhiteSpace(from) && !FinanceRules.TryParseDate(from, out start)) errors["from"] = ["Use the date form yyyy-MM-dd."];
        if (!string.IsNullOrWhiteSpace(to) && !FinanceRules.TryParseDate(to, out end)) errors["to"] = ["Use the date form yyyy-MM-dd."];
        if (errors.Count == 0)
        {
            if (end > today) errors["to"] = ["The report cannot end in the future."];
            else if (start > end) errors["to"] = ["The end date cannot be before the start date."];
            else if (end.DayNumber - start.DayNumber >= 1830) errors["from"] = ["A report covers at most 5 years."];
        }

        if (errors.Count > 0) return FinResult<FinVatReport>.Invalid(errors);

        var entries = await db.FinEntries.AsNoTracking()
            .Where(e => e.Status == FinStatuses.Active && e.InvoiceId == null && e.BillId == null && e.CategoryId != FinanceRules.VatPaymentCategoryId && e.CategoryId != FinanceRules.VatRefundCategoryId && (e.Kind == FinEntryKinds.Expense || e.Kind == FinEntryKinds.Income) && e.EntryDate >= start && e.EntryDate <= end)
            .Select(e => new { e.Kind, e.TaxTypeId, e.Amount, e.TaxAmount, e.RecoverableTaxPercent, Source = e.Kind, e.Id, Number = e.EntryNo, Date = e.EntryDate, e.Party }).ToListAsync(ct);
        var list = entries.ToList();
        // Tax invoices carry their VAT from the day they are issued (the tax point), whether or not they have been paid. A payment on one adds nothing here.
        var types = await db.FinTaxTypes.AsNoTracking().OrderBy(t => t.SortOrder).ToListAsync(ct);
        // One row for each VAT type on the invoice, so a mixed invoice is reported under each of them.
        foreach (var i in await db.InvoiceLines.AsNoTracking()
            .Where(l => l.Invoice.Status == InvoiceStatuses.Issued && l.Invoice.InvoiceDate >= start && l.Invoice.InvoiceDate <= end)
            .GroupBy(l => new { l.InvoiceId, l.Invoice.Number, l.Invoice.InvoiceDate, l.Invoice.ClientName, l.VatTreatment })
            .Select(g => new { g.Key.InvoiceId, g.Key.Number, g.Key.InvoiceDate, g.Key.ClientName, g.Key.VatTreatment, Total = g.Sum(l => l.Amount), Vat = g.Sum(l => l.Vat) })
            .ToListAsync(ct))
            list.Add(new { Kind = FinEntryKinds.Income, TaxTypeId = types.FirstOrDefault(t => t.Treatment == i.VatTreatment)?.Id, Amount = i.Total, TaxAmount = i.Vat, RecoverableTaxPercent = 100m, Source = "Invoice", Id = i.InvoiceId, Number = i.Number ?? "", Date = i.InvoiceDate, Party = i.ClientName });
        // Supplier bills carry their VAT from the bill date, whether or not they have been paid. A payment on one adds nothing here.
        foreach (var b in await db.FinBills.AsNoTracking().Where(b => b.Status == FinBillStatuses.Open && b.BillDate >= start && b.BillDate <= end).Select(b => new { b.TaxTypeId, b.Total, b.TaxAmount, b.RecoverableTaxPercent, b.Id, b.BillNo, b.BillDate, b.SupplierName }).ToListAsync(ct))
            list.Add(new { Kind = FinEntryKinds.Expense, b.TaxTypeId, Amount = b.Total, b.TaxAmount, b.RecoverableTaxPercent, Source = "Bill", b.Id, Number = b.BillNo, Date = b.BillDate, Party = b.SupplierName });
        entries = list;

        List<FinVatRow> Rows(string kind) => types
            .Select(t =>
            {
                var mine = entries.Where(e => e.Kind == kind && e.TaxTypeId == t.Id).ToList();
                // Standard VAT sits inside the amount, so the net is the amount less the VAT. Every other type carries the amount as it is.
                var lines = mine.OrderBy(e => e.Date).ThenBy(e => e.Number)
                    .Select(e => new FinVatLine(e.Source, e.Id, e.Number, FinanceRules.Format(e.Date), e.Party,
                        t.Treatment == FinTaxTreatments.Standard ? e.Amount - e.TaxAmount : e.Amount, e.TaxAmount, FinanceRules.RecoverableVat(e.TaxAmount, e.RecoverableTaxPercent)))
                    .ToList();
                return new FinVatRow(t.Id, t.Name, t.Treatment, t.Rate, lines.Count, lines.Sum(l => l.Net), lines.Sum(l => l.Vat), lines.Sum(l => l.RecoverableVat), lines);
            })
            .Where(r => r.Count > 0).ToList();

        FinVatUnrecorded Unrecorded(string kind) { var m = entries.Where(e => e.Kind == kind && e.TaxTypeId == null).ToList(); return new(m.Count, m.Sum(e => e.Amount)); }

        var sales = Rows(FinEntryKinds.Income);
        var purchases = Rows(FinEntryKinds.Expense);
        var reverse = purchases.Where(r => r.Treatment == FinTaxTreatments.ReverseCharge).Sum(r => r.Vat);
        var output = sales.Where(r => r.Treatment == FinTaxTreatments.Standard).Sum(r => r.Vat) + reverse;
        var input = purchases.Where(r => r.Treatment is FinTaxTreatments.Standard or FinTaxTreatments.ReverseCharge).Sum(r => r.RecoverableVat);
        return FinResult<FinVatReport>.Ok(new(FinanceRules.Format(start), FinanceRules.Format(end), sales, purchases, output, input, output - input, Unrecorded(FinEntryKinds.Income), Unrecorded(FinEntryKinds.Expense)));
    }
}
