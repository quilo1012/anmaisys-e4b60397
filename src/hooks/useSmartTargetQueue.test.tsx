import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSmartTargetQueue } from "./useSmartTargetQueue";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/lib/invokeFunction", () => ({ invokeFunction: invoke }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({
  order: async () => ({ error: null, data: [
    { line: "Gel Packing", seq: 1, sku: "BERBERINE", fetched_at: "2026-10-01T05:30:00Z" },
    { line: "Line 4", seq: 1, sku: "CRE250", fetched_at: "2026-10-01T05:30:00Z" },
  ] }),
}) }) }) }) } }));
describe("saved queue snapshots", () => {
  it("hides historical Gel Packing queue/codes without rewriting the snapshot or affecting Line 4", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    const { result } = renderHook(() => useSmartTargetQueue("2026-10-01", "DAY"), { wrapper });
    await waitFor(() => expect(result.current.state?.kind).toBe("saved"));
    expect(result.current.rows.map(r => r.sku)).toEqual(["CRE250"]);
    expect(invoke).not.toHaveBeenCalled();
  });
});