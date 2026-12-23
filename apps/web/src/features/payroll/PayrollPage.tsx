import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney } from "../finance/financeFormat";
import { Arrive, LoadingState, PageHeader, Toolbar, cx, inputClass, notify } from "../../ui";
import {
  Download,
  LockKeyhole,
  RefreshCw,
  UnlockKeyhole,
} from "lucide-react";
import { ApiError } from "../../api/client";
import {
  getPayroll,
  getPayrollPdf,
  getPayslipPdf,
  finalisePayroll,
  reopenPayroll,
  type PayrollReport as Report,
} from "../../api/payroll";
import {
  ActionFailure,
  LoadError,
  primaryButtonClass,
} from "../workers/WorkersFeedback";
import { SalaryPaymentsPanel } from "./SalaryPaymentsPanel";
import { PayrollReport } from "./PayrollReport";
import { downloadPdf, saveBlob } from "./downloadPdf";
import { PayrollFinalisationDialog } from "./PayrollFinalisationDialog";
import { can } from "../../permissions";
import { useAuth } from "../../contexts/AuthContext";

function currentMonth(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}`;
}
const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-ink-300 bg-white px-4 text-sm font-semibold text-ink-800 hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60";
function failure(reason: unknown): string {
  return reason instanceof ApiError
    ? reason.fieldErrors
      ? Object.values(reason.fieldErrors).flat().join(" ")
      : reason.message
    : "Something went wrong. Please try again.";
}

export function PayrollPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(currentMonth);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [stale, setStale] = useState(false);
  const [dialog, setDialog] = useState<"finalise" | "reopen" | null>(null);
  const [mutating, setMutating] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setError(null);
    setReport(null);
    setStale(false);
    getPayroll(month)
      .then((value) => {
        if (!cancelled) {
          setReport(value);
          setLoading(false);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setLoadError(failure(reason));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [month, attempt]);

  const ready = !!report && !loading && !loadError;
  const busy = exporting || mutating;
  const future = !!report && report.period > currentMonth();
  // The server refuses to finalise these; say so before the button is pressed.
  const overdrawn = report?.status === "Draft" ? report.lines.filter((line) => line.netPay < 0) : [];
  function openDialog(mode: "finalise" | "reopen") {
    setMutationError(null);
    setDialog(mode);
  }
  async function changeFinalisation(reason: string) {
    if (!report || !dialog || busy || stale) return;
    setMutating(true);
    setMutationError(null);
    const action = dialog;
    try {
      const updated =
        action === "finalise"
          ? await finalisePayroll(report.period, report.revision)
          : await reopenPayroll(report.period, reason);
      if (!mounted.current) return;
      setReport(updated);
      setDialog(null);
      setError(null);
      notify.success(
        action === "finalise"
          ? "Payroll month finalised."
          : "Payroll month reopened.",
      );
    } catch (reason) {
      if (mounted.current) {
        setMutationError(failure(reason));
        if (reason instanceof ApiError && reason.status === 409) setStale(true);
      }
    } finally {
      if (mounted.current) setMutating(false);
    }
  }
  async function exportPdf() {
    if (!can(user, "payroll.export") || !report || !ready || stale || busy || dialog) return;
    setExporting(true);
    setError(null);
    try {
      const blob = await getPayrollPdf(report.period, report.revision);
      if (!mounted.current) return;
      downloadPdf(blob, report.period);
      notify.success("PDF downloaded.");
    } catch (reason) {
      if (mounted.current) {
        setError(failure(reason));
        if (reason instanceof ApiError && reason.status === 409) setStale(true);
      }
    } finally {
      if (mounted.current) setExporting(false);
    }
  }
  /** Payslips follow the report on screen: the live draft before finalising, the frozen snapshot after. */
  async function downloadPayslips(workerId?: number) {
    if (!report || busy || dialog) return;
    setExporting(true);
    setError(null);
    try {
      const blob = await getPayslipPdf(report.period, workerId);
      if (!mounted.current) return;
      const name = workerId === undefined
        ? `Payslips_${report.period}.pdf`
        : `Payslip_${report.period}_${report.lines.find((l) => l.workerId === workerId)?.workerCode ?? workerId}.pdf`;
      saveBlob(blob, name);
      notify.success(workerId === undefined ? "Payslips downloaded." : "Payslip downloaded.");
    } catch (reason) {
      if (mounted.current) setError(failure(reason));
    } finally {
      if (mounted.current) setExporting(false);
    }
  }
  return (
    <section className="payroll-page min-w-0 space-y-4">
      <div className="payroll-controls space-y-4">
        <PageHeader title="Payroll Summary" description="Review monthly pay, then export the report." />
        <Toolbar>
          <div className="flex items-end gap-2 max-sm:w-full">
            <div className="min-w-0 max-sm:flex-1">
              <label
                htmlFor="payroll-month"
                className="mb-1 block text-sm font-medium text-ink-800"
              >
                Payroll month
              </label>
              <input
                type="month"
                id="payroll-month"
                value={month}
                disabled={busy || !!dialog}
                onChange={(event) => {
                  if (event.target.value) setMonth(event.target.value);
                }}
                className={cx(inputClass, "w-full")}
              />
            </div>
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              disabled={loading || busy || !!dialog}
              aria-label="Reload report"
              title="Reload report"
              className={`${secondaryButtonClass} size-11 shrink-0 !px-0`}
            >
              <RefreshCw aria-hidden="true" size={18} />
            </button>
          </div>
          {/* Phone: Export PDF and Finalise month are full-width actions under the month picker. */}
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            {can(user, "payroll.export") && <button
              type="button"
              onClick={exportPdf}
              disabled={!ready || stale || busy || !!dialog}
              aria-busy={exporting}
              className={`${primaryButtonClass} disabled:cursor-not-allowed disabled:opacity-60 max-sm:order-first sm:order-last`}
            >
              <Download aria-hidden="true" size={16} />
              {exporting ? "Exporting..." : "Export PDF"}
            </button>}
            {can(user, "payroll.export") && (
              <button
                type="button"
                onClick={() => downloadPayslips()}
                disabled={!ready || busy || !!dialog}
                aria-busy={exporting}
                className={`${secondaryButtonClass} disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <Download aria-hidden="true" size={16} />
                Download all payslips
              </button>
            )}
            {can(user, "payroll.finalise") && (
              <button
                type="button"
                onClick={() =>
                  openDialog(
                    report?.status === "Finalised" ? "reopen" : "finalise",
                  )
                }
                disabled={
                  !ready ||
                  stale ||
                  busy ||
                  !!dialog ||
                  (report?.status !== "Finalised" && future) ||
                  overdrawn.length > 0
                }
                aria-describedby={overdrawn.length > 0 ? "payroll-overdrawn" : undefined}
                className={cx(
                  secondaryButtonClass,
                  "sm:ml-3 sm:border-l-ink-300",
                  report?.status !== "Finalised" && "!border-amber-500 !bg-amber-50 !text-amber-900 hover:!bg-amber-100",
                )}
              >
                {report?.status === "Finalised" ? (
                  <UnlockKeyhole aria-hidden="true" size={16} />
                ) : (
                  <LockKeyhole aria-hidden="true" size={16} />
                )}
                {report?.status === "Finalised"
                  ? "Reopen month"
                  : "Finalise month"}
              </button>
            )}
          </div>
        </Toolbar>
        {error && <ActionFailure message={error} />}
        {overdrawn.length > 0 && (
          <div id="payroll-overdrawn" role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-semibold">Deductions are more than the pay. Reduce them before finalising.</p>
            <ul className="list-disc pl-5">
              {overdrawn.map((line) => (
                <li key={line.workerId}>{line.workerName}: {formatMoney(-line.netPay)} AED more than earned</li>
              ))}
            </ul>
            {can(user, "deductions.view") && (
              <Link to="/deductions" className="mt-1 inline-block font-semibold underline underline-offset-2">Review deductions</Link>
            )}
          </div>
        )}
        {report?.status === "Draft" && (
          <p className="text-sm text-ink-600">
            Draft payroll uses current worker and overtime rates. Amounts are in
            AED.
          </p>
        )}
        {future && report?.status === "Draft" && (
          <p className="text-sm text-ink-600">
            Future months cannot be finalised.
          </p>
        )}
        {stale && !dialog && (
          <p className="text-sm text-amber-800">
            Reload the report before continuing.
          </p>
        )}
      </div>
      {loading ? (
        <div className="payroll-controls"><LoadingState label="Loading payroll..." rows={8} /></div>
      ) : loadError ? (
        <div className="payroll-controls">
          <LoadError
            message={loadError}
            onRetry={() => setAttempt((value) => value + 1)}
          />
        </div>
      ) : (
        report && (
          <Arrive key={report.period} className="space-y-4">
            <div className="rounded-card border border-line bg-white p-4 shadow-card sm:hidden">
              <p className="text-xs font-semibold uppercase text-ink-600">Total net payroll (AED)</p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums text-ink-900">
                {report.totals.netPay.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="mt-1 text-sm text-ink-600">
                {report.lines.length} {report.lines.length === 1 ? "worker" : "workers"} · {report.status}
              </p>
            </div>
            {report.status === "Finalised" && <SalaryPaymentsPanel key={report.period} month={report.period} category="Worker" />}
            <PayrollReport
              report={report}
              onPayslip={can(user, "payroll.export") ? (id) => downloadPayslips(id) : undefined}
              payslipBusy={busy || !!dialog}
            />
          </Arrive>
        )
      )}
      {dialog && report && (
        <PayrollFinalisationDialog
          mode={dialog}
          report={report}
          pending={mutating}
          error={mutationError}
          stale={stale}
          onConfirm={changeFinalisation}
          onClose={() => setDialog(null)}
          onReload={() => {
            setDialog(null);
            setAttempt((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}
