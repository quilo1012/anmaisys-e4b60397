import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@/lib/invokeFunction", () => ({ invokeFunction: (...a: unknown[]) => invoke(...a) }));

/** A tiny stand-in for the supabase query builder: records every call, answers from `db`. */
const calls: { op: string; args: unknown[] }[] = [];
let stored: { line: string; entry_date: string; comment: string }[] = [];
let failInsert: string | null = null;
function builder() {
  const chain: Record<string, unknown> = {};
  let op = "";
  const filters: [string, unknown][] = [];
  const done = () => {
    if (op === "select") return { data: stored, error: null };
    if (op === "upsert") return { error: failInsert ? { message: failInsert } : null };
    return { error: null };
  };
  Object.assign(chain, {
    select: (...a: unknown[]) => { op = "select"; calls.push({ op, args: a }); return chain; },
    upsert: (...a: unknown[]) => { op = "upsert"; calls.push({ op, args: a }); return Promise.resolve(done()); },
    update: (...a: unknown[]) => { op = "update"; calls.push({ op, args: a }); return chain; },
    gte: (...a: unknown[]) => { filters.push(["gte", a]); return chain; },
    lte: (...a: unknown[]) => { filters.push(["lte", a]); return chain; },
    eq: (...a: unknown[]) => { filters.push(["eq", a]); calls.push({ op: "eq", args: a }); return chain; },
    then: (res: (v: unknown) => unknown) => Promise.resolve(done()).then(res),
  });
  return chain;
}
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => builder() } }));

import {
  canRunRagSync,
  fillEmptyRagComments,
  interpretSyncResponse,
  requestRagSync,
  RAG_SYNC_PROTOCOL,
} from "@/lib/ragSharePointSync";

const WEEK = "2026-12-07";
const OK_CAPS = { data: { ok: true, protocol: 2, modes: ["week", "sync", "health", "weeks", "capabilities"] }, error: null };
const okResult = {
  ok: true, status: "success", week_start: WEEK,
  sync: { received: 49, shift_entries: 98, inserted: 0, updated: 3, unchanged: 95, skipped: 0, failed: 0, fields_not_stored: 0 },
  fields: { sharepoint_values_updated: 2, manual_values_overwritten: 1 }, manual_overwrite_confirmed: true, audit_id: "a1",
  skipped_records: [], failed_records: [], warnings: [],
};

beforeEach(() => { invoke.mockReset(); calls.length = 0; stored = []; failInsert = null; });

describe("who sees the button", () => {
  it("matches the roles the server accepts, plus the owner", () => {
    for (const r of ["admin", "manager", "planner", "production_office_admin", "supervisor"] as const) expect(canRunRagSync(r)).toBe(true);
    for (const r of ["maintenance_manager", "operator", "engineer", "viewer"] as const) expect(canRunRagSync(r)).toBe(false);
    expect(canRunRagSync(null)).toBe(false);
    expect(canRunRagSync("operator", true)).toBe(true);
  });
});

describe("requestRagSync", () => {
  it("asks the server to sync with protocol 2 after the handshake; the browser writes nothing itself", async () => {
    invoke.mockResolvedValueOnce(OK_CAPS).mockResolvedValueOnce({ data: okResult, error: null });
    const r = await requestRagSync(WEEK);
    expect(invoke.mock.calls.map((c) => c[1])).toEqual([
      { mode: "capabilities" },
      { mode: "sync", protocol: RAG_SYNC_PROTOCOL, week_start: WEEK },
    ]);
    expect(r.kind).toBe("result");
    expect(r.kind === "result" && r.status).toBe("success");
  });

  it("sends the confirmation token only when given one", async () => {
    invoke.mockResolvedValueOnce(OK_CAPS).mockResolvedValueOnce({ data: okResult, error: null });
    await requestRagSync(WEEK, "6f1c2b8e-4a1d-4c3e-9b7a-2d5e8f0a1b3c");
    expect(invoke.mock.calls[1][1]).toEqual({ mode: "sync", protocol: 2, week_start: WEEK, confirm_overwrites: "6f1c2b8e-4a1d-4c3e-9b7a-2d5e8f0a1b3c" });
  });

  it("never asks the previous server version to sync (it rejects the handshake)", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { message: "invalid_body", details: { error: "invalid_body" } } });
    const r = await requestRagSync(WEEK);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ kind: "error", code: "backend_outdated", nothingSaved: true });
  });

  it("stops at the handshake for a role the server refuses", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { message: "forbidden", details: { error: "forbidden" } } });
    const r = await requestRagSync(WEEK);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ kind: "error", code: "forbidden" });
  });
});

