using HrPayroll.Api.Auth;
using System.Data;
using System.Globalization;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using HrPayroll.Api.Services.Finance;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

/// <summary>
/// A salary advance is money given now and taken back from the same month's pay. One save records both: an expense in Finance
/// (which gets a payment voucher) and the month's "Advance / Loan" deduction, so the two can never disagree.
/// </summary>
public sealed class SalaryAdvanceService(AppDbContext db, IAuditLogger audit, IHttpContextAccessor http, TimeProvider time, FinanceEntryService entries)
{
    public const int MaxNoteLength = 120;
    public const int MaxRows = 200;

    public async Task<SalaryAdvanceMonthResponse> MonthAsync(DateOnly month, CancellationToken ct)
    {
        var next = month.AddMonths(1);
        var rows = await db.FinEntries.AsNoTracking().Include(e => e.Account)
            .Where(e => e.AdvanceWorkerId != null && e.EntryDate >= month && e.EntryDate < next)
            .OrderByDescending(e => e.EntryDate).ThenByDescending(e => e.Id).ToListAsync(ct);
        var ids = rows.Select(r => r.Id).ToList();
        var files = (await db.FinAttachments.AsNoTracking().Where(a => ids.Contains(a.EntryId)).OrderBy(a => a.Id).ToListAsync(ct)).ToLookup(a => a.EntryId);
        var vouchers = (await db.FinVouchers.AsNoTracking().Where(v => v.EntryId != null && ids.Contains(v.EntryId.Value) && v.VoidedUtc == null).ToListAsync(ct))
            .ToDictionary(v => v.EntryId!.Value);
        var workers = await db.Workers.AsNoTracking().OrderBy(w => w.WorkerCode).ToListAsync(ct);
        var byId = workers.ToDictionary(w => w.Id);
        var self = HrCallerUserId();

        return new(DeductionService.Label(month), await IsFinalisedAsync(month, ct),
            rows.Select(e => new SalaryAdvanceResponse(
                e.Id, e.EntryNo, e.AdvanceWorkerId!.Value, byId[e.AdvanceWorkerId.Value].WorkerCode, byId[e.AdvanceWorkerId.Value].FullName,
                FinanceRules.Format(e.EntryDate), e.Amount, e.Account.Name, e.Notes, e.Status, e.VoidReason,
                vouchers.TryGetValue(e.Id, out var voucher) ? FinanceVoucherService.Code(voucher.Type, voucher.Number) : null, voucher?.Id,
                files[e.Id].Select(f => new FinAttachmentResponse(f.Id, f.FileName, f.ContentType, f.SizeBytes)).ToList(),
                self is not null && byId[e.AdvanceWorkerId.Value].UserId == self)).ToList(),
            workers.Where(w => w.IsActive).Select(w => new SalaryAdvanceWorker(w.Id, w.WorkerCode, w.FullName, w.Category, w.EffectiveSalary, self is not null && w.UserId == self)).ToList());
    }

    /// <summary>
    /// Records every line as its own advance (its own expense and voucher), all in one transaction. Without the approve key
    /// nothing is given yet: each line waits for a manager as a <see cref="DeductionRequest"/>.
    /// </summary>
    public Task<FinResult<SalaryAdvanceBatch>> CreateAsync(SalaryAdvanceRequest request, CancellationToken ct) => GiveAsync(request, null, ct);

    /// <summary>Gives an advance a manager approved, and marks the request approved in the same transaction.</summary>
    internal Task<FinResult<SalaryAdvanceBatch>> ApproveAsync(DeductionRequest approving, CancellationToken ct) => GiveAsync(new SalaryAdvanceRequest
    {
        Date = FinanceRules.Format(approving.AdvanceDate!.Value), Note = approving.Note.Length == 0 ? null : approving.Note,
        Rows = [new SalaryAdvanceLine { WorkerId = approving.WorkerId, Amount = approving.Amount, AccountId = approving.AccountId }],
    }, approving, ct);

