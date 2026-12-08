import { useState, type ChangeEvent } from "react";
import { Ban, Loader2, Paperclip, Printer } from "lucide-react";
import { Link } from "react-router-dom";
import { attachAdvanceFiles, voidAdvance, type SalaryAdvance } from "../../api/advances";
import { ApiError } from "../../api/client";
import { Button, buttonClass, notify, StatusBadge, cx } from "../../ui";
import { formatDay, formatMoney } from "../finance/financeFormat";
import { ReceiptDialog } from "../finance/ReceiptDialog";
import { receiptProblem, shrinkPhoto } from "../finance/receiptFile";
import { VoidDialog } from "../finance/VoidDialog";

interface Props {
  advances: SalaryAdvance[];
  /** May attach the signed copy (whoever may give advances). */
  canEdit: boolean;
  /** May void; follows canEdit when not said. */
  canVoid?: boolean;
  finalised: boolean;
  /** Downloads the given vouchers as one PDF. */
  onPrint: (voucherIds: number[]) => void;
  printing: boolean;
  variant: "center" | "sheet";
  onChanged: () => void;
  /** Inside one person's panel the name is already the title, so each line is led by its date. */
  onePerson?: boolean;
}

/** Salary advances: the voucher to print and sign, and the signed copy kept with it. */
export function AdvancesPanel({ advances, canEdit, canVoid = canEdit, finalised, onPrint, printing, variant, onChanged, onePerson = false }: Props) {
  const [voiding, setVoiding] = useState<SalaryAdvance | null>(null);
  const [viewing, setViewing] = useState<SalaryAdvance | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Oldest first, so the pages come out in voucher order.
  const printable = advances.filter((a) => a.status === "Active" && a.voucherId != null).map((a) => a.voucherId!).sort((a, b) => a - b);

  async function attach(advance: SalaryAdvance, event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;
    setError(null);
    try {
      const files = await Promise.all(picked.map(shrinkPhoto));
      const problem = files.map(receiptProblem).find(Boolean);
      if (problem) return setError(problem);
      await attachAdvanceFiles(advance.entryId, files);
      notify.success(`Attached to ${advance.entryNo}.`);
      onChanged();
    } catch (failure) {
      setError(failure instanceof ApiError ? (failure.fieldErrors ? Object.values(failure.fieldErrors).flat().join(" ") : failure.message) : "The file could not be attached.");
    }
  }

  return (
    <section aria-labelledby="advances-heading" className="rounded-lg border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <h2 id="advances-heading" className="text-base font-semibold text-ink-800">{onePerson ? "Advances" : "Salary advances this month"}</h2>
        {printable.length > 1 && (
          <Button size="sm" variant="secondary" icon={printing ? Loader2 : Printer} disabled={printing} onClick={() => onPrint(printable)}>
            Print all {printable.length} vouchers
          </Button>
        )}
      </div>
      {error && <p role="alert" className="mx-4 mt-2 text-sm text-danger">{error}</p>}
      {advances.length === 0 ? (
        <p className="px-4 py-4 text-sm text-ink-600">No advances given for this month.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {advances.map((a) => {
            const voided = a.status === "Voided";
            return (
              <li key={a.entryId} aria-label={`${a.workerName} ${a.entryNo}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-52">
                  <p className={cx("break-words font-semibold", voided ? "text-ink-500 line-through" : "text-ink-900")}>{onePerson ? formatDay(a.date) : a.workerName}</p>
                  <p className="text-[13px] text-ink-500">
                    {!onePerson && <><span className="tabular-nums">{formatDay(a.date)}</span> · </>}{a.accountName} · <span className="font-mono">{a.voucherCode ?? a.entryNo}</span>
                  </p>
                  {a.purpose && <p className="text-[13px] text-ink-600">{a.purpose}</p>}
                  {voided && <p className="text-[13px] text-ink-600">{a.voidReason}</p>}
                </div>
                <p className={cx("tabular-nums font-semibold", voided ? "text-ink-500 line-through" : "text-ink-900")}>AED {formatMoney(a.amount)}</p>
                {voided ? (
                  <StatusBadge tone="danger" variant="soft">Voided</StatusBadge>
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    <Link to={`/finance/vouchers?entryId=${a.entryId}`} aria-label={`Print voucher for ${a.entryNo}`} className={buttonClass("ghost", "sm", "text-brand-700")}>
                      <Printer aria-hidden="true" size={16} /> Voucher
                    </Link>
                    {a.attachments.length > 0 && (
                      <Button size="sm" variant="ghost" icon={Paperclip} className="text-ink-600" onClick={() => setViewing(a)} aria-label={`View attachment for ${a.entryNo}`}>
                        View {a.attachments.length}
                      </Button>
                    )}
                    {canEdit && !a.isSelf && (
                      <label className={buttonClass("ghost", "sm", "cursor-pointer text-ink-600 focus-within:outline-2 focus-within:outline-brand-500")}>
                        <Paperclip aria-hidden="true" size={16} /> Attach signed copy
                        <input type="file" accept="application/pdf,image/jpeg,image/png" multiple className="sr-only" aria-label={`Attach signed copy to ${a.entryNo}`} onChange={(e) => void attach(a, e)} />
                      </label>
                    )}
                    {canVoid && !a.isSelf && !finalised && (
                      <Button size="sm" variant="ghost" icon={Ban} className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => setVoiding(a)} aria-label={`Void ${a.entryNo}`}>
                        Void
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {voiding && (
        <VoidDialog
          title={`Void ${voiding.entryNo}?`}
          message={`The AED ${formatMoney(voiding.amount)} advance to ${voiding.workerName} and its voucher will no longer count, and it comes off this month's deduction.`}
          confirmLabel="Void"
          variant={variant}
          onClose={() => setVoiding(null)}
          onConfirm={async (reason) => {
            await voidAdvance(voiding.entryId, reason);
            notify.success(`${voiding.entryNo} was voided.`);
            setVoiding(null);
            onChanged();
          }}
        />
      )}
      {viewing && <ReceiptDialog title={`Signed voucher · ${viewing.workerName}`} files={viewing.attachments} variant={variant} onClose={() => setViewing(null)} />}
    </section>
  );
}
