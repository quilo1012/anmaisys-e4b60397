import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * BLOCO 176 (My breaks: `my_break_status()`), BLOCO 177 (My Break Badge: an employee
 * reads only their own FOB) BLOCO 179–180 (the kiosk login)
 * BLOCO 181 (one kiosk PIN, set by the office), BLOCO 184 (a break ends at the production
 * kiosk) and BLOCO 185 (the review: internal break helpers closed to the API, the PIN
 * throttled on the server) and BLOCO 186 (the kiosk counts the breaks, for the
 * 5-min-per-break tolerance) and BLOCO 187 (one tablet inside production starts and
 * ends breaks) and BLOCO 188 (the TimeMoto ID works at the kiosk until a FOB) and BLOCO 189 (the TimeMoto ID is the
 * employee number), 19/12/2026, and BLOCO 190 (break compliance by employee), 20/12/2026.
 */
const root = resolve(__dirname, "../..");
const dir = resolve(root, "docs/apply-passo-3");
const read = (p: string) => readFileSync(p, "utf8");
const all = read(resolve(dir, "APPLY-ALL-IN-ORDER.sql"));
const blockOf = (n: number) => all.split(/\n(?=-- =+\n-- BLOCO \d+\n)/).find((b) => new RegExp(`^-- =+\\n-- BLOCO ${n}\\n`).test(b))!;
const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");

const cases = [
  { n: 176, paste: "APLICAR-176-my-breaks.sql", migration: "20261219050000_my_break_status.sql" },
  { n: 177, paste: "APLICAR-177-my-break-badge.sql", migration: "20261219050100_my_break_badge_reads_own_fob.sql" },
  // The kiosk login (BLOCO 179–180): the role, then what it may do, in two runs.
  { n: 179, paste: "APLICAR-179-login-do-kiosk.sql", migration: "20261219090000_a_kiosk_login.sql" },
  { n: 180, paste: "APLICAR-180-login-do-kiosk-so-o-kiosk.sql", migration: "20261219090100_a_kiosk_login_holds_the_kiosk_only.sql" },
  { n: 181, paste: "APLICAR-181-pin-unico-do-kiosk.sql", migration: "20261219100000_one_kiosk_pin.sql" },
  // A break ends only at the production kiosk (BLOCO 184).
  { n: 184, paste: "APLICAR-184-fim-do-break-so-na-producao.sql", migration: "20261219130000_a_break_ends_at_the_production_kiosk.sql" },
  // The Clock & breaks review (BLOCO 185).
  { n: 185, paste: "APLICAR-185-breaks-fechar-funcoes-internas-e-pin.sql", migration: "20261219140000_breaks_internals_closed_and_pin_throttled.sql" },
  // The kiosk counts the breaks (BLOCO 186).
  { n: 186, paste: "APLICAR-186-kiosk-conta-os-breaks.sql", migration: "20261219160000_the_kiosk_counts_the_breaks.sql" },
  // One tablet inside production (BLOCO 187).
  { n: 187, paste: "APLICAR-187-um-kiosk-na-producao.sql", migration: "20261219200000_one_production_kiosk_starts_and_ends.sql" },
  // The TimeMoto ID until a FOB (BLOCO 188).
  { n: 188, paste: "APLICAR-188-id-timemoto-ate-ter-fob.sql", migration: "20261219210000_timemoto_id_until_a_fob.sql" },
  // The TimeMoto user ID is the employee number (BLOCO 189).
  { n: 189, paste: "APLICAR-189-id-timemoto-e-o-numero.sql", migration: "20261219230000_timemoto_id_is_the_number.sql" },
  // Break compliance by employee (BLOCO 190).
  { n: 190, paste: "APLICAR-190-break-compliance-por-funcionario.sql", migration: "20261220210000_break_compliance_by_employee.sql" },
];

