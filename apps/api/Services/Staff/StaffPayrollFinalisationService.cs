using System.Data;
using System.Globalization;
using System.Text.Json;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services.Staff;

/// <summary>Freezes and reopens the office employees' payroll month, as the site workers' payroll already does.</summary>
public sealed class StaffPayrollFinalisationService(AppDbContext db, IAuditLogger audit, IHttpContextAccessor http, StaffAttendanceService attendance)
{
    public async Task<StaffResult<StaffPayrollSummary>> FinaliseAsync(string? month, CancellationToken ct)
    {
        if (!PayrollService.TryMonth(month, out var start)) return StaffResult<StaffPayrollSummary>.Invalid("month", "Enter a valid month in yyyy-MM format.");
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await PayrollPeriodLock.AcquireAsync(db, start, true, ct);
        if (await db.StaffPayrollPeriods.AnyAsync(p => p.Year == start.Year && p.Month == start.Month, ct))
            return StaffResult<StaffPayrollSummary>.Conflict("This month is already finalised.");
        var draft = await attendance.PayrollSummaryAsync(month, ct);
        if (draft.Status != 200) return draft;
        var summary = draft.Value!;
        if (summary.Rows.FirstOrDefault(r => r.Uncovered > 0) is { } over)
            return StaffResult<StaffPayrollSummary>.Conflict($"Deductions for {over.Name} are {over.Uncovered.ToString("N2", CultureInfo.InvariantCulture)} more than the pay. Reduce them before finalising the month.");

        var actor = http.HttpContext?.User.Identity?.Name ?? "";
        var now = DateTime.UtcNow;
        var frozen = summary with { Status = "Finalised", FinalisedBy = actor, FinalisedUtc = now };
        db.StaffPayrollPeriods.Add(new StaffPayrollPeriod { Year = start.Year, Month = start.Month, SummaryJson = JsonSerializer.Serialize(frozen), FinalisedBy = actor, FinalisedUtc = now });
        audit.Write("StaffPayrollFinalised", entityType: nameof(StaffPayrollPeriod), entityId: summary.Month, details: new { summary.Month, summary.TotalNet, people = summary.Rows.Count });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return StaffResult<StaffPayrollSummary>.Ok(frozen);
    }

    public async Task<StaffResult<StaffPayrollSummary>> ReopenAsync(string? month, string? reason, CancellationToken ct)
    {
        if (!PayrollService.TryMonth(month, out var start)) return StaffResult<StaffPayrollSummary>.Invalid("month", "Enter a valid month in yyyy-MM format.");
        var text = reason?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 500) return StaffResult<StaffPayrollSummary>.Invalid("reason", "Enter a reason of 1 to 500 characters.");
        await using (var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct))
        {
            await PayrollPeriodLock.AcquireAsync(db, start, true, ct);
            var period = await db.StaffPayrollPeriods.SingleOrDefaultAsync(p => p.Year == start.Year && p.Month == start.Month, ct);
            if (period is null) return StaffResult<StaffPayrollSummary>.Conflict("This month is not finalised.");
            if (await db.SalaryPayments.AnyAsync(p => p.Year == start.Year && p.Month == start.Month && p.Category == WorkerCategories.Employee && p.VoidedUtc == null, ct))
                return StaffResult<StaffPayrollSummary>.Conflict("Salaries for this month have been paid. Void the payments before reopening it.");
            db.StaffPayrollPeriods.Remove(period);
            audit.Write("StaffPayrollReopened", entityType: nameof(StaffPayrollPeriod), entityId: month!, details: new { month, reason = text });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }

        return await attendance.PayrollSummaryAsync(month, ct);
    }
}
