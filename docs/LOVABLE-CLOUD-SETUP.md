# PHARMACY-LEDGER-DASHBOARD: Lovable Cloud setup

## Short summary

- Keep the existing Lovable UI and prepared Phase 1 code.
- Enable Lovable Cloud only in **PHARMACY-LEDGER-DASHBOARD**, associated with `https://github.com/MRBEAST1990/PHARMACY-LEDGER-DASHBOARD.git`.
- Read the public connection values from that project's **Code → `.env`**.
- Stop before application schema changes, migrations, owner provisioning, or publishing. Do not use **PHIF Care Connect**. No service-role key is needed.

These instructions were checked against the official documentation on 24 November 2026. They describe the documented desktop UI; I have not inspected or changed your signed-in Lovable project.

## 1. Open and verify the correct project

1. Open Lovable and click **Projects** in the sidebar.
2. Open **PHARMACY-LEDGER-DASHBOARD**. Check its name in the editor's top bar.
3. Click **More → Settings → Git** and verify the connected repository is `MRBEAST1990/PHARMACY-LEDGER-DASHBOARD`. If the repository is different, stop; do not reconnect or change another project.
4. Return to the main project chat. If you see a **Draft** badge, click the project/draft name and **Back to project chat**. Cloud enablement must happen in the main project.

Navigation source: [Lovable editor guide](https://docs.lovable.dev/features/projects/editor).

## 2. Enable Cloud without applying the application schema

In that project's main chat, paste this scoped instruction:

```text
Enable Lovable Cloud infrastructure only for THIS project, PHARMACY-LEDGER-DASHBOARD, whose GitHub repository is MRBEAST1990/PHARMACY-LEDGER-DASHBOARD.

Do not open, connect, copy configuration from, or modify PHIF Care Connect or any other project. Do not connect an existing external Supabase project.

Provision/connect the built-in Cloud backend only, then stop. Do not apply backend/phase1.sql, generate or execute application migrations, create application tables or storage buckets, seed records, configure the app owner, redesign the UI, or publish. Report the backend project ID and whether Cloud is enabled. I will authorize the Phase 1 application migration separately after review.
```

If Lovable presents an **Enable Cloud** approval card, review the project context and region, then click the allow/enable control on that card. Its wording can vary; the permission name is **Enable Cloud**. If enablement is already allowed, Lovable may provision it without an approval card. Do not approve an application migration or send a broad “build the backend” request.

Cloud provisions database, authentication, and storage infrastructure together. This does not mean our Phase 1 tables, policies, private bucket, or owner allowlist have been applied. The region is selected during enablement and cannot later be changed. Source: [built-in backend and enablement](https://docs.lovable.dev/features/cloud).

To verify afterward, click **More → Database**, then check that **Users** and **Storage** are also available under More. Some older editor layouts expose these through a **Cloud** icon instead. If the panel shows a different existing project's backend, stop rather than reusing it.

If you want an explicit permission guard before sending the prompt: sidebar avatar → **Account settings → Preferences → Agent permissions → Manage**. Locate the built-in backend permissions; set **Modify database** and **Change data** to **Never allow**, and **Enable Cloud** to **Ask each time**. These are broader agent preferences, not a project-isolation setting: they can affect other projects you work on. Record prior values and do not work in another project while using the temporary guard. Do not change permissions merely to bypass an organization restriction. Source: [account and agent permissions](https://docs.lovable.dev/introduction/lovable-account-settings).

## 3. Find the public project URL and public key

1. Stay in **PHARMACY-LEDGER-DASHBOARD**.
2. Click **Code** in the project toolbar.
3. In the file tree, open the root **`.env`** file.
4. Find only the following public client entries:

| Entry | Meaning | What the prepared app uses |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Public backend API URL | Required |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public client key; may contain a legacy anon token | Preferred key name |
| `VITE_SUPABASE_ANON_KEY` | Older public key variable, if present instead | Supported fallback |
| `VITE_SUPABASE_PROJECT_ID` | Backend identity for checking the correct project | Informational; not required by this client |

Copy the actual URL and **publishable/anon** value from this file, not from another project. You do not need both public key variables. The generated environment file is the documented location; the same values may also appear in the synced GitHub repository. Never infer a URL from the Lovable app name.

Lovable documents these public values in the project's `.env`: [environment configuration](https://docs.lovable.dev/tips-tricks/external-deployment-hosting). Click **Code** to read project files: [code editor](https://docs.lovable.dev/features/code-mode).

If `.env` or those entries are not visible, use this read-only prompt in the same project:

```text
For THIS PHARMACY-LEDGER-DASHBOARD Cloud backend only, show me the public VITE_SUPABASE_URL, public VITE_SUPABASE_PUBLISHABLE_KEY (or legacy public anon key), and project ID already provisioned for this project. Read existing configuration only. Do not output any service-role, secret API, database password, or access token. Do not change files, schema, data, auth, or storage. If unavailable, explain why and stop.
```

If Lovable cannot expose the public settings, stop and report that limitation. Do not substitute PHIF Care Connect's values. Cloud-managed projects do not appear in your personal Supabase dashboard, so **Supabase dashboard → Settings → API** is not the setup path for this project. Source: [Supabase explanation of Lovable-managed projects](https://supabase.com/kb/troubleshooting/cant-access-supabase-project-lovable-cloud).

## 4. Configuration prepared for later activation

The local client already supports the generated public variable names. No runtime code change is required merely to select Lovable Cloud as the backend provider.

For a later local run, copy only those public values into an ignored `.env.local` in the repository root:

```dotenv
VITE_SUPABASE_URL=<public URL from this project's .env>
VITE_SUPABASE_PUBLISHABLE_KEY=<public publishable or anon value from this project's .env>
```

These lines are placeholders, not real credentials. Do not paste administrator credentials into them. Lovable manages its generated environment configuration; don't replace its `.env` or generated client by hand. The client intentionally has no default backend and no fallback to another project.

Once configured, the app will still report missing application tables/RPCs until the separately authorized schema step is complete. That is expected; configuring the URL is not a completed storage deployment.

## 5. Stop here: later work, not authorized now

- Confirm the Cloud backend identity against this project's generated configuration.
- Review `backend/phase1.sql` against the actual Cloud database. Have Lovable manage any resulting migration after explicit authorization; do not run the prepared script or `supabase db push` now.
- Later configure owner-only email/password access, create the one real owner, and populate the singleton owner allowlist through Lovable-managed administration. No sample owner identity or password is invented.
- Integrate the local branch with the correct Lovable-connected repository through a reviewed Git change. Nothing has been pushed, merged, or published yet.
- Verify live login/logout, company isolation, reload persistence, private uploads/downloads, audit history, explicit commission calculation, and Arabic invoice printing.

## What changed and what remains

Changed in this documentation update: the target is now explicitly this project's Lovable Cloud backend; the former standalone Supabase dashboard activation steps have been replaced; Cloud enablement and public-value retrieval have exact navigation and scoped prompts.

Current status: the owner reports Cloud is enabled for PHARMACY-LEDGER-DASHBOARD and has supplied its public URL and publishable key. Read-only API checks were blocked by HTTP 403 / Cloudflare error 1010, so connectivity and key validity remain unverified. No application schema has been applied by this work. Schema deployment, owner provisioning, hosted verification, Git push/merge, and publication remain pending.
