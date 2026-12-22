import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { reviewersChangeLine } from "@/lib/breakCompliance";

/**
 * BLOCO 199 (22/12/2026): the break compliance goes live with three named supervisors.
 * Run against a scratch Postgres 16 with BLOCO 190–199
 * (claude/testes/break-compliance-scratch/05-so-os-supervisores-escolhidos.sql).
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-199-quem-reve-as-pausas.sql"));
const verify = read(resolve(dir, "VERIFY-199-quem-reve-as-pausas.sql"));
const migration = read(resolve(root, "supabase/migrations/20261222103000_break_reviewers.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 199\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);

describe("BLOCO 199 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // It ended the package until BLOCO 200 (Employee Left loses access, 22/12/2026).
  it("comes after BLOCO 198, ahead of BLOCO 200", () => {
    expect(all.indexOf("\n-- BLOCO 199\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 198\n"));
    expect(all).toContain(migration.trimEnd());
    expect(all.indexOf("\n-- BLOCO 199\n")).toBeLessThan(all.indexOf("\n-- BLOCO 200\n"));
  });
  it("VERIFY-199 only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant|revoke)\b/i);
  });
});

describe("who reviews breaks", () => {
  it("with a list: the people on it, and the owner", () => {
    expect(sql).toMatch(/then uid = any \(coalesce\(\(select s\.break_reviewers from public\.punch_settings s where s\.id\), '\{\}'::uuid\[\]\)\)\s+or coalesce\(public\.is_owner\(uid\), false\)/);
  });
  it("without one: BLOCO 190's rule, unchanged", () => {
    expect(sql).toMatch(/else public\.has_action\(uid, 'breaks\.review', array\['admin','manager','production_office_admin'\]::app_role\[\]\)/);
  });
  it("the list starts empty, so applying the block changes nobody's rights", () => {
    expect(sql).toMatch(/add column if not exists break_reviewers uuid\[\] not null default '\{\}'/);
  });
  it("candidates are for whoever manages breaks", () => {
    expect(sql).toMatch(/if not public\.can_manage_breaks\(auth\.uid\(\)\) then/);
  });
  it("the save says who reviews now", () => {
    const c = [{ user_id: "a", name: "Daniel Quiló", roles: "admin", has_push: true, chosen: false }, { user_id: "b", name: "Ivan Zuccolotto", roles: "admin", has_push: false, chosen: false }];
    expect(reviewersChangeLine(c, new Set(["a", "b"]))).toBe("Saved: Daniel Quiló, Ivan Zuccolotto review breaks");
    expect(reviewersChangeLine(c, new Set())).toBe("Saved: every admin and manager reviews breaks");
  });
});
