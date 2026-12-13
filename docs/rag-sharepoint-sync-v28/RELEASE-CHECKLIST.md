# RAG SharePoint sync v28 — release checklist

Scope: the RAG SharePoint synchronisation fix only. External RAG API v6.3.0 and the Headcount integration are not touched by any step.

**Status: NOT AUTHORISED.** No step marked as changing production may start until:
- gates G1–G6 are recorded as passed by the system owner;
- approval **A1** is given in writing for the backend phase;
- approval **A2** is given in writing for the publish phase.

If any check fails, stop, change nothing further, and report.

The rollback source `rollback/edge-function-v27/`, the checksums and `OWNER-DISCREPANCIES.md` are in the private release package (`rag-sync-release-v28-r2.zip`), not in this public repository.

Platforms: **GitHub** `quilo1012/anmaisys-e4b60397` · **Supabase** production `apblxaaktftinstoidvp` · **Lovable** (the project that publishes `anpmsystem.co.uk`).

---

## Phase 0 — Owner confirmations (read-only, in Lovable and GitHub)

What the read-only audit already established (13 Dec) is in brackets. The owner confirms each item in the Lovable UI and records the answer.

| Gate | Check (owner) | Where in Lovable | Pass when | Audit evidence so far |
|---|---|---|---|---|
| **G1** | Lovable publishes `anpmsystem.co.uk` | Project → Settings → **Domains** | `anpmsystem.co.uk` (and `www`) show **Active** on this project. Record the project name and URL. | [DNS: A record → `185.158.133.1` (Lovable); `_lovable` verification TXT present; `www` → root. The Lovable preview `id-preview--091e038b…` calls the production API.] |
| **G2** | Lovable is synchronised with GitHub `main` | **GitHub** panel / sync status card | Repository `quilo1012/anmaisys-e4b60397`, synced branch `main`, Lovable and GitHub on the **same commit**, `e771172` | [`main` = `e771172` since 9 Dec; the live site runs code that includes `e771172`. Newest `lovable-sync-*` branch (6 Nov) fully merged.] |
| **G3** | No unpublished changes | **Publish** button; **History** panel | No unpublished-changes dot on Publish; the newest version in History carries the **Published** badge | [Not verifiable outside Lovable. No Lovable commits reached GitHub after 9 Dec. The editor preview was in use on 11–12 Dec.] |
| **G4** | Independent frontend rollback point | **History** panel | The version with the **Published** badge is identified and **bookmarked** as `pre-RAG-v28`. The owner can Revert and Publish (role permits). | [Lovable keeps every version, marks the published one, and supports Revert.] |
| **G5** | Where Lovable deploys backend code | Project backend / Cloud settings | Record which Supabase project (if any) Lovable deploys Edge Functions to. Expected: **not** `apblxaaktftinstoidvp`. | [Indirect: 12 functions changed on `main` after 5 Nov are still on older live versions, so syncs don't deploy to production.] If it *is* production, Phase 2 must precede Phase 3 (it already does), so any automatic deploy would ship the identical v28. |
| **G6** | Change freeze and window | — | No Lovable edits or GitHub commits to `main` from Phase 3 until Phase 5 ends. A release window is agreed outside shift handover (06:00 / 18:00 London) and outside heavy sync use. | — |

Historical note for G3, informational only: GitHub holds two old Lovable sync branches with commits never merged to `main`:
- `lovable-sync-1784847507` (23 Jul, 6 commits: AuthShell, sign-up, packaging);
- `lovable-sync-1792489138` (20 Oct, 4 commits: WhatsApp pattern report).

Neither touches RAG files. Per Lovable's sync model they were displaced by GitHub's version and are not part of the current project. They're listed for the owner in `OWNER-DISCREPANCIES.md`, not acted on.

---

## Phase 1 — Pre-release checks (Claude, read-only, immediately before A1)

| # | Action | Platform | Pass when |
|---|---|---|---|
| 1.1 | Run `preflight_readonly.sql` | Supabase (SELECT only) | Every row `ok = true` (13 checks) |
| 1.2 | Confirm the live function | Supabase | `rag-sharepoint-sync` is v27 and its source hash equals `rollback/edge-function-v27/` |
| 1.3 | Confirm the branch base | GitHub (read) | `main` is still `e771172`. Otherwise stop: rebase, re-run all tests, re-review. |
| 1.4 | Snapshot the current week | Supabase (SELECT only) | Saved: rows for the current and previous week, plus a count of audit records |
| 1.5 | Confirm no lease or confirmation residue | Supabase | v28 objects absent (part of 1.1) |

**A1 — owner's written approval:** "Apply the v28 migration and delete guard to the production database and deploy Edge Function v28."

---

## Phase 2 — Backend (Supabase; Claude via MCP; changes production)

Run 2.1–2.3 back to back, within minutes. Between 2.1 and 2.3 an old dashboard tab could still save SharePoint values the old way (upserts only, since deletes are blocked by 2.2).

| # | Action | Platform | Verify (read-only) |
|---|---|---|---|
| 2.1 | Apply `migration_rag_sync_v28.sql` as migration `rag_sync_v28` | Supabase | Column `lines.rag_sharepoint_sync` exists; flagged lines are exactly Line 1–6 and Tablet Line; lease, confirmation and sync functions exist and are executable by `service_role` only; `rag_apply_sharepoint_records` dropped; `audit_logs`: `authenticated` keeps SELECT and loses TRUNCATE (no INSERT/UPDATE/DELETE, as before), `anon` has none |
| 2.2 | Apply `migration_rag_weekly_no_client_delete.sql` as `rag_weekly_no_client_delete` | Supabase | Restrictive policy `rag_weekly_no_client_delete_integrated` exists |
| 2.3 | Deploy Edge Function `rag-sharepoint-sync` from `edge-function/` (`index.ts`, `fetch_week.ts`, `normalize.ts`), `verify_jwt = true` as today | Supabase | Version increments; deployed source hashes equal `MANIFEST-v28-r2.sha256` |
| 2.4 | Post-checks | Supabase | The week snapshot (1.4) is unchanged; no rows written; trigger function hash unchanged |

After Phase 2 the live dashboard is still the old one: its Sync button now gets "page out of date" and writes nothing. Keep the gap to Phase 4 short and announce it to sync users.

---

## Phase 3 — Code (GitHub; owner, or Claude once write access is connected; does not change the live site)

| # | Action | Platform | Verify |
|---|---|---|---|
| 3.1 | Push branch `rag-sharepoint-sync-v28` (from the bundle) and open a pull request into `main` | GitHub | The PR diff is exactly the branch's commits on `e771172`: RAG files, `supabase/functions/rag-sharepoint-sync/`, `docs/rag-sharepoint-sync-v28/` |
| 3.2 | Review and approve the PR | GitHub (owner) | Test evidence in `FRONTEND-INTEGRATION.md` is accepted |
| 3.3 | Merge into `main` | GitHub (owner) | `main` = the merge commit |
| 3.4 | Confirm Lovable picked it up | Lovable | Sync status shows the merge commit (G2 again). Publish shows unpublished changes consisting of this merge **only**. |

Notes:
- Vercel will build `main` automatically. It's SSO-protected and unused by users, so this has no production effect.
- From 3.3 the **Lovable editor preview runs the new code against the production database**. Don't use Sync in the preview. Validation happens only in Phase 5 on the live site.

**A2 — owner's written approval:** "Publish the merged dashboard in Lovable."

---

## Phase 4 — Publish (Lovable; owner; changes production)

| # | Action | Platform | Verify |
|---|---|---|---|
| 4.1 | Open Publish, confirm the pending change is only the merge, then **Publish changes / Update** | Lovable (owner) | Site updates |
| 4.2 | Bookmark the new published version as `RAG-v28` | Lovable | Visible in History with the Published badge |
| 4.3 | Load `anpmsystem.co.uk` as an authorised user | Browser (owner) | RAG page shows "Sync from SharePoint" for admin, manager, planner, production office admin or supervisor only. Nothing is synced yet. |

---

## Phase 5 — Live validation with genuine data

| # | Action | Who | Pass when |
|---|---|---|---|
| 5.1 | Snapshot the current week again | Claude (read-only) | Saved |
| 5.2 | Click **Sync from SharePoint** for the current week. If the confirmation dialog appears, review it (manual vs floor-derived), then confirm or cancel. | Authorised user | Result panel: success or partial, with counts |
| 5.3 | Compare the database with the audit record and with the owner's `/week` summary (`summarise_week.py`) | Claude (read-only) and owner | Every changed value is listed in the audit record; `00:12:00` downtime is stored as 12; blanks didn't overwrite; notes intact; Gel Packing untouched |
| 5.4 | Sync again | Authorised user | 0 inserted, 0 updated |
| 5.5 | Integrity checks | Claude (read-only) | No duplicate (date, line, shift); lease released; confirmation used once and linked to the audit record |
| 5.6 | Optional: a second click during a sync | Authorised user | "Already in progress" |
| 5.7 | Stale tabs | Claude (logs) | Any old-dashboard sync shows HTTP 426 and writes nothing |

---

## R — Rollback (each side independently; data written by completed syncs remains and is audited)

| Step | What | Platform | Who | Effect |
|---|---|---|---|---|
| **R1** Frontend only | Revert to the `pre-RAG-v28` bookmark, then Publish. Alternative: `git revert` the merge on `main`, which syncs to Lovable, then Publish. | Lovable (or GitHub + Lovable) | Owner | Old dashboard + v28 backend: sync unavailable (426), nothing written |
| **R2** Function only | Redeploy `rollback/edge-function-v27/` (`index.ts`, `normalize.ts`), `verify_jwt = true` | Supabase | Claude (MCP) | New dashboard + v27: "server not updated", nothing written. Requires R3 to restore the v27 merge function. |
| **R3** Database | Apply `rollback_rag_weekly_no_client_delete.sql`, then `rollback_rag_sync_v28.sql` | Supabase | Claude (MCP) | Removes all v28 objects; restores the merge function and the exact `audit_logs` privileges (tested) |

Full rollback order: **R1 → R2 → R3**. R2 and R3 always go together, in that order.

Reverting in Lovable creates a new version and syncs to GitHub `main` as a commit. A Lovable revert restores the whole project to that version, so it's safe only while G6's freeze holds. After the freeze ends, use `git revert` of the merge instead.

---

## Responsibility matrix

| Action | GitHub | Supabase | Lovable | Who | Approval | Changes production |
|---|---|---|---|---|---|---|
| G1–G5 checks | read | — | read | Owner | — | No |
| Preflight, snapshots, verifications | — | read | — | Claude | — | No |
| Migration + guard | — | **write** | — | Claude | **A1** | Yes (database) |
| Function v28 | — | **write** | — | Claude | **A1** | Yes (function) |
| Push branch, PR, merge | **write** | — | (auto sync) | Owner / Claude with access | Owner review | No |
| Publish | — | — | **write** | Owner | **A2** | Yes (dashboard) |
| Genuine sync | — | (via app) | — | Authorised user | after A2 | Yes (RAG data, audited) |
| Rollback R1 | (optional revert) | — | **write** | Owner | Owner | Yes |
| Rollback R2/R3 | — | **write** | — | Claude | Owner | Yes |
