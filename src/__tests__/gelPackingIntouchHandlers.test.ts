import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transpileModule, ModuleKind, ScriptTarget } from "typescript";
import { describe, expect, it, vi } from "vitest";
import { intouchMappingsForLines, isManualOnlyIntouchLine } from "../../supabase/functions/_shared/intouchLinePolicy";

/** Execute the real handlers against an isolated client; no production credentials or calls. */
function handlerFor(name: string) {
  const fetch = vi.fn(() => { throw new Error("Unexpected iTouch request for manual packing"); });
  const writes: string[] = [];
  const maps = ["Gel Packing", "GEL Line"].map((name, i) => ({
    intouch_machine_id: `test-gel-${i}`, intouch_machine_name: name,
    machine_name: "Gel Machine", line_id: "packing", active: true,
  }));
  const db: Record<string, any[]> = {
    lines: [{ id: "packing", name: "Gel Packing" }], intouch_machine_map: maps,
    user_roles: [{ role: "admin" }],
    system_settings: [{ intouch_sync_enabled: true, intouch_auto_wo_enabled: true }],
  };
  const client = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "test-admin" } }, error: null }) },
    from: (table: string) => {
      let single = false;
      const chain: any = {};
      for (const method of ["select", "eq", "not", "order", "limit", "gt", "in", "range"]) chain[method] = () => chain;
      for (const method of ["insert", "update", "upsert"]) chain[method] = () => { writes.push(table); return chain; };
      for (const method of ["maybeSingle", "single"]) chain[method] = () => { single = true; return chain; };
      chain.then = (resolve: any, reject: any) => Promise.resolve({ data: single ? db[table]?.[0] ?? null : db[table] ?? [], error: null }).then(resolve, reject);
      return chain;
    },
    rpc: async () => ({ data: true, error: null }),
  };
  const z: any = new Proxy({}, { get: (_target, method) => method === "safeParse"
    ? (data: any) => ({ success: true, data }) : () => z });
  let handler!: (request: Request) => Promise<Response>;
  const source = readFileSync(`supabase/functions/${name}/index.ts`, "utf8")
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "");
  const code = transpileModule(source, { compilerOptions: { module: ModuleKind.None, target: ScriptTarget.ES2022 } }).outputText;
  const env: Record<string, string> = {
    SUPABASE_URL: "https://test.invalid", SUPABASE_ANON_KEY: "test-only", SUPABASE_SERVICE_ROLE_KEY: "test-only",
    INTOUCH_API_URL: "https://intouch.test.invalid", INTOUCH_API_TOKEN: "test-only",
    CRON_SECRET: "test-cron", CRON_TRIGGER_TOKEN: "test-cron", CRON_POLL_KEY: "test-cron",
  };
  runInNewContext(code, {
    Deno: { env: { get: (key: string) => env[key] }, serve: (fn: typeof handler) => { handler = fn; } },
    createClient: () => client, corsHeaders: {}, z, intouchMappingsForLines, isManualOnlyIntouchLine,
    tryStartPoll: async () => ({ run: true, guarded: true }), finishPoll: async () => {},
    fetch, Request, Response, Headers, URL, AbortController, setTimeout, clearTimeout, console,
  });
  return { handler, fetch, writes };
}

describe("real iTouch handler boundaries for Gel Packing", () => {
  it.each(["intouch-list-scheduled-jobs", "intouch-poll", "intouch-sync-production"])("%s never requests iTouch or writes packing production even with active mappings", async name => {
    const { handler, fetch, writes } = handlerFor(name);
    const response = await handler(new Request("https://test.invalid", {
      method: "POST", headers: { "x-cron-secret": "test-cron" },
      body: JSON.stringify({ session_date: "2026-12-15", shift: "DAY" }),
    }));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.error).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    expect(writes.filter(table => table !== "intouch_sync_runs")).toEqual([]);
  });
  it("refuses importing tablet packing jobs to iTouch", async () => {
    const { handler, fetch, writes } = handlerFor("intouch-job-import");
    const response = await handler(new Request("https://test.invalid", {
      method: "POST", headers: { Authorization: "Bearer test-only" },
      body: JSON.stringify({ session_date: "2026-12-15", shift: "DAY", line: "Gel Packing", items: [{ code: "BERBERINE", qty: 500 }] }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("Gel Packing has no iTouch");
    expect(fetch).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });
});