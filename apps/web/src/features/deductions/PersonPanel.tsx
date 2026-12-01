import { useState } from "react";
import { HandCoins, Save, Trash2 } from "lucide-react";
import type { SalaryAdvance } from "../../api/advances";
import { ApiError } from "../../api/client";
import { saveDeductions, type DeductionType, type MonthDeductions, type MonthDeductionWorker } from "../../api/deductions";
import { Dialog } from "../../components/Dialog";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { Button, cx, inputClass, notify } from "../../ui";
import { formatMoney } from "../finance/financeFormat";
import { AdvancesPanel } from "./AdvancesPanel";

/** The seeded "Advance / Loan" deduction type, which salary advances fill in. */
export const ADVANCE_TYPE_ID = 1;

interface Draft {
  amount: string;
  note: string;
}

const draftOf = (worker: MonthDeductionWorker): Record<number, Draft> =>
  Object.fromEntries(worker.entries.filter((e) => e.deductionTypeId !== ADVANCE_TYPE_ID).map((e) => [e.deductionTypeId, { amount: String(e.amount), note: e.note }]));

interface Props {
  month: string;
  worker: MonthDeductionWorker;
  salary: number | undefined;
  /** The deduction types that can be typed: active ones, without Advance / Loan. */
  types: DeductionType[];
  advances: SalaryAdvance[];
  /** HR, Manager or Administrator. */
  canEdit: boolean;
  /** Giving and voiding advances; follows canEdit when not said. */
  canAdvance?: boolean;
  finalised: boolean;
  variant: "drawer" | "sheet";
  onClose: () => void;
  onSaved: (data: MonthDeductions) => void;
  onChanged: () => void;
  onGive: () => void;
  onPrint: (voucherIds: number[]) => void;
  printing: boolean;
}

/** Everything about one person's month: their advances with vouchers, and the other deductions, saved here. */
export function PersonPanel({ month, worker, salary, types, advances, canEdit, canAdvance = canEdit, finalised, variant, onClose, onSaved, onChanged, onGive, onPrint, printing }: Props) {
  const [draft, setDraft] = useState(() => draftOf(worker));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const locked = finalised || !canEdit || !!worker.isSelf || !!worker.locked;
  const dirty = !locked && types.some((t) => {
    const now = draft[t.id] ?? { amount: "", note: "" };
    const was = draftOf(worker)[t.id] ?? { amount: "", note: "" };
    return now.amount !== was.amount || now.note !== was.note;
  });
  const advance = worker.entries.find((e) => e.deductionTypeId === ADVANCE_TYPE_ID);
  const total = worker.entries.reduce((sum, e) => sum + e.amount, 0);
  const note = finalised ? "This month is finalised. Nothing here can change."
    : worker.locked ? "The office payroll for this month is finalised. Nothing here can change."
    : worker.isSelf ? "This is your own record: a manager must change it." : null;

  function change(typeId: number, patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, [typeId]: { ...(current[typeId] ?? { amount: "", note: "" }), ...patch } }));
    setError(null);
  }

  /** Saves this person only. The Advance / Loan figure goes back as it is (or is left out, to remove an old one). */
  async function send(entries: MonthDeductionWorker["entries"], done: string) {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveDeductions(month, [{ workerId: worker.workerId, entries }]);
      const mine = saved.workers.find((w) => w.workerId === worker.workerId);
      if (mine) setDraft(draftOf(mine));
      onSaved(saved);
      notify.success(done);
    } catch (reason) {
      setError(reason instanceof ApiError ? (reason.fieldErrors ? Object.values(reason.fieldErrors).flat().join(" ") : reason.message) : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function save() {
    const entries = advance ? [advance] : [];
    for (const type of types) {
      const row = draft[type.id];
      if (!row || row.amount.trim() === "") continue;
      const amount = Number(row.amount);
      if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) return setError(`${type.name}: enter an amount above 0 with at most 2 decimal places.`);
      if (row.note.trim() === "") return setError(`${type.name}: enter the reason for this deduction.`);
      entries.push({ deductionTypeId: type.id, amount, note: row.note.trim() });
    }
    void send(entries, `Deductions saved for ${worker.fullName}.`);
  }

  return (
    <Dialog open title={worker.fullName} onClose={() => (dirty ? setLeaving(true) : onClose())} variant={variant}>
      <UnsavedChangesGuard dirty={dirty} pending={saving} subject="deduction edits" cancelLabel="Keep editing" />
      <div className="mt-2 space-y-5">
        <p className="text-sm text-ink-600">
          {worker.workerCode} · deducting AED {formatMoney(total)}{salary ? ` of a ${formatMoney(salary)} salary` : ""}
        </p>
        {note && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{note}</p>}

        {advance && !worker.fromAdvances && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">Advance / Loan AED {formatMoney(advance.amount)}, entered without a voucher</p>
            <p>{advance.note}</p>
            {!locked && (
              <Button size="sm" variant="ghost" icon={Trash2} disabled={saving || dirty} className="mt-1 text-red-700" onClick={() => void send(worker.entries.filter((e) => e.deductionTypeId !== ADVANCE_TYPE_ID), "Removed.")}>
                Remove it
              </Button>
            )}
          </div>
        )}

        <AdvancesPanel onePerson advances={advances} canEdit={canAdvance && !worker.isSelf} finalised={finalised || !!worker.locked} onPrint={onPrint} printing={printing} variant={variant === "sheet" ? "sheet" : "center"} onChanged={onChanged} />
        {!locked && <Button variant="secondary" icon={HandCoins} disabled={dirty} onClick={onGive}>Give advance to {worker.fullName}</Button>}

        <section aria-labelledby="other-heading">
          <h3 id="other-heading" className="text-base font-semibold text-ink-800">Other deductions</h3>
          <div className="mt-2 space-y-3">
            {types.map((type) => {
              const row = draft[type.id] ?? { amount: "", note: "" };
              const missing = Number(row.amount) > 0 && row.note.trim() === "";
              return (
                <fieldset key={type.id} className="grid gap-2 sm:grid-cols-[8rem_1fr]">
                  <legend className="mb-1 text-sm font-medium text-ink-800">{type.name}</legend>
                  <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="Amount" aria-label={`${type.name} amount`} value={row.amount} disabled={locked || saving} onChange={(e) => change(type.id, { amount: e.target.value })} className={inputClass} />
                  <input type="text" maxLength={200} placeholder="Reason" aria-label={`Reason for ${type.name}`} value={row.note} disabled={locked || saving} aria-invalid={missing || undefined} onChange={(e) => change(type.id, { note: e.target.value })} className={cx(inputClass, missing && "!border-danger")} />
                </fieldset>
              );
            })}
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
          {!locked && (
            <Button icon={Save} className="mt-3" disabled={!dirty || saving} onClick={save}>{saving ? "Saving..." : "Save deductions"}</Button>
          )}
        </section>

        {leaving ? (
          <div role="alertdialog" aria-label="Discard unsaved changes?" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p>The deductions you typed have not been saved.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setLeaving(false)}>Keep editing</Button>
              <Button variant="danger" size="sm" onClick={onClose}>Discard changes</Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => (dirty ? setLeaving(true) : onClose())}>Close</Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
