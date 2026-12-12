import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { installation } from "../../branding";
import { Download, ImagePlus, Loader2, Save, Trash2 } from "lucide-react";
import {
  getDocumentImage, getDocumentSettings, removeDocumentImage, updateDocumentSettings, uploadDocumentImage,
  type DocumentImageKind, type DocumentSettings, type DocumentSettingsInput,
} from "../../api/documentSettings";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { Button, Card, CardHeader, Textarea } from "../../ui";
import { trimLogo } from "./trimLogo";

const MAX_IMAGE_BYTES = 1024 * 1024;

type TextKey = Exclude<keyof DocumentSettingsInput, "nextInvoiceNumber">;
type Group = "company" | "hr" | "finance" | "bank" | "defaults";

const FIELDS: { key: TextKey; label: string; max: number; group: Group }[] = [
  { key: "companyName", label: "Letterhead company name", max: 120, group: "company" },
  { key: "companySubtitle", label: "Subtitle", max: 120, group: "company" },
  { key: "companyNameAr", label: "Company name (Arabic)", max: 160, group: "company" },
  { key: "address1", label: "Address line 1", max: 120, group: "company" },
  { key: "address2", label: "Address line 2", max: 120, group: "company" },
  { key: "trn", label: "Company TRN", max: 30, group: "company" },
  { key: "mobile", label: "HR mobile", max: 30, group: "hr" },
  { key: "email", label: "HR email", max: 120, group: "hr" },
  { key: "financeMobile", label: "Finance mobile", max: 30, group: "finance" },
  { key: "financeEmail", label: "Finance email", max: 120, group: "finance" },
  { key: "bankName", label: "Bank name", max: 80, group: "bank" },
  { key: "accountName", label: "Account name", max: 120, group: "bank" },
  { key: "accountNumber", label: "Account number", max: 40, group: "bank" },
  { key: "iban", label: "IBAN", max: 40, group: "bank" },
  { key: "defaultPaymentTerms", label: "Default payment terms", max: 40, group: "defaults" },
  { key: "signerName", label: "Letter signatory name", max: 80, group: "defaults" },
  { key: "signerTitle", label: "Letter signatory title", max: 80, group: "defaults" },
];

const IMAGES: { kind: DocumentImageKind; label: string; flag: "hasLogo" | "hasSeal" | "hasSignature"; hint: string }[] = [
  { kind: "logo", label: "Company logo", flag: "hasLogo", hint: "Shown across the application and on its documents. Blank borders are trimmed." },
  { kind: "seal", label: "Company seal", flag: "hasSeal", hint: "Printed on tax invoices and other company documents." },
  { kind: "signature", label: "Signature", flag: "hasSignature", hint: "Shown on letters and certificates." },
];

function toInput(s: DocumentSettings): DocumentSettingsInput {
  const { hasLogo: _l, hasSeal: _s, hasSignature: _g, ...rest } = s;
  void _l; void _s; void _g;
  return rest;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(file);
  });
}

/** The boxes and pictures only HR letters use, which a finance-only installation leaves out. */
const LETTER_FIELDS: TextKey[] = ["financeMobile", "financeEmail", "signerName", "signerTitle"];

