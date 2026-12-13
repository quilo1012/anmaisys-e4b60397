import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Until December 2026 "Sync from SharePoint" read the week in the browser, DELETED the
 * week's rows for the lines it returned and upserted them again. When the reader answered
 * with a partial week, figures vanished; when it answered nothing, the board kept stale
 * ones and still said "Synced". The server now does the sync (rag-sharepoint-sync v28,
 * protocol 2) in one audited transaction that never deletes.
 *
 * These checks keep the browser from growing that write path back.
 */

const ROOT = join(__dirname, "..");
const files: string[] = [];
(function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) && !p.includes("__tests__")) files.push(p);
  }
})(ROOT);
/** Code only: a comment may describe the old behaviour without doing it. */
const code = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const src = files.map((p) => ({ path: relative(ROOT, p), text: code(readFileSync(p, "utf8")) }));

describe("the browser never rebuilds a SharePoint week", () => {
  it("no screen deletes RAG weekly rows", () => {
    const offenders = src.filter(({ text }) =>
      /from\(\s*["']rag_weekly_entries["']\s*\)(?:(?!from\()[\s\S]){0,400}?\.delete\(/.test(text));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it("no screen marks a value as coming from SharePoint (only the server sync may)", () => {
    const offenders = src.filter(({ text }) => /(actual_source|plan_source)\s*:[^,\n]*["']sharepoint["']/.test(text));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it("only the sync client reads or syncs a week through rag-sharepoint-sync, always with protocol 2", () => {
    const callers = src.filter(({ text }) => /["']rag-sharepoint-sync["']/.test(text)).map((f) => f.path).sort();
    expect(callers).toEqual([
      "components/rag/RagApiAddressDialog.tsx",
      "components/rag/RagSyncHealthBadge.tsx",
      "lib/ragSharePointSync.ts",
    ]);
    for (const f of src.filter((x) => x.path.startsWith("components/rag/Rag") && /rag-sharepoint-sync/.test(x.text))) {
      // the health checks only ever ask for health
      expect(/mode:\s*["'](week|sync)["']/.test(f.text)).toBe(false);
    }
    const client = src.find((x) => x.path === "lib/ragSharePointSync.ts")!.text;
    const asks = [...client.matchAll(/\{\s*mode:\s*["'](week|sync)["'][^}]*\}/g)].map((m) => m[0]);
    expect(asks.length).toBe(2);
    for (const a of asks) expect(a).toMatch(/protocol:\s*RAG_SYNC_PROTOCOL/);
  });
});
