import { useEffect, useRef, useState, type InputHTMLAttributes, type Ref } from "react";
import { CalendarDays } from "lucide-react";
import { formatDisplayDate } from "../utils/date";
import { cx } from "./cx";
import { parseDayFirst } from "./parseDayFirst";

export type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue"> & {
  /** yyyy-MM-dd, or empty. */
  value?: string;
  ref?: Ref<HTMLInputElement>;
};

/**
 * A date box that always reads day first, whatever the browser is set to. The visible box takes typing; a native date
 * input behind it keeps the value and supplies the calendar (and the phone's own picker), so `onChange` receives the
 * same yyyy-MM-dd event a plain date input would give.
 */
export function DateInput({ value = "", min, max, onChange, onBlur, onKeyDown, disabled, readOnly, className, name, ref, ...rest }: DateInputProps) {
  const native = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLInputElement | null>(null);
  /** What is being typed; null shows the value. */
  const [draft, setDraft] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  /** The last date sent from typing, so leaving the box does not send it a second time. */
  const sent = useRef<string | null>(null);

  const shown = draft ?? formatDisplayDate(value);
  const limit = unreadable
    ? "Type the date as day/month/year, for example 23/11/2026."
    : value && min && value < String(min)
      ? `Enter a date on or after ${formatDisplayDate(String(min))}.`
      : value && max && value > String(max)
        ? `Enter a date on or before ${formatDisplayDate(String(max))}.`
        : "";
  // Gives the browser's own form check the same answer a date input would.
  useEffect(() => text.current?.setCustomValidity(limit), [limit]);

  /** Puts a date into the native input, which raises onChange. Returns false if the owner did not take it. */
  function send(iso: string): boolean {
    const el = native.current!;
    sent.current = iso;
    if (el.value === iso) return true;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, iso);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return el.value === iso;
  }

  function finish() {
    if (draft === null) return;
    const iso = draft.trim() === "" ? "" : parseDayFirst(draft);
    if (iso !== null) {
      if (iso !== sent.current) send(iso);
      setDraft(null);
      setUnreadable(false);
    } else if (send("")) {
      // Keep what was typed, marked wrong, so it can be corrected.
      setUnreadable(true);
    } else {
      setDraft(null);
      setUnreadable(false);
    }
  }

  return (
    <span className="relative flex w-full items-center">
      <input
        {...rest}
        ref={(el) => {
          text.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        type="text"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        value={shown}
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={unreadable || rest["aria-invalid"] || undefined}
        className={cx(className, "w-full pr-11")}
        onFocus={(e) => {
          sent.current = null;
          e.target.select();
          rest.onFocus?.(e);
        }}
        onChange={(e) => {
          const typed = e.target.value;
          // Filled in without the box being used (autofill, say): there will be no leaving it to finish on.
          const inUse = document.activeElement === e.target;
          const iso = typed.trim() === "" ? "" : parseDayFirst(typed, !inUse);
          setDraft(inUse || iso === null ? typed : null);
          setUnreadable(false);
          if (iso !== null) send(iso);
        }}
        onBlur={(e) => {
          finish();
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish();
          onKeyDown?.(e);
        }}
      />
      <button
        type="button"
        aria-label="Show calendar"
        disabled={disabled || readOnly}
        onClick={() => {
          try {
            native.current?.showPicker();
          } catch {
            // No picker in this browser; typing still works.
          }
        }}
        className="absolute bottom-0 right-0 grid h-11 w-11 place-items-center rounded-lg text-ink-600 hover:text-ink-900 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-40 md:h-10"
      >
        <CalendarDays aria-hidden="true" size={18} />
      </button>
      {/* On a touch screen it covers the whole box, so a tap opens the phone's picker. `form` keeps it out of form checks. */}
      <input
        ref={native}
        type="date"
        name={name}
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => {
          // Emptied because the typed text is not a date: keep the text so it can be corrected.
          setDraft((d) => (d !== null && (e.target.value === "" || parseDayFirst(d, false) === e.target.value) ? d : null));
          setUnreadable(false);
          onChange?.(e);
        }}
        form="date-input-none"
        tabIndex={-1}
        aria-hidden="true"
        data-native-date
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0 pointer-coarse:pointer-events-auto"
      />
    </span>
  );
}
