import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Clock, FileText, Loader2, Paperclip, Send, ShieldCheck, TriangleAlert } from "lucide-react";
import { ApiError } from "../../api/client";
import {
  approveFinYear, getFinYearAgreement, getFinYearApproval, getFinYearApprovalFile, recordFinYearPaperApproval, requestFinYearApproval,
  type FinYearApproval, type FinYearApprovalPartner,
} from "../../api/finance";
import { Dialog } from "../../components/Dialog";
import { SignaturePad } from "../../components/SignaturePad";
import { TextField } from "../../components/TextField";
import { Button, cx, notify } from "../../ui";
import { formatMoney } from "./financeFormat";

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

/** Opens a PDF or image in a new tab from a blob the API sent. */
function openBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The wording a partner confirms when approving. The printed agreement carries the full clauses. */
export const CONFIRMATION =
  "By approving, I confirm that I have reviewed these accounts and accept them. I agree to the full financial clearance and discharge of all other partners for this year, with no further claims, objections or demands against them for it, subject to the exceptions and laws stated in the agreement.";

interface PanelProps {
  year: number;
  /** A Manager who can send the year for approval and record paper approvals. */
  canManage: boolean;
  /** Whether the signed-in role holds the "Approve the year-end as a partner" right. Being linked to a partner is not enough without it. */
  mayApprove?: boolean;
  /** Called after anything changes, so the year's close button and blocker refresh. */
  onChanged: () => void;
}

/**
 * Before a year can be closed every active partner approves it. This shows where that stands: whether it was sent, who has approved
 * (in the app, or on paper recorded by a Manager), and lets a partner approve with their own password. The agreement can be printed
 * at any point for signing on paper.
 */
