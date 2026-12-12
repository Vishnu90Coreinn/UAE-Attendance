# Finance and accounting screens: design and usability review

Reviewed on 25 November 2026 on the running app (desktop 1280 wide and phone 375 wide), signed in as a Manager, against the dev data. Screens covered: Finance overview, Accounts, Expenses (list and the Add expense form), Bills, Income, Petty cash, Cheques, Payees, Partners, VAT, Reports, Books (all 11 tabs), and Settings (finance categories, month lock, staff who can enter expenses).

Judged as an accounting product: can a non-accountant record things correctly, can an accountant work fast, can the owner see what needs attention, and does it hold up on a phone.

Every item below was seen on screen or confirmed in the code. Where I could not verify something (for example keyboard focus rings), it is marked.

## What already works well (keep it)

- **Plain-language screens.** Each page opens with one sentence on what it is and what it is not ("Capital raises an account's balance but is never income or expense"). Few accounting products do this.
- **Hero figures with context.** Finance overview and Accounts lead with one big number and the "against the period before" comparison. The bank statement note on the account card ("The bank statement shows AED 636,003.24: cheques of AED 14,100.00 have not been paid by the bank yet") is exactly what an accountant wants.
- **The Books banner** ("The books agree with the finance screens, 11 checks passed") builds trust. Keep it at the top of every Books tab.
- **Phone cards.** Expense cards on a phone are clear: payee, amount, category chip, account, "Entered by", and Receipt / Correct / Void.
- **Numbers.** Right-aligned, tabular figures; text contrast measured at 5.3 to 9.2 to 1 (passes AA); touch targets 40 pixels or more; no page-level horizontal scroll at 375 wide on VAT, Reports, Accounts, Partners and Books.
- **Safe by design.** Void with a reason, month locks, no deletes, receipts mandatory. The interface reflects it.

## Priority 1: wrong numbers or wrong messages

These can put wrong figures in front of the client or the tax authority. Fix before go-live.

1. **Every expense defaults to "Standard Rated (VAT) 5%, amount includes VAT".** The Add expense form opens with that VAT type on any category that has no VAT default, and none of the starting categories has one (Settings shows "No VAT offered" on all of them). A salary, a salary advance or a government fee saved without noticing is booked with input VAT, and the VAT return then over-claims. *Fix:* set a VAT default on every starting category as part of the cut-over (salary, advance, government procedures: no VAT; rent, insurance, general expenses: standard, or as the accountant says), and when a category has no default, open the field as **"Choose VAT type"** (required) instead of silently picking Standard. Also show the VAT amount in the saved row so a wrong one is visible.
2. **The Income page tells the user something that is no longer true.** Its subtitle reads "Entered by hand; it is not linked to the Tax Invoice module." Payments recorded on a tax invoice now create income entries (category *Invoice payments*). *Fix:* rewrite the subtitle, and give those rows a small "from INV-…" tag and a link to the invoice, so nobody edits or double-enters them.
3. **Books profit and loss and Finance numbers disagree with no explanation.** For the same period Books shows Sales (tax invoices) AED 184,831 and revenue AED 366,598, while Finance income shows AED 181,917. One is accrual (invoiced), the other is cash (received). An owner will read this as an error. *Fix:* a one-line note on the Books profit and loss ("Includes invoices not yet paid. The Finance screens show cash received") and, better, a toggle "Accrual / Cash" or a small reconciliation row ("unpaid invoices: AED …").

## Priority 2: navigation and structure

4. **Books has 11 tabs in one strip, and the strip overflows even on desktop** (the last tabs, "Chart of accounts", "Where records post" and "Year end", are cut off until you scroll sideways; on a phone the strip is four screens wide). A user will not find Year end. *Fix:* group them. For example a left sub-menu or two rows: **Statements** (Trial balance, Profit and loss, Balance sheet), **Owed** (Receivables, Payables), **Records** (Ledger, Journals, Monthly journals), **Setup** (Chart of accounts, Where records post, Year end). On a phone use a select ("Showing: Trial balance") instead of a scrolling strip.
5. **Finance setup is buried in HR Settings.** Finance categories with their VAT defaults, the month lock and the list of staff who may enter expenses sit at the bottom of the same page as payroll rates, letterheads and office hours (about eight screens of scrolling). The accountant cannot find them, and the month lock is a daily accountant action. *Fix:* a **Finance > Setup** page (categories and VAT defaults, month locks, staff who can enter expenses, tax types), and keep only a link in Settings.
6. **Eleven finance items under one sidebar group, below the HR groups.** On desktop the Finance group starts below the fold; on a phone the **More** sheet is one flat list of links with no group headings. *Fix:* give the finance roles a **Finance** bottom-bar tab on phones (Overview, Add expense, Bills, Books), group the More sheet under headings, and in the sidebar collapse the HR groups for finance roles or put Finance first. Merge Payees into a "People" tab on Expenses and Income, and Partners into Accounts, to bring the count to about seven.
7. **Month lock is a flat list of twelve rows, one lock button each.** In the dev data September is locked and August and October are open, which is almost always a mistake. *Fix:* "Lock everything up to [month]" as the main action, a warning when there is a gap, and the lock state shown in the header of Expenses, Income and Books ("Locked through September 2026") so users know why an entry is refused.
8. **VAT page uses month presets, but VAT is filed quarterly.** "This month / Last month / This year" are the wrong shortcuts. *Fix:* "This quarter / Last quarter / This year", the filing due date ("Q4 2026 return due 28 January 2027"), and the Excel, PDF and CSV buttons after the figures, not before the filters. Later: lay the figures out in the tax authority's return boxes so the accountant can copy them across.
9. **No "needs attention" view.** The overview answers "how did we do" but not "what do I need to do". The questions an owner and an accountant ask every morning: bills due this week, cheques due, overdue invoices, staff expenses waiting for approval, months not yet locked, VAT due date. *Fix:* a "Needs attention" panel on Finance overview with a count and a link for each.

