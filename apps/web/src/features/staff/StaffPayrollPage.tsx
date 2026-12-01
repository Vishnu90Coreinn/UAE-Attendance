import { useEffect, useState } from "react";
import { Download, FileText, LockKeyhole, UnlockKeyhole } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { finaliseStaffPayroll, getStaffPayroll, getStaffPayrollFile, getStaffPayslip, reopenStaffPayroll, type StaffPayrollSummary } from "../../api/staff";
import { Dialog } from "../../components/Dialog";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { VoidDialog } from "../finance/VoidDialog";
import { SalaryPaymentsPanel } from "../payroll/SalaryPaymentsPanel";
import { Arrive, Button, Card, CardHeader, Input, LoadingState, PageHeader, Toolbar, notify } from "../../ui";
import { formatRate } from "../../utils/money";
import { saveBlob } from "../payroll/downloadPdf";
import { ActionFailure } from "../workers/WorkersFeedback";
import { Avatar, RateBar } from "./staffKit";
import { errorText, formatMoney, hoursText, todayInUae } from "./staffUi";

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-card border p-4 ${strong ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white"}`}>
      <p className={`text-xs font-medium uppercase tracking-wide ${strong ? "text-brand-100" : "text-ink-600"}`}>{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">
        {value} <span className={`text-sm font-normal ${strong ? "text-brand-100" : "text-ink-600"}`}>AED</span>
      </p>
    </div>
  );
}

