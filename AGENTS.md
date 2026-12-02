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

## DECORE A LEI legacy app
- The original vanilla JS app lives in public/decore/ and is mounted by src/routes/index.tsx (markup in src/legacy/body.html, scripts injected in order, then DOMContentLoaded dispatched). Why: faithful migration of a 145 KB imperative app and ~16 MB of law/question data without bundling it.
- Legacy app now lives at /app under _authenticated; / redirects there. Cloud sync (src/lib/cloud-sync.ts) stores the app's exportBackup() JSON in public.user_backups (one row per user), pulled before boot and pushed debounced after every DecoreDB write. Why: reuse the app's own backup format without rewriting its IndexedDB layer.
- Sign-out does a full page reload to /auth. Why: the legacy app keeps global in-memory state that React cannot tear down.
