# Compact expense list implementation plan

**Goal:** Apply the user-approved compact accounting layout to the desktop expense list.

**Design:** Keep the existing teal styling and sortable financial columns. Use tighter cell padding, a concise secondary detail line, right-aligned amounts, and separate visible Receipt and Actions headings. Keep all approval, correction, void, voucher, lock, tax, and attachment behavior available. Preserve existing local edits and the income and mobile layouts.

**Implementation:** Update `apps/web/src/features/finance/EntriesPage.tsx` to add an expense-only compact table style, compact metadata, and a receipt column. Reuse the existing receipt button and action controls; keep income's combined tools.

**Validation:** Run the existing Expenses and Income tests, TypeScript/build checks, and inspect the live Expenses screen at desktop and narrower widths. Check receipt opening and sorting without saving or changing financial records.
