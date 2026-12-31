import { FileText } from "lucide-react";
import type { PayrollLine, PayrollReport as Report } from "../../api/payroll";
import { formatPeriod } from "../../utils/period";

const money = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const headingClass = "px-3 py-3 font-semibold print:text-[7pt] print:tracking-normal";
const DAYS_PER_MONTH = 30;
const cellClass = "px-3 py-3 text-right tabular-nums md:table-cell print:!table-cell";
/** Columns a phone leaves out; print always has them. */
const wideCellClass = `${cellClass} max-md:hidden`;

/** A month frozen before salaries were recorded has only its basic pay. */
function salaryOf(line: PayrollLine): number {
  return line.monthlySalary || line.basicPay + (line.absenceDeduction ?? 0);
}

/** As on the server: the month's calendar days from January 2027, thirty before that. */
function payDaysIn(period: string): number {
  const [year, month] = period.split("-").map(Number);
  return year >= 2027 ? new Date(year, month, 0).getDate() : DAYS_PER_MONTH;
}

function unpaidDays(line: PayrollLine, period: string): number {
  const salary = salaryOf(line);
  return salary ? Math.round(((line.absenceDeduction ?? 0) / salary) * payDaysIn(period)) : 0;
}

function sums(lines: PayrollLine[], period: string) {
  return lines.reduce(
    (total, line) => ({
      salary: total.salary + salaryOf(line),
      absence: total.absence + (line.absenceDeduction ?? 0),
      unpaid: total.unpaid + unpaidDays(line, period),
    }),
    { salary: 0, absence: 0, unpaid: 0 },
  );
}

/** A dash for nothing, so that the figures that matter stand out. */
function amount(value: number, sign: string, tone: string) {
  return value ? <span className={tone}>{sign}{money.format(value)}</span> : <span className="text-ink-500">–</span>;
}

/** How the month's salaries become the net payable, read left to right. */
export function PayrollSummaryStrip({ report }: { report: Report }) {
  const { salary, absence, unpaid } = sums(report.lines, report.period);
  const workers = report.lines.length;
  const steps = [
    { label: "Monthly salaries", value: money.format(salary), note: `${workers} ${workers === 1 ? "worker" : "workers"}`, tone: "text-ink-900" },
    { label: "Unpaid days", value: `− ${money.format(absence)}`, note: `${unpaid} ${unpaid === 1 ? "day" : "days"}`, tone: absence ? "text-red-700" : "text-ink-900" },
    { label: "Overtime", value: `+ ${money.format(report.totals.overtimePay)}`, note: `${report.totals.overtimeHours} hours`, tone: report.totals.overtimePay ? "text-green-800" : "text-ink-900" },
    { label: "Deductions", value: `− ${money.format(report.totals.totalDeductions)}`, note: "advances and other", tone: "text-ink-900" },
  ];
  return (
    <dl aria-label="How the net payable is made up" className="payroll-controls grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line shadow-card lg:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.35fr)]">
      {steps.map((step) => (
        <div key={step.label} className="bg-white px-4 py-3">
          <dt className="text-xs text-ink-600">{step.label}</dt>
          <dd className={`mt-1 font-display text-lg font-bold tabular-nums xl:text-xl ${step.tone}`}>{step.value}</dd>
          <dd className="text-xs text-ink-600">{step.note}</dd>
        </div>
      ))}
      <div className="bg-sidebar px-4 py-3 text-white max-lg:order-first max-lg:col-span-2">
        <dt className="text-xs text-white/75">Net payable (AED)</dt>
        <dd className="mt-1 font-display text-2xl font-bold tabular-nums xl:text-3xl">{money.format(report.totals.netPay)}</dd>
        <dd className="text-xs text-white/75">{report.status === "Finalised" ? "frozen for this month" : "what will be paid"}</dd>
      </div>
    </dl>
  );
}

