# CampusFest Growth Center — Challenge A (Attendee Growth), Bengaluru

## Decisions locked
- City: Bengaluru (dense college cluster, startup/brand partner ecosystem, metro access). Reasoning goes on Slide 1 and in the README.
- Attendee = unique external person, admitted + verified scan, either day (2025 actual: 2,050, of which 125 walk-ins shown separately).
- 2026 budget: Rs 3,00,000 (growth from reallocation, not more spend).
- Venue capacity: slider 3,000 to 5,000 per day; shows how the stretch target, required reach, spend and cost per attendee change, and where demand (not seats) becomes the limit.
- Data: Excel upload (same 11-sheet format) plus in-app edits; everything recalculates.
- No login; one shared workspace.
- Deliverables: app, 3-slide PDF (name: Devjoti Datta), README.

## What gets built
1. **Overview dashboard**: full funnel (impressions, clicks, sessions, identified people, registration starts, registrations, confirmed, attended), each step's conversion, targets vs actuals using the target version in force on each date, budget pace, projected outcome.
2. **Campaigns page**: ranking of the 7 campaigns by cost per attendee, attendance rate, cancellations/opt-outs; Scale / Change / Stop flag from editable thresholds; drill into one campaign over time.
3. **Bottleneck view**: biggest drop-off per campaign, cancellation and no-show analysis, data-quality panel (excluded test/staff/internal, duplicate scans, denied/pending/unverified).
4. **Planner (2026)**: base vs stretch built from 2025 conversion rates, budget reallocation across campaigns, capacity slider 3k–5k.
5. **Execution**: campaigns (edit owner, dates, budget), tasks (owner, deadline, status, linked campaign), action items. Saved permanently.
6. **Data page**: upload Excel, preview counts and errors before replacing, reset to original 2025 dataset (kept for chatbot testing).
7. **AI Growth Analyst (side panel)**: answers only through calculation tools over current data (funnel, campaign compare, cost per attendee, target gap, what-if), shows the numbers it used, labels evidence vs assumption, says when data cannot answer, remembers follow-ups, proposes tasks that are created only after you confirm.

## Strategy content (Slides + README)
- Slide 1: Bengaluru reasoning, audience segments and size, funnel model from 2025 rates, base and stretch targets, capacity limits.
- Slide 2: five ranked ideas scored on impact, confidence, cost, speed (ICE-style), with contribution, budget, timeline, test, KPIs; what to double down on and what to reject.
- Slide 3: per idea, leading signals and scale/change/stop thresholds, and how the dashboard and AI support each decision.
- README: research and sources vs assumptions, all calculations, framework, setup, AI tools used, what was reused vs modified, how outputs were verified, limitations.

## Technical details
- Lovable Cloud database: tables mirroring the 11 sheets plus tasks, action_items, thresholds, plan_settings, chat history. Open access policies (no login, per decision).
- One shared metrics module (pure TypeScript) used by dashboard, planner, chatbot tools and PDF numbers; unit tests assert hand-checked 2025 values (e.g. 2,050 attendees, 125 walk-ins, spend totals, target version switch on 15 Mar).
- Excel parsing with SheetJS in browser, validated, then bulk replace via server function.
- Chatbot: Lovable AI Gateway with tool calling; tools run server-side against the database; no hardcoded answers.
- Slides generated as PDF from the same computed numbers, visually checked; saved to Files.
- Distinctive visual direction: dark "command center" with one warm accent, editorial type; not default purple.
