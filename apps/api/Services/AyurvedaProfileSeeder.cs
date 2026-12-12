using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HrPayroll.Api.Services;

/// <summary>
/// Starting data for an ayurvedic facility, applied when <c>Installation:Profile</c> is "ayurveda". The migrations seed the
/// first installation's company details and categories, so a new site replaces them before anything is recorded. It runs
/// once: any ledger account, entry or invoice means the books are already in use, and nothing is touched.
/// </summary>
public sealed class AyurvedaProfileSeeder(AppDbContext db, IOptions<InstallationOptions> installation, ILogger<AyurvedaProfileSeeder> logger)
{
    public const string Profile = "ayurveda";

    private sealed record Category(string? Replaces, string Kind, string Name, string Code, string? PnlGroup, bool NoVat = false);

    /// <summary>
    /// Each category with its ledger account. The codes below 5400 take the places of the standard chart's worker accounts,
    /// so the chart does not add those later.
    /// </summary>
    private static readonly Category[] Categories =
    [
        new("Company expenses", FinEntryKinds.Expense, "General expenses", "5400", null),
        new("Government-related procedures for workers", FinEntryKinds.Expense, "Licence and government fees", "5300", null, NoVat: true),
        new("Salary Advance", FinEntryKinds.Expense, "Salary Advance", "1510", null, NoVat: true),
        new("Monthly Salary", FinEntryKinds.Expense, "Monthly Salary", "5100", PnlGroups.CostOfRevenue, NoVat: true),
        new("Office Rent", FinEntryKinds.Expense, "Clinic rent", "5220", null),
        new("Dubai Insurance", FinEntryKinds.Expense, "Insurance", "5310", null),
        new("Commission for Labor", FinEntryKinds.Expense, "Therapist commission", "5320", PnlGroups.CostOfRevenue, NoVat: true),
        new(null, FinEntryKinds.Expense, "Medicines and herbs", "5200", PnlGroups.CostOfRevenue),
        new(null, FinEntryKinds.Expense, "Therapy oils and consumables", "5210", PnlGroups.CostOfRevenue),
        new(null, FinEntryKinds.Expense, "Utilities", "5410", null),
        new(null, FinEntryKinds.Expense, "Equipment and maintenance", "5420", null),
        new(null, FinEntryKinds.Expense, "Marketing", "5430", null),
        new("Other income", FinEntryKinds.Income, "Other income", "4100", null),
        new(null, FinEntryKinds.Income, "Consultation fees", "4110", null),
        new(null, FinEntryKinds.Income, "Treatment fees", "4120", null),
        new(null, FinEntryKinds.Income, "Medicine and product sales", "4130", null),
    ];

    private static readonly string[] Dropped = ["Worker Accommodation Rent", "Worker Transportation"];

    public async Task SeedAsync(CancellationToken ct = default)
    {
        if (!string.Equals(installation.Value.Profile, Profile, StringComparison.OrdinalIgnoreCase)) return;
        if (await db.LedgerAccounts.AnyAsync(ct) || await db.FinEntries.AnyAsync(ct) || await db.Invoices.AnyAsync(ct)) return;

        var name = installation.Value.Name;
        var existing = await db.FinCategories.ToListAsync(ct);
        foreach (var wanted in Categories)
        {
            var category = existing.SingleOrDefault(c => c.Kind == wanted.Kind && c.Name == (wanted.Replaces ?? wanted.Name));
            if (category is null) db.FinCategories.Add(category = new FinCategory { Kind = wanted.Kind });
            category.Name = wanted.Name;
            category.NoVat = wanted.NoVat;

            var type = wanted.Code == "1510" ? LedgerTypes.Asset : wanted.Kind == FinEntryKinds.Income ? LedgerTypes.Revenue : LedgerTypes.Expense;
            var account = new LedgerAccount
            {
                Code = wanted.Code, Name = wanted.Code == "1510" ? "Employee salary advances" : wanted.Code == "5100" ? "Salaries and wages" : wanted.Name,
                Type = type, PnlGroup = wanted.PnlGroup, CreatedUtc = DateTime.UtcNow,
            };
            db.LedgerAccounts.Add(account);
            await db.SaveChangesAsync(ct);
            category.LedgerAccountId = account.Id;
        }

        // Nothing has been recorded against them, so the worker categories are simply removed.
        db.FinCategories.RemoveRange(existing.Where(c => Dropped.Contains(c.Name)));

        var documents = await db.DocumentSettings.SingleAsync(s => s.Id == DocumentSettings.SingletonId, ct);
        documents.CompanyName = name;
        documents.CompanySubtitle = documents.CompanyNameAr = documents.Mobile = documents.Address1 = documents.Address2 = documents.Email = "";
        documents.SignerTitle = "Authorised Signatory";
        documents.NextInvoiceNumber = 1;
        documents.UpdatedUtc = DateTime.UtcNow;

        var payroll = await db.PayrollSettings.SingleAsync(s => s.Id == PayrollSettings.SingletonId, ct);
        payroll.CompanyName = name;
        payroll.Tagline = "Finance & accounts";
        payroll.ContactEmail = "";
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Applied the {Profile} starting data.", Profile);
    }
}
