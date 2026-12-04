import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  it("writes one list per shift, each saying how many it holds", async () => {
    fireEvent.click(screen.getByRole("button", { name: /Export by shift/ }));
    const rows = await lines();
    const titles = rows.filter((r) => r.length === 1 && r[0].includes("—"));
    expect(titles.map((r) => r[0])).toEqual([
      "Day — 2 employees",
      "Night — 1 employee",
      "Weekend — 1 employee",
      "No shift set — 1 employee",
      "All shifts — 5 employees",
    ]);
  });

  it("puts exactly the counted people under each shift's own heading", async () => {
    fireEvent.click(screen.getByRole("button", { name: /Export by shift/ }));
    const rows = await lines();
    const first = rows.findIndex((r) => r[0] === "Name");
    expect(first).toBeGreaterThanOrEqual(0);
    const body = rows.slice(first + 1);
    const groups: { title: string; names: string[] }[] = [];
    for (const r of body) {
      if (r.length === 1) {
        if (r[0]) groups.push({ title: r[0], names: [] });
        continue;
      }
      if (groups.length) groups[groups.length - 1].names.push(r[0]);
    }
    const perShift = groups.filter((g) => !g.title.startsWith("All shifts"));
    expect(perShift.map((g) => [g.title, g.names])).toEqual([
      ["Day — 2 employees", ["Ana", "Carla"]],
      ["Night — 1 employee", ["Bruno"]],
      ["Weekend — 1 employee", ["Diogo"]],
      ["No shift set — 1 employee", ["Elias"]],
    ]);
    // The heading's number is the list's length, not a figure keyed apart from it.
    for (const g of perShift) expect(g.title).toContain(String(g.names.length));
  });

  it("leaves the plain Export CSV as one flat table with no headings", async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Export CSV/ }));
    const rows = await lines();
    expect(rows.filter((r) => r.length === 1 && r[0].includes("—"))).toEqual([]);
    expect(rows.slice(1).map((r) => r[0]).sort()).toEqual(["Ana", "Bruno", "Carla", "Diogo", "Elias"]);
  });
});
