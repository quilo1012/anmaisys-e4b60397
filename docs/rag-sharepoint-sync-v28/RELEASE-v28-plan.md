# RAG SharePoint sync – release v28 (release candidate, documentation revision 2)

Status 13 Dec 2026. **Nothing is deployed, applied, pushed, merged or published. Production deployment is NOT authorised.** It waits for:
1. The system owner confirming the Lovable publishing workflow (gates G1–G6 in `RELEASE-CHECKLIST.md`).
2. Explicit approval of the complete workflow (approvals A1 and A2 in the checklist).

Production today:
- Edge Function `rag-sharepoint-sync` v27;
- the database as changed on 11 Dec (the merge function and two trigger fixes);
- the dashboard built from GitHub `main@e771172`, published by Lovable at `anpmsystem.co.uk`.

Unchanged by this release:
- the external RAG API v6.3.0 (URL, key, authentication);
- the Headcount integration.

Scope is exclusively the RAG SharePoint synchronisation fix. Unrelated discrepancies found by the 13 Dec audit are listed separately in `OWNER-DISCREPANCIES.md` and are deliberately not addressed here.

**Revision 2 changes documentation only.** Code, SQL and tests are byte-identical to revision 1 (see `MANIFEST-v28-r2.sha256`). The revision corrects the deployment architecture:
- the live dashboard is published by **Lovable**, not Vercel;
- merging to GitHub does not change the live site;
- the Edge Function and database are deployed separately through Supabase.

## Deployment architecture (verified 13 Dec, read-only)

| Component | Live | Published / deployed by | Evidence |
|---|---|---|---|
| Dashboard | `https://anpmsystem.co.uk` (and `www`, which points to it) | **Lovable "Publish"**, from the Lovable project that two-way syncs with GitHub `main` | DNS A record `185.158.133.1`, Lovable's documented custom-domain address; `_lovable` verification TXT record present; about 94,600 browser API requests from this origin in 48 h; the files of Vercel's build are not served there |
| Code that build was made from | GitHub `main@e771172` (9 Dec) | Lovable ↔ GitHub two-way sync | Every endpoint the live site called in 48 h exists in `main`; it calls `finance_close_comments`, which only `e771172` introduced |
| Vercel project `anpmsystem` | `anpmsystem.vercel.app` behind Vercel SSO | Auto-built from GitHub `main` | No user traffic in 48 h; not the production site |
| Edge Function `rag-sharepoint-sync` | v27 (deployed 11 Dec) | Supabase, deployed manually (MCP/CLI) | No GitHub sync deploys functions to production: 12 functions changed on `main` after 5 Nov are still on older live versions |
| Database | Supabase production `apblxaaktftinstoidvp` | SQL applied manually (MCP / SQL editor) | Migration history plus a catalog comparison |

Consequences for this release:
- **Merge ≠ publish.** Merging the branch only updates GitHub and the Lovable editor. Users see it after the owner publishes in Lovable.
- **Backend before frontend.** A published new dashboard with backend v27 cannot sync: it shows "server not updated" and writes nothing. An old dashboard with backend v28 gets "page out of date" (HTTP 426) and writes nothing.
- **Each side rolls back independently without risk to data.** See the checklist, section R.
- **The Lovable editor preview uses the production database** (`vite.config.ts` pins it). Anything tried in the preview after the merge acts on live data. Don't test the sync in the preview; validate only on `anpmsystem.co.uk` with genuine data.

## Contents

