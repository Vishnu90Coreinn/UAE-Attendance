import { useEffect, useState, type ChangeEvent } from "react";
import { Ban, Banknote, Loader2, Paperclip, Printer } from "lucide-react";
import { Link } from "react-router-dom";
import { attachSalaryFiles, getSalaries, voidSalaryPayment, type SalaryCategory, type SalaryLine, type SalaryMonth } from "../../api/salaries";
import { ApiError } from "../../api/client";
import { listFinAccounts, type FinAccount } from "../../api/finance";
import { useAuth } from "../../contexts/AuthContext";
import { canEditFinance } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Button, buttonClass, notify, StatusBadge } from "../../ui";
import { formatDay, formatMoney } from "../finance/financeFormat";
import { ReceiptDialog } from "../finance/ReceiptDialog";
import { receiptProblem, shrinkPhoto } from "../finance/receiptFile";
import { VoidDialog } from "../finance/VoidDialog";
import { downloadVouchers } from "../finance/voucherPdf";
import { PaySalariesDialog } from "./PaySalariesDialog";

function message(error: unknown): string {
  if (error instanceof ApiError) return error.fieldErrors ? Object.values(error.fieldErrors).flat().join(" ") : error.message;
  return "Something went wrong. Please try again.";
}

/** Paying a finalised month: who is still due, who was paid and how, with their vouchers and papers. */
export function SalaryPaymentsPanel({ month, category }: { month: string; category: SalaryCategory }) {
  const { user } = useAuth();
  const canPay = canEditFinance(user?.role);
  const variant = useIsDesktop() ? "center" : "sheet";
  const [data, setData] = useState<SalaryMonth | null>(null);
  const [accounts, setAccounts] = useState<FinAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [paying, setPaying] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [voiding, setVoiding] = useState<SalaryLine | null>(null);
  const [viewing, setViewing] = useState<SalaryLine | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    Promise.all([getSalaries(month, category), canPay ? listFinAccounts() : Promise.resolve([] as FinAccount[])])
      .then(([result, list]) => {
        if (cancelled) return;
        setData(result);
        setAccounts(list.filter((a) => a.isActive));
      })
      .catch((reason) => !cancelled && setError(`Salary payments could not be loaded. ${message(reason)}`));
    return () => {
      cancelled = true;
    };
  }, [month, category, canPay, attempt]);

  const lines = data?.lines ?? [];
  const unpaid = lines.filter((l) => !l.paid);
  const cashVouchers = lines.flatMap((l) => (l.paid?.method === "Cash" && l.paid.voucherId != null ? [l.paid.voucherId] : [])).sort((a, b) => a - b);

  async function print(ids: number[]) {
    setPrinting(true);
    setError(null);
    try {
      await downloadVouchers(ids, `Salary-vouchers-${month}.pdf`);
    } catch (reason) {
      setError(`The vouchers could not be printed. ${message(reason)}`);
    } finally {
      setPrinting(false);
    }
  }

  async function paid(result: { people: number; total: number; entryIds: number[] }) {
    setPaying(false);
    notify.success(`${result.people} ${result.people === 1 ? "person" : "people"} paid, AED ${formatMoney(result.total)}.`);
    setAttempt((value) => value + 1);
    try {
      // The vouchers have been issued by now: print the new cash ones together.
      const made = new Set(result.entryIds);
      const ids = (await getSalaries(month, category)).lines
        .flatMap((l) => (l.paid?.method === "Cash" && l.paid.entryId != null && made.has(l.paid.entryId) && l.paid.voucherId != null ? [l.paid.voucherId] : []))
        .sort((a, b) => a - b);
      if (ids.length > 0) await print(ids);
    } catch (reason) {
      setError(`The salaries are recorded, but the vouchers could not be printed. ${message(reason)}`);
    }
  }

  async function attach(line: SalaryLine, event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0 || !line.paid) return;
    setError(null);
    try {
      const files = await Promise.all(picked.map(shrinkPhoto));
      const problem = files.map(receiptProblem).find(Boolean);
      if (problem) return setError(problem);
      await attachSalaryFiles(line.paid.paymentId, files);
      notify.success(`Attached to ${line.paid.entryNo}.`);
      setAttempt((value) => value + 1);
    } catch (reason) {
      setError(message(reason));
    }
  }

  if (data && !data.isFinalised) return null;
  const bankShared = voiding?.paid?.method === "Bank" ? lines.filter((l) => l.paid?.entryId === voiding.paid!.entryId).length : 1;

  return (
    <section aria-labelledby={`salaries-${category}`} className="payroll-controls rounded-card border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <div>
          <h2 id={`salaries-${category}`} className="text-base font-semibold text-ink-800">Salary payments</h2>
          {data && <p className="text-sm text-ink-600">{lines.length - unpaid.length} of {lines.length} paid</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {cashVouchers.length > 0 && (
            <Button size="sm" variant="secondary" icon={printing ? Loader2 : Printer} disabled={printing} onClick={() => void print(cashVouchers)}>Print cash vouchers</Button>
          )}
          {canPay && unpaid.length > 0 && <Button size="sm" icon={Banknote} onClick={() => setPaying(true)}>Pay salaries</Button>}
        </div>
      </div>
      {error && <p role="alert" className="mx-4 mt-2 text-sm text-danger">{error}</p>}
      {!data && !error && <p className="px-4 py-4 text-sm text-ink-600">Loading salary payments...</p>}
      {data && (
        <ul className="mt-2 divide-y divide-line">
          {lines.map((l) => (
            <li key={l.workerId} aria-label={`Salary of ${l.name}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
              <div className="min-w-0 flex-1 basis-52">
                <p className="break-words font-medium text-ink-900">{l.name}</p>
                <p className="text-[13px] text-ink-500">
                  {l.workerCode}
                  {l.paid && l.paid.method !== "None" && <> · {l.paid.method} · <span className="tabular-nums">{formatDay(l.paid.paidDate)}</span> · <span className="font-mono">{l.paid.voucherCode ?? l.paid.entryNo}</span></>}
                </p>
              </div>
              <p className="font-semibold tabular-nums text-ink-900">AED {formatMoney(l.paid ? l.paid.amount : l.netPay)}</p>
              <StatusBadge tone={l.paid ? "success" : "warning"} variant="soft">{l.paid ? (l.paid.method === "None" ? "Nothing to pay" : "Paid") : "Not paid"}</StatusBadge>
              {l.paid && (
                <div className="flex flex-wrap items-center gap-1">
                  {l.paid.entryId != null && l.paid.method === "Cash" && (
                    <Link to={`/finance/vouchers?entryId=${l.paid.entryId}`} aria-label={`Voucher for ${l.name}`} className={buttonClass("ghost", "sm", "text-brand-700")}>
                      <Printer aria-hidden="true" size={16} /> Voucher
                    </Link>
                  )}
                  {l.paid.attachments.length > 0 && (
                    <Button size="sm" variant="ghost" icon={Paperclip} className="text-ink-600" onClick={() => setViewing(l)} aria-label={`View attachments for ${l.name}`}>View {l.paid.attachments.length}</Button>
                  )}
                  {canPay && l.paid.entryId != null && (
                    <label className={buttonClass("ghost", "sm", "cursor-pointer text-ink-600 focus-within:outline-2 focus-within:outline-brand-500")}>
                      <Paperclip aria-hidden="true" size={16} /> Attach
                      <input type="file" accept="application/pdf,image/jpeg,image/png" multiple className="sr-only" aria-label={`Attach a paper to the salary of ${l.name}`} onChange={(e) => void attach(l, e)} />
                    </label>
                  )}
                  {canPay && (
                    <Button size="sm" variant="ghost" icon={Ban} className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => setVoiding(l)} aria-label={`Void salary payment of ${l.name}`}>Void</Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {paying && <PaySalariesDialog month={month} category={category} lines={unpaid} accounts={accounts} variant={variant} onClose={() => setPaying(false)} onPaid={(result) => void paid(result)} />}
      {voiding?.paid && (
        <VoidDialog
          title="Void salary payment?"
          message={bankShared > 1
            ? `${voiding.name} was paid in one bank transfer with ${bankShared - 1} other${bankShared === 2 ? "" : "s"}. All ${bankShared} will be marked not paid.`
            : `${voiding.name} will be marked not paid, and the money comes back to the account in Finance.`}
          confirmLabel="Void"
          variant={variant}
          onClose={() => setVoiding(null)}
          onConfirm={async (reason) => {
            const result = await voidSalaryPayment(voiding.paid!.paymentId, reason);
            notify.success(`${result.people} ${result.people === 1 ? "payment" : "payments"} voided.`);
            setVoiding(null);
            setAttempt((value) => value + 1);
          }}
        />
      )}
      {viewing?.paid && <ReceiptDialog title={`Salary papers · ${viewing.name}`} files={viewing.paid.attachments} variant={variant} onClose={() => setViewing(null)} />}
    </section>
  );
}