describe("interpretSyncResponse", () => {
  it("reads a confirmation request with its groups, reason, token and expiry", () => {
    const r = interpretSyncResponse(WEEK, {
      ok: false, status: "confirmation_required", reason: "token_expired", message: "Your confirmation expired (10 minutes). … Nothing has been saved.",
      confirm_token: "t-1", confirm_expires_at: "2026-12-13T07:20:00Z",
      overwrite_groups: {
        manual_plans: { label: "Manually entered plans", description: "Plan values typed in the app.", items: [{ entry_date: "2026-12-11", line: "Line 4", shift: "DAY", field: "plan_qty", old: 10000, new: 10500 }] },
        floor_actuals: { label: "Actuals from floor data", description: "…not typed by anyone.", items: [{ entry_date: "2026-12-11", line: "Line 2", shift: "NIGHT", field: "actual_qty", old: 4182, new: 4200, floor_total: 4182 }] },
      },
    }, null);
    expect(r.kind).toBe("confirm");
    if (r.kind !== "confirm") return;
    expect([r.reason, r.token, r.expiresAt]).toEqual(["token_expired", "t-1", "2026-12-13T07:20:00Z"]);
    expect(r.groups.manual_plans.items).toHaveLength(1);
    expect(r.groups.floor_actuals.items[0].floor_total).toBe(4182);
    expect(r.groups.manual_actuals.items).toEqual([]);
    expect(r.groups.unverified_actuals.items).toEqual([]);
  });

  it("keeps partial and failed apart from success", () => {
    const partial = interpretSyncResponse(WEEK, { ...okResult, ok: false, status: "partial", message: "Sync partial: 1 shift entry could not be saved.",
      sync: { ...okResult.sync, failed: 1 }, failed_records: [{ entry_date: "2026-12-09", line: "Line 2", shift: "DAY", reason: "boom" }] }, null);
    expect(partial).toMatchObject({ kind: "result", status: "partial", counts: { failed: 1 } });
    // every entry failed to save, reported per entry: a failed result with its reasons
    const failed = interpretSyncResponse(WEEK, { ok: false, status: "failed", error: "sync_incomplete", message: "Sync failed: 98 shift entries could not be saved.",
      sync: { received: 49, inserted: 0, updated: 0, unchanged: 0, skipped: 0, failed: 98 } }, null);
    expect(failed).toMatchObject({ kind: "result", status: "failed" });
    // the save transaction itself failed: nothing was written, so it is an error, not a zero-count result
    const saveFailed = interpretSyncResponse(WEEK, { ok: false, status: "failed", error: "save_failed", message: "SharePoint data was retrieved but could not be saved. No changes were applied.",
      sync: { received: 49, inserted: 0, updated: 0, unchanged: 0, skipped: 0, failed: 98 } }, null);
    expect(saveFailed).toMatchObject({ kind: "error", code: "save_failed", nothingSaved: true });
  });

  it("treats every refusal as an error that saved nothing", () => {
    for (const [code, status] of [["sync_in_progress", "in_progress"], ["source_busy", "failed"], ["source_error", "failed"], ["configuration_unavailable", "failed"], ["lock_unavailable", "failed"]]) {
      const r = interpretSyncResponse(WEEK, { ok: false, status, error: code, message: `server says ${code}` }, null);
      expect(r).toMatchObject({ kind: "error", code, nothingSaved: true });
    }
    const stale = interpretSyncResponse(WEEK, null, { message: "Edge Function returned a non-2xx status code", details: { error: "client_outdated", protocol: 2 } });
    expect(stale).toMatchObject({ kind: "error", code: "client_outdated", nothingSaved: true });
  });

  it("never reports success for an answer it does not recognise", () => {
    expect(interpretSyncResponse(WEEK, { ok: true }, null)).toMatchObject({ kind: "error", code: "unexpected_response" });
    expect(interpretSyncResponse(WEEK, null, { message: "Failed to fetch" })).toMatchObject({ kind: "error", code: "network_error" });
  });
});

describe("fillEmptyRagComments — fill empty only", () => {
  const record = (line: string, date: string, comments: string) => ({
    date, line, metrics: { plan: { day: 1, night: 1 }, actual: { day: 1, night: 1 }, comments },
  });

  it("adds missing comments, fills blank ones, never replaces a typed one", async () => {
    invoke.mockResolvedValueOnce({ data: { ok: true, status: "complete", records: [
      record("Line 1", "2026-12-07", "From SharePoint A"),
      record("Line 2", "2026-12-07", "From SharePoint B"),
      record("Line 1", "2026-12-08", "From SharePoint C"),
      record("Line 2", "2026-12-08", ""),
    ] }, error: null });
    stored = [
      { line: "Line 2", entry_date: "2026-12-07", comment: "Typed by the supervisor" },
      { line: "Line 1", entry_date: "2026-12-08", comment: "" },
    ];
    const r = await fillEmptyRagComments(WEEK, "2026-12-13", ["Line 1", "Line 2"], "user-1");
    expect(invoke.mock.calls[0][1]).toEqual({ mode: "week", protocol: 2, week_start: WEEK });
    expect(r).toEqual({ status: "done", added: 1, filledBlank: 1, keptExisting: 1 });

    const upsert = calls.find((c) => c.op === "upsert")!;
    expect((upsert.args[0] as { line: string; entry_date: string }[]).map((x) => `${x.line}|${x.entry_date}`)).toEqual(["Line 1|2026-12-07"]);
    expect(upsert.args[1]).toEqual({ onConflict: "line,entry_date", ignoreDuplicates: true });
    const update = calls.find((c) => c.op === "update")!;
    expect(update.args[0]).toMatchObject({ comment: "From SharePoint C" });
    // filled only while it is still blank, so a comment typed meanwhile is not replaced
    expect(calls.filter((c) => c.op === "eq").map((c) => c.args)).toEqual([["line", "Line 1"], ["entry_date", "2026-12-08"], ["comment", ""]]);
    // the typed comment is not written at all
    expect(JSON.stringify(calls)).not.toContain("From SharePoint B");
  });

  it("reports a failure instead of hiding it", async () => {
    invoke.mockResolvedValueOnce({ data: { ok: true, status: "complete", records: [record("Line 1", "2026-12-07", "x")] }, error: null });
    failInsert = "new row violates row-level security policy";
    expect(await fillEmptyRagComments(WEEK, "2026-12-13", ["Line 1"], null)).toEqual({ status: "failed", reason: "new row violates row-level security policy" });
    invoke.mockResolvedValueOnce({ data: { ok: false, status: "failed", error: "source_busy", message: "busy" }, error: null });
    expect(await fillEmptyRagComments(WEEK, "2026-12-13", ["Line 1"], null)).toEqual({ status: "failed", reason: "busy" });
  });
});
