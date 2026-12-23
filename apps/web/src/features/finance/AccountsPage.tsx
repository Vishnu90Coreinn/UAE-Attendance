import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ArrowRight, Landmark, Plus, Power } from "lucide-react";
import { listFinAccounts, listFinCheques, listFinTransfers, setFinAccountActive, voidFinTransfer, type FinAccount, type FinCheque, type FinTransfer } from "../../api/finance";
import { ApiError } from "../../api/client";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { Arrive, Button, Card, CardHeader, EmptyState, LoadingState, Mark, PageHeader, StatusBadge, cx, notify } from "../../ui";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";
import { AccountRow } from "./AccountRow";
import { AccountDialog } from "./AccountDialog";
import { TransferDialog } from "./TransferDialog";
import { VoidDialog } from "./VoidDialog";
import { formatDay, formatMoney, formatShare, splitShares, sumMoney } from "./financeFormat";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; accounts: FinAccount[]; transfers: FinTransfer[]; cheques: FinCheque[] };

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

/** Total balance in one slim strip, with what is in banks and what is in cash beside it. */
function TotalStrip({ accounts }: { accounts: FinAccount[] }) {
  const active = accounts.filter((a) => a.isActive);
  const total = sumMoney(active.map((a) => a.balance));
  const bank = sumMoney(active.filter((a) => a.kind === "Bank").map((a) => a.balance));
  const cash = sumMoney(active.filter((a) => a.kind !== "Bank").map((a) => a.balance));
  // Shares are of money held: an overdrawn account holds none.
  const holders = active.filter((a) => a.balance > 0);
  const held = (isBank: boolean) => sumMoney(holders.filter((a) => (a.kind === "Bank") === isBank).map((a) => a.balance));
  const [bankShare, cashShare] = splitShares([held(true), held(false)], 1);
  const groups = [
    { name: "In banks", amount: bank, share: bankShare },
    { name: "In cash", amount: cash, share: cashShare },
  ];

  return (
    <section aria-labelledby="total-balance" className="rounded-card border border-line bg-white p-4 shadow-card sm:px-5">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
        <div>
          <p id="total-balance" className="text-[13px] font-medium text-ink-600">Total balance</p>
          <p className={cx("flex flex-wrap items-baseline gap-x-2 tabular-nums", total < 0 ? "text-danger" : "text-ink-900")}>
            <span className="text-sm font-medium text-ink-500">AED</span>
            <Mark value={total} className="font-display text-3xl font-bold tracking-tight">{formatMoney(total)}</Mark>
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          {groups.map((g) => (
            <div key={g.name}>
              <dt className="text-[13px] text-ink-600">{g.name}{holders.length > 0 && <span className="text-ink-500"> · {formatShare(g.share)}</span>}</dt>
              <dd className="text-lg font-semibold tabular-nums text-ink-900"><Mark value={g.amount}>AED {formatMoney(g.amount)}</Mark></dd>
            </div>
          ))}
        </dl>
        <p className="text-[13px] text-ink-500 lg:ml-auto">
          {active.length === 1 ? "1 account" : `${active.length} accounts`} · worked out from every entry and transfer
        </p>
      </div>
      {holders.length === 0 && <p className="mt-2 text-sm text-ink-600">No money is held yet. Balances appear here as soon as an account has an opening balance or entries.</p>}
    </section>
  );
}

const TRANSFERS_SHOWN = 8;

