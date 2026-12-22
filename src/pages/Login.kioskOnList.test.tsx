/**
 * The FOB kiosk on the Sign in list of tablets (BLOCO 201, owner 22/12/2026): listed and
 * picked like a line tablet, but said for what it is, a kiosk with no line.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ session: null, role: null, loading: false, silentReLoginInFlight: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {}, rpc: vi.fn() } }));
vi.mock("@/hooks/useOperatorAccounts", () => ({
  usePublicTabletAccounts: () => ({
    isLoading: false,
    data: [
      { id: "l1", label: "Capsules Line", line_ids: ["x"], line_names: ["Tablet Line"], kind: "line" },
      { id: "k1", label: "Kiosk Reception", line_ids: [], line_names: [], kind: "kiosk" },
      { id: "l0", label: "Old post", line_ids: [], line_names: [] },
    ],
  }),
}));
vi.mock("@/hooks/useLoginBranding", () => ({ useLoginBranding: () => ({ data: null }) }));
vi.mock("@/hooks/useSignupInvite", () => ({ useSignupInviteCode: () => null }));
vi.mock("@/hooks/useAuditLogs", () => ({ logAuditEvent: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/SiteBannerImages", () => ({ SiteBannerImages: () => null }));

import Login from "@/pages/Login";

function open() {
  render(<MemoryRouter initialEntries={["/login"]}><Login /></MemoryRouter>);
  const field = screen.getByRole("combobox");
  fireEvent.focus(field);
  fireEvent.click(field);
  return field;
}

describe("the kiosk on the tablet list", () => {
  it("is listed with the lines, as a kiosk, not as a post with no line", () => {
    open();
    const list = screen.getByRole("listbox", { name: "Tablets" });
    const kiosk = within(list).getByText("Kiosk Reception").closest("button")!;
    expect(kiosk.textContent).toMatch(/Clock in and breaks kiosk/);
    expect(kiosk.textContent).not.toMatch(/No line assigned/);
    // A line keeps its line; an old row with no kind still reads as a line.
    expect(within(list).getByText("Capsules Line").closest("button")!.textContent).toMatch(/Tablet Line/);
    expect(within(list).getByText("Old post").closest("button")!.textContent).toMatch(/No line assigned/);
  });

  it("picking it says kiosk access, not operator access", () => {
    open();
    fireEvent.click(within(screen.getByRole("listbox", { name: "Tablets" })).getByText("Kiosk Reception"));
    const status = document.getElementById("identifier-status")!;
    expect(status.textContent).toBe("Kiosk access for clock in and breaks");
  });
});
