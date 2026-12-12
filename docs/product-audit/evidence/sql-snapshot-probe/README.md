# Audit-only SQL snapshot probe

Fixed database allowlist: `HrPayroll_AuditExec_20261126_mwxki4kz` on `(localdb)\MSSQLLocalDB`. The helper refuses a different actual DB name. No connection-string override or arbitrary SQL arguments exist. All SQL statements are SELECT; ApplicationIntent=ReadOnly is advisory, with the fixed statement set providing the code-level write exclusion. No schema/data migration, seeding, cleanup or API calls occur.

Build (does not connect to SQL):

```powershell
dotnet build docs/product-audit/evidence/sql-snapshot-probe/SqlSnapshotProbe.csproj --configuration Release
```

Run only at root auditor's explicit quiescent-window request; the one argument is a nonsecret label:

```powershell
dotnet docs/product-audit/evidence/sql-snapshot-probe/bin/Release/net10.0/SqlSnapshotProbe.dll before-viewer-get
```

Capture stdout as UTF-8 JSON in an evidence file, then repeat with after-viewer-get label. Confirm database and migration list/role counts; compare each table count, identityCurrent, orderedRowsSha256 and ID→row hash list. Hash covers all mapped SQL columns via FOR JSON per row; values remain on server. Hash differences locate changed rows without publishing audit details or ledger payloads. Empty-table IDENT_CURRENT may return its seed; use alongside row count. Sequential queries are not a transactionally atomic snapshot; ensure no fixture setup/login/background activity during before/GET/after. Login writes audit state and must occur before the first snapshot. No user password hashes or usernames are selected.

Root auditor supplies Viewer HTTP GET; this helper never does. Source chain: LedgerController.cs:45-47 → FinanceLedgerService.ChartAsync:449-451 → SyncAsync:196 onward; SystemAsync:64-77 can seed accounts. All paths are under apps/api/.
