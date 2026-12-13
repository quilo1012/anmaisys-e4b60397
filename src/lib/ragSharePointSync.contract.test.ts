import { beforeEach, describe, expect, it, vi } from "vitest";
import contract from "./__fixtures__/ragSharePointSync.v28-contract.json";

/**
 * Frontend ↔ backend compatibility, from real answers.
 *
 * The fixture holds responses captured from the rag-sharepoint-sync v28 handler itself
 * (run under Deno with a faked database and RAG API, synthetic data — release package
 * `tests/capture_contract.ts`). This client must read every one of them the way the
 * dashboard needs: a 2xx body as `data`, a non-2xx body as `error.details` (how
 * `invokeFunction` hands them over).
 */
type Captured = { http: number; body: Record<string, unknown> };
const C = contract as unknown as Record<string, Captured>;
const asInvoke = (c: Captured) =>
  c.http >= 200 && c.http < 300
    ? { data: c.body, error: null }
    : { data: null, error: { message: "Edge Function returned a non-2xx status code", details: c.body } };

const invoke = vi.fn();
vi.mock("@/lib/invokeFunction", () => ({ invokeFunction: (...a: unknown[]) => invoke(...a) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({}) } }));

import { checkRagSyncBackend, interpretSyncResponse, requestRagSync } from "@/lib/ragSharePointSync";

const WEEK = "2026-12-07";
beforeEach(() => invoke.mockReset());

describe("v28 contract", () => {
  it("the handshake accepts v28", async () => {
    invoke.mockResolvedValueOnce(asInvoke(C.capabilities));
    expect(await checkRagSyncBackend()).toEqual({ ok: true });
  });

  it("success: counts and per-kind breakdown come through", () => {
    const r = interpretSyncResponse(WEEK, ...Object.values(asInvoke(C.sync_success)) as [unknown, unknown]);
    expect(r).toMatchObject({ kind: "result", status: "success", auditId: "aud-1" });
    if (r.kind !== "result") return;
    expect(r.counts.updated).toBe((C.sync_success.body.sync as { updated: number }).updated);
    expect(r.fields).toEqual(C.sync_success.body.fields);
  });

  it("partial is never success and lists what was not saved", () => {
    const r = interpretSyncResponse(WEEK, C.sync_partial.body, null);
    expect(r).toMatchObject({ kind: "result", status: "partial" });
    expect(r.kind === "result" && r.failed[0].reason).toBe("simulated failure");
  });

  it("confirmation: groups (manual vs floor-derived), token, expiry and reason", () => {
    const r = interpretSyncResponse(WEEK, C.sync_confirmation_required.body, null);
    expect(r.kind).toBe("confirm");
    if (r.kind !== "confirm") return;
    expect(r.reason).toBe("not_confirmed");
    expect(r.token).toBe(C.sync_confirmation_required.body.confirm_token);
    expect(r.expiresAt).toBe(C.sync_confirmation_required.body.confirm_expires_at);
    expect(r.groups.manual_plans.items.map((i) => i.line)).toEqual(["Line 1"]);
    expect(r.groups.floor_actuals.items.map((i) => i.line)).toEqual(["Tablet Line"]);
    expect(r.groups.floor_actuals.description).toMatch(/not typed by anyone/);
    expect(r.message).toMatch(/Nothing has been saved/);
  });

  it("a refused confirmation asks again with the reason", () => {
    const r = interpretSyncResponse(WEEK, C.sync_token_expired.body, null);
    expect(r).toMatchObject({ kind: "confirm", reason: "token_expired" });
    expect(r.kind === "confirm" && r.message).toMatch(/expired \(10 minutes\)/);
  });

  it("confirmed: applied, and the database says the confirmation was used", () => {
    const r = interpretSyncResponse(WEEK, C.sync_confirmed.body, null);
    expect(r).toMatchObject({ kind: "result", status: "success", manualOverwriteConfirmed: true });
  });

  it("refusals are errors that saved nothing, with the server's own words", () => {
    for (const k of ["sync_in_progress", "sync_source_busy", "legacy_client_week"]) {
      const { data, error } = asInvoke(C[k]);
      const r = interpretSyncResponse(WEEK, data, error);
      expect(r, k).toMatchObject({ kind: "error", code: C[k].body.error, nothingSaved: true });
    }
    expect(interpretSyncResponse(WEEK, C.sync_source_busy.body, null)).toMatchObject({ message: expect.stringMatching(/busy/) });
  });

  it("a full sync round-trip: handshake, ask, confirm, apply", async () => {
    invoke
      .mockResolvedValueOnce(asInvoke(C.capabilities)).mockResolvedValueOnce(asInvoke(C.sync_confirmation_required))
      .mockResolvedValueOnce(asInvoke(C.capabilities)).mockResolvedValueOnce(asInvoke(C.sync_confirmed));
    const first = await requestRagSync(WEEK);
    expect(first.kind).toBe("confirm");
    const second = await requestRagSync(WEEK, first.kind === "confirm" ? first.token : undefined);
    expect(second).toMatchObject({ kind: "result", status: "success", manualOverwriteConfirmed: true });
    expect(invoke.mock.calls[3][1]).toMatchObject({ mode: "sync", protocol: 2, confirm_overwrites: C.sync_confirmation_required.body.confirm_token });
  });

  it("week mode (read-only) carries the records the comment copy reads", () => {
    const b = C.week_read_only.body as { ok: boolean; records: { metrics: { comments?: unknown } }[] };
    expect(b.ok).toBe(true);
    expect(b.records.length).toBeGreaterThan(0);
    expect(b.records.every((r) => "comments" in r.metrics)).toBe(true);
  });
});
