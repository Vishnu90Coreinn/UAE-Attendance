# Expense detail panel redesign

Use a fixed header with an accessible close control, a scrollable detail body, and a fixed document-action footer. Lead with payee, payment amount, date and status; group payment details, document metadata, tax and record history below. Use the same structure in the phone sheet without changing expense permissions or financial values.

1. Add behavioral coverage for document access and closing with focus restoration.
2. Add an opt-in framed layout to the existing native Dialog component; preserve its existing default layout.
3. Redesign ExpenseDetails with grouped sections and document names/sizes, clear pending/voided states, and a concise history.
4. Run focused dialog/expense tests, build, and desktop/phone visual checks.