## Priority 3: forms and daily efficiency

10. **Add expense form: order and length.** The order is Amount, Category, Paid from, Saved payee, Date, Paid to; the "Paid to" box ends up under the payee picker and half width, and the Save button is below the fold of a 640 pixel dialog. *Fix:* order it as people think: Date, Paid to (with the saved payee as suggestions in the same box), Amount, Category, Paid from, VAT, Receipt, Notes; a sticky footer with Cancel and Save; Enter submits; a **Save and add another** button for batches (the accountant entering a month of receipts); remember the last "Paid from" per user. Hide "Take photo" on desktop.
11. **Row actions are icon-only on desktop** (paperclip, pencil, a ring-slash for Void) with no visible label, while the phone shows words. *Fix:* tooltips and accessible names at least; show text on hover or in a row menu with Receipt, Correct, Void.
12. **System categories look like ordinary ones.** *VAT paid to tax authority* and *VAT refund from tax authority* appear in Settings with a VAT picker, Rename and Switch off like any category. They carry no VAT and the app needs them. *Fix:* mark them "System", hide the VAT picker, and disable Switch off. Same for *Invoice payments* and *Supplier bill payments*.
13. **"Where records post" lists every account for every record.** The petty cash row offers the VAT account and others it can never take, and accounts already used by another row. A raw label leaks into the row ("Fatima petty cashCustody": the account kind glued to the name). *Fix:* show only compatible, unused accounts, say "Petty cash" instead of "Custody", and add a plain sentence on what changes when you pick another account.
14. **Phone: the Expenses page spends its first screen on header tools** (Download CSV, Import from Excel, Add expense, the total, period chips, search, filters) before the first expense. *Fix:* collapse Download and Import into a "More" menu, make **Add expense** a floating button, and start the list higher.
15. **Bills: one screen for the whole payable flow.** It works, but the page shows only the list. *Fix:* a summary strip (owed in total, overdue, due this week) and an aging mini-bar, with a link to Books > Payables; sort by due date by default, since that is how bills are paid.
16. **Global search.** The top search finds screens. Extend it to find entries, bills, invoices, cheques and payees by number, name or amount ("EXP-000028", "MSK", "12000"). It is the fastest way for an accountant to answer a phone call.

## Priority 4: polish

17. **Small text.** Meta lines (entry numbers, "Entered by", notes) are 12 pixels. They are readable (contrast passes) but tight on a phone; 13 pixels would be kinder.
18. **Terminology.** Pick one word for each idea and use it everywhere: "Paid to / Received from / Party", "Correct" vs "Edit", "Void" vs "Cancel" (cheques and invoices use Cancel, entries use Void: explain the difference once in a help line), "Account" meaning both a bank account and a ledger account (use "Bank and cash accounts" vs "Ledger accounts").
19. **Empty states and first-run.** A new company opens to empty pages. A short "Get started" checklist on Finance overview (add bank accounts, add partners, set VAT defaults, set the opening balances, lock the first month) would carry the client through the cut-over.
20. **Keyboard focus.** The focus ring could not be confirmed (programmatic focus shows none in my test). Check with the keyboard on the Books tabs, dialogs and row menus that a visible ring appears on every control.
21. **Charts (not fully checked).** I only saw the "Income and expenses by day" chart at thumbnail size. Check that it gives exact values on hover or tap and does not rely on colour alone to tell income from expenses.

## Suggested order of work

| Step | What | Size |
|---|---|---|
| 1 | Items 1, 2, 3: VAT default, Income subtitle, accrual note | 1 to 2 days |
| 2 | Items 4, 7, 12, 13: Books tab groups, month lock "lock through", system categories, mapping lists | 3 to 4 days |
| 3 | Items 5, 6, 9: Finance setup page, phone Finance tab and More headings, Needs attention panel | 1 week |
| 4 | Items 8, 10, 11, 14, 15, 16: VAT quarters, expense form, row actions, phone header, bills summary, global search | 1 to 2 weeks |
| 5 | Items 17 to 21 | spread over the above |

Steps 1 and 2 are small and remove the real risks; I would do them before the dry run.
