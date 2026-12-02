import { useId, useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import type { PermissionInfo } from "../../api/roles";
import { cx } from "../../ui";
import { levelOf, levelsFor, setLevel, tick, untick, type Catalogue, type Level } from "./roleEditing";

const LEVEL_NAMES: Record<Exclude<Level, "custom">, string> = { none: "No access", view: "View", full: "Full" };

export const checkClass = "size-5 shrink-0 rounded border-ink-400 accent-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50";

interface Props {
  name: string;
  icon: LucideIcon;
  permissions: readonly PermissionInfo[];
  held: ReadonlySet<string>;
  catalogue: Catalogue;
  readOnly: boolean;
  disabled: boolean;
  /** Whether the signed-in user may add or take away this key. */
  mayChange: (key: string) => boolean;
  changed: boolean;
  onChange: (keys: Set<string>) => void;
}

/** One page of the app: a single choice for most people, the individual actions for those who want them. */
export function PageAccessRow({ name, icon: Icon, permissions, held, catalogue, readOnly, disabled, mayChange, changed, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const group = useId();
  const panel = useId();
  const level = levelOf(held, permissions);
  const levels = levelsFor(permissions, readOnly);
  const mine = permissions.filter((p) => held.has(p.key));
  // Said in words under the name, so nobody has to open the row to know what "View" or a custom mix means.
  const summary = level === "none" ? null : level === "full" ? "Everything on this page" : mine.map((p) => p.label).join(" · ");
  const single = permissions.length === 1;
  // A choice moves only the keys this user may change; the rest of the page stays as it is.
  const theirs = permissions.filter((p) => mayChange(p.key));
  // Without this, choosing Full would just leave the row on Custom with no reason given.
  const outOfReach = !disabled && !readOnly && theirs.length > 0 && levels.includes("full")
    ? permissions.filter((p) => !mayChange(p.key) && !held.has(p.key)) : [];

  return (
    <li className={cx("px-4 py-3", changed && "bg-brand-50")}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
          <Icon aria-hidden="true" size={18} className={cx("mt-0.5 shrink-0", level === "none" ? "text-ink-400" : "text-brand-700")} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-900">
              {name}
              {level === "custom" && <span className="ml-2 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">Custom</span>}
            </p>
            {summary && <p className="mt-0.5 text-[13px] leading-snug text-ink-600">{summary}</p>}
            {level !== "none" && outOfReach.length > 0 && (
              <p className="mt-1 text-[13px] leading-snug text-amber-800">
                {`You cannot give Full: you do not have ${outOfReach.map((p) => `“${p.label}”`).join(", ")} yourself.`}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-between">
          <fieldset disabled={disabled || theirs.length === 0} className="inline-flex rounded-lg border border-line bg-white p-0.5 disabled:opacity-60">
            <legend className="sr-only">{`Access to ${name}`}</legend>
            {levels.map((value) => (
              <label key={value} className={cx(
                // "relative" keeps the hidden radio over its label: otherwise focusing it scrolls the page away.
                "relative flex min-h-10 cursor-pointer items-center rounded-md px-3 text-sm font-medium transition-colors has-[:disabled]:cursor-not-allowed has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600 md:min-h-8",
                level === value ? (value === "none" ? "bg-ink-200 text-ink-900" : "bg-sidebar text-white") : "text-ink-700 hover:bg-ink-50",
              )}>
                <input type="radio" name={group} className="sr-only" checked={level === value}
                  onChange={() => onChange(setLevel(held, theirs, value, catalogue))} />
                {LEVEL_NAMES[value]}
              </label>
            ))}
          </fieldset>
          <button type="button" aria-expanded={open} aria-controls={panel} aria-label={`Choose actions for ${name}`} title="Choose actions"
            onClick={() => setOpen(!open)} disabled={single}
            className="inline-flex size-11 items-center justify-center rounded-lg text-ink-600 hover:bg-ink-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:invisible md:size-9">
            <ChevronDown aria-hidden="true" size={18} className={cx("transition-transform duration-150", open && "rotate-180")} />
          </button>
        </div>
      </div>
      {open && !single && (
        <ul id={panel} className="mt-2 grid gap-x-6 border-t border-line pt-2 sm:ml-8 md:grid-cols-2">
          {permissions.map((p) => {
            const allowed = (!readOnly || p.onlyReads) && mayChange(p.key);
            return (
              <li key={p.key}>
                <label className={cx("flex min-h-11 items-center gap-3 py-1 text-sm md:min-h-9", allowed ? "text-ink-800" : "text-ink-400")}>
                  <input type="checkbox" className={checkClass} checked={held.has(p.key)} disabled={disabled || !allowed}
                    title={mayChange(p.key) ? undefined : "You do not have this permission yourself"}
                    onChange={(e) => onChange(e.target.checked ? tick(held, [p.key], catalogue) : untick(held, [p.key], catalogue))} />
                  <span>{p.label}{p.sensitive && <span className="ml-2 text-xs font-medium text-amber-800">Sensitive</span>}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
