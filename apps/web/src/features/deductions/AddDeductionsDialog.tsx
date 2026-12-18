import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Loader2, Save, Search } from "lucide-react";
import { addDeductions, type DeductionType, type MonthDeductions, type MonthDeductionWorker } from "../../api/deductions";
import { ApiError } from "../../api/client";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Select, cx, inputClass } from "../../ui";
import { formatMoney, parseMoneyInput } from "../finance/financeFormat";

const MAX_REASON = 200;

interface Props {
  month: string;
  workers: MonthDeductionWorker[];
  /** The types that can be typed: active ones, without Advance / Loan. */
  types: DeductionType[];
  /** Without the approve key the amounts wait for a manager instead of counting at once. */
  needsApproval?: boolean;
  variant: "center" | "sheet";
  onClose: () => void;
  onSaved: (data: MonthDeductions, people: number, total: number, pending: number) => void;
}

/** One sheet for everyone: choose the type and reason once, type amounts down the list. An amount is added to what the person already has of that type. */
export function AddDeductionsDialog({ month, workers, types, needsApproval = false, variant, onClose, onSaved }: Props) {
  const [typeId, setTypeId] = useState(types.length > 0 ? String(types[0].id) : "");
  const [reason, setReason] = useState("");
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const people = workers.filter((w) => !w.isSelf && !w.locked);
  const text = search.trim().toLowerCase();
  const visible = people.filter((w) => (!group || (group === "Employee") === (w.category === "Employee")) && (!text || w.fullName.toLowerCase().includes(text) || w.workerCode.toLowerCase().includes(text)));
  // Filtering only hides rows: whatever was typed on a hidden row is still saved, and still counted below.
  const filled = people.filter((w) => (amounts[w.workerId] ?? "").trim() !== "");
  const total = filled.reduce((sum, w) => sum + Math.round((parseMoneyInput(amounts[w.workerId]) ?? 0) * 100), 0) / 100;
  const existingOf = (w: MonthDeductionWorker) => w.entries.find((e) => String(e.deductionTypeId) === typeId);
  const reasonOf = (w: MonthDeductionWorker) => (reasons[w.workerId] ?? reason).trim();

  function clearError(workerId: number) {
    setRowErrors((current) => {
      const next = { ...current };
      delete next[workerId];
      return next;
    });
  }

  /** Enter moves down the column instead of saving everything half typed. */
  function moveDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = Array.from(listRef.current?.querySelectorAll<HTMLInputElement>("input[data-amount]") ?? []);
    inputs[inputs.indexOf(event.currentTarget) + 1]?.focus();
  }

  function showAll() {
    setSearch("");
    setGroup("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const problems: Record<number, string> = {};
    const rows = filled.map((w) => {
      const value = parseMoneyInput(amounts[w.workerId]);
      const existing = existingOf(w);
      const why = reasonOf(w);
      const note = existing && existing.note !== why ? `${existing.note}; ${why}` : why;
      if (value === null || value <= 0) problems[w.workerId] = "Enter an amount above zero with at most 2 decimals.";
      else if (!why) problems[w.workerId] = "Enter the reason, above or on this row.";
      else if (note.length > MAX_REASON) problems[w.workerId] = `With the reason already there this passes ${MAX_REASON} characters. Shorten it, or edit it from the person's panel.`;
      // The server adds the amount to what is there and keeps both reasons.
      return { workerId: w.workerId, amount: value ?? 0, note: why };
    });
    setRowErrors(problems);
    setGeneral(!typeId ? "Choose the deduction type." : filled.length === 0 ? "Enter an amount for at least one person." : null);
    if (Object.keys(problems).length > 0) return showAll();
    if (!typeId || filled.length === 0) return;

    setPending(true);
    try {
      const result = await addDeductions(month, Number(typeId), rows);
      onSaved(result.month, filled.length, total, result.pending);
    } catch (failure) {
      if (failure instanceof ApiError && failure.fieldErrors) {
        const mapped: Record<number, string> = {};
        const rest: string[] = [];
        for (const [key, messages] of Object.entries(failure.fieldErrors)) {
          const row = /^workers\[(\d+)\]/i.exec(key);
          const worker = row && filled[Number(row[1])];
          if (worker) mapped[worker.workerId] = messages.join(" ");
          else rest.push(...messages);
        }
        setRowErrors(mapped);
        showAll();
        setGeneral(rest.length > 0 ? rest.join(" ") : "Nothing was saved. Correct the marked rows and save again.");
      } else {
        setGeneral(failure instanceof ApiError ? failure.message : "Something went wrong. Please try again.");
      }
      setPending(false);
    }
  }

  return (
    <Dialog open title="Add deductions" onClose={pending ? () => {} : onClose} initialFocusRef={searchRef} variant={variant} size="xl">
      <form onSubmit={submit} noValidate className="mt-3 space-y-4">
        <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
          <Select label="Deduction type" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            {types.length === 0 && <option value="">No types in use</option>}
            {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <TextField label="Reason for everyone" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={MAX_REASON} autoComplete="off" onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative [&_input]:pe-9 min-w-52 flex-1">
            <TextField label="Search by name or ID" hideLabel placeholder="Search by name or ID" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} inputRef={searchRef} autoComplete="off" />
            <Search aria-hidden="true" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400" />
          </div>
          <Select label="Show" hideLabel value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Everyone</option>
            <option value="Worker">Site workers</option>
            <option value="Employee">Office employees</option>
          </Select>
        </div>

        <ul ref={listRef} aria-label="People" className="max-h-[45dvh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {visible.map((w) => {
            const existing = existingOf(w);
            const typed = parseMoneyInput(amounts[w.workerId] ?? "") ?? 0;
            return (
              <li key={w.workerId} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1.2fr)]">
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <p className="break-words text-[15px] font-medium text-ink-900">{w.fullName}</p>
                  <p className="text-[13px] tabular-nums text-ink-500">
                    {w.workerCode}
                    {existing && <> · already {formatMoney(existing.amount)}{typed > 0 && <span className="font-medium text-amber-900">, will be {formatMoney(existing.amount + typed)}</span>}</>}
                  </p>
                </div>
                <input data-amount type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" aria-label={`Amount for ${w.fullName}`} aria-invalid={rowErrors[w.workerId] ? true : undefined}
                  value={amounts[w.workerId] ?? ""} onKeyDown={moveDown}
                  onChange={(e) => {
                    setAmounts((current) => ({ ...current, [w.workerId]: e.target.value }));
                    clearError(w.workerId);
                  }}
                  className={cx(inputClass, "text-right tabular-nums", rowErrors[w.workerId] && "!border-danger")} />
                <input type="text" maxLength={MAX_REASON} autoComplete="off" aria-label={`Reason for ${w.fullName}`} placeholder={reason.trim() || "Reason"}
                  value={reasons[w.workerId] ?? ""} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                  onChange={(e) => {
                    const value = e.target.value;
                    // Emptied again, the row goes back to the reason for everyone.
                    setReasons((current) => {
                      const next = { ...current, [w.workerId]: value };
                      if (value === "") delete next[w.workerId];
                      return next;
                    });
                    clearError(w.workerId);
                  }}
                  className={inputClass} />
                {rowErrors[w.workerId] && <p role="alert" className="col-span-2 text-[13px] text-danger sm:col-span-3">{rowErrors[w.workerId]}</p>}
              </li>
            );
          })}
          {visible.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-600">No one matches.</li>}
        </ul>

        {needsApproval && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">A manager approves these before they are taken from pay.</p>
        )}
        {general && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm font-semibold tabular-nums text-ink-900">
            {filled.length} {filled.length === 1 ? "person" : "people"} · AED {formatMoney(total)}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || types.length === 0}>
              {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : <Save aria-hidden="true" size={16} />}
              {needsApproval ? "Send for approval" : "Save deductions"}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
