## Gel Packing manual-only integration (15 Dec)
- [x] Disabled Gel Packing with the manual-only note and refused programmatic mapping/activation. Shared policy excludes its mapped machines before poll/scheduled/sync API calls and blocks job import; Smart Target hides stored queue entries and ignores its codes/family hints without changing records.
- [x] 82 regression tests pass, including the real handlers against an isolated client with accidentally active mappings; browser fixtures confirm the disabled option and unchanged confirmation behaviour. Build OK; no production data changed.
- [x] App publication confirmed: publish settings report fb05c8c8 published on 15 Dec at 11:56:32 UTC to anpmsystem.co.uk, containing the Gel Packing protection.
- [ ] Production functions await an authorized GitHub Actions SUPABASE_ACCESS_TOKEN for AN Maintenance. The corrected named workflow (--yes, synced as 5bdab886) was dispatched five times from fb05c8c8. Runs 49534907346 (poll), 49534916210 (sync-production), 49534920035 (job-import) and 49534923652 (smart-target-ahead) failed BEFORE deployment with an explicit provider 403: the token's account lacks endpoint privileges. Run 49534911000 (list-scheduled-jobs) failed installing the CLI due to a GitHub release rate limit. No production function was changed. Do not retry with the same unauthorized token or deploy to the old Cloud instance; after the owner updates the repository secret, dispatch only those five functions and verify each result. The public SHA check failed because sync had rebased the local commit; authorized reads confirmed the corrected workflow on main.

## iTouch never-reported mapping protection (15 Dec)
- [x] Added async-safe confirmation before activation/line assignment and a never-reported badge. 13 tests pass, including cancellation, failed-save retry, safe disabling/unmapping and conflict-ignore imports preserving existing/concurrent mappings. No production data was changed.
- [x] Browser fixtures confirm cancellation/confirmation and insert-only imports on the actual page, with a readable 390px dialog; build OK. App publication confirmed on 15 Dec at 11:56:32 UTC (fb05c8c8).

## Leader Scorecard corrected quality gates (15 Dec)
- [x] Replaced root-cause-dependent gates: Foreign Body never caps and retains a neutral BRC notice; Fail CCP, Wrong weight and other gates retain original occurrence-based behaviour, safety unchanged. Points attribution unchanged.
- [x] Added superseding migration 0011 and APLICAR/VERIFY-169; applied only to the old Cloud environment. PostgreSQL tests exercise original and previously patched views, mixed FB/CCP, attribution-independent CCP/weight, safety, ranking and preserved columns. Browser fixtures confirm Foreign Body with Maintenance/Production/undefined never caps, CCP/weight with Maintenance cap at 49, and the neutral notice prints.
- [x] Requested app publication on 15 Dec at the owner's request; deployment completion is not yet confirmed.
- [ ] Apply APLICAR-169 to AN Maintenance (supersedes 168 and works without it) and verify Nilton’s real November score. On 15 Dec no production connection or access token was available; auth-session --self refused because no matching account exists. No production migration was executed and the expected ~82% remains unverified.

## RAG Weekly real SharePoint sync (13 Dec)
- [ ] Run the 7 Dec week sync as an authorised user, review any overwrite confirmation with the owner, and verify the saved RAG figures on the page. At 15:14 the owner reported "Sincronização concluída" after clicking Sync, so that attempt completed without the previous 426. The agent still cannot drive the owner's session (`auth-session --self` reports no matching app account), and the current telemetry contains no RAG sync/read requests; a post-reload screenshot is needed to verify the displayed figures. No agent-executed production sync or overwrite confirmation has occurred.
- [ ] Locate the real RAG source. The owner confirmed the linked Jose Chillo account, but its personal OneDrive contains only the initial empty folders and getting-started PDF, with no shared items; SharePoint site root/search remain unsupported for this MSA. A direct SharePoint file/folder link was requested. No RAG data was changed.

