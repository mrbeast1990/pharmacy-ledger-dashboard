<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application architecture
- Keep protected pages under `src/routes/_authenticated/` and the email/password page at `/auth`; owner checks go through `src/lib/auth-access.ts` and the existing `is_owner` RPC because direct `app_owner` reads are denied.
- Use the company-keyed shared PharmacyPicker in entry forms and the existing addPharmacy operation for inline creation, so company isolation and retry-safe persistence stay consistent with account creation.
- Keep PWA registration in `src/lib/pwa.ts` with production, iframe, preview-host and `?sw=off` guards; generate the worker through VitePWA with static-only precaching and no runtime caches so HTML, auth and ledger data are never stored by it.
- Show mobile account/transaction cards below the same 768px breakpoint as bottom navigation, using the unchanged company-filtered rows and formatters to preserve desktop behaviour and company isolation.
- Start company snapshot reads alongside company settings inside the authenticated CompanyProvider; reuse company-keyed Query entries so authorization stays upstream and data never crosses companies.
- Printed statements and receipts use PrintDocument's body portal and A4 stylesheet; aggregate period totals only and keep RPC running balances authoritative, with receipts sourced from the exact saved payment in a successful fresh snapshot.
