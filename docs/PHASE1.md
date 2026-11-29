# Phase 1 schema and activation

The Lovable layouts remain. All customer/financial demo records are removed from production imports. There is no inventory or item model.

## Final proposed SQL (review only): `backend/phase1.sql`

| Relation         | Purpose                                                                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| app_owner        | Singleton allowlist of one Auth user, provisioned by an administrator                                                                           |
| companies        | Fixed `delta` and `yafa` identities; only Yafa supports commission                                                                              |
| company_settings | Company name, address, phone, invoice notes, private logo attachment, optimistic version                                                        |
| pharmacies       | UUID and company ID, name, server entry timestamp; names never identify/merge accounts                                                          |
| invoices         | Company/pharmacy composite FK, unique invoice number per company, positive numeric(15,3) LYD, date, server entry timestamp, optional attachment |
| payments         | Same account scope, positive amount, document date, server timestamp, optional receipt reference/attachment; **no invoice FK**                  |
| attachments      | Immutable private object path, company, original name, MIME/size, server timestamp                                                              |
| audit_log        | Append-only actor/time/action and before/after JSON, company and record identity                                                                |

Composite FKs reject cross-company accounts and attachments. Balances are database views, not saved balances: invoiced minus paid, including negative balances for overpayments. Document date controls ledger order and inclusive commission periods; server timestamp and UUID break ties. Commission is an explicit RPC, only for Yafa. LYD uses three decimal places. No commissions are stored or returned by the company snapshot.

The SQL is a reviewable provisioning script outside Lovable-managed migration directories. Do not apply it to a populated database without a migration review. It seeds only the two requested company identities and blank settings; no pharmacy, invoice, payment, or personal details are invented.

## Activation target and current hold

Use **Lovable Cloud inside PHARMACY-LEDGER-DASHBOARD only**, connected to `MRBEAST1990/PHARMACY-LEDGER-DASHBOARD`. Do not use PHIF Care Connect or create/connect a standalone Supabase project.

Follow [Lovable Cloud setup](LOVABLE-CLOUD-SETUP.md) for the current click-by-click instructions and public client configuration. The earlier standalone Supabase dashboard instructions are superseded.

**Do not apply `backend/phase1.sql`, create application tables/buckets, provision the app owner, or run any schema/migration command yet.** The script is prepared for review and has only been executed in isolated local tests. Cloud infrastructure provisioning is separate from applying the Phase 1 application schema. Later, after explicit authorization, Lovable must review the script against the actual Cloud backend and manage the application migration. Merely enabling Cloud will not make ledger queries work until that later schema step is completed.

The client already reads `VITE_SUPABASE_URL` with `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`). No service-role key is required or requested. The implementation is prepared for the user-authorized main-branch integration.

## Record and file behavior

The proposed database allows the owner to edit invoice/payment amount, document date, pharmacy within the same company, reference, notes, and attachment. Record ID, company ID, and automatic entry timestamp cannot change. Each update increments a server-managed version and records before/after JSON with actor and time in `audit_log`.

New invoice numbers are assigned by a database trigger from independent sequences: `D0001`, `D0002`, ... for Delta and `Y0001`, `Y0002`, ... for Yafa. Blank references on insert are replaced atomically; each sequence starts after the highest existing matching number, and existing references such as `A337` are not rewritten.

Deletion is `UPDATE ... SET is_deleted=true`. The row remains in its base table and receives server-generated `deleted_at` and `deleted_by`. The audit event is `SOFT_DELETE`, retaining complete old/new values. Archived rows are excluded from ledger views, snapshots, balances, and commission; they remain available to the owner for audit inspection. Hard DELETE is not granted. Archived records cannot be edited or restored in this phase. Invoice numbers remain unique per company, including archived records.

The client should include the last loaded `version` in edit/delete conditions and treat zero updated rows as a conflict. Replacing an attachment keeps previous private objects available through audit history. Settings retain their existing version checks. Edit/delete controls and notes fields are still pending UI implementation; the SQL proposal alone does not make those controls available.

Uploads accept JPEG/PNG/WebP/PDF, at most 10 MiB. Logos accept images only. Uploads get a new owner/company/UUID path. Files open through an authenticated download and a short-lived browser blob URL, rather than a public or shareable storage URL. Existing browser-downloaded bytes cannot be revoked. If upload succeeds but metadata/record save fails, the UI reports failure; an unattached private object/metadata row can remain for administrator review. Never automatically delete those objects. Duplicate submission IDs prevent retries from creating duplicate financial records; check the ledger before retrying an uncertain failure after reload.

## Current-value accounting

Ledger views select only rows where `is_deleted=false`. Pharmacy and company balances are calculated from the current amount and current account assignment. A pharmacy correction updates both affected account balances within the same company. Yafa commission continues to run only on explicit button request and sums current, non-deleted payments by their current document date within the inclusive selected period. Changing a payment date moves it between periods the next time commission is calculated. No saved balance or commission value is treated as authoritative.

## Validation and release checks

Local PostgreSQL tests use PGlite with minimal Supabase Auth/Storage schema stubs to execute the actual SQL, RLS, grants, constraints, calculations, and audits. These do not validate Supabase's hosted Auth or Storage HTTP service. Before release, test owner login/logout, refresh persistence, unauthenticated/second-user rejection, real upload/download, cross-company URLs, concurrent settings/attachment edits, logo print rendering, and an Arabic invoice print on the actual deployment. No live project or deployment is provisioned by this repository alone.

## Implementation verification

- All 42 local tests pass, including audited editing, account and commission-period corrections, soft deletion, uniqueness, owner access, and private-file policy checks.
- TypeScript and production build pass. Changed files have no lint errors; the existing mixed provider/hook module retains a Fast Refresh warning.
- Repository-wide lint fails in untouched files, predominantly existing Prettier formatting issues. Those Lovable component files are retained.
- The owner reports Lovable Cloud is enabled and supplied public client configuration. Read-only connection checks were blocked by HTTP 403 / Cloudflare error 1010. Application schema deployment, owner provisioning, hosted authentication/storage checks, browser print verification, deployment, and push remain pending.

Security references: [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [password sign-in](https://supabase.com/docs/reference/javascript/auth-signinwithpassword).

## 29 November integration with the 26 November UI

The adapter is integrated on top of `b74290b` (Restyled entire app visually). The new authenticated routes, login page, sidebar/mobile navigation, Cairo font, colors, DateField, Dashboard markup, and CSS are retained. Screens read company-scoped snapshots instead of demo arrays. Settings and financial entry forms persist through the same generated Supabase client/session used by Lovable login. No migration or generated integration file is hand-edited.

The existing invoice attachment controls now download/replace private files. Owner edit/soft-delete operations are available in the data layer and audited SQL; adding their screen controls remains pending because this integration must not add or redesign screen elements. AuditHistory is prepared but not inserted into the new layouts. The current invoice screen uses the existing browser-print layout; a dedicated company-branded invoice print template remains pending. The review SQL is for a fresh schema and must be reconciled with the live backend by Lovable before any later authorized migration. Hosted behavior has not been verified.

Verification for this integration: 42 tests passed; TypeScript passed; production build passed. Compared the latest origin/main layout: styles.css, AppShell, states, DateField and auth page are unchanged, and existing className attributes on Dashboard/forms/protected pages are preserved. No browser visual or hosted persistence test was performed.
