import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, chownSync, rmSync, realpathSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

// Execute the actual migration on an isolated PostgreSQL cluster, never the app DB.
const root = resolve(__dirname, "../..");
const sql = readFileSync(resolve(root, "drizzle/migrations/0011_foreign_body_never_caps_leader.sql"), "utf8");
let dir: string;
let started = false;
const owner = process.getuid?.() === 0 ? { uid: 65534, gid: 65534 } : {};
/**
 * Where the PostgreSQL programs are. Debian and Ubuntu (GitHub Actions) keep them in
 * /usr/lib/postgresql/<version>/bin: initdb and pg_ctl are not in /usr/bin at all, and psql
 * there is a wrapper. Elsewhere (Nix) /usr/bin links to the installation; resolve the link,
 * so PostgreSQL finds its own extension libraries.
 */
function pgProgram(command: string): string {
  const debian = "/usr/lib/postgresql";
  const versions = existsSync(debian) ? readdirSync(debian).sort((a, b) => Number(b) - Number(a)) : [];
  const found = versions.map((v) => `${debian}/${v}/bin/${command}`).find((f) => existsSync(f));
  if (found) return found;
  if (existsSync(`/usr/bin/${command}`)) return realpathSync(`/usr/bin/${command}`);
  throw new Error(`PostgreSQL's ${command} was not found: this test needs the PostgreSQL server installed.`);
}
function run(command: string, args: string[], input?: string): string {
  const r = spawnSync(pgProgram(command), args, {
    ...owner, input, encoding: "utf8",
    env: { ...process.env, PGHOST: dir, PGPORT: "55439", PGUSER: "postgres", PGDATABASE: "postgres", PGPASSWORD: "" },
  });
  if (r.error || r.status !== 0) throw new Error(`${command}: ${r.error?.message ?? r.stderr}`);
  return r.stdout.trim();
}
const query = (q: string) => run("psql", ["-X", "-A", "-t", "-v", "ON_ERROR_STOP=1"], q);

