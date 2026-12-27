import { useState, type FormEvent } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { PNL_GROUPS, createLedgerAccount, updateLedgerAccount, type LedgerAccount, type PnlGroup } from "../../api/finance";
import { ApiError } from "../../api/client";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, Card, CardHeader, Select, StatusBadge, cx } from "../../ui";
import { formatMoney, quietZero } from "./financeFormat";

const TYPES: LedgerAccount["type"][] = ["Asset", "Liability", "Equity", "Revenue", "Expense"];

function AccountDialog({ account, variant, onClose, onSaved }: { account: LedgerAccount | null; variant: "center" | "sheet"; onClose: () => void; onSaved: (message: string) => void }) {
  const [code, setCode] = useState(account?.code ?? "");
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<LedgerAccount["type"]>(account?.type ?? "Expense");
  const [active, setActive] = useState(account?.isActive ?? true);
  const [group, setGroup] = useState<PnlGroup | "">(account?.pnlGroup ?? "");
  const groups = type === "Revenue" || type === "Expense" ? PNL_GROUPS[type] : [];
  // A group that does not suit the chosen type is not sent: the server then uses the default for the type.
  const chosenGroup = groups.some((g) => g.value === group) ? (group as PnlGroup) : undefined;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const posted = account !== null && (account.debit > 0 || account.credit > 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setErrors({});
    try {
      const saved = account ? await updateLedgerAccount(account.id, { code: code.trim(), name: name.trim(), type, isActive: active, pnlGroup: chosenGroup }) : await createLedgerAccount({ code: code.trim(), name: name.trim(), type, pnlGroup: chosenGroup });
      onSaved(account ? `${saved.name} was updated.` : `${saved.code} ${saved.name} was added to the chart.`);
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) setErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([k, v]) => [k, v.join(" ")])));
      else setErrors({ general: error instanceof ApiError ? error.message : "Something went wrong. Please try again." });
      setPending(false);
    }
  }

  return (
    <Dialog open title={account ? "Edit account" : "Add account"} onClose={pending ? () => {} : onClose} variant={variant}>
      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <TextField label="Code" value={code} onChange={(e) => setCode(e.target.value)} error={errors.code} maxLength={20} autoComplete="off" disabled={account?.isSystem} />
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} autoComplete="off" />
        </div>
        <Select label="Type" value={type} onChange={(e) => setType(e.target.value as LedgerAccount["type"])} error={errors.type} disabled={posted}>
          {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
        {posted && <p className="text-[13px] text-ink-600">The type is fixed because this account already has postings.</p>}
        {groups.length > 0 && (
          <Select label="On the Profit and Loss" value={chosenGroup ?? (type === "Revenue" ? "Revenue" : "Operating")} onChange={(e) => setGroup(e.target.value as PnlGroup)} error={errors.pnlGroup}>
            {groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </Select>
        )}
        {account && !account.isSystem && (
          <label className="flex min-h-11 items-center gap-3 text-sm text-ink-900">
            <input type="checkbox" className="size-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Offer this account for new journals
          </label>
        )}
        {errors.isActive && <p role="alert" className="text-sm text-danger">{errors.isActive}</p>}
        {errors.general && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errors.general}</p>}
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending && <Loader2 aria-hidden="true" size={16} className="animate-spin" />}{account ? "Save account" : "Add account"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

const TYPE_HEADING: Record<LedgerAccount["type"], string> = { Asset: "Assets", Liability: "Liabilities", Equity: "Equity", Revenue: "Revenue", Expense: "Expenses" };

function groupLabel(a: LedgerAccount): string | null {
  if (a.type !== "Revenue" && a.type !== "Expense") return null;
  return PNL_GROUPS[a.type].find((g) => g.value === a.pnlGroup)?.label.replace(" (direct cost)", "") ?? null;
}

/** The chart of accounts: every account with its balance, where the accountant can rename, recode, add and switch off. */
export function ChartTab({ accounts, variant, canEdit, onChanged }: { accounts: LedgerAccount[]; variant: "center" | "sheet"; canEdit: boolean; onChanged: (message: string) => void }) {
  const [editing, setEditing] = useState<LedgerAccount | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [hideZero, setHideZero] = useState(false);
  const words = query.trim().toLocaleLowerCase();
  const shown = accounts.filter((a) => (!hideZero || a.balance !== 0) && (!words || `${a.code} ${a.name}`.toLocaleLowerCase().includes(words)));
  return (
    <Card>
      <CardHeader title="Chart of accounts" description="Accounts are never deleted, only switched off. Opening balance equity is needed by the system."
        actions={canEdit ? <Button size="sm" icon={Plus} onClick={() => setEditing("new")}>Add account</Button> : undefined} />
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2 border-t border-line px-5 py-3">
        <div className="w-full sm:w-72"><TextField label="Search accounts" type="search" placeholder="Code or name" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink-800">
          <input type="checkbox" className="size-5" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />
          Hide zero balances
        </label>
      </div>
      {shown.length === 0 && <p role="status" className="border-t border-line px-5 py-4 text-sm text-ink-600">No accounts match.</p>}
      {TYPES.map((type) => {
        const rows = shown.filter((a) => a.type === type);
        return rows.length === 0 ? null : (
          <section key={type} aria-label={TYPE_HEADING[type]}>
            <h3 className="border-t border-line bg-brand-50/50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-brand-800">{TYPE_HEADING[type]}</h3>
            <ul className="divide-y divide-line border-t border-line">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 max-sm:flex-nowrap max-sm:gap-x-2 max-sm:px-3 max-sm:py-2">
            <span className="w-14 font-mono text-[13px] text-ink-500 max-sm:w-9 max-sm:shrink-0">{a.code}</span>
            <span className="min-w-0 flex-1 basis-48 max-sm:basis-0">
              <span className={cx("break-words text-[15px] font-medium", a.isActive ? "text-ink-900" : "text-ink-500 line-through")}>{a.name}</span>
              {(groupLabel(a) || a.isSystem) && <span className="block text-[13px] text-ink-500">{[groupLabel(a), a.isSystem ? "system" : null].filter(Boolean).join(" · ")}</span>}
            </span>
            {!a.isActive && <StatusBadge tone="neutral" variant="soft">Switched off</StatusBadge>}
            <span className={cx("w-32 text-right font-display text-base font-bold tabular-nums text-ink-900 max-sm:w-auto max-sm:text-sm", quietZero(a.balance))}>{formatMoney(a.balance)}</span>
            {canEdit && <Button size="sm" variant="ghost" icon={Pencil} className="text-ink-600" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}><span className="max-sm:sr-only">Edit</span></Button>}
          </li>
        ))}
            </ul>
          </section>
        );
      })}
      {editing && <AccountDialog account={editing === "new" ? null : editing} variant={variant} onClose={() => setEditing(null)} onSaved={(m) => { setEditing(null); onChanged(m); }} />}
    </Card>
  );
}
