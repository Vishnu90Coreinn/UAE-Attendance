# Finance-only installation

One codebase serves every site. What differs is the `Installation` section of the configuration; a site without it behaves
as the first installation does.

## Settings

Add to the new site's `appsettings.Production.json` (or set as `Installation__Name` and so on):

```json
"Installation": {
  "Name": "[Facility name]",
  "ShortName": "[Short name]",
  "AppName": "[Name under the phone icon]",
  "FinanceOnly": true,
  "Profile": "ayurveda",
  "QuantityLabel": "Qty",
  "JobReferences": false,
  "IconSet": "neutral"
},
"Company": { "AddressLine1": "", "AddressLine2": "", "Phone": "", "Website": "" }
```

| Setting | What it does |
|---|---|
| `FinanceOnly` | No role, the Administrator included, holds a key outside finance, invoices, users, roles, the audit log and settings. |
| `Profile` | `ayurveda` replaces the first client's categories, ledger accounts and company details on a new database. |
| `QuantityLabel` | Heading of the invoice quantity column. |
| `JobReferences` | `false` hides LPO, PC, project and scope on invoices. |
| `IconSet` | `neutral` serves the icons in `wwwroot/icons/neutral` instead of the first client's. |

## Setting up a new site

1. Use a **new, empty database** with its own login.
2. Add the settings above **before the first start**. The starting data is applied only while there are no ledger
   accounts, entries or invoices.
3. Start once with `Database__MigrateOnStartup=true`, `Seed__AdminUsername` and `Seed__AdminPassword`.
4. Sign in and open **Settings**: enter the TRN, address, contacts and bank details; upload the logo and stamp.
5. Open **Finance**: add bank and cash accounts with their opening balances, and check categories and VAT types.

Their tax advisor decides which treatments and products are zero-rated, exempt or standard rated. On an invoice, choose
**VAT: Choose per line** to mix them.

## Not changed by the profile

- The built-in HR and Supervisor roles still appear in the user manager; give nobody these roles.
- Do not reuse the first site's push (VAPID) keys, token key or database.