export function YearApprovalPanel({ year, canManage, mayApprove = true, onChanged }: PanelProps) {
  const [data, setData] = useState<FinYearApproval | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [approving, setApproving] = useState(false);
  const [paperFor, setPaperFor] = useState<FinYearApprovalPartner | null>(null);

  const load = useCallback(async () => {
    try {
      setData((await getFinYearApproval(year)) ?? null);
    } catch (e) {
      setError(failure(e));
    }
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  async function changed(next: FinYearApproval | undefined, message: string) {
    if (next) setData(next);
    notify.success(message);
    onChanged();
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await changed(await requestFinYearApproval(year), `${year} was sent to the partners for approval.`);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }

  async function open(action: () => Promise<Blob>) {
    setError(null);
    try {
      openBlob(await action());
    } catch (e) {
      setError(failure(e));
    }
  }

  if (!data || !data.required) return error ? <p role="alert" className="border-t border-line px-5 py-3 text-sm text-red-700">{error}</p> : null;

  const done = data.partners.filter((p) => p.status === "Approved").length;
  const total = data.partners.length;
  const strip =
    data.state === "Approved"
      ? { tone: "ok", icon: ShieldCheck, title: "Every partner has approved", text: `${done} of ${total} partners approved ${year}.` }
      : data.state === "Changed"
        ? { tone: "warn", icon: TriangleAlert, title: "The books changed after approval was requested", text: "The approvals no longer count. Send the year again so the partners see the new figures." }
        : data.state === "Waiting"
          ? { tone: "wait", icon: Clock, title: `Waiting for ${total - done} of ${total} partners`, text: `Sent ${data.requestedUtc ? day(data.requestedUtc) : ""}${data.requestedBy ? ` by ${data.requestedBy}` : ""}. The year can be closed once every partner has approved.` }
          : { tone: "wait", icon: Send, title: "Not sent to the partners yet", text: data.message ?? "Every partner approves the year before it is closed." };
  const tones = { ok: "border-emerald-200 bg-emerald-50 text-emerald-900", warn: "border-amber-300 bg-amber-50 text-amber-950", wait: "border-line bg-ink-50 text-ink-800" } as const;
  const StripIcon = strip.icon;
  const canSend = canManage && data.yearOver && !data.closed && data.state !== "Approved";

  return (
    <section aria-label={`Partner approval for ${year}`} className="border-t border-line px-5 py-4">
      <div className={cx("flex items-start gap-3 rounded-lg border px-3 py-2.5", tones[strip.tone as keyof typeof tones])}>
        <StripIcon aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
        <div className="min-w-0 text-sm">
          <p className="font-semibold">{strip.title}</p>
          <p>{strip.text}</p>
        </div>
      </div>

      {data.partners.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
          {data.partners.map((p) => (
            <li key={p.partnerId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
              {p.status === "Approved"
                ? <CheckCircle2 aria-hidden="true" size={18} className="shrink-0 text-emerald-700" />
                : <Clock aria-hidden="true" size={18} className="shrink-0 text-amber-700" />}
              <span className="min-w-32 font-medium text-ink-900">{p.name}</span>
              <span className="text-ink-700">
                {p.status === "Approved"
                  ? `Approved ${p.method === "Paper" ? "on paper" : "in the app"}${p.approvedUtc ? ` on ${day(p.approvedUtc)}` : ""}${p.method === "Paper" && p.recordedBy ? `, recorded by ${p.recordedBy}` : ""}`
                  : data.state === "None"
                    ? p.hasLogin ? "Not asked yet" : "Not asked yet. No login is linked, so a Manager records the signed paper."
                    : p.hasLogin ? "Waiting" : "Waiting. No login is linked, so record the signed paper."}
              </span>
              {p.note && <span className="text-ink-500">{p.note}</span>}
              <span className="ml-auto flex items-center gap-2">
                {p.hasFile && p.approvalId != null && (
                  <button type="button" className="inline-flex min-h-9 items-center gap-1 text-brand-700 hover:underline" onClick={() => void open(() => getFinYearApprovalFile(p.approvalId!))}>
                    <Paperclip aria-hidden="true" size={14} /> Signed paper
                  </button>
                )}
                {canManage && p.status === "Waiting" && data.state === "Waiting" && !data.closed && (
                  <Button variant="secondary" onClick={() => setPaperFor(p)}>Record signed paper</Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {data.canApprove && !mayApprove && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Your login is linked to a partner, but your role cannot approve the year-end yet. Ask an administrator to give your role “Approve the year-end as a partner”.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {data.canApprove && mayApprove && <Button icon={ShieldCheck} onClick={() => setApproving(true)}>Review and approve {year}</Button>}
        {canSend && (
          <Button variant={data.state === "None" ? "primary" : "secondary"} icon={busy ? Loader2 : Send} disabled={busy} onClick={() => void send()}>
            {data.state === "None" ? "Send to partners for approval" : "Send again (starts approvals over)"}
          </Button>
        )}
        <Button variant="secondary" icon={FileText} onClick={() => void open(() => getFinYearAgreement(year))}>Agreement (PDF)</Button>
      </div>

      {approving && (
        <ApproveDialog
          data={data}
          onClose={() => setApproving(false)}
          onApproved={(next) => { setApproving(false); void changed(next, `You approved ${year}.`); }}
        />
      )}
      {paperFor && (
        <PaperDialog
          year={year}
          partner={paperFor}
          onClose={() => setPaperFor(null)}
          onSaved={(next) => { setPaperFor(null); void changed(next, `${paperFor.name}'s signed paper was recorded.`); }}
        />
      )}
    </section>
  );
}

function ApproveDialog({ data, onClose, onApproved }: { data: FinYearApproval; onClose: () => void; onApproved: (next: FinYearApproval) => void }) {
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [signError, setSignError] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!agreed) return setError("Tick the box to confirm.");
    if (!signature) return setSignError("Sign in the box to approve.");
    if (!password) return setError("Enter your password to approve.");
    setPending(true);
    setError(undefined);
    try {
      onApproved(await approveFinYear(data.year, password, signature));
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors?.signature) setSignError(e.fieldErrors.signature.join(" "));
      else setError(e instanceof ApiError && e.fieldErrors?.password ? e.fieldErrors.password.join(" ") : failure(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open title={`Approve the ${data.year} accounts`} onClose={pending ? () => {} : onClose} initialFocusRef={ref} variant="center">
      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        <dl className="grid grid-cols-3 gap-3 rounded-lg bg-ink-50 px-3 py-3 text-sm">
          <div><dt className="text-ink-500">Income</dt><dd className="tabular-nums font-medium text-ink-900">AED {formatMoney(data.revenue ?? 0)}</dd></div>
          <div><dt className="text-ink-500">Expenses</dt><dd className="tabular-nums font-medium text-ink-900">AED {formatMoney(data.expenses ?? 0)}</dd></div>
          <div><dt className="text-ink-500">{(data.net ?? 0) >= 0 ? "Profit" : "Loss"}</dt><dd className="tabular-nums font-display font-semibold text-ink-900">AED {formatMoney(Math.abs(data.net ?? 0))}</dd></div>
        </dl>
        <p className="text-sm text-ink-700">Review the books before you approve. The agreement lists the full terms; open it with Agreement (PDF).</p>
        <label className="flex min-h-11 items-start gap-3 text-sm text-ink-900">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>{CONFIRMATION}</span>
        </label>
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-900">Your signature</p>
          <SignaturePad label="Signature box: draw your signature with a finger, pen or mouse" invalid={!!signError && !signature} disabled={pending}
            onChange={(png) => { setSignature(png); if (png) setSignError(null); }} />
          {signError ? <p role="alert" className="mt-1 text-sm text-red-700">{signError}</p> : <p className="mt-1 text-xs text-ink-600">It is printed beside your name on the agreement.</p>}
        </div>
        <TextField label="Your password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} inputRef={ref} autoComplete="current-password" error={error} />
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : <ShieldCheck aria-hidden="true" size={16} />} Approve {data.year}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function PaperDialog({ year, partner, onClose, onSaved }: { year: number; partner: FinYearApprovalPartner; onClose: () => void; onSaved: (next: FinYearApproval) => void }) {
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!note.trim() && !file) return setError("Add a note, or attach the signed paper.");
    setPending(true);
    setError(undefined);
    try {
      onSaved(await recordFinYearPaperApproval(year, { partnerId: partner.partnerId, note: note.trim(), file }));
    } catch (e) {
      setError(failure(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open title={`Record ${partner.name}'s signed paper`} onClose={pending ? () => {} : onClose} initialFocusRef={ref} variant="center">
      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        <p className="text-sm text-ink-700">Use this when the partner signed the printed agreement for {year} instead of approving in the app.</p>
        <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} inputRef={ref} maxLength={200} hint="For example: signed at the office on 3 January." autoComplete="off" />
        <div>
          <label htmlFor="paper-file" className="block text-sm font-medium text-ink-900">Scan or photo of the signed paper (optional)</label>
          <input id="paper-file" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block min-h-11 w-full text-sm" />
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : <CheckCircle2 aria-hidden="true" size={16} />} Record approval</Button>
        </div>
      </form>
    </Dialog>
  );
}
