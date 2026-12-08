using HrPayroll.Api.Auth;
using System.Data;
using System.Globalization;
using HrPayroll.Api.Data;
using HrPayroll.Api.Data.Entities;
using HrPayroll.Api.Dtos;
using Microsoft.EntityFrameworkCore;

namespace HrPayroll.Api.Services;

public sealed record DeductionResult(int StatusCode, object? Body = null, Dictionary<string, string[]>? Errors = null, string? Message = null);

/// <summary>
/// Deductions a company takes from a worker's pay for one month (advances, loans, others). They are editable until the
/// month is finalised, after which the payroll snapshot is the only record. Only managers and administrators use this.
/// </summary>
public sealed class DeductionService(AppDbContext db, IAuditLogger audit, TimeProvider time, IHttpContextAccessor httpContext)
{
    public const int MaxNameLength = 40;
    public const int MaxNoteLength = 200;
    public const decimal MaxAmount = 9_999_999.99m;
    private static readonly TimeZoneInfo CompanyTimeZone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Dubai");

    public async Task<IReadOnlyList<DeductionTypeResponse>> ListTypesAsync(CancellationToken ct) =>
        await db.DeductionTypes.AsNoTracking().OrderBy(t => t.Name).Select(t => new DeductionTypeResponse(t.Id, t.Name, t.IsActive)).ToListAsync(ct);

    public async Task<DeductionResult> CreateTypeAsync(DeductionTypeRequest request, CancellationToken ct)
    {
        var name = Clean(request.Name);
        var errors = ValidateName(name);
        if (errors.Count > 0) return new(400, Errors: errors);
        if (await db.DeductionTypes.AnyAsync(t => t.Name == name, ct)) return Duplicate();
        var type = new DeductionType { Name = name, IsActive = true };
        db.DeductionTypes.Add(type);
        audit.Write("DeductionTypeCreated", entityType: nameof(DeductionType), entityId: "new", details: new { name });
        await db.SaveChangesAsync(ct);
        return new(201, new DeductionTypeResponse(type.Id, type.Name, type.IsActive));
    }

    public async Task<DeductionResult> UpdateTypeAsync(int id, DeductionTypeRequest request, CancellationToken ct)
    {
        var type = await db.DeductionTypes.SingleOrDefaultAsync(t => t.Id == id, ct);
        if (type is null) return new(404);
        var name = Clean(request.Name);
        var errors = ValidateName(name);
        if (request.IsActive is null) errors["isActive"] = ["Say whether the deduction type is active."];
        if (errors.Count > 0) return new(400, Errors: errors);
        if (await db.DeductionTypes.AnyAsync(t => t.Id != id && t.Name == name, ct)) return Duplicate();
        var changes = new Dictionary<string, FieldChange>();
        if (type.Name != name) { changes["name"] = new FieldChange(type.Name, name); type.Name = name; }
        if (type.IsActive != request.IsActive!.Value) { changes["isActive"] = new FieldChange(type.IsActive, request.IsActive.Value); type.IsActive = request.IsActive.Value; }
        if (changes.Count > 0)
        {
            audit.Write("DeductionTypeUpdated", entityType: nameof(DeductionType), entityId: id.ToString(CultureInfo.InvariantCulture), details: changes);
            await db.SaveChangesAsync(ct);
        }
        return new(200, new DeductionTypeResponse(type.Id, type.Name, type.IsActive));
    }

    public async Task<DeductionResult> GetMonthAsync(DateOnly month, CancellationToken ct)
    {
        var types = await ListTypesAsync(ct);
        var workers = await db.Workers.AsNoTracking().OrderBy(w => w.WorkerCode).ToListAsync(ct);
        var entries = (await db.WorkerDeductions.AsNoTracking()
            .Where(d => d.Year == month.Year && d.Month == month.Month).ToListAsync(ct)).ToLookup(d => d.WorkerId);
        var finalised = await IsFinalisedAsync(month, ct);
        var hrUserId = HrCallerUserId();
        var advanced = await AdvancedWorkersAsync(month, ct);
        var officeFinalised = await db.StaffPayrollPeriods.AnyAsync(p => p.Year == month.Year && p.Month == month.Month, ct);
        var rows = workers.Where(w => w.IsActive || entries[w.Id].Any()).Select(w => new MonthDeductionWorker(w.Id, w.WorkerCode, w.FullName, w.IsActive,
            entries[w.Id].OrderBy(e => e.DeductionTypeId)
                .Select(e => new DeductionEntry(e.DeductionTypeId, e.Amount, e.Note)).ToArray(), w.Category,
            IsSelf: hrUserId is not null && w.UserId == hrUserId, FromAdvances: advanced.Contains(w.Id),
            Locked: officeFinalised && w.Category == WorkerCategories.Employee)).ToArray();
        return new(200, new MonthDeductionsResponse(Label(month), finalised, types, rows));
    }

