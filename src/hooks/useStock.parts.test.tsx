import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asked: string[][] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let ids: string[] = [];
      const builder = {
        select: () => builder,
        in: (_column: string, chunk: string[]) => {
          ids = chunk;
          asked.push(chunk);
          return builder;
        },
        order: () => builder,
        range: async (from: number, to: number) => ({
          data: ids
            .map((work_order_id) => ({ id: `part-${work_order_id}`, work_order_id, quantity: 2 }))
            .slice(from, to + 1),
          error: null,
        }),
      };
      return builder;
    },
  },
}));

import { usePartsCountByWOs } from "./useStock";

beforeEach(() => {
  asked.length = 0;
});

describe("usePartsCountByWOs", () => {
  it("splits a factory-sized order list and preserves every quantity", async () => {
    const ids = Array.from({ length: 161 }, (_, index) => `wo-${index}`);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => usePartsCountByWOs([...ids, ids[0]]), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(asked.map((chunk) => chunk.length)).toEqual([80, 80, 1]);
    expect(Object.keys(result.current.data ?? {})).toHaveLength(161);
    expect(result.current.data?.["wo-0"]).toBe(2);
    expect(result.current.data?.["wo-160"]).toBe(2);
  });
});
