import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Clock in, breaks and clock out at the FOB kiosk (decided 18/12/2026, BLOCO 174). */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-174-relogio-e-pausas.sql"));
const verify = read(resolve(dir, "VERIFY-174-relogio-e-pausas.sql"));
const migration = read(resolve(root, "supabase/migrations/20261218190000_clock_and_break_kiosk.sql"));

const block174 = all.split(/\n(?=-- =+\n-- BLOCO \d+[A-Za-z]?\n)/).find((b) => /^-- =+\n-- BLOCO 174\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("APLICAR-174 is BLOCO 174 and nothing else", () => {
  // It was the last block until BLOCO 175 (admin corrections) was added after it.
  it("BLOCO 174 is the migration", () => {
    expect(block174).toContain(migration.trimEnd());
  });
  it("carries the block byte for byte and adds only a schema reload", () => {
    expect(paste).toContain(block174.trimEnd());
    expect(code(paste.replace(block174.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
});

describe("the FOB kiosk's punches", () => {
  it("never touch the board or the clock", () => {
    expect(code(migration)).not.toMatch(/daily_allocations|attendance_days/i);
  });
  it("are written only through kiosk_punch, never by a table grant", () => {
    expect(migration).toMatch(/grant select, delete\s+on public\.time_punches\s+to authenticated/);
    expect(migration).not.toMatch(/grant [^;]*insert[^;]*on public\.time_punches/i);
  });
  it("ask the same permissions the app's matrix holds", () => {
    expect(migration).toMatch(/'breaks\.kiosk', array\['admin','manager','production_office_admin','operator'\]/);
    expect(migration).toMatch(/'breaks\.view', array\['admin','manager','production_office_admin'\]/);
    expect(migration).toMatch(/'breaks\.manage', array\['admin','manager','production_office_admin'\]/);
  });
  it("is checked by a VERIFY that only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant)\b/i);
  });
});