| File | Purpose |
|---|---|
| `preflight_readonly.sql` | **Run first, read-only.** Confirms production still matches the state that was tested. It checks: privileges, row-level security policies, triggers, a hash of the 11 trigger and helper function definitions, roles, owner = admin, no duplicates, and which lines will be seeded. |
| `migration_rag_sync_v28.sql` | Adds: <ul><li>the `lines.rag_sharepoint_sync` setting, which only an administrator can change, with every change audited;</li><li>the per-week sync lease;</li><li>one-time confirmations;</li><li>`rag_sync_sharepoint_week`, the only write path, with one audit record per sync.</li></ul>It removes UPDATE/TRUNCATE on `audit_logs` from browser roles and drops the old unaudited merge function. |
| `migration_rag_weekly_no_client_delete.sql` | **Included** (the frontend review found no other browser deletes of RAG rows). Browsers cannot delete RAG rows of SharePoint-integrated lines; other lines are unaffected. It protects the release window against old dashboard tabs. |
| `rollback_rag_sync_v28.sql`, `rollback_rag_weekly_no_client_delete.sql` | Exact reversal. Restores the merge function as it was live before v28 (`live_rag_apply_sharepoint_records_v1.sql`) and the `audit_logs` privileges exactly as in production. |
| `edge-function/` | `index.ts`, `fetch_week.ts`, `normalize.ts` (v28) |
| `tests/` | <ul><li>Function tests (Deno);</li><li>isolated database suites (security, failure, concurrency) on a production-equivalent local schema;</li><li>`mirror/`, which regenerates that schema from production catalog definitions;</li><li>the native-lock demonstration.</li></ul> |
| `summarise_week.py` | Read-only summariser of a `/week` response. It never prints URLs, IDs, file names, comments or the key. |
| `RELEASE-CHECKLIST.md` | **The deployment workflow**: owner gates, approvals, and every action by platform (GitHub, Supabase, Lovable), with verification and rollback |
| `OWNER-DISCREPANCIES.md` | Discrepancies outside this release's scope, for the system owner (**release package only**: not kept in this public repository) |
| `MANIFEST-v28-r2.sha256` | Checksums: code/SQL/tests identical to revision 1; documents revised (release package only) |

## Sync rules

| Rule | How |
|---|---|
| SharePoint owns plan/actual on integrated lines | Applied only when an authorised user explicitly clicks Sync (`mode:"sync"`, `protocol:2`). |
| Dashboard load/refresh never writes | `week` mode is read-only. Legacy callers get HTTP 426 and no records. |
| Null never overwrites; 0 is a value | Missing, blank and Excel-error values are not written. |
| Notes and unrelated fields untouched | Only plan, actual, UPM target/actual, downtime and their source columns are written. |
| Week exclusions / non-integrated lines | Skipped and reported. Only active lines with `rag_sharepoint_sync = true` are written, and the database function checks this too. |
| Coverage from configuration, not hard-coded | Every configured line must appear on every date, otherwise nothing is saved. Unconfigured lines are ignored and reported. If no lines are configured, or the configuration can't be read, the sync fails without writing. |
| Downtime | Time strings are converted to minutes. Numeric downtime is not stored until its unit is verified. |
| Concurrency | One lease per week, held under an owner token, expiring after 180 s and recovered automatically. It cannot be taken over during a save, and is released in `finally`. A second click gets "already in progress". |
| Never "success" on failure | Any record that fails makes the result `partial`. An error affecting the whole sync rolls everything back, and the result is `failed`. |

### Replacing values not set by SharePoint

If a sync would replace values that SharePoint did not set (manual plans, manual actuals, floor-derived actuals), **nothing is written**. The response is `confirmation_required`, with the list grouped for the dialog and a token.

The token is:
- a UUID stored only in the database (no browser access);
- bound to the user, the week, a hash of the SharePoint records and a hash of the exact replacements shown;
- valid for **10 minutes** and usable **once**.

Re-sending with `confirm_overwrites: <token>` applies the sync. Otherwise the response carries a fresh token and one of these reasons:

| Reason | Message shown |
|---|---|
| `token_issued_to_another_user` | That confirmation belongs to another user. |
| `token_for_another_week` | That confirmation was for another week. |
| `sharepoint_data_changed` | SharePoint data changed since you confirmed. |
| `proposed_changes_changed` | Values in the app changed since you confirmed. |
| `token_expired` | Your confirmation expired (10 minutes). |
| `token_already_used` | That confirmation was already used. |
| `unknown_token` | The confirmation was not recognised. |

### Confirmation dialog groups (`overwrite_groups`)

| Group | Meaning |
|---|---|
| `manual_plans` | Plans typed in the app. Shows who set each one and when, from the existing per-row audit. |
| `manual_actuals` | Typed actuals. No floor data exists for that shift. |
| `floor_actuals` | Actuals equal to the current floor (InTouch) total, calculated automatically and **not typed by anyone**. The floor total is shown. |
| `unverified_actuals` | Actuals that differ from the current non-zero floor total, so their origin is uncertain. |

The message counts each group, for example: "2 manually entered values, 1 actual taken from floor data and 1 actual of uncertain origin would be replaced…".

Smart-target and workbook plans are automatic. They are replaced without confirmation and counted separately.

### Result breakdown and audit

Each changed field is counted by kind:

