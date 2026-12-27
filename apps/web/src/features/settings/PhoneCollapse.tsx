import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cx } from "../../ui";

/**
 * On a phone a settings section shows only its card's heading until opened; from md up it is always open. The content
 * is hidden, not removed, so what was typed stays.
 */
export function PhoneCollapse({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className={cx("relative max-md:mt-4 max-md:[&_.rounded-card>:first-child]:pr-16 max-md:[&>section]:mt-0", !open && "max-md:[&_.rounded-card>:not(:first-child)]:hidden max-md:[&_.rounded-card>:first-child]:border-b-0")}>
      {children}
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? "Hide" : "Show"} ${title} section`}
        onClick={onToggle}
        className="absolute right-2 top-2.5 grid size-11 place-items-center rounded-lg text-ink-600 focus-visible:outline-2 focus-visible:outline-brand-500 md:hidden"
      >
        <ChevronDown aria-hidden="true" size={20} className={cx("transition-transform", open && "rotate-180")} />
      </button>
    </div>
  );
}