beforeAll(() => {
  dir = mkdtempSync(resolve(tmpdir(), "quality-gate-pg-"));
  if ("uid" in owner) chownSync(dir, owner.uid!, owner.gid!);
  run("initdb", ["-D", `${dir}/data`, "-A", "trust", "-U", "postgres"]);
  run("pg_ctl", ["-D", `${dir}/data`, "-l", `${dir}/server.log`, "-o", `-F -k ${dir} -p 55439 -h ''`, "-w", "start"]);
  started = true;
  query(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE quality_options(kind text, value text, is_gate boolean, counts_against_leader boolean);
    INSERT INTO quality_options VALUES ('label','Foreign Body',true,true), ('label','Fail CCP',true,true),
      ('root_cause','Production',false,true), ('root_cause','Maintenance',false,false),
      ('root_cause','Warehouse',false,false), ('root_cause','Engineering',false,false),
      ('root_cause','Supplier',false,false), ('root_cause','External',false,false);
    CREATE TABLE quality_actions(id int, leader_id int, leader_name text, labels text[],
      validation_status text, recorded_at timestamptz, root_cause_area text, domain text);
    CREATE TABLE leader_weekly_scorecard(id int, leader_id int, week_ending date, lost_time_injuries int, punctuality numeric);
    CREATE TABLE line_leaders(id int, name text);
    INSERT INTO line_leaders VALUES (1, 'Nilton');
    INSERT INTO leader_weekly_scorecard VALUES (1,1,'2026-11-22',0,0.98);
    INSERT INTO quality_actions VALUES (7219,1,'Nilton',ARRAY['Foreign Body'], 'open','2026-11-22','Maintenance','quality');
    CREATE VIEW v_leader_weekly_scorecard WITH (security_invoker=true) AS
      SELECT s.id, CASE WHEN g.gated OR s.lost_time_injuries > 0 THEN 49 ELSE 75 END AS score_final,
        g.gated, g.reason, s.punctuality
      FROM leader_weekly_scorecard s LEFT JOIN line_leaders ll ON ll.id=s.leader_id
      CROSS JOIN LATERAL (
        SELECT count(*) > 0 AS gated, string_agg(o.value, '; ') AS reason
        FROM quality_actions a JOIN quality_options o ON o.kind='label' AND o.is_gate=true AND o.value=ANY(a.labels)
        WHERE a.validation_status IS DISTINCT FROM 'rejected'
          AND a.recorded_at::date BETWEEN s.week_ending-6 AND s.week_ending
          AND (a.leader_id=s.leader_id OR (a.leader_id IS NULL AND lower(btrim(a.leader_name))=lower(btrim(ll.name))))
      ) g;
    CREATE VIEW ranking_fixture AS SELECT score_final, rank() OVER (ORDER BY score_final DESC) FROM v_leader_weekly_scorecard;
  `);
  expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("49");
  query(sql);
}, 30000);

afterAll(() => {
  if (started) run("pg_ctl", ["-D", `${dir}/data`, "-m", "immediate", "-w", "stop"]);
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("Foreign Body never caps in real PostgreSQL", () => {
  it("AC-7219 Maintenance stops capping 75 at 49 without editing the action", () => {
    expect(query("SELECT score_final, gated, punctuality FROM v_leader_weekly_scorecard")).toBe("75|f|0.98");
    expect(query("SELECT id, root_cause_area, labels FROM quality_actions")).toBe("7219|Maintenance|{\"Foreign Body\"}");
    expect(query("SELECT score_final FROM ranking_fixture")).toBe("75");
  });

  it.each(["Maintenance", "Production", null, ""])("Foreign Body never caps with cause %s", (cause) => {
    query(`UPDATE quality_actions SET root_cause_area=${cause === null ? "NULL" : "'"+cause+"'"}, labels=ARRAY['Foreign Body']`);
    expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("75");
  });

  it.each(["Fail CCP", "Wrong weight volume check", "Bag inside blender"])("%s caps even when Maintenance is responsible", (label) => {
    query(`INSERT INTO quality_options VALUES ('label','${label}',true,true)`);
    query(`UPDATE quality_actions SET root_cause_area='Maintenance', labels=ARRAY['${label}']`);
    expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("49");
  });

  it("mixed Foreign Body and Fail CCP still caps, naming only CCP", () => {
    query("UPDATE quality_actions SET labels=ARRAY['Foreign Body','Fail CCP']");
    expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("49");
    expect(query("SELECT reason FROM v_leader_weekly_scorecard")).not.toContain("Foreign Body");
  });

  it("rejected CCP cannot gate", () => {
    query("UPDATE quality_actions SET validation_status='rejected'");
    expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("75");
  });

  it("also supersedes the previously installed root-cause-dependent version", () => {
    query("UPDATE quality_actions SET validation_status='open', labels=ARRAY['Fail CCP'], root_cause_area='Maintenance'");
    const prior = readFileSync(resolve(root, "supabase/migrations/20261215111800_quality_gates_follow_root_cause.sql"), "utf8");
    query(prior);
    expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("75");
    query(sql);
    expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("49");
    query("UPDATE quality_actions SET labels=ARRAY['Foreign Body']");
    expect(query("SELECT score_final FROM v_leader_weekly_scorecard")).toBe("75");
  });

  it("does not waive the safety ceiling or remove later columns/dependent rankings", () => {
    query("UPDATE leader_weekly_scorecard SET lost_time_injuries=1");
    expect(query("SELECT score_final, punctuality FROM v_leader_weekly_scorecard")).toBe("49|0.98");
    expect(query("SELECT score_final FROM ranking_fixture")).toBe("49");
    query(sql); // The patch is safe to apply again.
    expect(query("SELECT score_final FROM ranking_fixture")).toBe("49");
  });

  it("the manual apply package contains this exact migration", () => {
    const paste = readFileSync(resolve(root, "docs/apply-passo-3/APLICAR-169-foreign-body-sem-teto.sql"), "utf8");
    const all = readFileSync(resolve(root, "docs/apply-passo-3/APPLY-ALL-IN-ORDER.sql"), "utf8");
    expect(paste).toContain(sql);
    expect(all).toContain(sql);
    expect(sql).not.toMatch(/\b(?:UPDATE|DELETE FROM|INSERT INTO)\b/);
  });
});