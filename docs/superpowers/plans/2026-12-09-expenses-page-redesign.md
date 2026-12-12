# Expenses page redesign

## Approved direction

Use a compact payment workspace: a concise header, secondary Import/Export tools, recorded-payment and approval summaries, All / Needs approval / Voided views, search and date toolbar, removable filter chips, compact table and responsive cards, and a detail panel for full notes, tax and audit information.

## Implementation plan

1. Add regression tests for server-side status selection, pagination, sorting and aggregate counts. Keep existing API clients backward compatible when pagination is omitted.
2. Extend the expense list endpoint with validated status, page, page size and sort parameters. Return filtered summary totals independently of the chosen status; return exact matching row and missing-document counts. Do not modify ledger or approval rules.
3. Update the Expenses UI with server-backed views and 50-row pagination, compact summary, filter chips, secondary tools and a detail drawer. Export the selected view with explicit scope. Keep Income behavior intact.
4. At narrower desktop/tablet widths use cards when the content area cannot fit the table. Preserve receipt and approval controls, readable amounts and 44px phone targets.
5. Run focused UI and API tests, build checks and live checks at desktop, tablet and phone widths. Do not approve or reject customer/dev records during verification.

## Boundaries

The existing financial model is AED and UAE tax/timezone based. Organization locale, currency, tax regime, translation and RTL support require a separate financial configuration contract; this redesign must not imply currencies can be changed without accounting support. Keep financial values and terminology accurate. Preserve the current entry form's validated accounting behavior.
