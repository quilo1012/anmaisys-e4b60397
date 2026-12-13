import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * A target typed by hand on the RAG board must survive a Sync from SharePoint that
 * says nothing about that cell.
 *
 * 09/11/2026: the sync cleared the whole week for every line SharePoint returned,
 * then re-inserted only what SharePoint had. A target typed for a day SharePoint has
 * no plan for (Tablet Line, Wed 11/11, 777) vanished on the next sync, and the owner
 * read it as "I can't set a target by hand".
 *
 * Owner's rule: the last write wins. A sync that brings a plan for the cell replaces
 * the typed one; typing after a sync wins until the next sync brings a plan there.
 *
 * 13/12/2026: the sync no longer runs in the browser. The server (rag-sharepoint-sync
 * v28, `rag_sync_sharepoint_week`) applies the rule: it never deletes, a value SharePoint
 * leaves blank is never written, and a plan SharePoint does bring replaces a typed one
 * once the person has confirmed the list (owner's addition, December 2026). These checks
 * now pin the rule where it lives; the database behaviour itself is tested in the release
 * package's isolated PostgreSQL suites.
 */
const page = readFileSync(resolve(__dirname, "../pages/dashboard/RAGWeeklyPage.tsx"), "utf8");
const sql = readFileSync(resolve(__dirname, "../../docs/rag-sharepoint-sync-v28/migration_rag_sync_v28.sql"), "utf8");

describe("Sync from SharePoint and hand-typed targets", () => {
  it("the board does not delete rows to sync: the server syncs", () => {
    expect(page).not.toMatch(/from\(\s*"rag_weekly_entries"\s*\)\s*\.delete\(/);
    expect(page).toContain("requestRagSync(ws, confirmToken)");
  });

  it("keeps a typed plan when SharePoint brings no plan for that cell", () => {
    // Plans are compared and written only when SharePoint sent one.
    expect(sql).toMatch(/if v_plan is not null and \(v_plan is distinct from e\.plan_qty/);
    // An update keeps the stored value for every field SharePoint did not send.
    expect(sql).toMatch(/plan_qty\s+= coalesce\(\(select \(x->>'new'\)::numeric from jsonb_array_elements\(fields\) x where x->>'field' = 'plan_qty'\), w\.plan_qty\)/);
    // The function never deletes.
    expect(sql).not.toMatch(/delete from public\.rag_weekly_entries/i);
  });

  it("replaces a typed plan only after the person confirms", () => {
    expect(sql).toMatch(/when e\.plan_source = 'manual' then 'manual_overwritten'/);
    expect(sql).toMatch(/where fl->>'kind' in \('manual_overwritten', 'floor_replaced'\)/);
  });

  it("refreshes the target history after a write", () => {
    expect(page).toContain('invalidateQueries({ queryKey: ["rag-plan-history"] })');
  });
});
