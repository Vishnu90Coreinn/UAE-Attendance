namespace HrPayroll.Api.Services.Finance;

public static class FinanceVatPeriods
{
    public static (DateOnly From, DateOnly To) For(DateOnly date, int months, int startMonth)
    {
        var anchor = new DateOnly(date.Year, startMonth, 1);
        while (anchor > date) anchor = anchor.AddMonths(-months);
        while (anchor.AddMonths(months) <= date) anchor = anchor.AddMonths(months);
        return (anchor, anchor.AddMonths(months).AddDays(-1));
    }

    /// <summary>The period whose return is due next, and the day it is due (28 days after the period ends).</summary>
    public static (DateOnly From, DateOnly To, DateOnly Due) NextReturn(DateOnly today, int months, int startMonth)
    {
        var current = For(today, months, startMonth);
        var end = current.From.AddDays(-1);
        if (end.AddDays(28) < today) end = current.To;
        return (new DateOnly(end.Year, end.Month, 1).AddMonths(1 - months), end, end.AddDays(28));
    }
}
