using System.Globalization;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Services.Push;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Finance;

/// <summary>
/// Tells phones about cheques to fund or deposit, supplier bills to pay and the VAT return: one message a day for each, on set days,
/// after 8 in the morning UAE time, covering any days the site missed.
/// </summary>
public sealed class FinanceReminders(IServiceScopeFactory scopes, TimeProvider time, IConfiguration configuration, ILogger<FinanceReminders> logger) : BackgroundService
{
    private static readonly int[] PayMarks = [5, 0];
    private static readonly int[] DepositMarks = [0];
    private static readonly int[] VatMarks = [7, 0];

    /// <summary>
    /// Whether <paramref name="date"/> earns a reminder on a day after <paramref name="after"/>, up to and including <paramref name="today"/>:
    /// on one of the marks, counted in days before it, or with <paramref name="weekly"/> every seventh day once it has passed.
    /// </summary>
    public static bool IsDue(DateOnly date, DateOnly after, DateOnly today, int[] marks, bool weekly)
    {
        for (var day = after.AddDays(1); day <= today; day = day.AddDays(1))
        {
            var left = date.DayNumber - day.DayNumber;
            if (marks.Contains(left) || (weekly && left < 0 && left % 7 == 0)) return true;
        }
        return false;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("Finance:Reminders", true)) return;
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1), time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await TickAsync(stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "Finance reminders could not be sent");
            }
        }
    }

    public async Task TickAsync(CancellationToken ct)
    {
        if (time.GetUtcNow().UtcDateTime.AddHours(4).Hour < 8) return;
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if ((await db.Database.GetPendingMigrationsAsync(ct)).Any()) return;
        var today = FinanceRules.Today(time);
        var state = await db.DocumentReminderState.SingleOrDefaultAsync(s => s.Id == DocumentReminderState.FinanceId, ct);
        if (state is null) db.DocumentReminderState.Add(state = new() { Id = DocumentReminderState.FinanceId, SentThrough = today.AddDays(-1) });
        if (state.SentThrough >= today) return;
        var after = state.SentThrough < today.AddDays(-31) ? today.AddDays(-31) : state.SentThrough;

        var cheques = await db.FinCheques.AsNoTracking()
            .Where(c => c.Status == FinChequeStatuses.Issued || c.Status == FinChequeStatuses.Delivered || c.Status == FinChequeStatuses.Received)
            .OrderBy(c => c.DueDate).Select(c => new { c.Direction, c.PartyName, c.Amount, c.DueDate, Account = c.Account.Name }).ToListAsync(ct);
        // An issued cheque past its date is left to the Today page: the money has either gone or the cheque has not been presented.
        var fund = cheques.Where(c => c.Direction == FinChequeDirections.Issued && IsDue(c.DueDate, after, today, PayMarks, weekly: false))
            .Select(c => $"{Money(c.Amount)} to {c.PartyName} from {c.Account} {When(c.DueDate, today)}").ToList();
        var deposit = cheques.Where(c => c.Direction == FinChequeDirections.Received && IsDue(c.DueDate, after, today, DepositMarks, weekly: true))
            .Select(c => $"{Money(c.Amount)} from {c.PartyName}, dated {Day(c.DueDate)}").ToList();
        var bills = (await db.FinBills.AsNoTracking().Where(b => b.Status == FinBillStatuses.Open).OrderBy(b => b.DueDate)
            .Select(b => new { b.SupplierName, b.DueDate, b.Total, Paid = db.FinEntries.Where(e => e.BillId == b.Id && e.Status == FinStatuses.Active).Sum(e => (decimal?)e.Amount) ?? 0m }).ToListAsync(ct))
            .Where(b => b.Total > b.Paid && IsDue(b.DueDate, after, today, PayMarks, weekly: true))
            .Select(b => $"{Money(b.Total - b.Paid)} to {b.SupplierName} {When(b.DueDate, today)}").ToList();

        var settings = await db.PayrollSettings.AsNoTracking().SingleAsync(ct);
        var (from, to, due) = FinanceVatPeriods.NextReturn(today, settings.VatPeriodMonths, settings.VatPeriodStartMonth);
        // No reminder until someone has confirmed the company's tax periods: the date would be a guess.
        var vat = settings.VatPeriodConfirmed && IsDue(due, after, today, VatMarks, weekly: false)
            ? new List<string> { $"Return for {Day(from)} to {Day(to)} {When(due, today)}" }
            : [];

        state.SentThrough = today;
        await db.SaveChangesAsync(ct);

        var push = scope.ServiceProvider.GetRequiredService<IPushNotifier>();
        async Task SendAsync(List<string> lines, string key, string title, string advice, string url)
        {
            if (lines.Count == 0) return;
            var more = lines.Count > 1 ? $", and {lines.Count - 1} more" : "";
            await push.NotifyPermissionAsync(key, new(title, $"{lines[0]}{more}.{advice}", url), ct: ct);
        }
        await SendAsync(fund, Permissions.Finance.ChequesView, "Cheque falling due", " Keep funds in the bank.", "/finance/cheques");
        await SendAsync(deposit, Permissions.Finance.ChequesView, "Cheque to deposit", "", "/finance/cheques");
        await SendAsync(bills, Permissions.Finance.BillsView, "Supplier bill to pay", "", "/finance/bills");
        await SendAsync(vat, Permissions.Finance.VatView, "VAT return", "", "/finance/vat");
    }

    private static string Money(decimal amount) => string.Create(CultureInfo.InvariantCulture, $"AED {amount:N2}");

    private static string Day(DateOnly date) => date.ToString("d MMM", CultureInfo.InvariantCulture);

    private static string When(DateOnly date, DateOnly today) => (date.DayNumber - today.DayNumber) switch
    {
        0 => "is due today",
        1 => "is due tomorrow",
        > 1 and var left => $"is due in {left} days",
        var left => $"is {-left} {(left == -1 ? "day" : "days")} overdue",
    };
}
