import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { listInvoiceClients, type InvoiceClient } from "../../api/invoices";
import { createLpo, getLpoFloors, updateLpo, type FloorSetup, type ItemType, type Layout, type Lpo, type LpoInput } from "../../api/progressClaims";
import { listProjects, type SiteProject } from "../../api/siteProgress";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, IconButton, Input, Select, notify } from "../../ui";
import { round2 } from "../invoices/invoiceMath";
import { errorMessage, fieldErrors } from "../invoices/invoiceUi";
import { areaOf } from "./claimMath";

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
    reviewer: "", isActive: null, itemTypes: [], openingQty1: 0, openingQty2: 0, firstNumber: 1, layouts: [], floors: [],
  };
}

function fromLpo(l: Lpo): LpoInput {
  return {
    projectId: l.projectId, clientId: l.clientId, lpoNumber: l.lpoNumber, lpoDate: l.lpoDate, sectionTitle: l.sectionTitle, scope: l.scope,
    lpoQty: l.lpoQty, rate: l.rate, stage1Label: l.stage1Label, stage1Percent: l.stage1Percent, stage2Label: l.stage2Label,
    defaultWidth: l.defaultWidth, defaultHeight: l.defaultHeight, reviewer: l.reviewer, isActive: l.isActive, itemTypes: l.itemTypes.map((t) => ({ ...t })),
    openingQty1: l.openingQty1, openingQty2: l.openingQty2, firstNumber: l.firstNumber,
    layouts: l.layouts.map((x) => ({ name: x.name, counts: { ...x.counts } })), floors: l.floors.map((f) => ({ ...f })),
  };
}

const num = (value: string): number | null => (value.trim() === "" || Number.isNaN(Number(value)) ? null : Number(value));
const qty = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Adds or changes an LPO: its contract, the claims made before the app, its shutter types and its floor layouts. */
export function LpoDialog({ open, lpo, onClose, onSaved }: LpoDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={lpo ? `Edit LPO ${lpo.lpoNumber}` : "Add LPO"} size="xl">
      <LpoForm lpo={lpo} onClose={onClose} onSaved={onSaved} />
    </Dialog>
  );
}

