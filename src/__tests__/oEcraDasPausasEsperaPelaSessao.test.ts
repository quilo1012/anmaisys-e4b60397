import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Root Diagnostics, 21/12/2026 21:44, /dashboard/breaks, admin:
 *   RLS_ERROR — HEAD break_compliance_occurrences → 401
 *
 * `authenticated` tem SELECT e a política de leitura está certa. O pedido saiu sem token:
 * o contador de ocorrências abertas volta a ler a cada 60 s, e uma leitura que calha
 * durante a renovação do token (ou enquanto a sessão é restaurada) vai como `anon`.
 * As leituras do ecrã das pausas esperam pela sessão, como `useHasSession` e `useMyGroups`.
 */
const src = readFileSync(resolve(__dirname, "../pages/dashboard/BreaksPage.tsx"), "utf8");
const hook = src.slice(src.indexOf("function useBreaksData()"), src.indexOf("return { punches, employees, fobs, settings, todayLines, openOccurrences };"));

describe("o ecrã das pausas só lê com sessão", () => {
  it("lê a sessão do AuthContext", () => {
    expect(hook).toMatch(/const \{ session \} = useAuth\(\);/);
    expect(hook).toMatch(/const hasSession = !!session;/);
  });

  it("cada leitura tem o portão da sessão, incluindo o contador de 60 s", () => {
    const queries = hook.split("useQuery({").slice(1);
    expect(queries.length).toBeGreaterThanOrEqual(7);
    for (const q of queries) expect(q.slice(0, 200)).toMatch(/enabled:\s*hasSession/);
    const counter = queries.find((q) => q.includes("break_compliance_occurrences"));
    expect(counter).toBeDefined();
    expect(counter!).toMatch(/enabled:\s*hasSession/);
  });
});
