# Analyst limitations correction audit

## Rule
Current workbook values describe facts; hypothetical inputs and forecast outputs must remain clearly labelled, without preventing useful conditional analysis.

## Checked places
- **Analyst server instructions** (`src/lib/analyst.functions.ts`): corrected fixed original-workbook framing and conflicting bans on proposed numerical assumptions; instructions now require current dates/settings, conditional new-audience funnels and separate reallocation arithmetic, without claiming execution.
- **Every screen's shared chat** (`src/components/app/Analyst.tsx`): builds the current brief per request, invalidates stale evidence, audits answers, and requires confirmation before task creation; follows the rule. No old messages or confirmed tasks rewritten.
- **Brief and before/after comparison** (`src/lib/analyst-brief.ts`): record boundaries, selected date, saved model settings and computed targets come from current inputs; regression-tested changed record end and elasticity.
- **All analyst tools** (`src/lib/analyst-tools.ts`): overview/campaign/weekly/quality reads use current context; plan uses current workbook history end and settings; arithmetic is separate; task proposals do not execute before confirmation. Added the current pre-event show-up setting and clarified that full-history allocation uses observed attendance/show-up, not that pre-event assumption.
- **Live and retained activity descriptions** (`src/lib/analyst-activity.ts`): actual tool result values are dynamic; removed the fixed “full 2025 record” source description. Existing retained activity records are unchanged.
- **Evidence audit, correction request and displayed warnings** (`src/lib/analyst-rigor.ts`): fixed sentence splitting and matching for `e.g.`; hypothetical ₹15,000 passes as an assumption while an unsupported factual ₹15,000 transfer still fails. Scope does not extend into the next factual sentence.
- **Saved chat and replay** (`src/lib/analyst-history.ts`): validated history stores prior text as prior text, with revision-aware evidence reuse; left existing records and keys unchanged.
- **Planner page and calculation engine** (`src/routes/planner.tsx`, `src/lib/planner.ts`): current workbook history end, saved/draft controls and computed outputs; assumptions labelled; follows the rule. Defaults and calculations unchanged.
- **Strategy page and calculation engine** (`src/routes/strategy.tsx`, `src/lib/strategy.ts`): current workbook/plan produce contribution estimates; model contribution and judgement scores disclosed; follows the rule. Original city choice and example experiments unchanged.
- **README**: corrected the blanket refusal for missing demographic/market facts to permit labelled simulated scenarios, documented the updated boundaries and verification limits. Original historical audit figures remain historical.
- **Background/server workspace processing**: no such processing added; the existing analyst relay touches no stored workspace data. Permissions, settings and example data unchanged.

## Verification
- 58/58 tests passed across nine files; preview build OK.
- Real limitations and simulated-campaign questions reached the chat UI, but both returned Gemini's free-tier quota error. Live wording and the 180-attendee/₹83.33 scenario reply remain unverified until quota is available.
- This audit did not republish or change already submitted PDF/ZIP snapshots.