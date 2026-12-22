/**
 * The employee portal's home screen (20/12/2026): where an employee login lands, with the
 * next shift, overtime waiting, breaks and messages — each from the session's own reads.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { MyAttendanceData } from "@/lib/myAttendance";
import { greetingFor, nextWorkingShift } from "@/lib/employeeHome";
import { roleDashMap } from "@/lib/permissions";
import { navItems, navItemShows } from "@/components/DashboardLayout";

const env = vi.hoisted(() => ({
  attendance: vi.fn(),
  me: vi.fn(),
  shared: vi.fn(() => false),
  requests: vi.fn(() => ({ data: [], isPending: false })),
  responses: vi.fn(() => ({ data: [] })),
}));
vi.mock("@/components/DashboardLayout", async (orig) => ({
  ...(await orig<typeof import("@/components/DashboardLayout")>()),
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/workforce/MyBreaksCard", () => ({ MyBreaksCard: () => <div data-testid="breaks" /> }));
vi.mock("@/components/employee/MyLeaveRequestsCard", () => ({ MyLeaveRequestsCard: () => <div data-testid="my-leave" /> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u-1" }, profile: { name: "Ana Silva" } }) }));
vi.mock("@/hooks/useMyAttendance", () => ({ useMyAttendance: env.attendance }));
vi.mock("@/hooks/useOvertimeRequests", () => ({
  useMyEmployee: env.me,
  useMyUpcomingOvertime: env.requests,
  useOvertimeResponses: env.responses,
  useMyOvertimeClashes: () => ({ data: new Map() }),
}));
vi.mock("@/lib/sharedTabletSession", () => ({ isSharedTabletSession: env.shared }));
vi.mock("@/lib/operationalShift", () => ({ currentShift: () => ({ operationalDate: "2026-10-20" }) }));

import EmployeeHomePage from "@/pages/dashboard/EmployeeHomePage";

const ME = { id: "e-1", full_name: "Ana Silva", department: "Production", shift_group: "Day" };
const DATA = {
  me: { ...ME, employee_ref: "E045", position: null, started_on: null },
  pattern: null, clocks: [], clocked_to: null, clocks_imported_at: null,
  marks: [], holiday_marks: [], requests: [], payroll: [], periods: [],
  board: [{ on_date: "2026-10-21", shift: "Day", status: "assigned", half_day: null, area: "Gel Line", area_kind: "production", is_leader: false }],
} as unknown as MyAttendanceData;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><EmployeeHomePage /></MemoryRouter></QueryClientProvider>);
}

describe("Employee home", () => {
  beforeEach(() => {
    env.shared.mockReturnValue(false);
    env.me.mockReturnValue({ data: ME, isPending: false, isError: false });
    env.attendance.mockReturnValue({ data: { state: "ready", data: DATA }, isPending: false, isError: false });
    env.requests.mockReturnValue({ data: [], isPending: false });
    env.responses.mockReturnValue({ data: [] });
  });

  it("is where an employee lands after signing in", () => {
    expect(roleDashMap.employee).toBe("/dashboard/my-home");
  });

  it("greets by name and crew, and shows the next shift", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/, Ana$/);
    expect(screen.getByText(/Day crew/)).toBeInTheDocument();
    expect(screen.getByTestId("home-next-shift")).toHaveTextContent("Day shift");
    // My Breaks is off on the employee login while it is tested (EMPLOYEE_FEATURES.myBreaks).
    expect(screen.queryByTestId("breaks")).toBeNull();
  });

  it("counts the overtime waiting for an answer, and not one already answered", () => {
    const ask = (id: string) => ({ id, on_date: "2099-01-01", starts_at: "06:00", ends_at: "14:00", status: "open", department: null, shift_group: null });
    env.requests.mockReturnValue({ data: [ask("a1"), ask("a2")], isPending: false });
    env.responses.mockReturnValue({ data: [{ id: "r1", request_id: "a2", employee_id: "e-1", decision: null, answer: "yes" }] });
    renderPage();
    expect(screen.getByTestId("home-overtime-waiting")).toHaveTextContent("1 waiting for your answer");
  });

  it("links to every own screen, My Badge included, and not to My Breaks while it is off", () => {
    renderPage();
    const links = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const to of ["/dashboard/my-attendance", "/dashboard/my-overtime", "/dashboard/my-break-badge", "/dashboard/communication"]) {
      expect(links).toContain(to);
    }
    expect(links).not.toContain("/dashboard/my-breaks");
  });

  // Built, kept, and hidden from the employee login until the owner turns it on (22/12/2026).
  it("does not show the ask-for-leave card while askForLeave is off", () => {
    renderPage();
    expect(screen.queryByTestId("my-leave")).not.toBeInTheDocument();
  });

  it("shows the holiday left against the pattern's allowance", () => {
    env.attendance.mockReturnValue({
      data: { state: "ready", data: { ...DATA, pattern: { name: "4 on 4 off", days: [], annual_leave_days: 20 }, holiday_marks: [] } },
      isPending: false, isError: false,
    });
    renderPage();
    expect(screen.getByTestId("home-holiday")).toHaveTextContent("20 days left");
  });

  it("says the allowance is missing rather than inventing one", () => {
    renderPage();
    expect(screen.getByTestId("home-holiday")).toHaveTextContent("Your allowance is not on file yet");
  });

  it("asks an unlinked account to link its badge, and shows nobody's figures on a shared tablet", () => {
    env.me.mockReturnValue({ data: null, isPending: false, isError: false });
    const { unmount } = renderPage();
    expect(screen.getByTestId("home-not-linked")).toBeInTheDocument();
    expect(screen.queryByTestId("home-next-shift")).toBeNull();
    unmount();
    env.shared.mockReturnValue(true);
    env.me.mockReturnValue({ data: ME, isPending: false, isError: false });
    renderPage();
    expect(screen.getByText(/signed in for the line/i)).toBeInTheDocument();
    expect(screen.queryByTestId("home-next-shift")).toBeNull();
    expect(screen.queryByTestId("breaks")).toBeNull();
  });
});

describe("Employee menu", () => {
  it("shows Home and My Badge, and keeps My Breaks off on every device", () => {
    for (const device of ["desktop", "tablet", "mobile"] as const) {
      const shown = navItems.filter((i) => navItemShows(i, "employee", device)).map((i) => i.url);
      expect(shown, device).toContain("/dashboard/my-home");
      expect(shown, device).not.toContain("/dashboard/my-breaks");
      expect(shown, device).toContain("/dashboard/my-break-badge");
    }
  });

  it("gives Home to the employee login only", () => {
    for (const url of ["/dashboard/my-home"]) {
      expect(navItems.find((i) => i.url === url)?.roles).toEqual(["employee"]);
    }
  });
});

describe("employee home helpers", () => {
  it("greets by the London clock", () => {
    expect(greetingFor(new Date("2026-12-20T08:00:00Z"))).toBe("Good morning");
    expect(greetingFor(new Date("2026-12-20T14:00:00Z"))).toBe("Good afternoon");
    expect(greetingFor(new Date("2026-12-20T20:00:00Z"))).toBe("Good evening");
  });

  it("skips holidays and sickness when picking the next shift", () => {
    const s = (date: string, kind: "holiday" | "scheduled") => ({ date, shift: "Day", hours: null, kind, area: null, leader: false });
    expect(nextWorkingShift([s("2026-10-20", "holiday"), s("2026-10-21", "scheduled")])?.date).toBe("2026-10-21");
    expect(nextWorkingShift([s("2026-10-20", "holiday")])).toBeNull();
  });
});
