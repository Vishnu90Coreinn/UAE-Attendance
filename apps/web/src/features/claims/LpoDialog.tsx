import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { listInvoiceClients, type InvoiceClient } from "../../api/invoices";
import { createLpo, getLpoFloors, updateLpo, type FloorSetup, type ItemType, type Lpo, type LpoInput } from "../../api/progressClaims";
import { listProjects, type SiteProject } from "../../api/siteProgress";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, IconButton, Input, Select, cx, notify } from "../../ui";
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
    reviewer: "", isActive: null, itemTypes: [], openingQty1: 0, openingQty2: 0, firstNumber: 1, floors: [],
    unit: "SQM", stage3Label: "", stage4Label: "", partRate1: null, partRate2: null, partRate3: null, partRate4: null,
  };
}

const SHUTTER_TEXT = {
  sectionTitle: "SLIDING DOOR SHUTTER", scope: "Installation of Sliding Door Shutter", stage1Label: "Alignment of outer frames",
  stage2Label: "Installation of shutters with glass", stage3Label: "", stage4Label: "",
};
const BALUSTRADE_TEXT = {
  sectionTitle: "BALUSTRADE", scope: "Installation of balustrade bracket with glass & top rail", stage1Label: "F Brackets",
  stage2Label: "Gasket", stage3Label: "Glass", stage4Label: "Top Rail",
};

function fromLpo(l: Lpo): LpoInput {
  return {
    projectId: l.projectId, clientId: l.clientId, lpoNumber: l.lpoNumber, lpoDate: l.lpoDate, sectionTitle: l.sectionTitle, scope: l.scope,
    lpoQty: l.lpoQty, rate: l.rate, stage1Label: l.stage1Label, stage1Percent: l.stage1Percent, stage2Label: l.stage2Label,
    defaultWidth: l.defaultWidth, defaultHeight: l.defaultHeight, reviewer: l.reviewer, isActive: l.isActive, itemTypes: l.itemTypes.map((t) => ({ ...t })),
    openingQty1: l.openingQty1, openingQty2: l.openingQty2, firstNumber: l.firstNumber,
    floors: l.floors.map((f) => ({ ...f })),
    unit: l.unit, stage3Label: l.stage3Label, stage4Label: l.stage4Label,
    partRate1: l.unit === "LM" ? l.rate1 : null, partRate2: l.unit === "LM" ? l.rate2 : null,
    partRate3: l.unit === "LM" && l.stage3Label ? l.rate3 : null, partRate4: l.unit === "LM" && l.stage4Label ? l.rate4 : null,
  };
}

const num = (value: string): number | null => (value.trim() === "" || Number.isNaN(Number(value)) ? null : Number(value));
const qty = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

