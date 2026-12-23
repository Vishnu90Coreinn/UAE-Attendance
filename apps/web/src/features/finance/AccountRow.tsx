import { useEffect, useState } from "react";
import { ArrowLeftRight, Check, Copy, Eye, EyeOff, Landmark, Pencil, Power, Wallet } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import type { FinAccount } from "../../api/finance";
import { Mark, RowMenu, StatusBadge, cx } from "../../ui";
import { formatDay, formatMoney, formatShare } from "./financeFormat";

const iconButton =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-600 hover:bg-ink-100 hover:text-ink-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

/** Smaller beside the IBAN on a desktop, so it does not push the line apart; full size for touch. */
const ibanButton = cx(iconButton, "md:size-7");

/** The first and last four characters; the rest is covered until asked for. */
function maskIban(iban: string): string {
  const compact = iban.replace(/\s+/g, "");
  return compact.length <= 8 ? compact : `${compact.slice(0, 4)} •••• ${compact.slice(-4)}`;
}

function Iban({ iban, account }: { iban: string; account: string }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState<"" | "IBAN copied" | "The IBAN could not be copied">("");
  // The Partner is already sent a masked number by the server: there is nothing to reveal or copy.
  const hidden = iban.includes("•");

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 4000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(iban);
      setCopied("IBAN copied");
    } catch {
      setCopied("The IBAN could not be copied");
    }
  }

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5">
      <span>IBAN</span>
      <span className="break-all font-mono tabular-nums text-ink-800">{hidden || shown ? iban : maskIban(iban)}</span>
      {!hidden && (
        <span className="inline-flex">
          <button type="button" className={ibanButton} onClick={() => setShown((v) => !v)} aria-pressed={shown} aria-label={`${shown ? "Hide" : "Show"} IBAN of ${account}`}>
            {shown ? <EyeOff aria-hidden="true" size={15} /> : <Eye aria-hidden="true" size={15} />}
          </button>
          <button type="button" className={ibanButton} onClick={() => void copy()} aria-label={`Copy IBAN of ${account}`}>
            {copied === "IBAN copied" ? <Check aria-hidden="true" size={15} className="text-brand-700" /> : <Copy aria-hidden="true" size={15} />}
          </button>
        </span>
      )}
      <span aria-live="polite" className={cx("text-brand-700", !copied && "sr-only")}>{copied}</span>
    </span>
  );
}

/** What the bank has not yet paid out or taken in, said where it cannot be missed, with the way to the cheques. */
function ChequeNotice({ account, count }: { account: FinAccount; count: number }) {
  const uncleared = account.unclearedCheques ?? 0;
  if (uncleared === 0) return null;
  return (
    <div role="status" className="col-span-full flex flex-wrap items-center gap-x-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-sm text-amber-950">
      <p>
        <span className="font-semibold">{count === 0 ? "Cheques pending" : `${count} ${count === 1 ? "cheque" : "cheques"} pending`}</span>
        {" · "}
        <span className="tabular-nums">AED {formatMoney(Math.abs(uncleared))}</span> not yet cleared. Expected balance after clearing:{" "}
        <span className="font-semibold tabular-nums">AED {formatMoney(account.balance)}</span>.
      </p>
      <Link to="/finance/cheques" className="inline-flex min-h-11 items-center font-semibold underline md:min-h-9">View cheques</Link>
    </div>
  );
}

/** One account as one line of the list: who it is, how much of the money it holds, its balance and what can be done with it. */
export function AccountRow({ account, share, quiet, chequeCount, canEdit, canTransfer = canEdit, onEdit, onTransfer, onSwitch }: {
  account: FinAccount;
  /** Its percent of all the money held; null when it holds none. */
  share: number | null;
  /** No income, expense or transfer has touched it yet. */
  quiet: boolean;
  chequeCount: number;
  canEdit: boolean;
  canTransfer?: boolean;
  onEdit: () => void;
  onTransfer: () => void;
  onSwitch: () => void;
}) {
  const navigate = useNavigate();
  const Icon = account.kind === "Bank" ? Landmark : Wallet;
  const overdrawn = account.balance < 0;
  const kind = account.kind === "Cash" ? "Cash" : account.kind === "Custody" ? `Petty cash held by ${account.holderName ?? "staff"}` : "Bank account";
  return (
    <article aria-label={account.name} className={cx("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5 lg:grid-cols-[minmax(0,1fr)_11rem_5.75rem] xl:grid-cols-[minmax(0,1fr)_9rem_11rem_5.75rem]", !account.isActive && "bg-ink-50")}>
      <div className="col-span-full flex min-w-0 items-start gap-3 lg:col-span-1">
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <h4 className="break-words text-[15px] font-semibold text-ink-900">{account.name}</h4>
            {!account.isActive && <StatusBadge tone="neutral" variant="soft">Inactive</StatusBadge>}
            {overdrawn && account.isActive && <StatusBadge tone="danger">Overdrawn</StatusBadge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-ink-500">
            <span>{[kind, account.bankName].filter(Boolean).join(" · ")}</span>
            {account.accountNumber && <span>No. <span className="font-mono tabular-nums text-ink-800">{account.accountNumber}</span></span>}
            {account.iban && <Iban iban={account.iban} account={account.name} />}
            {account.openingBalance !== 0 && <span className="tabular-nums">Opened with AED {formatMoney(account.openingBalance)} on {formatDay(account.openingDate)}</span>}
            {quiet && <span>No transactions yet. Record your first expense or income.</span>}
          </div>
        </div>
      </div>
      <div className="hidden items-center gap-2 xl:flex">
        {share !== null && (
          <>
            <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
              <span className="block h-full rounded-full bg-brand-500" style={{ width: `${Math.max(share, 2)}%` }} />
            </span>
            <span className="w-11 text-right text-[13px] tabular-nums text-ink-600"><span className="sr-only">Share of money held </span>{formatShare(share)}</span>
          </>
        )}
      </div>
      <p className={cx("flex items-baseline gap-1.5 tabular-nums lg:justify-end", overdrawn ? "text-danger" : "text-ink-900")}>
        <span className="text-xs font-medium text-ink-500">AED</span>
        <Mark value={account.balance} className="font-display text-lg font-bold">{formatMoney(account.balance)}</Mark>
      </p>
      <div className="flex items-center justify-end gap-1">
        {canTransfer && account.isActive && (
          <button type="button" className={iconButton} onClick={onTransfer} aria-label={`Transfer from ${account.name}`} title="Transfer">
            <ArrowLeftRight aria-hidden="true" size={17} />
          </button>
        )}
        <RowMenu
          label={canEdit ? `More actions for ${account.name}` : `Activity of ${account.name}`}
          triggerClassName={iconButton}
          items={[
            { label: "Expenses paid from it", onSelect: () => navigate(`/finance/expenses?account=${account.id}&period=all`) },
            { label: "Income received into it", onSelect: () => navigate(`/finance/income?account=${account.id}&period=all`) },
            ...(canEdit
              ? [
                  { label: "Edit details", icon: Pencil, onSelect: onEdit },
                  { label: account.isActive ? "Deactivate account" : "Reactivate account", icon: Power, danger: account.isActive, onSelect: onSwitch },
                ]
              : []),
          ]}
        />
      </div>
      <ChequeNotice account={account} count={chequeCount} />
    </article>
  );
}
