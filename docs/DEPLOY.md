# Production deployment: Windows Server + IIS on AWS

One IIS site serves everything: the API under `/api` and the web app (React build) at `/`. There is no separate web
server and no CORS to configure. The web app is installable on phones, which needs **HTTPS**; terminate it on an AWS
Application Load Balancer (ALB) or on IIS itself.

```
phones / browsers --HTTPS--> ALB --HTTP--> IIS (ASP.NET Core Module) --> HrPayroll.Api --> SQL Server (RDS or EC2)
```

## 1. What you need

- Windows Server 2022 EC2 instance with the **IIS** role (Web Server) installed
- **.NET 10 Hosting Bundle** (installs the ASP.NET Core Module; restart IIS after installing: `iisreset`)
- SQL Server reachable from the instance (Amazon RDS for SQL Server, or SQL Server on EC2)
- A domain name and an ACM certificate for the ALB (HTTPS)

## 2. Build the release

CI builds it on every push to `master` (GitHub Actions artifact `hr-payroll-iis`). To build locally:

```powershell
./scripts/publish-iis.ps1          # writes artifacts/iis
```

The folder contains the API, its `web.config` for IIS and the web app in `wwwroot`. It contains no secrets and no
development settings.

## 3. Database

1. Create an empty database (for example `HrPayroll`) and a dedicated SQL login with rights on that database only.
2. Apply the migrations from a machine with the .NET SDK and network access to the database:

```powershell
$env:ConnectionStrings__Default = "<production connection string>"
dotnet ef database update --project apps/api
```

   Or skip this step: with `Database:MigrateOnStartup` set to `true` in `appsettings.Production.json`, the site applies pending migrations itself on every start, so a deploy updates the schema automatically. Take a database backup before releasing migrations that drop or change data.

## 4. Configure the server

Settings are environment variables (see `.env.example`). Set them as **machine** variables, or on the application
pool, so they never sit in a file in the site folder:

| Variable | Value |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ConnectionStrings__Default` | `Server=<host>;Database=HrPayroll;User Id=<login>;Password=<password>;Encrypt=True;TrustServerCertificate=False` |
| `Jwt__Key` | a random string of 32+ characters, kept secret (the API refuses to start without it) |
| `Finance__ReceiptsPath` | A folder **outside the site folder**, for example `D:\HrPayrollData\receipts`. The app pool identity needs read and write on it. Expense receipts live here; if it is left unset they go under the site folder (`App_Data\receipts`), where the pool identity usually has no write access (saving an expense then fails) and replacing the folder by hand would delete them. **Include this folder in the backup**, together with the database |
| `Hosting__BehindProxy` | `true` when an ALB sits in front (see "HTTPS and the load balancer") |
| `Seed__AdminUsername`, `Seed__AdminPassword` | first start only; remove both once you have signed in (10-128 characters) |

Generate the signing key once, for example: `[Convert]::ToBase64String((1..48 | % { Get-Random -Max 256 }) -as [byte[]])`.
Changing `Jwt__Key` later signs everyone out.

## 5. Create the IIS site

1. Copy the contents of the release folder to, for example, `C:\inetpub\hr-payroll`.
2. Create an application pool: **.NET CLR version: No Managed Code**, identity `ApplicationPoolIdentity`.
3. Create the site pointing at that folder, bound to port 80 (the ALB handles HTTPS) or to 443 with your certificate.
4. Give the pool identity (`IIS AppPool\<pool name>`) **modify** rights on `C:\inetpub\hr-payroll\logs`; the API writes
   its log files there.
5. Browse to `http://localhost/api/health`. It must return `200` with `{"status":"ok","database":"ok"}`.

## 6. HTTPS and the load balancer

- ALB listener 443 (ACM certificate) forwarding to a target group on port 80; add a 80 -> 443 redirect.
- Target group health check: path `/api/health`, success code `200`.
- Security group: allow port 80 on the instance **only from the ALB's security group**. Then set
  `Hosting__BehindProxy=true`: the API trusts `X-Forwarded-For` and `X-Forwarded-Proto` so the sign-in rate limit sees
  each user's real IP. Never enable it when the instance is reachable directly from the internet.
- The web app caches nothing but an offline page. The entry page, `sw.js` and `manifest.webmanifest` are sent with
  `Cache-Control: no-cache`, hashed files under `/assets` cache for a year; do not override these on the ALB or a CDN.

## 7. Phone notifications (optional)

Installed phone apps can receive notifications (HTTPS is required). Who is told, by user type:

| Event | Who is notified |
|---|---|
| Office employee requests leave | Managers and Administrators |
| Supervisor raises leave for a site worker | Managers and Administrators |
| Supervisor submits attendance for approval | Managers and Administrators |
| Manager rejects submitted attendance | The supervisor who submitted it, with the reason |
| Leave approved or rejected | The employee (office) or the supervisor who raised it (site) |
| Payroll month finalised | HR and Administrators (not the person who finalised it) |

