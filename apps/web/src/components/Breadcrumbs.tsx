import { ChevronRight, House } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useCurrentInnerCrumb } from "./InnerCrumb";
import { NAV_GROUPS } from "./navIcons";
import { activeNavItem, type NavItem } from "./navItems";

const linkClass = "-my-1.5 inline-flex min-h-8 items-center rounded px-0.5 hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

/**
 * "Home > Group > Screen > Inside" above the page, derived from the nav configuration. Every step but the last is a link:
 * the group opens its first screen, and the screen's step returns to its list when something inside it is open (a worker,
 * a claim, an invoice being edited). Hidden on the dashboard and unknown routes.
 */
export function Breadcrumbs({ items }: { items: NavItem[] }) {
  const { pathname } = useLocation();
  const inner = useCurrentInnerCrumb();
  const current = activeNavItem(items, pathname);
  if (!current || current.key === "dashboard") return null;
  const group = NAV_GROUPS.find((g) => g.keys.includes(current.key));
  const groupHome = group?.keys.map((key) => items.find((item) => item.key === key)).find((item) => item?.path);
  const dashboard = items.find((item) => item.key === "dashboard");
  const insideScreen = inner !== null || pathname !== current.path;

  return (
    <nav aria-label="Breadcrumb" className="mb-4 hidden text-xs text-ink-500 md:block">
      <ol className="flex flex-wrap items-center gap-1.5">
        {dashboard?.path && (
          <li className="flex items-center gap-1.5">
            <Link to={dashboard.path} className={`inline-flex items-center gap-1 ${linkClass}`}>
              <House aria-hidden="true" size={13} />
              Home
            </Link>
            <ChevronRight aria-hidden="true" size={12} />
          </li>
        )}
        {group && group.label !== current.label && (
          <li className="flex items-center gap-1.5">
            {groupHome?.path && (groupHome.path !== current.path || insideScreen)
              ? <Link to={groupHome.path} className={linkClass}>{group.label}</Link>
              : <span>{group.label}</span>}
            <ChevronRight aria-hidden="true" size={12} />
          </li>
        )}
        {insideScreen ? (
          <>
            <li className="flex items-center gap-1.5">
              {inner?.onBack
                ? <button type="button" onClick={inner.onBack} className={linkClass}>{current.label}</button>
                : <Link to={current.path!} className={linkClass}>{current.label}</Link>}
              <ChevronRight aria-hidden="true" size={12} />
            </li>
            <li aria-current="page" className="max-w-[28rem] truncate font-medium text-ink-800">
              {inner?.label ?? "Details"}
            </li>
          </>
        ) : (
          <li aria-current="page" className="font-medium text-ink-800">
            {current.label}
          </li>
        )}
      </ol>
    </nav>
  );
}
