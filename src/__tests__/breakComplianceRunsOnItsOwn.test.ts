import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * BLOCO 197 (22/12/2026): break compliance on its own. The system settles what is minor
 * once the shift has ended, alerts the supervisors about the rest, and lets them decide
 * many at once — without ever weakening a rule from BLOCO 190–193.
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-197-compliance-automatica.sql"));
const verify = read(resolve(dir, "VERIFY-197-compliance-automatica.sql"));
const migration = read(resolve(root, "supabase/migrations/20261222093000_break_compliance_automatic.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 197\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);
const fn = (name: string) => sql.slice(sql.indexOf(`function public.${name}(`), sql.indexOf("$$;", sql.indexOf(`function public.${name}(`)));

describe("BLOCO 197 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // It ended the package until BLOCO 198 (the run log, 22/12/2026).
  it("comes after BLOCO 196, ahead of BLOCO 198", () => {
    expect(all.indexOf("\n-- BLOCO 197\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 196\n"));
    expect(all).toContain(migration.trimEnd());
    expect(all.indexOf("\n-- BLOCO 197\n")).toBeLessThan(all.indexOf("\n-- BLOCO 198\n"));
  });
  it("VERIFY-196 only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant|revoke)\b/i);
  });
});

describe("the automatic review", () => {
  const review = fn("break_compliance_auto_review");
  it("decides only once the shift has ended and nothing is still running", () => {
    expect(review).toMatch(/x\.effective_end \+ interval '15 minutes' <= now\(\)/);
    expect(review).toMatch(/\(x\.latest ->> 'running'\)::boolean, false\) = false/);
  });
  it("never settles a recurring pattern", () => {
    expect(review).toMatch(/continue when public\.break_compliance_is_recurring\(o\.employee_id\);/);
  });
  it("only approves, has no decider, says why, and audits each one", () => {
    expect(review).toMatch(/set status = 'approved_exception', justification = v_reason,\s+decided_at = now\(\), decided_by = null/);
    expect(review).toMatch(/'decision', o\.id[\s\S]*'automatic', true/);
    expect(review).not.toMatch(/'rejected'|'registration_error'/);
  });
  it("can be switched off, and no user can call it", () => {
    expect(review).toMatch(/if not coalesce\(v_set\.auto_review_enabled, true\) then\s+return 0;/);
    expect(review).toMatch(/if auth\.uid\(\) is not null then\s+raise exception/);
  });
  it("a break on a day not on the board (BLOCO 196) is never settled by the system", () => {
    expect(fn("break_compliance_auto_reason")).not.toContain("not_on_board");
    expect(fn("break_compliance_alert")).toContain("when 'not_on_board'     then 'break on a day not on the board'");
  });
  it("its reasons: no longer applies, near the end, or within the grace", () => {
    const reason = fn("break_compliance_auto_reason");
    expect(reason).toMatch(/still_applies/);
    expect(reason).toMatch(/when o\.kind = 'near_shift_end'/);
    for (const k of ["beyond_shift_end", "outside_shift", "over_allowance"]) expect(reason).toMatch(new RegExp(`o\\.kind = '${k}' and .* <= p_grace`));
  });
});

describe("the alert", () => {
  const alert = fn("break_compliance_alert");
  it("goes to every supervisor who may decide, once per occurrence", () => {
    expect(alert).toMatch(/public\.can_review_breaks\(ur\.user_id\)/);
    expect(alert).toMatch(/o\.notified_at is null/);
    expect(alert).toMatch(/set notified_at = now\(\) where id = any \(v_ids\)/);
  });
  it("is one bell row per supervisor (the bell's trigger pushes it) linking to the Compliance tab", () => {
    expect(alert).toMatch(/insert into public\.notifications \(user_id, title, body, priority, action_url, kind\)/);
    expect(alert).toContain("'/dashboard/breaks?tab=compliance'");
    expect(alert).toContain("'break_review'");
  });
});

describe("deciding many at once", () => {
  const many = fn("break_occurrence_decide_many");
  it("goes through the single decision, so every rule of BLOCO 190–193 holds", () => {
    expect(many).toMatch(/perform public\.break_occurrence_decide\(v_id, p_status, p_justification, null, null\);/);
    expect(many).toMatch(/A justification is required for every decision/);
    expect(many).toMatch(/if not public\.can_review_breaks\(auth\.uid\(\)\)/);
  });
  it("skips what it may not decide and says why, instead of failing them all", () => {
    expect(many).toMatch(/exception when others then\s+v_skipped := v_skipped \|\| jsonb_build_object\('id', v_id, 'reason', sqlerrm\)/);
  });
});

describe("nothing is lost", () => {
  it("never deletes, never touches a punch, the board or the clock", () => {
    expect(sql).not.toMatch(/delete from|truncate/i);
    expect(sql).not.toMatch(/(insert into|update)\s+public\.(time_punches|daily_allocations|attendance_days)/i);
  });
  it("the cron runs find → settle → alert", () => {
    expect(sql).toMatch(/cron\.schedule\('break-compliance-scan', '\*\/5 \* \* \* \*', \$cron\$ select public\.break_compliance_run\(\); \$cron\$\)/);
  });
});