## Finance Close employee comments (9 Dec)
- [x] Add one saved comment per employee and payroll period, editable only with `workforce.manage`, visible to authorised Finance Close viewers and carried to screen, PDF, print, Excel and appended CSV without changing payroll arithmetic.
- [x] 361 focused tests plus the 278-test Workforce/Finance Close suite pass, including async save/removal/error handling, saved-column migration, PDF/print/Excel data flow and the consolidated SQL package; TypeScript check and preview build pass. A real one-page PDF was generated and visually inspected with a wrapped comment. Development table is empty with RLS and four policies; no real employee comment was written.
- [ ] Apply `APLICAR-167-comentarios-finance-close.sql` to AN Maintenance before publishing and verify a real comment's save/readback and exported files; production access is unavailable.

## Employee and operator Communication menu (8 Dec)
- [x] Hide Meetings and Announcements from these profiles' navigation on all devices, including view overrides; keep Communication Hub, other roles, routes, notifications and authorization unchanged.
- [x] All 36 navigation tests pass, including both profiles across three devices with permission overrides and unchanged links for other listed roles; preview build OK. No real authenticated visual verification or publication claimed because production session access remains unavailable.

## Smart Target and SKU fill-time calibration (8 Dec)
- [x] Inspect current evidence paths: Smart Target uses recent product-family shift rates; batch fill-time review already computes exact SKU/machine medians after recorded-stop subtraction and rejects incomplete or overlapping runs.
- [ ] Validate proposed improvements against the last two months of real production batches and stops, comparing predictions using only history available before each shift. Blocked by unavailable production access; requested an export from the owner.
- [ ] Prepare reviewed SKU fill-time recommendations and evidence-backed target changes; preserve approved standards and frozen historical targets. Blocked by the production export needed to measure accuracy, not just change a formula.

## Smart Target Line 4 queue selection (7 Dec)
- [x] Trace queue ingestion, queue-first planning, Production Control precedence, off-plan exclusions and frozen forecasts. ABE250BR remaining the plan while CRE250 is actual/off-plan is valid existing behaviour, not proof of a code bug; no normalization rule maps CRE250 to ABE250BR.
- [x] Read the real 05:30 queue, saved forecast and Line 4 rows the owner ran on AN Maintenance: the queue held ABE250BR at seq 1 and CRE250 B1–B8 behind it, all Scheduled; the frozen forecast kept ABE250BR as the only job at 3,949. The data, not the code, picked ABE250BR.
- [x] Fix the "Plan changed" message, which dropped every job forecast 0 before comparing, so CRE250 was called "not in it"; it now checks every kept job and reads "CRE250 - B1"…"B8" as CRE250. 188 tests pass.
- [ ] Correct 07/12 Line 4's target: `CORRIGIR-smart-target-line-4-20261207.sql` is written and guarded on that id with expected_total 3949, but the frozen row stores no rates, so the two Line 4 rates (CRE250, ABE250BR) are still needed from the owner before it can run. No other row is touched.
- [ ] If a code bug is still suspected, add the exact regression and correct only affected saved plans/targets; identify every affected line. Do not infer production facts from the old Cloud fallback.

## Production Dashboard: Needs attention panel removed (8 Dec)
- [x] Delete the `<section aria-label="Needs attention">` block and the file-local StaffingAlerts, OvertimeAlerts and LineAlerts components, plus the imports only they used (addDays, AlertList, AlertItem, askShift, windowLabel, useStoppedLinesCount, woListHref). Staffing, Overtime, Output and "Go to" unchanged; no database, .env or vite.config.ts change.
- [x] Replace the "names what needs attention" test with one asserting no "Needs attention" region or text renders while Staffing, Overtime, Output and "Go to" still do; 7 page tests pass, Maintenance dashboard 8 tests and the migration-read guard 9 tests pass, build OK. Not published.