Setup, once:

1. On any machine run `./scripts/new-vapid-keys.ps1 -Subject mailto:<a monitored address>`.
2. Set the three printed values (`Push__PublicKey`, `Push__PrivateKey`, `Push__Subject`) as environment variables of the
   site (or under `"Push"` in `appsettings.Production.json`) and restart the pool. Keep the private key secret and keep
   the same pair for good: changing it silently switches off every phone's notifications.
3. Each person opens the account menu on their phone and taps **Turn on notifications**, then allows the prompt.
   Signing out stops notifications for that person on that phone.

Without the three values the menu item is hidden and nothing is sent.

## 8. First sign-in

With the seed variables set, the first start creates the administrator. Sign in at `https://<your domain>`, change the
password from the account menu, then **remove `Seed__AdminUsername` and `Seed__AdminPassword`** and recycle the pool.

## 9. Automatic deploy on merge (GitHub Actions)

Merging a pull request into `master` runs `.github/workflows/ci.yml`: web checks, API tests, the IIS package, then the
**Deploy to IIS** job. That job runs on a **self-hosted runner installed on the server**, so the server needs no
inbound access from GitHub.

One-time setup:

1. GitHub repo > Settings > Actions > Runners > **New self-hosted runner** (Windows). Follow the commands on the
   server, give it the extra label `hr-payroll-prod`, and install it as a service (`./config.cmd ... --runasservice`).
   The service account needs modify rights on the site folder and permission to write `app_offline.htm` there.
2. Install `pwsh` (PowerShell 7) on the server; the workflow uses it.
3. Repo > Settings > Environments > create **production**. Add required reviewers if you want an approval click before
   each deploy.
4. Repository variables (Settings > Secrets and variables > Actions > Variables): `IIS_SITE_PATH` if the site is not at
   `C:\inetpub\hr-payroll`, and `IIS_HEALTH_URL` (for example `http://localhost:8080/api/health`) if the site is not on
   port 80 or needs a host name.

The job copies the release over the site (keeping `logs` and `App_Data`), shows `app_offline.htm` meanwhile and fails the run if
`/api/health` does not return `database: ok`. With `Database:MigrateOnStartup` on, the site applies new migrations when it starts after the deploy. Re-run a deploy from Actions > CI > Run workflow.

## 10. Releasing an update by hand

1. Take a database backup (RDS snapshot or `BACKUP DATABASE`).
2. Apply any new migrations (step 3).
3. Put `app_offline.htm` in the site folder (IIS stops the app and releases its files), copy the new release over the
   old one (keep the `logs` and `App_Data` folders), then delete `app_offline.htm`.
4. Check `/api/health` and sign in.

**Rollback:** redeploy the previous release folder. Migrations are forward-only, so restore the backup if a migration
must be undone.

## 11. Operations

- Logs: `C:\inetpub\hr-payroll\logs\hrpayroll-*.log` (daily files). Every request line carries a correlation id.
- Back up the database **and the receipts folder** daily, and test a restore. The finalised payroll months live in the database (see section 14).
- Sign-in is limited to 10 attempts per IP per minute (`RateLimiting__LoginPerMinute`) and an account locks for 15
  minutes after five wrong passwords.

## 12. Test site (port 8022)

Merging a pull request into `master-qa` deploys to a second IIS site, which can share the production server. Production
uses port 8021 and deploys only from `master`.

1. On the server, in an elevated PowerShell: `./scripts/setup-test-site.ps1`. It creates (or reuses) the
   `hr-payroll-test` app pool and site (port 8022, `C:\inetpub\hr-payroll-test`). It stores the test connection string
   on that app pool (from the test settings file, or asked for), because a machine variable naming production would
   override a file. It stops if test and production name the same database. The signing key and seed administrator
   are stored on the pool too. Leave `Push` keys out of the test site so test data cannot notify real phones.
   Do **not** run `setup-server.ps1` for the test site: it writes machine variables and would change production.

   Expense receipts go to `C:\inetpub\hr-payroll-test\App_Data\receipts`, inside the test site (another folder:
   `-ReceiptsPath`). The script creates it, gives `IIS AppPool\hr-payroll-test` modify rights and stores
   `Finance__ReceiptsPath` on the test pool, so a machine variable naming production's folder cannot apply; never set
   it machine-wide. `App_Data` survives deploys only with the `deploy-iis.ps1` change in PR 40 (`/XD logs App_Data`):
   **merge that first**, or the next deploy deletes the receipts. Deleting the site folder deletes the test receipts.
   This is for the test site only; production keeps its receipts outside the site folder (section 4).

   A re-run keeps the stored folder unless you pass `-ReceiptsPath`. The earlier default,
   `C:\HrPayrollData-test\receipts`, is replaced only if it holds no files. The script stops if the folder is in the
   test site but not under `App_Data`, or overlaps production's site or receipts folder. Changing the folder does not
   move files already saved. On a test site set up before this, run the script once again: without it, adding a receipt
   fails with "Access to the path ... is denied".
