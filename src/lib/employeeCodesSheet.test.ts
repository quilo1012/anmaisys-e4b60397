import { describe, expect, it } from "vitest";
import { ALL_DEPARTMENTS, NO_DEPARTMENT, codeRows, codesSheet, departmentsOf } from "./employeeCodesSheet";

const people = [
  { id: "b", full_name: "Bruna", department: "Production" },
  { id: "a", full_name: "Ana", department: "production " },
  { id: "c", full_name: "Carlos", department: "Lab" },
  { id: "d", full_name: "<b>Dino</b>", department: null },
];
const fobs = [
  { employee_id: "a", fob_number: "111", active: false },
  { employee_id: "a", fob_number: "222", active: true },
  { employee_id: "b", fob_number: "333", active: false },
];
const ids = new Map([["b", "42"]]);

describe("the printed employee codes", () => {
  it("lists each department once, people without one last", () => {
    expect(departmentsOf(people).map((d) => [d.value, d.count])).toEqual([["lab", 1], ["production", 2], [NO_DEPARTMENT, 1]]);
  });
  it("prints only the chosen department, by name, with the live FOB only", () => {
    expect(codeRows(people, fobs, ids, "production")).toEqual([
      { id: "a", name: "Ana", userId: "", fob: "222" },
      { id: "b", name: "Bruna", userId: "42", fob: "" },
    ]);
    expect(codeRows(people, fobs, ids, ALL_DEPARTMENTS)).toHaveLength(4);
  });
  it("has three columns, a dash for what is missing, and never treats a name as markup", () => {
    const el = codesSheet("Employee codes", codeRows(people, fobs, ids, NO_DEPARTMENT));
    expect([...el.querySelectorAll("th")].map((x) => x.textContent)).toEqual(["Employee", "User ID", "FOB number"]);
    expect([...el.querySelectorAll("tbody td")].map((x) => x.textContent)).toEqual(["<b>Dino</b>", "—", "—"]);
  });
});
