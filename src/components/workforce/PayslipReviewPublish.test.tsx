import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const env = vi.hoisted(() => ({ rpc: vi.fn(), header: vi.fn(), token: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: env.rpc } }));
vi.mock("@/lib/authenticatedRpc", () => ({ liveAccessToken: env.token }));
import { PayslipReviewPublish } from "./PayslipReviewPublish";
const period = { id: "oct", name: "October", start_date: "2026-10-12", end_date: "2026-11-08" };
function setup(today = "2026-11-09") {
  return render(<QueryClientProvider client={new QueryClient()}><PayslipReviewPublish period={period} employeeIds={["e1", "e1", "e2"]} today={today} /></QueryClientProvider>);
}
beforeEach(() => {
  vi.clearAllMocks();
  env.token.mockResolvedValue("test-token");
  env.header.mockResolvedValue({ data: { sent: 2, already_notified: 0, unavailable: 0 }, error: null });
  env.rpc.mockReturnValue({ setHeader: env.header });
});
describe("publish payslip review", () => {
  it("sends only after confirmation with the selected employees and pinned session", async () => {
    setup();
    expect(env.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ready for review" }));
    expect(env.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Publish & notify" }));
    await waitFor(() => expect(env.rpc).toHaveBeenCalledWith("publish_payslip_reviews", { p_period_id: "oct", p_employee_ids: ["e1", "e2"] }));
    expect(env.header).toHaveBeenCalledWith("Authorization", "Bearer test-token");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("cannot publish a period that is still running", () => {
    setup("2026-11-08");
    expect(screen.getByRole("button", { name: "Ready for review" })).toBeDisabled();
  });
  it("keeps confirmation open when the database rejects publication", async () => {
    env.header.mockResolvedValue({ data: null, error: { message: "Not authorized" } });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Ready for review" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish & notify" }));
    await waitFor(() => expect(env.header).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
