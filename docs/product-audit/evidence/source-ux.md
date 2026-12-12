# Source UX evidence

Captured 26 November 2026 by read-only source inspection. No live UI, API request, database query or business write was executed by this source-audit workstream. Line numbers refer to the current checkout, and may drift after edits. No credentials, sample worker records, IDs from stored data or environment-file content is included.

## Exact route enumeration

| # | Route | Source |
|---|---|---|
| 1 | `/login` | `apps/web/src/App.tsx:143` |
| 2 | `/dashboard` | `apps/web/src/App.tsx:149` |
| 3 | `/workers` | `apps/web/src/App.tsx:156` |
| 4 | `/workers/:id` | `apps/web/src/App.tsx:157` |
| 5 | `/attendance` | `apps/web/src/App.tsx:159` |
| 6 | `/payroll` | `apps/web/src/App.tsx:163` |
| 7 | `/deductions` | `apps/web/src/App.tsx:171` |
| 8 | `/leave` | `apps/web/src/App.tsx:178` |
| 9 | `/my-attendance` | `apps/web/src/App.tsx:179` |
| 10 | `/my-leave` | `apps/web/src/App.tsx:180` |
| 11 | `/my-letters` | `apps/web/src/App.tsx:181` |
| 12 | `/my-profile` | `apps/web/src/App.tsx:182` |
| 13 | `/staff` | `apps/web/src/App.tsx:184` |
| 14 | `/staff-payroll` | `apps/web/src/App.tsx:192` |
| 15 | `/staff-leave` | `apps/web/src/App.tsx:200` |
| 16 | `/invoices` | `apps/web/src/App.tsx:208` |
| 17 | `/finance` | `apps/web/src/App.tsx:216` |
| 18 | `/finance/setup` | `apps/web/src/App.tsx:224` |
| 19 | `/finance/bills` | `apps/web/src/App.tsx:232` |
| 20 | `/finance/vat` | `apps/web/src/App.tsx:240` |
| 21 | `/finance/books` | `apps/web/src/App.tsx:248` |
| 22 | `/finance/petty-cash` | `apps/web/src/App.tsx:256` |
| 23 | `/my-expenses` | `apps/web/src/App.tsx:264` |
| 24 | `/finance/cheques` | `apps/web/src/App.tsx:272` |
| 25 | `/finance/payees` | `apps/web/src/App.tsx:280` |
| 26 | `/finance/partners` | `apps/web/src/App.tsx:288` |
| 27 | `/finance/reports` | `apps/web/src/App.tsx:296` |
| 28 | `/finance/accounts` | `apps/web/src/App.tsx:304` |
| 29 | `/finance/expenses` | `apps/web/src/App.tsx:312` |
| 30 | `/finance/income` | `apps/web/src/App.tsx:320` |
| 31 | `/letters` | `apps/web/src/App.tsx:327` |
| 32 | `/progress` | `apps/web/src/App.tsx:329` |
| 33 | `/users` | `apps/web/src/App.tsx:337` |
| 34 | `/settings` | `apps/web/src/App.tsx:345` |

Concrete patterns: **34**. Index `/` redirect: App.tsx:146 and Home:133-136. Protected wildcard: App.tsx:353. Of the concrete patterns, `/login` is public; 33 require authentication.

## Feature form and control surface inclusion index

Each non-test feature file below contains a JSX form, input, select, textarea, Dialog, TextField, WorkerPicker or shared Input/Select/Textarea usage. First matching source line shown. Some are read-only filters or document viewers, not mutation forms. Business mappings and role boundaries are in USER_JOURNEY_MAP.md.

| Feature file | First form/control line |
|---|---|
| `apps/web/src/features/attendance/AttendanceCards.tsx` | `apps/web/src/features/attendance/AttendanceCards.tsx:58` |
| `apps/web/src/features/attendance/AttendanceList.tsx` | `apps/web/src/features/attendance/AttendanceList.tsx:212` |
| `apps/web/src/features/attendance/AttendancePage.tsx` | `apps/web/src/features/attendance/AttendancePage.tsx:357` |
| `apps/web/src/features/attendance/AttendancePhoneChrome.tsx` | `apps/web/src/features/attendance/AttendancePhoneChrome.tsx:51` |
| `apps/web/src/features/attendance/AttendanceRangeExport.tsx` | `apps/web/src/features/attendance/AttendanceRangeExport.tsx:71` |
| `apps/web/src/features/attendance/AttendanceTable.tsx` | `apps/web/src/features/attendance/AttendanceTable.tsx:137` |
| `apps/web/src/features/attendance/RejectDialog.tsx` | `apps/web/src/features/attendance/RejectDialog.tsx:22` |
| `apps/web/src/features/attendance/StatusSegments.tsx` | `apps/web/src/features/attendance/StatusSegments.tsx:102` |
| `apps/web/src/features/auth/ChangePasswordDialog.tsx` | `apps/web/src/features/auth/ChangePasswordDialog.tsx:184` |
| `apps/web/src/features/auth/LoginPage.tsx` | `apps/web/src/features/auth/LoginPage.tsx:159` |
| `apps/web/src/features/deductions/DeductionsPage.tsx` | `apps/web/src/features/deductions/DeductionsPage.tsx:225` |
| `apps/web/src/features/finance/AccountDialog.tsx` | `apps/web/src/features/finance/AccountDialog.tsx:85` |
| `apps/web/src/features/finance/AccountsPage.tsx` | `apps/web/src/features/finance/AccountsPage.tsx:262` |
| `apps/web/src/features/finance/BillDialog.tsx` | `apps/web/src/features/finance/BillDialog.tsx:103` |
| `apps/web/src/features/finance/BillPayDialog.tsx` | `apps/web/src/features/finance/BillPayDialog.tsx:50` |
| `apps/web/src/features/finance/BillsPage.tsx` | `apps/web/src/features/finance/BillsPage.tsx:49` |
| `apps/web/src/features/finance/BooksPage.tsx` | `apps/web/src/features/finance/BooksPage.tsx:93` |
| `apps/web/src/features/finance/CapitalDialog.tsx` | `apps/web/src/features/finance/CapitalDialog.tsx:102` |
| `apps/web/src/features/finance/ChartTab.tsx` | `apps/web/src/features/finance/ChartTab.tsx:36` |
| `apps/web/src/features/finance/ChequeDialog.tsx` | `apps/web/src/features/finance/ChequeDialog.tsx:92` |
| `apps/web/src/features/finance/ChequesPage.tsx` | `apps/web/src/features/finance/ChequesPage.tsx:143` |
| `apps/web/src/features/finance/ChequeStatusDialog.tsx` | `apps/web/src/features/finance/ChequeStatusDialog.tsx:61` |
| `apps/web/src/features/finance/EntriesPage.tsx` | `apps/web/src/features/finance/EntriesPage.tsx:299` |
| `apps/web/src/features/finance/EntryDialog.tsx` | `apps/web/src/features/finance/EntryDialog.tsx:238` |
| `apps/web/src/features/finance/FinanceCategoriesCard.tsx` | `apps/web/src/features/finance/FinanceCategoriesCard.tsx:70` |
| `apps/web/src/features/finance/FinanceMonthLocksCard.tsx` | `apps/web/src/features/finance/FinanceMonthLocksCard.tsx:102` |
| `apps/web/src/features/finance/FinanceReportsPage.tsx` | `apps/web/src/features/finance/FinanceReportsPage.tsx:476` |
| `apps/web/src/features/finance/FinanceTaxPeriodCard.tsx` | `apps/web/src/features/finance/FinanceTaxPeriodCard.tsx:25` |
| `apps/web/src/features/finance/ImportDialog.tsx` | `apps/web/src/features/finance/ImportDialog.tsx:69` |
| `apps/web/src/features/finance/ManualJournalDialog.tsx` | `apps/web/src/features/finance/ManualJournalDialog.tsx:76` |
| `apps/web/src/features/finance/MappingTab.tsx` | `apps/web/src/features/finance/MappingTab.tsx:60` |
| `apps/web/src/features/finance/PartnerDialog.tsx` | `apps/web/src/features/finance/PartnerDialog.tsx:57` |
| `apps/web/src/features/finance/PartnersPage.tsx` | `apps/web/src/features/finance/PartnersPage.tsx:271` |
| `apps/web/src/features/finance/PayeeDialog.tsx` | `apps/web/src/features/finance/PayeeDialog.tsx:70` |
| `apps/web/src/features/finance/ReceiptDialog.tsx` | `apps/web/src/features/finance/ReceiptDialog.tsx:35` |
| `apps/web/src/features/finance/StaffEntryCard.tsx` | `apps/web/src/features/finance/StaffEntryCard.tsx:51` |
| `apps/web/src/features/finance/StatementsTab.tsx` | `apps/web/src/features/finance/StatementsTab.tsx:85` |
| `apps/web/src/features/finance/TransferDialog.tsx` | `apps/web/src/features/finance/TransferDialog.tsx:73` |
| `apps/web/src/features/finance/VatPage.tsx` | `apps/web/src/features/finance/VatPage.tsx:120` |
| `apps/web/src/features/finance/VoidDialog.tsx` | `apps/web/src/features/finance/VoidDialog.tsx:46` |
| `apps/web/src/features/finance/YearEndTab.tsx` | `apps/web/src/features/finance/YearEndTab.tsx:99` |
| `apps/web/src/features/invoices/ClientsDialog.tsx` | `apps/web/src/features/invoices/ClientsDialog.tsx:74` |
| `apps/web/src/features/invoices/InvoiceEditor.tsx` | `apps/web/src/features/invoices/InvoiceEditor.tsx:122` |
| `apps/web/src/features/invoices/InvoicesPage.tsx` | `apps/web/src/features/invoices/InvoicesPage.tsx:203` |
| `apps/web/src/features/invoices/InvoiceView.tsx` | `apps/web/src/features/invoices/InvoiceView.tsx:193` |
| `apps/web/src/features/leave/LeaveFormDialog.tsx` | `apps/web/src/features/leave/LeaveFormDialog.tsx:105` |
| `apps/web/src/features/leave/LeaveFormSheet.tsx` | `apps/web/src/features/leave/LeaveFormSheet.tsx:113` |
| `apps/web/src/features/leave/LeavePage.tsx` | `apps/web/src/features/leave/LeavePage.tsx:206` |
| `apps/web/src/features/leave/LeavePhotoDialog.tsx` | `apps/web/src/features/leave/LeavePhotoDialog.tsx:35` |
| `apps/web/src/features/leave/LeaveReport.tsx` | `apps/web/src/features/leave/LeaveReport.tsx:62` |
| `apps/web/src/features/letters/LettersPage.tsx` | `apps/web/src/features/letters/LettersPage.tsx:91` |
| `apps/web/src/features/letters/LettersPhone.tsx` | `apps/web/src/features/letters/LettersPhone.tsx:185` |
| `apps/web/src/features/letters/PrepareLetter.tsx` | `apps/web/src/features/letters/PrepareLetter.tsx:156` |
| `apps/web/src/features/letters/RequestsPanel.tsx` | `apps/web/src/features/letters/RequestsPanel.tsx:90` |
| `apps/web/src/features/payroll/PayrollFinalisationDialog.tsx` | `apps/web/src/features/payroll/PayrollFinalisationDialog.tsx:45` |
| `apps/web/src/features/payroll/PayrollPage.tsx` | `apps/web/src/features/payroll/PayrollPage.tsx:184` |
| `apps/web/src/features/progress/FloorDialog.tsx` | `apps/web/src/features/progress/FloorDialog.tsx:32` |
| `apps/web/src/features/progress/FloorList.tsx` | `apps/web/src/features/progress/FloorList.tsx:71` |
| `apps/web/src/features/progress/ProjectDialog.tsx` | `apps/web/src/features/progress/ProjectDialog.tsx:19` |
| `apps/web/src/features/progress/SiteProgressPage.tsx` | `apps/web/src/features/progress/SiteProgressPage.tsx:213` |
| `apps/web/src/features/progress/SiteProgressPhone.tsx` | `apps/web/src/features/progress/SiteProgressPhone.tsx:118` |
| `apps/web/src/features/settings/CompanyDocumentsCard.tsx` | `apps/web/src/features/settings/CompanyDocumentsCard.tsx:136` |
| `apps/web/src/features/settings/SettingsPage.tsx` | `apps/web/src/features/settings/SettingsPage.tsx:240` |
| `apps/web/src/features/staff/EmployeeLoginDialog.tsx` | `apps/web/src/features/staff/EmployeeLoginDialog.tsx:51` |
| `apps/web/src/features/staff/LeaveDecisions.tsx` | `apps/web/src/features/staff/LeaveDecisions.tsx:31` |
| `apps/web/src/features/staff/LeaveDocument.tsx` | `apps/web/src/features/staff/LeaveDocument.tsx:85` |
| `apps/web/src/features/staff/LeaveRequestsList.tsx` | `apps/web/src/features/staff/LeaveRequestsList.tsx:83` |
| `apps/web/src/features/staff/LeaveTypesTab.tsx` | `apps/web/src/features/staff/LeaveTypesTab.tsx:75` |
| `apps/web/src/features/staff/MyAttendancePage.tsx` | `apps/web/src/features/staff/MyAttendancePage.tsx:101` |
| `apps/web/src/features/staff/MyLeavePage.tsx` | `apps/web/src/features/staff/MyLeavePage.tsx:140` |
| `apps/web/src/features/staff/MyLeavePhone.tsx` | `apps/web/src/features/staff/MyLeavePhone.tsx:119` |
| `apps/web/src/features/staff/MyLettersPage.tsx` | `apps/web/src/features/staff/MyLettersPage.tsx:110` |
| `apps/web/src/features/staff/MyLettersPhone.tsx` | `apps/web/src/features/staff/MyLettersPhone.tsx:116` |
| `apps/web/src/features/staff/SelfieDialog.tsx` | `apps/web/src/features/staff/SelfieDialog.tsx:109` |
| `apps/web/src/features/staff/StaffAttendancePage.tsx` | `apps/web/src/features/staff/StaffAttendancePage.tsx:157` |
| `apps/web/src/features/staff/StaffDayDialog.tsx` | `apps/web/src/features/staff/StaffDayDialog.tsx:90` |
| `apps/web/src/features/staff/StaffPayrollPage.tsx` | `apps/web/src/features/staff/StaffPayrollPage.tsx:78` |
| `apps/web/src/features/staff/StaffSettingsCard.tsx` | `apps/web/src/features/staff/StaffSettingsCard.tsx:171` |
| `apps/web/src/features/users/UserDialogs.tsx` | `apps/web/src/features/users/UserDialogs.tsx:45` |
| `apps/web/src/features/users/UserPage.tsx` | `apps/web/src/features/users/UserPage.tsx:147` |
| `apps/web/src/features/workers/WorkerFormDialog.tsx` | `apps/web/src/features/workers/WorkerFormDialog.tsx:118` |
| `apps/web/src/features/workers/WorkerPhotoField.tsx` | `apps/web/src/features/workers/WorkerPhotoField.tsx:96` |
| `apps/web/src/features/workers/WorkersPage.tsx` | `apps/web/src/features/workers/WorkersPage.tsx:166` |

