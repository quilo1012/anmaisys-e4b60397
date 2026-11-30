import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as batchReview from "@/lib/batchReview";
import { useBatchFillStandards } from "./useBatchFillStandards";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), hours: { dayStart: 6, dayEnd: 18 } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/fetchAllRows", () => ({ fetchAllRows: mocks.fetch }));
vi.mock("@/hooks/useShiftHours", () => ({ useShiftHours: () => ({ hours: mocks.hours, isLoading: false }) }));

const item = { actual_qty: 300, batch_code: "B1", started_at: "2026-11-26T06:30:00Z", finished_at: "2026-11-26T07:30:00Z", sku_products: { code: "CW2C", name: "2KG" }, production_sessions: { line: "Line 6", session_date: "2026-11-26" } };
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  vi.restoreAllMocks(); mocks.fetch.mockReset(); mocks.hours = { dayStart: 6, dayEnd: 18 };
  mocks.fetch.mockResolvedValueOnce([item]).mockResolvedValueOnce([{ line: "Line 6", occurred_date: "2026-11-26", started_at: "2026-11-26T06:40:00Z", ended_at: "2026-11-26T06:50:00Z", duration_minutes: 10 }]);
});

describe("shared query-time batch review", () => {
  it("shares production reads and reviewed results across concurrent cards and later mounts", async () => {
    const review = vi.spyOn(batchReview, "reviewBatches");
    const shifts = vi.spyOn(batchReview, "shiftStandards");
    const { client, wrapper } = setup();
    const first = renderHook(() => useBatchFillStandards(), { wrapper });
    const second = renderHook(() => useBatchFillStandards(), { wrapper });
    await waitFor(() => expect(first.result.current.data?.reviews[0].secondsPerUnit).toBe(10));
    await waitFor(() => expect(second.result.current.data?.reviews).toBe(first.result.current.data?.reviews));
    const third = renderHook(() => useBatchFillStandards(), { wrapper });
    await waitFor(() => expect(third.result.current.data?.shifts).toBe(first.result.current.data?.shifts));
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(review).toHaveBeenCalledTimes(1);
    expect(shifts).toHaveBeenCalledTimes(1);
    expect(first.result.current.data?.reviews[0].runMinutes).toBe(50);
    first.unmount(); second.unmount(); third.unmount(); client.clear();
  });

  it("reclassifies configured shifts without rereading batches or recomputing downtime", async () => {
    const review = vi.spyOn(batchReview, "reviewBatches");
    const { client, wrapper } = setup();
    const hook = renderHook(() => useBatchFillStandards(), { wrapper });
    await waitFor(() => expect(hook.result.current.data?.reviews[0].shift).toBe("Day"));
    mocks.hours = { dayStart: 7, dayEnd: 19 };
    hook.rerender();
    await waitFor(() => expect(hook.result.current.data?.reviews[0].shift).toBe("Night"));
    expect(hook.result.current.data?.reviews[0].runMinutes).toBe(50);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(review).toHaveBeenCalledTimes(1);
    hook.unmount(); client.clear();
  });

  it("explicit refresh fetches new production and replaces cached reviews", async () => {
    const { client, wrapper } = setup();
    const hook = renderHook(() => useBatchFillStandards(), { wrapper });
    await waitFor(() => expect(hook.result.current.data?.reviews[0].secondsPerUnit).toBe(10));
    mocks.fetch.mockResolvedValueOnce([{ ...item, actual_qty: 600 }]).mockResolvedValueOnce([]);
    await act(async () => { await hook.result.current.refetch(); });
    await waitFor(() => expect(hook.result.current.data?.reviews[0].secondsPerUnit).toBe(6));
    expect(mocks.fetch).toHaveBeenCalledTimes(4);
    hook.unmount(); client.clear();
  });
});