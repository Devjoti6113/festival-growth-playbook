# CampusFest Growth Center — Challenge A: Attendee Growth

- **Author:** Devjoti Datta
- **City:** Bengaluru
- **Historical dataset:** CampusFest 2025, 15 January–20 April 2025
- **2026 planning budget:** ₹3,00,000, equal to the revised 2025 plan (the Planner reads it from the workbook's latest target, so an uploaded workbook with a different budget is planned with that budget)
- **Working product:** https://festival-growth-playbook.lovable.app (no login required)

## Submission contents

1. **Working product:** analytics dashboard, campaign management, diagnosis, editable 2026 planner, ranked strategy, persistent tasks, Excel upload/edit/reset, and embedded AI analyst.
2. **Exactly three strategy slides:** `Devjoti_Datta_CampusFest_Strategy.pdf`.
3. **This README:** research, assumptions, calculations, data sources, prioritization, setup, tools, verification, and limitations.
4. **Complete source code:** `Devjoti_Datta_CampusFest_Source_Code.zip`, including the application, tests, original workbook/data, PDF scripts, dependency lockfile, and local setup instructions. Dependencies, build output, repository history, and private environment values are excluded.

The original workbook remains available in **Data → Download original Excel**. **Reset to original 2025 data** removes uploaded/edited sheet overrides without deleting tasks or planner settings.

Uploads, sheet edits, planner settings, tasks, and the analyst conversation are saved **in the visitor's own browser**. Every new visitor therefore starts from the original 2025 data, and nobody can read, change, or erase another visitor's work (see §9, *Where data is stored*).

## 1. Product workflow

| Screen | What a user can do |
|---|---|
| **Overview** | Select an as-of date; see a **What needs attention** panel (Stop-threshold campaigns, goal gaps, weak show-up, overdue tasks, unknown campaign IDs, each with *Open campaign*, *Open tasks* or *Ask analyst*), targets versus actuals, full funnel, weekly pace, event-day visitors, campaign shares, and pre-event projection. |
| **Campaigns** | Compare seven campaigns, sort KPIs, edit Scale/Change/Stop thresholds, create/edit campaigns, and open campaign details. |
| **Campaign detail** | Inspect weekly trends and bottlenecks; add, edit, or delete daily marketing records; manage linked tasks. |
| **Diagnose** | Find each campaign's weakest stage versus blended conversion; inspect no-shows, cancellations, opt-outs, recent changes, and data-quality exclusions. |
| **Planner** | Use the workbook budget or type a custom one; change response curves, scale limits, idea assumptions, and 3,000–5,000/day venue capacity; save the model and inspect actual allocations. |
| **Strategy** | See observed audience pools, five ranked bets, model contributions, resources, tests, KPIs, risks, and Scale/Change/Stop rules; send a test to Tasks. |
| **Tasks** | Create/edit/delete actions (kept after refresh) with owner, deadline, priority, status, and linked campaign; filter by status, owner or *Overdue*; sort by deadline, priority or newest; export CSV. Analyst proposals appear only after confirmation, and deadlines are always today or later. |
| **Data** | Reviewer guide; download the original workbook or a blank template; upload a replacement and see blocking errors and warnings (sheet, row, column, value) plus a before → after table of headline numbers and row counts before saving; edit any sheet as validated JSON; restore original data. |
| **AI Growth Analyst** | Ask data questions and follow-ups, inspect tool calls and arithmetic, run planning what-ifs, and confirm proposed tasks. |

### One complete tested workflow

A copy of the original workbook was changed by **+₹1,000** in one Daily Marketing spend row. The upload preview showed **₹2,75,000** instead of ₹2,74,000; after confirmation, Overview showed ₹2,75,000; the analyst used `get_overview`, `get_data_quality`, and `calculate` and answered **₹2,75,000**, including 91.67% budget utilization and the ₹25,000 remainder. Reset then restored **₹2,74,000**. The browser run also created and deleted a task and saved/restored a capacity setting.

## 2. Data source and research

### Primary data

The supplied `Attendee_Dataset.xlsx` is the only source of historical campaign facts. It contains Event, Targets, Campaigns, Daily Marketing, People, Interest and Engagement, Registrations, Registration History, and Check-ins, plus Read me and Field guide. The workbook is fictional assignment data; no real attendee PII is used by the app's normalized calculations.

### Bengaluru rationale

Bengaluru was selected because its higher-education network, technology/startup ecosystem, and expanding public transport fit peer referrals, college-club partnerships, and community distribution. These are qualitative choice factors, not attendance evidence.

- [Bangalore University — institutional overview](https://bangaloreuniversity.karnataka.gov.in/27/overview/en)
- [Invest Karnataka — Bengaluru Urban profile](https://investkarnataka.co.in/our-districts/bengaluru-urban/)
- [Prime Minister of India — Bengaluru Metro Phase 3 approval](https://www.pmindia.gov.in/en/news_updates/cabinet-approves-two-corridors-of-bangalore-metro-rail-project-phase-3-project-for-44-65-km-with-31stations/)

**Research boundary:** the workbook does not contain the total Bengaluru student market, individual colleges, gender, revenue, or sponsor data. Slides therefore use the **observed 2025 identified pool** as potential reachable audience and explicitly do not invent a city-market size.

## 3. Counting rules

All product numbers come from `src/lib/metrics.ts`. Planner outputs come from `src/lib/planner.ts`; strategy rankings use both through `src/lib/strategy.ts`. Analyst tools call those same modules. Slide data is exported from them by `scripts/export_submission_data.ts`.

- **As-of date:** end of the selected day; later records are excluded.
- **Target version:** latest target whose `effective_at` is visible at that as-of moment. No future target is applied early.
- **External people:** only `person_type = external`; internal, staff, and test people are excluded.
- **Identified:** distinct external `person_id` visible by the as-of date.
- **Registered:** distinct external people with a visible registration. Attribution uses the earliest visible registration campaign.
- **Latest status:** latest visible Registration History row per person. Confirmed/cancelled/waitlisted/interested therefore change with the as-of date.
- **Attendee:** distinct external person with at least one **admitted + verified** check-in on an event day. Repeat scans and exact duplicate event IDs add no attendee.
- **Walk-in:** verified attendee without a visible registration; counted in total attendance but not in registered show-up.
- **Show-up:** attended-with-registration ÷ distinct registered external people = 1,925 ÷ 2,800 = **68.75%**.
- **Attribution:** registration campaign; otherwise first-touch campaign; otherwise unattributed/walk-in.
- **Spend:** sum of net posted Daily Marketing spend after exact activity-ID deduplication. Negative vendor credits remain in spend.
- **Anonymous events:** impressions, clicks, sessions, reach, registration starts, and interactions are never described as unique people.

## 4. Independently checked 2025 baseline

| Metric | Verified value | Goal in revised plan | Attainment |
|---|---:|---:|---:|
| Impressions | 10,29,015 | — | — |
| Clicks | 32,070 | — | 3.12% CTR |
| Landing sessions | 24,645 | — | 76.85% of clicks |
| Identified external people | 3,625 | 3,600 | 100.69% |
| Registered external people | 2,800 | 3,200 | 87.50% |
| Confirmed, latest status | 2,500 | — | 89.29% of registered |
| Cancelled / waitlisted / interested | 183 / 88 / 29 | — | — |
| Attended with registration | 1,925 | — | 68.75% show-up |
| Walk-ins | 125 | — | — |
| **Unique verified attendees** | **2,050** | **2,200** | **93.18%** |
| Net marketing spend | ₹2,74,000 | ₹3,00,000 | 91.33% used |
| Blended cost per registration | ₹97.86 | — | ₹2,74,000 ÷ 2,800 |
| Blended cost per attendee | ₹133.66 | — | ₹2,74,000 ÷ 2,050 |
| Day 1 / Day 2 visitors | 1,430 / 1,345 | — | distinct people per day |
| Repeat admissions removed from unique count | 1,200 | — | verified scans beyond first/person |
| Peak-day share | 69.756% | — | 1,430 ÷ 2,050 |

Data-quality ledger: 2 duplicate daily rows, 4 duplicate history rows, 20 duplicate check-ins, 60 internal/staff/test people, 50 denied check-ins, 30 pending check-ins, 30 unverified check-ins, 40 admitted verified non-external check-ins, and four vendor-credit rows totaling **−₹6,500**.

## 5. Campaign evidence

| Campaign | Spend | Identified | Registered | Attended | Show-up | Cost/attendee | Default decision |
|---|---:|---:|---:|---:|---:|---:|---|
| Student Referrals | ₹19,000 | 410 | 350 | 275 | 78.57% | ₹69.09 | Scale |
| Organic Search | ₹14,000 | 290 | 250 | 195 | 78.00% | ₹71.79 | Scale |
| College Partnerships | ₹31,000 | 500 | 450 | 385 | 85.56% | ₹80.52 | Scale |
| Community Groups | ₹16,000 | 250 | 200 | 165 | 82.50% | ₹96.97 | Scale |
| Campus Ambassadors | ₹42,000 | 600 | 520 | 390 | 75.00% | ₹107.69 | Scale |
| Paid Social | ₹93,000 | 960 | 680 | 340 | 50.00% | ₹273.53 | Change |
| Creator Partners | ₹59,000 | 490 | 350 | 175 | 50.00% | ₹337.14 | Stop |

Default decision rules: **Scale** at CPA ≤₹110 and show-up ≥70%; **Stop** at CPA ≥₹300 or show-up ≤40%; everything between is **Change**. Before the event, decisions are marked **Too early**. Thresholds are editable and persist. Reallocated plans give STOP campaigns ₹0.

Observed audience groups used on Slide 1:

| Audience route | Observed identified pool | Attendees | Combined CPA |
|---|---:|---:|---:|
| Peer referrals + campus ambassadors | 1,010 | 665 | ₹91.73 |
| College clubs + community groups | 750 | 550 | ₹85.45 |
| High-intent organic search | 290 | 195 | ₹71.79 |
| Paid social + creator partners | 1,450 | 515 | ₹295.15 |

## 6. 2026 quantitative model

### Explicit assumptions, not observed facts

- Budget = **₹3,00,000** (read from the workbook's latest target; a typed custom budget overrides it until *Use workbook budget* is clicked).
- **Before any verified check-in** (pre-event data), each campaign's attendees are projected as registered × the editable pre-event show-up assumption (69%), flags are re-judged on that projected cost per attendee, and every planner, strategy and analyst output is labelled *projected*. With the original data this mode is never used.
- If College Partnerships or Student Referrals is missing or renamed, the club and referral ideas use the cheapest campaign whose name or channel matches (partner/college/club or referral/invite), otherwise the blended cost per attendee; the idea's basis text states which.
- Campaign response: `attendees = 2025 attendees × (2026 spend ÷ 2025 spend)^elasticity`.
- Base elasticity = **0.50**; stretch elasticity = **0.70**. These encode diminishing returns; they are not causal estimates.
- Minimum test allocation = **0.30 ×** 2025 campaign spend; maximum scale = **2.50 ×**.
- Walk-ins remain **125**.
- Stretch idea budgets = ₹15,000 reminders + ₹35,000 club passes + ₹25,000 referrals + ₹5,000 win-back = **₹80,000**, leaving **₹2,20,000** for core campaigns.
- Reminder lift = **+8 percentage points**, not +8%.
- Club CPA = College Partnerships CPA × **1.25** new-channel factor.
- Referral CPA = Student Referrals CPA × **1.30** reward-cost factor.
- Win-back recovery = **25%** of 300 cancelled + waitlisted + interested people, then multiplied by observed show-up.

### Allocation method

The same-mix case preserves 2025 spend shares. The base and stretch cases remove STOP campaigns, establish proportional minimum test allocations, then allocate ₹1,000 increments to the highest modelled marginal attendee gain up to each scale cap. The UI reports actual allocated spend; if caps leave money unused, it shows a warning rather than claiming the full budget was spent.

### Results

| Case | Campaign/idea spend | Model attendees | Growth vs 2,050 | Blended model CPA |
|---|---:|---:|---:|---:|
| Same mix | ₹3,00,000 | 2,139 | +4.35% | ₹140.25 |
| **Base: reallocated campaigns** | **₹3,00,000** | **2,434** | **+18.75%** | **₹123.26** |
| **Stretch: campaigns + four ideas** | **₹3,00,000** | **3,201** | **+56.16%** | **₹93.71** |

Base campaign allocation: Campus Ambassadors ₹77,600; College Partnerships ₹77,300; Student Referrals ₹47,200; Community Groups ₹35,800; Organic Search ₹34,200; Paid Social ₹27,900; Creator Partners ₹0.

Stretch idea outputs:

- **Reminders:** 3,125 planned registrants × 8 points = **250 attendees**, ₹60/attendee.
- **Club passes:** ₹35,000 ÷ (₹80.52 × 1.25) = **348 attendees**, ₹101/attendee.
- **Referral rewards:** ₹25,000 ÷ (₹69.09 × 1.30) = **278 attendees**, ₹90/attendee.
- **Win-back:** 300 × 25% × 68.75% = **52 attendees**, ₹97/attendee.

The idea outputs are standalone model contributions. Do **not** add them independently to the base: stretch core-campaign attendance changes because ₹80,000 moves out of core campaigns, and audiences may overlap.

### Funnel equivalents on Slide 1

Base registered equivalent = (2,434.32 − 125) ÷ 68.75% = **3,359**. Stretch registered equivalent excludes reminder-attendee lift before dividing by show-up: (3,201.23 − 125 − 250.02) ÷ 68.75% = **4,111**. Identified, sessions, and impressions then use the observed blended 2025 conversion ratios. These are planning equivalents, not guaranteed channel volumes.

### Capacity sensitivity

`Unique-attendee capacity = seats per day ÷ peak-day share`.

| Seats/day | Unique limit | Base | Stretch | Binding | Budget to fill, if reachable |
|---:|---:|---:|---:|---|---:|
| 3,000 | 4,301 | 2,434 | 3,201 | Demand | ₹5,40,000 |
| 3,500 | 5,017 | 2,434 | 3,201 | Demand | Not reachable under current scale caps |
| 4,000 | 5,734 | 2,434 | 3,201 | Demand | Not reachable under current scale caps |
| 4,500 | 6,451 | 2,434 | 3,201 | Demand | Not reachable under current scale caps |
| 5,000 | 7,168 | 2,434 | 3,201 | Demand | Not reachable under current scale caps |

Budget-to-fill searches ₹10,000 steps up to ₹20,00,000. At the starting capacity, **demand rather than seats binds**. Changing the slider recalculates the cap, target, binding constraint, required budget, and cost per attendee at fill.

## 7. Five ranked bets and trade-offs

Priority score = **impact × confidence × speed ÷ cost**, each scored 1–5. Impact and cost scale from current model outputs. Confidence and speed are judgement assumptions shown in the product and slides; they are not sourced facts.

| Rank | Bet | Model contribution | Budget | Score | Main trade-off |
|---:|---|---:|---:|---:|---|
| 1 | Reallocate to efficient campaigns | +295 | ₹0 incremental | 110.0 | Diminishing returns and audience overlap |
| 2 | Confirmed-to-attended reminders | +250 | ₹15,000 | 21.7 | Message fatigue; lift must be proven |
| 3 | Bring-your-squad referral rewards | +278 | ₹25,000 | 17.2 | Fraud and overlap with organic invites |
| 4 | Bengaluru college-club group passes | +348 | ₹35,000 | 12.0 | Coordinator dependence; existing partnership overlap |
| 5 | Cancelled/waitlisted win-back | +52 | ₹5,000 | 12.0 | Small, potentially stale pool |

**Double down:** reallocation, reminders, referrals. **Controlled pilots:** club passes and win-back. **Avoid:** scaling Creator Partners at ₹337 CPA or Paid Social at ₹274 CPA before pilot results meet the Scale rule; never reward unverified sign-ups.

Each bet in the app and Slides 2–3 includes its test, resources, timeline, KPIs, leading signal, risk, and Scale/Change/Stop action. Reminder tests use a random 10% holdout; referral rewards depend on verified entry; club tests use matched clubs; win-back uses message/holdout groups.

## 8. AI analyst: grounding and uncertainty

The analyst uses Google Gemini through a server-side call. `GEMINI_API_KEY` is stored in Lovable Project Settings → Secrets and never shipped to the browser.

Available tools: overview, campaign comparison, weekly trend, data quality, tasks, 2026 plan/capacity what-if, safe arithmetic, and task proposal. Tools execute against the **currently loaded dataset, selected as-of date, thresholds, settings, and tasks**. Derived arithmetic goes through a restricted parser, not `eval`.

The prompt requires evidence versus assumption versus recommendation, concise formulas, correct treatment of anonymous events, and explicit insufficiency for unsupported demographics, colleges, causality, revenue, or dates outside the data. Task proposals require user confirmation. The interface exposes tool names, arguments, and returned values for inspection.

Missing historical evidence does not prevent exploring new audiences or campaigns: the analyst can propose explicitly labelled simulated funnel inputs, calculate conditional contributions and sensitivity, and recommend validation experiments. Named-channel transfers are separate illustrative calculations, not changes applied by the planner or executed campaigns. Limitation dates, model inputs and forecasts describe the currently loaded workbook/settings rather than fixed original values. Example markers such as `e.g.` keep a hypothetical amount labelled as an assumption within its sentence; unsupported factual amounts are still flagged.

**Latest limitations-correction verification (26 November 2026):** all 58 tests across nine files passed, including the ₹15,000 example versus an unsupported actual transfer, sentence-local assumption scope, simulated-input arithmetic, and updated record/model settings. Real limitations and new-campaign questions were attempted in the browser, but Gemini returned a free-tier quota error for both; the updated model-generated wording has not yet been verified live.

A live tested answer after the +₹1,000 workbook edit correctly reported ₹2,75,000, ₹25,000 remaining, ₹98.21/registration, and ₹134.15/attendee. This was an external AI call, not a hardcoded response.

**Guardrails added on top of the prompt (code, not model goodwill):**

- **Evidence check on every answer.** Before an answer is shown, each rupee amount, percentage, multiple, and count in it is matched against the current snapshot, the lookups run for that question, and numbers the user supplied; a rupee figure is never confirmed by a head count, nor a percentage by an amount. Figures reproducible by simple arithmetic on traced figures pass as calculations. If a figure cannot be traced, or a question about all campaigns leaves campaigns out, the draft is sent back **once** for correction; anything still untraceable is listed under the answer as unverified instead of being hidden.
- **No lazy answers.** The instructions require covering every campaign when the question is about all of them, giving one verdict rather than a menu, looking behind averages, arguing against its own conclusion, and re-checking the data before conceding or holding a position when challenged.
- **Change awareness.** A compact, always-current summary of the data accompanies each question, so greetings and headline questions need no lookup. When the workbook, as-of date, thresholds, planner settings, or tasks change mid-conversation, the analyst is told exactly what moved (before → after) and earlier evidence is no longer reused.
- **Visible work.** While it works, the chat shows specific steps (reading which worksheets, comparing with the previous state, calculating, checking figures); the step list stays expandable on the finished answer.
- **Trust boundary.** The analyst's rules are assembled on the server. Text arriving from the browser — the data summary, earlier answers, lookup results — is passed only as reference material and cannot replace those rules.
- **Conversation memory.** The chat, its context, and an unsent draft are kept in the browser after refresh; a pending request is never replayed automatically. The trash icon clears it.

## 9. Setup and operation

### Run locally

Requirements: Bun. No database is needed for the dashboard or browser-saved workspace. Extract `Devjoti_Datta_CampusFest_Source_Code.zip`, open the extracted `CampusFest_Growth_Center_Source` folder, then run:

```bash
bun install
bun dev
```

The original JSON and Excel files are included at the local public paths used by the app, as well as in the test fixtures; their checksums match the assets on the live product. No download from the live app is needed.

For the analyst in the hosted product, add `GEMINI_API_KEY` in **Project Settings → Secrets**. For a standalone local analyst call, copy `.env.example` to `.env`, add that key, and supply the two public `VITE_*` backend values listed there for the generated session middleware. Never put a private key in source or a `VITE_*` variable. Without AI configuration, the dashboard, planner, management tools, uploads, and tests still work; the analyst cannot answer until its setup is complete.

### Where data is stored

- **Original dataset:** bundled with the app and never modified.
- **Uploads, sheet edits, planner settings, thresholds, tasks:** the visitor's browser (IndexedDB), validated again on every read. If a browser refuses storage (some private windows), the app still works for the open tab and the Data page says that nothing will be kept.
- **Analyst conversation and layout preferences:** the visitor's browser (localStorage).
- **Server:** stores no application data. Its only job is relaying analyst requests to Gemini with the secret key.

There is deliberately no login. Because nothing is shared on a server, one visitor cannot see, alter, or wipe another's work, and a grader always opens the original numbers used in the slides. The trade-off is that work does not sync between people or devices, and clearing browser data removes it.

### Verify

```bash
bunx vitest run
oj typecheck -b --noEmit
python3 scripts/audit_original.py
python3 scripts/generate_submission.py ./Devjoti_Datta_CampusFest_Strategy.pdf
```

The PDF generator calls `scripts/export_submission_data.ts`, so the deck uses the app's metrics and planner rather than re-keyed numbers. Python PDF generation requires ReportLab; rendering inspection used Poppler `pdftoppm`.

### Data updates

1. Download the original Excel file, or **Download blank template** (every sheet, required/optional columns, one linked example row and a field guide).
2. Change rows. Sheet and column names are matched ignoring case, spaces and hyphens ("Campaign ID" = `campaign_id`, "Checkins" = "Check-ins"); column order does not matter; extra sheets and blank rows are ignored.
3. Upload on **Data**. Accepted dates: Excel dates, `YYYY-MM-DD`, `DD/MM/YYYY` (Indian order), `DD-MM-YYYY`, `12 Apr 2025`, `Apr 12, 2025`, with optional times (`18:30`, `6:30 pm`). Amounts may be `1,200` or `₹1,200`.
   - **Blocking errors** (nothing is saved): missing sheet or required column, a non-numeric number, an unreadable or blank required date, a blank ID, duplicate campaign IDs, event end before start, non-Excel files. Each names the sheet, row, column and value.
   - **Warnings** (can still save): spend on campaign IDs missing from Campaigns (shown with its amount, also in Diagnose and Overview), people missing from People, negative counts, check-ins outside event days, repeated IDs, and an empty Check-ins sheet.
4. Review the before → after table (attendees, registrations, spend, cost per attendee, base and stretch targets) and row counts.
5. Confirm replacement. All nine sheets are saved to browser storage in one all-or-nothing step.
6. Verify any screen or ask the analyst.
7. Reset to restore the bundled original.

Campaign and daily-record forms cover common in-app edits; Data also provides validated JSON editing for every sheet.

## 10. AI/tools disclosure: reused versus modified

| Tool/library | How used | Reused versus modified |
|---|---|---|
| **Lovable AI** | Accelerated application coding, interface prototyping, debugging, tests, and document generation | AI output was reviewed, edited, and audited; strategy inputs and calculations were not accepted without executable checks |
| **Google Gemini** | Embedded analyst reasoning and tool-selection | Custom system instructions, tool schema, browser-side data execution, error handling, and user-confirmation workflow |
| **Assignment workbook** | All historical facts | Original retained unchanged for reset/testing; normalized copy used for calculations |
| **TanStack Start/Router/Query** | Application, navigation, data refresh, one server function | Starter reused; routes custom; the single server function relays analyst requests to Gemini |
| **Lovable hosting and secrets** | Hosts the app and holds the Gemini key | No application data is stored on the server |
| **Browser IndexedDB / localStorage** | Sheet overrides, settings, tasks; chat and layout | Custom validated storage module, no library |
| **SheetJS 0.20.3** | Excel parsing | Open-source library reused; custom aliases, normalization, validation, preview, and size/row limits |
| **React, Tailwind CSS, shadcn-style primitives, Lucide** | UI and icons | Primitives reused; custom light/dark themes (GitHub-derived palette, Mona Sans with tabular figures) and custom application screens |
| **remark-math / rehype-katex / KaTeX** | Inline and block math in analyst answers, including saved replies | Libraries reused with untrusted rendering, local styles/fonts and horizontally scrollable block formulas; display only, no change to calculations or stored answer text |
| **Recharts** | Funnel/trend charts | Library reused with custom data mappings |
| **ReportLab / Poppler** | PDF creation and visual QA | Custom three-slide generator; rendered every page for inspection |
| **Vitest / Playwright / fake-indexeddb** | Regression and end-to-end checks | Custom original-data, mutation, planner, parser, analyst, task, storage, and upload tests |

No external strategy template was used. No AI provider output is treated as a source of historical facts.

## 11. Verification evidence

**Upload robustness (29 November 2026).** 22 synthetic variants of the original workbook are built in code and tested in `src/test/upload-robustness.test.ts`, and the same files were uploaded through the browser:

| Variant | Result |
|---|---|
| Original | 2,050 / 2,800 / ₹2,74,000; base 2,434; stretch 3,201 |
| Title-case headers; DD/MM/YYYY and "12 Apr 2025 6:30 pm" dates; UPPERCASE statuses; "₹1,200" amounts; renamed, reordered and extra sheets; blank rows; missing optional columns | Same totals as original |
| All dates +1 year (2026 event) | Same totals, as-of moves to 2026 |
| New campaign C08 | Appears everywhere |
| College Partnerships + Student Referrals removed | Ideas sized from closest match, basis stated |
| Empty Check-ins | Projected plan (base 2,181, stretch 2,723), labelled |
| ₹0-spend campaign | No NaN/Infinity anywhere |
| Spend on unknown campaign C99 | Warning with amount; totals reconcile (₹2,79,000) |
| Targets budget ₹5,00,000 | Planner plans ₹5,00,000 |
| "n/a" in clicks; missing Targets sheet; blank event start; unreadable date; empty workbook, CSV text, random bytes | Rejected with sheet/row/column/value, no crash |
| Blank template | Parses cleanly |

Every page was also rendered in headless Chrome with the original data and after uploading the no-check-ins workbook: no `NaN`, `Infinity` or `undefined` text and zero console or page errors.


- **98 automated tests passed** across 12 files (58 original + 40 added for upload robustness, date parsing, deadlines, alerts and CSV): original baseline, as-of target switch, exact duplicate/repeat scans, external/internal/test exclusion, denied/pending/unverified scans, non-event-day scans, latest status, spend edits, planner response to changed data, small-budget allocation, unspent scale caps, STOP allocation, capacity monotonicity, five ranked bets, original Excel round-trip, invalid workbook rejection, arithmetic safety, unsupported dates, task confirmation, chat surviving refresh, layout preferences, the analyst evidence check (made-up figures, omitted campaigns), change detection, and browser storage (edits survive reload, a new browser starts from the original, reset keeps tasks and settings, invalid sheets and tasks are rejected, damaged records are skipped).
- **Independent Python cross-check passed:** a separate standard-library implementation reproduced 2,050 attendees, 125 walk-ins, 2,800 registrations, 3,625 identified people, 2,500 confirmed, ₹2,74,000 spend, and both event-day totals.
- **TypeScript check passed. Preview build passed.**
- **Live browser audit passed:** Overview values; 14/15 March target switch; Diagnose; Planner save/restore; five Strategy bets; task create/read/delete; changed Excel validation/save; Overview recalculation; analyst answer from changed spend; reset. **Zero console or page errors.**
- **Storage audit in a real browser passed (14 of 14 checks):** three starter tasks on first visit; a created task and a deleted starter both persist after reload; planner capacity 5,000 persists; a +₹1,000 sheet edit shows ₹2,75,000 after reload; a second visitor still sees ₹2,74,000 and the original tasks; a second tab updates itself; reset restores ₹2,74,000 and leaves tasks and settings alone; a full nine-sheet Excel upload persists; **no server request was made for workspace data**; zero console or page errors.
- **Analyst checks passed live:** "rank every campaign and tell me what to cut" covered all seven campaigns with a verdict and every figure traced; a pushback ("Creator Partners is clearly the best") was re-checked against the data and the position held, with one untraceable figure flagged as unverified. A greeting was answered in about 4 seconds with no data lookup; a headline cost question needed no lookup (₹133.66 per attendee, ₹2,74,000 spend); after a +₹1,000 edit mid-conversation the chat showed "26 values changed since the last answer" and the answer compared before and after (₹2,74,000 → ₹2,75,000; ₹133.66 → ₹134.15), with all 38 figures traced.
- **PDF QA:** exactly three 16:9 pages; all rendered and inspected, including table bottoms, footers, name, thresholds, and AI workflow. No clipped or missing required section was found.

## 12. Known limitations

1. Forecasts are scenario models, not causal forecasts. Elasticities, idea lifts, penalties, recovery, confidence, and speed need real pilots.
2. Attribution uses recorded registration/first-touch fields; it does not prove incrementality or de-duplicate cross-channel influence beyond person IDs.
3. No login and no shared server data: uploads, edits, settings, and tasks live in each visitor's browser. That keeps grader access open and safe, but work does not sync across people or devices and is lost if browser data is cleared. A real team deployment would add sign-in and per-team storage.
4. Gemini free-tier quotas and service availability can interrupt chat. A 20-second timeout and clear error prevent indefinite waiting; local analytics are unaffected.
5. The original workbook lacks city-market size, college names, demographics, ticket/sponsor revenue, and causal holdouts. These cannot be established as facts from that workbook; the analyst can explore clearly labelled assumptions or simulated scenarios and explain what evidence would validate them.
6. The model holds walk-ins constant and uses observed peak-day share for capacity; changed event-day patterns require recalculation from new check-ins.
7. Reach equivalents use blended conversion rates and are not a guarantee of platform delivery.
8. Slash dates are read as DD/MM/YYYY (Indian order). A US-style MM/DD/YYYY file will be misread where the day is 12 or less, and rejected where it is above 12; use YYYY-MM-DD or Excel dates to avoid ambiguity.
9. Tasks saved in a browser before 29 November 2026 keep their earlier starter text; a new visitor gets the corrected starter tasks with deadlines relative to their first visit.
