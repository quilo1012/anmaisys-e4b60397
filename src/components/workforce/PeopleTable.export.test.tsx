import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PeopleTable, type PersonRow } from "@/components/workforce/PeopleTable";

const person = (id: string, name: string, shift_group: string | null): PersonRow => ({
  id, full_name: name, email: null, department: "Production", shift_pattern_id: null, employee_ref: null, active: true,
  shift_group, headcount_area_id: null, position: null, manager_id: null, employment_type: "permanent",
  started_on: null, left_on: null, source: "manual", notes: null, current_line_id: null, pattern: null,
} as PersonRow);

const PEOPLE = [
  person("1", "Ana", "Day"),
  person("2", "Bruno", "Night"),
  person("3", "Carla", "Day"),
  person("4", "Diogo", "Weekend"),
  person("5", "Elias", null),
];

/** What the browser was handed, as text. The download never leaves the test. */
let blobs: Blob[] = [];
const original = {
  create: URL.createObjectURL,
  revoke: URL.revokeObjectURL,
  click: HTMLAnchorElement.prototype.click,
};

beforeEach(() => {
  blobs = [];
  URL.createObjectURL = (b: Blob) => { blobs.push(b); return "blob:test"; };
  URL.revokeObjectURL = () => {};
  // jsdom has no download: clicking the anchor only logs a navigation error.
  HTMLAnchorElement.prototype.click = () => {};
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
  render(<PeopleTable people={PEOPLE} onOpen={() => {}} />);
});

afterEach(() => {
  cleanup();
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
  HTMLAnchorElement.prototype.click = original.click;
});

/** The quoted cells of each line, with the byte-order mark gone. */
async function lines() {
  const text = await read(blobs[0]);
  return text.replace(/^/, "").split("\n").map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "").replace(/""/g, '"')));
}

/** jsdom's Blob has no `text()`; the browser's own reader does the same job. */
function read(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsText(b);
  });
}

describe("Workforce → Employee export by shift", () => {
  it("writes a Summary sheet with each shift's count and one sheet per shift holding exactly those people", async () => {
    fireEvent.click(screen.getByRole("button", { name: /Export by shift/ }));
    await waitFor(() => expect(blobs.length).toBe(1));
    const { default: Excel } = await import("exceljs");
    const wb = new Excel.Workbook();
    await wb.xlsx.load(await new Promise<ArrayBuffer>((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result as ArrayBuffer); fr.readAsArrayBuffer(blobs[0]); }));
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Day", "Night", "Weekend", "No shift set"]);
    const sum = wb.getWorksheet("Summary")!;
    const counts = [5, 6, 7, 8, 9].map((r) => [sum.getCell(r, 1).value, sum.getCell(r, 2).value]);
    expect(counts).toEqual([["Day", 2], ["Night", 1], ["Weekend", 1], ["No shift set", 1], ["All shifts", 5]]);
    const names = (n: string) => { const ws = wb.getWorksheet(n)!; const out: unknown[] = []; for (let r = 5; r <= ws.rowCount; r++) out.push(ws.getCell(r, 1).value); return out; };
    expect(names("Day")).toEqual(["Ana", "Carla"]);
    expect(names("No shift set")).toEqual(["Elias"]);
    expect(wb.getWorksheet("Day")!.getCell(1, 1).value).toBe("Day — 2 employees");
  });

  it("leaves the plain Export CSV as one flat table with no headings", async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Export CSV/ }));
    const rows = await lines();
    expect(rows.filter((r) => r.length === 1 && r[0].includes("—"))).toEqual([]);
    expect(rows.slice(1).map((r) => r[0]).sort()).toEqual(["Ana", "Bruno", "Carla", "Diogo", "Elias"]);
  });
});
