import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { History, Loader2, Printer, Search, Send, TriangleAlert } from "lucide-react";
import { getAdvances, giveAdvances, type SalaryAdvance, type SalaryAdvanceWorker } from "../../api/advances";
import { ApiError } from "../../api/client";
import type { FinAccount } from "../../api/finance";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Select, cx, inputClass } from "../../ui";
import { formatMoney, parseMoneyInput } from "../finance/financeFormat";

interface Props {
  month: string;
  workers: SalaryAdvanceWorker[];
  accounts: FinAccount[];
  /** This month's advances, to show what each person already has. */
  advances: SalaryAdvance[];
  /** People with an Advance / Loan figure that has no voucher: it must be removed before they can be given one. */
  blocked: Set<number>;
  firstDate: string;
  lastDate: string;
  /** Opens the list already narrowed to one person. */
  initialSearch?: string;
  /** Without the approve key nothing is paid yet: the advances wait for a manager. */
  needsApproval?: boolean;
  variant: "center" | "sheet";
  onClose: () => void;
  onGiven: (entries: { entryId: number; entryNo: string; workerId: number }[], total: number, pending: number) => void;
}

function previousMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
}

const liveTotals = (advances: SalaryAdvance[]) => {
  const totals = new Map<number, number>();
  for (const a of advances) if (a.status === "Active") totals.set(a.workerId, (totals.get(a.workerId) ?? 0) + a.amount);
  return totals;
};

