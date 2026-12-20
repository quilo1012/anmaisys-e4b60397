import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The break tracker (BLOCO 191, 20/12/2026): outside the shift, and nothing lost. */
const root = resolve(__dirname, "../..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261220220000_break_tracker_outside_shift.sql"), "utf8");
const verify = readFileSync(resolve(root, "docs/apply-passo-3/VERIFY-191-tracker-fora-do-turno.sql"), "utf8");
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);

describe("each break against the shift end", () => {
  it("outside: starts at or after the end; near: in the window and before it; overlaps: earlier and ends after", () => {
    expect(sql).toMatch(/\(w\.start_at >= w\.effective_end - make_interval\(mins => st\.window_min\) and w\.start_at < w\.effective_end\)/);
    expect(sql).toMatch(/\(w\.start_at < w\.effective_end - make_interval\(mins => st\.window_min\) and w\.ends_for_check > w\.effective_end\)/);
    expect(sql).toMatch(/\(w\.start_at >= w\.effective_end\),/);
  });
  it("the monitor records outside_shift once per break", () => {
    expect(sql).toMatch(/array\['over_allowance', 'near_shift_end', 'beyond_shift_end', 'outside_shift'\]/);
    expect(sql).toMatch(/continue when v_kind = 'outside_shift' and not r\.outside_end;/);
  });
});

describe("nothing is lost", () => {
  it("never deletes, never touches a punch", () => {
    expect(sql).not.toMatch(/delete from/i);
    expect(sql).not.toMatch(/(update|insert into)\s+public\.time_punches/i);
  });
  it("the one reclassification is audited and the guard is switched back on in the same block", () => {
    expect(sql).toMatch(/disable trigger break_compliance_occurrences_keep_original;[\s\S]*'reclassified'[\s\S]*enable trigger break_compliance_occurrences_keep_original;/);
    expect(sql).not.toMatch(/set status/);
  });
  it("VERIFY-191 only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant)\b/i);
  });
});
