import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Break review hardening (BLOCO 193, 20/12/2026). */
const root = resolve(__dirname, "../..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261220233000_break_review_hardening.sql"), "utf8");
const verify = readFileSync(resolve(root, "docs/apply-passo-3/VERIFY-193-revisao-das-pausas.sql"), "utf8");
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);

describe("segregation of duties", () => {
  it("a supervisor cannot decide on their own break, except the owner", () => {
    expect(sql).toMatch(/if v_occ\.employee_id = public\.my_employee_id\(\) and not public\.is_owner\(auth\.uid\(\)\) then\s+raise exception 'You cannot decide on your own break occurrence/);
  });
  it("the rest of the decision is BLOCO 190's: a justification and breaks.review", () => {
    expect(sql).toMatch(/if not public\.can_review_breaks\(auth\.uid\(\)\)/);
    expect(sql).toMatch(/A justification is required for every decision/);
  });
});

describe("BLOCO 193 changes nothing it should not", () => {
  it("adds indexes and replaces the decision; no table is dropped or rewritten", () => {
    expect(sql).not.toMatch(/drop table|delete from|truncate|alter table/i);
    expect(sql.match(/create index if not exists/g)?.length).toBe(3);
  });
  it("VERIFY-192 only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant)\b/i);
  });
});

describe("BLOCO 193 in the apply package", () => {
  const dir = resolve(root, "docs/apply-passo-3");
  const all = readFileSync(resolve(dir, "APPLY-ALL-IN-ORDER.sql"), "utf8");
  const paste = readFileSync(resolve(dir, "APLICAR-193-revisao-das-pausas.sql"), "utf8");
  const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 193\n/.test(b))!;
  it("is the migration, and the paste is the block plus a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // It ended the package until BLOCO 194 (leave asked for from the phone, 21/12/2026).
  it("comes after BLOCO 192 and is carried whole, ahead of BLOCO 194", () => {
    expect(all.indexOf("\n-- BLOCO 193\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 192\n"));
    expect(all).toContain(migration.trimEnd());
    expect(all.indexOf("\n-- BLOCO 193\n")).toBeLessThan(all.indexOf("\n-- BLOCO 194\n"));
  });
});