## Product allergens page (7 Dec)
- [x] Add read-only `/dashboard/product-allergens` beside SKU Products with the same `sku.manage` access, every SKU, coloured UK badges, counts, search, status and individual-allergen filters, pagination and phone cards; no data changes.
- [x] 62 focused tests pass. Desktop and 390px phone checks with isolated fixture data confirmed all-products and allergen-alert filtering, no horizontal overflow and no page errors. Real factory records were not read; not published.
- [x] Drop the "Product allergens" sidebar row at the owner's request on 08/12 — the allergen badges and colour key are already on SKU Products. The route and page stay for old links, like Stop Analysis; 54 navigation and allergen tests pass.

## Finance Close payslip review alerts (7 Dec)
- [x] Add explicit ready-for-review publication, private per-employee notices and period-specific links without changing payroll calculations; server checks Finance Close write access and an ended period, and deduplicates employee/period notices.
- [x] 42 focused tests pass; real migrated SQL passes in isolated PostgreSQL for authorization, private reads, eligible linked accounts, duplicate requests and future-period refusal. Preview build OK.
- [ ] Apply `APLICAR-payslip-review-notices.sql` to AN Maintenance and verify Daniel's own bell → own draft; the owner authorised one real notice only to himself on 7 Dec. Site published at 21:58 (commit a57dd316); restored requesting-user session still redirects Finance Close to login, so production delivery is not yet confirmed. No production alerts sent.

## Karoline's three-day weekend rota (6 Dec)
- [x] Add Karoline Goncalves' Friday–Sunday rota effective 4 Dec, reclassify unlinked board rows and preserve the factory's four-day Fri–Mon weekend crews and booked overtime.
- [x] 22 focused tests pass for Friday/Saturday/Sunday, Monday exclusion, effective date, request preservation and existing rota rules; migration applied to the development fallback, which has no matching board rows for 4–7 Dec.
- [ ] Apply `APLICAR-166-karoline-weekend-tres-dias.sql` to AN Maintenance and verify Sunday's real Board row — production access is unavailable; development verification is not production confirmation.

## Board staff calendar, monthly report and production publication (4 Dec)
- [x] Show the recorded starters/leavers calendar on Board with current staff totals by shift, without changing allocations or opening Employee.
- [x] Add monthly staff reporting and formatted Excel with starters, leavers, opening and closing totals; incomplete dates explicitly excluded from historical totals. 43 focused tests pass, including Smart Target regressions.
- [x] Request publication to the existing custom domain after a fresh backend security check; deployment scheduled, completion not confirmed. Preview build OK.
- [ ] Verify real factory calendar and apply/deploy the existing Smart Target correction for Line 5 — no AN Maintenance connection or deployment token is available; self sign-in has no matching account and Board/Employee both redirect to login. Do not write to the old Cloud fallback.

## Employee starters and leavers calendar (4 Dec)
- [x] Add a monthly calendar inside Employee using the recorded `started_on` and `left_on` dates, with filters and click-through to each employee record.
- [x] 12 focused tests pass for date placement, month boundaries, filters, missing dates and record opening; typecheck and preview build pass. No database changes or publishing.
- [ ] Verify the calendar with real factory records — the temporary test session is rejected by the app's sign-in and redirects to login; no authenticated visual check claimed.

## Employee list export by shift, with each shift's headcount (4 Dec)
- [x] Add "Export by shift" on the Employee screen: one list per shift, each heading carrying its own count, plus an all-shifts total; the plain CSV export is unchanged.
- [x] 21 regressions pass (grouping order, counts equal to the rows under each heading, flat export untouched); preview build OK. No database changes and no publishing.
- [ ] Verify the button on the live Employee screen — the minted test session is rejected by the app's own sign-in and lands on /login; no signed-in click claimed.

