import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { classifyLoginFailure } from "@/lib/loginFailure";
import {
  ACCOUNT_DISABLED_EVENT,
  announceAccountDisabled,
  isAccountDisabledError,
  isBannedSignInError,
  resetAccountDisabledAnnouncement,
} from "@/lib/accountDisabled";

/**
 * BLOCO 200 (22/12/2026): an employee marked as left loses the app on the server.
 *
 * The behaviour itself was run against a scratch Postgres 16 with production's shapes —
 * claude/testes/employee-left-scratch (01 stubs, the migration, 02 people, 03 the
 * owner's ten checks, all PASS). These tests hold the SQL to the rules that made those
 * checks pass, and test the app's half: how it recognises the server's refusals.
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const paste = read(resolve(dir, "APLICAR-200-quem-saiu-perde-o-acesso.sql"));
const backfill = read(resolve(dir, "APLICAR-200b-quem-ja-saiu.sql"));
const verify = read(resolve(dir, "VERIFY-200-quem-saiu-perde-o-acesso.sql"));
const migration = read(resolve(root, "supabase/migrations/20261222130000_employee_left_revokes_access.sql"));
const block = all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => /^-- =+\n-- BLOCO 200\n/.test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);
const fn = (name: string) => {
  const start = sql.indexOf(`function public.${name}(`);
  return sql.slice(start, sql.indexOf("$$;", sql.indexOf("$$", start) + 2));
};

describe("BLOCO 200 in the package", () => {
  it("is the migration, and the paste adds only a schema reload", () => {
    expect(block).toContain(migration.trimEnd());
    expect(paste).toContain(block.trimEnd());
    expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
  });
  // Ended the package until BLOCO 201 (the kiosk on the tablet list) came after it.
  it("comes after BLOCO 199 and before BLOCO 201", () => {
    expect(all.indexOf("\n-- BLOCO 200\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 199\n"));
    expect(all.indexOf("\n-- BLOCO 201\n")).toBeGreaterThan(all.indexOf("\n-- BLOCO 200\n"));
  });
  it("VERIFY-200 only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant|revoke)\b/i);
  });
  it("the migration leaves people who had already left to the separate, approved paste", () => {
    expect(sql).not.toMatch(/select\s+public\.login_revoke\(/i);
    expect(code(backfill)).toMatch(/public\.login_revoke\(e\.user_id, 'employee_left', e\.id\)/);
    expect(code(backfill)).toMatch(/where not e\.active and e\.user_id is not null\s+and public\.login_is_active\(e\.user_id\)/);
  });
});

describe("what revoking does on the server", () => {
  const revoke = fn("login_revoke");
  it("ends sign-in, refresh and every session", () => {
    expect(revoke).toMatch(/update auth\.users set banned_until = 'infinity'/);
    expect(revoke).toMatch(/delete from auth\.refresh_tokens where user_id = p_uid::text/);
    expect(revoke).toMatch(/delete from auth\.sessions where user_id = p_uid/);
  });
  it("switches the profile off, which the open tabs watch", () => {
    expect(revoke).toMatch(/update public\.profiles set active = false where id = p_uid/);
  });
  it("takes them out of chat without deleting a message or a membership", () => {
    expect(revoke).toMatch(/update public\.chat_group_members set left_at = clock_timestamp\(\)/);
    expect(revoke).toMatch(/'member_removed'/);
    expect(revoke).not.toMatch(/delete from public\.(chat_group_messages|direct_messages|chat_group_members|chat_group_events)/);
  });
  it("ends their presence and phone pushes", () => {
    expect(revoke).toMatch(/delete from public\.communication_connection_leases where user_id = p_uid/);
    expect(revoke).toMatch(/delete from public\.push_subscriptions where user_id = p_uid/);
  });
  it("never deletes business records", () => {
    expect(sql).not.toMatch(/delete from public\.(employees|attendance_days|overtime_\w+|payroll\w*|time_punches|login_revocations)\b/i);
    expect(sql).not.toMatch(/\bdrop table\b/i);
  });
});

describe("the rule and who may change it", () => {
  it("Employee Left revokes; back on the list restores; nothing else fires it", () => {
    const t = fn("employee_login_follows_status");
    expect(t).toMatch(/old\.active is not distinct from new\.active\s+and old\.user_id is not distinct from new\.user_id/);
    expect(t).toMatch(/perform public\.login_restore\(new\.user_id, 'employee_left'\)/);
    expect(t).toMatch(/perform public\.login_revoke\(new\.user_id, 'employee_left', new\.id\)/);
    expect(sql).toMatch(/after insert or update of active, user_id on public\.employees/);
  });
  it("one open revocation per login, so repeating is a no-op", () => {
    expect(sql).toMatch(/create unique index if not exists login_revocations_one_open\s+on public\.login_revocations \(user_id\) where restored_at is null/);
  });
  it("an admin cannot switch back on the login of someone who has left", () => {
    expect(fn("profile_login_follows_flag")).toMatch(/reason = 'employee_left'\) then\s+raise exception 'This person has left/);
  });
  it("a user cannot switch their own login back on: the guards accept only what the record says", () => {
    const m = fn("login_flag_matches_record");
    expect(m).toMatch(/r\.restored_at = now\(\)/);
    expect(fn("protect_profile_fields")).toMatch(/login_flag_matches_record\(new\.id, new\.active\)/);
    expect(fn("guard_profile_sensitive")).toMatch(/login_flag_matches_record\(NEW\.id, NEW\.active\)/);
  });
  it("an account never approved is not approved by coming back", () => {
    expect(fn("login_restore")).toMatch(/if coalesce\(v_active, true\) then/);
  });
  it("only admins with users.manage read the record; nobody writes it from the app", () => {
    expect(sql).toMatch(/using \(public\.has_action\(auth\.uid\(\), 'users\.manage', array\['admin'\]::app_role\[\]\)\)/);
    expect(sql).toMatch(/revoke insert, update, delete, truncate on public\.login_revocations from authenticated/);
    expect(sql).toMatch(/revoke all on function public\.login_revoke\(uuid, text, uuid\) from public, anon, authenticated/);
    expect(sql).toMatch(/revoke all on function public\.login_restore\(uuid, text\) from public, anon, authenticated/);
  });
});

describe("every request and every message is checked", () => {
  it("PostgREST runs the hook before each request", () => {
    expect(sql).toMatch(/alter role authenticator set pgrst\.db_pre_request to 'public\.reject_disabled_logins'/);
    expect(fn("reject_disabled_logins")).toMatch(/raise exception 'ACCOUNT_DISABLED: [^']*'\s+using errcode = '42501'/);
  });
  it("new direct messages need both ends active, whatever path writes them", () => {
    expect(sql).toMatch(/before insert on public\.direct_messages/);
    expect(fn("direct_message_needs_active_logins")).toMatch(/if not public\.login_is_active\(new\.recipient_id\) then/);
  });
  it("nobody starts a chat with someone who has left", () => {
    expect(fn("chat_may_start")).toMatch(/and public\.login_is_active\(p_from\) and public\.login_is_active\(p_to\)/);
  });
});

describe("the app recognises the server's refusals", () => {
  beforeEach(() => resetAccountDisabledAnnouncement());

  it("a banned sign-in is 'disabled', not a wrong password, and never locks the form", () => {
    expect(classifyLoginFailure(new Error("User is banned"))).toEqual({ kind: "disabled", countsAgainstLockout: false });
    expect(classifyLoginFailure({ message: "user_banned" })).toEqual({ kind: "disabled", countsAgainstLockout: false });
    expect(classifyLoginFailure(new Error("Invalid login credentials")).kind).toBe("credentials");
    expect(isBannedSignInError(new Error("User is banned"))).toBe(true);
  });
  it("the API's refusal is recognised in a PostgREST error", () => {
    expect(isAccountDisabledError({ code: "42501", message: "ACCOUNT_DISABLED: this account has been disabled" })).toBe(true);
    expect(isAccountDisabledError({ code: "42501", message: "permission denied for table x" })).toBe(false);
    expect(isAccountDisabledError(null)).toBe(false);
  });
  it("many refused calls sign the tab out once", () => {
    const seen = vi.fn();
    window.addEventListener(ACCOUNT_DISABLED_EVENT, seen);
    const refusal = { message: "ACCOUNT_DISABLED: this account has been disabled" };
    expect(announceAccountDisabled(refusal)).toBe(true);
    expect(announceAccountDisabled(refusal)).toBe(true);
    expect(announceAccountDisabled({ message: "timeout" })).toBe(false);
    expect(seen).toHaveBeenCalledTimes(1);
    window.removeEventListener(ACCOUNT_DISABLED_EVENT, seen);
  });
  it("the app sends a refused tab to the account-disabled page, which has its own route", () => {
    const app = read(resolve(root, "src/App.tsx"));
    const auth = read(resolve(root, "src/contexts/AuthContext.tsx"));
    expect(app).toMatch(/<Route path=\{ACCOUNT_DISABLED_PATH\} element=\{<AccountDisabled \/>\} \/>/);
    expect(app.match(/if \(announceAccountDisabled\(error\)\) return;/g)?.length).toBe(2);
    expect(auth).toMatch(/window\.location\.replace\(ACCOUNT_DISABLED_PATH\)/);
    expect(auth).toMatch(/window\.addEventListener\(ACCOUNT_DISABLED_EVENT, onDisabled\)/);
  });
});