/** One sheet for everyone: choose the date and account once, type amounts down the list. Each filled row is saved as its own advance with its own voucher. */
export function GiveAdvancesDialog({ month, workers, accounts, advances, blocked, firstDate, lastDate, initialSearch = "", needsApproval = false, variant, onClose, onGiven }: Props) {
  const [date, setDate] = useState(lastDate);
  const [defaultAccount, setDefaultAccount] = useState(accounts.length === 1 ? String(accounts[0].id) : "");
  const [note, setNote] = useState("");
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [rowAccounts, setRowAccounts] = useState<Record<number, string>>({});
  const [search, setSearch] = useState(initialSearch);
  const [group, setGroup] = useState("");
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<{ date?: string; account?: string; note?: string }>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [copying, setCopying] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const already = useMemo(() => liveTotals(advances), [advances]);
  const people = workers.filter((w) => !w.isSelf);
  const text = search.trim().toLowerCase();
  const visible = people.filter((w) => (!group || w.category === group) && (!text || w.fullName.toLowerCase().includes(text) || w.workerCode.toLowerCase().includes(text)));
  // Filtering only hides rows: whatever was typed on a hidden row is still saved, and still counted below.
  const filled = people.filter((w) => !blocked.has(w.workerId) && (amounts[w.workerId] ?? "").trim() !== "");
  const total = filled.reduce((sum, w) => sum + Math.round((parseMoneyInput(amounts[w.workerId]) ?? 0) * 100), 0) / 100;
  const accountOf = (workerId: number) => rowAccounts[workerId] ?? defaultAccount;

  async function copyLastMonth() {
    setCopying(true);
    setGeneral(null);
    try {
      const totals = liveTotals((await getAdvances(previousMonth(month))).advances);
      if (totals.size === 0) setGeneral("No advances were given last month.");
      else setAmounts((current) => {
        const next = { ...current };
        for (const w of people) if (!blocked.has(w.workerId) && totals.has(w.workerId)) next[w.workerId] = String(totals.get(w.workerId));
        return next;
      });
    } catch (failure) {
      setGeneral(failure instanceof ApiError ? failure.message : "Last month's advances could not be read.");
    } finally {
      setCopying(false);
    }
  }

  /** Enter moves down the column instead of saving everything half typed. */
  function moveDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = Array.from(listRef.current?.querySelectorAll<HTMLInputElement>("input[data-amount]:not(:disabled)") ?? []);
    inputs[inputs.indexOf(event.currentTarget) + 1]?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const rows: Record<number, string> = {};
    const top: typeof errors = {};
    if (!date) top.date = "Enter the date.";
    for (const w of filled) {
      const value = parseMoneyInput(amounts[w.workerId]);
      if (value === null || value <= 0) rows[w.workerId] = "Enter an amount above zero with at most 2 decimals.";
      else if (!accountOf(w.workerId)) {
        rows[w.workerId] = "Choose what it is paid from.";
        top.account = "Choose cash or a bank account.";
      }
    }
    setRowErrors(rows);
    setErrors(top);
    setGeneral(filled.length === 0 ? "Enter an amount for at least one person." : null);
    if (filled.length === 0 || Object.keys(rows).length > 0 || top.date) {
      if (Object.keys(rows).length > 0) {
        setSearch("");
        setGroup("");
      }
      return;
    }
    setPending(true);
    try {
      const saved = await giveAdvances({
        date, note: note.trim(),
        rows: filled.map((w) => ({ workerId: w.workerId, amount: parseMoneyInput(amounts[w.workerId])!, accountId: Number(accountOf(w.workerId)) })),
      });
      onGiven(saved.entries, total, saved.pending ?? 0);
    } catch (failure) {
      if (failure instanceof ApiError && failure.fieldErrors) {
        const mapped: Record<number, string> = {};
        const rest: string[] = [];
        for (const [key, messages] of Object.entries(failure.fieldErrors)) {
          const row = /^rows\[(\d+)\]/i.exec(key);
          const worker = row && filled[Number(row[1])];
          if (worker) mapped[worker.workerId] = messages.join(" ");
          else rest.push(...messages);
        }
        setRowErrors(mapped);
        setSearch("");
        setGroup("");
        setGeneral(rest.length > 0 ? rest.join(" ") : "Nothing was saved. Correct the marked rows and save again.");
      } else {
        setGeneral(failure instanceof ApiError ? failure.message : "Something went wrong. Please try again.");
      }
      setPending(false);
    }
  }

  return (
    <Dialog open title="Give salary advances" onClose={pending ? () => {} : onClose} initialFocusRef={searchRef} variant={variant} size="xl">
      <form onSubmit={submit} noValidate className="mt-3 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label="Date given" type="date" value={date} min={firstDate} max={lastDate} onChange={(e) => setDate(e.target.value)} error={errors.date} />
          <Select label="Paid from" value={defaultAccount} error={errors.account} onChange={(e) => setDefaultAccount(e.target.value)}>
            <option value="">Choose cash or a bank account</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
          <TextField label="Note on every voucher (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} autoComplete="off" />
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
          <Button variant="secondary" icon={History} disabled={copying} onClick={() => void copyLastMonth()}>Same as last month</Button>
        </div>

        <ul ref={listRef} aria-label="People" className="max-h-[45dvh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {visible.map((w) => {
            const had = already.get(w.workerId) ?? 0;
            const typed = parseMoneyInput(amounts[w.workerId] ?? "") ?? 0;
            const over = w.monthlySalary > 0 && typed > 0 && had + typed > w.monthlySalary;
            const stuck = blocked.has(w.workerId);
            return (
              <li key={w.workerId} className="grid grid-cols-2 items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_14rem]">
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <p className="break-words text-[15px] font-medium text-ink-900">{w.fullName}</p>
                  <p className="text-[13px] tabular-nums text-ink-500">
                    {w.workerCode} · salary {formatMoney(w.monthlySalary)}{had > 0 && <> · already {formatMoney(had)}</>}
                  </p>
                </div>
                <input data-amount type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" disabled={stuck}
                  aria-label={`Advance for ${w.fullName}`} aria-invalid={rowErrors[w.workerId] ? true : undefined}
                  value={amounts[w.workerId] ?? ""} onKeyDown={moveDown}
                  onChange={(e) => {
                    setAmounts((current) => ({ ...current, [w.workerId]: e.target.value }));
                    setRowErrors((current) => { const next = { ...current }; delete next[w.workerId]; return next; });
                  }}
                  className={cx(inputClass, "text-right tabular-nums", rowErrors[w.workerId] && "!border-danger")} />
                <select aria-label={`Paid from, for ${w.fullName}`} disabled={stuck} value={accountOf(w.workerId)}
                  onChange={(e) => setRowAccounts((current) => ({ ...current, [w.workerId]: e.target.value }))}
                  className="select-control min-h-11 w-full rounded-lg border border-line bg-white px-2 text-sm text-ink-800 md:min-h-9">
                  <option value="">Choose</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                {stuck && <p className="col-span-2 text-[13px] text-amber-900 sm:col-span-3">Has an Advance / Loan amount without a voucher. Remove it on the Deductions page first.</p>}
                {over && <p className="col-span-2 flex gap-1.5 text-[13px] text-amber-900 sm:col-span-3"><TriangleAlert aria-hidden="true" size={15} className="mt-0.5 shrink-0" />More than the monthly salary: it may not be recovered from one month's pay.</p>}
                {rowErrors[w.workerId] && <p role="alert" className="col-span-2 text-[13px] text-danger sm:col-span-3">{rowErrors[w.workerId]}</p>}
              </li>
            );
          })}
          {visible.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-600">No one matches.</li>}
        </ul>

        {accounts.length === 0 && <p role="alert" className="text-sm text-danger">Add an active cash or bank account in Finance before giving advances.</p>}
        {needsApproval && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">A manager approves these first. The money is paid and the vouchers are made once approved.</p>
        )}
        {general && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm font-semibold tabular-nums text-ink-900">
            {filled.length} {filled.length === 1 ? "person" : "people"} · AED {formatMoney(total)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || accounts.length === 0}>
              {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : needsApproval ? <Send aria-hidden="true" size={16} /> : <Printer aria-hidden="true" size={16} />}
              {needsApproval ? "Send for approval" : "Save and print vouchers"}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