## Smart Target counts an off-plan SKU as a second plan (4 Dec)
- [x] Reproduce Line 5 today: planned CW2CNC, then actual CW825CNC when Blender 9 ended and Blender 10 started; one shift target only.
- [x] Exclude manual off-plan items from target distribution, planner sums, Smart Target inputs, line screens, reports and automatic jobs while preserving actual production and settled history.
- [x] Add focused regressions and the AN Maintenance SQL paste; 297 focused tests pass and the current preview build is OK.
- [ ] Apply `APLICAR-off-plan-skus-target.sql` to AN Maintenance, deploy `intouch-sync-production` and `calculate-shift-targets`, publish and verify today's real Line 5 shift — blocked by unavailable production access; the migration tool reached only the old Lovable Cloud fallback.

# Roadmap

## Finance Close Excel by shift and department (30 Nov)
- [x] Add a grouped Excel option using the filtered close rows, with a sheet per shift/department and numeric subtotals; preserve existing exports and payroll calculations. Prepare the file before a synchronous download click for tablets.
- [x] 52 workbook and Finance Close regressions pass, including written/read-back grouped files; preview build OK. No database changes or publishing.
- [ ] Verify the download with real factory records — the available requesting-user session is for the old database and redirects to login; no authenticated download claimed.

## Fill speed matrix mount performance (30 Nov)
- [x] Index stops and cache normalized keys; share query-time batch reviews and shift standards without changing results.
- [x] Defer and memoize searches, paginate heavy tables, share the SKU mutation and separate the SKU tab.
- [x] Equivalence benchmark: 2,000 batches / 6,000 stops, original 35,314 ms versus indexed 45 ms, identical standards and reviews; regression tests pass. No publishing requested.
- [ ] Verify real authenticated matrix mount — available requesting-user session belongs to the old database; current preview redirects to login. No production 21-second freeze resolution claimed from a signed-out check.

## End-to-end module labels and Finance Close output (31 Oct)
- [x] Correct all seven exact descriptions at navigation and heading sources; names already matched in the authenticated preview. Routes and permissions preserved.
- [x] Correct PDF Unicode symbols, date formatting, heading wrapping, payroll register and footer spacing; print now includes company, payroll register and excludes notification prompt. Figures and records unchanged.
- [x] Verify all seven signed-in preview headings/tabs, download October PDF (10 pages) and print output (12 pages); visually inspect every page and compare 195 rows, 144 available badge identifiers and headline figures. Payroll data is empty, so populated register/rates and other-role/mobile menus remain unverified. No publishing or deployment.

## Targeted seven-module correction
- [x] Correct verified Board/User Management navigation names, Board/Attendance/Overtime headings and all seven descriptions; reuse existing tabs/shortcuts and preserve route/action/role gates, design and workflows.
- [x] Run 297 existing tests across 14 files (all pass), including migration coverage; automatic preview build OK. Browser correctly redirects to login; signed-in module verification blocked because no requesting-user session could be minted. No database changes or deployment. Existing iTouch controls remain in System with their original permissions.

## Telemetry errors (29 Oct)
- [x] Rechecked 20:58 audit error: no current client reads table_name; both reads in useAuditLogs.ts already use deployed columns. Extended audit column regression for match/object and template selects; added missing-tab presence guard and valid-session/tab tests. All 30 focused tests pass; signed-in manager/Headcount/Audit Logs check sends zero presence RPCs or warnings, audit returns 206 with rows, build OK. The reported published-site query is not reproduced in current code; no production fix/deployment claimed. No database changes or publishing.
- [x] Check every audit_logs query against the nine existing columns; useAuditLogs.ts already uses entity_type and no current source references table_name. Added auditLogsColumns.test.ts; signed-in Audit Logs loads records with HTTP 206 and no invalid-column query.
- [x] Guard both presence lease writes in authenticatedRpc.ts using the pinned token's session_id; updated authenticatedRpc.test.ts, PresenceHeartbeat.test.tsx and aPresencaNaoBateSemTokenViva.test.tsx. All 24 focused tests pass; signed-in manager/audit navigation sends zero presence lease requests and logs zero presence warnings with the minted token; build OK. No database changes or publishing.

