using HrPayroll.Api.Auth;
using HrPayroll.Api.Dtos;

namespace HrPayroll.Api.Services;

/// <summary>
/// The single place that removes pay information from API responses: hourly and overtime rates, daily pay and the company
/// overtime rate. Only a caller who may see pay gets them. Fails closed: anyone else gets the redacted view.
/// </summary>
public sealed class WageRedactor(IHttpContextAccessor httpContext)
{
    public bool HidesWages
    {
        get
        {
            var user = httpContext.HttpContext?.User;
            return !user.Can(Permissions.Workers.PayView);
        }
    }

    public WorkerResponse Apply(WorkerResponse worker) =>
        HidesWages ? worker with { HourlyRate = null, MonthlySalary = null, OvertimeRate = null, EffectiveOvertimeRate = null,
            HousingAllowance = null, TransportAllowance = null, OtherAllowance = null,
            BankName = null, BankAccountNumber = null, Iban = null,
            ExchangeName = null, CardNumber = null, ExchangeAccountNumber = null, BasicSalary = null } : worker;

    public List<WorkerResponse> Apply(List<WorkerResponse> workers) =>
        HidesWages ? workers.Select(Apply).ToList() : workers;

    public AttendanceDayResponse Apply(AttendanceDayResponse day) =>
        HidesWages
            ? day with { Rows = day.Rows.Select(row => row with { Worker = Apply(row.Worker), DailyPay = null, BasicRate = null }).ToList() }
            : day;

    public PayrollSettingsResponse Apply(PayrollSettingsResponse settings) =>
        HidesWages ? settings with { OvertimeRatePerHour = null } : settings;
}
