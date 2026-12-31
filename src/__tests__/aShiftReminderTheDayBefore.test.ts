import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * BLOCO 195 (21/12/2026): one reminder the evening before each working day, for the
 * employee logins, read from what is on record and writing none of it.
 * (Run against a scratch Postgres on 21/12: rota day, board day with its line, a marked
 * holiday, a board holiday, off-rota accepted overtime, a manager, and a second run.)
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-195-lembrete-do-turno.sql"));
const migration = read(resolve(root, "supabase/migrations/20261221230000_shift_reminder_the_day_before.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 195\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);

describe("BLOCO 195 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // It ended the package until BLOCO 196 (a break while not on the board, 22/12/2026).
  it("comes after BLOCO 194, carried whole, ahead of BLOCO 196", () => {
    expect(all.indexOf("\n-- BLOCO 195\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 194\n"));
    expect(all).toContain(migration.trimEnd());
    expect(all.indexOf(migration.trimEnd())).toBeLessThan(all.indexOf("\n-- BLOCO 196\n"));
  });
});

describe("the shift reminder", () => {
  it("reminds employee logins only, once per person per day", () => {
    expect(sql).toContain("ur.role = 'employee'::app_role");
    expect(sql).toContain("primary key (employee_id, on_date)");
    expect(sql).toContain("on conflict (employee_id, on_date) do nothing");
  });
  it("never writes the board, the clock, the rota or leave", () => {
    expect(sql).not.toMatch(/(insert into|update|delete from)\s+public\.(daily_allocations|attendance_days|employee_attendance|shift_patterns|leave_requests|overtime_)/);
  });
  // Owner's decision, 31/12/2026: the shift and its hours, never the line or area.
  it("does not say where the person will work", () => {
    const message = sql.slice(sql.indexOf("insert into public.notifications"));
    expect(message).toContain("to_char(w.starts_at, 'HH24:MI')");
    expect(message).not.toMatch(/area/);
  });
  it("skips days marked off or on approved leave", () => {
    expect(sql).toContain("a.status in ('holiday', 'sick', 'unpaid', 'absent')");
    expect(sql).toMatch(/lr\.status = 'approved'\s+and v_day between lr\.start_date and lr\.end_date/);
  });
  it("is a bell row with a kind, so the existing push trigger sends it, and runs once a day", () => {
    expect(sql).toContain("'shift_reminder'");
    expect(sql).toContain("select cron.schedule('shift-reminders', '0 17 * * *', 'select public.shift_reminders_due();');");
    expect(sql).toContain("revoke all on function public.shift_reminders_due(timestamptz) from public, anon, authenticated;");
  });
});