/** Company identity, bank details and artwork used on invoices and letters. Shown to Managers and the Administrator. */
export function CompanyDocumentsCard({ readOnly = false }: { readOnly?: boolean }) {
  const [settings, setSettings] = useState<DocumentSettings | null>(null);
  const [values, setValues] = useState<DocumentSettingsInput | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bumped after each upload so a replaced picture is fetched again.
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getDocumentSettings()
      .then((s) => {
        if (cancelled) return;
        setSettings(s);
        setValues(toInput(s));
      })
      .catch((e) => !cancelled && setLoadError(e instanceof ApiError ? e.message : "Could not load the company document settings."));
    return () => {
      cancelled = true;
    };
  }, []);

  if (loadError) return <p role="alert" className="mt-8 text-sm text-danger">{loadError}</p>;
  if (!settings || !values) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    setSuccess(null);
    const found: Record<string, string> = {};
    if (values!.companyName.trim() === "") found.companyName = "This field is required.";
    for (const f of FIELDS) if (values![f.key].length > f.max) found[f.key] = `Must be ${f.max} characters or fewer.`;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    try {
      const updated = await updateDocumentSettings(values!);
      setSettings(updated);
      setValues(toInput(updated));
      setSuccess("Company document settings saved.");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([k, v]) => [k, v[0]])));
        setFailure("Please fix the highlighted fields.");
      } else setFailure(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function pickImage(kind: DocumentImageKind, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFailure(null);
    setSuccess(null);
    if (!["image/png", "image/jpeg"].includes(file.type)) return setFailure("Choose a PNG or JPEG picture.");
    if (file.size > MAX_IMAGE_BYTES) return setFailure("The picture must be 1 MB or smaller.");
    try {
      setSettings(await uploadDocumentImage(kind, await toBase64(kind === "logo" ? await trimLogo(file, MAX_IMAGE_BYTES) : file)));
      setRevision((n) => n + 1);
      setSuccess("Picture saved.");
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : "Could not save the picture.");
    }
  }

  async function removeImage(kind: DocumentImageKind) {
    setFailure(null);
    setSuccess(null);
    try {
      await removeDocumentImage(kind);
      setSettings(await getDocumentSettings());
      setSuccess("Picture removed.");
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : "Could not remove the picture.");
    }
  }

  const group = (name: Group) =>
    FIELDS.filter((f) => f.group === name && !(installation.financeOnly && LETTER_FIELDS.includes(f.key))).map((f) => (
      <TextField
        key={f.key} label={installation.financeOnly && name === "hr" ? f.label.replace("HR ", "Contact ") : f.label} value={values[f.key]} maxLength={f.max} error={errors[f.key]}
        {...(f.key === "companyNameAr" ? { dir: "rtl", lang: "ar" } : {})}
        onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
      />
    ));

  return (
    <section aria-labelledby="company-documents-title" className="mt-10">
      <Card>
        <CardHeader title="Company documents" description={installation.financeOnly ? "Used on tax invoices and vouchers." : "Used on tax invoices and HR letters."} />
        <form onSubmit={save} noValidate className="space-y-5 p-5">
          <fieldset disabled={readOnly} className="m-0 min-w-0 space-y-5 border-0 p-0">
          <h3 id="company-documents-title" className="sr-only">Company documents settings</h3>
          <div className="grid gap-4 sm:grid-cols-2">{group("company")}</div>
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-ink-900">{installation.financeOnly ? "Contacts on your documents" : "Contacts on HR documents (letters and certificates)"}</legend>
            <div className="grid gap-4 sm:grid-cols-2">{group("hr")}</div>
          </fieldset>
          {!installation.financeOnly && (
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-ink-900">Contacts on finance documents (invoices and vouchers)</legend>
              <div className="grid gap-4 sm:grid-cols-2">{group("finance")}</div>
              <p className="text-sm text-ink-600">A blank box uses the HR contact.</p>
            </fieldset>
          )}
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-ink-900">Bank details (printed on invoices)</legend>
            <div className="grid gap-4 sm:grid-cols-2">{group("bank")}</div>
          </fieldset>
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-ink-900">Defaults</legend>
            <div className="grid gap-4 sm:grid-cols-2">{group("defaults")}</div>
            <Textarea
              label="Default invoice notes" rows={2} maxLength={300} value={values.defaultInvoiceNotes}
              error={errors.defaultInvoiceNotes} onChange={(e) => setValues({ ...values, defaultInvoiceNotes: e.target.value })}
            />
            <TextField
              label="Next invoice number" type="number" inputMode="numeric" min={1} max={999999} value={values.nextInvoiceNumber ?? ""}
              error={errors.nextInvoiceNumber}
              hint={`The next one issued${installation.financeOnly ? "" : ", or kept for a progress claim,"} is INV-${String(values.nextInvoiceNumber || settings.nextInvoiceNumber).padStart(6, "0")}. Numbers already used are skipped.`}
              onChange={(e) => setValues({ ...values, nextInvoiceNumber: e.target.value === "" ? undefined : Math.trunc(Number(e.target.value)) })}
            />
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-ink-900">Pictures (PNG or JPEG, up to 1 MB)</legend>
            {IMAGES.filter((image) => !(installation.financeOnly && image.kind === "signature")).map((image) => (
              <ImageRow
                key={image.kind} kind={image.kind} revision={revision} label={image.label} hint={image.hint} present={settings[image.flag]}
                onPick={(e) => void pickImage(image.kind, e)} onRemove={() => void removeImage(image.kind)} readOnly={readOnly}
              />
            ))}
          </fieldset>

          {failure && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{failure}</p>}
          <div role="status" className="empty:hidden">
            {success && <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{success}</p>}
          </div>
          {!readOnly && (
            <div className="flex justify-end">
              <Button type="submit" icon={pending ? Loader2 : Save} disabled={pending} aria-busy={pending}>
                {pending ? "Saving..." : "Save company documents"}
              </Button>
            </div>
          )}
          </fieldset>
        </form>
      </Card>
    </section>
  );
}

