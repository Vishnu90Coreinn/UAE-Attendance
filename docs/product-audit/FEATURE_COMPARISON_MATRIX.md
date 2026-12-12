# Feature comparison matrix

Research date: **2026-11-26**. Baseline: `2036dfdd20442c0122c1d9844ccbf5facb3ddae9`. This is an evidence-limited capability comparison, not a vendor scorecard.

## Classification and confidence

The six classification labels are **Fully available**, **Partially available**, **Missing**, **Available but requires improvement**, **Not applicable**, and **Unable to verify**.

- **Fully available:** the referenced evidence describes the defined capability. For competitors this is a public-document or marketing assessment, not exercised product acceptance.
- **Partially available:** source describes part of the capability, a subset, or a broader implemented path awaiting business acceptance.
- **Missing:** requires both code inspection and targeted live confirmation for this application; no row meets that threshold at publication.
- **Available but requires improvement:** source establishes an implemented path and a concrete limitation/risk; runtime reproduction may still be pending.
- **Not applicable:** requires an explicitly excluded business need; no capability is excluded merely because a vendor specializes elsewhere.
- **Unable to verify:** sufficient evidence was not obtained. It does not mean absent.

**Our source and runtime results are separate.** The application column below remains source-based except for the explicitly scoped live observations recorded below. Broad sweeps have 96 route/viewport observations for each of four account labels; labels alone do not prove role or capability coverage. The original Supervisor sweep includes 95 login redirects and is unusable as feature coverage. The focused role-verified runs supersede that sweep. Opening a page or dialog is not functional acceptance, and expected authorization denials are not product failures.

## Final scoped runtime and QA evidence

| Evidence | Observed result | What remains unproved |
|---|---|---|
| [Focused Manager](evidence/focused-Manager.json) | 22 pages and nine launch actions: eight dialogs plus inline invoice editor. | Save/approval/payment/export lifecycles and accounting reconciliation. |
| [Focused Supervisor](evidence/focused-Supervisor.json) | Role verified; six pages checked. Workers, attendance, leave and progress pass smoke; dashboard and finance denied. | Record assignment boundaries, attendance saves/approvals and payroll consequences. |
| [Focused Employee](evidence/focused-Employee.json) | Role verified, linked employee and expense flag true; seven pages checked. Five self-service pages render; workers show an error with API 403; finance denied. | Punch/photo/device flow, leave/expense submission and own-versus-other record checks across all services. |
| Focused Administrator and Viewer; [API role matrix](evidence/api-role-matrix.json) | Administrator: 22 pages render. Viewer: 20 of 22 render, users/settings denied. All six roles covered by 26 passing targeted API checks. | A complete authorization matrix for all 233 declared endpoints; all-role financial write lifecycle acceptance. |
| [Synthetic UI](evidence/synthetic-results.json), [synthetic API](evidence/api-synthetic-results.json) | Fictional worker create/read/delete and validation cases exercised; Supervisor receives synthetic passport field with pay redacted; Employee worker read returns 403. Fresh bill defaults Standard VAT, and injected tax-lookup 503 hides VAT input without visible blocking error. | Complete worker edit lifecycle, approved sensitive-field policy, real payroll or saved incorrect tax entries. Initial negative-rate result was clarified by the subsequent hourly-only/monthly-authoritative cases; it is not a standalone defect conclusion. |
| [Invoice draft cancellation](evidence/invoice-draft-results.json), LIVE-D01 | Dirty line and notes are lost on Cancel without native/custom confirmation; reopening is empty. No invoice writes occurred. | Other navigation/reload recovery paths and saved invoice lifecycle. |
| [Typecheck](evidence/web-typecheck.txt), [build](evidence/web-build.txt), [API unit](evidence/api-unit-tests.txt), [bounded frontend](evidence/web-tests-bounded.txt), [serial API integration](evidence/api-integration-serial.txt) | Typecheck/build pass; API unit 129 pass; bounded frontend 883 pass; serial integration 1,355 pass, zero fail/skip, exit 0 in 8m53s. Earlier infrastructure-failed attempts remain historical evidence. | Production topology, accountant sign-off and complete business-journey acceptance. |
| Root/web npm audit; [API dependency query](evidence/dependency-api.json) | npm reports zero vulnerabilities with exit 0 for both projects; API transitive vulnerability query exits 0 with no listed packages. | Proof that all dependencies or application paths are free of vulnerabilities; these are query results for the captured advisory state. |

