# Evidence index

Captured 2026-11-26 against baseline commit 2036dfdd20442c0122c1d9844ccbf5facb3ddae9. All files belong to this audit. App source/dependencies were not modified. Credentials and browser session storage are deliberately absent.

| Evidence | What it proves | Important limit |
|---|---|---|
| source-security.md | Source security/data/route evidence | Not exploit testing |
| source-ux.md | Exact route and control/API inventory, finding anchors | Not visual acceptance |
| competitor-sources.md | Dated public-source URLs and evidence class | Vendor claims not independently exercised |
| web-tests.txt | Original default run and failures | Incomplete workers/population |
| web-tests-bounded.txt | 883 assertions pass with two workers | Component/jsdom, not real browser |
| api-unit-tests.txt / api-unit.trx | 129 unit assertions pass | SQL excluded |
| web-typecheck.txt / web-build.txt | Typecheck and web production build pass | Not API publish/deployment |
| api-integration-tests.txt | Interrupted concurrent SQL run errors | 136 failure lines are not 136 product defects; DB cleanup may be incomplete |
| api-finance-scenario*.txt / .trx | Focused failure then successful finance scenario retry | Fixture behavior; no customer cutover |
| api-integration-serial.txt / .trx | Serial full-suite result when complete | Final outcome in QA_TEST_RESULTS.md |
| browser-{HR,Manager,Supervisor,Employee}.json | Four 96-observation real-Chrome route sweeps | Includes forbidden/redirected/error/loading states; original Supervisor sweep unreliable |
| focused-{Manager,Supervisor,Employee}.json | Role-confirmed follow-up and selected form launches | No full lifecycle acceptance |
| synthetic-results.json | Fictional worker UI lifecycle and VAT UI observations | LIVE-W04 expectation invalid; preserved and corrected in follow-up |
| api-synthetic-results.json | Rate contract, selected role boundaries, exact fixture cleanup | No real passport data saved |
| api-role-matrix.json | 26 selected assertions across six roles and anonymous/invalid token | Not the complete233-action authorization matrix |
| focused-Administrator.json / focused-Viewer.json | Final added role page coverage | Render/denial checks, not privileged lifecycle acceptance |
| invoice-draft-results.json | Dirty invoice Cancel drops fictional text without confirmation | No invoice saved or modified |
| profile-results.json | Fictional dynamic profile route, four tabs at three widths, exact cleanup | Render/tab checks, not all profile actions |
| layout-results.json | Repeated document width/element bounds at problem widths | No full accessibility conformance |
| console-accessibility-results.json | Console metadata, input-name and dialog keyboard checks | Message content withheld to avoid business-data capture |
| login-desktop.png / login-phone.png | Public sign-in visuals at representative widths | No authenticated business data |
| synthetic-worker-form.png | Fictional worker form visual | Company-rate hint redacted |
| bill-vat-default-redacted.png | Standard VAT initially selected | Sensitive controls masked; no bill saved |
| expense-tax-failure-redacted.png | VAT control absent on injected lookup failure | Frontend-only fault; no expense saved |
| browser-*.cjs / api-synthetic-check.cjs | Reproducible credential-free test harnesses | Use external Playwright path and privately supplied environment; scripts intentionally create only marked fictional workers |
| dependency-{root,web,api}.json | Dated npm/NuGet advisory-query outcomes | No listed vulnerabilities does not prove secure dependencies |
| audit-validation.json / validate-audit.py | 16 files, local links, credential scan and tracked-code-change checks | Validation snapshot must be regenerated after final edits |

Run logs ending `AUDIT_EXIT_CODE` retain actual process exit. JSON result booleans must be read with scenario definitions, not aggregated blindly. Main reports distinguish source confirmation, runtime observation, expected policy denials, invalid expectations and unexecuted backlog.

The API integration fixture normally drops its unique database; the interrupted run and initialization failures may leave disposable databases. No broad SQL cleanup was attempted because other sessions may own similarly named databases. Do not infer production readiness or data cleanup beyond explicitly verified fixture records.
