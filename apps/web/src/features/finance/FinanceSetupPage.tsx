import { Link } from "react-router-dom";
import { buttonClass, PageHeader, sectionLinkClass, sectionNavClass } from "../../ui";
import { FinanceCategoriesCard } from "./FinanceCategoriesCard";
import { FinanceMonthLocksCard } from "./FinanceMonthLocksCard";
import { StaffEntryCard } from "./StaffEntryCard";
import { VoucherNumberingCard } from "./VoucherNumberingCard";
import { FinanceTaxPeriodCard } from "./FinanceTaxPeriodCard";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";

/**
 * Where the accountant sets the finance side up: the categories (and the VAT each one carries), the month lock, and who may enter expenses.
 * These used to sit at the bottom of the HR Settings page, eight screens below the payroll rates.
 */
export function FinanceSetupPage() {
  const { user: viewer } = useAuth();
  const categories = can(viewer, "finance.setup.categories");
  const locks = can(viewer, "finance.setup.monthLock");
  const staff = can(viewer, "finance.setup.staff");
  const numbering = can(viewer, "finance.setup.numbering");
  return (
    <section className="space-y-6">
      <PageHeader title="Finance setup" description="Categories, month locks, who may enter expenses, and voucher numbers."
        actions={<Link to="/finance/books" className={buttonClass("secondary", "md")}>Chart of accounts and mapping</Link>} />
      <nav aria-label="On this page" className={sectionNavClass}>
        {([["categories", "Categories and VAT", categories], ["month-lock", "Month lock", locks], ["staff-entry", "Staff who enter expenses", staff], ["vouchers", "Voucher numbers", numbering]] as const).filter(([, , shown]) => shown).map(([id, label]) => (
          <a key={id} href={`#${id}`} className={sectionLinkClass(false)}>{label}</a>
        ))}
      </nav>
      {/* The width of every other finance page; on a very wide screen the long category list sits beside the shorter cards. */}
      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {categories && <div id="categories" className="min-w-0 scroll-mt-20"><FinanceCategoriesCard /></div>}
        <div className="min-w-0 space-y-6">
          {can(viewer, "finance.setup.taxPeriod") && <div id="tax-period" className="scroll-mt-20"><FinanceTaxPeriodCard /></div>}
          {locks && <div id="month-lock" className="scroll-mt-20"><FinanceMonthLocksCard /></div>}
          {staff && <div id="staff-entry" className="scroll-mt-20"><StaffEntryCard /></div>}
          {numbering && <div id="vouchers" className="scroll-mt-20"><VoucherNumberingCard /></div>}
        </div>
      </div>
    </section>
  );
}
