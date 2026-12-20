import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse, loadModule } from "libpg-query";
import { can } from "@/lib/permissions";

/**
 * Break compliance (BLOCO 190, 20/12/2026). The owner's rules, read off the SQL:
 * never block a break, never delete a break record or an occurrence, keep original
 * timestamps beside corrected ones, justify every decision, and let only an authorised
 * supervisor decide.
 */
const root = resolve(__dirname, "../..");
const migration = readFileSync(resolve(root, "supabase/migrations/20261220210000_break_compliance.sql"), "utf8");
const verify = readFileSync(resolve(root, "docs/apply-passo-3/VERIFY-190-break-compliance.sql"), "utf8");
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
const sql = code(migration);

describe("breaks are never blocked", () => {
  it("does not replace the kiosk's functions", () => {
    expect(sql).not.toMatch(/function public\.(kiosk_punch|kiosk_whois|punch_state|breaks_report)\(/);
  });
  it("the only check on a new punch refuses kiosk clock punches, never a break", () => {
    const fn = sql.slice(sql.indexOf("function public.time_punches_clock_switch()"), sql.indexOf("drop trigger if exists time_punches_clock_switch"));
    expect(fn).toMatch(/new\.kind in \('clock_in', 'clock_out'\) and new\.source = 'kiosk'/);
    expect(fn).not.toMatch(/break_start|break_end/);
  });
  it("clock in / clock out are off by default", () => {
    expect(sql).toMatch(/clock_punches_enabled boolean not null default false/);
  });
});

describe("nothing is deleted, nothing original is rewritten", () => {
  it("never updates or deletes a punch", () => {
    expect(sql).not.toMatch(/(update|delete from)\s+public\.time_punches/i);
  });
  it("never deletes an occurrence, a correction or an audit row", () => {
    expect(sql).not.toMatch(/delete from\s+public\.break_/i);
    expect(sql).toMatch(/break_compliance_occurrences_never_deleted before delete/);
    expect(sql).toMatch(/break_compliance_audit_append_only before update or delete/);
    expect(sql).toMatch(/break_registration_corrections_append_only before update or delete/);
  });
  it("keeps a removed punch whole in the audit", () => {
    expect(sql).toMatch(/after delete on public\.time_punches/);
    expect(sql).toMatch(/'punch_removed', old\.employee_id, jsonb_build_object\('punch', to_jsonb\(old\)\)/);
  });
  it("stores the original time beside the corrected one", () => {
    expect(sql).toMatch(/original_value\s+timestamptz/);
    expect(sql).toMatch(/corrected_value timestamptz not null/);
    expect(sql).toMatch(/What was detected is never rewritten/);
  });
  it("reads the board but never writes it, and never touches the clock", () => {
    expect(sql).toMatch(/from public\.daily_allocations/);
    expect(sql).not.toMatch(/(insert into|update|delete from)\s+public\.daily_allocations/i);
    expect(sql).not.toMatch(/attendance_days/i);
  });
});

describe("decisions", () => {
  it("are an authorised supervisor's, with a justification", () => {
    const fn = sql.slice(sql.indexOf("function public.break_occurrence_decide("));
    expect(fn).toMatch(/if not public\.can_review_breaks\(auth\.uid\(\)\)/);
    expect(fn).toMatch(/A justification is required for every decision/);
    expect(sql).toMatch(/'breaks\.review', array\['admin','manager','production_office_admin'\]/);
  });
  it("the app asks the same permission", () => {
    expect(can("manager", "breaks.review")).toBe(true);
    expect(can("operator", "breaks.review")).toBe(false);
    expect(can("employee", "breaks.review")).toBe(false);
  });
  it("only approved overtime moves the end of a shift", () => {
    expect(sql).toMatch(/r\.decision = 'accepted'/);
    expect(sql).not.toMatch(/d\.status = 'overtime'/);
  });
});

describe("the settings persist on the one settings row", () => {
  it("with the owner's defaults", () => {
    expect(sql).toMatch(/near_shift_end_min\s+integer not null default 10/);
    expect(sql).toMatch(/recurring_threshold\s+integer not null default 3/);
    expect(sql).toMatch(/recurring_period_days integer not null default 30/);
  });
  it("and their changes are audited", () => {
    expect(sql).toMatch(/after update on public\.punch_settings/);
  });
});

describe("VERIFY-190", () => {
  it("only reads", () => {
    expect(code(verify)).not.toMatch(/\b(insert|update|delete|create|alter|drop|grant)\b/i);
  });
});

/**
 * The migration parse test reads statements only; a function body is a string to it.
 * The SQL-language bodies here are plain SQL, so they are parsed too.
 */
describe("the SQL-language function bodies parse", () => {
  beforeAll(async () => { await loadModule(); });
  const bodies = [...migration.matchAll(/language sql[^$]*?as \$\$([\s\S]*?)\$\$;/g)].map((m) => m[1]);
  it("finds them", () => {
    expect(bodies.length).toBeGreaterThanOrEqual(3);
  });
  for (const [i, body] of bodies.entries()) {
    it(`body ${i + 1}`, async () => {
      // Parameters ($n-free, named) are columns to the parser; that is enough for syntax.
      await expect(parse(body)).resolves.toBeTruthy();
    });
  }
});
