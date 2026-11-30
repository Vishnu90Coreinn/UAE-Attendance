import { useRef, useState, type KeyboardEvent } from "react";
import { Check, Plus } from "lucide-react";
import { createFinCategory, type FinCategory, type FinEntryKind } from "../../api/finance";
import { ApiError } from "../../api/client";
import { TextField } from "../../components/TextField";
import { Button } from "../../ui";

function message(error: unknown): string {
  if (error instanceof ApiError) return error.fieldErrors ? Object.values(error.fieldErrors).flat().join(" ") : error.message;
  return "Something went wrong. Please try again.";
}

/**
 * Adds a category from inside the entry form. It sits within that form, so it is not a form of its own:
 * Enter adds the category (and never saves the entry), Escape closes this and leaves the dialog open.
 */
export function NewCategory({ kind, onCreated }: { kind: FinEntryKind; onCreated: (category: FinCategory) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function close() {
    setOpen(false);
    setName("");
    setError(null);
  }

  async function add() {
    if (pending) return;
    if (!name.trim()) {
      setError("Enter the category name.");
      inputRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      const created = await createFinCategory(kind, name.trim());
      close();
      onCreated(created);
    } catch (failure) {
      setError(message(failure));
      inputRef.current?.focus();
    } finally {
      setPending(false);
    }
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void add();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline md:min-h-9">
        <Plus aria-hidden="true" size={14} /> New category
      </button>
    );
  }

  return (
    <div role="group" aria-label="New category" className="basis-full rounded-lg border border-line bg-ink-50 p-3">
      <TextField label="New category name" value={name} error={error ?? undefined} maxLength={80} autoFocus autoComplete="off" inputRef={inputRef} onChange={(e) => setName(e.target.value)} onKeyDown={keys} />
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={close} disabled={pending} aria-label="Cancel new category">
          Cancel
        </Button>
        <Button size="sm" icon={Check} onClick={() => void add()} disabled={pending}>
          Add category
        </Button>
      </div>
    </div>
  );
}
