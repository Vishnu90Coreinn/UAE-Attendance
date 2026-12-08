import { useState, type FormEvent } from "react";
import { HandCoins, Pencil, Plus, Save, Trash2 } from "lucide-react";
import type { SalaryAdvance } from "../../api/advances";
import { ApiError } from "../../api/client";
import type { DeductionRequest } from "../../api/deductionRequests";
import { addDeductions, saveDeductions, type DeductionType, type MonthDeductions, type MonthDeductionWorker } from "../../api/deductions";
import { Dialog } from "../../components/Dialog";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";
import { Button, cx, inputClass, notify } from "../../ui";
import { formatMoney } from "../finance/financeFormat";
import { AdvancesPanel } from "./AdvancesPanel";
import { ApprovalsPanel } from "./ApprovalsPanel";

/** The seeded "Advance / Loan" deduction type, which salary advances fill in. */
export const ADVANCE_TYPE_ID = 1;

interface Props {
  month: string;
  worker: MonthDeductionWorker;
  salary: number | undefined;
  /** The deduction types that can be typed: active ones, without Advance / Loan. */
  types: DeductionType[];
  advances: SalaryAdvance[];
  /** Adding new deductions; follows canEdit when not said. */
  canAdd?: boolean;
  /** Changing or removing deductions already there. */
  canEdit: boolean;
  /** Giving advances; follows canEdit when not said. */
  canAdvance?: boolean;
  /** Voiding advances; follows canAdvance when not said. */
  canCancelAdvance?: boolean;
  /** Without the approve key, a new deduction waits for a manager. */
  needsApproval?: boolean;
  /** This person's deductions and advances waiting for approval, or rejected. */
  requests?: DeductionRequest[];
  finalised: boolean;
  variant: "drawer" | "sheet";
  onClose: () => void;
  onSaved: (data: MonthDeductions) => void;
  onChanged: () => void;
  onGive: () => void;
  onPrint: (voucherIds: number[]) => void;
  printing: boolean;
}

/** The form for one deduction: a new one, or the one being changed. */
interface Form {
  typeId: number;
  amount: string;
  note: string;
  /** True when changing an entry that is already saved: its type stays. */
  existing: boolean;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "danger" }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-ink-600">{label}</dt>
      <dd className={cx("mt-0.5 break-words font-display text-lg font-bold tabular-nums sm:text-xl", tone === "danger" ? "text-danger" : "text-ink-900")}>{value}</dd>
    </div>
  );
}

