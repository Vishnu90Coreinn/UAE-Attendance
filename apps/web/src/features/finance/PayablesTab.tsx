import { useEffect, useState } from "react";
import { ApiError } from "../../api/client";
import { getPayables, type PayablesReport } from "../../api/finance";
import { Arrive, Card, CardHeader, cx } from "../../ui";
import { formatDay, formatMoney } from "./financeFormat";

/** What the company owes suppliers: bills still unpaid, oldest first, with how late each one is. */
export function PayablesTab() {
  const [report, setReport] = useState<PayablesReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPayables().then((r) => !cancelled && setReport(r)).catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "The payables could not be loaded."));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!report) return <p className="text-sm text-ink-600">Loading...</p>;
  return (
    <Arrive className="space-y-4">
      <p className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
        Entering a supplier bill books the cost and the VAT. The company owes that amount until the bill is paid from a bank or cash account.
        The total here equals the payables account in the trial balance.
      </p>
      <Card>
        <CardHeader title="Payables" description={`Unpaid supplier bills as at ${formatDay(report.asOf)}`} />
        <dl className="grid grid-cols-2 gap-3 border-t border-line px-5 py-3 text-sm sm:grid-cols-5">
          {report.buckets.map((b) => (
            <div key={b.name}><dt className="text-ink-500">{b.name}</dt><dd className={cx("tabular-nums", b.amount === 0 ? "text-ink-500" : "text-ink-900")}>{formatMoney(b.amount)}</dd></div>
          ))}
        </dl>
        <p className="flex items-baseline justify-between gap-3 border-t border-line bg-ink-50 px-5 py-2.5 text-sm font-semibold text-ink-900"><span>Total owed to suppliers</span><span className="font-display tabular-nums">AED {formatMoney(report.totalOwed)}</span></p>
        {report.rows.length === 0 ? (
          <p className="border-t border-line px-5 py-4 text-sm text-ink-600">No unpaid bills.</p>
        ) : (
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-sm max-sm:block sm:min-w-[40rem]">
              <thead className="max-sm:sr-only"><tr className="text-left text-xs uppercase tracking-wide text-ink-500"><th className="px-4 py-2">Bill</th><th className="px-4 py-2">Supplier</th><th className="px-4 py-2">Due</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2 text-right">Paid</th><th className="px-4 py-2 text-right">Owed</th></tr></thead>
              <tbody className="divide-y divide-line max-sm:block">
                {report.rows.map((r) => (
                  <tr key={r.billId} className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:px-4 max-sm:py-3">
                    <td className="px-4 py-2.5 font-medium text-ink-900 max-sm:col-start-1 max-sm:row-start-1 max-sm:p-0"><a className="text-brand-700 underline" href={`/finance/bills?q=${encodeURIComponent(r.billNo)}`}>{r.billNo}</a></td>
                    <td className="px-4 py-2.5 text-ink-900 max-sm:col-span-2 max-sm:row-start-2 max-sm:p-0">{r.supplier}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink-700 max-sm:col-span-2 max-sm:row-start-3 max-sm:p-0 max-sm:before:mr-1 max-sm:before:content-['Due']">{formatDay(r.dueDate)}{r.daysOverdue > 0 && <span className="ml-2 text-xs text-danger">{r.daysOverdue} days late</span>}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums max-sm:col-start-1 max-sm:row-start-4 max-sm:p-0 max-sm:text-left max-sm:text-ink-600 max-sm:before:mr-1 max-sm:before:content-['Total']">{formatMoney(r.total)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-ink-600 max-sm:col-start-2 max-sm:row-start-4 max-sm:p-0 max-sm:before:mr-1 max-sm:before:content-['Paid']">{formatMoney(r.paid)}</td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums text-ink-900 max-sm:col-start-2 max-sm:row-start-1 max-sm:p-0 max-sm:text-base max-sm:before:mr-1 max-sm:before:text-xs max-sm:before:font-normal max-sm:before:text-ink-500 max-sm:before:content-['Owed']">{formatMoney(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Arrive>
  );
}