for (const c of cases) {
  const block = blockOf(c.n);
  const paste = read(resolve(dir, c.paste));
  const migration = read(resolve(root, "supabase/migrations", c.migration));
  describe(`APLICAR-${c.n} is BLOCO ${c.n} and nothing else`, () => {
    it(`BLOCO ${c.n} is the migration`, () => {
      expect(block).toContain(migration.trimEnd());
    });
    it("carries the block byte for byte and adds only a schema reload", () => {
      expect(paste).toContain(block.trimEnd());
      expect(code(paste.replace(block.trimEnd(), ""))).toBe("notify pgrst, 'reload schema';");
    });
  });
}

// BLOCO 181 was the last block until 184, then 185, 186, 187, 188, 189, and 189 until 190.
describe("BLOCO 190 is the last block", () => {
  it("ends the package", () => {
    expect(all.trimEnd().endsWith(read(resolve(root, "supabase/migrations", cases[11].migration)).trimEnd())).toBe(true);
  });
});

describe("break compliance by employee (BLOCO 190)", () => {
  const sql = code(read(resolve(root, "supabase/migrations", cases[11].migration)));
  it("reviews are only ever added, through a breaks.manage function", () => {
    expect(sql).toMatch(/revoke insert, update, delete on public\.break_occurrence_reviews from anon, authenticated;/);
    expect(sql).not.toMatch(/create policy[^;]*break_occurrence_reviews[^;]*for (insert|update|delete|all)/);
    expect(sql).toMatch(/breaks_review_occurrence[\s\S]*?if not public\.can_manage_breaks\(auth\.uid\(\)\)/);
  });
  it("the shift windows and reviews are read behind breaks.view and closed to anon", () => {
    expect(sql.match(/if not public\.can_view_breaks\(auth\.uid\(\)\)/g)?.length).toBe(2);
    for (const fn of ["breaks_shift_windows(date, date, uuid)", "breaks_review_occurrence(uuid, date, text, text, text, text)", "breaks_occurrence_reviews(date, date, uuid)"]) {
      expect(sql).toContain(`revoke all on function public.${fn} from public, anon;`);
    }
  });
  it("nothing blocks a break: no trigger, and the kiosk functions are untouched", () => {
    expect(sql).not.toMatch(/create (or replace )?trigger/i);
    expect(sql).not.toMatch(/kiosk_punch|time_punches\s+(add|alter)/);
  });
});

describe("the TimeMoto ID works at the kiosk until a FOB (BLOCO 188)", () => {
  const sql = code(read(resolve(root, "supabase/migrations", cases[9].migration)));
  it("a live FOB comes first; an ID counts only for someone with no live FOB", () => {
    expect(sql).toMatch(/select e\.id, e\.full_name, 1 as pick[\s\S]*?f\.active and e\.active and f\.fob_number = code\.c/);
    expect(sql).toMatch(/and not exists \(select 1 from public\.employee_fobs f where f\.employee_id = e\.id and f\.active\)/);
    expect(sql).toMatch(/order by x\.pick\s+limit 1/);
  });
  it("both kiosk functions find people through it", () => {
    expect(sql.match(/from public\.kiosk_person\(p_fob\) k;/g)?.length).toBe(2);
  });
  it("the helper is closed to the API; one live employee per ID", () => {
    expect(sql).toContain("revoke all on function public.kiosk_person(text) from public, anon, authenticated;");
    expect(sql).not.toMatch(/grant [^;]*kiosk_person/);
    expect(sql).toMatch(/create unique index if not exists employees_timemoto_id_live_unique[\s\S]*?where active and timemoto_user_id is not null/);
  });
  it("only whoever manages breaks sets an ID, never one that is a live FOB's number", () => {
    expect(sql).toMatch(/breaks_set_timemoto_id[\s\S]*?can_manage_breaks\(auth\.uid\(\)\)/);
    expect(sql).toContain("is the number of a live FOB");
  });
  it("kiosk_punch keeps BLOCO 187's 2-minute guard and production-kiosk rule", () => {
    expect(sql).toMatch(/v_now - v_since < interval '2 minutes'/);
    expect(sql).toContain("where station in ('break_end', 'breaks')");
  });
});

