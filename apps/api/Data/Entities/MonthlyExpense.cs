namespace HrPayroll.Api.Data.Entities;

/// <summary>
/// What the company expects to pay for one month, as sent to the partners. It is a request for money, not a record of money:
/// nothing here touches accounts, expenses or the books.
/// </summary>
public sealed class MonthlyExpenseSheet
{
    public int Id { get; set; }
    public int Year { get; set; }
    public int Month { get; set; }
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedUtc { get; set; }
    public List<MonthlyExpenseLine> Lines { get; set; } = [];
}

public sealed class MonthlyExpenseLine
{
    public int Id { get; set; }
    public int SheetId { get; set; }
    public int SortOrder { get; set; }
    public string Name { get; set; } = "";
    public string Note { get; set; } = "";

    /// <summary>With a breakdown, the total of its items.</summary>
    public decimal Amount { get; set; }
    public List<MonthlyExpenseItem> Items { get; set; } = [];
}

/// <summary>One part of a line, such as one SIM card: who holds it, its number and what it costs.</summary>
public sealed class MonthlyExpenseItem
{
    public int Id { get; set; }
    public int LineId { get; set; }
    public int SortOrder { get; set; }
    public string Name { get; set; } = "";
    public string Reference { get; set; } = "";
    public decimal Amount { get; set; }
}
