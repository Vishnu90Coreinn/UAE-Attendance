import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, FileDown, FileSpreadsheet, FileText, FileType2, Loader2, type LucideIcon } from "lucide-react";
import { Dialog } from "../components/Dialog";
import { useIsDesktop } from "../utils/useIsDesktop";
import { cx } from "./cx";
import { notify } from "./notify";

export type ExportFormat = "excel" | "pdf" | "csv";

const FORMATS: Record<ExportFormat, { label: string; hint: string; icon: LucideIcon; tone: string }> = {
  excel: { label: "Excel", hint: "To edit, filter or add up", icon: FileSpreadsheet, tone: "bg-green-50 text-green-700" },
  pdf: { label: "PDF", hint: "To print, or send to a client or bank", icon: FileType2, tone: "bg-red-50 text-red-700" },
  csv: { label: "CSV", hint: "For other software, such as Daftra", icon: FileText, tone: "bg-ink-100 text-ink-600" },
};
const ORDER: ExportFormat[] = ["excel", "pdf", "csv"];

/** The file format the finance downloads use for a choice: Excel files are .xlsx. */
export function fileFormat(format: ExportFormat): "xlsx" | "pdf" | "csv" {
  return format === "excel" ? "xlsx" : format;
}

interface ExportMenuProps {
  /** What is exported, in sentence case, for example "Trial balance". Names the menu and the confirmation. */
  what: string;
  /** Makes and saves the file. Return false (or throw) when it failed: the menu then stays open and nothing is confirmed. */
  onExport: (format: ExportFormat) => Promise<boolean | void> | boolean | void;
  /** The formats this screen offers; always shown Excel, PDF, CSV in that order. */
  formats?: ExportFormat[];
  disabled?: boolean;
  /** Why the formats cannot be chosen yet, for example unsaved changes; shown in the menu. */
  unavailableReason?: string;
  /** Leave the confirmation to the screen, which already says it in its own words. */
  quiet?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/**
 * The one way to export a screen: an "Export" button whose menu says what each format is for, keeps a spinner on the
 * chosen one until the file is ready, then confirms. On a phone the same choices slide up from the bottom.
 */
export function ExportMenu({ what, onExport, formats = ORDER, disabled, unavailableReason, quiet, size = "md", className }: ExportMenuProps) {
  const desktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [position, setPosition] = useState<{ top: number; right: number } | null>(null);
  const shown = ORDER.filter((f) => formats.includes(f));

  function close() {
    setOpen(false);
    setPosition(null);
    buttonRef.current?.focus();
  }

  async function choose(format: ExportFormat) {
    if (busy) return;
    setBusy(format);
    try {
      if ((await onExport(format)) === false) return;
      if (!quiet) notify.success(`${what} downloaded as ${FORMATS[format].label}.`);
      close();
    } catch {
      // The screen has said what went wrong; the menu stays open to try again.
    } finally {
      setBusy(null);
    }
  }

  useLayoutEffect(() => {
    if (!open || !desktop) return;
    function place() {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const height = menuRef.current?.offsetHeight ?? 0;
      const below = rect.bottom + 6;
      const top = below + height > window.innerHeight && rect.top - 6 - height > 0 ? rect.top - 6 - height : below;
      setPosition({ top, right: Math.max(8, window.innerWidth - rect.right) });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, desktop]);

  useEffect(() => {
    if (!open || !desktop) return;
    function onPointer(event: MouseEvent) {
      const target = event.target as Node;
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target) && !busy) {
        setOpen(false);
        setPosition(null);
      }
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open, desktop, busy]);

  useEffect(() => {
    if (open && desktop && position) menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    // Focus once, when the menu first has a position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, position === null]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape" && !busy) {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[event.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length]?.focus();
  }

  const items = shown.map((f, i) => {
    const { label, hint, icon: Icon, tone } = FORMATS[f];
    return (
      <div key={f}>
        {f === "csv" && i > 0 && <div aria-hidden="true" className="mx-3 my-1 h-px bg-line" />}
        <button
          type="button"
          role="menuitem"
          disabled={!!unavailableReason || (busy !== null && busy !== f)}
          aria-busy={busy === f}
          aria-label={label}
          aria-describedby={`${menuId}-${f}`}
          onClick={() => void choose(f)}
          className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-ink-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        >
          <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-lg", tone)}><Icon aria-hidden="true" size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink-900">{label}</span>
            <span id={`${menuId}-${f}`} className="block text-[13px] text-ink-600">{busy === f ? "Preparing the file..." : hint}</span>
          </span>
          {busy === f && <Loader2 aria-hidden="true" size={16} className="shrink-0 animate-spin text-ink-500" />}
        </button>
      </div>
    );
  });
  const reason = unavailableReason && <p className="px-3 pb-2 pt-1 text-[13px] text-amber-800">{unavailableReason}</p>;

  return (
    <div className={cx("relative inline-block", className)} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Export ${what.toLowerCase()}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => (open ? !busy && close() : setOpen(true))}
        className={cx(
          "inline-flex items-center justify-center gap-2 rounded-lg border border-ink-300 bg-white font-medium text-ink-800 transition-colors hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60",
          size === "sm" ? "min-h-11 px-3 text-sm md:min-h-9" : "min-h-11 px-4 text-sm md:min-h-10",
        )}
      >
        {busy ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : <FileDown aria-hidden="true" size={16} />}
        Export
        <ChevronDown aria-hidden="true" size={14} className={cx("transition-transform", open && "rotate-180")} />
      </button>
      {open && desktop &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={`Export ${what.toLowerCase()}`}
            style={{ position: "fixed", top: position?.top ?? 0, right: position?.right ?? 0, visibility: position ? "visible" : "hidden" }}
            className="z-50 w-80 rounded-card border border-line bg-white p-1.5 shadow-pop"
          >
            {reason}
            {items}
          </div>,
          document.body,
        )}
      {open && !desktop && (
        <Dialog open variant="sheet" title={`Export ${what.toLowerCase()}`} onClose={() => !busy && close()}>
          <div id={menuId} role="menu" aria-label={`Export ${what.toLowerCase()}`} className="-mx-2 mt-3">
            {reason}
            {items}
          </div>
        </Dialog>
      )}
    </div>
  );
}