/** The uploaded picture and a local address to preview it. Null until loaded, when none is set, or if it cannot be fetched. */
function usePicture(kind: DocumentImageKind, present: boolean, revision: number) {
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!present) return;
    let cancelled = false;
    let url: string | null = null;
    (async () => {
      try {
        const blob = await getDocumentImage(kind);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPicture({ blob, url });
      } catch {
        /* the row still says "Uploaded" and offers replace and remove */
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setPicture(null);
    };
  }, [kind, present, revision]);
  return picture;
}

function ImageRow({ kind, revision, label, hint, present, onPick, onRemove, readOnly }: { kind: DocumentImageKind; revision: number; label: string; hint: string; present: boolean; onPick: (e: ChangeEvent<HTMLInputElement>) => void; onRemove: () => void; readOnly?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const picture = usePicture(kind, present, revision);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
      <div className="flex min-w-0 items-center gap-3">
        {picture && <img src={picture.url} alt={`Uploaded ${label.toLowerCase()}`} className="size-16 shrink-0 rounded-md border border-line bg-white object-contain p-1" />}
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink-900">{label}</p>
          <p className="text-sm text-ink-600">{present ? "Uploaded." : "Not uploaded."} {hint}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {picture && (
          // A link, not a button: the surrounding fieldset is disabled for read-only users, who may still download.
          <a
            href={picture.url} aria-label={`Download ${label.toLowerCase()}`}
            download={`${label.toLowerCase().replace(/ /g, "-")}.${picture.blob.type === "image/jpeg" ? "jpg" : "png"}`}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-semibold text-ink-900 hover:bg-ink-50"
          >
            <Download aria-hidden="true" size={16} />
            Download
          </a>
        )}
        {!readOnly && <>
        <input ref={input} type="file" accept="image/png,image/jpeg" className="sr-only" aria-label={`Choose ${label.toLowerCase()} file`} onChange={onPick} tabIndex={-1} />
        <Button variant="secondary" size="sm" icon={ImagePlus} aria-label={`${present ? "Replace" : "Upload"} ${label.toLowerCase()}`} onClick={() => input.current?.click()}>
          {present ? "Replace" : "Upload"}
        </Button>
        {present && (
          <Button variant="ghost" size="sm" icon={Trash2} aria-label={`Remove ${label.toLowerCase()}`} onClick={onRemove}>
            Remove
          </Button>
        )}
        </>}
      </div>
    </div>
  );
}
