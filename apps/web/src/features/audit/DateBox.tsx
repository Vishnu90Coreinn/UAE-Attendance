import { useEffect, useState } from "react";
import { Input } from "../../ui";

const toText = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

/** "7/12/2026" to "2026-12-07"; null when it is not a real date. */
export function parseDate(text: string): string | null {
  const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
  if (!parts) return null;
  const iso = `${parts[3]}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** A typed dd/mm/yyyy date. The browser's own picker follows its language, which here would show mm/dd/yyyy. */
export function DateBox({ label, value, onChange }: { label: string; value: string; onChange: (iso: string) => void }) {
  const [text, setText] = useState(toText(value));
  const [error, setError] = useState<string>();
  useEffect(() => { setText(toText(value)); setError(undefined); }, [value]);

  function commit() {
    const iso = text.trim() ? parseDate(text) : "";
    if (iso === null) return setError("Use dd/mm/yyyy.");
    setError(undefined);
    if (iso !== value) onChange(iso);
  }

  return (
    <Input label={label} placeholder="dd/mm/yyyy" inputMode="numeric" value={text} error={error}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
  );
}
