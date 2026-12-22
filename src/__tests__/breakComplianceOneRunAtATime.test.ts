import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * BLOCO 198 (22/12/2026): the 5-minute loop runs once at a time, each step on its own,
 * and leaves a row the Compliance tab reads. Run against a scratch Postgres 16 with
 * BLOCO 190–198 (claude/testes/break-compliance-scratch/04-uma-verificacao-de-cada-vez.sql).
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-198-registo-das-verificacoes.sql"));
const verify = read(resolve(dir, "VERIFY-198-registo-das-verificacoes.sql"));
const migration = read(resolve(root, "supabase/migrations/20261222100000_break_compliance_run_log.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 198\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);

describe("BLOCO 198 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // It ended the package until BLOCO 199 (who reviews breaks, 22/12/2026).
  it("comes after BLOCO 197, ahead of BLOCO 199", () => {
    expect(all.indexOf("\n-- BLOCO 198\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 197\n"));
    expect(all).toContain(migration.trimEnd());
    expect(all.indexOf("\n-- BLOCO 198\n")).toBeLessThan(all.indexOf("\n-- BLOCO 199\n"));
  });
  it("VERIFY-198 only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant|revoke)\b/i);
  });
});

describe("one run at a time", () => {
  it("takes a lock first; a run that cannot is recorded as skipped and stops", () => {
    expect(sql).toMatch(/if not pg_try_advisory_xact_lock\(hashtext\('break_compliance_run'\)\) then\s+insert into public\.break_compliance_runs \(finished_at, skipped\) values \(now\(\), true\);\s+return/);
  });
});

describe("each step on its own", () => {
  it("scan, automatic review and alert each catch their own failure and write it down", () => {
    for (const step of ["scan", "auto_review", "alert"]) {
      expect(sql).toMatch(new RegExp(`exception when others then\\s+v_errors := v_errors \\|\\| jsonb_build_object\\('step', '${step}', 'error', sqlerrm\\);`));
    }
  });
  it("is still the server's alone", () => {
    expect(sql).toMatch(/if auth\.uid\(\) is not null then\s+raise exception/);
    expect(sql).toMatch(/revoke all on function public\.break_compliance_run\(\) from public, anon, authenticated;/);
  });
});

describe("nothing but the log's own old rows is deleted", () => {
  it("deletes only run-log rows older than 30 days", () => {
    const deletes = sql.match(/delete from[^;]*;/gi) ?? [];
    expect(deletes).toEqual(["delete from public.break_compliance_runs where started_at < now() - interval '30 days';"]);
  });
});
