# Chat math display audit

**Rule:** math must appear as readable symbols and formulas, not raw `$\neq$` notation, without changing the answer's stored text or numbers.

## Places checked
- Shared analyst Markdown view (`src/components/app/Analyst.tsx`): the only Markdown renderer found in the app; fixed with remark-math and KaTeX, with trust disabled. Applies to new, restored and follow-up replies.
- Shared frame (`src/components/app/AppShell.tsx` and `src/routes/__root.tsx`): one analyst instance serves Overview, Campaigns, Campaign detail, Diagnose, Planner, Strategy, Tasks and Data; no separate renderer needs a second fix.
- All eight content routes: searched formula/math syntax; ordinary values use plain text, Unicode or JSX rather than raw LaTeX. Planner's calculation contract already uses ×, ÷ and a superscript; unchanged.
- Shared math styling (`src/styles.css`): local KaTeX stylesheet/fonts; display formulas scroll within the chat rather than enlarging the panel.
- Chat history (`src/lib/analyst-history.ts`, read earlier in this request's conversation): prior messages are kept as strings; no migration or rewrite. Verified browser storage remained byte-for-byte unchanged after rendering.
- Analyst relay and tools (read earlier in this conversation): send text and compute values, not visual markup; no calculation, instruction, persistence or permission changes made.
- Submission generator: plain PDF text/formulas, not the chat renderer; no raw LaTeX display found. Existing submitted documents left unchanged.

## Verification
Browser checks at 783×576 and 390×576 rendered the exact historical/marginal CPA example, a fraction, and a long block formula. Inspected screenshots; navigation to Planner and Campaigns preserved the same rendered saved reply; no page errors. Twelve related tests passed (refresh/history flow and evidence checks); preview build OK. No Gemini request was needed to verify rendering existing replies.