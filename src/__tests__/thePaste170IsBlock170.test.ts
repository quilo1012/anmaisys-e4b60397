import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Smart Target halfway through the shift (decided 30/11, BLOCO 170). `20261215120000` is the
 * migration; `APLICAR-170-…` the one-block paste for AN Maintenance and `VERIFY-170-…` the
 * read-only check.
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-170-smart-target-meio-do-turno.sql"));
const verify = read(resolve(dir, "VERIFY-170-smart-target-meio-do-turno.sql"));
const migration = read(resolve(root, "supabase/migrations/20261215120000_smart_target_midshift.sql"));
const fn = read(resolve(root, "supabase/functions/smart-target-ahead/index.ts"));
const config = read(resolve(root, "supabase/config.toml"));

const block170 = all
  .split(/\n(?=-- =+\n-- BLOCO \d+\n)/)
  .find((b) => /^-- =+\n-- BLOCO 170\n/.test(b))!;

const code = (sql: string) =>
  sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("APLICAR-170 is BLOCO 170 and nothing else", () => {
  it("BLOCO 170 is the migration, and nothing comes after it in its block", () => {
    expect(block170).toBeTruthy();
    expect(block170).toContain(migration.trimEnd());
    // Was "the last block of the file", which stops being true the day BLOCO 171 is added.
    expect(block170.trimEnd().endsWith(migration.trimEnd())).toBe(true);
  });

  it("carries the block byte for byte and adds only comments", () => {
    expect(paste).toContain(block170.trimEnd());
    expect(code(paste.replace(block170.trimEnd(), ""))).toBe("");
  });
});

describe("the revision halfway through the shift", () => {
  it("is saved by the server only, never by a signed-in user", () => {
    expect(migration).toMatch(/if coalesce\(auth\.role\(\), ''\) <> 'service_role' then\s+raise exception/);
    expect(migration).toMatch(/revoke all on function public\.save_smart_target_revisions\(date, text, jsonb\) from public, anon, authenticated;/);
  });

  it("keeps the first save per line and never touches the target made before the shift", () => {
    expect(migration).toMatch(/on conflict \(session_date, shift, line\) do nothing/);
    expect(code(migration)).not.toMatch(/(update|delete from|insert into)\s+public\.smart_target_forecasts/i);
  });

  it("reaches the tablet without numbers for a held-back line", () => {
    expect(migration).toMatch(/case when f\.shown then r\.expected_total end/);
    expect(migration).toMatch(/'smarttarget\.line_target'/);
  });

  it("is called by its own cron on production, at the hours that hold the midpoint in GMT and BST", () => {
    expect(migration).toMatch(/'smart-target-midshift',\s+'0,20 0,11,12,23 \* \* \*'/);
    expect(migration).toContain("https://apblxaaktftinstoidvp.supabase.co/functions/v1/smart-target-ahead");
    expect(migration).not.toContain("ybtrzqzliepknpzqdajx");
  });

  it("runs in the same function, which stays published without JWT checks", () => {
    expect(fn).toMatch(/const mid = midShift\(at\);/);
    expect(fn).toMatch(/save_smart_target_revisions/);
    expect(config).toMatch(/\[functions\.smart-target-ahead\]\s*\nverify_jwt = false/);
  });

  it("is checked by a VERIFY that only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|drop|create|alter|grant|revoke|truncate)\b/i);
    expect(verify).toMatch(/smart-target-midshift/);
  });
});