    public async Task<DeductionResult> SaveMonthAsync(DateOnly month, MonthDeductionsSaveRequest request, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(time.GetUtcNow(), CompanyTimeZone).DateTime);
        if (month > new DateOnly(today.Year, today.Month, 1)) return new(400, Errors: new() { ["month"] = ["Deductions cannot be entered for a future month."] });
        var rows = request.Workers?.Where(r => r is not null).Cast<MonthDeductionWorkerRequest>().ToList() ?? [];
        if (rows.Select(r => r.WorkerId).Distinct().Count() != rows.Count)
            errors["workers"] = ["Each worker may appear only once."];

        var workerIds = rows.Select(r => r.WorkerId).ToArray();
        var workerRows = await db.Workers.AsNoTracking().Where(w => workerIds.Contains(w.Id)).Select(w => new { w.Id, w.UserId }).ToListAsync(ct);
        var workers = workerRows.Select(w => w.Id).ToList();
        var typeIds = await db.DeductionTypes.AsNoTracking().Where(t => t.IsActive).Select(t => t.Id).ToListAsync(ct);

        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            if (!workers.Contains(row.WorkerId)) { errors[$"workers[{i}].workerId"] = ["Worker does not exist."]; continue; }
            var entries = row.Entries ?? [];
            if (entries.Select(e => e.DeductionTypeId).Distinct().Count() != entries.Count)
                errors[$"workers[{i}].entries"] = ["Each deduction type may appear only once per worker."];
            for (var j = 0; j < entries.Count; j++)
            {
                var entry = entries[j];
                var prefix = $"workers[{i}].entries[{j}]";
                if (!typeIds.Contains(entry.DeductionTypeId)) errors[$"{prefix}.deductionTypeId"] = ["Choose an active deduction type."];
                if (entry.Amount is null || entry.Amount <= 0 || entry.Amount > MaxAmount || decimal.Round(entry.Amount.Value, 2) != entry.Amount.Value)
                    errors[$"{prefix}.amount"] = ["Enter an amount above 0 with at most 2 decimal places."];
                var note = Clean(entry.Note);
                if (note.Length == 0) errors[$"{prefix}.note"] = ["Enter the reason for this deduction."];
                else if (note.Length > MaxNoteLength) errors[$"{prefix}.note"] = [$"Reason must be {MaxNoteLength} characters or fewer."];
            }
        }

        // HR sees their own record on this page but only a manager or administrator may change it.
        var hrUserId = HrCallerUserId();
        if (hrUserId is not null)
        {
            var selfIds = workerRows.Where(w => w.UserId == hrUserId).Select(w => w.Id).ToList();
            if (selfIds.Count > 0)
            {
                var stored = (await db.WorkerDeductions.AsNoTracking()
                    .Where(d => d.Year == month.Year && d.Month == month.Month && selfIds.Contains(d.WorkerId)).ToListAsync(ct))
                    .Where(d => typeIds.Contains(d.DeductionTypeId))
                    .Select(d => (d.WorkerId, d.DeductionTypeId, d.Amount, Note: d.Note ?? "")).OrderBy(d => d.WorkerId).ThenBy(d => d.DeductionTypeId).ToList();
                var requested = rows.Where(r => selfIds.Contains(r.WorkerId))
                    .SelectMany(r => (r.Entries ?? []).Select(e => (r.WorkerId, e.DeductionTypeId, Amount: e.Amount ?? 0m, Note: Clean(e.Note))))
                    .OrderBy(d => d.WorkerId).ThenBy(d => d.DeductionTypeId).ToList();
                if (!stored.SequenceEqual(requested))
                    errors["workers"] = ["You cannot change your own deductions. Ask a manager or administrator."];
            }
        }
        if (errors.Count > 0) return new(400, Errors: errors);

        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            if (await IsFinalisedAsync(month, ct)) return new(409, Message: "This month is finalised. Its deductions are locked.");
            var existing = await db.WorkerDeductions.Where(d => d.Year == month.Year && d.Month == month.Month && workerIds.Contains(d.WorkerId)).ToListAsync(ct);
            var actor = httpContext.HttpContext?.User.Identity?.Name ?? "";
            var now = time.GetUtcNow().UtcDateTime;
            var changed = new List<int>();
            var advanced = await AdvancedWorkersAsync(month, ct);
            foreach (var row in rows)
            {
                var current = existing.Where(d => d.WorkerId == row.WorkerId).ToList();
                var wanted = (row.Entries ?? []).ToDictionary(e => e.DeductionTypeId);
                // Advance / Loan is never typed: it is filled by giving an advance, which records the money and makes the voucher.
                // A figure already there may be sent back unchanged, or left out to remove it (one entered before advances had vouchers).
                var filled = current.SingleOrDefault(d => d.DeductionTypeId == DeductionType.AdvanceId);
                if (wanted.TryGetValue(DeductionType.AdvanceId, out var sent) && (filled is null || sent.Amount != filled.Amount || Clean(sent.Note) != filled.Note))
                    return new(400, Errors: new() { ["workers"] = ["Advance / Loan is filled by giving an advance. Use Give advances."] });
                // A figure made of advances stays whatever is sent: only giving or voiding an advance changes it.
                if (advanced.Contains(row.WorkerId))
                {
                    wanted.Remove(DeductionType.AdvanceId);
                    if (filled is not null) current.Remove(filled);
                }
                // An entry of a switched-off type cannot be sent back, so leaving it out must not delete it.
                foreach (var old in current.Where(d => !wanted.ContainsKey(d.DeductionTypeId)
                    && (d.DeductionTypeId == DeductionType.AdvanceId || typeIds.Contains(d.DeductionTypeId))).ToList())
                {
                    db.WorkerDeductions.Remove(old);
                    existing.Remove(old);
                    changed.Add(row.WorkerId);
                }
                foreach (var (typeId, entry) in wanted)
                {
                    var note = Clean(entry.Note);
                    var record = current.SingleOrDefault(d => d.DeductionTypeId == typeId);
                    if (record is null)
                    {
                        // Adding is its own right, and without the approve key an addition waits for a manager.
                        if (!CanAddDirectly())
                            return new(400, Errors: new() { ["workers"] = ["Use Add deductions to add a new deduction."] });
                        record = new WorkerDeduction { WorkerId = row.WorkerId, Year = month.Year, Month = month.Month, DeductionTypeId = typeId };
                        db.WorkerDeductions.Add(record);
                        changed.Add(row.WorkerId);
                    }
                    else if (record.Amount == entry.Amount && record.Note == note)
                    {
                        continue;
                    }
                    else changed.Add(row.WorkerId);
                    record.Amount = entry.Amount!.Value;
                    record.Note = note;
                    record.UpdatedBy = actor;
                    record.UpdatedUtc = now;
                }
            }
            // A finalised office payroll keeps its deductions as they were.
            if (changed.Count > 0 && await db.StaffPayrollPeriods.AnyAsync(p => p.Year == month.Year && p.Month == month.Month, ct)
                && await db.Workers.AnyAsync(w => changed.Contains(w.Id) && w.Category == WorkerCategories.Employee, ct))
                return new(409, Message: "The office payroll for this month is finalised. Office employees' deductions are locked.");
            if (changed.Count > 0)
                audit.Write("DeductionsSaved", entityType: nameof(WorkerDeduction), entityId: Label(month),
                    details: new { month = Label(month), workersChanged = changed.Distinct().OrderBy(i => i).ToArray() });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (Exception ex) when (ex is DbUpdateConcurrencyException || ex is Microsoft.EntityFrameworkCore.DbUpdateException)
        {
            return new(409, Message: "The deductions changed while you were saving. Reload and try again.");
        }
        return await GetMonthAsync(month, ct);
    }

    /// <summary>
    /// Adds an amount of one type to each listed person's month. With the approve key it counts at once; without it, each
    /// row waits for a manager as a <see cref="DeductionRequest"/>.
    /// </summary>
    public async Task<DeductionResult> AddAsync(DateOnly month, DeductionAddRequest request, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(time.GetUtcNow(), CompanyTimeZone).DateTime);
        if (month > new DateOnly(today.Year, today.Month, 1)) return new(400, Errors: new() { ["month"] = ["Deductions cannot be entered for a future month."] });
        var typeId = request.DeductionTypeId ?? 0;
        if (typeId == DeductionType.AdvanceId) errors["deductionTypeId"] = ["Advance / Loan is filled by giving an advance. Use Give advances."];
        else if (!await db.DeductionTypes.AnyAsync(t => t.Id == typeId && t.IsActive, ct)) errors["deductionTypeId"] = ["Choose an active deduction type."];
        var rows = request.Rows?.Where(r => r is not null).Cast<DeductionAddRow>().ToList() ?? [];
        if (rows.Count == 0) errors["rows"] = ["Enter an amount for at least one person."];
        else if (rows.Select(r => r.WorkerId).Distinct().Count() != rows.Count) errors["rows"] = ["Each person may appear only once."];
        var ids = rows.Select(r => r.WorkerId).ToArray();
        var workers = await db.Workers.AsNoTracking().Where(w => ids.Contains(w.Id)).ToDictionaryAsync(w => w.Id, ct);
        var self = HrCallerUserId();
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            if (!workers.TryGetValue(row.WorkerId, out var worker)) errors[$"rows[{i}].workerId"] = ["Worker does not exist."];
            else if (self is not null && worker.UserId == self) errors[$"rows[{i}].workerId"] = ["You cannot add deductions to your own record. Ask a manager or administrator."];
            if (row.Amount is null || row.Amount <= 0 || row.Amount > MaxAmount || decimal.Round(row.Amount.Value, 2) != row.Amount.Value)
                errors[$"rows[{i}].amount"] = ["Enter an amount above 0 with at most 2 decimal places."];
            var note = Clean(row.Note);
            if (note.Length == 0) errors[$"rows[{i}].note"] = ["Enter the reason for this deduction."];
            else if (note.Length > MaxNoteLength) errors[$"rows[{i}].note"] = [$"Reason must be {MaxNoteLength} characters or fewer."];
        }
        if (errors.Count > 0) return new(400, Errors: errors);

        var direct = CanApprove();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            if (await IsFinalisedAsync(month, ct)) return new(409, Message: "This month is finalised. Its deductions are locked.");
            if (await db.StaffPayrollPeriods.AnyAsync(p => p.Year == month.Year && p.Month == month.Month, ct)
                && rows.Any(r => workers[r.WorkerId].Category == WorkerCategories.Employee))
                return new(409, Message: "The office payroll for this month is finalised. Office employees' deductions are locked.");
            var actor = httpContext.HttpContext?.User.Identity?.Name ?? "";
            var now = time.GetUtcNow().UtcDateTime;
            if (direct)
            {
                for (var i = 0; i < rows.Count; i++)
                    if (await AddToMonthAsync(rows[i].WorkerId, month, typeId, rows[i].Amount!.Value, Clean(rows[i].Note), actor, now, ct) is { } problem)
                        return new(400, Errors: new() { [$"rows[{i}].note"] = [problem] });
                audit.Write("DeductionsAdded", entityType: nameof(WorkerDeduction), entityId: Label(month),
                    details: new { month = Label(month), deductionTypeId = typeId, workers = ids.Order().ToArray() });
            }
            else
            {
                var userId = CallerUserId() ?? 0;
                foreach (var row in rows)
                    db.DeductionRequests.Add(new DeductionRequest
                    {
                        Kind = DeductionRequest.KindDeduction, WorkerId = row.WorkerId, Year = month.Year, Month = month.Month,
                        DeductionTypeId = typeId, Amount = row.Amount!.Value, Note = Clean(row.Note),
                        RequestedByUserId = userId, RequestedBy = actor, RequestedUtc = now,
                    });
                audit.Write("DeductionsRequested", entityType: nameof(DeductionRequest), entityId: Label(month),
                    details: new { month = Label(month), deductionTypeId = typeId, workers = ids.Order().ToArray() });
            }
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (Exception ex) when (ex is DbUpdateConcurrencyException || ex is Microsoft.EntityFrameworkCore.DbUpdateException)
        {
            return new(409, Message: "The deductions changed while you were saving. Reload and try again.");
        }
        var current = (MonthDeductionsResponse)(await GetMonthAsync(month, ct)).Body!;
        return new(200, new DeductionAddResult(direct ? rows.Count : 0, direct ? 0 : rows.Count, current));
    }

    /// <summary>Counts an approved deduction request: its amount is added to the month. The caller has the transaction.</summary>
    internal async Task<string?> ApproveAsync(DeductionRequest request, CancellationToken ct)
    {
        var month = new DateOnly(request.Year, request.Month, 1);
        if (await IsFinalisedAsync(month, ct)) return "This month is finalised. Its deductions are locked, so the request can only be rejected.";
        if (await db.StaffPayrollPeriods.AnyAsync(p => p.Year == month.Year && p.Month == month.Month, ct)
            && await db.Workers.AnyAsync(w => w.Id == request.WorkerId && w.Category == WorkerCategories.Employee, ct))
            return "The office payroll for this month is finalised, so the request can only be rejected.";
        if (!await db.DeductionTypes.AnyAsync(t => t.Id == request.DeductionTypeId && t.IsActive, ct))
            return "This deduction type has been switched off. Switch it back on to approve the request.";
        return await AddToMonthAsync(request.WorkerId, month, request.DeductionTypeId, request.Amount, request.Note,
            httpContext.HttpContext?.User.Identity?.Name ?? "", time.GetUtcNow().UtcDateTime, ct);
    }

    /// <summary>Adds to the person's figure of that type, keeping both reasons; null when done, else why it could not be.</summary>
    private async Task<string?> AddToMonthAsync(int workerId, DateOnly month, int typeId, decimal amount, string note, string actor, DateTime now, CancellationToken ct)
    {
        var record = await db.WorkerDeductions.SingleOrDefaultAsync(d => d.WorkerId == workerId && d.Year == month.Year && d.Month == month.Month && d.DeductionTypeId == typeId, ct);
        if (record is null)
        {
            db.WorkerDeductions.Add(new WorkerDeduction
            {
                WorkerId = workerId, Year = month.Year, Month = month.Month, DeductionTypeId = typeId, Amount = amount, Note = note,
                UpdatedBy = actor, UpdatedUtc = now,
            });
            return null;
        }
        var merged = record.Note == note ? note : $"{record.Note}; {note}";
        if (merged.Length > MaxNoteLength) return $"With the reason already there this passes {MaxNoteLength} characters. Shorten it.";
        if (record.Amount + amount > MaxAmount) return "The total would be too large.";
        record.Amount += amount;
        record.Note = merged;
        record.UpdatedBy = actor;
        record.UpdatedUtc = now;
        return null;
    }

    private bool CanApprove() => httpContext.HttpContext?.User is { } user && user.Can(Permissions.Deductions.Approve);

    private bool CanAddDirectly() => httpContext.HttpContext?.User is { } user && user.Can(Permissions.Deductions.Add) && user.Can(Permissions.Deductions.Approve);

    private int? CallerUserId()
    {
        var user = httpContext.HttpContext?.User;
        var subject = user?.FindFirst("sub")?.Value ?? user?.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        return int.TryParse(subject, NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? id : null;
    }

    /// <summary>The signed-in user's id when they may edit deductions but not their own (HR), else null.</summary>
    private int? HrCallerUserId()
    {
        var user = httpContext.HttpContext?.User;
        if (user is null || !(user.Can(Permissions.Deductions.Edit) || user.Can(Permissions.Deductions.Add)) || user.Can(Permissions.Deductions.Own)) return null;
        var subject = user.FindFirst("sub")?.Value ?? user.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        return int.TryParse(subject, System.Globalization.NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? id : null;
    }

    private async Task<HashSet<int>> AdvancedWorkersAsync(DateOnly month, CancellationToken ct)
    {
        var next = month.AddMonths(1);
        return (await db.FinEntries.AsNoTracking()
            .Where(e => e.AdvanceWorkerId != null && e.Status == FinStatuses.Active && e.EntryDate >= month && e.EntryDate < next)
            .Select(e => e.AdvanceWorkerId!.Value).ToListAsync(ct)).ToHashSet();
    }

    private async Task<bool> IsFinalisedAsync(DateOnly month, CancellationToken ct) =>
        await db.PayrollPeriods.AnyAsync(p => p.Year == month.Year && p.Month == month.Month, ct);

    private static string Clean(string? value) => (value ?? "").Trim();

    private static Dictionary<string, string[]> ValidateName(string name)
    {
        var errors = new Dictionary<string, string[]>();
        if (name.Length == 0) errors["name"] = ["Enter a name for the deduction type."];
        else if (name.Length > MaxNameLength) errors["name"] = [$"Name must be {MaxNameLength} characters or fewer."];
        return errors;
    }

    private static DeductionResult Duplicate() =>
        new(400, Errors: new() { ["name"] = ["A deduction type with this name already exists."] });

    public static string Label(DateOnly month) => month.ToString("yyyy-MM", CultureInfo.InvariantCulture);
}
