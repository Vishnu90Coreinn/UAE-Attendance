import { useEffect, useState } from "react";
import { HandCoins, ListChecks, ListPlus, Loader2, Printer, Search } from "lucide-react";
import { getAdvances, type SalaryAdvanceMonth } from "../../api/advances";
import { getDeductionRequests, type DeductionRequest } from "../../api/deductionRequests";
import { getDeductions, listDeductionTypes, type DeductionType, type MonthDeductions, type MonthDeductionWorker } from "../../api/deductions";
import { listFinAccounts, type FinAccount } from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Arrive, Button, Card, Input, LoadingState, PageHeader, StatusBadge, Table, TableScroll, THead, Th, TRow, Td, Toolbar, cx, notify, segmentClass, segmentGroupClass } from "../../ui";
import { formatMoney } from "../finance/financeFormat";
import { downloadVouchers } from "../finance/voucherPdf";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";
import { AddDeductionsDialog } from "./AddDeductionsDialog";
import { ApprovalsPanel } from "./ApprovalsPanel";
import { DeductionTypesDialog } from "./DeductionTypesDialog";
import { GiveAdvancesDialog } from "./GiveAdvancesDialog";
import { ADVANCE_TYPE_ID, PersonPanel } from "./PersonPanel";

type Show = "all" | "with" | "site" | "office" | "unsigned";
const SHOW: { key: Show; label: string }[] = [
  { key: "all", label: "All" },
  { key: "with", label: "With deductions" },
  { key: "site", label: "Site" },
  { key: "office", label: "Office" },
];

function currentMonth(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit" }).format(new Date());
}

/** The last day an advance for this month can carry: today for the running month, the month's last day for a past one. */
function lastAdvanceDate(month: string): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  const [year, number] = month.split("-").map(Number);
  const end = `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, "0")}`;
  return today < end ? today : end;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.fieldErrors ? Object.values(error.fieldErrors).flat().join(" ") : error.message;
  return "Something went wrong. Please try again.";
}

interface Row {
  worker: MonthDeductionWorker;
  advance: number;
  other: number;
  total: number;
  salary: number | undefined;
  /** Live advances whose signed voucher has not been attached. */
  unsigned: number;
  unvouchered: boolean;
}

function Figure({ label, value, note, pressed, onClick }: { label: string; value: string; note: string; pressed?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className="block text-xs font-medium uppercase tracking-wide text-ink-500">{label}</span>
      <span className="mt-1 block font-display text-xl font-bold tabular-nums text-ink-900 sm:text-2xl">{value}</span>
      <span className="block text-xs text-ink-500 sm:text-[13px]">{note}</span>
    </>
  );
  if (!onClick) return <div className="rounded-card border border-line bg-white px-3 py-2 sm:px-4 sm:py-3">{body}</div>;
  return (
    <button type="button" aria-pressed={pressed} aria-label={`${label}: ${value}`} onClick={onClick} className={cx("rounded-card border px-3 py-2 text-left sm:px-4 sm:py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500", pressed ? "border-amber-500 bg-amber-100" : "border-amber-200 bg-amber-50 hover:border-amber-400")}>
      {body}
    </button>
  );
}

function Flags({ row }: { row: Row }) {
  return (
    <span className="flex flex-wrap gap-1">
      {row.unsigned > 0 && <StatusBadge tone="warning" variant="soft">Signed copy missing</StatusBadge>}
      {row.unvouchered && <StatusBadge tone="warning" variant="soft">No voucher</StatusBadge>}
      {row.worker.locked && <StatusBadge tone="neutral" variant="soft">Locked</StatusBadge>}
      {!row.worker.isActive && <StatusBadge tone="neutral" variant="soft">Inactive</StatusBadge>}
    </span>
  );
}

const amount = (value: number) => (value > 0 ? formatMoney(value) : <span className="text-ink-400">–</span>);

