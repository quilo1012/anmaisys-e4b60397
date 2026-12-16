import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { workOrdersPollMs } from "@/hooks/useWorkOrders";

/**
 * 16/12/2026: the project used 8.8 GB of egress in 20 days, 86 % of it PostgREST. Two
 * work-order lists of ~400 KB each re-read every 30 s were most of it, and a probe of the
 * REST root that always answered 401 was a tenth of all requests. These hold the fixes.
 */
describe("work-order lists poll by what they cost", () => {
  it("keeps 30 s for lists of live orders only", () => {
    expect(workOrdersPollMs({ statusIn: ["open", "received", "arrived", "in_progress"] })).toBe(30_000);
    expect(workOrdersPollMs({ statusIn: ["open"] })).toBe(30_000);
  });

  it("slows the heavy lists to five minutes (realtime still refetches on any change)", () => {
    expect(workOrdersPollMs()).toBe(300_000);
    expect(workOrdersPollMs({})).toBe(300_000);
    expect(workOrdersPollMs({ statusIn: [] })).toBe(300_000);
    expect(workOrdersPollMs({ statusIn: ["completed", "closed", "finished"] })).toBe(300_000);
    expect(workOrdersPollMs({ statusIn: ["open", "finished"] })).toBe(300_000);
  });
});

describe("the reachability probe asks something that answers 200", () => {
  const src = readFileSync("src/hooks/useOfflineQueue.ts", "utf8");
  it("asks the auth health check, not the REST root", () => {
    expect(src).toContain("/auth/v1/health");
    expect(src).not.toMatch(/fetch\(`\$\{base\}\/rest\/v1\/`/);
  });
});