| Kind | Meaning |
|---|---|
| `sharepoint_updated` | A previous SharePoint value was updated. |
| `manual_overwritten` | A manual value was replaced. |
| `floor_replaced` | A floor-derived actual was replaced. |
| `automatic_replaced` | A smart-target or workbook value was replaced. |
| `ownership_adopted` | Same value; the field is now owned by SharePoint. |
| `untracked_updated` | UPM or downtime, which have no source column. |
| `floor_recalculated` | See below. |

`floor_recalculated` is new. The existing rule `rag_actual_is_derived` recalculates a non-SharePoint actual from floor data on every update of the row, exactly as it does for a manual plan edit today. The sync does not prevent this (it's an existing business rule) but now records it, so the audit lists every value that changed. Inserted rows whose actual the triggers filled from floor data record that value too.

There is one `audit_logs` record per applied sync (`action = rag_sharepoint_sync`), written in the same transaction. It records:
- who, when and the week;
- counts and per-kind totals;
- every change with old/new value, old source, kind and provenance;
- the confirmation (token, issued, confirmed), linked back from `rag_sync_confirmations.audit_id`;
- skipped and failed records with reasons;
- non-confidential source details: sheet, last modified, function version.

Per-row plan audits (`update_rag_plan_qty`) are attributed to the same user.

## Security controls

| Requirement | Control | Evidence (isolated tests) |
|---|---|---|
| Sync restricted to authorised users | Edge Function role check. All v28 database functions are executable by the service role only. | Browser roles are refused every function and the lease and confirmation tables. Even the service role can only reach leases through the functions. |
| Confirmation token bound to user, week, data and changes, time-limited | `rag_sync_confirmations`, checked under a row lock. | 81-check security suite: every rejection reason; 10-minute validity; single use; replay after use refused; concurrent replay serialised (overwrite happens once, token consumed once, one audit record carries it); dry run issues no token; browser roles cannot read or forge confirmations. |
| Audit records protected from ordinary users | Production already gives `authenticated` no INSERT/UPDATE/DELETE and `anon` nothing. v28 also removes TRUNCATE from `authenticated`. Row-level security unchanged (admins read). | Every role, including admin and owner, is refused INSERT, UPDATE, DELETE and TRUNCATE. Anonymous users have no access at all. Admins can still read the trail. Trigger-written audits still work for ordinary users. Server-side `clear-audit-logs` (service role) is unchanged. |
| `rag_sharepoint_sync` changeable only by administrators | Trigger: admin or owner only (the production owner is also an admin); server-side changes allowed; every change audited (who, before, after). | Manager and production office admin can still edit other line settings and create unflagged lines, but cannot switch the setting on or off or create a flagged line. Supervisor, planner and operator have no line rights at all. Anonymous users are refused. Admin and owner changes are audited per line, including bulk changes. |
| Dialog distinguishes manual from floor-derived values | Provenance from `rag_actual_from_floor` (from 30 Jul 2026), grouped in the Edge Function. | Tested with the real floor trigger chain: floor-derived, typed (no floor data), unverified, and before 30 Jul 2026 (floor not consulted). Smart-target plans are not listed. Separate applied counts per group. |
| Delete guard does not interfere with legitimate administration | Restrictive DELETE policy limited to SharePoint-integrated lines. The check is SECURITY DEFINER, so it cannot be bypassed by a session that can't read `lines`. | Admin, manager, office admin, supervisor, planner and maintenance manager can still edit integrated rows and delete other lines' rows, but cannot delete integrated rows from the browser. Operator and anonymous users keep their pre-existing restrictions. Week exclusions are unaffected. After an admin removes a line from sync, its rows are deletable again. Server-side admin tools (`clear-system`) still delete. |

## Validation results

All destructive scenarios ran in an **isolated local PostgreSQL 16** with synthetic data, using a schema generated from production's catalog (`tests/mirror/build_schema.py`). The generated schema reproduces:
- the same columns, constraints, privileges and row-level security policies;
- the 13-value `app_role`;
- the owner table;
- the six `rag_weekly_entries` triggers and the `production_items` floor trigger, with their production function bodies copied verbatim;
- the exact pre-v28 merge function.

| Suite | Result |
|---|---|
| `test_v28_security.py` | **81/81**, 3 runs |
| `test_v28_failure.py` | **35/35**, 3 runs |
| `test_lease.py` (concurrency, rollback) | **37/37**, 3 runs |
| Edge Function (Deno: handler, retrieval, normalisation) | **46/46**; type-check clean; no credential or confidential identifier in any test output |
| `native_locks.py` | Shows why PostgreSQL advisory locks are unsuitable over pooled connections |

Failure scenarios covered (`test_v28_failure.py`):
- **One record fails** (simulated downstream trigger error):
  - the other records are saved and the failure is reported with its reason (result `partial`);
  - the failed row and its side effects are rolled back;
  - the audit record lists the failure.
- **The whole save fails after rows were written** (simulated audit write failure):
  - the call errors and is never reported as success;
  - all row changes and trigger side effects are rolled back, and no audit rows remain;
  - the confirmation is not used up, the lease is still held and is then released;
  - a retry with the same confirmation succeeds.
- **Malformed input** (non-array or null payload, missing user or week) → error, nothing written. Bad values in individual records are failed or skipped with reasons, and valid records are still saved.
- **Lock wait timeout** while a user edits the same row:
  - nothing is persisted and the user's edit is intact;
  - the retry succeeds and notes are preserved.
- **Connection killed mid-save:**
  - full rollback;
  - the dead request's lease blocks new syncs until it expires, then is recovered automatically;
  - the dead request can neither release the new lease nor save.
- **Lease rules:** duration limited to 30–900 s; weeks are independent; leases abandoned for over a day are cleaned up; a save without a lease is refused.

Earlier production validation (11–12 Dec, each in a rolled-back transaction, each verified to leave nothing behind):
- merge and contract e2e;
- lease migration;
- delete guard v1;
- the v28 merge flow.

Live access-control checks returned 401 for anonymous and authenticated callers. `week` mode was confirmed read-only from the logs.

## Issues found and fixed in this round

1. **Rollback would have widened `audit_logs` access.** The rollback re-granted INSERT/UPDATE/DELETE that browser roles never had in production. My earlier note that the browser roles held all privileges was wrong. Fixed: the rollback now restores only TRUNCATE, which is exactly what v28 removes. A test asserts the post-rollback privileges equal production's.
2. **A floor recalculation could change an actual without appearing in the sync audit.** Recorded since this round as `floor_recalculated` (see above), with a test.
3. **The test environment did not match production in several ways:**
   - privileges and row-level security;
   - missing production office admin and owner;
   - no triggers;
   - a simplified floor function.

   It has been replaced by the generated production-equivalent schema, and all suites re-run.
4. **Edge Function updated:**
   - the token is a UUID;
   - it passes on `reason` and `confirm_expires_at`;
   - it provides `overwrite_groups` and a counted message;
   - `manual_overwrite_confirmed` comes from the database, not the request.

## Observations (no change made)

- `authenticated` holds TRUNCATE on several tables (for example `lines`, `rag_weekly_entries`). TRUNCATE is not reachable through the Supabase API (PostgREST), so the practical risk is low. v28 removes it only from `audit_logs`; a separate review of the others is suggested.
- The admin DELETE policy on `audit_logs` has no effect from the browser (there is no DELETE privilege). Admins clear audit logs through `clear-audit-logs` (service role), which is unchanged.
- `actual_updated_by` has never been populated before v28; the sync now sets it.
- The "uncertain origin" state should be rare: the existing triggers keep manual actuals equal to the floor total whenever floor data exists.

## Deployment, rollback and validation

These are defined step by step in **`RELEASE-CHECKLIST.md`**, which supersedes the deployment section of revision 1. Summary of the order:

| Phase | Platform | Who | Changes production? |
|---|---|---|---|
| 0 | Lovable, GitHub | Owner (G1–G6), Claude (read-only checks) | No |
| 1 | Supabase (read-only) | Claude | No |
| **A1** | — | Owner's written approval | — |
| 2 | Supabase | Claude (MCP), after A1 | Yes: migration, guard, function v28 |
| 3 | GitHub | Owner, or Claude with push access | No: Lovable editor only |
| **A2** | — | Owner's written approval | — |
| 4 | Lovable | Owner (Publish) | Yes: dashboard |
| 5 | Dashboard and Supabase | An authorised user and Claude (read-only checks) | One genuine sync |

## Frontend

Implemented on branch `rag-sharepoint-sync-v28`: one code commit on `main@e771172`, plus a documentation commit. It is not pushed (GitHub write access isn't connected). It's available as a patch and a git bundle. See `FRONTEND-INTEGRATION.md` in the branch's `docs/rag-sharepoint-sync-v28/`.