/**
 * The same server response and markup are used on screen and in print. Payslip buttons appear when a handler is given
 * (draft or finalised month); they are hidden from print.
 */
export function PayrollReport({
  report,
  onPayslip,
  payslipBusy,
}: {
  report: Report;
  onPayslip?: (workerId: number) => void;
  payslipBusy?: boolean;
}) {
  const showPayslips = !!onPayslip;
  const total = sums(report.lines, report.period);
  return (
    <article
      id="payroll-report"
      className="payroll-report min-w-0 overflow-hidden rounded-card border border-line bg-white shadow-card"
      aria-label={`Monthly Payroll Report ${report.period}`}
    >
      <header className="payroll-letterhead border-b border-line px-4 py-3 print:space-y-2 print:border-b-2 print:border-slate-800 print:pb-5 print:text-center">
        <p className="hidden break-words text-lg font-bold text-slate-900 print:block sm:text-2xl">
          {report.company.companyName}
        </p>
        {report.company.tagline && (
          <p className="hidden break-words text-sm text-gray-700 print:block">
            {report.company.tagline}
          </p>
        )}
        <p className="hidden break-words text-sm text-gray-700 print:block">
          Email: {report.company.contactEmail} • United Arab Emirates
        </p>
        <h3 className="sr-only print:not-sr-only print:pt-2 print:text-lg print:font-bold print:text-gray-900">
          Monthly Payroll Report
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-sm print:justify-center">
          <p>Month: {formatPeriod(report.period)}</p>
          <span
            className={`rounded-full px-3 py-1 font-semibold ${report.status === "Finalised" ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"}`}
          >
            {report.status}
          </span>
        </div>
        {report.status === "Finalised" && report.finalisedUtc && (
          <p className="break-words text-sm text-gray-700">
            Finalised by {report.finalisedBy} on{" "}
            {new Intl.DateTimeFormat("en-GB", {
              timeZone: "Asia/Dubai",
              dateStyle: "medium",
              timeStyle: "short",
            }).format(new Date(report.finalisedUtc))}{" "}
            (UAE)
          </p>
        )}
      </header>
      <div className="payroll-table-scroll relative overflow-x-auto">
        <table className="payroll-table block w-full text-left text-sm text-ink-800 md:table print:!table">
          <caption className="sr-only">
            Payroll in AED for {report.period}
          </caption>
          {/* Paper is narrow: the name gets the room. */}
          <colgroup className="hidden print:table-column-group">
            {["w-[22%]", "w-[9%]", "w-[9%]", "w-[12%]", "w-[12%]", "w-[11%]", "w-[12%]", "w-[13%]"].map((width, index) => <col key={index} className={width} />)}
          </colgroup>
          <thead className="sr-only border-b border-line bg-ink-50 text-xs uppercase tracking-wide text-ink-600 md:not-sr-only md:table-header-group print:!table-header-group">
            <tr>
              {["Worker", "Days present", "Unpaid days", "Salary", "Absence", "Overtime", "Deductions", "Net pay"].map((label, index) => (
                <th key={label} scope="col" className={`${headingClass} ${index ? "text-right" : "md:pl-4"}`}>
                  {label}
                </th>
              ))}
              {showPayslips && (
                <th scope="col" className={`${headingClass} no-print text-right print:hidden`}>
                  Payslip
                </th>
              )}
            </tr>
          </thead>
          <tbody className="block divide-y divide-line md:table-row-group print:!table-row-group">
            {report.lines.length ? (
              report.lines.map((line) => {
                const unpaid = unpaidDays(line, report.period);
                return (
                  <tr key={line.workerId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 hover:bg-brand-50/40 md:table-row md:p-0 print:!table-row">
                    <th scope="row" className="col-start-1 row-start-1 row-span-2 break-words text-left font-semibold text-ink-900 md:table-cell md:px-3 md:py-3 md:pl-4 print:!table-cell">
                      {line.workerName}
                      <span className="block text-xs font-normal text-ink-600">
                        <span className="max-md:hidden">{line.workerCode} · {line.designation}</span>
                        <span className="md:hidden print:hidden">{line.designation} · {line.daysWorked} days present</span>
                      </span>
                      {line.totalDeductions > 0 && (
                        <span className="block text-xs font-normal text-ink-600 md:hidden print:hidden">Deductions {money.format(line.totalDeductions)}</span>
                      )}
                    </th>
                    <td className={wideCellClass}>{line.daysWorked}</td>
                    <td className={`${cellClass} col-start-2 row-start-2 max-md:p-0`}>
                      {unpaid ? (
                        <span className="inline-block rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
                          {unpaid}<span className="md:hidden print:hidden"> unpaid</span>
                        </span>
                      ) : <span className="text-ink-500 max-md:hidden">–</span>}
                    </td>
                    <td className={wideCellClass}>{money.format(salaryOf(line))}</td>
                    <td className={wideCellClass}>{amount(line.absenceDeduction ?? 0, "−", "text-red-700")}</td>
                    <td className={wideCellClass}>{amount(line.overtimePay, "+", "text-green-800")}</td>
                    <td className={wideCellClass}>{amount(line.totalDeductions, "−", "text-red-700")}</td>
                    <td className={`${cellClass} col-start-2 row-start-1 font-bold max-md:p-0 max-md:text-base ${line.netPay < 0 ? "text-red-700" : "text-ink-900"}`}>
                      {money.format(line.netPay)}
                    </td>
                    {showPayslips && (
                      <td className="no-print col-span-2 row-start-3 text-right md:table-cell md:px-3 md:py-1.5 print:!hidden">
                        <button
                          type="button"
                          onClick={() => onPayslip!(line.workerId)}
                          disabled={payslipBusy}
                          aria-label={`Download payslip for ${line.workerName}`}
                          title="Download payslip"
                          className="inline-flex size-11 items-center justify-center rounded-lg text-brand-700 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <FileText aria-hidden="true" size={18} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr className="block md:table-row">
                <td colSpan={showPayslips ? 9 : 8} className="block py-8 text-center text-ink-600 md:table-cell">
                  No workers for this month.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="block border-t border-line bg-ink-50 font-bold text-ink-900 md:table-footer-group print:!table-footer-group">
            <tr className="flex items-center justify-between px-4 py-3 md:table-row md:p-0 print:!table-row">
              <th scope="row" className="text-left md:table-cell md:px-3 md:py-3 md:pl-4 print:!table-cell">
                TOTAL PAYROLL
              </th>
              <td className={wideCellClass}>{report.totals.daysWorked}</td>
              <td className={wideCellClass}>{total.unpaid}</td>
              <td className={wideCellClass}>{money.format(total.salary)}</td>
              <td className={wideCellClass}>{amount(total.absence, "−", "text-red-700")}</td>
              <td className={wideCellClass}>{amount(report.totals.overtimePay, "+", "text-green-800")}</td>
              <td className={wideCellClass}>{amount(report.totals.totalDeductions, "−", "text-red-700")}</td>
              <td className={`${cellClass} max-md:p-0`}>{money.format(report.totals.netPay)}</td>
              {showPayslips && <td className="no-print max-md:hidden md:table-cell print:!hidden" />}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="payroll-signatures mt-12 hidden gap-10 text-sm print:grid">
        <div>
          <p className="break-words font-semibold">
            Prepared By: {report.company.preparedByLabel}
          </p>
          <div className="mt-12 border-t border-gray-400 pt-2 text-gray-600">
            Signature &amp; Date
          </div>
        </div>
        <div>
          <p className="break-words font-semibold">
            Approved By: {report.company.approvedByLabel}
          </p>
          <div className="mt-12 border-t border-gray-400 pt-2 text-gray-600">
            Signature &amp; Stamp
          </div>
        </div>
      </div>
    </article>
  );
}