## Operator and engineer display labels
- [x] Trace TEC to Headcount chips and area/absence pickers; apply shared OP/ENG display mapping only; 39 regressions pass, signed-in preview shows 3 OP and 5 ENG badges with no TEC; no database changes or publishing.

## Production permission and SKU errors (27 Oct)
- [x] Verify deployed database identity: deployed scripts and live tool binding match; inspected function definitions, ACLs, owners, RLS and SKU dependencies.
- [x] Apply minimal directory/security and SKU identity/history safeguards in migration 0006; add pinned-token RPC calls, clear delete error and Active control.
- [x] Run 39 regressions; administrator manager/directory and same-value SKU edit pass; protected SKU delete rejected; anonymous functions reject access.
- [ ] Verify genuine login presence and operator scenarios — managed test tokens lack session_id; operator account question skipped. Frontend production deployment/PR not confirmed; no publish performed.

## Communication presence (uploaded brief 20/10)
- [ ] Prepare isolated implementation and pull request to `main` for review (20/10 clarification); no production deployment before review. PR creation tool unavailable in this session; production inspection needs the project-approved read-only query tool, and live verification needs two explicitly authorized accounts.
- [x] Inspect existing Hub, auth and leave sources; approved precedence and session expiry rules recorded. Production policy inspection blocked: required `query_database` tool unavailable; do not use unrelated databases.
- [x] Prepare pure availability/lease/calendar rules: 19 tests passed, alongside 29 existing leave tests; automatic build OK. No live feature until production verification and reviewed deployment are available.
- [ ] Implement secure own-availability persistence and authorized live presence without changing messages or employee records — blocked by required production inspection access and `main` pull-request deployment workflow.
- [ ] Integrate accessible status selection and indicators throughout the existing Hub — blocked by the authorized presence API, not a client-only simulated status.
- [ ] Verify separate real accounts, interruption/expiry/multiple sessions, leave privacy and desktop/mobile — blocked by live implementation and access to a second authorized account; existing admin Hub inspected without writes.

- [x] Verify and fix the global deadline cutting off slow imports/reports; 9 timeout tests passed and a controlled 16-second request completed in the authenticated app.
- [x] Verify and isolate active-leader query cache shapes; 2 cache tests passed and Quality's leader list showed 32 choices after navigating from Performance without reloading.

- [x] Fix Maikon's 21 Oct Night overtime overlapping his rota; Day retained, Night declined, SQL rollback regressions and 29 tests passed; live Night board shows Office suggestion and zero overtime.

- [x] Fill unplaced Headcount employees from habitual positions or each person's previous worked day; 65 tests and matrix browser check passed; authenticated 21 Oct Day shows 95 suggestions without saving production rows.

- [x] Fix audit activation action mismatch; deploy log-audit-event; 20 regression tests passed. Verify overtime snapshot columns already exist in production (21 responses); no schema/data changes needed
- [x] Draw Lab, Blender Room and Office in the Production band of the Headcount board; 93 sheet/block tests passed, live board shows all three under Production with totals unchanged

- [ ] Verify both reported flows signed in — blocked by unavailable authenticated browser session; no live activation or audit test rows created

- [x] Allow managers to open/correct employee records and view rota, position and shift history without Headcount; verify Weekend option

- [x] Fix 2 failing tests after qualityImport corrections
- [x] Report: removed shift time range, added "- No issues today." fallback
- [x] Remove destination from the production logging UI without changing stored history
- [x] Show the current line team automatically during the first 15 minutes of each shift
- [x] Employee panel: Yuri Correa missing option + shift Night vs Tue–Fri days rota