2. Give a self-hosted runner on that machine the label `hr-payroll-test` (Settings > Actions > Runners). On a shared
   server, add the label to the existing runner.
3. Open port 8022 in the EC2 security group if testers reach the site from outside.

The defaults need no GitHub variables. To use another folder or port, set `TEST_IIS_SITE_PATH` and
`TEST_IIS_HEALTH_URL`; the test job deliberately ignores `IIS_SITE_PATH` and `IIS_HEALTH_URL`.

## 13. Audit log

Who did what is in `audit.AuditLogs`; old and new values are in `audit.DataChanges`. Both are **append-only ledger
tables**, so SQL Server refuses updates and deletes. They need SQL Server 2022 or later. The Administrator reads them on
the Audit Log page.

**First release.** Take a full backup. The migration `AddAuditLedger` copies the old rows into `audit.AuditLogs` and keeps
the old table as `dbo.AuditLogs_BeforeLedger`. Check that both have the same number of rows. Protection starts when a row
is copied, so it says nothing about changes made before that.

**Save a digest every day** (SQL Express has no SQL Server Agent, so use Task Scheduler), and copy the folder off the
server with the backups:

```powershell
.\scripts\save-audit-digest.ps1 -Folder D:\Backups\AuditDigests
```

**Check the log** against the saved digests. Verification needs snapshot isolation, set once:

```sql
ALTER DATABASE HrPayroll SET ALLOW_SNAPSHOT_ISOLATION ON;
```

Then put the saved digests in one JSON array and run:

```sql
EXEC sys.sp_verify_database_ledger N'[ <digest 1>, <digest 2> ]';
```

It raises an error if any row no longer matches.

**The app's database login.** It should not be `sa` or `db_owner`: either can drop the tables or switch databases, which
only the off-server digests would reveal. Give it `db_datareader`, `db_datawriter` and `EXECUTE`, plus:

```sql
DENY UPDATE, DELETE, ALTER ON SCHEMA::audit TO [<app login>];
```

Voucher and journal numbers come from sequences, which `db_datawriter` does not cover:
`GRANT UPDATE ON SCHEMA::dbo TO [<app login>];`. Migrations then need a separate, stronger login: set
`Database:MigrateOnStartup` to `false` and apply them during the release. Try this on the test site first, saving an
expense, a transfer and a manual journal.

## 14. Backups

Two things hold the application's data. Back up both, every day, and copy both off the server.

| What | Where | How |
|---|---|---|
| Database | SQL Server | A daily `BACKUP DATABASE` job (Task Scheduler with `sqlcmd` on SQL Express, which has no Agent) |
| Receipts and finance documents | `Finance__ReceiptsPath` (default `App_Data\receipts` in the site folder) | `scripts\backup-receipts.ps1`, below |

The site folder itself needs no backup: every deploy rebuilds it. Do note the app pool's environment variables (connection
string, receipts path, keys), because they live in IIS and not in the repository.

**Receipts.** Every uploaded file has a random name and is never changed once saved, so an incremental copy is a complete
backup. The script copies only new files, never deletes from the backup (a file removed in the app stays there), then
checks that every source file is in the backup with the same size and fails if one is not. Schedule it **after** the
database backup: each file is saved before the row that refers to it, so a file copy taken later holds every file the
database backup mentions.

```powershell
schtasks /Create /TN "HrPayroll receipts backup" /SC DAILY /ST 02:30 /RU SYSTEM /RL HIGHEST /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\Backups\backup-receipts.ps1 -Source C:\inetpub\hr-payroll\App_Data\receipts -Destination D:\Backups\receipts"
```

Use the production receipts folder as the source (the test site has its own, `hr-payroll-test`), and a destination on
**another disk**. `/F` replaces a task that already exists. Each run writes a log to `receipt-backup-logs` next to the
destination; `schtasks /Query /TN "HrPayroll receipts backup" /V /FO LIST` shows `Last Result: 0` when it worked.

**By hand** (before a release, or to test the task): run the script with the same `-Source` and `-Destination`, or
`schtasks /Run /TN "HrPayroll receipts backup"`. It is safe at any time, including while people upload.

**Off the server.** One disk is not a backup. Copy the database backups and the receipts backup to another machine, a NAS or
cloud storage every day.

**Restore test.** Restore the database to a spare database, point a test copy of the site at it
(`ConnectionStrings__Default`) with `Finance__ReceiptsPath` set to a copy of the receipts backup, and open a few expenses
with receipts. Do this before go-live and again each quarter.
