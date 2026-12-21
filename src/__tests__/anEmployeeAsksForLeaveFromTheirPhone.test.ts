import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * BLOCO 194 (21/12/2026): the employee asks for leave from the portal; the people who
 * already decide leave on Annual Leave (`workforce.manage`) approve or reject it there.
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-194-ferias-pelo-telemovel.sql"));
const migration = read(resolve(root, "supabase/migrations/20261221220000_employee_requests_leave.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 194\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);

describe("BLOCO 194 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // It ended the package until BLOCO 195 (shift reminder, 21/12/2026).
  it("comes after BLOCO 193 and is carried whole, ahead of BLOCO 195", () => {
    expect(all.indexOf("\n-- BLOCO 194\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 193\n"));
    expect(all).toContain(migration.trimEnd());
    expect(all.indexOf("\n-- BLOCO 194\n")).toBeLessThan(all.indexOf("\n-- BLOCO 195\n"));
  });
});

describe("what an employee can do with leave", () => {
  it("asks only for their own badge, and only creates a pending request", () => {
    expect(sql).toMatch(/v_emp uuid := public\.my_employee_id\(\);/);
    expect(sql).toMatch(/values \(v_emp, p_kind, p_start, p_end, p_working_days, [\s\S]*?'pending', auth\.uid\(\)\)/);
    expect(sql).not.toMatch(/'approved', auth\.uid\(\)/);
  });
  it("cannot ask for sick leave, past days or overlapping leave", () => {
    expect(sql).toContain("p_kind not in ('holiday', 'unpaid')");
    expect(sql).toContain("if p_start < v_today then");
    expect(sql).toMatch(/r\.status in \('pending', 'approved'\)\s+and r\.start_date <= p_end and r\.end_date >= p_start/);
  });
  it("withdraws only their own request, and only while it waits", () => {
    expect(sql).toMatch(/where id = p_id and employee_id = v_emp and status = 'pending';/);
  });
  it("tells the people who decide leave, and is told the decision", () => {
    expect(sql).toContain("public.has_action(ur.user_id, 'workforce.manage', array['admin']::app_role[])");
    expect(sql).toMatch(/old\.status = 'pending' and new\.status in \('approved', 'rejected'\)/);
  });
  it("leaves the table's own RLS alone, and closes every function to anon", () => {
    expect(sql).not.toMatch(/policy|alter table public\.leave_requests/i);
    for (const fn of ["request_my_leave(text, date, date, integer, text)", "cancel_my_leave(uuid)", "my_leave_requests()"]) {
      expect(sql).toContain(`revoke all on function public.${fn} from public, anon;`);
    }
  });
});