/**
 * Adds or changes an LPO: how it is measured, its contract, the claims made before the app and, for shutters, the types and
 * how many of each a floor has. A running-metre LPO lists its priced parts instead.
 */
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
  const [seriesCount, setSeriesCount] = useState(26);
  const locked = lpo?.hasSubmittedClaims ?? false;
  const numbered = (lpo?.claimCount ?? 0) > 0;

  useEffect(() => {
    void listProjects().then(setProjects).catch(() => setProjects([]));
    void listInvoiceClients().then(setClients).catch(() => setClients([]));
    if (lpo) void getLpoFloors(lpo.id).then((f) => setProjectFloors([...f.approved.map((a) => a.floor), ...f.notApproved, ...(f.balustrade ?? []).map((b) => b.floor)])).catch(() => setProjectFloors([]));
  }, [lpo]);

  const set = <K extends keyof LpoInput>(key: K, value: LpoInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const lm = form.unit === "LM";
  /** Switching the measure swaps the wording that is still the other kind's default; anything typed stays. */
  const setUnit = (unit: LpoInput["unit"]) =>
    setForm((f) => {
      const from = unit === "LM" ? SHUTTER_TEXT : BALUSTRADE_TEXT;
      const to = unit === "LM" ? BALUSTRADE_TEXT : SHUTTER_TEXT;
      const next = { ...f, unit };
      for (const key of Object.keys(to) as (keyof typeof to)[]) if (f[key] === from[key]) next[key] = to[key];
      return next;
    });
  const parts = [
    { name: "stage1Label", rate: "partRate1" },
    { name: "stage2Label", rate: "partRate2" },
    { name: "stage3Label", rate: "partRate3" },
    { name: "stage4Label", rate: "partRate4" },
  ] as const;
  const metreRate = round2((form.partRate1 ?? 0) + (form.partRate2 ?? 0) + (form.stage3Label.trim() ? form.partRate3 ?? 0 : 0) + (form.stage4Label.trim() ? form.partRate4 ?? 0 : 0));
  const setType = (index: number, patch: Partial<ItemType>) =>
    setForm((f) => ({ ...f, itemTypes: f.itemTypes.map((t, i) => (i === index ? { ...t, ...patch } : t)) }));
  const size = () => ({ width: form.defaultWidth ?? 2400, height: form.defaultHeight ?? 3300 });
  const series = Math.max(1, Math.min(99, Math.trunc(seriesCount) || 1));
  const lastCode = `CW${String(series).padStart(2, "0")}`;
  /** Adds CW01 up to the chosen number, one of each per floor, skipping codes already listed. */
  const addSeries = () =>
    setForm((f) => {
      const have = new Set(f.itemTypes.map((t) => t.code.toUpperCase()));
      const extra = Array.from({ length: series }, (_, i) => `CW${String(i + 1).padStart(2, "0")}`).filter((c) => !have.has(c)).map((code) => ({ code, ...size(), perFloor: 1 }));
      return { ...f, itemTypes: [...f.itemTypes, ...extra] };
    });
  const perFloorUnits = form.itemTypes.reduce((sum, t) => sum + (t.perFloor || 0), 0);
  const perFloorM2 = form.itemTypes.reduce((sum, t) => sum + (t.perFloor || 0) * areaOf(t.width, t.height), 0);

  // Every floor of the project, plus any set up before that the latest report no longer lists.
  const floorNames = useMemo(() => {
    const names = [...projectFloors];
    for (const f of form.floors) if (!names.some((n) => n.toLowerCase() === f.floor.toLowerCase())) names.push(f.floor);
    return names;
  }, [projectFloors, form.floors]);
  const setupOf = (floor: string): FloorSetup =>
    form.floors.find((f) => f.floor.toLowerCase() === floor.toLowerCase()) ?? { floor, alignedBefore: false, installedBefore: false };
  const setFloor = (floor: string, patch: Partial<FloorSetup>) =>
    setForm((f) => {
      const current = f.floors.find((x) => x.floor.toLowerCase() === floor.toLowerCase()) ?? { floor, alignedBefore: false, installedBefore: false };
      return { ...f, floors: [...f.floors.filter((x) => x !== current), { ...current, ...patch }] };
    });

  const rate1 = form.rate != null && form.stage1Percent != null ? Math.round(form.rate * form.stage1Percent) / 100 : null;
  const rate2 = form.rate != null && rate1 != null ? round2(form.rate - rate1) : null;
  const openingAmount = rate1 != null && rate2 != null ? round2((form.openingQty1 ?? 0) * rate1 + (form.openingQty2 ?? 0) * rate2) : null;

  // The m² the floors marked "claimed before" add up to, to check against the paper certificates.
  const markedBefore = useMemo(() => {
    let aligned = 0, installed = 0;
    for (const f of form.floors) {
      // A floor with its own shutter total counts at the average size of a shutter on the LPO's usual floor.
      const m2 = f.shutters && perFloorUnits > 0 ? (f.shutters * perFloorM2) / perFloorUnits : perFloorM2;
      if (f.alignedBefore || f.installedBefore) aligned += m2;
      if (f.installedBefore) installed += m2;
    }
    return { aligned: round2(aligned), installed: round2(installed) };
  }, [form.floors, perFloorM2, perFloorUnits]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const body: LpoInput = {
        ...form,
        isActive: lpo ? (form.isActive ?? true) : null,
        itemTypes: form.itemTypes.map((t) => ({ ...t, code: t.code.trim().toUpperCase() })),
        floors: form.floors.filter((f) => f.alignedBefore || f.installedBefore),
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

  const floorError = Object.entries(errors).find(([k]) => k.startsWith("floors"))?.[1];

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <fieldset disabled={numbered}>
        <legend className="font-display text-sm font-semibold text-ink-900">Measured in</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {([["SQM", "Square metres (m²)", "Shutters by size, paid in two stages"], ["LM", "Running metres (LM)", "Balustrade, paid part by part"]] as const).map(([value, title, hint]) => (
            <label key={value} className={cx("flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm",
              form.unit === value ? "border-brand-600 bg-brand-50" : "border-line hover:bg-ink-50", numbered && "cursor-not-allowed opacity-70")}>
              <input type="radio" name="unit" value={value} checked={form.unit === value} onChange={() => setUnit(value)} className="mt-0.5 size-4 accent-brand-600" />
              <span><span className="block font-medium text-ink-900">{title}</span><span className="text-ink-600">{hint}</span></span>
            </label>
          ))}
        </div>
        {numbered && <p className="mt-1 text-xs text-ink-600">Fixed: claims already use this measure.</p>}
        {errors.unit && <p className="mt-1 text-sm text-danger">{errors.unit}</p>}
      </fieldset>

      <Section title="Contract">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField label="LPO number" value={form.lpoNumber} onChange={(e) => set("lpoNumber", e.target.value)} error={errors.lpoNumber} placeholder="AII-PO-000019513-1" />
          <TextField label="LPO date" type="date" value={form.lpoDate ?? ""} onChange={(e) => set("lpoDate", e.target.value || null)} error={errors.lpoDate} />
          <Select label="Client" value={form.clientId ?? ""} onChange={(e) => set("clientId", num(e.target.value))} error={errors.clientId} hint="The tax invoice is addressed to this client.">
            <option value="">Choose a client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select label="Site Progress project" value={form.projectId ?? ""} onChange={(e) => set("projectId", num(e.target.value))} error={errors.projectId} hint={lm ? "The apartments of this project's floors in Site Progress are what you claim." : "Floors are claimed once their WIR is approved here."}>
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

      {lm && (
        <Section title="Quantity and parts" hint="Each part has its own rate per running metre, and all of them are claimed together on a floor. Leave the third and fourth parts empty if the LPO has fewer.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input label="LPO quantity (LM)" type="number" inputMode="decimal" step="0.01" value={form.lpoQty ?? ""} onChange={(e) => set("lpoQty", num(e.target.value))} error={errors.lpoQty} />
          </div>
          <div className="space-y-3">
            {parts.map((p, i) => (
              <div key={p.name} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
                <TextField label={`Part ${i + 1}`} value={form[p.name]} onChange={(e) => set(p.name, e.target.value)} error={errors[p.name]} />
                <Input label={`Part ${i + 1} rate (AED per LM)`} type="number" inputMode="decimal" step="0.01" min={0} value={form[p.rate] ?? ""} disabled={locked}
                  onChange={(e) => set(p.rate, num(e.target.value))} error={errors[p.rate]} />
              </div>
            ))}
          </div>
          <p className="flex flex-wrap justify-between gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm tabular-nums text-ink-700">
            <span>Total <span className="font-semibold text-ink-900">AED {qty(metreRate)}</span> per LM, excl. VAT{locked ? " · fixed by the claims already submitted" : ""}</span>
            <span>LPO value <span className="font-semibold text-ink-900">AED {qty(round2((form.lpoQty ?? 0) * metreRate))}</span></span>
          </p>
        </Section>
      )}

      {!lm && <Section title="Quantity and rate">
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
      </Section>}

      <Section title="Claims made before the app" hint="If earlier months were claimed on paper, enter what the client certified so the next claim carries on from it.">
        {lm ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Certified before the app (LM)" type="number" inputMode="decimal" step="0.001" min={0} value={form.openingQty1 ?? ""} disabled={locked}
              onChange={(e) => set("openingQty1", num(e.target.value))} error={errors.openingQty1} hint="Running metres the client certified on paper, for all parts." />
            <Input label="First claim number here" type="number" inputMode="numeric" min={1} value={form.firstNumber ?? ""} disabled={numbered}
              onChange={(e) => set("firstNumber", num(e.target.value))} error={errors.firstNumber}
              hint={numbered ? "Fixed: claims are numbered already." : `The next claim is PI-${String(form.firstNumber ?? 1).padStart(5, "0")}.`} />
          </div>
        ) : <div className="grid gap-4 sm:grid-cols-3">
          <Input label={`${form.stage1Label || "First stage"}, certified (m²)`} type="number" inputMode="decimal" step="0.01" min={0} value={form.openingQty1 ?? ""} disabled={locked}
            onChange={(e) => set("openingQty1", num(e.target.value))} error={errors.openingQty1} />
          <Input label={`${form.stage2Label || "Second stage"}, certified (m²)`} type="number" inputMode="decimal" step="0.01" min={0} value={form.openingQty2 ?? ""} disabled={locked}
            onChange={(e) => set("openingQty2", num(e.target.value))} error={errors.openingQty2} />
          <Input label="First claim number here" type="number" inputMode="numeric" min={1} value={form.firstNumber ?? ""} disabled={numbered}
            onChange={(e) => set("firstNumber", num(e.target.value))} error={errors.firstNumber}
            hint={numbered ? "Fixed: claims are numbered already." : `The next claim is PI-${String(form.firstNumber ?? 1).padStart(5, "0")}.`} />
        </div>}
        {!lm && <p className="text-sm tabular-nums text-ink-600">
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
        </p>}
      </Section>

      {lm && (
        <Section title="Floors claimed before the app"
          hint={lpo ? "Tick the floors the paper claims already covered, so they aren't offered again. Floors come from the apartments in Site Progress." : "Save the LPO first; the floors with apartments are listed here then."}>
          {floorError && <p className="text-sm text-danger">{floorError}</p>}
          {lpo && floorNames.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-3">
              {floorNames.map((floor) => {
                const f = setupOf(floor);
                const claimed = f.alignedBefore || f.installedBefore;
                return (
                  <li key={floor}>
                    <label className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-2.5 text-sm", claimed ? "border-brand-600 bg-brand-50" : "border-line hover:bg-ink-50")}>
                      <input type="checkbox" className="size-5 accent-brand-600" checked={claimed}
                        onChange={(e) => setFloor(floor, e.target.checked ? { alignedBefore: true, installedBefore: true } : { alignedBefore: false, installedBefore: false })} />
                      <span className="font-medium text-ink-900">{floor}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}

      {!lm && <><Section title={`Shutter types (${form.itemTypes.length})`}
        actions={
          <>
            <div className="w-20">
              <TextField label="How many types" hideLabel type="number" inputMode="numeric" min={1} max={99} value={seriesCount || ""}
                onChange={(e) => setSeriesCount(Number(e.target.value))} onFocus={(e) => e.target.select()} />
            </div>
            <Button variant="secondary" size="sm" icon={Plus} onClick={addSeries}>Add CW01–{lastCode}</Button>
            <Button variant="secondary" size="sm" icon={Plus} onClick={() => set("itemTypes", [...form.itemTypes, { code: "", ...size(), perFloor: 1 }])}>Add type</Button>
          </>
        }>
        {errors.itemTypes && <p className="text-sm text-danger">{errors.itemTypes}</p>}
        {form.itemTypes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-ink-300 px-4 py-6 text-center text-sm text-ink-600">
            No shutter types yet. Set how many there are, then add CW01 to {lastCode}. Each floor gets one of each; change the count where a floor has more.
          </p>
        ) : (
          <div className="max-h-72 overflow-auto rounded-lg border border-line">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="sticky top-0 z-10 bg-ink-50 text-xs uppercase tracking-wide text-ink-600">
                <tr><th className="px-3 py-2 text-left">Code</th><th className="px-3 py-2 text-left">Width (mm)</th><th className="px-3 py-2 text-left">Height (mm)</th><th className="px-3 py-2 text-left">Per floor</th><th className="px-3 py-2 text-right">m² each</th><th className="w-12" /></tr>
              </thead>
              <tbody>
                {form.itemTypes.map((t, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="px-2 py-1"><TextField label={`Code ${i + 1}`} hideLabel value={t.code} onChange={(e) => setType(i, { code: e.target.value.toUpperCase() })} error={errors[`itemTypes[${i}].code`]} /></td>
                    <td className="px-2 py-1"><TextField label={`Width ${i + 1}`} hideLabel type="number" inputMode="numeric" value={t.width || ""} onChange={(e) => setType(i, { width: Number(e.target.value) })} error={errors[`itemTypes[${i}].width`]} /></td>
                    <td className="px-2 py-1"><TextField label={`Height ${i + 1}`} hideLabel type="number" inputMode="numeric" value={t.height || ""} onChange={(e) => setType(i, { height: Number(e.target.value) })} error={errors[`itemTypes[${i}].height`]} /></td>
                    <td className="w-24 px-2 py-1"><TextField label={`Per floor ${t.code || i + 1}`} hideLabel type="number" inputMode="numeric" min={1} max={999} value={t.perFloor || ""}
                      onFocus={(e) => e.target.select()} onChange={(e) => setType(i, { perFloor: Math.max(0, Math.min(999, Math.trunc(Number(e.target.value) || 0))) })} error={errors[`itemTypes[${i}].perFloor`]} /></td>
                    <td className="px-3 py-1 text-right tabular-nums text-ink-600">{areaOf(t.width, t.height).toFixed(2)}</td>
                    <td className="px-1 py-1"><IconButton icon={Trash2} label={`Remove ${t.code || "type"}`} tone="danger" onClick={() => set("itemTypes", form.itemTypes.filter((_, j) => j !== i))} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="sticky bottom-0 border-t-2 border-ink-300 bg-ink-50 font-semibold tabular-nums text-ink-900">
                  <th scope="row" colSpan={3} className="px-3 py-2 text-left">Each floor</th>
                  <td className="px-3 py-2">{perFloorUnits}</td>
                  <td className="px-3 py-2 text-right">{qty(perFloorM2)} m²</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Section>

      <Section title="Floors"
        hint={lpo ? "Tick a stage when the paper claims already covered that whole floor. If the floor has a different number of shutters from the usual floor, enter it." : "Save the LPO first; its project's floors are listed here then."}>
        {floorError && <p className="text-sm text-danger">{floorError}</p>}
        {lpo && floorNames.length > 0 && (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-ink-50 text-xs uppercase tracking-wide text-ink-600">
                <tr><th className="px-3 py-2 text-left">Floor</th><th className="px-3 py-2 text-center">Aligned before</th><th className="px-3 py-2 text-center">Installed before</th><th className="px-3 py-2 text-center">Shutters</th></tr>
              </thead>
              <tbody>
                {floorNames.map((floor) => {
                  const f = setupOf(floor);
                  return (
                    <tr key={floor} className="border-t border-line">
                      <th scope="row" className="px-3 py-1 text-left font-medium text-ink-800">{floor}</th>
                      <td className="px-3 py-1 text-center">
                        <input type="checkbox" className="size-5 accent-brand-600" aria-label={`${floor} aligned before the app`} checked={f.alignedBefore || f.installedBefore} onChange={(e) => setFloor(floor, e.target.checked ? { alignedBefore: true } : { alignedBefore: false, installedBefore: false })} />
                      </td>
                      <td className="px-3 py-1 text-center">
                        <input type="checkbox" className="size-5 accent-brand-600" aria-label={`${floor} installed before the app`} checked={f.installedBefore} onChange={(e) => setFloor(floor, e.target.checked ? { alignedBefore: true, installedBefore: true } : { installedBefore: false })} />
                      </td>
                      <td className="w-24 px-2 py-1">
                        {(f.alignedBefore || f.installedBefore) && (
                          <TextField label={`Shutters on ${floor}`} hideLabel type="number" inputMode="numeric" min={1} max={9999} placeholder={String(perFloorUnits)}
                            value={f.shutters ?? ""} onFocus={(e) => e.target.select()}
                            onChange={(e) => setFloor(floor, { shutters: Number(e.target.value) > 0 ? Math.min(9999, Math.trunc(Number(e.target.value))) : undefined })}
                            error={errors[`floors[${form.floors.indexOf(f)}].shutters`]} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section></>}

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" icon={Save} disabled={saving}>{saving ? "Saving…" : lpo ? "Save LPO" : "Add LPO"}</Button>
      </div>
    </form>
  );
}
