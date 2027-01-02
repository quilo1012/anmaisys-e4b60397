# Project Architecture Rules

- Derive workforce badge labels through `workforceRoles.roleStripe`, including existing role/source context when available; display distinctions must never alter identity or authorization.

- Protected engineer-directory and presence-write RPCs pin the live session token on the request; a concurrent session change must not silently send them as anon. Presence lease writes silently skip tokens without a session_id claim or calls without a nonempty tab id, because both are required for a server lease.
- SKU edits update attributes by the existing ID; server-side delete/ID guards protect all production dependencies, and retirement uses the existing active flag.

- Keep Communication availability preferences independent of connection leases and derive the final status through `communicationPresence`; server authorization and timestamps must be verified before wiring the Hub, so offline/reconnect cannot overwrite a preference or expose private leave/session records.

- Give reads, RPCs and edge functions a long request deadline while keeping direct table saves short, because cold-start imports and reports legitimately exceed interactive save times.
- Scope leader query keys by selected row shape beneath the active-leader family prefix, so caches cannot mix id/name and name/shift rows while shared invalidation still refreshes both.

- Build Headcount suggestions per employee from standing matrix positions then same-shift working history, and save through the existing copy safeguards; a partial board must not suppress suggestions or overwrite saved records.

- Overtime-generated allocations never suppress the employee's normal rota in clash checks; only a manual allocation on their regular board replaces that day's rota, so cross-shift overtime cannot hide rostered hours.
- `daily_allocations.status = 'overtime'` is not acceptance: the board's rota rule (`statusForPlacement`, copy-day) stamps any off-rota placement `overtime` without asking anybody. The Headcount, its printed sheet, the Production dashboard and the overtime panel still count every `overtime` row as overtime, accepted or not (owner's decision, 06/11/2026, replacing the accepted-only rule of 04/11). The status stays as it is because payroll reads it. On My Overtime such a placement is listed under All as "Not one you accepted" — not Accepted, not counted down to; it is still read through `overtimeOnTheBoardOnly`, and never write an answer to make it look accepted. On My Attendance, a booked overtime shift counts as worked once it has ended unless the supervisor recorded a no-show, sick call or cancellation — no `attended` mark is needed — and it counts in the period's overtime only on a date the clock has no worked minutes for (`summariseOvertimeShifts.notOnClock`), so nothing is counted twice and the clock takes over once imported; the screen says how much came from each, and the office's finance close still reads the clock alone (owner's decision, 30/10/2026).

- Gate employee records with dedicated employee permissions, not workforce access, so corrections do not open Headcount or payroll.
- Record employee rota, job and shift changes server-side and display existing dated crew history alongside them, so edits from every writer remain traceable without inventing past job titles.

- Mount start-of-shift tablet acknowledgements inside `OperatorLineGuard`, because only authenticated operator line screens may display them.
- Pin the areas the factory reads as production to the Production band in `headcountBlocks`, not in the stored `section`, because direct SQL rewrites that column and the board must not change shape between mornings; `kind` still decides what the totals count.
- Keep Headcount board area bands aligned with `sheetBandOf` and Overtime in the Support tail; derive the top unplaced-overtime notice from existing allocations and missing bookings without changing saved records or totals.

## Which database you are looking at

Production is the Supabase project **AN Maintenance**, `apblxaaktftinstoidvp`, reached with
the Supabase MCP (`execute_sql` with that project_id). It took over from Lovable Cloud on the
day this change was merged.

The database the site talks to is fixed in `vite.config.ts` (`PRODUCTION_SUPABASE`, applied
through `define`), not in `.env`. Lovable Cloud rewrites `.env` to its own project every time
the Lovable agent runs — that is what sent the factory back to the old database on 05/11/2026 —
so never "fix" the database by editing `.env`, and never remove the `define` block.

Other databases, none of them production:

- `ybtrzqzliepknpzqdajx` (Lovable Cloud, via Lovable `query_database`) — the old production,
  kept as a fallback. Its crons are off. Nothing it shows after the switch is current.
- `bjwwtusdcwjqfwtoxzcq` (AN PMSYSTEM), `ammlyqnjlhioukpgldgc` (PM System, a 12/09 copy) and
  `zljsksshbauwbdgaavpi` — paused or unused copies.

**Where SQL and migrations go now.** A paste (`docs/apply-passo-3/APLICAR-*.sql`) goes into the
SQL Editor of the AN Maintenance project in the Supabase dashboard — not Lovable's
More → Cloud → SQL editor, which is the old database. The older paste files still say
"PMSYSTEM (More → Cloud → SQL editor)"; that line is out of date. Any cron a migration
schedules calls `https://apblxaaktftinstoidvp.supabase.co/functions/v1/…`. The Lovable agent
only ever applies migrations to the old database, so a migration merged here reaches
production only when it is pasted or applied to AN Maintenance.

In AN Maintenance, the schemas `arquivo_2026_09` and `arquivo_dbpush_20261105` hold what was
there before the migration (an earlier attempt and a stray `supabase db push`). They are
history: nothing reads them, and they are not part of the app.

Before acting on any finding that came from a database:

1. Say which database it came from. If it did not come from `apblxaaktftinstoidvp`, it is
   not about production.
2. Count the rows. An empty table leaks nothing, whatever its columns are called.
3. Only then decide.

This has gone wrong three times — 28/09, 02/10 and 03/10 — twice proposing urgent RLS
work against a paused copy with zero rows in it. Read `claude/mapa-de-sistemas.md` before
drawing a conclusion about data; it carries the current reference counts and what each
database is for.

## The board and the clock are two separate records

`daily_allocations` is the plan, written in the morning and often days ahead.
`attendance_days` is the record, written by the door by TimeMoto. **Neither corrects the
other.** Nothing syncs, repairs or overrides; screens show what each source holds,
disagreements included, and stop there. Decided 02/10 — see
`claude/melhorias-workforce-2026-10-02.md`.

**One exception (owner's decision, 16/12/2026): early finishes, for the Weekend crew in
Production, Lab and Office only (`followsClock`).** After a TimeMoto import, a plain rota day (`assigned`, no overtime ask, no half day, no `left_early_at` yet) whose
clock-out is more than 15 minutes before the board shift's end gets `left_early_at` = the
clock-out, with `left_early_reason` "From the TimeMoto clock" (`clockToBoard.ts`). A time a
supervisor already typed is never overwritten, and nothing else is copied either way.

## Database objects the app reads must exist in a migration

Applying a view or function straight to production through MCP, without writing the
migration, leaves the app working in production and broken on any fresh database. It has
happened twice. `src/__tests__/aAppNaoLeNadaQueNaoEstejaNumaMigracao.test.ts` now fails
when it recurs.

## A merge does not publish the server functions

A pull request that changes `supabase/functions/` reaches `main` and the Lovable project,
and the app is published from there. **The functions running in production are not.**
Found 29/10/2026: production `send-push` was still a build from before 21/10 19:19. It
refused the database's `x-cron-secret` with 401, so every chat message, overtime reminder
and confirmation the database tried to push since BLOCO 117 stopped at the last step. The
bell showed them all the while. Every change to `send-push` merged since then (21/10 and
26/10) was in the repository and nowhere else.

- Production functions are published with the Supabase CLI from a clean checkout of `main`
  (`supabase functions deploy --project-ref apblxaaktftinstoidvp`), or by
  `.github/workflows/deploy-functions.yml`, which reads the project from `supabase/config.toml`.
  The Lovable agent no longer publishes them: it only reaches the old Lovable Cloud project.
- These functions are called by cron or by database triggers with `x-cron-secret`, or by
  outside webhooks, and must be deployed with `--no-verify-jwt`, or the gateway answers 401
  before the code runs: `send-push`, `intouch-poll`, `intouch-sync-production`,
  `calculate-shift-targets`, `safetyculture-sync`, `intouch-webhook`, `safetyculture-webhook`
  (and `wallboard-lines`, which `config.toml` already marks).
- A PR that touches `supabase/functions/` says in its description which functions need
  publishing. The work is not done until they are published and checked.
- A bell row is not a delivery. To see whether a push left, read
  `overtime_booking_notices.last_error`, or run
  `docs/apply-passo-3/VERIFY-send-push-publicado.sql`. Never judge by the bell.

## Production follows `main` — change the code here, not in the Lovable chat

The Lovable project serves what is on this repository's `main`. Verified 06/10/2026: the
project's `latest_commit_sha` and `main` were the same commit, `status: identical`.

So **code changes belong in a pull request to `main`**, which is also how they get review
and CI. Asking the Lovable chat agent to edit the code instead spends workspace credits,
skips both, and ends up in the same place anyway. On 06/10 the workspace ran out of
credits, so that route was not even available — while the GitHub one kept working.

**Secrets are the exception, and they are not in this repository.** `ANTHROPIC_API_KEY`,
`LOVABLE_API_KEY` and the rest exist only in the project's settings, and nothing here can
read or set them — ask the owner. Keeping them out is deliberate: on 15/09 a
`.env.production` holding a `live_` payments token was committed to this repository while
it was public. Do not "fix" a missing secret by putting it in a file.

- The employee panel's History and Overtime are built in `employeePanelHistory` from the board, the asks, the clock and payroll side by side; `useUpdateEmployee` writes a shift-history row only when the held shift or rota actually differs, so saves that change nothing leave no dated change.
- Decide "half day" on the Headcount board only through `isHalfDay` (`half_day` true or a "half day" sheet tag); a working half day is drawn on its line and mirrored in Holidays (board, print, export), counted once on the line, and drops/imports keep the marker instead of replacing the holiday.
- Read a board row's hours only through `placementHours` / `workedWindow` (`chipHours` for the chip, `sheetHoursOf` for print/export): `left_early_at` is "went home at" and `arrived_late_at` "came in at", compared signed against the booked hours (ask window or shift), so a time past the booked end is a stay-late, never an early finish; the ask itself stays as offered.

- Finance Close PDF and print read the same filtered close rows and payroll register; PDF uses a Unicode font and reserves header/footer space so names, symbols and repeated headings remain readable without changing payroll calculations. The report carries no summary blocks (no KPI cards, no crew breakdown, no print summary): it opens on the employee register and closes with a `closeTotalValues` totals row as the register's last row; the pay warning lives in the end notes, not above the table.
- Call `overtime_schedule_clashes` in small batches (`SCHEDULE_CLASH_BATCH`), because it checks every ask against every active person pair by pair and a month in one call passes the 8 s statement timeout.
- Every action/entity type sent through `logAuditEvent` must be in `log-audit-event`'s allow-lists (`auditEventsAreAccepted.test.ts`), and its refusals carry a `message` so Root Diagnostics records the reason.
- The Maintenance Shift Report prints only what the shift did: summary (completed orders, downtime events, total counted downtime — the most prominent figure), one block per genuinely completed order (completion time inside the shift, never derived from its stops) with large bold DOWNTIME, and open orders separately as OPEN. No source names, generator, planned/excluded/not-validated counters, hand-over or greetings in the file; those stay on the report object for the dialog badge and audit history. Counted downtime is every validated stop minute in the window after planned/team-activity rules — there is no minimum-minutes floor.
- Break compliance (BLOCO 190) reads the punches and never writes, updates or deletes them; it never blocks a break (the only insert check on `time_punches` refuses kiosk clock in/out while `punch_settings.clock_punches_enabled` is off). Occurrences, corrections and `break_compliance_audit` are never deleted; a correction stores the original and corrected time side by side; every supervisor decision needs `breaks.review` and a justification; only an accepted overtime ask moves a shift's end. A supervisor never decides on their own break (BLOCO 193; the owner excepted). Automatic review (BLOCO 197) only ever approves, only after the shift has ended, never for a recurring pattern, with no decider and an "Automatic:" justification; everything it leaves open alerts the `breaks.review` supervisors once (`notified_at`). Bulk decisions go through `break_occurrence_decide`, one by one. The 5-minute loop (`break_compliance_run`, BLOCO 198) takes a lock, isolates each step and writes `break_compliance_runs`; the Compliance tab shows it and turns red after 15 minutes without a run or on a step error. With `punch_settings.break_reviewers` set (BLOCO 199), only those logins and the owner review and get the alerts; the screen asks `can_review_breaks`, not the role. The over-allowance limit is `breakRule` (allowance + 5 min per break, up to 3), mirrored by `break_limit_min`. Each break is classified once against the effective shift end (BLOCO 191): near end (starts in the last `near_shift_end_min`), overlaps (starts earlier, ends after), outside (starts at or after the end, "+N min"); an occurrence approved or recorded as a registration error turns green on the tracker but is never removed.
- A FOB passed at the break kiosk after the person's shift has ended (BLOCO 202) asks before it starts a break: `kiosk_shift_check` reads the monitor's own end (`break_shift_for`, accepted overtime included) and the screen says to clock out on TimeMoto, with "Still working: start break" beside it. It never blocks: no answer within 3 s, an error, or a shift that is only a guess (basis `default`) starts the break in one pass.
- Employee Left is a server-side revocation (BLOCO 200): `employees.active` false on a row with a login opens a `login_revocations` row and bans the auth user, deletes its sessions and refresh tokens, sets `profiles.active` false, takes it out of chat groups (`left_at`, history kept), ends presence and phone pushes; back on the active list restores only what was set. `reject_disabled_logins` (PostgREST pre-request) refuses every API call from a revoked login with `ACCOUNT_DISABLED`; new direct messages to or from one are refused by trigger. Never re-enable a leaver through `profiles.active` (it refuses) and never delete revocation rows. Employee, attendance, overtime, payroll and message records are never touched.
- Production clocks at the kiosk (BLOCO 203): with `punch_settings.production_clock_at_kiosk` on, anyone whose `employees.department` is Production (read at each punch, so a department change counts at once) may clock in / out at the kiosk whatever `clock_punches_enabled` says (`clocks_at_kiosk`, asked by the clock-switch trigger and by `kiosk_whois.clock_here`); everyone else still only while the TimeMoto backup is on. Their Communication Hub status follows the kiosk (`communication_clock_state`): approved holiday or On Holiday first, then clocked in → Online (Busy / Do Not Disturb kept), on a break → Away, clocked out → Offline, app open or not. BLOCO 111's rota rules (`communication_work_state`) are in the migrations but were never applied in production; do not apply them as a side effect. A Production break past `break_limit_min` notifies the `can_review_breaks` supervisors once (`break_overrun_reminders`, a step of `break_compliance_run`), never the employee. `production_attendance_today()` is the board: read only, its "no clock in" compares with the Headcount board and corrects neither.
- Which Production shifts clock at the kiosk (BLOCO 204): `punch_settings.production_clock_shifts` (Day / Night / Weekend, null = all). Ask `production_clock_for(employee)`, never the department alone: it decides kiosk clocking, the Hub status, the break overrun reminder and the board's "no clock in". Breaks are for everybody, whatever it says.
- Messages to the employee about their own break (BLOCO 206): off until `punch_settings.break_notices_enabled`, Production by `break_notice_shifts`. One `my_break` bell row per break, rewritten at each step (`break_notice_say`), so the phone replaces it; `break_notices` holds what was promised and sent. Counting is the kiosk's own. A failure never stops a punch. My Breaks itself stays off on the employee login.
- The kiosk takes a person's TimeMoto user ID and their FOB / My Badge code alike (BLOCO 205, `kiosk_person`).
- Day/Night batch split: shared `fill_shift_hours` via `useShiftHours` (London, 06–18 default), so all screens agree.
