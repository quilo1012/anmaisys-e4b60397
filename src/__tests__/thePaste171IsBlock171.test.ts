import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * send-push counts a phone's refusals (BLOCO 171). `20261216090000` is the migration;
 * `APLICAR-171-…` the one-block paste. Already applied to AN Maintenance on 15/12/2026.
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-171-push-conta-recusas.sql"));
const migration = read(resolve(root, "supabase/migrations/20261216090000_push_subscriptions_failure_count.sql"));
const fn = read(resolve(root, "supabase/functions/send-push/index.ts"));

const block171 = all
  .split(/\n(?=-- =+\n-- BLOCO \d+\n)/)
  .find((b) => /^-- =+\n-- BLOCO 171\n/.test(b))!;

const code = (sql: string) =>
  sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("APLICAR-171 is BLOCO 171 and nothing else", () => {
  it("BLOCO 171 is the migration, and the last block", () => {
    expect(block171).toBeTruthy();
    expect(block171.trimEnd().endsWith(migration.trimEnd())).toBe(true);
    expect(all.trimEnd().endsWith(migration.trimEnd())).toBe(true);
  });

  it("carries the block's migration byte for byte and adds only comments", () => {
    expect(paste).toContain(migration.trimEnd());
    expect(code(paste.replace(migration.trimEnd(), ""))).toBe("");
  });

  it("is safe to paste twice", () => {
    expect(migration).toMatch(/ADD COLUMN IF NOT EXISTS failure_count integer NOT NULL DEFAULT 0/);
  });

  it("is the column send-push reads and writes", () => {
    expect(fn).toMatch(/select\("id, endpoint, p256dh, auth, user_id, failure_count"\)/);
    expect(fn).toMatch(/update\(\{ failure_count: count \}\)/);
    expect(fn).toMatch(/update\(\{ failure_count: 0 \}\)/);
  });
});
