import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Smart Target's shift target at 07:15 / 19:15 (decided 16/12, BLOCO 172). */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-172-smart-target-as-0715.sql"));
const verify = read(resolve(dir, "VERIFY-172-smart-target-as-0715.sql"));
const migration = read(resolve(root, "supabase/migrations/20261216110000_smart_target_at_0715.sql"));
const ahead = read(resolve(root, "supabase/functions/_shared/smartTarget/ahead.ts"));

const block172 = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 172\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("APLICAR-172 is BLOCO 172 and nothing else", () => {
  it("BLOCO 172 is the migration, and the last block", () => {
    expect(block172).toContain(migration.trimEnd());
    expect(all.trimEnd().endsWith(migration.trimEnd())).toBe(true);
  });

  it("carries the block byte for byte and adds only comments", () => {
    expect(paste).toContain(block172.trimEnd());
    expect(code(paste.replace(block172.trimEnd(), ""))).toBe("");
  });
});

describe("the shift's target at 07:15 and 19:15", () => {
  it("replaces the smart-target-ahead job with the hours that hold 07:15/07:35 and 19:15/19:35 in GMT and BST", () => {
    expect(migration).toMatch(/'smart-target-ahead',\s+'15,35 6,7,18,19 \* \* \*'/);
    expect(migration).toContain("https://apblxaaktftinstoidvp.supabase.co/functions/v1/smart-target-ahead");
    expect(code(migration)).not.toMatch(/'smart-target-midshift'/);
  });

  it("matches the function's window: 75 to 115 minutes after the start, last try from 95", () => {
    expect(ahead).toMatch(/TARGET_AFTER_START_MINUTES = 75;/);
    expect(ahead).toMatch(/TARGET_FINAL_MINUTES = 95;/);
    expect(ahead).toMatch(/TARGET_LAST_TRY_MINUTES = 115;/);
  });

  it("warns that the function must be published first, and is checked by a VERIFY that only reads", () => {
    expect(paste).toMatch(/só colar DEPOIS de publicar smart-target-ahead/);
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|drop|create|alter|grant|revoke|truncate)\b/i);
  });
});
