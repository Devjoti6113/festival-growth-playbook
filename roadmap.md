# CampusFest submission audit

## Professional appearance
- [x] Apply Times New Roman and light cream surface variations; verified at 390px, 857px and 1440px.
- [x] Apply a light-first professional palette and a saved light/dark switch; verified both on desktop (1280px) and mobile (390px), with the choice surviving a reload.
- [x] Put every number in a column on one shared edge: funnel counts and their conversion percentages each get their own right-aligned column, the diagnose cancelled count is split from its percentage, and each metric card's progress bar sits inside the card border. Verified at 951px, 390px and 1280px.
- [x] Switch the app font to Mona Sans (Google Fonts), keeping IBM Plex Mono for analyst code; verified headings and body render in Mona Sans and tabular digits keep number columns aligned.

## Direct page addresses

- [x] Opening a page's address directly (e.g. /diagnose) now stays on that page: the first-visit tour no longer moves the visitor off the page they opened, and it still auto-starts from the app root and replays from the welcome-tour button. Verified for all six pages in fresh browser profiles.

## Chat math display
- [x] Render inline and block math in the shared analyst, including existing saved replies; verified the screenshot's `Historical CPA $\neq$ Marginal CPA`, fractions and scrollable narrow-screen formulas at 783px and 390px. Saved text unchanged; 12 related regression checks pass.

## Analyst limitations corrections
- [x] Use current record dates and model settings when explaining limitations.
- [x] Support clearly labelled new-audience and reallocation scenarios without claiming execution or causal proof.
- [x] Fix the hypothetical ₹15,000 false alarm while preserving checks on unsupported factual amounts; all 58 regression tests pass.
- [x] Verify the corrected wording with real Gemini answers: on the live link, a limitations question ("which colleges did attendees come from") was answered with the college names unrecorded, the closest channel evidence, an offer (not a created task) to add the field, and one untraceable figure flagged; a headline data question returned 2,050 attendees and ₹2,74,000. The new-campaign scenario wording was not re-run.

- [x] Audit metric, planning, analyst, persistence, and upload paths against changed data.
- [x] Add regression tests for counting rules, as-of dates, changed values, and capacity.
- [x] Finish Diagnose, Planner, Strategy, Tasks, and Data pages.
- [x] Verify the complete app in the browser, including an actual edit/upload/save flow.
- [x] Generate and visually inspect the 3-slide submission PDF.
- [x] Write the transparent README with setup, assumptions, AI disclosure, and verification.
- [x] Commit the completed submission.
- [x] Strengthen analyst personality, decision reasoning, alternatives, and evidence guardrails; verify a live answer.
- [x] Reuse analyst evidence on unchanged data and invalidate it after workbook, date, settings, or task changes.
- [x] Correct the misleading waiting label and verify chat survives refresh during and after an answer, resizing, hide/show, and page navigation.
- [x] Add a first-visit tour with replay and skip controls.
- [x] Add saved panel resizing, navigation collapse, and text-size controls.
- [x] Fix screenshot clipping and verify desktop/mobile layouts and chat preservation.

## Right-side analyst layout (published view)

- [x] Stop the chat from scrolling the whole page on load or on new messages.
- [x] Make the analyst a full-height right column that never overlaps the top bar and always leaves the page enough room.
- [x] Size every page's cards, forms and split panels from the space actually available (Campaigns, Campaign detail, Diagnose, Planner, Strategy, Tasks, Data).
- [x] Keep wide tables readable beside the analyst (first column stays visible while scrolling sideways).
- [x] Re-verify every page at 1280–1920 wide, with the analyst open/closed, at 90–120% text size and the widest panel settings.
- [ ] Make dragging the panel dividers, the layout sliders and text selection work on the published app; verify on the live link. (Works in the preview; waiting for the next publish to check the live link.)
- [x] Keep the analyst on the right at every desktop/laptop width (never below the page), with fonts and cards adapting instead of distorting.

## Change-aware, faster analyst

- [x] When data, date, planner settings or tasks change mid-conversation, tell the analyst exactly what changed (before -> after) so follow-ups compare old and new instead of starting over.
- [x] Give the analyst a compact always-current summary with every turn so common questions need no lookup round at all.
- [x] Keep earlier answers as "previous state" context after a change instead of discarding the conversation.
- [x] Verify with live questions: greeting (0 lookups), headline question (0 lookups), change data -> follow-up explains before/after.
- [x] Make "Thinking" clickable: show a live, step-by-step activity log (what it is checking, which data it read, what it compared) while it works and keep it expandable on the finished answer.
- [x] Replace the single "Thinking" label with live, specific statuses that change as work happens (Understanding the question, Reading <which data>, Comparing with previous state, Calculating, Finalising the answer).

## Security warnings before publishing

- [x] Remove the open server endpoints: uploads, edits, settings and tasks are saved in each visitor's browser, with no login.
- [x] Keep the three example tasks for every first-time visitor.
- [x] Tests and a real-browser run for saving, reload, reset, a second visitor and a second tab.
- [x] Update the README and the submission ZIP to describe where data is saved.
- [x] Mark the 8 warnings fixed and confirm with a fresh security scan (basic scan clean; deep scan not re-run).

## Ready next

- [x] After the next publish: on the live link, check that the planner capacity change (keyboard-driven) saves, survives a reload (5,000 restored, "Venue allows 7,168 unique attendees"), and makes no server request; the tour is dismissible and there are zero console errors.
- [ ] Faster analyst answers: the evidence check sent two of three data answers back for a rewrite over sums of two known values (e.g. ₹93,000 + ₹59,000); accept such sums and shares without a second round.
- [ ] Shorter greeting: the reply to "hi, who are you?" recites headline numbers; keep it to an introduction and one suggestion.
- [ ] Offer "Download my current data as Excel" on the Data page so browser-only edits can be moved to another device.

## Letter shapes and edges
- [x] Set a narrower font whose O reads like a zero: IBM Plex Sans Condensed replaces Mona Sans; verified tabular digits still align (0/1/4/9 columns identical width), the funnel and metric columns still share edges at 951px, and all 58 tests pass.
- [x] Make edges render smooth: text is antialiased (font-smoothing) and chart bars now have rounded ends (horizontal bars on Overview, daily bars on the campaign page); verified in light and dark at 951px and 1280px with no clipping.
- [x] Restore Mona Sans as the final font after the narrow-font trial.

## Source-code submission
- [x] Package the complete source, tests, original workbook/data and setup instructions without secrets, dependencies, build output or repository history.
- [x] Add the source-code zip to a new version of the submittable package and verify both archives; the extracted source passes all 58 tests and the independent data audit.

## Two bug fixes (requested, never reached disk — applying now)
- [ ] Correct the starter-task fact: "Paid Social has the highest cost per attendee in 2025" is false (Creator Partners ₹337.14 is highest, Paid Social ₹273.53 second); use the agreed wording and re-check every other seeded factual claim against the original data.
- [ ] Stop past due dates: prompt rule using today's real date passed from the browser, code enforcement in propose_task (missing/unparseable/earlier than today → today + 7 days) with a "Due date adjusted to a future date" line on the card, and the new-task form rejecting a past date (editing an old task stays allowed); add vitest tests for both rules.

## GitHub connection
- [ ] Connect the user's GitHub so edits there reach the app: explain that the repository link is made in Project settings → Git (the agent cannot connect it), and that pushes to the synced branch come into the app automatically while the published link updates on publish.