/** One row for each person: what is taken from this month's pay. A person opens in a side panel; advances are given from one sheet. */
export function DeductionsPage() {
  const { user } = useAuth();
  /** Adding and changing are separate rights, as are giving and cancelling advances. */
  const canAdd = can(user, "deductions.add");
  const canEdit = can(user, "deductions.edit");
  const canType = can(user, "deductions.types");
  const canAdvance = can(user, "deductions.advances");
  const canCancelAdvance = can(user, "deductions.advances.cancel");
  /** Without the approve key, what this user adds or gives waits for a manager. */
  const needsApproval = !can(user, "deductions.approve");
  const desktop = useIsDesktop();
  const variant = desktop ? "center" : "sheet";
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState<MonthDeductions | null>(null);
  const [types, setTypes] = useState<DeductionType[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [advances, setAdvances] = useState<SalaryAdvanceMonth | null>(null);
  const [accounts, setAccounts] = useState<FinAccount[]>([]);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  const [requests, setRequests] = useState<{ month: string; list: DeductionRequest[] } | null>(null);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [giving, setGiving] = useState<{ search: string } | null>(null);
  const [typing, setTyping] = useState(false);
  const [adding, setAdding] = useState(false);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setError(null);
    Promise.all([getDeductions(month), listDeductionTypes()])
      .then(([result, typeList]) => {
        if (cancelled) return;
        setData(result);
        setTypes(typeList);
      })
      .catch((reason) => !cancelled && setLoadError(errorMessage(reason)));
    return () => {
      cancelled = true;
    };
  }, [month, attempt]);

  // Advances load beside the deductions: if they cannot be read, the deductions can still be worked on.
  useEffect(() => {
    let cancelled = false;
    setAdvanceError(null);
    Promise.all([getAdvances(month), canAdvance ? listFinAccounts() : Promise.resolve([] as FinAccount[])])
      .then(([result, list]) => {
        if (cancelled) return;
        setAdvances(result);
        setAccounts(list.filter((a) => a.isActive));
      })
      .catch((reason) => {
        if (cancelled) return;
        setAdvances(null);
        setAdvanceError(errorMessage(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [month, attempt, canAdvance]);

  // Requests load beside the deductions; if they cannot be read the page still works.
  useEffect(() => {
    let cancelled = false;
    getDeductionRequests(month)
      .then((list) => !cancelled && setRequests({ month, list }))
      .catch(() => !cancelled && setRequests({ month, list: [] }));
    return () => {
      cancelled = true;
    };
  }, [month, attempt]);

  const loaded = data?.month === month ? data : null;
  const monthRequests = requests?.month === month ? requests.list : [];
  const monthAdvances = advances?.month === month ? advances : null;
  const finalised = !!loaded?.isFinalised;
  const live = (monthAdvances?.advances ?? []).filter((a) => a.status === "Active");
  const salaries = new Map((monthAdvances?.workers ?? []).map((w) => [w.workerId, w.monthlySalary]));

  const rows: Row[] = (loaded?.workers ?? []).map((worker) => {
    const advance = worker.entries.filter((e) => e.deductionTypeId === ADVANCE_TYPE_ID).reduce((sum, e) => sum + e.amount, 0);
    const total = worker.entries.reduce((sum, e) => sum + e.amount, 0);
    return {
      worker, advance, other: total - advance, total, salary: salaries.get(worker.workerId),
      unsigned: live.filter((a) => a.workerId === worker.workerId && a.attachments.length === 0).length,
      unvouchered: advance > 0 && !worker.fromAdvances,
    };
  });
  const text = search.trim().toLowerCase();
  const visible = rows.filter((r) =>
    (show === "all" || (show === "with" && r.total > 0) || (show === "site" && r.worker.category !== "Employee") || (show === "office" && r.worker.category === "Employee") || (show === "unsigned" && r.unsigned > 0))
    && (!text || r.worker.fullName.toLowerCase().includes(text) || r.worker.workerCode.toLowerCase().includes(text)));

  const sum = (pick: (r: Row) => number) => rows.reduce((total, r) => total + Math.round(pick(r) * 100), 0) / 100;
  const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;
  const unsigned = live.filter((a) => a.attachments.length === 0).length;
  // Oldest first, so the pages come out in voucher order.
  const vouchers = live.filter((a) => a.voucherId != null).map((a) => a.voucherId!).sort((a, b) => a - b);
  const open = rows.find((r) => r.worker.workerId === openId);
  const reload = () => setAttempt((value) => value + 1);

  async function printVouchers(ids: number[]) {
    setPrinting(true);
    setError(null);
    try {
      await downloadVouchers(ids, `Advance-vouchers-${month}.pdf`);
    } catch (reason) {
      setError(`The vouchers could not be printed. ${errorMessage(reason)}`);
    } finally {
      setPrinting(false);
    }
  }

  /** After a save: the vouchers have been issued by now, so fetch them and print the new ones together. */
  async function given(entries: { entryId: number }[], total: number, waiting: number) {
    setGiving(null);
    if (waiting > 0) {
      notify.success(`${waiting} advance${waiting === 1 ? "" : "s"}, AED ${formatMoney(total)}, sent to a manager for approval.`);
      reload();
      return;
    }
    notify.success(`${entries.length} advance${entries.length === 1 ? "" : "s"} saved, AED ${formatMoney(total)}.`);
    reload();
    try {
      const made = new Set(entries.map((e) => e.entryId));
      const ids = (await getAdvances(month)).advances.filter((a) => made.has(a.entryId) && a.voucherId != null).map((a) => a.voucherId!).sort((a, b) => a - b);
      if (ids.length > 0) await printVouchers(ids);
    } catch (reason) {
      setError(`The advances are saved, but the vouchers could not be printed. ${errorMessage(reason)}`);
    }
  }

  const openLabel = (r: Row) => (
    <button type="button" onClick={() => setOpenId(r.worker.workerId)} className="block min-h-11 text-left font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
      {r.worker.fullName}
      <span className="block text-xs font-normal text-ink-600">
        {r.worker.workerCode}{r.salary ? ` · salary ${formatMoney(r.salary)}` : ""}{r.worker.category === "Employee" ? " · office" : ""}
      </span>
    </button>
  );

  return (
    <section className="min-w-0 space-y-4">
      <PageHeader title="Deductions" description="What is taken from each person's pay this month: salary advances and other deductions." />

      <Toolbar>
        <div className="flex flex-wrap items-end gap-3">
          <Input label="Month" type="month" value={month} max={currentMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          {loaded && <span className="pb-2"><StatusBadge tone={finalised ? "neutral" : "success"} variant="soft">{finalised ? "Finalised" : "Open"}</StatusBadge></span>}
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {vouchers.length > 0 && (
            <Button variant="secondary" icon={printing ? Loader2 : Printer} disabled={printing} onClick={() => void printVouchers(vouchers)}>Print vouchers</Button>
          )}
          {canType && <Button variant="secondary" icon={ListChecks} onClick={() => setTyping(true)}>Deduction types</Button>}
          {canAdd && loaded && !finalised && <Button variant="secondary" icon={ListPlus} onClick={() => setAdding(true)}>Add deductions</Button>}
          {canAdvance && loaded && !finalised && monthAdvances && <Button icon={HandCoins} className="max-sm:order-first max-sm:col-span-2" onClick={() => setGiving({ search: "" })}>Give advances</Button>}
        </div>
      </Toolbar>

      {finalised && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">This month is finalised. Its deductions are locked and appear on the payslips.</p>}
      {error && <ActionFailure message={error} />}
      {advanceError && <ActionFailure message={`Salary advances could not be loaded. ${advanceError}`} />}

      {loadError ? (
        <LoadError message={loadError} onRetry={reload} />
      ) : !loaded ? (
        <LoadingState label="Loading deductions..." />
      ) : (
        <Arrive className="space-y-4">
          <ApprovalsPanel requests={monthRequests} variant={variant} onChanged={reload} />
          <div className={cx("grid grid-cols-2 gap-3", unsigned > 0 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
            <Figure label="Advances" value={formatMoney(sum((r) => r.advance))} note={people(rows.filter((r) => r.advance > 0).length)} />
            <Figure label="Other" value={formatMoney(sum((r) => r.other))} note={people(rows.filter((r) => r.other > 0).length)} />
            <Figure label="Total to deduct" value={formatMoney(sum((r) => r.total))} note="AED" />
            {unsigned > 0 && <Figure label="Signed copy missing" value={String(unsigned)} note={show === "unsigned" ? "showing these" : "show them"} pressed={show === "unsigned"} onClick={() => setShow(show === "unsigned" ? "all" : "unsigned")} />}
          </div>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
              <div className="relative [&_input]:pe-9 min-w-0 flex-1 basis-56">
                <TextField label="Search by name or ID" hideLabel placeholder="Search by name or ID" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
                <Search aria-hidden="true" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400" />
              </div>
              <div role="group" aria-label="Show" className={segmentGroupClass}>
                {SHOW.map((s) => (
                  <button key={s.key} type="button" aria-pressed={show === s.key} onClick={() => setShow(s.key)} className={segmentClass(show === s.key)}>
                    {s.label}{s.key === "all" ? ` ${rows.length}` : s.key === "with" ? ` ${rows.filter((r) => r.total > 0).length}` : ""}
                  </button>
                ))}
              </div>
            </div>

            {visible.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-ink-600">{rows.length === 0 ? "No active workers for this month." : "No one matches."}</p>
            ) : desktop ? (
              <TableScroll>
                <Table>
                  <caption className="sr-only">Deductions for {loaded.month} in AED</caption>
                  <THead>
                    <tr>
                      <Th>Person</Th>
                      <Th align="right">Advances</Th>
                      <Th align="right">Other</Th>
                      <Th align="right">Total (AED)</Th>
                      <Th><span className="sr-only">Notes</span></Th>
                      <Th><span className="sr-only">Open</span></Th>
                    </tr>
                  </THead>
                  <tbody>
                    {visible.map((r) => (
                      <TRow key={r.worker.workerId}>
                        <Td>{openLabel(r)}</Td>
                        <Td className="text-right tabular-nums">{amount(r.advance)}</Td>
                        <Td className="text-right tabular-nums">{amount(r.other)}</Td>
                        <Td className="text-right font-semibold tabular-nums text-ink-900">{amount(r.total)}</Td>
                        <Td><Flags row={r} /></Td>
                        <Td className="text-right">
                          <Button size="sm" variant="secondary" aria-label={`${(canEdit || canAdd) && !finalised ? "Manage" : "View"} deductions of ${r.worker.fullName}`} onClick={() => setOpenId(r.worker.workerId)}>
                            {(canEdit || canAdd) && !finalised ? "Manage" : "View"}
                          </Button>
                        </Td>
                      </TRow>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
            ) : (
              <ul className="divide-y divide-line">
                {visible.map((r) => (
                  <li key={r.worker.workerId} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">{openLabel(r)}</div>
                      <p className="shrink-0 text-right font-semibold tabular-nums text-ink-900">{amount(r.total)}</p>
                    </div>
                    {r.total > 0 && <p className="text-[13px] tabular-nums text-ink-600">Advances {amount(r.advance)} · Other {amount(r.other)}</p>}
                    <Flags row={r} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Arrive>
      )}

      {open && loaded && (
        <PersonPanel
          key={`${month}-${open.worker.workerId}`}
          month={month}
          worker={open.worker}
          salary={open.salary}
          types={types.filter((t) => t.isActive && t.id !== ADVANCE_TYPE_ID)}
          advances={(monthAdvances?.advances ?? []).filter((a) => a.workerId === open.worker.workerId)}
          canAdd={canAdd}
          canEdit={canEdit}
          canAdvance={canAdvance}
          canCancelAdvance={canCancelAdvance}
          needsApproval={needsApproval}
          requests={monthRequests.filter((r) => r.workerId === open.worker.workerId)}
          finalised={finalised}
          variant={desktop ? "drawer" : "sheet"}
          onClose={() => setOpenId(null)}
          onSaved={setData}
          onChanged={reload}
          onGive={() => {
            setOpenId(null);
            setGiving({ search: open.worker.workerCode });
          }}
          onPrint={(ids) => void printVouchers(ids)}
          printing={printing}
        />
      )}
      {giving && monthAdvances && (
        <GiveAdvancesDialog
          month={month}
          workers={monthAdvances.workers}
          accounts={accounts}
          advances={monthAdvances.advances}
          blocked={new Set(rows.filter((r) => r.unvouchered).map((r) => r.worker.workerId))}
          firstDate={`${month}-01`}
          lastDate={lastAdvanceDate(month)}
          initialSearch={giving.search}
          variant={variant}
          onClose={() => setGiving(null)}
          needsApproval={needsApproval}
          onGiven={(entries, total, waiting) => void given(entries, total, waiting)}
        />
      )}
      {adding && loaded && (
        <AddDeductionsDialog
          month={month}
          workers={loaded.workers}
          types={types.filter((t) => t.isActive && t.id !== ADVANCE_TYPE_ID)}
          needsApproval={needsApproval}
          variant={variant}
          onClose={() => setAdding(false)}
          onSaved={(saved, count, total, waiting) => {
            setAdding(false);
            setData(saved);
            const who = `${count} ${count === 1 ? "person" : "people"}, AED ${formatMoney(total)}`;
            if (waiting > 0) {
              notify.success(`Deductions for ${who} sent to a manager for approval.`);
              reload();
            } else notify.success(`Deductions added for ${who}.`);
          }}
        />
      )}
      {typing && <DeductionTypesDialog types={types} variant={variant} onClose={() => setTyping(false)} onChanged={(type) => setTypes((current) => (current.some((t) => t.id === type.id) ? current.map((t) => (t.id === type.id ? type : t)) : [...current, type]))} />}
    </section>
  );
}
