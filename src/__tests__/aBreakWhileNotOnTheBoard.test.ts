import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { boardNoteOf } from "@/lib/kioskFeedback";
import { KIND_LABEL, occurrenceSummary } from "@/lib/breakCompliance";

/**
 * BLOCO 196, 22/12/2026. Owner: "Daniel Quilo is not on the board today; how could he start
 * a break?" The kiosk never blocks a break (BLOCO 190); it now says so on the done screen,
 * and the monitor raises a not_on_board occurrence for the supervisor.
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-196-pausa-fora-do-board.sql"));
const migration = read(resolve(root, "supabase/migrations/20261222090000_break_not_on_board.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 196\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("BLOCO 196 in the package", () => {
  it("is the migration, and the paste adds only comments", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("");
  });
  // It ended the package until BLOCO 197 (automatic break compliance, 22/12/2026).
  it("comes after BLOCO 195, ahead of BLOCO 197", () => {
    expect(all.indexOf("\n-- BLOCO 196\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 195\n"));
    expect(all).toContain(migration.trimEnd());
    expect(all.indexOf("\n-- BLOCO 196\n")).toBeLessThan(all.indexOf("\n-- BLOCO 197\n"));
  });
});

describe("the SQL never blocks and never deletes", () => {
  const sql = code(migration);
  it("writes nothing to the punches or the board", () => {
    expect(sql).not.toMatch(/(insert into|update|delete from)\s+public\.(time_punches|daily_allocations)/i);
    expect(sql).not.toMatch(/\bdelete\b/i);
  });
  it("keeps every kind BLOCO 191 allows, and adds not_on_board", () => {
    expect(sql).toMatch(/'over_allowance', 'near_shift_end', 'beyond_shift_end', 'outside_shift', 'not_on_board'/);
  });
  it("the kiosk check uses the punch's own gate, and anon cannot call it", () => {
    expect(sql).toMatch(/kiosk_board_check[\s\S]*?can_punch_kiosk\(auth\.uid\(\)\)/);
    expect(sql).toMatch(/revoke all on function public\.kiosk_board_check\(text\) from public, anon;/);
  });
  it("one not_on_board per shift, never for an accepted overtime shift", () => {
    expect(sql).toMatch(/r\.break_no = 1 and r\.overtime_request_id is null/);
    expect(sql).toMatch(/when v_kind in \('over_allowance', 'not_on_board'\) then r\.shift_start::text/);
  });
});

describe("what people see", () => {
  it("the kiosk says nothing when the person is on the board", () => {
    expect(boardNoteOf({ day: "2026-12-22", status: "assigned", on_board: true })).toBeNull();
    expect(boardNoteOf(null)).toBeNull();
  });
  it("the kiosk names why when they are not", () => {
    expect(boardNoteOf({ day: "2026-12-22", status: null, on_board: false })?.title).toBe("You are not on today's board");
    expect(boardNoteOf({ day: "2026-12-22", status: "holiday", on_board: false })?.title).toBe("You are marked on holiday on today's board");
  });
  it("the supervisor's list names the kind and the board's status", () => {
    expect(KIND_LABEL.not_on_board).toBe("Break while not on the board");
    const fmt = (iso: string) => iso.slice(11, 16);
    expect(occurrenceSummary("not_on_board", { break_start: "2026-12-22T08:42:00Z", board_status: "none" }, fmt))
      .toBe("Break started 08:42; not on the board that day");
    expect(occurrenceSummary("not_on_board", { break_start: "2026-12-22T08:42:00Z", board_status: "sick" }, fmt))
      .toBe("Break started 08:42; marked off sick on the board that day");
  });
});
