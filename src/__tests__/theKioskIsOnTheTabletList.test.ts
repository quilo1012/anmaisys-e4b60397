/**
 * The FOB kiosk on the Sign in list of tablets (BLOCO 201, owner 22/12/2026).
 *
 * What must hold: the list gives the browser no email and no user id for the kiosk;
 * only the server can turn the kiosk's id back into its login; and tablet-signin signs
 * a kiosk in without ever creating a user or granting a role, so the kiosk can never be
 * made an operator by being picked from the list.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-201-quiosque-na-lista-de-tablets.sql"));
const migration = read(resolve(root, "supabase/migrations/20261222170000_kiosk_on_the_tablet_list.sql"));
const fn = read(resolve(root, "supabase/functions/tablet-signin/index.ts"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 201\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

describe("BLOCO 201 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // It ended the package until BLOCO 202 (the kiosk and the shift end, 22/12/2026).
  it("comes after BLOCO 200, ahead of BLOCO 202", () => {
    expect(all.indexOf("\n-- BLOCO 201\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 200\n"));
    expect(all.indexOf("\n-- BLOCO 201\n")).toBeLessThan(all.indexOf("\n-- BLOCO 202\n"));
  });
});

describe("the list", () => {
  const list = code(migration).match(/create function public\.list_tablet_accounts_public\(\)[\s\S]*?\$\$;/)![0];
  it("returns no email and no user id, for the lines or the kiosk", () => {
    const columns = list.match(/returns table\(([^)]*)\)/)![1];
    expect(columns).toBe("id uuid, label text, line_ids uuid[], line_names text[], favicon_url text, kind text");
    expect(list).not.toMatch(/\bemail\b/);
    expect(list).toMatch(/md5\('kiosk:' \|\| k\.user_id::text\)::uuid as id/);
  });
  it("lists only a kiosk login whose user holds the kiosk role", () => {
    expect(list).toMatch(/r\.role::text = 'kiosk'/);
  });
  it("is still readable before sign-in", () => {
    expect(code(migration)).toMatch(/grant execute on function public\.list_tablet_accounts_public\(\) to anon, authenticated, service_role;/);
  });
});

describe("kiosk_signin_user", () => {
  it("is for the server only", () => {
    expect(code(migration)).toMatch(/revoke all on function public\.kiosk_signin_user\(uuid\) from public, anon, authenticated;/);
    expect(code(migration)).toMatch(/grant execute on function public\.kiosk_signin_user\(uuid\) to service_role;/);
  });
});

describe("tablet-signin", () => {
  const kioskPart = fn.slice(fn.indexOf('admin.rpc("kiosk_signin_user"'), fn.indexOf("const { data: acc, error: accErr }"));
  it("checks for a kiosk before the line accounts", () => {
    expect(kioskPart.length).toBeGreaterThan(0);
  });
  it("never creates a user or grants a role for a kiosk", () => {
    expect(kioskPart).not.toMatch(/createUser|user_roles|ensureOperatorIdentity|upsert/);
  });
  it("answers a wrong kiosk password like any other, and counts it", () => {
    expect(kioskPart).toMatch(/recordFailure\(account_id\)/);
    expect(kioskPart).toMatch(/"Invalid credentials"/);
  });
});