    private async Task<FinResult<SalaryAdvanceBatch>> GiveAsync(SalaryAdvanceRequest request, DeductionRequest? approving, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        if (!FinanceRules.TryParseDate(request.Date, out var date)) errors["date"] = ["Enter the date."];
        else if (date > FinanceRules.Today(time)) errors["date"] = ["The date cannot be in the future."];
        var note = FinanceRules.Clean(request.Note);
        if (note?.Length > MaxNoteLength) errors["note"] = [$"Use {MaxNoteLength} characters or fewer."];
        var lines = request.Rows ?? [];
        if (lines.Count == 0) errors["rows"] = ["Enter an amount for at least one person."];
        else if (lines.Count > MaxRows) errors["rows"] = [$"Give at most {MaxRows} advances at a time."];
        if (errors.Count > 0) return FinResult<SalaryAdvanceBatch>.Invalid(errors);

        var workerIds = lines.Where(l => l.WorkerId != null).Select(l => l.WorkerId!.Value).ToList();
        var accountIds = lines.Where(l => l.AccountId != null).Select(l => l.AccountId!.Value).ToList();
        var workers = await db.Workers.AsNoTracking().Where(w => workerIds.Contains(w.Id)).ToDictionaryAsync(w => w.Id, ct);
        var accounts = await db.FinAccounts.AsNoTracking().Where(a => accountIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, ct);
        var self = HrCallerUserId();
        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            if (line.WorkerId is not { } w || !workers.TryGetValue(w, out var worker) || !worker.IsActive) errors[$"rows[{i}].workerId"] = ["Choose an active worker or employee."];
            else if (self is not null && worker.UserId == self) errors[$"rows[{i}].workerId"] = ["You cannot give yourself an advance. Ask a manager or administrator."];
            else if (workerIds.Count(id => id == w) > 1) errors[$"rows[{i}].workerId"] = [$"{worker.FullName} appears more than once."];
            if (FinanceRules.AmountError(line.Amount) is { } amountError) errors[$"rows[{i}].amount"] = [amountError];
            else if (line.Amount > DeductionService.MaxAmount) errors[$"rows[{i}].amount"] = ["Enter a smaller amount."];
            if (line.AccountId is not { } a || !accounts.TryGetValue(a, out var account) || !account.IsActive) errors[$"rows[{i}].accountId"] = ["Choose the cash or bank account it is paid from."];
            else if (date < account.OpeningDate) errors[$"rows[{i}].accountId"] = [$"{account.Name} opens on {FinanceRules.Format(account.OpeningDate)}."];
        }

        if (errors.Count > 0) return FinResult<SalaryAdvanceBatch>.Invalid(errors);

        var month = new DateOnly(date.Year, date.Month, 1);
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await PayrollPeriodLock.AcquireAsync(db, month, true, ct);
        if (await IsFinalisedAsync(month, ct))
            return FinResult<SalaryAdvanceBatch>.Conflict($"{MonthName(month)} payroll is finalised, so an advance could not be taken from it. Use a date in an open month.");

        if (await IsOfficeFinalisedAsync(month, ct) && lines.Any(l => workers[l.WorkerId!.Value].Category == WorkerCategories.Employee))
            return FinResult<SalaryAdvanceBatch>.Conflict($"{MonthName(month)} office payroll is finalised, so an office employee's advance could not be taken from it.");

        // An amount entered earlier without a voucher would be wiped by the figure worked out from advances.
        for (var i = 0; i < lines.Count; i++)
        {
            var typed = await AdvanceRowAsync(lines[i].WorkerId!.Value, month, ct);
            if (typed is not null && !await LiveAdvances(lines[i].WorkerId!.Value, month).AnyAsync(ct))
                errors[$"rows[{i}].workerId"] = [$"{workers[lines[i].WorkerId!.Value].FullName} already has {typed.Amount:N2} under Advance / Loan without a voucher. Remove it on the Deductions page first, so it is not counted twice."];
        }

        if (errors.Count > 0) return FinResult<SalaryAdvanceBatch>.Invalid(errors);

        var actor = FinanceRules.Actor(http);
        var now = time.GetUtcNow().UtcDateTime;
        if (approving is null && !CanApprove())
        {
            foreach (var line in lines)
                db.DeductionRequests.Add(new DeductionRequest
                {
                    Kind = DeductionRequest.KindAdvance, WorkerId = line.WorkerId!.Value, Year = month.Year, Month = month.Month,
                    DeductionTypeId = DeductionType.AdvanceId, Amount = line.Amount!.Value, Note = note ?? "", AdvanceDate = date,
                    AccountId = line.AccountId, RequestedByUserId = FinanceRules.UserId(http) ?? 0, RequestedBy = actor, RequestedUtc = now,
                });
            audit.Write("SalaryAdvancesRequested", entityType: nameof(DeductionRequest), entityId: DeductionService.Label(month),
                details: new { month = DeductionService.Label(month), workers = workerIds.Order().ToArray() });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return FinResult<SalaryAdvanceBatch>.Created(new([], lines.Count));
        }