describe("one tablet inside production starts and ends breaks (BLOCO 187)", () => {
  const sql = code(read(resolve(root, "supabase/migrations", cases[8].migration)));
  const p186 = code(read(resolve(root, "supabase/migrations", cases[7].migration)));
  it("the station list and its setter take 'breaks'", () => {
    expect(sql).toContain("check (station in ('break_start', 'break_end', 'breaks'))");
    expect(sql).toContain("if p_station not in ('break_start', 'break_end', 'breaks') then");
  });
  it("counts 'breaks' as a production kiosk for BLOCO 184's rule", () => {
    expect(sql).toContain("where station in ('break_end', 'breaks')");
    expect(sql).toContain("not in ('break_end', 'breaks') then");
  });
  it("never ends a break within 2 minutes of its start", () => {
    expect(sql).toMatch(/p_kind = 'break_end' and v_since is not null and v_now - v_since < interval '2 minutes'/);
  });
  it("keeps BLOCO 186's break count and the rest of kiosk_punch", () => {
    expect(sql).toContain("'breaks', public.break_count(v_emp.id, a.shift_start))");
    for (const line of ["raise exception 'This FOB is not registered to anyone' using errcode = 'P0002';", "perform pg_advisory_xact_lock(hashtext('time_punches:' || v_emp.id::text));"]) {
      expect(p186).toContain(line);
      expect(sql).toContain(line);
    }
  });
});

describe("the kiosk counts the breaks (BLOCO 186)", () => {
  const sql = code(read(resolve(root, "supabase/migrations", cases[7].migration)));
  const p184 = code(read(resolve(root, "supabase/migrations", cases[5].migration)));
  it("both kiosk answers carry the shift's break count", () => {
    expect(sql.match(/'breaks', public\.break_count\(v_emp\.id, (v_allow|a)\.shift_start\)/g)?.length).toBe(2);
  });
  it("the helper stays closed to the API", () => {
    expect(sql).toContain("revoke all on function public.break_count(uuid, timestamptz) from public, anon, authenticated;");
    expect(sql).not.toMatch(/grant [^;]*break_count/);
  });
  it("kiosk_punch keeps BLOCO 184's rule: a break ends at the production kiosk", () => {
    expect(p184).toContain("End your break at the production kiosk");
    expect(sql).toContain("raise exception 'End your break at the production kiosk' using errcode = '42501';");
  });
});

describe("the review's closings (BLOCO 185)", () => {
  const sql = code(read(resolve(root, "supabase/migrations", cases[6].migration)));
  it("closes the three unchecked helpers to every API role", () => {
    for (const fn of ["punch_state(uuid)", "break_allowance(uuid)", "break_used_minutes(uuid, timestamptz)"]) {
      expect(sql).toContain(`revoke all on function public.${fn} from public, anon, authenticated;`);
    }
    expect(sql).not.toMatch(/grant [^;]*(punch_state|break_allowance|break_used_minutes)/);
  });
  it("pauses the PIN for a minute after five wrong tries, and a new PIN starts clean", () => {
    expect(sql).toMatch(/function public\.kiosk_unlock\(p_pin text\)\s*returns boolean\s*language plpgsql volatile/);
    expect(sql).toMatch(/paused_until > now\(\)[\s\S]*?return false/);
    expect(sql).toMatch(/>= 5 then now\(\) \+ interval '1 minute'/);
    expect(sql).toMatch(/wrong_tries = 0, paused_until = null;\s*end;/);
  });
});