## API client contract call-site index

These are code declarations and API URL expressions, not executed network calls. Template expressions are preserved. Frontend routes may use several clients through child components/hooks; see the route table.

### `apps/web/src/api/attendance.ts`

```text
70: `/api/attendance/trend?to=${encodeURIComponent(to)}&days=${days}`,
74: return apiGet(`/api/attendance?date=${encodeURIComponent(date)}`);
80: return apiPut(`/api/attendance/${encodeURIComponent(date)}`, rows);
86: return apiDelete(`/api/attendance/${encodeURIComponent(date)}/${workerId}`);
93: return apiPost(`/api/attendance/${encodeURIComponent(date)}/approve`, {
103: return apiPost(`/api/attendance/${encodeURIComponent(date)}/reject`, {
112: const path = `/api/attendance/${encodeURIComponent(date)}/export/${format}`;
118: const path = `/api/attendance/export/${format}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
123: return apiGet("/api/attendance/summary");
```

### `apps/web/src/api/auth.ts`

```text
23: return apiPost<LoginResponse>("/api/auth/login", { username, password }, undefined, {
29: return apiGet<CurrentUser>("/api/auth/me", signal);
34: return renewingToken(() => apiPost<LoginResponse>("/api/auth/change-password", { currentPassword, newPassword }));
```

### `apps/web/src/api/certificateRequests.ts`

```text
46: return apiPost<CertificateRequest>("/api/certificate-requests", body);
50: return apiGet(`/api/certificate-requests${status ? `?status=${status}` : ""}`);
54: return apiGet(`/api/certificate-requests/${id}`);
58: return apiPut<CertificateRequest>(`/api/certificate-requests/${id}/details`, details);
62: return apiPost<CertificateRequest>(`/api/certificate-requests/${id}/submit`, {});
66: return apiPost<CertificateRequest>(`/api/certificate-requests/${id}/approve`, {});
70: return apiPost<CertificateRequest>(`/api/certificate-requests/${id}/reject`, { reason });
```

### `apps/web/src/api/deductions.ts`

```text
32: return apiGet("/api/deduction-types");
35: return apiPost<DeductionType>("/api/deduction-types", { name });
42: return apiPut<DeductionType>(`/api/deduction-types/${id}`, { name, isActive });
45: return apiGet(`/api/deductions?month=${encodeURIComponent(month)}`);
52: return apiPut<MonthDeductions>(`/api/deductions/${encodeURIComponent(month)}`, { workers });
```

### `apps/web/src/api/documentSettings.ts`

```text
30: return apiGet("/api/documents/settings");
33: return apiPut<DocumentSettings>("/api/documents/settings", input);
36: return apiPost<DocumentSettings>(`/api/documents/images/${kind}`, { imageBase64 });
39: await apiDelete(`/api/documents/images/${kind}`);
```

### `apps/web/src/api/finance.ts`

```text
88: return apiGet("/api/finance/accounts?includeInactive=true");
91: return apiPost<FinAccount>("/api/finance/accounts", input);
94: return apiPut<FinAccount>(`/api/finance/accounts/${id}`, input);
97: return apiPost<FinAccount>(`/api/finance/accounts/${id}/${active ? "activate" : "deactivate"}`, {});
101: return apiGet(`/api/finance/categories?includeInactive=${includeInactive}`);
104: return apiPost<FinCategory>("/api/finance/categories", { kind, name });
107: return apiPut<FinCategory>(`/api/finance/categories/${id}`, { name, isActive });
111: return apiGet(`/api/finance/transfers${includeVoided ? "?includeVoided=true" : ""}`);
114: return apiPost<FinTransfer>("/api/finance/transfers", input);
226: const entryPath = (kind: FinEntryKind) => (kind === "Income" ? "/api/finance/income" : "/api/finance/expenses");
266: return apiPost<FinTransfer>(`/api/finance/transfers/${id}/void`, { reason });
279: return apiGet("/api/finance/month-locks");
282: return apiPost<FinMonthLock>(`/api/finance/month-locks/${month}/lock`, {});
285: return apiPost<FinMonthLock>(`/api/finance/month-locks/${month}/unlock`, { reason });
288: return apiGetAnyFile(mine ? `/api/finance/my/attachments/${id}` : `/api/finance/attachments/${id}`);
316: return apiGet(`/api/finance/dashboard?days=${days}`);
422: return apiGet(`/api/finance/reports/summary?from=${from}&to=${to}&granularity=${granularity}`);
425: const path = `/api/finance/reports/summary?from=${from}&to=${to}&format=${format}&granularity=${granularity}`;
478: return apiGet("/api/finance/partners");
481: return apiPost<FinPartner>("/api/finance/partners", input);
484: return apiPut<FinPartner>(`/api/finance/partners/${id}`, input);
487: return apiGet(`/api/finance/capital${filterQuery(filter)}`);
503: return apiPostForm<FinCapitalEntry>(`/api/finance/capital/${kind === "Capital" ? "contributions" : "returns"}`, capitalForm(input));
506: return apiPutForm<FinCapitalEntry>(`/api/finance/capital/${id}`, capitalForm(input));
509: return apiPost<FinCapitalEntry>(`/api/finance/capital/${id}/void`, { reason });
542: return apiGet(`/api/finance/payees${text ? `?${text}` : ""}`);
545: return apiPost<FinPayee>("/api/finance/payees", input);
548: return apiPut<FinPayee>(`/api/finance/payees/${id}`, input);
630: return apiGet(`/api/finance/cheques${text ? `?${text}` : ""}`);
633: return apiGet("/api/finance/cheques/summary");
636: return apiPost<FinCheque>("/api/finance/cheques", input);
639: return apiPut<FinCheque>(`/api/finance/cheques/${id}`, input);
642: return apiPost<FinCheque>(`/api/finance/cheques/${id}/status`, { status, date, note });
646: return apiPost<FinEntry>(`/api/finance/expenses/${id}/approve`, {});
649: return apiPost<FinEntry>(`/api/finance/expenses/${id}/reject`, { reason });
659: return apiGet("/api/finance/submitters");
662: return apiPut<FinSubmitter>(`/api/finance/submitters/${userId}`, { canSubmit });
673: return apiGet("/api/finance/my/options");
676: return apiGet("/api/finance/my/expenses");
679: return apiPostForm<FinEntry>("/api/finance/my/expenses", entryForm(input));
704: const importPath = (kind: FinEntryKind) => `/api/finance/import/${kind === "Income" ? "income" : "expenses"}`;
791: return apiGet(`/api/finance/ledger/trial-balance${asOf ? `?asOf=${asOf}` : ""}`);
794: return apiGet("/api/finance/ledger/accounts");
797: return apiGet(`/api/finance/ledger/accounts/${id}/statement?from=${from}&to=${to}`);
804: return apiGet(`/api/finance/ledger/journals${text ? `?${text}` : ""}`);
807: return apiGet("/api/finance/ledger/check");
817: return apiPost<LedgerAccount>("/api/finance/ledger/accounts", input);
820: return apiPut<LedgerAccount>(`/api/finance/ledger/accounts/${id}`, input);
829: return apiPost<Journal>("/api/finance/ledger/journals", input);
832: return apiPost<Journal>(`/api/finance/ledger/journals/${id}/reverse`, { reason });
843: return apiGet("/api/finance/ledger/mappings");
846: return apiPut<LedgerMapping>(`/api/finance/ledger/mappings/${kind}/${id}`, { ledgerAccountId });
855: export const downloadTrialBalance = (format: LedgerFile, asOf?: string) => ledgerDownload(`/api/finance/ledger/trial-balance${asOf ? `?asOf=${asOf}` : ""}`, format);
856: export const downloadLedger = (id: number, from: string, to: string, format: LedgerFile) => ledgerDownload(`/api/finance/ledger/accounts/${id}/statement?from=${from}&to=${to}`, format);
857: export const downloadJournals = (format: LedgerFile) => ledgerDownload("/api/finance/ledger/journals", format);
889: return apiGet(`/api/finance/ledger/profit-and-loss?from=${from}&to=${to}`);
892: return apiGet(`/api/finance/ledger/balance-sheet?asOf=${asOf}`);
894: export const downloadProfitAndLoss = (from: string, to: string, format: LedgerFile) => ledgerDownload(`/api/finance/ledger/profit-and-loss?from=${from}&to=${to}`, format);
895: export const downloadBalanceSheet = (asOf: string, format: LedgerFile) => ledgerDownload(`/api/finance/ledger/balance-sheet?asOf=${asOf}`, format);
906: return apiGet("/api/finance/tax-types");
910: return apiPut<FinCategory>(`/api/finance/categories/${categoryId}/tax-default`, { taxTypeId });
914: export const getFinanceTaxPeriod = () => apiGet<FinanceTaxPeriodSettings>("/api/finance/tax-period");
915: export const saveFinanceTaxPeriod = (value: FinanceTaxPeriodSettings) => apiPut<FinanceTaxPeriodSettings>("/api/finance/tax-period", value);
942: return apiGet(`/api/finance/reports/vat?from=${from}&to=${to}`);
945: const path = `/api/finance/reports/vat?from=${from}&to=${to}&format=${format}`;
966: return apiGet<FinYear[]>("/api/finance/ledger/years");
969: return apiPost<FinYear>(`/api/finance/ledger/years/${year}/close`, {});
972: return apiPost<FinYear>(`/api/finance/ledger/years/${year}/reopen`, { reason });
1002: return apiGet<ReceivablesReport>(`/api/finance/ledger/receivables${asOf ? `?asOf=${asOf}` : ""}`);
1063: return apiGet<FinBill[]>(`/api/finance/bills?${params.toString()}`);
1066: return apiPost<FinBill>("/api/finance/bills", input);
1069: return apiPost<FinBill>(`/api/finance/bills/${id}/pay`, input);
1072: return apiPost<FinBill>(`/api/finance/bills/${id}/payments/${entryId}/remove`, { reason });
1075: return apiPost<FinBill>(`/api/finance/bills/${id}/void`, { reason });
1098: return apiGet<PayablesReport>(`/api/finance/ledger/payables${asOf ? `?asOf=${asOf}` : ""}`);
1130: return apiGet<RecurringJournal[]>("/api/finance/ledger/recurring");
1133: return apiPost<RecurringJournal>("/api/finance/ledger/recurring", input);
1136: return apiPost<RecurringJournal>(`/api/finance/ledger/recurring/${id}/stop`, {});
1139: return apiPost<RecurringRunResult>("/api/finance/ledger/recurring/post-due", {});
1145: return apiPostForm<FinBill>(`/api/finance/bills/${id}/files`, form);
1148: return apiDeleteJson<FinBill>(`/api/finance/bills/${id}/files/${fileId}`, {});
1151: return apiGetAnyFile(`/api/finance/bills/files/${fileId}`);
1174: return apiGet<FinAttention>("/api/finance/attention");
1188: return apiGet<{ hits: FinSearchHit[] }>(`/api/finance/search?q=${encodeURIComponent(q)}`);
```

### `apps/web/src/api/invoices.ts`

```text
143: return apiGet(`/api/invoices${query(filters)}`);
146: return apiGet(`/api/invoices/${id}`);
149: return apiPost<Invoice>("/api/invoices", input);
152: return apiPut<Invoice>(`/api/invoices/${id}`, input);
155: return apiDelete(`/api/invoices/${id}`);
158: return apiPost<Invoice>(`/api/invoices/${id}/duplicate`, {});
162: return apiPost<Invoice>(`/api/invoices/${id}/issue`, number ? { number } : {});
165: return apiPost<Invoice>(`/api/invoices/${id}/cancel`, { reason });
168: return apiPost<Invoice>(`/api/invoices/${id}/payments`, input);
172: await apiDelete(`/api/invoices/${id}/payments/${paymentId}`);
176: return apiGetBlob(`/api/invoices/${id}/pdf`);
179: return apiGetFile(`/api/invoices/export${query(filters)}`, "text/csv");
183: return apiGet(`/api/invoice-clients${includeInactive ? "?includeInactive=true" : ""}`);
186: return apiPost<InvoiceClient>("/api/invoice-clients", input);
189: return apiPut<InvoiceClient>(`/api/invoice-clients/${id}`, input);
```

### `apps/web/src/api/leave.ts`

```text
41: return apiGet(`/api/leave${query.size ? `?${query}` : ""}`);
44: return apiPost("/api/leave", input);
50: const path = `/api/leave/export/${format}?${query}`;
55: return apiGetFile(`/api/leave/${id}/attachment`, "image/jpeg");
58: return apiPost(`/api/leave/${id}/approve`, undefined);
61: return apiPost(`/api/leave/${id}/reject`, undefined);
64: return apiDelete(`/api/leave/${id}`);
87: return apiGet("/api/leave/balances");
```

### `apps/web/src/api/letters.ts`

```text
110: return apiPost<LetterDocument>("/api/letters/preview", request, signal);
120: return apiGet<LetterSummary[]>(`/api/letters${text ? `?${text}` : ""}`);
124: return apiGet<LetterRecord>(`/api/letters/${id}`);
128: return apiGetBlob(`/api/letters/${id}/pdf`);
137: return await apiGetFile(`/api/letters/images/${kind}`, type);
```

### `apps/web/src/api/payroll.ts`

```text
47: return apiGet(`/api/payroll?month=${encodeURIComponent(month)}`);
51: `/api/payroll/pdf?month=${encodeURIComponent(month)}&revision=${encodeURIComponent(revision)}`,
58: return apiPost(`/api/payroll/${encodeURIComponent(month)}/finalise`, {
66: return apiDeleteJson(`/api/payroll/${encodeURIComponent(month)}/finalise`, {
73: const base = `/api/payroll/${encodeURIComponent(month)}/payslips`;
```

### `apps/web/src/api/push.ts`

```text
8: export const getPushConfig = () => apiGet<PushConfig>("/api/push/config");
10: apiPost("/api/push/subscribe", { endpoint: subscription.endpoint, keys: subscription.keys });
11: export const removePushDevice = (endpoint: string) => apiPost("/api/push/unsubscribe", { endpoint });
```

### `apps/web/src/api/settings.ts`

```text
16: return apiGet<PayrollSettings>("/api/settings/payroll");
21: return apiPut<PayrollSettings>("/api/settings/payroll", body);
```

### `apps/web/src/api/siteProgress.ts`

```text
127: return apiGet(`/api/site-projects${includeInactive ? "?includeInactive=true" : ""}`);
130: return apiPost<SiteProject>("/api/site-projects", { name });
133: return apiPut<SiteProject>(`/api/site-projects/${id}`, { name, isActive });
137: return apiGet(`/api/site-progress/${projectId}`);
140: return apiPut<SiteReport>(`/api/site-progress/${projectId}`, { floors });
143: return apiGetBlob(`/api/site-progress/${projectId}/pdf`);
146: return apiGetFile(`/api/site-progress/${projectId}/csv`, "text/csv");
```

### `apps/web/src/api/staff.ts`

```text
220: export const getMyStaff = (signal?: AbortSignal) => apiGet<StaffMe>("/api/staff/me", signal);
221: export const punch = (input: PunchInput) => apiPost<StaffMe>("/api/staff/me/punch", input);
222: export const getMyDays = (from: string, to: string) => apiGet<StaffDay[]>(`/api/staff/me/days?from=${from}&to=${to}`);
223: export const getMyDay = (date: string) => apiGet<StaffDayDetail>(`/api/staff/me/day?date=${date}`);
224: export const getMyLeave = () => apiGet<StaffMyLeave>("/api/staff/me/leave");
225: export const requestLeave = (input: LeaveRequestInput) => apiPost<StaffLeave>("/api/staff/me/leave", input);
226: export const cancelMyLeave = (id: number) => apiPost<StaffLeave>(`/api/staff/me/leave/${id}/cancel`, undefined);
229: export const getSelfie = (punchId: number) => apiGetFile(`/api/staff/punches/${punchId}/selfie`, "image/jpeg");
233: export const getStaffDashboard = () => apiGet<StaffDashboard>("/api/staff/dashboard");
238: return apiGet<StaffDayRow[]>(`/api/staff/attendance?${query}`);
241: export const getStaffDetail = (workerId: number, date: string) => apiGet<StaffDayDetail>(`/api/staff/attendance/${workerId}?date=${date}`);
251: export const addManualPunch = (input: ManualPunchInput) => apiPost<StaffDayDetail>("/api/staff/punches", input);
252: export const voidPunch = (id: number, reason: string) => apiPost<StaffDayDetail>(`/api/staff/punches/${id}/void`, { reason });
262: apiGet<StaffReport>(`/api/staff/report?${reportQuery(from, to, department, workerId)}`);
265: const path = `/api/staff/report/export/${format}?${reportQuery(from, to, department)}`;
271: export const getStaffSettings = () => apiGet<StaffSettings>("/api/staff/settings");
272: export const saveStaffSettings = (settings: StaffSettings) => apiPut<StaffSettings>("/api/staff/settings", settings);
273: export const listHolidays = (year?: number) => apiGet<Holiday[]>(`/api/staff/holidays${year ? `?year=${year}` : ""}`);
276: apiPost<Holiday>("/api/staff/holidays", endDate ? { date, name, endDate } : { date, name });
277: export const deleteHoliday = (id: number) => apiDelete(`/api/staff/holidays/${id}`);
281: export const listLinkableUsers = () => apiGet<LinkableUser[]>("/api/staff/linkable-users");
283: apiPost<LinkableUser>(`/api/staff/employees/${workerId}/login`, { username, password });
285: apiPost<LinkableUser>(`/api/staff/employees/${workerId}/login`, { linkUserId });
286: export const removeEmployeeLogin = (workerId: number) => apiDelete(`/api/staff/employees/${workerId}/login`);
290: export const listLeaveTypes = () => apiGet<StaffLeaveType[]>("/api/staff/leave-types");
292: apiPost<StaffLeaveType>("/api/staff/leave-types", { name, yearlyDays, requiresDocument });
294: apiPut<StaffLeaveType>(`/api/staff/leave-types/${id}`, { name, yearlyDays, isActive, requiresDocument });
301: return apiGet<StaffLeave[]>(`/api/staff/leave${query.size ? `?${query}` : ""}`);
305: apiGet<StaffLeaveBalanceRow[]>(`/api/staff/leave/balances?year=${year}${department ? `&department=${encodeURIComponent(department)}` : ""}`);
307: export const approveStaffLeave = (id: number, note: string) => apiPost<StaffLeave>(`/api/staff/leave/${id}/approve`, { note });
308: export const rejectStaffLeave = (id: number, note: string) => apiPost<StaffLeave>(`/api/staff/leave/${id}/reject`, { note });
322: const path = `/api/staff/leave/export/${format}?${query}`;
361: export const getStaffPayroll = (month: string) => apiGet<StaffPayrollSummary>(`/api/staff/payroll?month=${month}`);
364: const path = `/api/staff/payroll/export/${format}?month=${month}`;
387: export const getMyProfile = () => apiGet<StaffProfile>("/api/staff/me/profile");
391: apiGetFile(own ? `/api/staff/me/leave/${id}/attachment` : `/api/staff/leave/${id}/attachment`, "image/jpeg");
395: return apiGetBlob(`/api/staff/payroll/payslip?month=${month}${workerId ? `&workerId=${workerId}` : ""}`);
400: export const getMyLetters = () => apiGet<import("./certificateRequests").CertificateRequest[]>("/api/staff/me/letters");
402: apiPost<import("./certificateRequests").CertificateRequest>("/api/staff/me/letters", { letterType, reason });
403: export const getMyLetterPdf = (id: number) => apiGetBlob(`/api/staff/me/letters/${id}/pdf`);
```

### `apps/web/src/api/users.ts`

```text
34: return apiGet<ManagedUser[]>("/api/users");
38: return apiPost<ManagedUser>("/api/users", input);
42: return apiPut<ManagedUser>(`/api/users/${id}`, input);
46: return apiPost(`/api/users/${id}/reset-password`, { password });
50: return apiDelete(`/api/users/${id}`);
```

### `apps/web/src/api/workers.ts`

```text
109: return apiGet<Worker[]>(`/api/workers?includeInactive=${includeInactive}`);
114: const response = await apiGet<{ workerCode: string }>("/api/workers/next-code");
119: return apiPost<Worker>("/api/workers", input);
123: return apiPut<Worker>(`/api/workers/${id}`, input);
128: return apiGetFile(`/api/workers/${id}/photo`, "image/jpeg");
133: return apiGetBlob(`/api/workers/${id}/profile/pdf`);
137: return apiPost<Worker>(`/api/workers/${id}/deactivate`, undefined);
141: return apiPost<Worker>(`/api/workers/${id}/activate`, undefined);
146: return apiDelete(`/api/workers/${id}`);
```

## Server route and action policy index

Controller route, HTTP attribute and authorization declarations are included together. Read-only Viewer handling and EmployeeScope middleware also apply; these declarations alone are not the full policy evaluation.

### `apps/api/Controllers/AttendanceController.cs`

```text
11: [Route("api/attendance")]
14: [HttpGet]
15: [Authorize(Policy = Policies.AnyUser)]
18: [HttpPut("{date}")]
19: [Authorize(Policy = Policies.SupervisorOrAbove)]
33: [HttpDelete("{date}/{workerId:int}")]
34: [Authorize(Policy = Policies.SupervisorOrAbove)]
37: [HttpPost("{date}/approve")]
38: [Authorize(Policy = Policies.ManagerOrAdmin)]
42: [HttpPost("{date}/reject")]
43: [Authorize(Policy = Policies.ManagerOrAdmin)]
55: [HttpGet("{date}/export/pdf")]
56: [Authorize(Policy = Policies.AnyUser)]
59: [HttpGet("{date}/export/excel")]
60: [Authorize(Policy = Policies.AnyUser)]
63: [HttpGet("export/{format}")]
64: [Authorize(Policy = Policies.AnyUser)]
98: [HttpGet("summary")]
99: [Authorize(Policy = Policies.AnyUser)]
103: [HttpGet("trend")]
104: [Authorize(Policy = Policies.AnyUser)]
```

### `apps/api/Controllers/AuthController.cs`

```text
15: [Route("api/auth")]
18: [HttpPost("login")]
41: [HttpGet("me")]
42: [Authorize(Policy = Policies.AnyUser)]
59: [HttpPost("change-password")]
60: [Authorize(Policy = Policies.AnyUser)]
```

### `apps/api/Controllers/CertificateRequestsController.cs`

```text
15: [Route("api/certificate-requests")]
18: [HttpPost]
19: [Authorize(Policy = Policies.SupervisorOrAbove)]
23: [HttpGet]
24: [Authorize(Policy = Policies.AnyUser)]
31: [HttpGet("{id:int}")]
32: [Authorize(Policy = Policies.ManagerAdminOrHr)]
37: [HttpPut("{id:int}/details")]
38: [Authorize(Policy = Policies.ManagerAdminOrHr)]
41: [HttpPost("{id:int}/submit")]
42: [Authorize(Policy = Policies.ManagerAdminOrHr)]
45: [HttpPost("{id:int}/approve")]
46: [Authorize(Policy = Policies.ManagerOrAdmin)]
49: [HttpPost("{id:int}/reject")]
50: [Authorize(Policy = Policies.ManagerOrAdmin)]
```

### `apps/api/Controllers/DeductionsController.cs`

```text
10: [Route("api/deductions")]
13: [HttpGet]
14: [Authorize(Policy = Policies.ManagerAdminOrHr)]
22: [HttpPut("{month}")]
23: [Authorize(Policy = Policies.ManagerAdminOrHr)]
```

### `apps/api/Controllers/DeductionTypesController.cs`

```text
10: [Route("api/deduction-types")]
13: [HttpGet]
14: [Authorize(Policy = Policies.ManagerAdminOrHr)]
17: [HttpPost]
18: [Authorize(Policy = Policies.ManagerAdminOrHr)]
22: [HttpPut("{id:int}")]
23: [Authorize(Policy = Policies.ManagerAdminOrHr)]
```

### `apps/api/Controllers/DocumentSettingsController.cs`

```text
10: [Route("api/documents")]
13: [HttpGet("settings")]
14: [Authorize(Policy = Policies.ManagerAdminOrHr)]
17: [HttpPut("settings")]
18: [Authorize(Policy = Policies.ManagerOrAdmin)]
22: [HttpGet("images/{kind}")]
23: [Authorize(Policy = Policies.ManagerAdminOrHr)]
32: [HttpPost("images/{kind}")]
33: [Authorize(Policy = Policies.ManagerOrAdmin)]
36: [HttpDelete("images/{kind}")]
37: [Authorize(Policy = Policies.ManagerOrAdmin)]
```

### `apps/api/Controllers/FinanceAttentionController.cs`

```text
10: [Route("api/finance/attention")]
13: [HttpGet]
14: [Authorize(Policy = Policies.Finance)]
```

### `apps/api/Controllers/FinanceBillsController.cs`

```text
12: [Route("api/finance/bills")]
24: [HttpGet]
25: [Authorize(Policy = Policies.Finance)]
28: [HttpGet("{id:int}")]
29: [Authorize(Policy = Policies.Finance)]
32: [HttpPost]
33: [Authorize(Policy = Policies.Finance)]
36: [HttpPost("{id:int}/pay")]
37: [Authorize(Policy = Policies.Finance)]
40: [HttpPost("{id:int}/payments/{entryId:int}/remove")]
41: [Authorize(Policy = Policies.Finance)]
44: [HttpPost("{id:int}/files")]
45: [Authorize(Policy = Policies.Finance)]
49: [HttpDelete("{id:int}/files/{fileId:int}")]
50: [Authorize(Policy = Policies.Finance)]
53: [HttpGet("files/{fileId:int}")]
54: [Authorize(Policy = Policies.Finance)]
64: [HttpPost("{id:int}/void")]
65: [Authorize(Policy = Policies.Finance)]
```

### `apps/api/Controllers/FinanceController.cs`

```text
14: [Route("api/finance")]
26: [HttpGet("dashboard")]
27: [Authorize(Policy = Policies.Finance)]
34: [HttpGet("import/{kind}/template")]
35: [Authorize(Policy = Policies.Finance)]
42: [HttpPost("import/{kind}")]
43: [Authorize(Policy = Policies.Finance)]
56: [HttpGet("submitters")]
57: [Authorize(Policy = Policies.Finance)]
60: [HttpPut("submitters/{userId:int}")]
61: [Authorize(Policy = Policies.Finance)]
64: [HttpPost("expenses/{id:int}/approve")]
65: [Authorize(Policy = Policies.Finance)]
68: [HttpPost("expenses/{id:int}/reject")]
69: [Authorize(Policy = Policies.Finance)]
74: [HttpGet("tax-types")]
75: [Authorize(Policy = Policies.Finance)]
79: [HttpGet("reports/vat")]
80: [Authorize(Policy = Policies.Finance)]
91: [HttpPut("categories/{id:int}/tax-default")]
92: [Authorize(Policy = Policies.Finance)]
97: [HttpGet("cheques")]
98: [Authorize(Policy = Policies.Finance)]
104: [HttpGet("cheques/summary")]
105: [Authorize(Policy = Policies.Finance)]
108: [HttpGet("cheques/{id:int}")]
109: [Authorize(Policy = Policies.Finance)]
112: [HttpPost("cheques")]
113: [Authorize(Policy = Policies.Finance)]
116: [HttpPut("cheques/{id:int}")]
117: [Authorize(Policy = Policies.Finance)]
120: [HttpPost("cheques/{id:int}/status")]
121: [Authorize(Policy = Policies.Finance)]
126: [HttpGet("payees")]
127: [Authorize(Policy = Policies.Finance)]
130: [HttpPost("payees")]
131: [Authorize(Policy = Policies.Finance)]
134: [HttpPut("payees/{id:int}")]
135: [Authorize(Policy = Policies.Finance)]
140: [HttpGet("partners")]
141: [Authorize(Policy = Policies.Finance)]
144: [HttpPost("partners")]
145: [Authorize(Policy = Policies.Finance)]
148: [HttpPut("partners/{id:int}")]
149: [Authorize(Policy = Policies.Finance)]
153: [HttpGet("capital")]
154: [Authorize(Policy = Policies.Finance)]
159: [HttpPost("capital/contributions")]
160: [Authorize(Policy = Policies.Finance)]
165: [HttpPost("capital/returns")]
166: [Authorize(Policy = Policies.Finance)]
171: [HttpGet("capital/{id:int}")]
172: [Authorize(Policy = Policies.Finance)]
177: [HttpPut("capital/{id:int}")]
178: [Authorize(Policy = Policies.Finance)]
184: [HttpPost("capital/{id:int}/void")]
185: [Authorize(Policy = Policies.Finance)]
193: [HttpGet("reports/summary")]
194: [Authorize(Policy = Policies.Finance)]
218: [HttpGet("accounts")]
219: [Authorize(Policy = Policies.Finance)]
222: [HttpPost("accounts")]
223: [Authorize(Policy = Policies.Finance)]
227: [HttpPut("accounts/{id:int}")]
228: [Authorize(Policy = Policies.Finance)]
232: [HttpPost("accounts/{id:int}/deactivate")]
233: [Authorize(Policy = Policies.Finance)]
236: [HttpPost("accounts/{id:int}/activate")]
237: [Authorize(Policy = Policies.Finance)]
242: [HttpGet("categories")]
243: [Authorize(Policy = Policies.Finance)]
247: [HttpPost("categories")]
248: [Authorize(Policy = Policies.Finance)]
252: [HttpPut("categories/{id:int}")]
253: [Authorize(Policy = Policies.Finance)]
259: [HttpGet("expenses")]
260: [Authorize(Policy = Policies.Finance)]
266: [HttpGet("expenses/{id:int}")]
267: [Authorize(Policy = Policies.Finance)]
270: [HttpPost("expenses")]
271: [Authorize(Policy = Policies.Finance)]
276: [HttpPut("expenses/{id:int}")]
277: [Authorize(Policy = Policies.Finance)]
282: [HttpPost("expenses/{id:int}/void")]
283: [Authorize(Policy = Policies.Finance)]
287: [HttpGet("expenses/parties")]
288: [Authorize(Policy = Policies.Finance)]
293: [HttpGet("income")]
294: [Authorize(Policy = Policies.Finance)]
300: [HttpGet("income/{id:int}")]
301: [Authorize(Policy = Policies.Finance)]
304: [HttpPost("income")]
305: [Authorize(Policy = Policies.Finance)]
310: [HttpPut("income/{id:int}")]
311: [Authorize(Policy = Policies.Finance)]
316: [HttpPost("income/{id:int}/void")]
317: [Authorize(Policy = Policies.Finance)]
321: [HttpGet("income/parties")]
322: [Authorize(Policy = Policies.Finance)]
325: [HttpGet("attachments/{id:int}")]
326: [Authorize(Policy = Policies.Finance)]
338: [HttpGet("month-locks")]
339: [Authorize(Policy = Policies.Finance)]
342: [HttpPost("month-locks/{month}/lock")]
343: [Authorize(Policy = Policies.Finance)]
346: [HttpPost("month-locks/{month}/unlock")]
347: [Authorize(Policy = Policies.Finance)]
353: [HttpGet("transfers")]
354: [Authorize(Policy = Policies.Finance)]
359: [HttpPut("transfers/{id:int}")]
360: [Authorize(Policy = Policies.Finance)]
364: [HttpPost("transfers/{id:int}/void")]
365: [Authorize(Policy = Policies.Finance)]
369: [HttpPost("transfers")]
370: [Authorize(Policy = Policies.Finance)]
```

### `apps/api/Controllers/FinanceSearchController.cs`

```text
10: [Route("api/finance/search")]
13: [HttpGet]
14: [Authorize(Policy = Policies.Finance)]
```

### `apps/api/Controllers/FinanceSubmitController.cs`

```text
17: [Route("api/finance/my")]
31: [HttpGet("options")]
32: [Authorize(Policy = Policies.FinanceSubmit)]
52: [HttpGet("expenses")]
53: [Authorize(Policy = Policies.FinanceSubmit)]
57: [HttpPost("expenses")]
58: [Authorize(Policy = Policies.FinanceSubmit)]
63: [HttpGet("attachments/{id:int}")]
64: [Authorize(Policy = Policies.FinanceSubmit)]
```

### `apps/api/Controllers/FinanceTaxSettingsController.cs`

```text
13: [Route("api/finance/tax-period")]
16: [HttpGet]
17: [Authorize(Policy = Policies.Finance)]
24: [HttpPut]
25: [Authorize(Roles = Roles.Administrator + "," + Roles.Manager)]
```

### `apps/api/Controllers/HealthController.cs`

```text
11: [Route("api/health")]
14: [HttpGet]
```

### `apps/api/Controllers/InvoiceClientsController.cs`

```text
9: [Route("api/invoice-clients")]
12: [HttpGet]
13: [Authorize(Policy = Policies.ManagerAdminOrHr)]
16: [HttpPost]
17: [Authorize(Policy = Policies.ManagerOrAdmin)]
20: [HttpPut("{id:int}")]
21: [Authorize(Policy = Policies.ManagerOrAdmin)]
```

### `apps/api/Controllers/InvoicesController.cs`

```text
10: [Route("api/invoices")]
13: [HttpGet]
14: [Authorize(Policy = Policies.ManagerAdminOrHr)]
19: [HttpGet("export")]
20: [Authorize(Policy = Policies.ManagerAdminOrHr)]
31: [HttpGet("{id:int}")]
32: [Authorize(Policy = Policies.ManagerAdminOrHr)]
35: [HttpGet("{id:int}/pdf")]
36: [Authorize(Policy = Policies.ManagerAdminOrHr)]
53: [HttpPost]
54: [Authorize(Policy = Policies.ManagerOrAdmin)]
57: [HttpPut("{id:int}")]
58: [Authorize(Policy = Policies.ManagerOrAdmin)]
61: [HttpDelete("{id:int}")]
62: [Authorize(Policy = Policies.ManagerOrAdmin)]
65: [HttpPost("{id:int}/duplicate")]
66: [Authorize(Policy = Policies.ManagerOrAdmin)]
69: [HttpPost("{id:int}/issue")]
70: [Authorize(Policy = Policies.ManagerOrAdmin)]
73: [HttpPost("{id:int}/cancel")]
74: [Authorize(Policy = Policies.ManagerOrAdmin)]
77: [HttpPost("{id:int}/payments")]
78: [Authorize(Policy = Policies.ManagerOrAdmin)]
81: [HttpDelete("{id:int}/payments/{paymentId:int}")]
82: [Authorize(Policy = Policies.ManagerOrAdmin)]
```

### `apps/api/Controllers/LeaveController.cs`

```text
11: [Route("api/leave")]
15: [HttpGet("export/{format:regex(^(pdf|excel)$)}")]
16: [Authorize(Policy = Policies.AnyUser)]
34: [HttpGet("balances")]
35: [Authorize(Policy = Policies.AnyUser)]
38: [HttpGet]
39: [Authorize(Policy = Policies.AnyUser)]
43: [HttpPost]
44: [Authorize(Policy = Policies.SupervisorOrAbove)]
55: [HttpGet("{id:int}/attachment")]
56: [Authorize(Policy = Policies.AnyUser)]
66: [HttpPost("{id:int}/approve")]
67: [Authorize(Policy = Policies.ManagerOrAdmin)]
70: [HttpPost("{id:int}/reject")]
71: [Authorize(Policy = Policies.ManagerOrAdmin)]
85: [HttpDelete("{id:int}")]
86: [Authorize(Policy = Policies.SupervisorOrAbove)]
```

### `apps/api/Controllers/LedgerController.cs`

```text
12: [Route("api/finance/ledger")]
46: [HttpGet("accounts")]
47: [Authorize(Policy = Policies.Finance)]
50: [HttpPost("accounts")]
51: [Authorize(Policy = Policies.Finance)]
54: [HttpPut("accounts/{id:int}")]
55: [Authorize(Policy = Policies.Finance)]
58: [HttpGet("trial-balance")]
59: [Authorize(Policy = Policies.Finance)]
65: [HttpGet("profit-and-loss")]
66: [Authorize(Policy = Policies.Finance)]
70: [HttpGet("balance-sheet")]
71: [Authorize(Policy = Policies.Finance)]
77: [HttpGet("accounts/{id:int}/statement")]
78: [Authorize(Policy = Policies.Finance)]
82: [HttpGet("journals")]
83: [Authorize(Policy = Policies.Finance)]
90: [HttpPost("journals")]
91: [Authorize(Policy = Policies.Finance)]
94: [HttpPost("journals/{id:int}/reverse")]
95: [Authorize(Policy = Policies.Finance)]
99: [HttpGet("check")]
100: [Authorize(Policy = Policies.Finance)]
103: [HttpGet("mappings")]
104: [Authorize(Policy = Policies.Finance)]
108: [HttpPut("mappings/{kind}/{id:int}")]
109: [Authorize(Policy = Policies.AdminOnly)]
113: [HttpGet("years")]
114: [Authorize(Policy = Policies.Finance)]
118: [HttpPost("years/{year:int}/close")]
119: [Authorize(Policy = Policies.Finance)]
123: [HttpPost("years/{year:int}/reopen")]
124: [Authorize(Policy = Policies.AdminOnly)]
128: [HttpGet("receivables")]
129: [Authorize(Policy = Policies.Finance)]
133: [HttpGet("payables")]
134: [Authorize(Policy = Policies.Finance)]
138: [HttpGet("recurring")]
139: [Authorize(Policy = Policies.Finance)]
142: [HttpPost("recurring")]
143: [Authorize(Policy = Policies.Finance)]
146: [HttpPost("recurring/{id:int}/stop")]
147: [Authorize(Policy = Policies.Finance)]
151: [HttpPost("recurring/post-due")]
152: [Authorize(Policy = Policies.Finance)]
155: [HttpPost("sync")]
156: [Authorize(Policy = Policies.Finance)]
160: [HttpPost("rebuild")]
161: [Authorize(Policy = Policies.AdminOnly)]
```

### `apps/api/Controllers/LettersController.cs`

```text
14: [Route("api/letters")]
17: [HttpGet]
18: [Authorize(Policy = Policies.ManagerAdminOrHr)]
31: [HttpPost("preview")]
32: [Authorize(Policy = Policies.ManagerAdminOrHr)]
35: [HttpGet("{id:int}")]
36: [Authorize(Policy = Policies.ManagerAdminOrHr)]
39: [HttpGet("{id:int}/pdf")]
40: [Authorize(Policy = Policies.ManagerAdminOrHr)]
58: [HttpGet("images/{kind:regex(^(logo|seal|signature)$)}")]
59: [Authorize(Policy = Policies.ManagerAdminOrHr)]
```

### `apps/api/Controllers/PayrollController.cs`

```text
12: [Route("api/payroll")]
15: [HttpGet]
16: [Authorize(Policy = Policies.ManagerAdminOrHr)]
24: [HttpGet("pdf")]
25: [Authorize(Policy = Policies.ManagerAdminOrHr)]
40: [HttpGet("{month}/payslips/pdf")]
41: [Authorize(Policy = Policies.ManagerAdminOrHr)]
44: [HttpGet("{month}/payslips/{workerId:int}/pdf")]
45: [Authorize(Policy = Policies.ManagerAdminOrHr)]
68: [HttpPost("{month}/finalise")]
69: [Authorize(Policy = Policies.ManagerOrAdmin)]
86: [HttpDelete("{month}/finalise")]
87: [Authorize(Policy = Policies.ManagerOrAdmin)]
```

### `apps/api/Controllers/PushController.cs`

```text
19: [Route("api/push")]
20: [Authorize]
23: [HttpGet("config")]
26: [HttpPost("subscribe")]
52: [HttpPost("unsubscribe")]
```

### `apps/api/Controllers/SettingsController.cs`

```text
10: [Route("api/settings")]
13: [HttpGet("payroll")]
14: [Authorize(Policy = Policies.AnyUser)]
19: [HttpPut("payroll")]
20: [Authorize(Policy = Policies.ManagerOrAdmin)]
```

### `apps/api/Controllers/SiteProgressController.cs`

```text
12: [Route("api/site-projects")]
15: [HttpGet]
16: [Authorize(Policy = Policies.SiteProgressAccess)]
20: [HttpPost]
21: [Authorize(Policy = Policies.ManagerOrAdmin)]
25: [HttpPut("{id:int}")]
26: [Authorize(Policy = Policies.ManagerOrAdmin)]
33: [Route("api/site-progress")]
36: [HttpGet("{projectId:int}/dates")]
37: [Authorize(Policy = Policies.SiteProgressAccess)]
40: [HttpGet("{projectId:int}")]
41: [Authorize(Policy = Policies.SiteProgressAccess)]
46: [HttpPut("{projectId:int}")]
47: [Authorize(Policy = Policies.SupervisorOrAbove)]
51: [HttpPut("{projectId:int}/{date}")]
52: [Authorize(Policy = Policies.SupervisorOrAbove)]
68: [HttpDelete("{projectId:int}/{date}")]
69: [Authorize(Policy = Policies.ManagerOrAdmin)]
73: [HttpGet("{projectId:int}/csv")]
74: [Authorize(Policy = Policies.SiteProgressAccess)]
81: [HttpGet("{projectId:int}/pdf")]
82: [Authorize(Policy = Policies.SiteProgressAccess)]
```

### `apps/api/Controllers/StaffController.cs`

```text
13: [Route("api/staff")]
32: [HttpGet("me")]
33: [Authorize(Policy = Policies.AnyUser)]
36: [HttpGet("me/profile")]
37: [Authorize(Policy = Policies.AnyUser)]
40: [HttpPost("me/punch")]
41: [Authorize(Policy = Policies.AnyUser)]
44: [HttpGet("me/days")]
45: [Authorize(Policy = Policies.AnyUser)]
49: [HttpGet("me/day")]
50: [Authorize(Policy = Policies.AnyUser)]
53: [HttpGet("me/leave")]
54: [Authorize(Policy = Policies.AnyUser)]
57: [HttpPost("me/leave")]
58: [Authorize(Policy = Policies.AnyUser)]
70: [HttpGet("me/leave/{id:int}/attachment")]
71: [Authorize(Policy = Policies.AnyUser)]
74: [HttpGet("leave/{id:int}/attachment")]
75: [Authorize(Policy = Policies.ManagerAdminOrHr)]
88: [HttpGet("me/letters")]
89: [Authorize(Policy = Policies.AnyUser)]
96: [HttpPost("me/letters")]
97: [Authorize(Policy = Policies.AnyUser)]
112: [HttpGet("me/letters/{id:int}/pdf")]
113: [Authorize(Policy = Policies.AnyUser)]
132: [HttpPost("me/leave/{id:int}/cancel")]
133: [Authorize(Policy = Policies.AnyUser)]
137: [HttpGet("punches/{id:long}/selfie")]
138: [Authorize(Policy = Policies.AnyUser)]
152: [HttpGet("settings")]
153: [Authorize(Policy = Policies.ManagerAdminOrHr)]
156: [HttpPut("settings")]
157: [Authorize(Policy = Policies.ManagerOrAdmin)]
160: [HttpGet("holidays")]
161: [Authorize(Policy = Policies.ManagerAdminOrHr)]
164: [HttpPost("holidays")]
165: [Authorize(Policy = Policies.ManagerOrAdmin)]
172: [HttpDelete("holidays/{id:int}")]
173: [Authorize(Policy = Policies.ManagerOrAdmin)]
179: [HttpGet("linkable-users")]
180: [Authorize(Policy = Policies.ManagerAdminOrHr)]
184: [HttpPost("employees/{workerId:int}/login")]
185: [Authorize(Policy = Policies.ManagerAdminOrHr)]
193: [HttpDelete("employees/{workerId:int}/login")]
194: [Authorize(Policy = Policies.ManagerOrAdmin)]
200: [HttpGet("dashboard")]
201: [Authorize(Policy = Policies.ManagerAdminOrHr)]
204: [HttpGet("attendance")]
205: [Authorize(Policy = Policies.ManagerAdminOrHr)]
209: [HttpGet("attendance/{workerId:int}")]
210: [Authorize(Policy = Policies.ManagerAdminOrHr)]
214: [HttpPost("punches")]
215: [Authorize(Policy = Policies.ManagerAdminOrHr)]
218: [HttpPost("punches/{id:long}/void")]
219: [Authorize(Policy = Policies.ManagerAdminOrHr)]
222: [HttpGet("report")]
223: [Authorize(Policy = Policies.ManagerAdminOrHr)]
227: [HttpGet("report/export/{format:regex(^(pdf|excel)$)}")]
228: [Authorize(Policy = Policies.ManagerAdminOrHr)]
233: [HttpGet("payroll")]
234: [Authorize(Policy = Policies.ManagerAdminOrHr)]
238: [HttpGet("payroll/payslip")]
239: [Authorize(Policy = Policies.ManagerOrAdmin)]
255: [HttpGet("payroll/export/{format:regex(^(pdf|excel)$)}")]
256: [Authorize(Policy = Policies.ManagerAdminOrHr)]
262: [HttpGet("leave-types")]
263: [Authorize(Policy = Policies.ManagerAdminOrHr)]
266: [HttpPost("leave-types")]
267: [Authorize(Policy = Policies.ManagerOrAdmin)]
274: [HttpPut("leave-types/{id:int}")]
275: [Authorize(Policy = Policies.ManagerOrAdmin)]
278: [HttpGet("leave")]
279: [Authorize(Policy = Policies.ManagerAdminOrHr)]
283: [HttpGet("leave/balances")]
284: [Authorize(Policy = Policies.ManagerAdminOrHr)]
288: [HttpPost("leave/{id:int}/approve")]
289: [Authorize(Policy = Policies.ManagerOrAdmin)]
292: [HttpPost("leave/{id:int}/reject")]
293: [Authorize(Policy = Policies.ManagerOrAdmin)]
308: [HttpGet("leave/export/{format:regex(^(pdf|excel)$)}")]
309: [Authorize(Policy = Policies.ManagerAdminOrHr)]
```

### `apps/api/Controllers/UsersController.cs`

```text
12: [Route("api/users")]
13: [Authorize(Roles = $"{Roles.Administrator},{Roles.Manager}")] // a Partner (Viewer) has no User Manager access
16: [HttpGet]
19: [HttpPost]
26: [HttpPut("{id:int}")]
33: [HttpPost("{id:int}/reset-password")]
40: [HttpDelete("{id:int}")]
```

### `apps/api/Controllers/WorkersController.cs`

```text
11: [Route("api/workers")]
14: [HttpGet]
15: [Authorize(Policy = Policies.AnyUser)]
23: [HttpGet("next-code")]
24: [Authorize(Policy = Policies.AnyUser)]
28: [HttpGet("{id:int}")]
29: [Authorize(Policy = Policies.AnyUser)]
36: [HttpGet("{id:int}/photo")]
37: [Authorize(Policy = Policies.AnyUser)]
46: [HttpGet("{id:int}/profile/pdf")]
47: [Authorize(Policy = Policies.ManagerAdminOrHr)]
63: [HttpPost]
64: [Authorize(Policy = Policies.ManagerOrAdmin)]
73: [HttpPut("{id:int}")]
74: [Authorize(Policy = Policies.ManagerAdminOrHr)]
79: [HttpPost("{id:int}/deactivate")]
80: [Authorize(Policy = Policies.ManagerOrAdmin)]
84: [HttpPost("{id:int}/activate")]
85: [Authorize(Policy = Policies.ManagerOrAdmin)]
89: [HttpDelete("{id:int}")]
90: [Authorize(Policy = Policies.ManagerOrAdmin)]
```

## Finding source anchors

The following excerpts support the source findings. Absence claims (no durable draft, no guard, no independent route) come from whole-component/router inspection and remain scoped to these components.

### `apps/web/src/features/finance/BillDialog.tsx`

```text
24:   const [payeeId, setPayeeId] = useState("");
25:   const [supplier, setSupplier] = useState("");
26:   const [supplierRef, setSupplierRef] = useState("");
27:   const [billDate, setBillDate] = useState(todayInUae());
28:   const [dueDate, setDueDate] = useState(plusDays(todayInUae(), 30));
29:   const [taxTypeId, setTaxTypeId] = useState(taxTypes.find((t) => t.treatment === "Standard")?.id.toString() ?? "");
30:   const [lines, setLines] = useState<Line[]>([{ category: "", amount: "", note: "" }]);

67:     if (parseMoneyInput(recovery) === null || (parseMoneyInput(recovery) ?? -1) < 0 || (parseMoneyInput(recovery) ?? 101) > 100) found.recoverableTaxPercent = "Enter a VAT recovery percentage from 0 to 100.";
68:     if (!supplier.trim()) found.supplierName = "Enter the supplier.";
69:     if (!billDate) found.billDate = "Enter the bill date.";
70:     if (!dueDate) found.dueDate = "Enter the due date.";
71:     else if (billDate && dueDate < billDate) found.dueDate = "The due date cannot be before the bill date.";
72:     if (lines.some((l) => !l.category || (parseMoneyInput(l.amount) ?? 0) <= 0)) found.lines = "Every line needs a category and an amount above zero.";
73:     setErrors(found);
74:     setGeneral(null);
75:     if (Object.keys(found).length > 0) return;
76:     setPending(true);
77:     try {
78:       const saved = await createFinBill({
79:         supplierName: supplier.trim(), payeeId: payeeId ? Number(payeeId) : null, supplierRef: supplierRef.trim(), billDate, dueDate, notes: notes.trim(),
80:         recoverableTaxPercent: parseMoneyInput(recovery)!, taxTypeId: taxTypeId ? Number(taxTypeId) : null, lines: lines.map((l) => ({ categoryId: Number(l.category), amount: parseMoneyInput(l.amount)!, note: l.note.trim() })),
81:       });
82:       if (files.length === 0) return onSaved(saved);

```

### `apps/web/src/features/finance/EntryDialog.tsx`

```text
59:    * "0" is "no VAT recorded", "" is "not chosen yet". A new entry starts on what its category says (never VAT, or a VAT type to offer first), then on what was chosen
60:    * for that category last time, and otherwise asks. Standard rated is never assumed: a salary saved with VAT on it would over-claim in the VAT return.
61:    */
62:   const startingTax = (category: string) => {
63:     const found = categories.find((c) => String(c.id) === category);
64:     if (!found) return "";
65:     if (found.noVat) return "0";
66:     if (found.defaultTaxTypeId) return String(found.defaultTaxTypeId);
67:     try {
68:       return localStorage.getItem(`hrpayroll.finance.catTax.${found.id}`) ?? "";
69:     } catch {
70:       return "";
71:     }
72:   };
73:   const [taxTypeId, setTaxTypeId] = useState(() => (entry ? String(entry.taxTypeId ?? 0) : startingTax(categoryId)));
74:   const [taxTouched, setTaxTouched] = useState(Boolean(entry));
75:   const [taxInclusive, setTaxInclusive] = useState(true);

94: 
95:   useEffect(() => {
96:     let cancelled = false;
97:     if (submitMode) return;   // staff may not read the manager lists; their payees arrive with the form
98:     listFinParties(kind).then((list) => !cancelled && setSuggestions(list)).catch(() => {});
99:     listFinPayees(kind).then((list) => !cancelled && setPayees(list)).catch(() => {});
100:     listFinTaxTypes().then((list) => !cancelled && setTaxTypes(list)).catch(() => {});
101:     return () => {
102:       cancelled = true;
103:     };

170:       else lineInput = parsed.map((l) => ({ categoryId: l.categoryId, amount: l.amount as number, note: l.note || undefined }));
171:     }
172:     if (!accountId) next.accountId = income ? "Choose the account the money went into." : "Choose the account it was paid from.";
173:     if (!party.trim()) next.party = income ? "Enter who it was received from." : "Enter who was paid.";
174:     if (taxTypes.length > 0 && !vatSettlement && taxTypeId === "") next.taxTypeId = "Choose the VAT type, or \"No VAT recorded\" if this carries none.";
175:     if (!income && files.length + keep.length === 0) next.files = "Attach the receipt or supplier invoice.";
176:     setErrors(next);
177:     setGeneral(null);
178:     if (Object.keys(next).length > 0 || value === null) return;
179: 
180:     setPending(true);
181:     try {
182:       const primary = split && lineInput ? [...lineInput].sort((a, b) => b.amount - a.amount)[0].categoryId : Number(categoryId);
183:       const input = { recoverableTaxPercent: income ? 100 : parseMoneyInput(recovery)!, taxTypeId: Number(taxTypeId || 0), taxInclusive, entryDate: date, categoryId: primary, accountId: Number(accountId), party: party.trim(), amount: value, reference: reference.trim(), notes: notes.trim(), files, keepAttachmentIds: keep, payeeId: payeeId ? Number(payeeId) : null, lines: lineInput };
184:       const saved = submitMode ? await submitFinExpense(input) : entry ? await correctFinEntry(kind, entry.id, input) : await createFinEntry(kind, input);

322:         )}
323:         {vatSettlement && <p className="rounded-lg bg-ink-50 px-3 py-2.5 text-sm text-ink-700">This settles VAT with the tax authority. It carries no VAT of its own and is not a cost.</p>}
324:         {taxTypes.length > 0 && !vatSettlement && (
325:           <fieldset className="rounded-lg border border-line p-4">
326:             <legend className="px-1 text-sm font-medium text-ink-800">VAT</legend>
327:             <div className="grid gap-3 sm:grid-cols-2">
328:               <Select label="VAT type" value={taxTypeId} error={errors.taxTypeId} onChange={(e) => { setTaxTypeId(e.target.value); setTaxTouched(true); }}>
329:                 {taxTypeId === "" && <option value="" disabled>Choose VAT type</option>}
330:                 <option value="0">No VAT recorded</option>
331:                 {taxTypes.map((t) => (
332:                   <option key={t.id} value={t.id}>{t.name}{t.rate > 0 ? ` (${t.rate}%)` : ""}</option>
333:                 ))}

```

### `apps/api/Services/Finance/FinanceEntryService.cs`

```text
313:         FinTaxType? taxType = null;
314:         if (!capital && !errors.ContainsKey("amount"))
315:         {
316:             var taxId = form.TaxTypeId is 0 || (category is not null && FinanceRules.IsVatSettlement(category.Id)) ? null : form.TaxTypeId ?? (category is { NoVat: true } ? null : category?.DefaultTaxTypeId);   // settling VAT, and a category that never carries VAT, record none
317:             if (taxId is { } id)
318:             {
319:                 taxType = await db.FinTaxTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == id, ct);
320:                 if (taxType is null || !taxType.IsActive) errors["taxTypeId"] = ["Choose an active VAT type."];

```

### `apps/api/Services/Finance/FinanceBillService.cs`

```text
129:         FinTaxType? tax = null;
130:         if (request.TaxTypeId is { } taxId and not 0)
131:         {
132:             tax = await db.FinTaxTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == taxId, ct);
133:             if (tax is null || !tax.IsActive) errors["taxTypeId"] = ["Choose an active VAT type."];
134:         }
135: 
136:         decimal net = 0m, total = 0m, taxAmount = 0m;
137:         if (errors.Count == 0)

```

### `apps/web/src/features/deductions/DeductionsPage.tsx`

```text
81:   const [types, setTypes] = useState<DeductionType[]>([]);
82:   const [draft, setDraft] = useState<DraftRows>({});
83:   const [loading, setLoading] = useState(true);
84:   const [loadError, setLoadError] = useState<string | null>(null);
85:   const [attempt, setAttempt] = useState(0);
86:   const [saving, setSaving] = useState(false);
87:   const [error, setError] = useState<string | null>(null);
88:   const [success, setSuccess] = useState<string | null>(null);
89:   const [newType, setNewType] = useState("");
90:   const [search, setSearch] = useState("");
91:   const [onlyWithDeductions, setOnlyWithDeductions] = useState(false);
92: 
93:   const activeTypes = useMemo(() => types.filter((t) => t.isActive), [types]);
94:   const dirty = useMemo(() => {
95:     if (!data) return false;
96:     return JSON.stringify(draft) !== JSON.stringify(draftFrom(data));
97:   }, [draft, data]);
98:   const amountOf = (workerId: number, typeId: number) => {

137:   useEffect(() => {
138:     if (!dirty) return;
139:     const beforeUnload = (event: BeforeUnloadEvent) => {
140:       event.preventDefault();
141:       event.returnValue = "";
142:     };
143:     window.addEventListener("beforeunload", beforeUnload);
144:     return () => window.removeEventListener("beforeunload", beforeUnload);
145:   }, [dirty]);

226:             id="deduction-month"
227:             type="month"
228:             value={month}
229:             max={currentMonth()}
230:             disabled={dirty || saving}
231:             onChange={(e) => e.target.value && setMonth(e.target.value)}
232:             className={inputClass}
233:           />
234:           {dirty && <p className="mt-1 text-sm text-amber-900">Save or discard your changes before changing the month.</p>}
235:         </div>

```

### `apps/web/src/features/invoices/InvoiceEditor.tsx`

```text
29: export function InvoiceEditor({ invoice, onSaved, onCancel }: Props) {
30:   const [clients, setClients] = useState<InvoiceClient[]>([]);
31:   const [clientChoice, setClientChoice] = useState<string>(invoice?.clientId ? String(invoice.clientId) : MANUAL);
32:   const [clientName, setClientName] = useState(invoice?.clientName ?? "");
33:   const [clientTrn, setClientTrn] = useState(invoice?.clientTrn ?? "");
34:   const [clientAddress, setClientAddress] = useState(invoice?.clientAddress ?? "");
35:   const [invoiceDate, setInvoiceDate] = useState(invoice?.invoiceDate ?? todayInDubai());
36:   const [dueDate, setDueDate] = useState(invoice?.dueDate ?? todayInDubai());
37:   const [paymentTerms, setPaymentTerms] = useState(invoice?.paymentTerms ?? "");
38:   const [lpoRef, setLpoRef] = useState(invoice?.lpoRef ?? "");
39:   const [pcRef, setPcRef] = useState(invoice?.pcRef ?? "");
40:   const [project, setProject] = useState(invoice?.project ?? "");
41:   const [scope, setScope] = useState(invoice?.scope ?? "");
42:   const [notes, setNotes] = useState(invoice?.notes ?? "");
43:   const [lines, setLines] = useState<LineDraft[]>(
44:     invoice
45:       ? invoice.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), rate: String(l.rate) }))
46:       : [{ description: "", quantity: "1", rate: "0" }],
47:   );
48:   const [errors, setErrors] = useState<Record<string, string>>({});
49:   const [failure, setFailure] = useState<string | null>(null);
50:   const [pending, setPending] = useState(false);

219:         </p>
220:       )}
221:       <div className="flex flex-wrap justify-end gap-3">
222:         <Button variant="secondary" icon={X} onClick={onCancel} disabled={pending}>
223:           Cancel
224:         </Button>
225:         <Button type="submit" icon={pending ? Loader2 : Save} disabled={pending} aria-busy={pending}>
226:           {pending ? "Saving..." : "Save draft"}
227:         </Button>

```

### `apps/web/src/features/invoices/InvoicesPage.tsx`

```text
44: /** Tax invoices: Managers and the Administrator create and issue them; HR can read, print and download. */
45: export function InvoicesPage() {
46:   const { user } = useAuth();
47:   const canWrite = isManagement(user?.role);
48:   const [mode, setMode] = useState<Mode>(() => (canWrite && hasNewParam() ? { kind: "new" } : { kind: "list" }));
49:   useEffect(clearNewParam, []);

133:     return (
134:       <section>
135:         <PageHeader title={mode.kind === "new" ? "New tax invoice" : "Edit draft invoice"} />
136:         <InvoiceEditor
137:           invoice={mode.kind === "edit" ? mode.invoice : undefined}
138:           onSaved={(invoice) => setMode({ kind: "view", invoice })}
139:           onCancel={() => setMode(mode.kind === "edit" ? { kind: "view", invoice: mode.invoice } : { kind: "list" })}
140:         />

```

### `apps/web/src/features/attendance/AttendancePage.tsx`

```text
81:   const [day, setDay] = useState<AttendanceDay | null>(null);
82:   const [settings, setSettings] = useState<PayrollSettings | null>(null);
83:   const [forms, setForms] = useState<AttendanceForm[]>([]);
84:   const [loading, setLoading] = useState(true);
85:   const [loadError, setLoadError] = useState<string | null>(null);
86:   const [attempt, setAttempt] = useState(0);
87:   const [error, setError] = useState<string | null>(null);
88:   const [success, setSuccess] = useState<string | null>(null);
89:   const [pending, setPending] = useState(false);
90:   const [nextDate, setNextDate] = useState<string | null>(null);
91:   const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);
92:   const [rejecting, setRejecting] = useState<AttendanceRow | null>(null);
93:   // Phone only: narrow the list to one state, and remember what "mark all present" overwrote so it can be undone.
94:   const [filter, setFilter] = useState<AttendanceFilter>("all");
95:   const [undo, setUndo] = useState<{ forms: AttendanceForm[]; label: string } | null>(null);

158:   useEffect(() => {
159:     if (!dirty) return;
160:     const beforeUnload = (event: BeforeUnloadEvent) => {
161:       event.preventDefault();
162:       event.returnValue = "";
163:     };
164:     window.addEventListener("beforeunload", beforeUnload);
165:     return () => window.removeEventListener("beforeunload", beforeUnload);

244:   async function save() {
245:     if (!day || !settings || pending || !editable) return;
246:     const errors = forms.flatMap((form, index) => {
247:       if (!changed(form, day.rows[index])) return [];
248:       const message = validateHours(form, settings.maxBasicHoursPerDay);
249:       return message ? [`${day.rows[index].worker.fullName}: ${message}`] : [];
250:     });
251:     if (errors.length) {
252:       setError(errors.join(" "));
253:       return;
254:     }
255:     setPending(true);
256:     setError(null);
257:     setSuccess(null);
258:     setUndo(null);
259:     try {
260:       const saved = await saveAttendance(
261:         date,
262:         forms
263:           .filter((form, index) => changed(form, day.rows[index]))
264:           .map(formInput),
265:       );
266:       setDay(saved);

516:                       onResubmit={resubmit}
517:                     />
518:                   )}
519:                   {editable && (
520:                     <p className="px-1 text-center text-[0.8125rem] text-ink-600">
521:                       {showPay ? "Workers left unmarked are not paid for the day." : "Workers left unmarked get no hours for the day."}
522:                     </p>
523:                   )}

```

### `apps/web/src/features/attendance/AttendanceNavigationGuard.tsx`

```text
16:   const blocker = useBlocker(dirty);
17:   useEffect(() => {
18:     if (blocker.state === "blocked" && !dirty && !pending) blocker.proceed();
19:   }, [blocker, dirty, pending]);
20:   return (
21:     <ConfirmDialog
22:       open={blocker.state === "blocked"}
23:       title="Discard unsaved changes?"
24:       message={`Your ${subject} have not been saved. Leaving this page will discard them.`}
25:       confirmLabel="Discard changes"
26:       pending={pending}
27:       onCancel={() => blocker.state === "blocked" && blocker.reset()}
28:       onConfirm={() => blocker.state === "blocked" && blocker.proceed()}
29:     />
30:   );
31: }

```

### `apps/web/src/features/progress/SiteProgressPage.tsx`

```text
60:   const [projectId, setProjectId] = useState<number | null>(null);
61:   const [report, setReport] = useState<SiteReport | null>(null);
62:   const [floors, setFloors] = useState<SiteFloor[]>([]);
63:   const [loading, setLoading] = useState(false);
64:   const [loadError, setLoadError] = useState<string | null>(null);
65:   const [failure, setFailure] = useState<string | null>(null);
66:   const [success, setSuccess] = useState<string | null>(null);
67:   const [saving, setSaving] = useState(false);
68:   const [search, setSearch] = useState("");
69:   const [wirFilter, setWirFilter] = useState<WirFilter>("all");
70:   const [completionFilter, setCompletionFilter] = useState<CompletionFilter>("all");
71:   const [alignmentFilter, setAlignmentFilter] = useState<AlignmentFilter>("all");
72:   const [filtersOpen, setFiltersOpen] = useState(false);
73:   const activeFilters = [wirFilter, alignmentFilter, completionFilter].filter((v) => v !== "all").length;
74:   const [editing, setEditing] = useState<{ index: number | null } | null>(null);
75:   const [projectDialog, setProjectDialog] = useState<{ project?: SiteProject } | null>(null);
76:   /** The floor just deleted from the draft, so the phone can offer Undo. */
77:   const [removed, setRemoved] = useState<{ floor: SiteFloor; index: number } | null>(null);
78:   /** True while a site note is being typed, so the floating save bar stays clear of the keyboard. */
79:   const [noting, setNoting] = useState(false);
80: 
81:   const project = projects?.find((p) => p.id === projectId) ?? null;
82:   const dirty = useMemo(() => {

130: 
131:   useEffect(() => {
132:     if (!dirty) return;
133:     const warn = (event: BeforeUnloadEvent) => event.preventDefault();
134:     window.addEventListener("beforeunload", warn);
135:     return () => window.removeEventListener("beforeunload", warn);
136:   }, [dirty]);
137: 
138:   /** Asks before throwing away unsaved edits when the project changes. */
139:   function guarded(change: () => void) {
140:     if (dirty && !window.confirm(WARN_UNSAVED)) return;
141:     setSuccess(null);

```

### `apps/web/src/features/finance/BooksPage.tsx`

```text
28: 
29: /** The eleven views, in four groups, so every one is visible and none is lost off the end of a scrolling strip. */
30: const GROUPS: { key: string; label: string; tabs: readonly (readonly [Tab, string])[] }[] = [
31:   { key: "statements", label: "Statements", tabs: [["trial", "Trial balance"], ["pl", "Profit & loss"], ["sheet", "Balance sheet"]] },
32:   { key: "owed", label: "Owed", tabs: [["receivables", "Receivables"], ["payables", "Payables"]] },
33:   { key: "records", label: "Records", tabs: [["ledger", "Ledger"], ["journals", "Journals"], ["recurring", "Monthly journals"]] },
34:   { key: "setup", label: "Setup", tabs: [["chart", "Chart of accounts"], ["mapping", "Where records post"], ["year", "Year end"]] },
35: ];

290:   const { user } = useAuth();
291:   const canEdit = isManagement(user?.role);
292:   const desktop = useIsDesktop();
293:   const [notice, setNotice] = useState<string | null>(null);
294:   const [tab, setTab] = useState<Tab>("trial");
295:   const group = GROUPS.find((g) => g.tabs.some(([key]) => key === tab)) ?? GROUPS[0];
296:   const [load, setLoad] = useState<Load>({ status: "loading" });
297:   const [accountId, setAccountId] = useState<number | null>(null);
298:   const [asOf, setAsOf] = useState(todayInUae());

326:           <div role="tablist" aria-label="Books section" className="grid grid-cols-4 gap-1 rounded-lg bg-ink-100 p-1">
327:             {GROUPS.map((g) => (
328:               <button key={g.key} type="button" role="tab" aria-selected={group.key === g.key} onClick={() => setTab(g.tabs[0][0])}
329:                 className={cx("min-h-11 rounded-md px-2 text-sm font-semibold", group.key === g.key ? "bg-white text-brand-700 shadow-sm" : "text-ink-700 hover:bg-white/60")}>
330:                 {g.label}
331:               </button>
332:             ))}
333:           </div>
334:           <div role="tablist" aria-label="Books view" className="flex gap-1 overflow-x-auto border-b border-line">
335:             {group.tabs.map(([key, label]) => (
336:               <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
337:                 className={cx("min-h-11 shrink-0 whitespace-nowrap rounded-t-lg px-4 text-sm font-semibold", tab === key ? "border-b-2 border-brand-600 text-brand-700" : "text-ink-600 hover:bg-ink-50")}>
338:                 {label}
339:               </button>
340:             ))}
341:           </div>
342:           {tab === "trial" && <TrialBalance trial={ready.trial} asOf={asOf} onDate={setAsOf} onOpen={(a) => { setAccountId(a.id); setTab("ledger"); }} />}
343:           {(tab === "pl" || tab === "sheet") && <StatementsTab which={tab} />}
344:           {tab === "ledger" && <LedgerView accounts={ready.chart} accountId={accountId} onAccount={setAccountId} />}
345:           {tab === "journals" && <Journals accounts={ready.chart} canEdit={canEdit} onChanged={() => void refresh()} />}
346:           {tab === "recurring" && <RecurringTab accounts={ready.chart} canEdit={canEdit} variant={desktop ? "center" : "sheet"} onChanged={() => void refresh()} />}
347:           {tab === "chart" && <ChartTab accounts={chart ?? []} variant={desktop ? "center" : "sheet"} canEdit={canEdit} onChanged={(m) => { setNotice(m); void refresh(); }} />}
348:           {tab === "mapping" && <MappingTab accounts={chart ?? []} canEdit={user?.role === "Administrator"} onChanged={() => void refresh()} />}
349:           {tab === "receivables" && <ReceivablesTab />}
350:           {tab === "payables" && <PayablesTab />}

```

### `apps/web/src/components/navItems.ts`

```text
63: /** Most to least used on a phone: the first screens get bottom-bar slots, the rest go behind "More". */
64: const PHONE_ORDER = ["my-attendance", "my-leave", "my-letters", "my-expenses", "my-profile", "dashboard", "attendance", "workers", "payroll", "leave", "finance-overview", "finance-accounts", "finance-expenses", "finance-bills", "finance-income", "finance-petty-cash", "finance-cheques", "finance-payees", "finance-partners", "finance-vat", "finance-books", "finance-reports", "finance-setup", "deductions", "staff", "staff-payroll", "staff-leave", "progress", "invoices", "letters", "users", "settings"];
65: /** A bottom bar holds five slots at most; when "More" is needed it takes the last one. */
66: const PHONE_SLOTS = 5;
67: 
68: export function phoneNavFor(role: Role, employeeId?: number | null, canSubmitExpenses?: boolean): { tabs: NavItem[]; more: NavItem[] } {
69:   const rank = (item: NavItem) => {
70:     const index = PHONE_ORDER.indexOf(item.key);
71:     return index === -1 ? PHONE_ORDER.length : index;
72:   };
73:   const items = navItemsForRole(role, employeeId, canSubmitExpenses)
74:     .filter((item) => item.path)
75:     .sort((a, b) => rank(a) - rank(b));
76:   if (items.length <= PHONE_SLOTS) return { tabs: items, more: [] };
77:   return { tabs: items.slice(0, PHONE_SLOTS - 1), more: items.slice(PHONE_SLOTS - 1) };
78: }
79: 
80: /** The item whose path matches best, which is the longest: /finance/expenses is Expenses, not the /finance overview above it. */
81: export function activeNavItem(items: NavItem[], pathname: string): NavItem | undefined {
82:   return items
83:     .filter((item) => item.path && (pathname === item.path || pathname.startsWith(`${item.path}/`)))
84:     .sort((a, b) => b.path!.length - a.path!.length)[0];
85: }

90: }

```

### `apps/web/src/components/PhoneShell.tsx`

```text
137:       <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title="More" variant="sheet">
138:         <ul className="mt-2 space-y-1">
139:           {more.map((item, index) => {
140:             const Icon = ICONS[item.key] ?? Ellipsis;
141:             // A heading where the finance screens begin, and where they end, so a long list is not one run of links.
142:             const isFinance = item.key.startsWith("finance-");
143:             const wasFinance = index > 0 && more[index - 1].key.startsWith("finance-");
144:             const heading = isFinance && !wasFinance ? "Finance" : !isFinance && wasFinance ? "Other" : null;
145:             return (
146:               <li key={item.key}>
147:                 {heading && <p className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-ink-500">{heading}</p>}

```

### `apps/web/src/features/finance/FinanceMonthLocksCard.tsx`

```text
13: function recentMonths(): string[] {
14:   const [year, month] = todayInUae().split("-").map(Number);
15:   return Array.from({ length: 12 }, (_, i) => {
16:     const index = year * 12 + (month - 1) - i;
17:     return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
18:   });
19: }

64:   const gaps = newestLocked ? months.filter((m) => m < newestLocked && !lockedNow.has(m)) : [];
65:   const target = through || months[1];   // the month that just ended, unless another is chosen
66:   const toLock = months.filter((m) => m <= target && !lockedNow.has(m)).reverse();   // oldest first
67: 
68:   async function lockThrough() {
69:     setConfirmThrough(false);
70:     setError(null);
71:     for (const month of toLock) {
72:       setPending(month);
73:       try {
74:         await lockFinMonth(month);
75:       } catch (e) {
76:         setError(`${label(month)} could not be locked: ${e instanceof ApiError ? e.message : "something went wrong."} The months before it are locked.`);
77:         break;
78:       }
79:     }
80: 
81:     setPending(null);
82:     load();
83:   }
84: 
85:   return (

98:             )}
99:             <div className="mt-3 flex flex-wrap items-end gap-2">
100:               <label className="text-sm text-ink-700">
101:                 <span className="block text-xs font-medium text-ink-600">Lock every month up to</span>
102:                 <select value={target} onChange={(e) => setThrough(e.target.value)} className="select-control mt-1 min-h-11 rounded-lg border border-line bg-white px-3 text-sm text-ink-900 md:min-h-10">
103:                   {months.map((m) => <option key={m} value={m}>{label(m)}</option>)}
104:                 </select>
105:               </label>

```

### `apps/web/src/features/finance/FinanceSetupPage.tsx`

```text
13:   return (
14:     <section className="space-y-6">
15:       <PageHeader title="Finance setup" description="The lists the finance screens use, which months are closed to changes, and which staff may enter expenses."
16:         actions={<Link to="/finance/books" className={buttonClass("secondary", "md")}>Chart of accounts and mapping</Link>} />
17:       <nav aria-label="On this page" className={sectionNavClass}>
18:         {[["categories", "Categories and VAT"], ["month-lock", "Month lock"], ["staff-entry", "Staff who enter expenses"]].map(([id, label]) => (
19:           <a key={id} href={`#${id}`} className={sectionLinkClass(false)}>{label}</a>
20:         ))}
21:       </nav>
22:       {/* The width of every other finance page; on a very wide screen the long category list sits beside the shorter cards. */}
23:       <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
24:         <div id="categories" className="min-w-0 scroll-mt-20"><FinanceCategoriesCard /></div>
25:         <div className="min-w-0 space-y-6">
26:           <div id="tax-period" className="scroll-mt-20"><FinanceTaxPeriodCard /></div>
27:           <div id="month-lock" className="scroll-mt-20"><FinanceMonthLocksCard /></div>
28:           <div id="staff-entry" className="scroll-mt-20"><StaffEntryCard /></div>
29:         </div>
30:       </div>

```

### `apps/web/src/features/finance/EntriesPage.tsx`

```text
75:   return (
76:     <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
77:       {entry.status === "Voided" && <StatusBadge tone="danger" variant="soft">{entry.voidReason?.startsWith("Rejected") ? "Rejected" : "Voided"}</StatusBadge>}
78:       {entry.status === "Pending" && <StatusBadge tone="warning" variant="soft">Waiting for approval</StatusBadge>}
79:       {entry.replacesEntryNo && <span className="text-[13px] text-ink-600">Corrects {entry.replacesEntryNo}</span>}
80:       {entry.replacedByEntryNo && <span className="text-[13px] text-ink-600">Replaced by {entry.replacedByEntryNo}</span>}
81:       {entry.invoiceId != null && <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800" title="Change or remove it on the tax invoice">Payment on a tax invoice</span>}
82:       {entry.billId != null && <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800" title="Take it back on the supplier bill">Payment on a supplier bill</span>}
83:       {locked && entry.status === "Active" && <span className="inline-flex items-center gap-1 text-[13px] text-ink-600"><Lock aria-hidden="true" size={12} /> Locked month</span>}
84:       {(entry.taxAmount ?? 0) > 0 && <span className="text-xs tabular-nums text-ink-500">VAT AED {formatMoney(entry.taxAmount ?? 0)}{entry.kind === "Expense" && ` · ${entry.recoverableTaxPercent ?? 100}% recoverable`}</span>}
85:       {entry.kind === "Expense" && <span className="text-[13px] text-ink-500">Entered by {entry.createdBy}</span>}
86:       {entry.status === "Voided" && entry.voidReason && <span className="w-full text-[13px] text-ink-600">{entry.voidedBy ? `${entry.voidedBy}: ` : ""}{entry.voidReason}</span>}

```

### `apps/api/Auth/EmployeeScope.cs`

```text
10:     {
11:         var path = context.Request.Path;
12:         if (context.User.IsInRole(Roles.Employee)
13:             && !path.StartsWithSegments("/api/auth")
14:             && !path.StartsWithSegments("/api/staff/me")
15:             && !path.StartsWithSegments("/api/staff/punches")
16:             && !path.StartsWithSegments("/api/push")
17:             && !path.StartsWithSegments("/api/finance/my")   // expense submission: its own policy still needs a Manager to have switched it on
18:             && !path.StartsWithSegments("/api/health"))
19:         {
20:             context.Response.StatusCode = StatusCodes.Status403Forbidden;
21:             await context.Response.WriteAsJsonAsync(new { title = "This account can only use its own attendance and leave.", status = 403 });
22:             return;
23:         }

```

### `apps/web/src/components/Layout.tsx`

```text
54: 
55:   const tabs = user ? navItemsForRole(user.role, user.employeeId, user.canSubmitExpenses) : [];
56:   const { pathname } = useLocation();
57:   // Each screen names the browser tab, so tabs and history are told apart.
58:   useEffect(() => {
59:     const here = activeNavItem(tabs, pathname);
60:     document.title = here ? `${here.label} · ${SHORT_NAME}` : `${SHORT_NAME} HR & Payroll`;
61:   }, [pathname, tabs]);

```

### `apps/web/src/api/client.ts`

```text
104:   const message =
105:     firstFieldError ??
106:     (typeof problem?.title === "string"
107:       ? problem.title
108:       : `Request failed (${response.status})`);
109:   const correlationId =
110:     typeof problem?.correlationId === "string"
111:       ? problem.correlationId
112:       : (response.headers.get("X-Correlation-ID") ?? undefined);
113: 
114:   return new ApiError(
115:     response.status,

```

### `apps/web/src/features/staff/SelfieDialog.tsx`

```text
18: /**
19:  * Opens the front camera and the location together. The employee takes the photo, looks at it, and only then sends it,
20:  * so a thumb over the lens or a dark frame is retaken instead of becoming the record. There is no way to pick a file.
21:  */

44:     let cancelled = false;
45:     setReady(false);
46:     setCameraError(null);
47:     if (!cameraAvailable()) {
48:       setCameraError("The camera needs a secure (HTTPS) address. Open the app from its https:// link.");
49:       return;
50:     }

69:       cancelled = true;
70:       streamRef.current?.getTracks().forEach((track) => track.stop());
71:       streamRef.current = null;
72:     };
73:   }, [attempt]);

151:               <button type="button" onClick={findPlace} className="font-semibold text-brand-700 underline underline-offset-2">
152:                 Try location again
153:               </button>
154:             </span>
155:           </>
156:         )}
157:       </p>
158:       {!online && shot && (
159:         <p role="alert" className="mt-3 flex items-start gap-2 text-sm font-medium text-amber-800">
160:           <WifiOff aria-hidden="true" size={16} className="mt-0.5 shrink-0" /> No connection. Your photo is kept; reconnect, then send it.
161:         </p>
162:       )}

```

## Historical context, not current executed evidence

- `docs/finance-ux-review.md:1-7`: prior author reports live desktop 1280 / phone 375 Manager review dated 25 November 2026. Its measurements and financial examples were not copied as new evidence.
- `docs/mobile-ux-review/critique.md`: prior mobile walkthrough, tap/scroll estimates, measurements and recommendations. No part of that walkthrough was repeated by this workstream. Current source fixes and remaining issues are separated in UI_UX_AUDIT.md.

## Verification performed

- Mechanically enumerated 34 concrete routes from App.tsx; excluded index redirect and wildcard from that count.
- Indexed non-test form/control surfaces, API URL call sites and backend controller route/action/policy declarations.
- Reviewed scoped finding excerpts and full related components to distinguish current source from historical live statements.
- Did not run UI tests, browser checks, camera/geolocation, file download, or mutations; existing tests in source are not counted as freshly passed.