/** The office employees' payroll summary. Kept apart from the site workers' payroll. */
export function StaffPayrollPage() {
  const [month, setMonth] = useState(todayInUae().slice(0, 7));
  const [summary, setSummary] = useState<StaffPayrollSummary | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const { user } = useAuth();
  /** Only a Manager or Administrator issues payslips. */
  const canIssue = can(user, "staffPayroll.finalise");
  const canPayslip = can(user, "staffPayroll.payslip");
  const [asking, setAsking] = useState<"finalise" | "reopen" | null>(null);
  const [finalising, setFinalising] = useState(false);
  const [finaliseError, setFinaliseError] = useState<string | null>(null);
  const variant = useIsDesktop() ? "center" : "sheet";
  const finalised = summary?.status === "Finalised";
  const uncovered = summary?.rows.filter((r) => (r.uncovered ?? 0) > 0) ?? [];

  async function finalise() {
    setFinalising(true);
    setFinaliseError(null);
    try {
      setSummary(await finaliseStaffPayroll(month));
      setAsking(null);
      notify.success("Office payroll finalised.");
    } catch (e) {
      setFinaliseError(errorText(e));
    } finally {
      setFinalising(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    setFailure(null);
    getStaffPayroll(month)
      .then((s) => !cancelled && setSummary(s))
      .catch((e) => !cancelled && setFailure(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [month]);

  // A failed file leaves the figures on screen as they are, so it is said in a toast; only a failed load stays inline.
  async function download(format: "pdf" | "excel") {
    try {
      saveBlob(await getStaffPayrollFile(format, month), `Staff_Payroll_${month}.${format === "pdf" ? "pdf" : "xlsx"}`);
    } catch (e) {
      notify.error(errorText(e));
    }
  }

  async function payslip(workerId?: number, code?: string) {
    setBusyId(workerId ?? 0);
    try {
      saveBlob(await getStaffPayslip(month, workerId), workerId ? `Staff_Payslip_${month}_${code}.pdf` : `Staff_Payslips_${month}.pdf`);
    } catch (e) {
      notify.error(errorText(e));
    } finally {
      setBusyId(null);
    }
  }

  const rules = summary
    ? [summary.deductAbsentDays ? "Each absent day costs one day of pay (salary / 30)." : null, summary.lateDeductionPerMinute > 0 ? `Late arrival costs ${formatRate(summary.lateDeductionPerMinute)} AED per minute.` : null].filter((r): r is string => r !== null)
    : [];

  return (
    <section>
      <PageHeader
        title="Staff Payroll Summary"
        description="Monthly salary beside attendance for office employees. Site workers have their own Payroll Summary."
      />
      <Toolbar className="mb-4">
          <div className="max-sm:w-full"><Input label="Month" type="month" value={month} max={todayInUae().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
          <div className="flex flex-wrap gap-2">
            {can(user, "staffPayroll.export") && <Button variant="secondary" icon={Download} onClick={() => void download("excel")} disabled={!summary}>Excel</Button>}
            {can(user, "staffPayroll.export") && <Button variant="secondary" icon={Download} onClick={() => void download("pdf")} disabled={!summary}>PDF</Button>}
            {canIssue && (
              <Button icon={FileText} onClick={() => void payslip()} disabled={!summary || summary.rows.length === 0 || busyId !== null}>
                All payslips
              </Button>
            )}
            {canPayslip && summary && (
              <Button variant="secondary" icon={finalised ? UnlockKeyhole : LockKeyhole} onClick={() => { setFinaliseError(null); setAsking(finalised ? "reopen" : "finalise"); }} disabled={!finalised && summary.rows.length === 0}>
                {finalised ? "Reopen month" : "Finalise month"}
              </Button>
            )}
          </div>
      </Toolbar>
      {failure && <ActionFailure message={failure} />}
      {!summary && !failure && <LoadingState label="Loading..." withCards />}
      {summary && (
        <Arrive key={summary.label}>
          {finalised && <p role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">This month is finalised{summary.finalisedBy ? ` by ${summary.finalisedBy}` : ""}. Its figures no longer change.</p>}
          {uncovered.length > 0 && (
            <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <p className="font-semibold">Deductions are more than the pay. Reduce them before finalising.</p>
              <ul className="list-disc pl-5">
                {uncovered.map((r) => <li key={r.workerId}>{r.name}: {formatMoney(r.uncovered ?? 0)} AED does not fit</li>)}
              </ul>
            </div>
          )}
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Total label="Salaries" value={formatMoney(summary.totalSalary)} />
            <Total label="Deductions" value={formatMoney(summary.totalDeductions)} />
            <Total label="Net payable" value={formatMoney(summary.totalNet)} strong />
          </div>
          <Card>
            <CardHeader
              title={summary.label}
              description={rules.length > 0 ? rules.join(" ") : "No automatic deductions are applied. A Manager can set deduction rules in Settings. Advances and loans are entered on the Deductions page."}
            />
            {summary.rows.length === 0 ? (
              <p className="px-5 py-8 text-sm text-ink-600">No office employees yet.</p>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-ink-50 text-xs uppercase text-ink-600">
                    <tr>
                      <th className="px-4 py-2.5">Employee</th>
                      <th className="px-4 py-2.5 text-right">Salary</th>
                      <th className="px-4 py-2.5 text-right">Attendance</th>
                      <th className="px-4 py-2.5">Absence and late</th>
                      <th className="px-4 py-2.5 text-right">Hours</th>
                      <th className="px-4 py-2.5 text-right">Net</th>
                      {canPayslip && <th className="px-4 py-2.5"><span className="sr-only">Payslip</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {summary.rows.map((r) => {
                      const expected = r.presentDays + r.absentDays + r.leaveDays;
                      return (
                        <tr key={r.workerId} className="border-t border-line">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <Avatar name={r.name} size="sm" />
                              <div className="min-w-0">
                                <div className="whitespace-nowrap font-medium text-ink-900">{r.name}</div>
                                <div className="whitespace-nowrap font-mono text-xs text-ink-600">{r.code}{r.department ? ` · ${r.department}` : ""}</div>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(r.monthlySalary)}</td>
                          <td className="px-4 py-3">
                            <RateBar value={expected > 0 ? ((r.presentDays + r.leaveDays) / expected) * 100 : null} label={`${r.presentDays} present, ${r.leaveDays} on leave, ${r.absentDays} absent`} />
                          </td>
                          <td className="px-3 py-3 text-ink-700">
                            <span className={r.absentDays > 0 ? "font-medium text-red-800" : ""}>{r.absentDays} absent</span>
                            {r.leaveDays > 0 && (
                              <>
                                <span className="text-ink-400"> · </span>
                                {r.leaveDays} on leave
                              </>
                            )}
                            <span className="text-ink-400"> · </span>
                            <span className={r.lateMinutes > 0 ? "font-medium text-amber-800" : ""}>{r.lateMinutes} min late</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{hoursText(r.totalHours)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="text-base font-semibold tabular-nums text-ink-900">{formatMoney(r.netSalary)}</div>
                            {r.absentDeduction + r.lateDeduction + (r.otherDeduction ?? 0) > 0 && (
                              <div className="text-xs tabular-nums text-ink-600">after {formatMoney(r.absentDeduction + r.lateDeduction + (r.otherDeduction ?? 0))} deducted</div>
                            )}
                          </td>
                          {canPayslip && (
                            <td className="px-4 py-3 text-right">
                              <Button size="sm" variant="secondary" icon={FileText} aria-label={`Payslip for ${r.name}`} disabled={busyId !== null} onClick={() => void payslip(r.workerId, r.code)}>
                                Payslip
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {finalised && <div className="mt-4"><SalaryPaymentsPanel key={summary.month} month={summary.month} category="Employee" /></div>}
        </Arrive>
      )}
      {asking === "finalise" && summary && (
        <Dialog open title={`Finalise ${summary.label}?`} onClose={finalising ? () => {} : () => setAsking(null)} variant={variant}>
          <div className="mt-3 space-y-4">
            <p className="text-sm text-ink-700">The figures for {summary.rows.length} {summary.rows.length === 1 ? "employee" : "employees"}, AED {formatMoney(summary.totalNet)} net, are frozen and their deductions locked. Then salaries can be paid.</p>
            {finaliseError && <p role="alert" className="text-sm text-danger">{finaliseError}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setAsking(null)} disabled={finalising}>Cancel</Button>
              <Button icon={LockKeyhole} onClick={() => void finalise()} disabled={finalising}>Finalise</Button>
            </div>
          </div>
        </Dialog>
      )}
      {asking === "reopen" && summary && (
        <VoidDialog
          title={`Reopen ${summary.label}?`}
          message="The figures will follow attendance, salaries and deductions again. Salaries already paid must be voided first."
          confirmLabel="Reopen"
          confirmIcon={UnlockKeyhole}
          danger={false}
          variant={variant}
          onClose={() => setAsking(null)}
          onConfirm={async (reason) => {
            setSummary(await reopenStaffPayroll(month, reason));
            setAsking(null);
            notify.success("Office payroll reopened.");
          }}
        />
      )}
    </section>
  );
}