/** Everything about one person's month: what is left of the pay, their advances, and each other deduction. */
export function PersonPanel({ month, worker, salary, types, advances, canEdit, canAdd = canEdit, canAdvance = canEdit, canCancelAdvance = canAdvance, needsApproval = false, requests = [], finalised, variant, onClose, onSaved, onChanged, onGive, onPrint, printing }: Props) {
  const [form, setForm] = useState<Form | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const frozen = finalised || !!worker.isSelf || !!worker.locked;
  /** Edit and remove what is there. */
  const locked = frozen || !canEdit;
  const mayAdd = !frozen && canAdd;
  const advance = worker.entries.find((e) => e.deductionTypeId === ADVANCE_TYPE_ID);
  const others = worker.entries.filter((e) => e.deductionTypeId !== ADVANCE_TYPE_ID);
  const total = worker.entries.reduce((sum, e) => sum + Math.round(e.amount * 100), 0) / 100;
  const left = salary ? Math.round((salary - total) * 100) / 100 : null;
  const free = types.filter((t) => !others.some((e) => e.deductionTypeId === t.id));
  const typeName = (id: number) => types.find((t) => t.id === id)?.name;
  const saved = form?.existing ? others.find((e) => e.deductionTypeId === form.typeId) : undefined;
  const dirty = (!locked || mayAdd) && !!form && (form.amount !== (saved ? String(saved.amount) : "") || form.note !== (saved?.note ?? ""));
  const note = finalised ? "This month is finalised. Nothing here can change."
    : worker.locked ? "The office payroll for this month is finalised. Nothing here can change."
    : worker.isSelf ? "This is your own record: a manager must change it." : null;

  function open(next: Form) {
    setForm(next);
    setRemoving(null);
    setError(null);
  }

  function change(patch: Partial<Form>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setError(null);
  }

  /** Saves this person only. An entry of a switched-off type is not sent: the server refuses it, and keeps it as it is. */
  async function send(entries: MonthDeductions["workers"][number]["entries"], done: string) {
    setSaving(true);
    setError(null);
    try {
      const kept = entries.filter((e) => e.deductionTypeId === ADVANCE_TYPE_ID || typeName(e.deductionTypeId));
      onSaved(await saveDeductions(month, [{ workerId: worker.workerId, entries: kept }]));
      setForm(null);
      setRemoving(null);
      notify.success(done);
    } catch (reason) {
      setError(reason instanceof ApiError ? (reason.fieldErrors ? Object.values(reason.fieldErrors).flat().join(" ") : reason.message) : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  /** A new deduction: counted at once, or sent to a manager when this user cannot approve. */
  async function add(typeId: number, amount: number, why: string) {
    setSaving(true);
    setError(null);
    try {
      const result = await addDeductions(month, typeId, [{ workerId: worker.workerId, amount, note: why }]);
      onSaved(result.month);
      setForm(null);
      if (result.pending > 0) {
        notify.success(`AED ${formatMoney(amount)} for ${worker.fullName} sent to a manager for approval.`);
        onChanged();
      } else notify.success(`Deductions saved for ${worker.fullName}.`);
    } catch (reason) {
      setError(reason instanceof ApiError ? (reason.fieldErrors ? Object.values(reason.fieldErrors).flat().join(" ") : reason.message) : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) return setError("Enter an amount above 0 with at most 2 decimal places.");
    if (form.note.trim() === "") return setError("Enter the reason for this deduction.");
    if (!form.existing) return void add(form.typeId, amount, form.note.trim());
    const entry = { deductionTypeId: form.typeId, amount, note: form.note.trim() };
    const entries = [...worker.entries.filter((e) => e.deductionTypeId !== form.typeId), entry].sort((a, b) => a.deductionTypeId - b.deductionTypeId);
    void send(entries, `Deductions saved for ${worker.fullName}.`);
  }

  const editor = form && (
    <form noValidate onSubmit={submit} aria-label={form.existing ? `Change ${typeName(form.typeId)}` : "New deduction"} className="space-y-3 rounded-lg border border-brand-300 bg-brand-50 p-3">
      {form.existing ? (
        <p className="text-sm font-semibold text-ink-900">{typeName(form.typeId)}</p>
      ) : (
        <label className="block text-sm font-medium text-ink-800">
          Type
          <select value={form.typeId} disabled={saving} onChange={(e) => change({ typeId: Number(e.target.value) })} className={cx(inputClass, "mt-1 w-full")}>
            {free.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
        <label className="block text-sm font-medium text-ink-800">
          Amount (AED)
          <input type="number" inputMode="decimal" min="0" step="0.01" autoFocus value={form.amount} disabled={saving} onChange={(e) => change({ amount: e.target.value })} className={cx(inputClass, "mt-1 w-full")} />
        </label>
        <label className="block text-sm font-medium text-ink-800">
          Reason
          <input type="text" maxLength={200} placeholder="For example, damaged tool" value={form.note} disabled={saving} onChange={(e) => change({ note: e.target.value })} className={cx(inputClass, "mt-1 w-full")} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" icon={Save} disabled={saving || !dirty}>{saving ? "Saving..." : !form.existing && needsApproval ? "Send for approval" : "Save deduction"}</Button>
        <Button variant="secondary" disabled={saving} onClick={() => { setForm(null); setError(null); }}>Cancel</Button>
      </div>
    </form>
  );

  return (
    <Dialog open title={worker.fullName} onClose={() => (dirty ? setLeaving(true) : onClose())} variant={variant}>
      <UnsavedChangesGuard dirty={dirty} pending={saving} subject="deduction edits" cancelLabel="Keep editing" />
      <div className="mt-1 space-y-5">
        <p className="text-sm text-ink-600">{worker.workerCode}</p>
        {note && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{note}</p>}

        <div className="rounded-card border border-line bg-ink-50 p-4">
          <dl className="grid grid-cols-3 gap-3">
            <Stat label="Salary" value={salary ? formatMoney(salary) : "–"} />
            <Stat label="Deducting" value={formatMoney(total)} />
            <Stat label="Left to pay" value={left === null ? "–" : `${left < 0 ? "−" : ""}${formatMoney(Math.abs(left))}`} tone={left !== null && left < 0 ? "danger" : undefined} />
          </dl>
          {!!salary && (
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-200" aria-hidden="true">
              <div className={cx("h-full rounded-full", total > salary ? "bg-danger" : "bg-brand-600")} style={{ width: `${Math.min((total / salary) * 100, 100)}%` }} />
            </div>
          )}
          <p className="mt-2 text-xs text-ink-600">{left !== null && left < 0 ? "Deductions are more than the salary." : "AED, before overtime or absence."}</p>
        </div>

        {advance && !worker.fromAdvances && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">Advance / Loan AED {formatMoney(advance.amount)}, entered without a voucher</p>
            <p>{advance.note}</p>
            {!locked && (
              <Button size="sm" variant="ghost" icon={Trash2} disabled={saving || dirty} className="mt-1 text-red-700" onClick={() => void send(others, "Removed.")}>
                Remove it
              </Button>
            )}
          </div>
        )}

        <ApprovalsPanel onePerson requests={requests} variant={variant === "sheet" ? "sheet" : "center"} onChanged={onChanged} />

        <div className="space-y-2">
          <AdvancesPanel onePerson advances={advances} canEdit={canAdvance && !worker.isSelf} canVoid={canCancelAdvance && !worker.isSelf} finalised={finalised || !!worker.locked} onPrint={onPrint} printing={printing} variant={variant === "sheet" ? "sheet" : "center"} onChanged={onChanged} />
          {!frozen && canAdvance && <Button variant="secondary" icon={HandCoins} disabled={dirty} onClick={onGive}>Give advance to {worker.fullName}</Button>}
        </div>

        <section aria-labelledby="other-heading" className="rounded-lg border border-line bg-white p-4">
          <h3 id="other-heading" className="text-base font-semibold text-ink-800">Other deductions</h3>
          {others.length === 0 && !form && <p className="mt-2 text-sm text-ink-600">Nothing else is deducted this month.</p>}
          {others.length > 0 && (
            <ul className="mt-1 divide-y divide-line">
              {others.map((entry) => {
                const name = typeName(entry.deductionTypeId);
                if (form?.existing && form.typeId === entry.deductionTypeId) return <li key={entry.deductionTypeId} className="py-3">{editor}</li>;
                return (
                  <li key={entry.deductionTypeId} className="py-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="font-semibold text-ink-900">{name ?? "Switched-off type"}</p>
                        <p className="break-words text-[13px] text-ink-600">{entry.note}</p>
                        {!name && <p className="text-[13px] text-ink-500">Switch the type back on to change or remove it.</p>}
                      </div>
                      <p className="font-semibold tabular-nums text-ink-900">AED {formatMoney(entry.amount)}</p>
                      {!locked && name && (
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" icon={Pencil} disabled={saving || dirty} aria-label={`Edit ${name}`} onClick={() => open({ typeId: entry.deductionTypeId, amount: String(entry.amount), note: entry.note, existing: true })}>Edit</Button>
                          <Button size="sm" variant="ghost" icon={Trash2} disabled={saving || dirty} aria-label={`Remove ${name}`} className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => { setForm(null); setError(null); setRemoving(entry.deductionTypeId); }}>Remove</Button>
                        </div>
                      )}
                    </div>
                    {removing === entry.deductionTypeId && (
                      <div role="alertdialog" aria-label={`Remove ${name}?`} className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                        <p>Remove this AED {formatMoney(entry.amount)} deduction from {worker.fullName}?</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button size="sm" variant="danger" disabled={saving} onClick={() => void send(worker.entries.filter((e) => e.deductionTypeId !== entry.deductionTypeId), "Deduction removed.")}>Yes, remove</Button>
                          <Button size="sm" variant="secondary" disabled={saving} onClick={() => setRemoving(null)}>Keep it</Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {form && !form.existing && <div className="mt-3">{editor}</div>}
          {!locked && !form && free.length === 0 && others.length > 0 && (
            <p className="mt-2 text-[13px] text-ink-500">Each type is used once a month. Edit the amount above, or create another type under Deduction types.</p>
          )}
          {!form && error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
          {mayAdd && !form && free.length > 0 && (
            <Button variant="secondary" icon={Plus} className="mt-3" disabled={saving} onClick={() => open({ typeId: free[0].id, amount: "", note: "", existing: false })}>Add deduction</Button>
          )}
        </section>

        {leaving ? (
          <div role="alertdialog" aria-label="Discard unsaved changes?" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p>The deduction you typed has not been saved.</p>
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
