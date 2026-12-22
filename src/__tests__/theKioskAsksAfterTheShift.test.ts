/** BLOCO 202: the kiosk asks the shift end before it starts a break. Reads only. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { endedShiftOf } from "@/lib/kioskFeedback";

const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-202-fim-do-turno-no-quiosque.sql"));
const verify = read(resolve(dir, "VERIFY-202-fim-do-turno-no-quiosque.sql"));
const migration = read(resolve(root, "supabase/migrations/20261222190000_kiosk_shift_check.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 202\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("BLOCO 202 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  it("comes after BLOCO 201 and ends the package", () => {
    expect(all.indexOf("\n-- BLOCO 202\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 201\n"));
    expect(all.trimEnd().endsWith(migration.trimEnd())).toBe(true);
  });
});

describe("the check", () => {
  const sql = code(migration);
  it("changes nothing, and leaves the punch alone", () => {
    expect(sql).not.toMatch(/\b(insert|update|delete|alter|drop)\b/i);
    expect(sql).not.toMatch(/kiosk_punch\(/);
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant)\b/i);
  });
  it("has the punch's own gate and is closed to anon", () => {
    expect(sql).toMatch(/if not public\.can_punch_kiosk\(auth\.uid\(\)\)/);
    expect(sql).toMatch(/revoke all on function public\.kiosk_shift_check\(text\) from public, anon;/);
  });
  it("uses the monitor's shift end, accepted overtime included, and never a guessed shift", () => {
    expect(sql).toMatch(/s\.effective_end, s\.basis into v_sh from public\.break_shift_for\(v_emp, now\(\)\) s/);
    expect(sql).toMatch(/v_sh\.basis <> 'default' and now\(\) >= v_sh\.effective_end/);
  });
  it("answers an end only once it has passed", () => {
    expect(endedShiftOf({ shift_end: "2026-12-22T18:00:00Z", after_end: true })).toBe("2026-12-22T18:00:00Z");
    expect(endedShiftOf({ shift_end: "2026-12-22T18:00:00Z", after_end: false })).toBeNull();
    expect(endedShiftOf(null)).toBeNull();
  });
});
