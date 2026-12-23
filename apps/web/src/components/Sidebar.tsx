import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { cx } from "../ui";
import { NAV_GROUPS, NAV_ICONS, type NavSection } from "./navIcons";
import { needsExactMatch, type NavItem } from "./navItems";

interface SidebarProps {
  items: NavItem[];
  collapsed: boolean;
  /** Entries waiting on this person; shown as a count on Daily Attendance. */
  /** How many things wait in each module, by menu key; each entry shows only its own. */
  badges: Partial<Record<string, number>>;
  /** Start with every group open (managers move between all of them), instead of only the area you are in. */
  expandAll?: boolean;
}

/**
 * Grouped left navigation. Collapsed it shows icons only; the labels stay in the DOM (visually hidden)
 * so screen readers and tooltips keep the full names.
 */
export function Sidebar({ items, collapsed, badges, expandAll = false }: SidebarProps) {
  const { pathname } = useLocation();
  const activeGroup = (path: string) =>
    NAV_GROUPS.find((group) => group.keys.some((key) => { const p = items.find((item) => item.key === key)?.path; return !!p && path.startsWith(p); }))?.label;
  // Only the area you are working in is open; the others stay one line each. Opening another by hand leaves the first open.
  const here = activeGroup(pathname);
  const [open, setOpen] = useState<string[]>(() => (expandAll ? NAV_GROUPS.map((group) => group.label) : here ? [here] : []));
  const [seen, setSeen] = useState(here);
  const [seenExpandAll, setSeenExpandAll] = useState(expandAll);
  if (seenExpandAll !== expandAll) {
    // The role is known a moment after the first draw.
    setSeenExpandAll(expandAll);
    if (expandAll) setOpen(NAV_GROUPS.map((group) => group.label));
  }
  if (seen !== here) {
    // Moving to another area (a link, a search result, the back button), or the menu arriving after sign-in, opens it and folds the rest.
    setSeen(here);
    if (here) setOpen((current) => (current.includes(here) ? current : expandAll ? [...current, here] : [here]));
  }
  function toggleGroup(label: string) {
    setOpen((current) => (current.includes(label) ? current.filter((l) => l !== label) : [...current, label]));
  }

  const find = (key: string) => items.find((item) => item.key === key);
  const groups = NAV_GROUPS.map((group) => {
    const sections: readonly NavSection[] = group.sections ?? [{ keys: group.keys }];
    return {
      label: group.label,
      sections: sections
        .map((section) => ({ label: section.label, items: section.keys.map(find).filter((item): item is NavItem => !!item) }))
        .filter((section) => section.items.length > 0),
    };
  }).filter((group) => group.sections.length > 0);

  function renderItem(item: NavItem) {
    const Icon = NAV_ICONS[item.key];
    const waiting = badges[item.key] ?? 0;
    const badge = waiting > 0;
    return (
      <li key={item.key}>
        {item.path ? (
          <NavLink
            to={item.path}
            end={needsExactMatch(items, item)}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              cx(
                "relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-300",
                collapsed && "justify-center px-0",
                isActive
                  ? "bg-white/10 text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-brand-300"
                  : "text-brand-100/80 hover:bg-white/5 hover:text-white",
              )
            }
          >
            {Icon && <Icon aria-hidden="true" size={19} className="shrink-0" />}
            <span className={collapsed ? "sr-only" : "min-w-0 flex-1 text-left leading-tight"}>{item.label}</span>
            {badge && (
              <>
                <span
                  aria-hidden="true"
                  className={cx(
                    "inline-flex min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-xs font-bold text-ink-900",
                    collapsed ? "absolute right-1 top-1" : "ml-auto",
                  )}
                >
                  {waiting}
                </span>
                <span className="sr-only"> ({waiting} need attention)</span>
              </>
            )}
          </NavLink>
        ) : (
          <button
            type="button"
            disabled
            className="flex min-h-11 w-full cursor-not-allowed items-center gap-3 rounded-lg px-3 text-sm font-medium text-brand-100/40"
          >
            {Icon && <Icon aria-hidden="true" size={19} />}
            <span className={collapsed ? "sr-only" : "min-w-0 flex-1 text-left leading-tight"}>{item.label}</span>
          </button>
        )}
      </li>
    );
  }

  return (
    <nav
      aria-label="Main"
      className={cx(
        "relative h-full shrink-0 overflow-y-auto bg-sidebar py-4 text-brand-100 transition-[width] duration-200",
        collapsed ? "w-[4.5rem] px-2" : "w-64 px-3",
      )}
    >
      {groups.map((group) => {
        const all = group.sections.flatMap((section) => section.items);
        const collapsible = !collapsed && all.length > 1;
        const hasActive = all.some((item) => item.path && pathname.startsWith(item.path));
        // The group holding the current screen never hides it.
        const hidden = collapsible && !open.includes(group.label) && !hasActive;
        return (
          <div key={group.label} className="mb-3 last:mb-0">
            {collapsible ? (
              <button
                type="button"
                onClick={() => toggleGroup(group.label)}
                aria-expanded={!hidden}
                className="mb-1 flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-brand-300/90 hover:text-brand-100"
              >
                {group.label}
                <ChevronDown aria-hidden="true" size={13} className={cx("transition-transform", hidden && "-rotate-90")} />
              </button>
            ) : (
              <p
                className={cx(
                  "mb-1.5 px-3 text-[0.6875rem] font-semibold uppercase tracking-wider text-brand-300/90",
                  collapsed && "sr-only",
                )}
              >
                {group.label}
              </p>
            )}
            <div className={cx(hidden && "hidden")}>
              {group.sections.map((section, index) => (
                <div key={section.label ?? index} className={cx(index > 0 && (collapsed ? "mt-2 border-t border-white/10 pt-2" : "mt-2"))}>
                  {section.label && (
                    <p className={cx("mb-0.5 px-3 pt-1 text-[0.6875rem] font-medium uppercase tracking-widest text-brand-300/85", collapsed && "sr-only")}>
                      {section.label}
                    </p>
                  )}
                  <ul className="space-y-0.5">{section.items.map(renderItem)}</ul>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
