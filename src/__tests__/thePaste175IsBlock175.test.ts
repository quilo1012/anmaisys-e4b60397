import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The admin corrects a person's break punches (decided 18/12/2026, BLOCO 175). */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-175-correcoes-de-break.sql"));
const verify = read(resolve(dir, "VERIFY-175-correcoes-de-break.sql"));
const migration = read(resolve(root, "supabase/migrations/20261218230000_breaks_admin_corrections.sql"));

const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 175\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("APLICAR-175 is BLOCO 175 and nothing else", () => {
  it("BLOCO 175 is the migration", () => {
    // It was the last block until BLOCO 176 (My breaks) and 177 (My Break Badge) came after it.
    expect(block).toContain(migration.trimEnd());
  });
  it("carries the block byte for byte and adds only a schema reload", () => {
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
});

describe("an admin correction", () => {
  it("is asked of the same permission the app holds, and needs a reason", () => {
    expect(migration).toMatch(/can_manage_breaks\(auth\.uid\(\)\)/);
    expect(migration).toMatch(/a correction needs a reason/);
  });
  it("adds a row and never rewrites one", () => {
    expect(code(migration)).not.toMatch(/update public\.time_punches/i);
  });
  it("reads the board for the line of the day, and never writes it or the clock", () => {
    expect(code(migration)).toMatch(/from public\.daily_allocations/);
    expect(code(migration)).not.toMatch(/(insert into|update|delete from)\s+public\.daily_allocations/i);
    expect(code(migration)).not.toMatch(/attendance_days/i);
  });
  it("is checked by a VERIFY that only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant)\b/i);
  });
});
