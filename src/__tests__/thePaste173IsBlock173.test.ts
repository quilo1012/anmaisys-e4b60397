import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Smart Target's adjusted target at the end of the shift (decided 16/12, BLOCO 173). */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-173-smart-target-alvo-ajustado.sql"));
const verify = read(resolve(dir, "VERIFY-173-smart-target-alvo-ajustado.sql"));
const migration = read(resolve(root, "supabase/migrations/20261216130000_smart_target_shift_review.sql"));

const block173 = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 173\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("APLICAR-173 is BLOCO 173 and nothing else", () => {
  it("BLOCO 173 is the migration, and the last block", () => {
    expect(block173).toContain(migration.trimEnd());
    expect(all.trimEnd().endsWith(migration.trimEnd())).toBe(true);
  });
  it("carries the block byte for byte and adds only comments", () => {
    expect(paste).toContain(block173.trimEnd());
    expect(code(paste.replace(block173.trimEnd(), ""))).toBe("");
  });
});

describe("smart_target_shift_review", () => {
  it("only reads: no table is written and the measured target is never touched", () => {
    const body = code(migration.slice(migration.indexOf("as $$"), migration.indexOf("$$;", migration.indexOf("as $$") + 5)));
    expect(body).not.toMatch(/\b(insert|update|delete|truncate)\b/i);
    expect(migration).toMatch(/^\s*stable\s*$/m);
  });
  it("answers only those who may see the Smart Target page", () => {
    expect(migration).toMatch(/'smarttarget\.view', array\['admin', 'production_office_admin'\]/);
    expect(migration).toMatch(/where exists \(select 1 from guard\)/);
    expect(migration).toMatch(/revoke all on function public\.smart_target_shift_review\(date, text\) from public, anon;/);
  });
  it("keeps maintenance apart: parent 46 is maintenance, and the shift never counts in its own pace", () => {
    expect(migration).toMatch(/c\.parent_id = 46/);
    expect(migration).toMatch(/h\.k < t\.k/);
  });
  it("is checked by a VERIFY that only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|drop|create|alter|grant|revoke|truncate)\b/i);
  });
});