function RecentTransfers({ transfers, canEdit, onVoid }: { transfers: FinTransfer[]; canEdit: boolean; onVoid: (t: FinTransfer) => void }) {
  const [all, setAll] = useState(false);
  const rows = all ? transfers : transfers.slice(0, TRANSFERS_SHOWN);
  return (
    <Card>
      <CardHeader title={all ? "All transfers" : "Recent transfers"} description="Money moved between the company's own accounts. Not counted as an expense or income." />
      {transfers.length === 0 ? (
        <EmptyState icon={ArrowLeftRight} title="No transfers yet" description="When money moves between two accounts it is listed here." />
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((t, index) => {
            const voided = t.status !== "Active";
            return (
              <Arrive as="li" order={index} key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 md:grid-cols-[7rem_8rem_minmax(0,1fr)_11rem_5.5rem]">
                <p className="text-[13px] font-medium tabular-nums text-ink-700">{formatDay(t.transferDate)}</p>
                <p className="font-mono text-[13px] tabular-nums text-ink-500 max-md:text-right">{t.transferNo}</p>
                <p className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-ink-800 md:col-span-1">
                  <span className="text-[15px] font-semibold">{t.fromAccountName}</span>
                  <ArrowRight aria-label="to" size={14} className="shrink-0 text-ink-500" />
                  <span className="text-[15px] font-semibold">{t.toAccountName}</span>
                  {(t.reference || t.notes) && <span className="w-full text-[13px] text-ink-500">{[t.reference, t.notes].filter(Boolean).join(" · ")}</span>}
                </p>
                <p className="tabular-nums md:text-right">
                  <span className="mr-1 text-xs font-medium text-ink-500">AED</span>
                  <span className={cx("font-display text-lg font-bold", voided ? "text-ink-500 line-through" : "text-ink-900")}>{formatMoney(t.amount)}</span>
                </p>
                <div className="flex justify-end">
                  {voided ? (
                    <StatusBadge tone="neutral" variant="soft">Voided</StatusBadge>
                  ) : canEdit ? (
                    <Button variant="ghost" className="text-ink-600" onClick={() => onVoid(t)} aria-label={`Void transfer ${t.transferNo}`}>Void</Button>
                  ) : null}
                </div>
              </Arrive>
            );
          })}
        </ul>
      )}
      {transfers.length > TRANSFERS_SHOWN && (
        <div className="border-t border-line px-5 py-1">
          <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline">
            {all ? "Show recent transfers only" : `View all transfers (${transfers.length})`}
          </button>
        </div>
      )}
    </Card>
  );
}

