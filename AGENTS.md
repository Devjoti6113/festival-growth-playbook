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

## Project rules
- All metrics come from `src/lib/metrics.ts` (pure, as-of-date snapshot); dashboard, planner, analyst tools and slides must reuse it — one source of numbers keeps outputs consistent and testable.
- Dataset = bundled original JSON asset overlaid by per-sheet overrides saved in the visitor's browser; reset = delete overrides — keeps the original available for grader testing.
- AI analyst tools execute in the browser on current data; the server function only relays to Google Gemini (OpenAI-compatible endpoint, GEMINI_API_KEY secret) — answers stay grounded in what the user sees.
- No login and no server-side workspace: sheet overrides, settings and tasks live only in browser IndexedDB through `src/lib/workspace-local.ts`, re-validated on every read; never add a server function or table policy that reads or writes workspace data without verifying a signed-in caller — a record anyone can reach cannot be protected, and per-browser storage keeps grader access open with nothing to attack.
- The analyst relay is the only server function; the earlier workspace tables stay locked (RLS on, no policies) and unused — do not read or write them from app code.
- Preserve the single analyst conversation, model context, and draft in versioned, validated browser storage after hydration; never persist loading state or automatically replay requests — refresh retains chat without requiring login.
- Fingerprint analyst inputs with browser SHA-256 before sending each turn; reuse supplied tool evidence only for the same dataset/date/settings/tasks revision, dropping old model context but retaining the visible transcript after changes — avoids redundant lookup rounds without stale answers.
- Render one always-mounted analyst instance (hidden with CSS, never unmounted) and save submitted questions synchronously before asynchronous work — resizing, hiding and immediate refresh must not discard conversation state.
- The frame (menu | page | analyst) is one CSS grid in `src/styles.css` that enforces the page's minimum width and decides where the analyst sits; components only set size variables and `data-*` state — panel settings must never squeeze page content.
- Page content sizes itself with container-query variants (`@md:` …) against `.workspace-content`, never viewport variants (`md:` …), which stay reserved for the frame and portaled dialogs/popovers — the analyst column changes the available space without changing the screen width.
- Chat updates scroll only the transcript element; no page-level scrolling (`scrollIntoView`, `window.scrollTo`) from the analyst — it made every page open scrolled to the chat.
- Keep layout preferences browser-local, validated after hydration, and versioned in the storage key when defaults change meaning.
- Theme selection uses a separate validated browser-local key after hydration and the root `dark` class; all surfaces use shared CSS tokens so navigation, dialogs and charts change together without touching workspace data.
- Keep the first-visit tour dismissible and replayable through workspace controls — onboarding must never block grader access.
- Keep numeric-example scope sentence-local in the analyst evidence audit, and derive limitation dates/model values from the current brief; labelled scenario inputs are not historical evidence — this prevents false alarms without weakening factual checks.
- Render analyst math through remark-math and untrusted-mode KaTeX in the shared Markdown view, with local fonts/styles and scrollable block formulas; keep saved text untouched — this fixes old and new replies without altering evidence or calculations.
