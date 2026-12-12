import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { createDeductionType, updateDeductionType, type DeductionType } from "../../api/deductions";
import { ApiError } from "../../api/client";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { Button, cx, notify } from "../../ui";

/** Adding and retiring deduction types. Rarely needed, so it stays out of the page until asked for. */
export function DeductionTypesDialog({ types, onChanged, onClose, variant }: { types: DeductionType[]; onChanged: (type: DeductionType) => void; onClose: () => void; variant: "center" | "sheet" }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<DeductionType>, done: (type: DeductionType) => string) {
    setError(null);
    try {
      const type = await action();
      onChanged(type);
      notify.success(done(type));
      return true;
    } catch (reason) {
      setError(reason instanceof ApiError ? (reason.fieldErrors ? Object.values(reason.fieldErrors).flat().join(" ") : reason.message) : "Something went wrong. Please try again.");
      return false;
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    if (await run(() => createDeductionType(name.trim()), (t) => `"${t.name}" added.`)) setName("");
  }

  return (
    <Dialog open title="Deduction types" onClose={onClose} variant={variant}>
      <div className="mt-3 space-y-4">
        <ul className="flex flex-wrap gap-2">
          {types.map((type) => (
            <li key={type.id}>
              <button type="button" aria-pressed={type.isActive}
                onClick={() => void run(() => updateDeductionType(type.id, type.name, !type.isActive), (t) => `"${t.name}" ${t.isActive ? "is active again" : "is retired"}.`)}
                className={cx("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500", type.isActive ? "border-ink-700 bg-ink-100 text-ink-900" : "border-ink-300 bg-white text-ink-500 line-through")}>
                {type.name}
                <span className="text-xs no-underline">{type.isActive ? "(in use)" : "(retired)"}</span>
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={add} noValidate className="flex items-end gap-2">
          <div className="min-w-0 flex-1"><TextField label="New deduction type" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" /></div>
          <Button type="submit" icon={Plus} disabled={!name.trim()}>Add type</Button>
        </form>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end"><Button variant="secondary" onClick={onClose}>Close</Button></div>
      </div>
    </Dialog>
  );
}
