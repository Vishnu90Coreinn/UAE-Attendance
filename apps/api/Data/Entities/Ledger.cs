namespace HrPayroll.Api.Data.Entities;

// Phase 4: the double-entry ledger. Journals are derived from the finance records and are never edited: a change is a reversing journal.

public static class LedgerTypes
{
    public const string Asset = "Asset";
    public const string Liability = "Liability";
    public const string Equity = "Equity";
    public const string Revenue = "Revenue";
    public const string Expense = "Expense";
    public static readonly string[] All = [Asset, Liability, Equity, Revenue, Expense];

    /// <summary>Assets and expenses grow with a debit; the others grow with a credit.</summary>
    public static bool DebitNormal(string type) => type is Asset or Expense;
}

/// <summary>
/// Where an income or expense account sits on the Profit &amp; Loss. Revenue accounts are Revenue or OtherIncome; expense accounts are CostOfRevenue (direct costs),
/// Operating, FinanceCost or IncomeTax. Balance-sheet accounts have none. An account without a choice uses the default for its type.
/// </summary>
public static class PnlGroups
{
    public const string Revenue = "Revenue";
    public const string OtherIncome = "OtherIncome";
    public const string CostOfRevenue = "CostOfRevenue";
    public const string Operating = "Operating";
    public const string FinanceCost = "FinanceCost";
    public const string IncomeTax = "IncomeTax";

    public static string[] For(string type) => type switch
    {
        LedgerTypes.Revenue => [Revenue, OtherIncome],
        LedgerTypes.Expense => [CostOfRevenue, Operating, FinanceCost, IncomeTax],
        _ => [],
    };

    public static string? Default(string type) => type switch { LedgerTypes.Revenue => Revenue, LedgerTypes.Expense => Operating, _ => null };

    /// <summary>The group an account reports under: its own choice when that suits its type, otherwise the default.</summary>
    public static string? Effective(string type, string? chosen) => chosen is not null && For(type).Contains(chosen) ? chosen : Default(type);
}

public static class JournalSources
{
    public const string Entry = "Entry";

    /// <summary>Salary advances taken back when the salary was paid: from "owed back by staff" to salary cost. The source id is the salary payment.</summary>
    public const string SalaryAdvance = "SalaryAdv";
    public const string Transfer = "Transfer";

    /// <summary>An account's opening balance (SourceId is the account).</summary>
    public const string Opening = "Opening";

    /// <summary>A partner's opening capital (SourceId is the partner).</summary>
    public const string PartnerOpening = "PartnerOpen";
    public const string Manual = "Manual";

    /// <summary>A tax credit note (SourceId is the credit note).</summary>
    public const string CreditNote = "CreditNote";

    /// <summary>A cheque issued or received: it moves money between the bank and "cheques payable" or "cheques receivable" until it clears.</summary>
    public const string Cheque = "Cheque";

    /// <summary>The closing journal of a financial year (SourceId is the year): income and expenses move to retained earnings.</summary>
    public const string YearEnd = "YearEnd";

    /// <summary>An issued tax invoice (SourceId is the invoice): receivable, sales and VAT.</summary>
    public const string Invoice = "Invoice";

    /// <summary>A supplier bill (SourceId is the bill): cost, VAT and what we owe.</summary>
    public const string Bill = "Bill";
}

/// <summary>One account in the chart of accounts. Never deleted, only switched off.</summary>
public sealed class LedgerAccount
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string Type { get; set; } = LedgerTypes.Asset;
    public bool IsActive { get; set; } = true;

    /// <summary>Where a revenue or expense account sits on the Profit &amp; Loss (<see cref="PnlGroups"/>); null uses the default for its type.</summary>
    public string? PnlGroup { get; set; }

    /// <summary>True for the accounts the system needs (opening balance equity); they cannot be switched off.</summary>
    public bool IsSystem { get; set; }
    public DateTime CreatedUtc { get; set; }
}

/// <summary>
/// One balanced posting, made from a source record. <see cref="Part"/> is "Post" or "Reversal"; a reversal swaps every debit and credit of the
/// posting it undoes. A source can be posted again (a higher <see cref="Revision"/>) after an opening balance changes.
/// </summary>
public sealed class Journal
{
    public int Id { get; set; }

    /// <summary>JNL-000001.</summary>
    public string Number { get; set; } = "";
    public DateOnly Date { get; set; }
    public string SourceType { get; set; } = JournalSources.Entry;
    public int SourceId { get; set; }
    public int Revision { get; set; }
    public string Part { get; set; } = "Post";
    public string Description { get; set; } = "";
    public int? ReversesJournalId { get; set; }

    /// <summary>Who posted it by hand; null for the journals the system derives.</summary>
    public string? CreatedBy { get; set; }
    public DateTime CreatedUtc { get; set; }
    public List<JournalLine> Lines { get; set; } = [];
}

public sealed class JournalLine
{
    public int Id { get; set; }
    public int JournalId { get; set; }
    public Journal Journal { get; set; } = null!;
    public int LedgerAccountId { get; set; }
    public LedgerAccount LedgerAccount { get; set; } = null!;
    public decimal Debit { get; set; }
    public decimal Credit { get; set; }
    public string? Memo { get; set; }
}

/// <summary>
/// A journal the accountant wants made every month (prepaid rent or insurance spread over its term, depreciation, a regular accrual). Each month it comes due, it is posted as an
/// ordinary manual journal. The template is never deleted, only stopped.
/// </summary>
public sealed class RecurringJournal
{
    public int Id { get; set; }
    public string Description { get; set; } = "";

    /// <summary>1 to 31. A month with fewer days uses its last day.</summary>
    public int DayOfMonth { get; set; }

    /// <summary>The first day of the first month it posts in.</summary>
    public DateOnly StartMonth { get; set; }

    /// <summary>The first day of the last month it posts in; null runs until it is stopped.</summary>
    public DateOnly? EndMonth { get; set; }
    public bool IsActive { get; set; } = true;
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedUtc { get; set; }
    public string? StoppedBy { get; set; }
    public DateTime? StoppedUtc { get; set; }
    public List<RecurringJournalLine> Lines { get; set; } = [];
}

public sealed class RecurringJournalLine
{
    public int Id { get; set; }
    public int RecurringJournalId { get; set; }
    public RecurringJournal RecurringJournal { get; set; } = null!;
    public int LedgerAccountId { get; set; }
    public LedgerAccount LedgerAccount { get; set; } = null!;
    public decimal Debit { get; set; }
    public decimal Credit { get; set; }
    public string? Memo { get; set; }
}

/// <summary>One month of a recurring journal that has been posted. A month is posted once, even if its journal is later reversed.</summary>
public sealed class RecurringJournalRun
{
    public int Id { get; set; }
    public int RecurringJournalId { get; set; }

    /// <summary>The first day of the month.</summary>
    public DateOnly Month { get; set; }
    public int JournalId { get; set; }
    public DateTime PostedUtc { get; set; }
}
