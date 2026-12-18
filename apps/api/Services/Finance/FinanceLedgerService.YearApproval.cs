using System.Security.Cryptography;
using System.Text;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

// Partner approval of a year before it can be closed. The approval records and the screens are in FinanceYearApprovalService; the books
// only need to know the year's fingerprint (to tell whether anything moved since the partners looked) and whether the gate is open.
public sealed partial class FinanceLedgerService
{
    /// <summary>The year's result and a hash of its income, expenses and journal lines. Any posting, voiding or correction dated in the year changes it.</summary>
    public async Task<(decimal Revenue, decimal Expenses, string Fingerprint)> YearFingerprintAsync(int year, CancellationToken ct)
    {
        var (revenue, expenses, _) = await YearResultAsync(year, ct);
        var from = new DateOnly(year, 1, 1);
        var to = new DateOnly(year, 12, 31);
        var lines = await db.JournalLines.AsNoTracking()
            .Where(l => l.Journal.Date >= from && l.Journal.Date <= to && l.Journal.SourceType != JournalSources.YearEnd)
            .GroupBy(_ => 1).Select(g => new { Count = g.Count(), Debit = g.Sum(l => l.Debit), Credit = g.Sum(l => l.Credit) }).FirstOrDefaultAsync(ct);
        var text = string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{year}|{revenue}|{expenses}|{lines?.Count ?? 0}|{lines?.Debit ?? 0m}|{lines?.Credit ?? 0m}");
        return (revenue, expenses, Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant());
    }

    /// <summary>Why the partners' approval stops the year being closed, or null when it does not (no active partners, or every one has approved the figures as they are now).</summary>
    private async Task<string?> ApprovalBlockerAsync(int year, CancellationToken ct)
    {
        var partners = await db.FinPartners.AsNoTracking().Where(p => p.IsActive).OrderBy(p => p.SortOrder).ThenBy(p => p.Name).Select(p => new { p.Id, p.Name }).ToListAsync(ct);
        if (partners.Count == 0) return null;
        var request = await db.FinYearApprovalRequests.AsNoTracking().Include(r => r.Approvals)
            .Where(r => r.Year == year && r.Status == FinYearApprovalStatuses.Open).OrderByDescending(r => r.Id).FirstOrDefaultAsync(ct);
        if (request is null) return $"The partners must approve {year} before it is closed. Send it to them for approval first.";
        var (_, _, fingerprint) = await YearFingerprintAsync(year, ct);
        if (fingerprint != request.Fingerprint) return $"The books for {year} changed after the partners were asked to approve. Send {year} for approval again.";
        var waiting = partners.Where(p => request.Approvals.All(a => a.PartnerId != p.Id)).Select(p => p.Name).ToList();
        return waiting.Count == 0 ? null : $"Waiting for {waiting.Count} of {partners.Count} partner{(partners.Count == 1 ? "" : "s")} to approve {year}: {string.Join(", ", waiting)}.";
    }
}
