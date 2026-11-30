import { useState, type FormEvent } from "react";
import { Banknote, Loader2 } from "lucide-react";
import { paySalaries, type SalaryCategory, type SalaryLine, type SalaryMethod } from "../../api/salaries";
import { ApiError } from "../../api/client";
import type { FinAccount } from "../../api/finance";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Select } from "../../ui";
import { formatMoney, todayInUae } from "../finance/financeFormat";

interface Props {
  month: string;
  category: SalaryCategory;
  /** The people still to be paid. */
  lines: SalaryLine[];
  accounts: FinAccount[];
  variant: "center" | "sheet";
  onClose: () => void;
  onPaid: (result: { people: number; total: number; entryIds: number[] }) => void;
}

const cents = (value: number) => Math.round(value * 100);

/** Everyone who is due, ticked, with Bank or Cash filled in from their WPS setting. */
export function PaySalariesDialog({ month, category, lines, accounts, variant, onClose, onPaid }: Props) {
  const banks = accounts.filter((a) => a.kind === "Bank");
  const cashes = accounts.filter((a) => a.kind !== "Bank");
  const [date, setDate] = useState(todayInUae());
  const [bankId, setBankId] = useState(banks.length === 1 ? String(banks[0].id) : "");
  const [cashId, setCashId] = useState(cashes.length === 1 ? String(cashes[0].id) : "");
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [methods, setMethods] = useState<Record<number, SalaryMethod>>({});
  const [errors, setErrors] = useState<{ date?: string; bank?: string; cash?: string }>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const chosen = lines.filter((l) => !skipped.has(l.workerId));
  const methodOf = (l: SalaryLine) => methods[l.workerId] ?? l.defaultMethod;
  const due = (method: SalaryMethod) => chosen.filter((l) => l.netPay > 0 && methodOf(l) === method);
  const total = (list: SalaryLine[]) => list.reduce((sum, l) => sum + cents(l.netPay), 0) / 100;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const next: typeof errors = {};
    if (!date) next.date = "Enter the date the salary was paid.";
    if (due("Bank").length > 0 && !bankId) next.bank = "Choose the bank account.";
    if (due("Cash").length > 0 && !cashId) next.cash = "Choose the cash account.";
    setErrors(next);
    setGeneral(chosen.length === 0 ? "Tick at least one person to pay." : null);
    if (chosen.length === 0 || Object.keys(next).length > 0) return;
    setPending(true);
    try {
      onPaid(await paySalaries({
        month, category, date, bankAccountId: bankId ? Number(bankId) : null, cashAccountId: cashId ? Number(cashId) : null,
        rows: chosen.map((l) => ({ workerId: l.workerId, method: methodOf(l) })),
      }));
    } catch (failure) {
      if (failure instanceof ApiError && failure.fieldErrors) setGeneral(Object.values(failure.fieldErrors).flat().join(" "));
      else setGeneral(failure instanceof ApiError ? failure.message : "Something went wrong. Please try again.");
      setPending(false);
    }
  }

  return (
    <Dialog open title="Pay salaries" onClose={pending ? () => {} : onClose} variant={variant} size="xl">
      <form onSubmit={submit} noValidate className="mt-3 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label="Date paid" type="date" value={date} max={todayInUae()} onChange={(e) => setDate(e.target.value)} error={errors.date} />
          <Select label="Bank salaries from" value={bankId} error={errors.bank} onChange={(e) => setBankId(e.target.value)}>
            <option value="">Choose a bank account</option>
            {banks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
          <Select label="Cash salaries from" value={cashId} error={errors.cash} onChange={(e) => setCashId(e.target.value)}>
            <option value="">Choose a cash account</option>
            {cashes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </div>

        <ul aria-label="People to pay" className="max-h-[45dvh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {lines.map((l) => (
            <li key={l.workerId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5" checked={!skipped.has(l.workerId)} aria-label={`Pay ${l.name}`}
                  onChange={(e) => setSkipped((current) => {
                    const next = new Set(current);
                    if (e.target.checked) next.delete(l.workerId);
                    else next.add(l.workerId);
                    return next;
                  })} />
                <span className="min-w-0">
                  <span className="block break-words text-[15px] font-medium text-ink-900">{l.name}</span>
                  <span className="block text-[13px] text-ink-500">{l.workerCode}{l.advanceRecovered > 0 && <> · advance {formatMoney(l.advanceRecovered)} already taken off</>}</span>
                </span>
              </label>
              <p className="text-right font-semibold tabular-nums text-ink-900">{formatMoney(l.netPay)}</p>
              {l.netPay > 0 ? (
                <select aria-label={`Pay ${l.name} by`} value={methodOf(l)} disabled={skipped.has(l.workerId)}
                  onChange={(e) => setMethods((current) => ({ ...current, [l.workerId]: e.target.value as SalaryMethod }))}
                  className="select-control col-span-2 min-h-11 w-full rounded-lg border border-line bg-white px-2 text-sm text-ink-800 sm:col-span-1 md:min-h-9">
                  <option value="Bank">Bank</option>
                  <option value="Cash">Cash</option>
                </select>
              ) : (
                <p className="col-span-2 text-[13px] text-ink-600 sm:col-span-1">Nothing to pay</p>
              )}
            </li>
          ))}
        </ul>

        <p className="text-[13px] text-ink-600">Bank salaries are recorded in Finance as one transfer. Each cash salary gets its own voucher.</p>
        {general && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{general}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm font-semibold tabular-nums text-ink-900">
            Bank AED {formatMoney(total(due("Bank")))} ({due("Bank").length}) · Cash AED {formatMoney(total(due("Cash")))} ({due("Cash").length})
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : <Banknote aria-hidden="true" size={16} />}
              Record payment
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