        if (approving is not null)
        {
            await db.Entry(approving).ReloadAsync(ct);
            if (approving.Status != DeductionRequest.Pending) return FinResult<SalaryAdvanceBatch>.Conflict("This request has already been decided.");
        }

        var purpose = $"Salary advance for {MonthName(month)}" + (note is null ? "" : $": {note}");
        var made = new List<SalaryAdvanceCreated>();
        foreach (var line in lines)
        {
            var worker = workers[line.WorkerId!.Value];
            var saved = await entries.CreateAdvanceAsync(worker.Id, new FinExpenseForm
            {
                EntryDate = request.Date, Party = worker.FullName, Amount = line.Amount, AccountId = line.AccountId,
                CategoryId = FinanceRules.SalaryAdvanceCategoryId, TaxTypeId = 0, Notes = purpose,
            }, ct);
            // Anything refused here undoes the whole batch: the transaction is not committed.
            if (saved.Status != 201)
                return FinResult<SalaryAdvanceBatch>.Conflict(saved.Title ?? $"{worker.FullName}: {string.Join(" ", saved.Errors?.Values.SelectMany(v => v) ?? ["It could not be saved."])}");
            await RefreshDeductionAsync(worker.Id, month, ct);
            await db.SaveChangesAsync(ct);
            made.Add(new(saved.Value!.Id, saved.Value.EntryNo, worker.Id));
        }

        if (approving is not null)
        {
            approving.Status = DeductionRequest.Approved;
            approving.DecidedBy = actor;
            approving.DecidedUtc = now;
            approving.EntryId = made[0].EntryId;
            audit.Write("SalaryAdvanceApproved", entityType: nameof(DeductionRequest), entityId: approving.Id.ToString(CultureInfo.InvariantCulture),
                details: new { entryId = made[0].EntryId, requestedBy = approving.RequestedBy });
            await db.SaveChangesAsync(ct);
        }

