import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EmployeeMovementCalendar } from "./EmployeeMovementCalendar";
import type { PersonRow } from "./PeopleTable";

const person = (id: string, name: string, over: Partial<PersonRow> = {}): PersonRow => ({
  id,
  full_name: name,
  email: null,
  department: "Production",
  shift_pattern_id: null,
  employee_ref: null,
  active: true,
  shift_group: "Day",
  headcount_area_id: null,
  position: null,
  manager_id: null,
  employment_type: "permanent",
  started_on: null,
  left_on: null,
  source: "manual",
  notes: null,
  current_line_id: null,
  pattern: null,
  ...over,
} as PersonRow);

afterEach(cleanup);

describe("Employee starters and leavers calendar screen", () => {
  it("opens the original employee record from a starter and from a leaver", () => {
    const onOpen = vi.fn();
    render(
      <EmployeeMovementCalendar
        initialMonth={new Date(2026, 11, 1)}
        today={new Date(2026, 11, 4)}
        onOpen={onOpen}
        people={[
          person("ana", "Ana Silva", { started_on: "2026-12-02" }),
          person("bruno", "Bruno Costa", { active: false, left_on: "2026-12-04" }),
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "New starter: Ana Silva" }));
    expect(onOpen).toHaveBeenLastCalledWith("ana");
    fireEvent.click(screen.getByRole("button", { name: "Leaver: Bruno Costa" }));
    expect(onOpen).toHaveBeenLastCalledWith("bruno");
  });

  it("moves between months and filters event types without changing the records", async () => {
    Element.prototype.scrollIntoView = () => {};
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.releasePointerCapture = () => {};
    render(
      <EmployeeMovementCalendar
        initialMonth={new Date(2026, 11, 1)}
        today={new Date(2026, 11, 4)}
        onOpen={() => {}}
        people={[
          person("ana", "Ana Silva", { started_on: "2026-12-02" }),
          person("bruno", "Bruno Costa", { active: false, left_on: "2026-12-04" }),
          person("carla", "Carla Dias", { started_on: "2027-01-05" }),
        ]}
      />,
    );
    expect(screen.getAllByText("December 2026")).toHaveLength(3);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Calendar event type" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "New starters only" }));
    expect(screen.queryByRole("button", { name: "Leaver: Bruno Costa" })).toBeNull();
    expect(screen.getByRole("button", { name: "New starter: Ana Silva" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("button", { name: "New starter: Carla Dias" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.queryByRole("button", { name: "New starter: Carla Dias" })).toBeNull();
  });
});
