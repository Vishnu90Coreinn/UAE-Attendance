import { useEffect, useState, type FormEvent } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { listInvoiceClients, type InvoiceClient } from "../../api/invoices";
import { createLpo, updateLpo, type ItemType, type Lpo, type LpoInput } from "../../api/progressClaims";
import { listProjects, type SiteProject } from "../../api/siteProgress";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, IconButton, Input, Select, notify } from "../../ui";
import { errorMessage, fieldErrors } from "../invoices/invoiceUi";

interface LpoDialogProps {
  open: boolean;
  /** The LPO to change; null to add one. */
  lpo: Lpo | null;
  onClose: () => void;
  onSaved: (lpo: Lpo) => void;
}

/** The One By Binghatti terms, so a new LPO starts from the contract the company works to. */
function blank(): LpoInput {
  return {
    projectId: null, clientId: null, lpoNumber: "", lpoDate: null, sectionTitle: "SLIDING DOOR SHUTTER",
    scope: "Installation of Sliding Door Shutter", lpoQty: null, rate: null, stage1Label: "Alignment of outer frames",
    stage1Percent: 15, stage2Label: "Installation of shutters with glass", defaultWidth: 2400, defaultHeight: 3300,
    reviewer: "", isActive: null, itemTypes: [],
  };
}

function fromLpo(l: Lpo): LpoInput {
  return {
    projectId: l.projectId, clientId: l.clientId, lpoNumber: l.lpoNumber, lpoDate: l.lpoDate, sectionTitle: l.sectionTitle, scope: l.scope,
    lpoQty: l.lpoQty, rate: l.rate, stage1Label: l.stage1Label, stage1Percent: l.stage1Percent, stage2Label: l.stage2Label,
    defaultWidth: l.defaultWidth, defaultHeight: l.defaultHeight, reviewer: l.reviewer, isActive: l.isActive, itemTypes: l.itemTypes.map((t) => ({ ...t })),
  };
}

const num = (value: string): number | null => (value.trim() === "" || Number.isNaN(Number(value)) ? null : Number(value));

/** Adds or changes an LPO: its project, client, quantity, rate, stage split and shutter types. */
export function LpoDialog({ open, lpo, onClose, onSaved }: LpoDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={lpo ? `Edit LPO ${lpo.lpoNumber}` : "Add LPO"} size="wide">
      <LpoForm lpo={lpo} onClose={onClose} onSaved={onSaved} />
    </Dialog>
  );
}

