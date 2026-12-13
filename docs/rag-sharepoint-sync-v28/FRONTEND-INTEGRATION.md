# RAG SharePoint sync v28 — dashboard integration

Branch `rag-sharepoint-sync-v28`, from `main` at `e771172`: the commit the live dashboard at `anpmsystem.co.uk` was built from. That site is published by **Lovable**, not Vercel (verified 13 Dec 2026). **Not deployed.** Merging to `main` does not change the live site; publishing in Lovable does. See `RELEASE-CHECKLIST.md`.

The SQL files in this folder are the frozen backend release package (byte-identical to its SHA-256 manifest). `RELEASE-v28-plan.md` (documentation revision 2) is the plan, and `RELEASE-CHECKLIST.md` is the step-by-step deployment workflow across Supabase, GitHub and Lovable.

## 1. Repository review: browser writes to `rag_weekly_entries`

| Where | Write | Status |
|---|---|---|
| `RAGWeeklyPage` "Sync from SharePoint" | `DELETE` of the week for the returned lines, then upsert, marking rows `sharepoint` | **Removed.** This was the only browser delete of RAG rows anywhere in `src` or in the edge functions. |
| `RAGWeeklyPage` Excel import | upsert (blanks keep stored values) | Unchanged |
| `RAGWeeklyPage` inline edit, ±1 % targets, "Sync from Planner & Downtime" | upsert / update | Unchanged |
| `DailyTargetCard`, `AssemblyListImporter` | insert / update / upsert | Unchanged |
| `SharePointWorkbookImportDialog` (manual plan reader) | RPC `import_rag_plan_workbook` | Unchanged |
| `SharePointImportDialog` | upsert | Unchanged; not imported anywhere |

**Conclusion:** the delete guard (`migration_rag_weekly_no_client_delete.sql`) does not interfere with any remaining screen, because none deletes RAG rows. It protects the window during the coordinated release in which an old dashboard tab could still be running the legacy delete. **Include it.**

The other `rag-sharepoint-sync` callers (`RagSyncHealthBadge`, `RagApiAddressDialog`) use only `mode: "health"`, which v28 serves without the protocol field.

## 2. What changed

- **`src/lib/ragSharePointSync.ts`** (new) — the sync client:
  - Read-only handshake (`capabilities`, protocol 2); a server that doesn't speak protocol 2 is never asked to sync.
  - `sync` with `protocol: 2`, with the confirmation token only after the person confirms.
  - Maps every server answer to *confirm*, *result* or *error*. Success is shown only when the server reports it. A refusal that saved nothing is an error, never a zero-count result.
  - Comments, "fill empty only" (owner's decision, 13/12/2026): after a sync that saved something, SharePoint's per-line daily comments are read through read-only `week` mode.
    - A missing comment is inserted with "on conflict do nothing".
    - A blank one is filled only while it is still blank.
    - A typed comment is never replaced.
    - Only roles with `rag.comment` are offered this (the table's insert policy is admin, manager and production office admin); for others the panel says comments weren't copied.
- **`RagSyncConfirmDialog`** (new):
  - The server's list in four groups: manually entered plans (with who set them), manually entered actuals, actuals from floor data (labelled "not typed by anyone", floor total shown), and actuals of uncertain origin.
  - Shows the server's message, with its reason when a confirmation was refused, and a countdown to the 10-minute expiry.
  - Confirm is disabled once expired or while a request runs. Initial focus is on "Cancel — change nothing".
- **`RagSyncResultDialog`** (new):
  - Counts: inserted, updated, unchanged, skipped, failed, values not stored.
  - What changed, by kind, including confirmed overwrites, floor-data actuals replaced, and actuals recalculated from floor data.
  - The comment outcome, failures and skipped records with their reasons, warnings, and the audit record id.
  - Titles: "Synced", "Partly synced" or "Not synced".
- **`RAGWeeklyPage`**:
  - The legacy browser read, preview, delete and upsert are gone; the Excel import keeps its own behaviour.
  - The button shows only for roles the server accepts (admin, manager, planner, production office admin, supervisor; the owner). It is disabled while a request runs or a confirmation is open.
  - The week and plan history refresh after a sync.
- **`supabase/functions/rag-sharepoint-sync/`** — the v28 source (`index.ts`, `fetch_week.ts`, `normalize.ts`), identical to the frozen package. The repo's previous copy matched neither the deployed v27 nor v28.
- **Tests:**
  - `ragSharePointSync.test.ts` (11);
  - `ragSharePointSync.contract.test.ts` (9, using responses captured from the real v28 handler);
  - `RagSyncDialogs.test.tsx` (5);
  - `theBrowserNeverRebuildsASharePointWeek.test.ts` (3 guards, each verified to **fail on `main`**);
  - `aSyncDoesNotEraseATypedTarget.test.ts` updated: the owner's 09/11 rule (a typed plan survives a sync that says nothing about that cell) now pinned where it lives, in the v28 SQL.

## 3. Compatibility (frontend ↔ backend)

| Dashboard | Function | Result | Evidence |
|---|---|---|---|
| New | v28 | Works | Contract test on captured v28 responses: handshake, success, partial, confirmation required, refused confirmation, confirmed, sync in progress, source busy, stale client, read-only week |
| New | v27 (today) | No sync is attempted: v27 rejects `capabilities` with 400 before doing anything, and the panel says the server is not updated | Deployed v27 source (`mode` limited to `week`/`sync`/`health`/`weeks`); unit test |
| Old (stale tab) | v28 | HTTP 426 on `week`, no records, so the legacy delete is never reached | v28 handler tests; captured `legacy_client_week` |
| Old | v27 + v28 migration | Legacy delete blocked by the guard | Isolated database suites (release package) |

## 4. Verification on this branch

| Check | `main` (baseline) | Branch |
|---|---|---|
| Typecheck | clean | clean |
| Unit/component tests | 11 failures (unrelated: paste numbering, fill-speed matrix, gel machine row) | Same 11, no new failures; 7,264 passing (+29: 28 new tests, 1 added to an existing file) |
| ESLint, whole repo | 1,192 problems | 1,190 (`RAGWeeklyPage`: 19 → 17; new files: 0) |
| Production build | passes | passes |

The dialogs were rendered with synthetic data in the app's own styles and checked visually (no console errors).

## 5. Release

Follow `RELEASE-CHECKLIST.md`:
- owner gates G1–G6 in Lovable and GitHub;
- read-only preflight;
- **A1**, then the Supabase migration, guard and function v28;
- GitHub PR and merge (does not change the live site);
- **A2**, then **Publish in Lovable**;
- live validation with genuine data.

Frontend rollback is a Lovable revert to the bookmarked pre-release version, then Publish. It's independent of the backend, and no data is at risk either way.

Open decision: registering the v28 SQL in `supabase/migrations/`. Any file there must also be carried in the hand-maintained paste package `docs/apply-passo-3/` (enforced by `theApplyPackageStopsWhereTheErrorStarts`), which already has failing numbering tests on `main`. Until the owner decides, the SQL stays in this folder.
