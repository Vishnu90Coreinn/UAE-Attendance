import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject, type SyntheticEvent } from "react";
import { X } from "lucide-react";

const FOCUSABLE =
  'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

interface DialogProps {
  open: boolean;
  /** Called for Esc and for the browser's own close request; the parent then sets `open` to false. */
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Element to focus when the dialog opens. Defaults to the first focusable element inside it. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Id of an element inside the dialog that describes it (read out after the title). */
  descriptionId?: string;
  /** "sheet" slides up from the bottom edge of a phone screen, "drawer" is a full-height panel at the right edge; the default is a centred modal. */
  variant?: "center" | "sheet" | "drawer";
  /** Width of the centred modal; "wide" suits long forms, "xl" a document preview. */
  size?: "default" | "wide" | "xl";
  /** Fixed header/footer with a separately scrolling body, for document detail panels. */
  framed?: boolean;
  footer?: ReactNode;
}

const CENTER_CLASS =
  "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-card border border-line bg-white p-6 text-ink-800 shadow-card backdrop:bg-ink-900/60";
const SHEET_CLASS =
  "mx-0 mb-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-b-none rounded-t-2xl border border-line bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-ink-800 shadow-lg backdrop:bg-ink-900/60";

const DRAWER_CLASS =
  "mb-0 ml-auto mr-0 mt-0 h-dvh max-h-dvh w-full max-w-xl overflow-y-auto border-l border-line bg-white p-5 text-ink-800 shadow-lg backdrop:bg-ink-900/60";

/**
 * Modal built on the native <dialog>: showModal() gives the focus trap and an inert page behind it.
 * The parent owns `open`. Children are mounted only while it is open, so every opening starts with
 * fresh state, and focus goes back to whatever opened the dialog when it closes.
 */
export function Dialog({ open, onClose, title, children, initialFocusRef, descriptionId, variant = "center", size = "default", framed = false, footer }: DialogProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open) {
      if (!dialog.hasAttribute("open")) {
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.showModal();
      }
      (initialFocusRef?.current ?? dialog.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    } else if (dialog.hasAttribute("open")) {
      dialog.close();
      openerRef.current?.focus();
      openerRef.current = null;
    }
  }, [open, initialFocusRef]);

  // A parent may simply stop rendering the dialog instead of closing it: give focus back to the opener in that case too.
  useEffect(
    () => () => {
      const opener = openerRef.current;
      if (opener?.isConnected) opener.focus();
    },
    [],
  );

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    // A dialog opened on top of this one has already dealt with its own Escape.
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      onClose();
    }
  }

  // The browser's own close request (for example the Android back gesture) arrives as `cancel`.
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (event.target !== event.currentTarget) return;   // it came from a dialog on top of this one
    onClose();
  }

  // A tap on the dimmed area outside a sheet closes it; the click lands on the dialog element itself.
  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (variant === "sheet" && event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      data-variant={variant}
      aria-describedby={open ? descriptionId : undefined}
      onKeyDown={handleKeyDown}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
      className={framed
        ? `overflow-hidden border border-line bg-white text-ink-800 shadow-lg backdrop:bg-ink-900/60 [&[open]]:flex [&[open]]:flex-col ${variant === "sheet" ? "mx-0 mb-0 mt-auto h-[90dvh] max-h-[90dvh] w-full max-w-none rounded-t-2xl" : "mb-0 ms-auto me-0 mt-0 h-dvh max-h-dvh w-full max-w-xl"}`
        : variant === "sheet" ? SHEET_CLASS : variant === "drawer" ? DRAWER_CLASS : size === "xl" ? CENTER_CLASS.replace("max-w-md", "max-w-5xl") : size === "wide" ? CENTER_CLASS.replace("max-w-md", "max-w-3xl") : CENTER_CLASS}
    >
      {variant === "sheet" || framed ? (
        <div className={framed ? "flex shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-5 py-2" : "flex items-center justify-between gap-3"}>
          <h2 id={headingId} className="font-display text-lg font-semibold text-ink-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={framed ? "Close panel" : "Close"}
            className="inline-flex size-11 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            <X aria-hidden="true" size={20} />
          </button>
        </div>
      ) : (
        <h2 id={headingId} className="font-display text-xl font-semibold tracking-tight text-ink-900">
          {title}
        </h2>
      )}
      {open && (framed ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div> : children)}
      {open && framed && footer && <div className="shrink-0 border-t border-line bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
    </dialog>
  );
}