function LpoForm({ lpo, onClose, onSaved }: Omit<LpoDialogProps, "open">) {
  const [form, setForm] = useState<LpoInput>(() => (lpo ? fromLpo(lpo) : blank()));
  const [projects, setProjects] = useState<SiteProject[]>([]);
  const [clients, setClients] = useState<InvoiceClient[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const locked = lpo?.hasSubmittedClaims ?? false;

  useEffect(() => {
    void listProjects().then(setProjects).catch(() => setProjects([]));
    void listInvoiceClients().then(setClients).catch(() => setClients([]));
  }, []);

  const set = <K extends keyof LpoInput>(key: K, value: LpoInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setType = (index: number, patch: Partial<ItemType>) =>
    setForm((f) => ({ ...f, itemTypes: f.itemTypes.map((t, i) => (i === index ? { ...t, ...patch } : t)) }));
  const size = () => ({ width: form.defaultWidth ?? 2400, height: form.defaultHeight ?? 3300 });
  const addStandard = () =>
    setForm((f) => {
      const have = new Set(f.itemTypes.map((t) => t.code.toUpperCase()));
      const extra = Array.from({ length: 18 }, (_, i) => `CW${String(i + 1).padStart(2, "0")}`).filter((c) => !have.has(c)).map((code) => ({ code, ...size() }));
      return { ...f, itemTypes: [...f.itemTypes, ...extra] };
    });

  const rate1 = form.rate != null && form.stage1Percent != null ? Math.round(form.rate * form.stage1Percent) / 100 : null;

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const body = { ...form, isActive: lpo ? (form.isActive ?? true) : null, itemTypes: form.itemTypes.map((t) => ({ ...t, code: t.code.trim().toUpperCase() })) };
      const saved = lpo ? await updateLpo(lpo.id, body) : await createLpo(body);
      notify.success(lpo ? `LPO ${saved.lpoNumber} saved.` : `LPO ${saved.lpoNumber} added.`);
      onSaved(saved);
    } catch (error) {
      const fields = fieldErrors(error);
      setErrors(fields);
      if (Object.keys(fields).length === 0) notify.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">Contract</legend>
        <TextField label="LPO number" value={form.lpoNumber} onChange={(e) => set("lpoNumber", e.target.value)} error={errors.lpoNumber} placeholder="AII-PO-000019513-1" />
        <TextField label="LPO date" type="date" value={form.lpoDate ?? ""} onChange={(e) => set("lpoDate", e.target.value || null)} error={errors.lpoDate} />
        <Select label="Client" value={form.clientId ?? ""} onChange={(e) => set("clientId", num(e.target.value))} error={errors.clientId} hint="The tax invoice is addressed to this client.">
          <option value="">Choose a client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select label="Site Progress project" value={form.projectId ?? ""} onChange={(e) => set("projectId", num(e.target.value))} error={errors.projectId} hint="Floors are claimed once their WIR is approved here.">
          <option value="">Choose a project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <TextField label="Section title" value={form.sectionTitle} onChange={(e) => set("sectionTitle", e.target.value)} error={errors.sectionTitle} />
        <TextField label="Scope" value={form.scope} onChange={(e) => set("scope", e.target.value)} error={errors.scope} hint="Printed as the tax invoice line." />
        <TextField label="Reviewer on the client's side" value={form.reviewer} onChange={(e) => set("reviewer", e.target.value)} error={errors.reviewer} placeholder="Binghatti Project manager / Site team" />
        {lpo && (
          <Select label="Status" value={form.isActive === false ? "closed" : "open"} onChange={(e) => set("isActive", e.target.value === "open")}>
            <option value="open">Open: new claims can be started</option>
            <option value="closed">Closed</option>
          </Select>
        )}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">Quantity and rate</legend>
        <Input label="LPO quantity (m²)" type="number" inputMode="decimal" step="0.01" value={form.lpoQty ?? ""} onChange={(e) => set("lpoQty", num(e.target.value))} error={errors.lpoQty} />
        <Input label="Rate (AED per m², excl. VAT)" type="number" inputMode="decimal" step="0.01" value={form.rate ?? ""} disabled={locked} onChange={(e) => set("rate", num(e.target.value))} error={errors.rate}
          hint={locked ? "Fixed: it priced the claims already submitted." : undefined} />
        <TextField label="First stage" value={form.stage1Label} onChange={(e) => set("stage1Label", e.target.value)} error={errors.stage1Label} />
        <Input label="First stage share (%)" type="number" inputMode="decimal" step="0.01" value={form.stage1Percent ?? ""} disabled={locked} onChange={(e) => set("stage1Percent", num(e.target.value))} error={errors.stage1Percent}
          hint={rate1 != null && form.rate != null ? `${rate1.toFixed(2)} + ${(form.rate - rate1).toFixed(2)} AED per m²` : undefined} />
        <TextField label="Second stage" value={form.stage2Label} onChange={(e) => set("stage2Label", e.target.value)} error={errors.stage2Label} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Default width (mm)" type="number" inputMode="numeric" value={form.defaultWidth ?? ""} onChange={(e) => set("defaultWidth", num(e.target.value))} error={errors.defaultWidth} />
          <Input label="Default height (mm)" type="number" inputMode="numeric" value={form.defaultHeight ?? ""} onChange={(e) => set("defaultHeight", num(e.target.value))} error={errors.defaultHeight} />
        </div>
      </fieldset>

      <fieldset>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-ink-500">Shutter types ({form.itemTypes.length})</legend>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" icon={Plus} onClick={addStandard}>Add CW01 to CW18</Button>
            <Button variant="secondary" size="sm" icon={Plus} onClick={() => set("itemTypes", [...form.itemTypes, { code: "", ...size() }])}>Add type</Button>
          </div>
        </div>
        {errors.itemTypes && <p className="mb-2 text-sm text-danger">{errors.itemTypes}</p>}
        {form.itemTypes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-ink-300 px-4 py-6 text-center text-sm text-ink-600">
            No shutter types yet. Add the standard CW01 to CW18, then change any size that differs.
          </p>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-50 text-xs uppercase tracking-wide text-ink-600">
                <tr><th className="px-3 py-2 text-left">Code</th><th className="px-3 py-2 text-left">Width (mm)</th><th className="px-3 py-2 text-left">Height (mm)</th><th className="px-3 py-2 text-right">m² each</th><th className="w-12" /></tr>
              </thead>
              <tbody>
                {form.itemTypes.map((t, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="px-2 py-1"><TextField label={`Code ${i + 1}`} hideLabel value={t.code} onChange={(e) => setType(i, { code: e.target.value.toUpperCase() })} error={errors[`itemTypes[${i}].code`]} /></td>
                    <td className="px-2 py-1"><TextField label={`Width ${i + 1}`} hideLabel type="number" inputMode="numeric" value={t.width || ""} onChange={(e) => setType(i, { width: Number(e.target.value) })} error={errors[`itemTypes[${i}].width`]} /></td>
                    <td className="px-2 py-1"><TextField label={`Height ${i + 1}`} hideLabel type="number" inputMode="numeric" value={t.height || ""} onChange={(e) => setType(i, { height: Number(e.target.value) })} error={errors[`itemTypes[${i}].height`]} /></td>
                    <td className="px-3 py-1 text-right tabular-nums text-ink-600">{((t.width * t.height) / 1e6).toFixed(2)}</td>
                    <td className="px-1 py-1"><IconButton icon={Trash2} label={`Remove ${t.code || "type"}`} tone="danger" onClick={() => set("itemTypes", form.itemTypes.filter((_, j) => j !== i))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </fieldset>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Save} disabled={saving}>{saving ? "Saving…" : lpo ? "Save LPO" : "Add LPO"}</Button>
      </div>
    </form>
  );
}
