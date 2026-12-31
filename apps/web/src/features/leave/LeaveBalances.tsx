import { formatDisplayDate } from "../../utils/date";
import { useEffect, useState } from "react";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { ChevronDown } from "lucide-react";
import { getLeaveBalances, type LeaveTypeBalance, type WorkerLeaveBalance } from "../../api/leave";

const TYPES = ["Annual Leave", "Sick Leave", "Emergency Leave"] as const;

function Balance({ balance }: { balance: LeaveTypeBalance | undefined }) {
  if (!balance) return <>-</>;
  if (!balance.available)
    return (
      <span className="text-ink-600">
        {balance.eligibleFrom ? `From ${balance.eligibleFrom}` : "Needs a join date"}
      </span>
    );
  const tone = balance.remaining <= 0 ? "empty" : balance.remaining <= balance.allowance * 0.2 ? "low" : "available";
  return (
    <span className={`leave-balance-value leave-balance-value--${tone}`}>
      <span><strong>{balance.remaining}</strong><span className="leave-balance-unit"> days left</span></span>
      <span className="leave-balance-used">{balance.used} of {balance.allowance} used</span>
    </span>
  );
}

/** Paid-leave allowances (30 annual after 10 months, 15 sick, 5 emergency) per active worker, counted from attendance. */
export function LeaveBalances({ refreshKey, compact = false, workerId }: { refreshKey?: number; compact?: boolean; workerId?: number }) {
  const [rows, setRows] = useState<WorkerLeaveBalance[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const desktop = useIsDesktop();

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    Promise.resolve(getLeaveBalances())
      .then((data) => {
        if (!cancelled) setRows(Array.isArray(data) ? data : null);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (failed) return <p className="text-sm text-ink-600">Leave balances could not be loaded.</p>;
  if (!rows || rows.length === 0) return null;

  const shown = workerId ? rows.filter((row) => row.workerId === workerId) : rows;
  const content = <>
    <p className="leave-balance-note">Paid days remaining in each worker’s current allowance year. Unavailable annual leave shows its eligibility date.</p>
    {shown.length === 0 ? <p className="leave-balance-note">No active-worker balance available for this selection.</p> : desktop ? (
      <div className="leave-balance-table-wrap"><table className="leave-balance-table">
        <caption className="sr-only">Paid leave balances</caption>
        <thead><tr><th scope="col">Worker</th><th scope="col">Joined</th>{TYPES.map((type) => <th key={type} scope="col">{type}</th>)}</tr></thead>
        <tbody>{shown.map((row) => <tr key={row.workerId}>
          <th scope="row">{row.workerName}<span className="leave-balance-worker-code">{row.workerCode}</span></th>
          <td>{row.joinDate ? formatDisplayDate(row.joinDate) : "—"}</td>
          {TYPES.map((type) => <td key={type}><Balance balance={row.balances.find((b) => b.leaveType === type)} /></td>)}
        </tr>)}</tbody>
      </table></div>
    ) : <ul className="leave-balance-workers">{shown.map((row) => <li key={row.workerId} aria-label={row.workerName}>
      <p className="leave-balance-worker-name">{row.workerName}<span>{row.workerCode}</span></p>
      <dl className="leave-balance-types">{TYPES.map((type) => <div key={type}><dt>{type.replace(" Leave", "")}</dt><dd><Balance balance={row.balances.find((b) => b.leaveType === type)} /></dd></div>)}</dl>
    </li>)}</ul>}
  </>;
  return <section aria-labelledby="leave-balances-heading" className="leave-balances">
    <h3 id="leave-balances-heading">{compact ? <button type="button" aria-expanded={open} aria-controls="leave-balances-content" onClick={() => setOpen((value) => !value)} className="leave-balances-toggle">
      <span>Leave balances <span className="leave-balances-worker-count">{shown.length} {shown.length === 1 ? "worker" : "workers"}</span></span>
      <span className="leave-balances-toggle-end"><span>{open ? "Hide balances" : "View balances"}</span><ChevronDown aria-hidden="true" size={16} className={open ? "rotate-180" : ""} /></span>
    </button> : "Leave balances"}</h3>
    {(!compact || open) && <div id="leave-balances-content">{content}</div>}
  </section>;
}