/** Bank and cash accounts with live balances, the total, transfers between them, and who may change any of it. */
export function AccountsPage() {
  const { user } = useAuth();
  const canEdit = can(user, "finance.accounts.manage");
  const canTransfer = can(user, "finance.accounts.transfer");
  const desktop = useIsDesktop();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [showOff, setShowOff] = useState(false);
  const [editing, setEditing] = useState<FinAccount | "new" | null>(null);
  const [transferFrom, setTransferFrom] = useState<number | "any" | null>(null);
  const [switching, setSwitching] = useState<FinAccount | null>(null);
  const [voidingTransfer, setVoidingTransfer] = useState<FinTransfer | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      // The cheques only say how many are pending: if they cannot be read the accounts still show.
      const [accounts, transfers, cheques] = await Promise.all([
        listFinAccounts(),
        listFinTransfers(true),
        Promise.resolve(can(user, "finance.cheques.view") ? listFinCheques({ openOnly: true }) : null).then((list) => list?.items ?? []).catch(() => [] as FinCheque[]),
      ]);
      setLoad({ status: "ready", accounts, transfers, cheques });
    } catch (error) {
      setLoad({ status: "error", message: failure(error) });
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const ready = load.status === "ready" ? load : null;
  const active = useMemo(() => ready?.accounts.filter((a) => a.isActive) ?? [], [ready]);
  const off = useMemo(() => ready?.accounts.filter((a) => !a.isActive) ?? [], [ready]);
  const variant = desktop ? "center" : "sheet";

  async function confirmSwitch() {
    if (!switching) return;
    setPending(true);
    setProblem(null);
    try {
      await setFinAccountActive(switching.id, !switching.isActive);
      notify.success(`${switching.name} was ${switching.isActive ? "deactivated" : "reactivated"}.`);
      setSwitching(null);
      await refresh();
    } catch (error) {
      setProblem(failure(error));
      setSwitching(null);
    } finally {
      setPending(false);
    }
  }

  const shownAccounts = showOff ? [...active, ...off] : active;
  const sections = [
    { title: "Bank accounts", accounts: shownAccounts.filter((a) => a.kind === "Bank") },
    { title: "Cash & petty cash", accounts: shownAccounts.filter((a) => a.kind !== "Bank") },
  ].filter((group) => group.accounts.length > 0);
  const holders = active.filter((a) => a.balance > 0);
  const percents = splitShares(holders.map((a) => a.balance), 1);
  const shareOf = (a: FinAccount) => { const at = holders.indexOf(a); return at < 0 ? null : percents[at]; };
  // Cheques tied to an entry are the ones that make the bank differ from the books.
  const pendingCheques = (id: number) => ready?.cheques.filter((c) => c.accountId === id && c.entryId != null).length ?? 0;
  const quiet = (a: FinAccount) => a.entryCount === 0 && !(ready?.transfers.some((t) => t.status === "Active" && (t.fromAccountId === a.id || t.toAccountId === a.id)) ?? false);

  return (
    <section className="space-y-5">
      <PageHeader
        title="Accounts"
        description="Bank and cash balances, calculated from opening balances, entries and transfers."
        actions={
          (canEdit || canTransfer) && ready && (
            <>
              {canTransfer && active.length > 1 && (
                <Button variant="secondary" icon={ArrowLeftRight} onClick={() => setTransferFrom("any")}>
                  Transfer
                </Button>
              )}
              {canEdit && (
                <Button icon={Plus} onClick={() => setEditing("new")}>
                  Add account
                </Button>
              )}
            </>
          )
        }
      />
      {problem && <ActionFailure message={problem} />}

      {load.status === "loading" && <LoadingState label="Loading accounts..." withCards />}
      {load.status === "error" && <LoadError message={load.message} onRetry={() => { setLoad({ status: "loading" }); void refresh(); }} />}

      {ready && ready.accounts.length === 0 && (
        <Card>
          <EmptyState
            icon={Landmark}
            title="No accounts yet"
            description={canEdit ? "Add the company's bank and cash accounts, each with its opening balance, to start tracking expenses and income." : "A Manager adds the company's accounts. They will appear here."}
            action={canEdit ? <Button icon={Plus} onClick={() => setEditing("new")}>Add the first account</Button> : undefined}
          />
        </Card>
      )}

      {ready && ready.accounts.length > 0 && (
        <>
          <Arrive>
            <TotalStrip accounts={ready.accounts} />
          </Arrive>
          {off.length > 0 && (
            <label className="flex h-11 w-fit cursor-pointer items-center gap-2 text-sm font-medium text-ink-700">
              <input type="checkbox" className="size-5" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
              Show inactive ({off.length})
            </label>
          )}
          <Arrive order={1}>
            <Card className="overflow-hidden">
              {sections.map((group, at) => (
                <section key={group.title} aria-label={group.title}>
                  <h3 className={cx("border-b border-line bg-ink-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-ink-600 sm:px-5", at > 0 && "border-t")}>{group.title}</h3>
                  <div className="divide-y divide-line">
                    {group.accounts.map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        share={shareOf(account)}
                        quiet={quiet(account)}
                        chequeCount={pendingCheques(account.id)}
                        canEdit={canEdit}
                        canTransfer={canTransfer}
                        onEdit={() => setEditing(account)}
                        onTransfer={() => setTransferFrom(account.id)}
                        onSwitch={() => setSwitching(account)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </Card>
          </Arrive>
          <RecentTransfers transfers={ready.transfers} canEdit={canTransfer} onVoid={setVoidingTransfer} />
        </>
      )}

      {editing && (
        <AccountDialog
          account={editing === "new" ? null : editing}
          variant={variant}
          onClose={() => setEditing(null)}
          onSaved={(_saved, text) => {
            setEditing(null);
            notify.success(text);
            setProblem(null);
            void refresh();
          }}
        />
      )}
      {transferFrom !== null && ready && (
        <TransferDialog
          accounts={active}
          fromId={transferFrom === "any" ? undefined : transferFrom}
          variant={variant}
          onClose={() => setTransferFrom(null)}
          onSaved={(t) => {
            setTransferFrom(null);
            notify.success(`${t.transferNo}: AED ${formatMoney(t.amount)} moved from ${t.fromAccountName} to ${t.toAccountName}.`);
            setProblem(null);
            void refresh();
          }}
        />
      )}
      {voidingTransfer && (
        <VoidDialog
          title={`Void ${voidingTransfer.transferNo}?`}
          message={`AED ${formatMoney(voidingTransfer.amount)} moved from ${voidingTransfer.fromAccountName} to ${voidingTransfer.toAccountName} will be reversed in both balances. This can't be undone. The record stays, with who voided it and why.`}
          minReason={3}
          confirmLabel="Void"
          variant={variant}
          onClose={() => setVoidingTransfer(null)}
          onConfirm={async (reason) => {
            await voidFinTransfer(voidingTransfer.id, reason);
            notify.success(`${voidingTransfer.transferNo} was voided.`);
            setVoidingTransfer(null);
            await refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={switching !== null}
        title={switching?.isActive ? "Deactivate this account?" : "Reactivate this account?"}
        message={
          switching?.isActive
            ? `${switching.name} will no longer be offered for new entries. Its past entries and balance history stay. An account can only be deactivated when it holds AED 0.00.`
            : `${switching?.name ?? "This account"} will be offered for new entries again.`
        }
        confirmLabel={switching?.isActive ? "Deactivate account" : "Reactivate account"}
        confirmIcon={Power}
        pending={pending}
        onConfirm={() => void confirmSwitch()}
        onCancel={() => setSwitching(null)}
      />
    </section>
  );
}
