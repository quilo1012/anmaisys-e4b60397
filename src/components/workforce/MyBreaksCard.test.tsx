import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MyBreaksCard } from "./MyBreaksCard";

/** My breaks, laid out again (20/12/2026): status, used, allowance, remaining, breaks. */
const answer = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async () => ({ data: answer.value, error: null }) },
}));

const base = { employee_id: "e1", state: "off", since: null, allowance_min: 75, used_min: 0, breaks: 0, shift_start: "2026-12-20T06:00:00Z", has_rota: true };
const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MyBreaksCard /></QueryClientProvider>,
);
const figure = (label: string) => within(screen.getByText(label).parentElement!).getAllByRole("definition")[0].textContent;

describe("My breaks", () => {
  beforeEach(() => { answer.value = null; });

  it("nothing taken: not on a break, 0 used of 75, 75 remaining", async () => {
    answer.value = base;
    show();
    expect(await screen.findByTestId("my-breaks-status")).toHaveTextContent("Not on a break");
    expect(figure("Used")).toBe("0 min");
    expect(figure("Allowance")).toBe("75 min");
    expect(figure("Remaining")).toBe("75 min");
    expect(screen.getByTestId("my-breaks-count")).toHaveTextContent("0 breaks this shift · extra time 0 of 15 min");
    expect(screen.getByTestId("my-breaks-shift")).toHaveTextContent("Counting this shift from 06:00.");
  });

  it("past the allowance, the extra time earned by the breaks is used before over", async () => {
    answer.value = { ...base, used_min: 80, breaks: 3 };
    show();
    await screen.findByTestId("my-breaks-status");
    expect(figure("Remaining")).toBe("0 min");
    expect(screen.getByText("10 min extra time left")).toBeInTheDocument();
  });

  it("past both: over by the minutes past the allowance and the extra time", async () => {
    answer.value = { ...base, used_min: 95, breaks: 3 };
    show();
    await screen.findByTestId("my-breaks-status");
    expect(screen.getByText("Over by 5 min")).toBeInTheDocument();
  });

  it("with no rota on the record, it says which allowance is used", async () => {
    answer.value = { ...base, allowance_min: 60, has_rota: false };
    show();
    expect(await screen.findByTestId("my-breaks-shift")).toHaveTextContent("No shift times on your record yet");
  });

  it("says nothing for a login with no employee record", async () => {
    show();
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByTestId("my-breaks-card")).toBeNull();
  });
});