## Employee Management System improvements (uploaded doc 19/10) — staged, all items approved
- [x] Stage 1 — Overtime: (A) quantity optional when opening an ask, (B) employee can cancel a confirmed booking, (C) Day vs Night overtime colours
- [ ] Stage 2 — Communication Centre: messages off Overview, dedicated centre, team/all announcements, Teams-like notifications
- [ ] Stage 3 — Meeting scheduling: schedule/update/cancel with notifications and reminders (10 Nov: code on branch `feat/meeting-scheduling`; live once BLOCO 159 is pasted and the PR is merged)
  - [x] Database (BLOCO 159, `20261110200000_meetings_in_the_hub.sql`): `meetings` (one row per occurrence, `series_id`), `meeting_participants` (unique meeting+person), indexes on `meeting_participants(user_id)` and `meetings(starts_at)`; RLS — only `meetings.manage` (admin) writes, everybody else reads only meetings they are invited to and changes only their own answer (column grant)
  - [x] Create / edit / cancel with "Only this one" or "This and the following ones"; recurrence daily/weekly/monthly with required "repeat until", each occurrence its own row; teams, departments and crews resolved to people at invite time; creator auto-accepted; end-before-start and no-participant refused in the form and in SQL
  - [x] Notices through the existing bell + phone push: invite (Accept/Decline in the bell), date/time/place change, cancellation, answer to the creator; reminder 15 min before to whoever has not declined, pg_cron every minute, claimed once per person (`reminder_sent_at` + unique index)
  - [x] Calendar at /dashboard/communication/meetings (Communication menu): Day/Week/Month, Week default, previous/today/next, Europe/London, colour = my answer, cancelled struck through, details panel with participants and Join; admin "New meeting" and click-an-empty-slot; phone shows the day as a list
  - [x] "Upcoming meetings" (next 3) on each role's Overview (landing page); hidden when there are none
  - [x] Tests: `supabase/tests/meetings_test.sql` (RLS, recurrence, reminder once — passed on local Postgres 16, with negative controls), `src/lib/meetings.test.ts`, `MeetingsPage.test.tsx`, NotificationPanel invite rows, paste-block test
  - [ ] Paste BLOCO 159 into the AN Maintenance SQL editor, run VERIFY-159 and `supabase/tests/meetings_test.sql` there
  - [ ] Verify signed in with an admin and a second invited account (invite → bell → Accept → creator notified; reminder on the phone)
- [ ] Stage 4 — Attendance notifications: late arrivals, missing clock-in/out alerts, employee attendance summaries
- [ ] Stage 5 — Notification management: centralised categories, read/unread, history
- [ ] Stage 6 — UI/UX polish: consistent professional look, clean Overview, desktop+mobile

## Finance Close report cleanup (31 Oct, Daniel Quilo)
- [x] Remove KPI cards, crew breakdown and print summary from screen, PDF and print
- [x] Report opens on the employee register; totals row closes it (closeTotalValues)
- [x] Pay warning moved to the end notes; header/period/page numbers kept
- [x] Verified: 141 tests pass, build OK, real 7-page PDF and 8-page print inspected

## Maintenance Report redesign (1 Nov, Daniel Quilo)
- [x] Removed technical info (sources, generated-by, counters, handover, greeting) from all three formats
- [x] Completed orders listed from completion time in shift (not from stops); open orders separate, never counted as completed
- [x] Downtime counted from validated records with existing exclusion rules; no 15-min floor; total most prominent
- [x] Verified: 55 report tests + full suite (6213) pass, real 1-page PDF generated from production data and inspected

## Headcount Overtime placement (26 Nov)
- [x] Restore Overtime to the Support tail and Lab to Production; show names of overtime people still without a working column above the board.
- [x] 23 focused tests pass; preview redirects to production login, so real-account visual verification remains unavailable. No publishing.

## Production-derived fill-time standards (27 Nov)
- [x] Add per-machine, exact-SKU batch medians with recorded downtime subtraction, overlap/missing-window safeguards, sample review and explicit per-unit approval through the shared SKU register.
- [x] 46 focused tests pass, including save readback and per-unit handling; preview build OK and browser redirects to login without runtime errors. No database/schema changes or publishing.
- [ ] Verify production batch read and approval readback with a real authorized account — requesting-user sign-in unavailable; preview redirects to login. Exact batch-to-SKU consolidation awaits confirmation of CW2C-27/28 suffix meaning.