function Section({ title, hint, actions, children }: { title: string; hint?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-ink-900">{title}</h3>
          {hint && <p className="text-sm text-ink-600">{hint}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

function LpoForm({ lpo, onClose, onSaved }: Omit<LpoDialogProps, "open">) {
  const [form, setForm] = useState<LpoInput>(() => (lpo ? fromLpo(lpo) : blank()));
  const [projects, setProjects] = useState<SiteProject[]>([]);
  const [clients, setClients] = useState<InvoiceClient[]>([]);
  const [projectFloors, setProjectFloors] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [suffix, setSuffix] = useState("");
  const locked = lpo?.hasSubmittedClaims ?? false;
  const numbered = (lpo?.claimCount ?? 0) > 0;

  useEffect(() => {
    void listProjects().then(setProjects).catch(() => setProjects([]));
    void listInvoiceClients().then(setClients).catch(() => setClients([]));
    if (lpo) void getLpoFloors(lpo.id).then((f) => setProjectFloors([...f.approved.map((a) => a.floor), ...f.notApproved])).catch(() => setProjectFloors([]));
  }, [lpo]);

  const set = <K extends keyof LpoInput>(key: K, value: LpoInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setType = (index: number, patch: Partial<ItemType>) =>
    setForm((f) => ({ ...f, itemTypes: f.itemTypes.map((t, i) => (i === index ? { ...t, ...patch } : t)) }));
  const size = () => ({ width: form.defaultWidth ?? 2400, height: form.defaultHeight ?? 3300 });
  const addSeries = () =>
    setForm((f) => {
      const tail = suffix.trim().toUpperCase();
      const have = new Set(f.itemTypes.map((t) => t.code.toUpperCase()));
      const extra = Array.from({ length: 18 }, (_, i) => `CW${String(i + 1).padStart(2, "0")}${tail}`).filter((c) => !have.has(c)).map((code) => ({ code, ...size() }));
      return { ...f, itemTypes: [...f.itemTypes, ...extra] };
    });

  const setLayout = (index: number, patch: Partial<Layout>) =>
    setForm((f) => ({ ...f, layouts: f.layouts.map((l, i) => (i === index ? { ...l, ...patch } : l)) }));
  const setCount = (index: number, code: string, value: number) =>
    setForm((f) => ({ ...f, layouts: f.layouts.map((l, i) => (i === index ? { ...l, counts: { ...l.counts, [code]: value } } : l)) }));
  const addLayout = () =>
    setForm((f) => ({ ...f, layouts: [...f.layouts, { name: f.layouts.length === 0 ? "Typical" : `Layout ${f.layouts.length + 1}`, counts: {} }] }));
  const removeLayout = (index: number) =>
    setForm((f) => {
      const gone = f.layouts[index].name;
      return { ...f, layouts: f.layouts.filter((_, i) => i !== index), floors: f.floors.map((fl) => (fl.layout === gone ? { ...fl, layout: "" } : fl)) };
    });

  // Every floor of the project, plus any set up before that the latest report no longer lists.
  const floorNames = useMemo(() => {
    const names = [...projectFloors];
    for (const f of form.floors) if (!names.some((n) => n.toLowerCase() === f.floor.toLowerCase())) names.push(f.floor);
    return names;
  }, [projectFloors, form.floors]);
  const setupOf = (floor: string): FloorSetup =>
    form.floors.find((f) => f.floor.toLowerCase() === floor.toLowerCase()) ?? { floor, layout: "", alignedBefore: false, installedBefore: false };
  const setFloor = (floor: string, patch: Partial<FloorSetup>) =>
    setForm((f) => {
      const current = f.floors.find((x) => x.floor.toLowerCase() === floor.toLowerCase()) ?? { floor, layout: "", alignedBefore: false, installedBefore: false };
      return { ...f, floors: [...f.floors.filter((x) => x !== current), { ...current, ...patch }] };
    });

  const rate1 = form.rate != null && form.stage1Percent != null ? Math.round(form.rate * form.stage1Percent) / 100 : null;
  const rate2 = form.rate != null && rate1 != null ? round2(form.rate - rate1) : null;
  const openingAmount = rate1 != null && rate2 != null ? round2((form.openingQty1 ?? 0) * rate1 + (form.openingQty2 ?? 0) * rate2) : null;

  // The m² the floors marked "claimed before" add up to, to check against the paper certificates.
  const markedBefore = useMemo(() => {
    const area = new Map(form.itemTypes.map((t) => [t.code.toUpperCase(), areaOf(t.width, t.height)]));
    let aligned = 0, installed = 0;
    for (const f of form.floors) {
      const layout = f.layout ? form.layouts.find((l) => l.name === f.layout) : form.layouts[0];
      const m2 = Object.entries(layout?.counts ?? {}).reduce((sum, [code, n]) => sum + n * (area.get(code.toUpperCase()) ?? 0), 0);
      if (f.alignedBefore || f.installedBefore) aligned += m2;
      if (f.installedBefore) installed += m2;
    }
    return { aligned: round2(aligned), installed: round2(installed) };
  }, [form.floors, form.layouts, form.itemTypes]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const codes = new Set(form.itemTypes.map((t) => t.code.trim().toUpperCase()));
      const body: LpoInput = {
        ...form,
        isActive: lpo ? (form.isActive ?? true) : null,
        itemTypes: form.itemTypes.map((t) => ({ ...t, code: t.code.trim().toUpperCase() })),
        // Counts for types since removed are dropped rather than refused.
        layouts: form.layouts.map((l) => ({ name: l.name.trim(), counts: Object.fromEntries(Object.entries(l.counts).filter(([c, n]) => n > 0 && codes.has(c.toUpperCase()))) })),
        floors: form.floors.filter((f) => f.layout || f.alignedBefore || f.installedBefore),
      };
      const saved = lpo ? await updateLpo(lpo.id, body) : await createLpo(body);
      notify.success(lpo ? `LPO ${saved.lpoNumber} saved.` : `LPO ${saved.lpoNumber} added.`);
      onSaved(saved);
    } catch (error) {
      const fields = fieldErrors(error);
      setErrors(fields);
      notify.error(Object.values(fields)[0] ?? errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const layoutError = Object.entries(errors).find(([k]) => k.startsWith("layouts"))?.[1];
  const floorError = Object.entries(errors).find(([k]) => k.startsWith("floors"))?.[1];

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <Section title="Contract">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
        </div>
      </Section>

      <Section title="Quantity and rate">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input label="LPO quantity (m²)" type="number" inputMode="decimal" step="0.01" value={form.lpoQty ?? ""} onChange={(e) => set("lpoQty", num(e.target.value))} error={errors.lpoQty} />
          <Input label="Rate (AED per m², excl. VAT)" type="number" inputMode="decimal" step="0.01" value={form.rate ?? ""} disabled={locked} onChange={(e) => set("rate", num(e.target.value))} error={errors.rate}
            hint={locked ? "Fixed: it priced the claims already submitted." : undefined} />
          <Input label="First stage share (%)" type="number" inputMode="decimal" step="0.01" value={form.stage1Percent ?? ""} disabled={locked} onChange={(e) => set("stage1Percent", num(e.target.value))} error={errors.stage1Percent}
            hint={rate1 != null && rate2 != null ? `${rate1.toFixed(2)} + ${rate2.toFixed(2)} AED per m²` : undefined} />
          <TextField label="First stage" value={form.stage1Label} onChange={(e) => set("stage1Label", e.target.value)} error={errors.stage1Label} />
          <TextField label="Second stage" value={form.stage2Label} onChange={(e) => set("stage2Label", e.target.value)} error={errors.stage2Label} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Default width (mm)" type="number" inputMode="numeric" value={form.defaultWidth ?? ""} onChange={(e) => set("defaultWidth", num(e.target.value))} error={errors.defaultWidth} />
            <Input label="Default height (mm)" type="number" inputMode="numeric" value={form.defaultHeight ?? ""} onChange={(e) => set("defaultHeight", num(e.target.value))} error={errors.defaultHeight} />
          </div>
        </div>
      </Section>

      <Section title="Claims made before the app" hint="If earlier months were claimed on paper, enter what the client certified so the next claim carries on from it.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label={`${form.stage1Label || "First stage"}, certified (m²)`} type="number" inputMode="decimal" step="0.01" min={0} value={form.openingQty1 ?? ""} disabled={locked}
            onChange={(e) => set("openingQty1", num(e.target.value))} error={errors.openingQty1} />
          <Input label={`${form.stage2Label || "Second stage"}, certified (m²)`} type="number" inputMode="decimal" step="0.01" min={0} value={form.openingQty2 ?? ""} disabled={locked}
            onChange={(e) => set("openingQty2", num(e.target.value))} error={errors.openingQty2} />
          <Input label="First claim number here" type="number" inputMode="numeric" min={1} value={form.firstNumber ?? ""} disabled={numbered}
            onChange={(e) => set("firstNumber", num(e.target.value))} error={errors.firstNumber}
            hint={numbered ? "Fixed: claims are numbered already." : `The next claim is PI-${String(form.firstNumber ?? 1).padStart(5, "0")}.`} />
        </div>
        <p className="text-sm tabular-nums text-ink-600">
          {openingAmount != null && <>Counts as AED {qty(openingAmount)} already paid, excl. VAT. </>}
          {(markedBefore.aligned > 0 || markedBefore.installed > 0) && (
            <>
              Floors ticked below add up to {qty(markedBefore.aligned)} m² aligned and {qty(markedBefore.installed)} m² installed.{" "}
              {!locked && (markedBefore.aligned !== (form.openingQty1 ?? 0) || markedBefore.installed !== (form.openingQty2 ?? 0)) && (
                <button type="button" className="font-medium text-brand-700 hover:underline"
                  onClick={() => setForm((f) => ({ ...f, openingQty1: markedBefore.aligned, openingQty2: markedBefore.installed }))}>Use these</button>
              )}
            </>
          )}
        </p>
      </Section>

      <Section title={`Shutter types (${form.itemTypes.length})`}
        actions={
          <>
            <div className="w-28"><TextField label="Code suffix" hideLabel placeholder="Suffix, e.g. A" value={suffix} onChange={(e) => setSuffix(e.target.value.toUpperCase().slice(0, 4))} /></div>
            <Button variant="secondary" size="sm" icon={Plus} onClick={addSeries}>Add CW01–CW18{suffix.trim() ? suffix.trim() : ""}</Button>
            <Button variant="secondary" size="sm" icon={Plus} onClick={() => set("itemTypes", [...form.itemTypes, { code: "", ...size() }])}>Add type</Button>
          </>
        }>
        {errors.itemTypes && <p className="text-sm text-danger">{errors.itemTypes}</p>}
        {form.itemTypes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-ink-300 px-4 py-6 text-center text-sm text-ink-600">
            No shutter types yet. Add the standard CW01 to CW18; type a suffix first for a series like CW01A to CW18A.
          </p>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-ink-50 text-xs uppercase tracking-wide text-ink-600">
                <tr><th className="px-3 py-2 text-left">Code</th><th className="px-3 py-2 text-left">Width (mm)</th><th className="px-3 py-2 text-left">Height (mm)</th><th className="px-3 py-2 text-right">m² each</th><th className="w-12" /></tr>
              </thead>
              <tbody>
                {form.itemTypes.map((t, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="px-2 py-1"><TextField label={`Code ${i + 1}`} hideLabel value={t.code} onChange={(e) => setType(i, { code: e.target.value.toUpperCase() })} error={errors[`itemTypes[${i}].code`]} /></td>
                    <td className="px-2 py-1"><TextField label={`Width ${i + 1}`} hideLabel type="number" inputMode="numeric" value={t.width || ""} onChange={(e) => setType(i, { width: Number(e.target.value) })} error={errors[`itemTypes[${i}].width`]} /></td>
                    <td className="px-2 py-1"><TextField label={`Height ${i + 1}`} hideLabel type="number" inputMode="numeric" value={t.height || ""} onChange={(e) => setType(i, { height: Number(e.target.value) })} error={errors[`itemTypes[${i}].height`]} /></td>
                    <td className="px-3 py-1 text-right tabular-nums text-ink-600">{areaOf(t.width, t.height).toFixed(2)}</td>
                    <td className="px-1 py-1"><IconButton icon={Trash2} label={`Remove ${t.code || "type"}`} tone="danger" onClick={() => set("itemTypes", form.itemTypes.filter((_, j) => j !== i))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Floor layouts"
        hint="How many shutters of each type a kind of floor has. A claim then shows each floor's own types and marks a whole floor in one click. The first layout is used for any floor not given another."
        actions={<Button variant="secondary" size="sm" icon={Plus} onClick={addLayout} disabled={form.itemTypes.length === 0}>Add layout</Button>}>
        {layoutError && <p className="text-sm text-danger">{layoutError}</p>}
        {form.layouts.length > 0 && (
          <div className="max-h-96 overflow-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-ink-50 text-xs text-ink-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wide">Type</th>
                  {form.layouts.map((l, i) => (
                    <th key={i} className="min-w-40 px-2 py-1.5 text-left font-normal">
                      <div className="flex items-center gap-1">
                        <TextField label={`Layout ${i + 1} name`} hideLabel value={l.name} onChange={(e) => setLayout(i, { name: e.target.value })} />
                        <IconButton icon={Trash2} label={`Remove layout ${l.name}`} tone="danger" onClick={() => removeLayout(i)} />
                      </div>
                      {i === 0 && <span className="text-[11px] text-ink-500">Default for other floors</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {form.itemTypes.filter((t) => t.code.trim()).map((t) => (
                  <tr key={t.code} className="border-t border-line">
                    <th scope="row" className="px-3 py-1 text-left font-medium text-ink-800">{t.code}</th>
                    {form.layouts.map((l, i) => {
                      const value = l.counts[t.code] ?? 0;
                      return (
                        <td key={i} className="px-2 py-1">
                          <input type="number" min={0} max={999} inputMode="numeric" aria-label={`${l.name || `Layout ${i + 1}`} ${t.code}`}
                            value={value === 0 ? "" : value} placeholder="0" onFocus={(e) => e.target.select()}
                            onChange={(e) => setCount(i, t.code, Math.max(0, Math.min(999, Math.trunc(Number(e.target.value) || 0))))}
                            className={`h-9 w-16 rounded-md border text-center tabular-nums outline-none [appearance:textfield] focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200 [&::-webkit-inner-spin-button]:appearance-none ${value > 0 ? "border-brand-300 bg-brand-50 font-semibold text-brand-800" : "border-line placeholder:text-ink-300"}`} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="sticky bottom-0 border-t-2 border-ink-300 bg-ink-50 font-semibold tabular-nums text-ink-900">
                  <th scope="row" className="px-3 py-2 text-left">Per floor</th>
                  {form.layouts.map((l, i) => {
                    const units = form.itemTypes.reduce((s, t) => s + (l.counts[t.code] ?? 0), 0);
                    const m2 = form.itemTypes.reduce((s, t) => s + (l.counts[t.code] ?? 0) * areaOf(t.width, t.height), 0);
                    return <td key={i} className="px-3 py-2">{units} · {qty(m2)} m²</td>;
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Section>

      <Section title="Floors"
        hint={lpo ? "Give each floor its layout, and tick a stage when the paper claims already covered that whole floor." : "Save the LPO first; its project's floors are listed here then."}>
        {floorError && <p className="text-sm text-danger">{floorError}</p>}
        {lpo && floorNames.length > 0 && (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-ink-50 text-xs uppercase tracking-wide text-ink-600">
                <tr><th className="px-3 py-2 text-left">Floor</th><th className="px-3 py-2 text-left">Layout</th><th className="px-3 py-2 text-center">Aligned before</th><th className="px-3 py-2 text-center">Installed before</th></tr>
              </thead>
              <tbody>
                {floorNames.map((floor) => {
                  const f = setupOf(floor);
                  return (
                    <tr key={floor} className="border-t border-line">
                      <th scope="row" className="px-3 py-1 text-left font-medium text-ink-800">{floor}</th>
                      <td className="px-2 py-1">
                        <Select label={`Layout of ${floor}`} hideLabel value={f.layout} onChange={(e) => setFloor(floor, { layout: e.target.value })} disabled={form.layouts.length === 0}>
                          <option value="">{form.layouts[0] ? `${form.layouts[0].name} (default)` : "No layouts yet"}</option>
                          {form.layouts.slice(1).map((l) => <option key={l.name} value={l.name}>{l.name}</option>)}
                        </Select>
                      </td>
                      <td className="px-3 py-1 text-center">
                        <input type="checkbox" className="size-5 accent-brand-600" aria-label={`${floor} aligned before the app`} checked={f.alignedBefore || f.installedBefore} onChange={(e) => setFloor(floor, e.target.checked ? { alignedBefore: true } : { alignedBefore: false, installedBefore: false })} />
                      </td>
                      <td className="px-3 py-1 text-center">
                        <input type="checkbox" className="size-5 accent-brand-600" aria-label={`${floor} installed before the app`} checked={f.installedBefore} onChange={(e) => setFloor(floor, e.target.checked ? { alignedBefore: true, installedBefore: true } : { installedBefore: false })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Save} disabled={saving}>{saving ? "Saving…" : lpo ? "Save LPO" : "Add LPO"}</Button>
      </div>
    </form>
  );
}
