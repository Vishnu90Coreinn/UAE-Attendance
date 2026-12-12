using System.Data;
using System.Globalization;
using HrPayroll.Api.Auth;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Finance;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>
/// Deductions and salary advances added by someone without the approve key wait here. A manager approves (the deduction
/// is added, or the advance is given with its voucher) or rejects with a reason; the person who asked may withdraw it.
/// </summary>
public sealed class DeductionRequestService(AppDbContext db, IAuditLogger audit, IHttpContextAccessor http, TimeProvider time,
    DeductionService deductions, SalaryAdvanceService advances)
{
    public const int MaxReasonLength = 200;

    public async Task<IReadOnlyList<DeductionRequestResponse>> MonthAsync(DateOnly month, CancellationToken ct)
    {
        var rows = await db.DeductionRequests.AsNoTracking().Include(r => r.Worker).Include(r => r.DeductionType)
            .Where(r => r.Year == month.Year && r.Month == month.Month)
            .OrderBy(r => r.Status == DeductionRequest.Pending ? 0 : 1).ThenByDescending(r => r.RequestedUtc).ThenByDescending(r => r.Id)
            .ToListAsync(ct);
        var accountIds = rows.Where(r => r.AccountId != null).Select(r => r.AccountId!.Value).Distinct().ToList();
        var accounts = await db.FinAccounts.AsNoTracking().Where(a => accountIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, ct);
        var me = FinanceRules.UserId(http);
        var approver = CanApprove();
        return rows.Select(r => new DeductionRequestResponse(
            r.Id, r.Kind, r.WorkerId, r.Worker.WorkerCode, r.Worker.FullName, r.DeductionType.Name, r.Amount, r.Note,
            r.AdvanceDate is { } date ? FinanceRules.Format(date) : null, r.AccountId is { } a ? accounts.GetValueOrDefault(a) : null,
            r.Status, r.RequestedBy, r.RequestedUtc, r.DecidedBy, r.DecidedUtc, r.DecisionNote, r.EntryId,
            Mine: me is not null && r.RequestedByUserId == me,
            CanDecide: approver && r.Status == DeductionRequest.Pending && r.RequestedByUserId != me)).ToList();
    }

    public async Task<FinResult<object>> ApproveAsync(int id, CancellationToken ct)
    {
        var request = await db.DeductionRequests.SingleOrDefaultAsync(r => r.Id == id, ct);
        if (request is null) return FinResult<object>.NotFound("The request was not found.");
        if (request.RequestedByUserId == FinanceRules.UserId(http)) return FinResult<object>.Conflict("You cannot approve your own request.");
        if (await IsOwnRecordAsync(request.WorkerId, ct)) return FinResult<object>.Conflict("You cannot approve a deduction or advance on your own record.");

        if (request.Kind == DeductionRequest.KindAdvance)
        {
            var given = await advances.ApproveAsync(request, ct);
            if (given.Status == 201) return FinResult<object>.Ok(new { id = request.Id, status = request.Status });
            var why = given.Errors is { } errors ? string.Join(" ", errors.Values.SelectMany(v => v)) : given.Title;
            return FinResult<object>.Conflict(why ?? "The advance could not be given.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await db.Entry(request).ReloadAsync(ct);
        if (request.Status != DeductionRequest.Pending) return FinResult<object>.Conflict("This request has already been decided.");
        if (await deductions.ApproveAsync(request, ct) is { } problem) return FinResult<object>.Conflict(problem);
        Decide(request, DeductionRequest.Approved, null);
        audit.Write("DeductionApproved", entityType: nameof(DeductionRequest), entityId: id.ToString(CultureInfo.InvariantCulture),
            details: new { workerId = request.WorkerId, amount = request.Amount, requestedBy = request.RequestedBy });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return FinResult<object>.Ok(new { id = request.Id, status = request.Status });
    }

    public Task<FinResult<object>> RejectAsync(int id, string? reason, CancellationToken ct) =>
        CloseAsync(id, DeductionRequest.Rejected, reason, ct);

    public Task<FinResult<object>> WithdrawAsync(int id, CancellationToken ct) =>
        CloseAsync(id, DeductionRequest.Withdrawn, null, ct);

    private async Task<FinResult<object>> CloseAsync(int id, string status, string? reason, CancellationToken ct)
    {
        var request = await db.DeductionRequests.SingleOrDefaultAsync(r => r.Id == id, ct);
        if (request is null) return FinResult<object>.NotFound("The request was not found.");
        var mine = request.RequestedByUserId == FinanceRules.UserId(http);
        if (status == DeductionRequest.Withdrawn && !mine) return FinResult<object>.Conflict("Only the person who asked can withdraw a request.");
        if (status == DeductionRequest.Rejected)
        {
            if (mine) return FinResult<object>.Conflict("Withdraw your own request instead of rejecting it.");
            reason = FinanceRules.Clean(reason);
            if (reason is null) return FinResult<object>.Invalid(new() { ["reason"] = ["Say why it is rejected."] });
            if (reason.Length > MaxReasonLength) return FinResult<object>.Invalid(new() { ["reason"] = [$"Use {MaxReasonLength} characters or fewer."] });
        }
        if (request.Status != DeductionRequest.Pending) return FinResult<object>.Conflict("This request has already been decided.");

        Decide(request, status, reason);
        audit.Write(status == DeductionRequest.Rejected ? "DeductionRequestRejected" : "DeductionRequestWithdrawn", entityType: nameof(DeductionRequest),
            entityId: id.ToString(CultureInfo.InvariantCulture), details: new { kind = request.Kind, workerId = request.WorkerId, amount = request.Amount, reason });
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return FinResult<object>.Conflict("This request has already been decided.");
        }
        return FinResult<object>.Ok(new { id = request.Id, status = request.Status });
    }

    private void Decide(DeductionRequest request, string status, string? reason)
    {
        request.Status = status;
        request.DecidedBy = FinanceRules.Actor(http);
        request.DecidedUtc = time.GetUtcNow().UtcDateTime;
        request.DecisionNote = reason;
    }

    private bool CanApprove() => http.HttpContext?.User is { } user && user.Can(Permissions.Deductions.Approve);

    /// <summary>A manager's own worker record is changed by someone else, unless their role may change their own.</summary>
    private async Task<bool> IsOwnRecordAsync(int workerId, CancellationToken ct) =>
        http.HttpContext?.User is { } user && !user.Can(Permissions.Deductions.Own) && FinanceRules.UserId(http) is { } me
        && await db.Workers.AnyAsync(w => w.Id == workerId && w.UserId == me, ct);
}
