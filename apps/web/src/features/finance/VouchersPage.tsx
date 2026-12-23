import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Download, Eye, Loader2, Search, Ticket } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { listFinVouchers, type FinVoucher, type FinVoucherCategory, type FinVoucherList, type FinVoucherType } from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Arrive, Card, EmptyState, IconButton, LoadingState, Mark, PageHeader, SortTh, StatusBadge, Table, TableScroll, THead, Th, TRow, Td, cx, notify, segmentClass, segmentGroupClass, useSort } from "../../ui";
import { LoadError } from "../workers/WorkersFeedback";
import { formatDay, formatMoney, todayInUae } from "./financeFormat";
import { downloadVoucher } from "./voucherPdf";
import { VoucherPreview } from "./VoucherPreview";

type Period = "month" | "year" | "all";
const PERIODS: { key: Period; label: string }[] = [
  { key: "month", label: "This month" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
];
const TYPES: { value: "" | FinVoucherType; label: string }[] = [
  { value: "", label: "All" },
  { value: "Receipt", label: "Receipts" },
  { value: "Payment", label: "Payments" },
];

const CATEGORIES: { value: "" | FinVoucherCategory; label: string }[] = [
  { value: "", label: "Everything" },
  { value: "Salary", label: "Salary" },
  { value: "Advance", label: "Salary advance" },
  { value: "Other", label: "Other" },
];

function periodStart(period: Period): string | undefined {
  const today = todayInUae();
  if (period === "month") return today.slice(0, 8) + "01";
  if (period === "year") return today.slice(0, 5) + "01-01";
  return undefined;
}

/** Money in or money out, said with an arrow and the voucher's own number. */
function Code({ voucher: v }: { voucher: FinVoucher }) {
  const receipt = v.type === "Receipt";
  const Icon = receipt ? ArrowDownLeft : ArrowUpRight;
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden="true" className={cx("inline-flex size-8 shrink-0 items-center justify-center rounded-lg", receipt ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800")}>
        <Icon size={16} />
      </span>
      <span>
        <span className="block whitespace-nowrap font-mono text-sm font-bold text-ink-900">{v.code}</span>
        <span className="block text-xs text-ink-500">{v.type}</span>
      </span>
    </span>
  );
}

function VoidBadge({ voucher }: { voucher: FinVoucher }) {
  if (!voucher.voidKind) return null;
  return <StatusBadge tone="danger" variant="soft">{voucher.voidKind === "Bounced" ? "Bounced" : "Void"}</StatusBadge>;
}

function SalaryBadge({ voucher }: { voucher: FinVoucher }) {
  if (!voucher.salaryKind) return null;
  return <StatusBadge tone={voucher.salaryKind === "Salary" ? "success" : "warning"} variant="soft">{voucher.salaryKind === "Salary" ? "Salary" : "Salary advance"}</StatusBadge>;
}

function Amount({ voucher: v }: { voucher: FinVoucher }) {
  return (
    <span className={cx("whitespace-nowrap font-display text-base font-bold tabular-nums", v.voidKind ? "text-ink-500 line-through" : "text-ink-900")}>
      <span className="mr-1 text-xs font-medium text-ink-500">AED</span>
      {formatMoney(v.amount)}
    </span>
  );
}

function Actions({ voucher: v, busy, onPreview, onDownload }: { voucher: FinVoucher; busy: boolean; onPreview: () => void; onDownload: () => void }) {
  return (
    <span className="flex justify-end gap-1">
      <IconButton icon={Eye} label={`Preview ${v.code}`} onClick={onPreview} />
      <IconButton icon={busy ? Loader2 : Download} label={`Download ${v.code} as PDF`} disabled={busy} aria-busy={busy} onClick={onDownload} />
    </span>
  );
}

function Figure({ label, total, count }: { label: string; total: number; count: number }) {
  return (
    <div className="min-w-0 flex-1 basis-52 px-5 py-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-900">
        <Mark value={total}>
          <span className="mr-1 text-sm font-medium text-ink-500">AED</span>
          {formatMoney(total)}
        </Mark>
      </p>
      <p className="mt-0.5 text-[13px] text-ink-500">{count} {count === 1 ? "voucher" : "vouchers"}</p>
    </div>
  );
}

/**
 * Every receipt and payment voucher, newest first, each previewed or downloaded from its row. Opened for one entry or cheque
 * (?entryId= or ?chequeId=), it previews that voucher straight away when there is a single one that counts.
 */
export function VouchersPage() {
  const { user } = useAuth();
  const canEdit = can(user, "finance.vouchers.edit");
  const desktop = useIsDesktop();
  const [params, setParams] = useSearchParams();
  const entryId = Number(params.get("entryId")) || undefined;
  const chequeId = Number(params.get("chequeId")) || undefined;
  const forRecord = entryId !== undefined || chequeId !== undefined;
  const [type, setType] = useState<"" | FinVoucherType>("");
  const [period, setPeriod] = useState<Period>("all");
  const [category, setCategory] = useState<"" | FinVoucherCategory>("");
  const [search, setSearch] = useState("");
  const [list, setList] = useState<FinVoucherList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const opened = useRef<string | null>(null);

  const load = useCallback(() => {
    let cancelled = false;
    setError(null);
    listFinVouchers({ type: type || undefined, from: periodStart(period), q: search.trim() || undefined, entryId, chequeId, category: category || undefined })
      .then((result) => {
        if (cancelled) return;
        setList(result);
        // Open the record's voucher once; closing the preview must not bring it back.
        const key = `${entryId ?? ""}/${chequeId ?? ""}`;
        const live = result.items.filter((v) => !v.voidKind);
        if (forRecord && live.length === 1 && opened.current !== key) {
          opened.current = key;
          setPreviewing(live[0].id);
        }
      })
      .catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again."));
    return () => {
      cancelled = true;
    };
  }, [type, period, category, search, entryId, chequeId, forRecord]);

  useEffect(() => {
    let cancel: (() => void) | undefined;
    const timer = setTimeout(() => (cancel = load()), search ? 250 : 0);
    return () => {
      clearTimeout(timer);
      cancel?.();
    };
  }, [load, search]);

  async function download(v: FinVoucher) {
    setDownloading(v.id);
    try {
      await downloadVoucher(v.id);
    } catch {
      notify.error(`${v.code} could not be downloaded. Try again.`);
    } finally {
      setDownloading(null);
    }
  }

  const { sorted, sort, toggle } = useSort(list?.items ?? [], {
    number: (v) => `${v.type}${String(v.number).padStart(8, "0")}`,
    date: (v) => `${v.date}${String(v.id).padStart(8, "0")}`,
    party: (v) => v.party.toLowerCase(),
    amount: (v) => v.amount,
  });
  const rowActions = (v: FinVoucher) => <Actions voucher={v} busy={downloading === v.id} onPreview={() => setPreviewing(v.id)} onDownload={() => void download(v)} />;
  const filtered = Boolean(search.trim() || type || category || period !== "all");

  return (
    <section className="space-y-5">
      <PageHeader title="Vouchers" description="A numbered voucher for every payment and cheque." />
      {forRecord && (
        <p className="text-sm text-ink-700">
          Showing the vouchers for one record. <button type="button" className="font-semibold underline" onClick={() => setParams({})}>Show all vouchers</button>
        </p>
      )}

      {list && (
        <Arrive>
          <Card>
            <div className="flex flex-wrap divide-y divide-line sm:divide-x sm:divide-y-0">
              <Figure label="Receipt vouchers" total={list.receiptTotal} count={list.receiptCount} />
              <Figure label="Payment vouchers" total={list.paymentTotal} count={list.paymentCount} />
            </div>
          </Card>
        </Arrive>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          <div role="group" aria-label="Type" className={segmentGroupClass}>
            {TYPES.map((t) => (
              <button key={t.label} type="button" aria-pressed={type === t.value} onClick={() => setType(t.value)} className={segmentClass(type === t.value)}>{t.label}</button>
            ))}
          </div>
          <div role="group" aria-label="Category" className={cx(segmentGroupClass, "max-w-full overflow-x-auto")}>
            {CATEGORIES.map((c) => (
              <button key={c.label} type="button" aria-pressed={category === c.value} onClick={() => setCategory(c.value)} className={cx(segmentClass(category === c.value), "whitespace-nowrap")}>{c.label}</button>
            ))}
          </div>
          <div role="group" aria-label="Period" className={segmentGroupClass}>
            {PERIODS.map((p) => (
              <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)} className={segmentClass(period === p.key)}>{p.label}</button>
            ))}
          </div>
          <div className="relative [&_input]:pe-9 min-w-60 flex-1">
            <TextField label="Search vouchers" hideLabel value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Number, name, purpose or cheque number" autoComplete="off" />
            <Search aria-hidden="true" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400" />
          </div>
        </div>

        {error && <div className="px-5 pb-4"><LoadError message={error} onRetry={load} /></div>}
        {!error && !list && <LoadingState label="Loading vouchers..." />}
        {list && list.items.length === 0 && (
          <EmptyState
            icon={Ticket}
            title={forRecord ? "No voucher for this record" : filtered ? "No vouchers match" : "No vouchers yet"}
            description={forRecord ? "Payments recorded before vouchers started, imported ones, and those waiting for approval have none." : filtered ? "Try another type, period or search." : "Record a payment, money received or a cheque and its voucher appears here."}
          />
        )}

        {list && list.items.length > 0 && (desktop ? (
          <TableScroll className="border-t border-line">
            <Table>
              <caption className="sr-only">Vouchers</caption>
              <THead>
                <tr>
                  <SortTh label="Voucher" sortKey="number" sort={sort} onToggle={toggle} className="px-4 py-3 text-left font-semibold" />
                  <SortTh label="Date" sortKey="date" sort={sort} onToggle={toggle} className="px-4 py-3 text-left font-semibold" />
                  <SortTh label="Name and purpose" sortKey="party" sort={sort} onToggle={toggle} className="px-4 py-3 text-left font-semibold" />
                  <Th>Paid by</Th>
                  <SortTh label="Amount" sortKey="amount" sort={sort} onToggle={toggle} align="right" className="px-4 py-3 text-right font-semibold" />
                  <Th><span className="sr-only">Preview and download</span></Th>
                </tr>
              </THead>
              <tbody>
                {sorted.map((v) => (
                  <TRow key={v.id} className={v.voidKind ? "bg-ink-50" : undefined}>
                    <Td><Code voucher={v} /></Td>
                    <Td className="whitespace-nowrap tabular-nums">{formatDay(v.date)}</Td>
                    <Td className="max-w-sm">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-medium text-ink-900">{v.party}</span>
                        <SalaryBadge voucher={v} />
                        <VoidBadge voucher={v} />
                      </span>
                      <span className="line-clamp-1 text-[13px] text-ink-500">{v.purpose}</span>
                    </Td>
                    <Td className="text-ink-700">
                      {v.method}
                      {v.chequeNo && <span className="block font-mono text-[13px] text-ink-500">#{v.chequeNo}</span>}
                    </Td>
                    <Td className="text-right"><Amount voucher={v} /></Td>
                    <Td>{rowActions(v)}</Td>
                  </TRow>
                ))}
              </tbody>
            </Table>
          </TableScroll>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {sorted.map((v) => (
              <li key={v.id} aria-label={v.code} className={cx("space-y-2 px-4 py-3", v.voidKind && "bg-ink-50")}>
                <div className="flex items-start justify-between gap-3">
                  <Code voucher={v} />
                  <Amount voucher={v} />
                </div>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="break-words font-medium text-ink-900">{v.party}</span>
                  <SalaryBadge voucher={v} />
                  <VoidBadge voucher={v} />
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] text-ink-500">{formatDay(v.date)} · {v.method}</span>
                  {rowActions(v)}
                </div>
              </li>
            ))}
          </ul>
        ))}
        {list?.truncated && <p className="border-t border-line px-5 py-3 text-sm text-ink-600">Only the newest 500 are shown. The totals above cover every match.</p>}
      </Card>

      {previewing !== null && <VoucherPreview id={previewing} canEdit={canEdit} onClose={() => setPreviewing(null)} onChanged={load} />}
    </section>
  );
}