describe("a break ends at the production kiosk (BLOCO 184)", () => {
  const sql = code(read(resolve(root, "supabase/migrations", cases[5].migration)));
  it("refuses a break end from any login that is not the production kiosk, once one exists", () => {
    expect(sql).toMatch(/p_kind = 'break_end'\s+and exists \(select 1 from public\.kiosk_login_station where station = 'break_end'\)\s+and coalesce\(public\.my_kiosk_station\(\), ''\) <> 'break_end'/);
  });
  it("still lets clocking out close a break", () => {
    expect(sql).toMatch(/values \(v_emp\.id, 'break_end', v_now, 'auto'/);
  });
  it("only whoever manages breaks sets a station, and only on a kiosk login", () => {
    expect(sql).toMatch(/breaks_set_kiosk_login_station[\s\S]*?can_manage_breaks\(auth\.uid\(\)\)/);
    expect(sql).toMatch(/role = 'kiosk'::app_role/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*kiosk_login_station/i);
  });
});

describe("the one kiosk PIN", () => {
  const pin = code(read(resolve(root, "supabase/migrations", cases[4].migration)));
  it("keeps only a bcrypt hash, in a table nobody can read", () => {
    expect(pin).toMatch(/alter table public\.kiosk_pin enable row level security/);
    expect(pin).toMatch(/revoke all on table public\.kiosk_pin from authenticated/);
    expect(pin).not.toMatch(/create policy/i);
    expect(pin).not.toMatch(/grant [^;]*on table public\.kiosk_pin/i);
    expect(pin).toMatch(/extensions\.crypt\(p_pin, extensions\.gen_salt\('bf'\)\)/);
  });
  it("only whoever manages breaks sets it, and only the kiosk checks it", () => {
    expect(pin).toMatch(/breaks_set_kiosk_pin[\s\S]*?can_manage_breaks\(auth\.uid\(\)\)/);
    expect(pin).toMatch(/kiosk_unlock[\s\S]*?can_punch_kiosk\(auth\.uid\(\)\)/);
    expect(pin).toMatch(/'\^\[0-9\]\{4,8\}\$'/);
  });
  it("hands back true or false, never the hash", () => {
    expect(pin).toMatch(/function public\.kiosk_unlock\(p_pin text\)\s*returns boolean/);
    expect(pin).not.toMatch(/returns (text|setof|table)/i);
    for (const fn of ["breaks_set_kiosk_pin(text)", "kiosk_pin_is_set()", "kiosk_unlock(text)"]) {
      expect(pin).toContain(`revoke all on function public.${fn} from anon`);
    }
  });
});

describe("what an employee may read", () => {
  const status = read(resolve(root, "supabase/migrations", cases[0].migration));
  const badge = read(resolve(root, "supabase/migrations", cases[1].migration));
  it("My breaks answers only for the caller and takes no argument to point elsewhere", () => {
    expect(code(status)).toMatch(/my_break_status\(\)/);
    expect(code(status)).toMatch(/v_emp uuid := public\.my_employee_id\(\)/);
    expect(code(status)).toMatch(/revoke all on function public\.my_break_status\(\) from anon/);
  });
  it("the badge policy reads, never writes, and only the caller's own rows", () => {
    expect(code(badge)).toMatch(/for select to authenticated/);
    expect(code(badge)).toMatch(/using \(employee_id = public\.my_employee_id\(\)\)/);
    expect(code(badge)).not.toMatch(/for (all|insert|update|delete)/i);
  });
});

describe("the TimeMoto ID is the employee number (BLOCO 189)", () => {
  const sql = code(read(resolve(root, "supabase/migrations", cases[10].migration)));
  it("keeps employee_ref equal to the TimeMoto ID, and the old number once", () => {
    expect(sql).toMatch(/before insert or update of timemoto_user_id, employee_ref on public\.employees/);
    expect(sql).toMatch(/if v_old is not null and new\.previous_employee_ref is null then\s+new\.previous_employee_ref := v_old;/);
    expect(sql).toMatch(/new\.employee_ref := v_id;/);
    // A record with no TimeMoto ID keeps its number.
    expect(sql).toMatch(/if v_id is null then\s+return new;/);
  });
  it("the import only fills IDs that are missing, never one a live colleague holds", () => {
    expect(sql).toContain("public.has_action(auth.uid(), 'workforce.manage', array['admin']::public.app_role[])");
    expect(sql).toMatch(/'reason', 'has another TimeMoto ID'/);
    expect(sql).toMatch(/'reason', 'ID belongs to someone else'/);
    expect(sql).toContain("revoke all on function public.attendance_fill_timemoto_ids(jsonb) from public, anon;");
  });
});