        await transaction.CommitAsync(ct);
        return FinResult<SalaryAdvanceBatch>.Created(new(made));
    }

    /// <summary>Undoes a wrong advance: the expense and its voucher are voided and the deduction goes down with it.</summary>
    public async Task<FinResult<SalaryAdvanceCreated>> VoidAsync(int entryId, string? reason, CancellationToken ct)
    {
        var entry = await db.FinEntries.AsNoTracking().SingleOrDefaultAsync(e => e.Id == entryId && e.AdvanceWorkerId != null, ct);
        if (entry is null) return FinResult<SalaryAdvanceCreated>.NotFound("The advance was not found.");
        if (await IsOwnAsync(entry.AdvanceWorkerId!.Value, ct)) return FinResult<SalaryAdvanceCreated>.Conflict("You cannot change your own advance. Ask a manager or administrator.");

        var month = new DateOnly(entry.EntryDate.Year, entry.EntryDate.Month, 1);
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await PayrollPeriodLock.AcquireAsync(db, month, true, ct);
        if (await IsFinalisedAsync(month, ct))
            return FinResult<SalaryAdvanceCreated>.Conflict($"{MonthName(month)} payroll is finalised. The advance has been taken from it and can no longer be voided.");
        if (await IsOfficeFinalisedAsync(month, ct) && await db.Workers.AnyAsync(w => w.Id == entry.AdvanceWorkerId && w.Category == WorkerCategories.Employee, ct))
            return FinResult<SalaryAdvanceCreated>.Conflict($"{MonthName(month)} office payroll is finalised. The advance has been taken from it and can no longer be voided.");

        var voided = await entries.VoidAdvanceAsync(entryId, reason, ct);
        if (voided.Status != 200)
        {
            if (voided.Errors is { } errors) return FinResult<SalaryAdvanceCreated>.Invalid(errors);
            return FinResult<SalaryAdvanceCreated>.Conflict(voided.Title ?? "The advance could not be voided.");
        }

        await RefreshDeductionAsync(entry.AdvanceWorkerId.Value, month, ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return FinResult<SalaryAdvanceCreated>.Ok(new(entry.Id, entry.EntryNo));
    }

    /// <summary>Adds the signed voucher (or other paper) to an advance after it was recorded.</summary>
    public async Task<FinResult<SalaryAdvanceCreated>> AddFilesAsync(int entryId, IReadOnlyList<IFormFile> files, CancellationToken ct)
    {
        var entry = await db.FinEntries.AsNoTracking().SingleOrDefaultAsync(e => e.Id == entryId && e.AdvanceWorkerId != null, ct);
        if (entry is null) return FinResult<SalaryAdvanceCreated>.NotFound("The advance was not found.");
        var added = await entries.AddFilesAsync(entryId, files, ct);
        if (added.Status == 200) return FinResult<SalaryAdvanceCreated>.Ok(new(entry.Id, entry.EntryNo));
        return added.Errors is { } errors ? FinResult<SalaryAdvanceCreated>.Invalid(errors) : FinResult<SalaryAdvanceCreated>.Conflict(added.Title ?? "The file could not be attached.");
    }

    /// <summary>The month's "Advance / Loan" figure is the sum of its live advances; with none left there is no deduction.</summary>
    private async Task RefreshDeductionAsync(int workerId, DateOnly month, CancellationToken ct)
    {
        var live = await LiveAdvances(workerId, month).OrderBy(e => e.EntryDate).ThenBy(e => e.Id).Select(e => new { e.EntryDate, e.Amount }).ToListAsync(ct);
        var row = await AdvanceRowAsync(workerId, month, ct);
        if (live.Count == 0)
        {
            if (row is not null) db.WorkerDeductions.Remove(row);
            return;
        }

        if (row is null)
        {
            row = new WorkerDeduction { WorkerId = workerId, Year = month.Year, Month = month.Month, DeductionTypeId = DeductionType.AdvanceId };
            db.WorkerDeductions.Add(row);
        }

        var note = "Salary advance " + string.Join(", ", live.Select(a => a.EntryDate.ToString("dd MMM", CultureInfo.InvariantCulture)));
        row.Amount = live.Sum(a => a.Amount);
        row.Note = note.Length <= DeductionService.MaxNoteLength ? note : $"Salary advances ({live.Count})";
        row.UpdatedBy = FinanceRules.Actor(http);
        row.UpdatedUtc = DateTime.UtcNow;
    }

    private IQueryable<FinEntry> LiveAdvances(int workerId, DateOnly month)
    {
        var next = month.AddMonths(1);
        return db.FinEntries.Where(e => e.AdvanceWorkerId == workerId && e.Status == FinStatuses.Active && e.EntryDate >= month && e.EntryDate < next);
    }

    private Task<WorkerDeduction?> AdvanceRowAsync(int workerId, DateOnly month, CancellationToken ct) =>
        db.WorkerDeductions.SingleOrDefaultAsync(d => d.WorkerId == workerId && d.Year == month.Year && d.Month == month.Month && d.DeductionTypeId == DeductionType.AdvanceId, ct);

    private Task<bool> IsFinalisedAsync(DateOnly month, CancellationToken ct) => db.PayrollPeriods.AnyAsync(p => p.Year == month.Year && p.Month == month.Month, ct);

    private Task<bool> IsOfficeFinalisedAsync(DateOnly month, CancellationToken ct) => db.StaffPayrollPeriods.AnyAsync(p => p.Year == month.Year && p.Month == month.Month, ct);

    private async Task<bool> IsOwnAsync(int workerId, CancellationToken ct) =>
        HrCallerUserId() is { } self && await db.Workers.AnyAsync(w => w.Id == workerId && w.UserId == self, ct);

    private static string MonthName(DateOnly month) => month.ToString("MMMM yyyy", CultureInfo.InvariantCulture);

    /// <summary>The signed-in user's id when they may give advances but not their own (HR), else null.</summary>
    private int? HrCallerUserId() => http.HttpContext?.User is { } user
        && (user.Can(Permissions.Deductions.Advances) || user.Can(Permissions.Deductions.AdvancesCancel)) && !user.Can(Permissions.Deductions.Own)
        ? FinanceRules.UserId(http) : null;

    private bool CanApprove() => http.HttpContext?.User is { } user && user.Can(Permissions.Deductions.Approve);
}
