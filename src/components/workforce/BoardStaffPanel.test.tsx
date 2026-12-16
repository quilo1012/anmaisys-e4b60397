import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BoardStaffPanel } from "./BoardStaffPanel";

vi.mock("@/hooks/useWorkforce", () => ({
  useEmployees: () => ({ data: [
    { id: "ana", full_name: "Ana", active: true, started_on: "2026-12-02", left_on: null, shift_group: "Day", department: "Production" },
    { id: "bruno", full_name: "Bruno", active: false, started_on: "2026-01-01", left_on: "2026-12-04", shift_group: "Night", department: "Packing" },
  ], refetch: vi.fn() }),
  useShiftHistory: () => ({ data: [], refetch: vi.fn() }),
}));
afterEach(cleanup);
const unfold = () => { const b = screen.getByRole("button", { name: /Staff by shift/ }); if (b.getAttribute("aria-expanded") !== "true") fireEvent.click(b); };
const openTab = (name: string) => { unfold(); fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false }); };
describe("Staff views on Board", () => {
  it("is folded until somebody opens it, showing only the register total", () => {
    window.localStorage.removeItem("board.staff-panel.open");
    render(<BoardStaffPanel today="2026-12-04" />);
    const toggle = screen.getByRole("button", { name: /Staff by shift/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("on the register");
    expect(screen.queryByRole("tab", { name: "Monthly staff report" })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("tab", { name: "Monthly staff report" })).toBeInTheDocument();
    expect(window.localStorage.getItem("board.staff-panel.open")).toBe("1");
  });
  it("opens a starter's recorded dates within Board without navigating to Employee", () => {
    render(<BoardStaffPanel today="2026-12-04" />);
    openTab("Starters & leavers");
    fireEvent.click(screen.getByRole("button", { name: "New starter: Ana" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("2026-12-02")).toBeInTheDocument();
    expect(within(dialog).getByText("Day")).toBeInTheDocument();
  });
  it("changes the report month and recalculates the admissions and leavers", () => {
    render(<BoardStaffPanel today="2026-12-04" />);
    openTab("Monthly staff report");
    const tables = screen.getAllByRole("table");
    const total = within(tables[0]).getByRole("row", { name: "All shifts 1 1 1 1" });
    expect(within(total).getAllByRole("cell").slice(1).map((cell) => cell.textContent)).toEqual(["1", "1", "1", "1"]);
    fireEvent.click(screen.getByRole("button", { name: "Next report month" }));
    const januaryTotal = within(screen.getAllByRole("table")[0]).getByRole("row", { name: "All shifts 1 0 0 1" });
    expect(within(januaryTotal).getAllByRole("cell").slice(1).map((cell) => cell.textContent)).toEqual(["1", "0", "0", "1"]);
  });
});