The resumed local browser readback complements the synthetic workflow ledger. Classifications below apply to the audited build and the scoped workflow in each row. Gratuity and Arabic remain outside validated coverage. [Browser readback](evidence/execution-resume-readback.json), [workflow cases](evidence/execution-live-results.json).

Competitor confidence: **D** = official documented workflow, **M** = vendor marketing/pricing, **R** = customer anecdote. Zoho mixes **D/M** (Z1 versus Z2/Z3); Bayzat **M**; ZenHR **M**; greytHR **M**; Odoo **D**; QuickBooks **M**; Daftra **M**. Reviews never establish Fully available or Missing. A country edition, plan, add-on or configuration may be required.

## Capability matrix

| Capability | Our application (source provisional) | Zoho suite D/M | Bayzat M | ZenHR M | greytHR ME M | Odoo D | QuickBooks UAE M | Daftra M | Evidence / qualification |
|---|---|---|---|---|---|---|---|---|---|
| Worker/employee directory | Available but requires improvement | Fully available | Unable to verify | Fully available | Fully available | Fully available | Unable to verify | Fully available | Inventory/SEC-02; synthetic create/read/delete and Supervisor passport exposure verified; Z1/Z2, N1, G1, O1, F1 |
| Bulk daily worker attendance | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Inventory; bulk crew workflow not established externally |
| Mobile clock-in / location evidence | Available but requires improvement | Fully available | Fully available | Fully available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | SEC-08; UX-13; Z1, B1, N2 |
| Employee request for missing-punch correction | Missing | Unable to verify | Unable to verify | Fully available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | My Attendance controls and staff routes show self punches and history. Reasoned HR corrections already passed. N5 documents employee request and approval. |
| Leave requests and balances | Partially available | Fully available | Unable to verify | Fully available | Fully available | Partially available | Unable to verify | Fully available | Inventory; Z2, N1, G1, O1, F1 |
| Payroll calculation and payslips | Partially available | Fully available | Fully available | Fully available | Fully available | Fully available | Unable to verify | Fully available | Inventory; Z2, B2, N1/N3, G1, O1, F1 |
| Payroll approval/finalized period | Partially available | Partially available | Unable to verify | Unable to verify | Unable to verify | Partially available | Unable to verify | Unable to verify | Inventory; Zoho approvals tier-specific; O1 posts payroll |
| WPS / SIF salary-file export | Missing | Fully available | Fully available | Partially available | Partially available | Fully available | Unable to verify | Unable to verify | Payroll actions, PayrollController and worker model expose PDFs, payslips and a WPS status flag. Z4/B3/O1 document file generation. N1/N3/G1 are vendor claims. Bank compatibility requires separate validation. |
| End-of-service / gratuity calculation | Unable to verify | Fully available | Unable to verify | Fully available | Unable to verify | Fully available | Unable to verify | Unable to verify | Candidate local gap; Z2, N1, O1 |
| Employee self-service | Partially available | Fully available | Unable to verify | Fully available | Unable to verify | Unable to verify | Unable to verify | Fully available | Inventory; Z2, N1, F1 |
| Arabic interface / Arabic document output | Unable to verify | Unable to verify | Unable to verify | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | English local scope; N1 interface only |
| Supplier/customer master records | Partially available | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Fully available | Inventory; Z3, F1; full shared master parity untested |
| Quotes / estimates to invoices | Missing | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Partially available | Local invoice route and lifecycle start with a draft. Development quotations are files. Z5 shows Convert on a sample quote. The resulting invoice was outside the demo walk-through. |
| Invoice issue/payment tracking | Available but requires improvement | Fully available | Unable to verify | Unable to verify | Unable to verify | Partially available | Fully available | Fully available | UX-04/17; Z3, O2, Q2, F1 |
| Expenses with receipt capture | Available but requires improvement | Fully available | Unable to verify | Unable to verify | Unable to verify | Partially available | Fully available | Partially available | UX-02; Z3, O2, Q2, F1 |
| Supplier bills / accounts payable | Available but requires improvement | Fully available | Unable to verify | Unable to verify | Unable to verify | Fully available | Unable to verify | Fully available | UX-01; Z3, O2, F1 |
| Petty cash / employee cash settlement | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Fully available | Local funding, approved spend and return reconcile. F2 documents custody status and linked journal actions. |
| Post-dated cheque lifecycle | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Partially available | Inventory; F1 cheque cycle, exact lifecycle not verified |
| VAT tracking/reporting | Available but requires improvement | Fully available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Fully available | Fully available | UX-01/02; Z3, Q1, F1 |
| Double-entry ledger / financial statements | Available but requires improvement | Partially available | Unable to verify | Unable to verify | Unable to verify | Partially available | Partially available | Fully available | SEC-05; Z3/O2/Q2 establish related finance scope, not full close |
| Automatic payroll journal/accounting handoff | Unable to verify | Fully available | Unable to verify | Partially available | Unable to verify | Fully available | Unable to verify | Unable to verify | Local manual salary entries and journals exist. Native bridge requires source trace. Z4 and O1 document configured accounting posting. N3 describes an export. F1 establishes general feature scope. |
| Project/site progress quantities | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Inventory; project profitability is a different capability |
| Project profitability with linked labor/material costs | Missing | Partially available | Unable to verify | Partially available | Unable to verify | Fully available | Partially available | Partially available | Site Progress tracked floor quantities and inspection status in EX-SITE-01. Invoice.Project is text and FinEntry and Attendance lack a project allocation. O2 documents linked records. Defer until allocation data and customer demand exist. |
| Role/record authorization and auditability | Available but requires improvement | Partially available | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | SEC-01/02/05; Z2 roles/audit trail, no vendor pen testing |
| Multi-company data isolation | Unable to verify | Partially available | Unable to verify | Partially available | Partially available | Unable to verify | Unable to verify | Unable to verify | Inventory single company; Z2 entity licenses, N3/G1 regional entities |
| Offline data entry with later synchronization | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Inventory local PWA fallback only; no live offline test |
| Production restore/monitoring assurance | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Security operational evidence unverified for every product |
| Operational UAE e-invoicing submission | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Unable to verify | Z3 is marketing. Q2 announces a feature. Local issued PDF was verified in isolation. |

## How to use the comparison

All external evidence IDs resolve to exact links in [competitor sources](evidence/competitor-sources.md); see [competitor research](COMPETITOR_RESEARCH.md) for country, pricing and public-review limitations. Internal evidence is [application inventory](APPLICATION_INVENTORY.md), [security review](SECURITY_REVIEW.md), [UX audit](UI_UX_AUDIT.md) and their source evidence logs.

The Zoho column combines People, UAE Payroll and Books. Check edition, plan and configuration before evaluating costs. Partially available indicates a related component or limited evidence. An announcement alone leaves operational availability unverified. The project-cost row requires linked labor and material costs.

Current findings with source support include existing attendance/payroll/finance implementations and their documented limitations. Candidate gaps include WPS, end-of-service, Arabic output, project costing and quotations. They remain Unable to verify locally until targeted runtime checks and business-scope decisions are recorded. No aggregate feature score is appropriate: the many Unable to verify entries reflect research depth and should not be counted as product deficits.

