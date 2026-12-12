import { useState } from "react";
import { Check, Clock, Loader2, Undo2, X } from "lucide-react";
import { ApiError } from "../../api/client";
import { approveDeductionRequest, rejectDeductionRequest, withdrawDeductionRequest, type DeductionRequest } from "../../api/deductionRequests";
import { Button, StatusBadge, cx, notify } from "../../ui";
import { formatDay, formatMoney } from "../finance/financeFormat";
import { VoidDialog } from "../finance/VoidDialog";

interface Props {
  requests: DeductionRequest[];
  variant: "center" | "sheet";
  /** Inside one person's panel the name is already the title. */
  onePerson?: boolean;
  onChanged: () => void;
}

function message(error: unknown): string {
  if (error instanceof ApiError) return error.fieldErrors ? Object.values(error.fieldErrors).flat().join(" ") : error.message;
  return "Something went wrong. Please try again.";
}

const what = (r: DeductionRequest) => (r.kind === "Advance" ? "Salary advance" : r.typeName);

/**
 * Deductions and advances added by someone without the approve key. They count for nothing until a manager approves:
 * the deduction is then added to the month, or the advance given with its voucher. Rejected ones stay visible to the
 * person who asked, with the reason.
 */
export function ApprovalsPanel({ requests, variant, onePerson = false, onChanged }: Props) {
  const [busy, setBusy] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<DeductionRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pending = requests.filter((r) => r.status === "Pending");
  const rejected = requests.filter((r) => r.status === "Rejected" && r.mine);
  const shown = [...pending, ...rejected];
  if (shown.length === 0) return null;
  const deciding = pending.some((r) => r.canDecide);
  const total = pending.reduce((sum, r) => sum + Math.round(r.amount * 100), 0) / 100;

  async function act(request: DeductionRequest, run: () => Promise<unknown>, done: string) {
    setBusy(request.id);
    setError(null);
    try {
      await run();
      notify.success(done);
      onChanged();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby={onePerson ? "person-approvals-heading" : "approvals-heading"} className="rounded-card border border-amber-300 bg-amber-50/60">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4">
        <h2 id={onePerson ? "person-approvals-heading" : "approvals-heading"} className="flex items-center gap-2 text-base font-semibold text-ink-900">
          <Clock aria-hidden="true" size={18} className="text-amber-700" />
          {deciding ? "Waiting for your approval" : "Waiting for approval"}
        </h2>
        {pending.length > 0 && (
          <p className="text-sm tabular-nums text-ink-700">
            {pending.length} {pending.length === 1 ? "item" : "items"} · AED {formatMoney(total)}
          </p>
        )}
      </div>
      <p className="px-4 text-[13px] text-ink-600">
        {deciding ? "Not counted in pay until approved. An approved advance is paid out and gets its voucher." : "A manager must approve these before they count in pay."}
      </p>
      {error && <p role="alert" className="mx-4 mt-2 text-sm text-danger">{error}</p>}
      <ul className="mt-2 divide-y divide-amber-200">
        {shown.map((r) => {
          const isRejected = r.status === "Rejected";
          return (
            <li key={r.id} aria-label={`${what(r)} for ${r.workerName}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-words font-semibold text-ink-900">
                  {onePerson ? what(r) : r.workerName}
                  {!onePerson && <span className="font-normal text-ink-600"> · {what(r)}</span>}
                </p>
                <p className="text-[13px] text-ink-600">
                  {r.kind === "Advance" && r.date && <><span className="tabular-nums">{formatDay(r.date)}</span> · {r.accountName} · </>}
                  {r.mine ? "Added by you" : `Added by ${r.requestedBy}`}
                </p>
                {r.note && <p className="break-words text-[13px] text-ink-700">{r.note}</p>}
                {isRejected && <p className="break-words text-[13px] text-red-800">Rejected by {r.decidedBy}: {r.decisionNote}</p>}
              </div>
              <p className={cx("font-semibold tabular-nums", isRejected ? "text-ink-500 line-through" : "text-ink-900")}>AED {formatMoney(r.amount)}</p>
              {isRejected ? (
                <StatusBadge tone="danger" variant="soft">Rejected</StatusBadge>
              ) : r.canDecide ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" icon={busy === r.id ? Loader2 : Check} disabled={busy !== null} aria-label={`Approve ${what(r)} for ${r.workerName}`}
                    onClick={() => void act(r, () => approveDeductionRequest(r.id), `Approved: AED ${formatMoney(r.amount)} for ${r.workerName}.`)}>
                    Approve
                  </Button>
                  <Button size="sm" variant="secondary" icon={X} disabled={busy !== null} aria-label={`Reject ${what(r)} for ${r.workerName}`} className="text-red-700" onClick={() => setRejecting(r)}>
                    Reject
                  </Button>
                </div>
              ) : r.mine ? (
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="warning" variant="soft">Pending</StatusBadge>
                  <Button size="sm" variant="ghost" icon={busy === r.id ? Loader2 : Undo2} disabled={busy !== null} aria-label={`Withdraw ${what(r)} for ${r.workerName}`}
                    onClick={() => void act(r, () => withdrawDeductionRequest(r.id), "Request withdrawn.")}>
                    Withdraw
                  </Button>
                </div>
              ) : (
                <StatusBadge tone="warning" variant="soft">Pending</StatusBadge>
              )}
            </li>
          );
        })}
      </ul>
      {rejecting && (
        <VoidDialog
          title={`Reject ${what(rejecting).toLowerCase()} for ${rejecting.workerName}?`}
          message={`The AED ${formatMoney(rejecting.amount)} will not be ${rejecting.kind === "Advance" ? "paid" : "deducted"}. ${rejecting.requestedBy} sees your reason.`}
          confirmLabel="Reject"
          confirmIcon={X}
          variant={variant}
          onClose={() => setRejecting(null)}
          onConfirm={async (reason) => {
            await rejectDeductionRequest(rejecting.id, reason);
            notify.success(`Rejected: ${rejecting.workerName}.`);
            setRejecting(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}
