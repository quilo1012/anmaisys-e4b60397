/**
 * The printed list of who has which kiosk code: name, TimeMoto user ID, FOB number.
 * Reads what the FOBs tab already holds; it never writes anything.
 */
export type CodePerson = { id: string; full_name: string; department: string | null };
export type CodeFob = { employee_id: string; fob_number: string; active: boolean };
export type CodeRow = { id: string; name: string; userId: string; fob: string };

export const ALL_DEPARTMENTS = "__all__";
export const NO_DEPARTMENT = "__none__";

const key = (d: string | null | undefined) => (d ?? "").trim().toLowerCase();

/** Each department once, whatever its capitals, by name; people with none come last. */
export function departmentsOf(people: CodePerson[]): { value: string; label: string; count: number }[] {
  const found = new Map<string, { value: string; label: string; count: number }>();
  for (const p of people) {
    const k = key(p.department);
    const value = k || NO_DEPARTMENT;
    const row = found.get(value) ?? { value, label: k ? p.department!.trim() : "No department", count: 0 };
    row.count++;
    found.set(value, row);
  }
  return [...found.values()].sort((a, b) =>
    Number(a.value === NO_DEPARTMENT) - Number(b.value === NO_DEPARTMENT) || a.label.localeCompare(b.label));
}

/** One row per person of the department, by name. Only a live FOB is printed. */
export function codeRows(people: CodePerson[], fobs: CodeFob[], userIds: Map<string, string>, department: string): CodeRow[] {
  const live = new Map<string, string>();
  for (const f of fobs) if (f.active && !live.has(f.employee_id)) live.set(f.employee_id, f.fob_number);
  return people
    .filter((p) => department === ALL_DEPARTMENTS || (key(p.department) || NO_DEPARTMENT) === department)
    .map((p) => ({ id: p.id, name: p.full_name, userId: userIds.get(p.id) ?? "", fob: live.get(p.id) ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The sheet itself. Text goes in through textContent, so a name can never be markup. */
export function codesSheet(heading: string, rows: CodeRow[]): HTMLElement {
  const root = document.createElement("div");
  const h = document.createElement("h1");
  h.textContent = `${heading} (${rows.length})`;
  const table = document.createElement("table");
  const line = (tag: "th" | "td", cells: string[]) => {
    const tr = document.createElement("tr");
    for (const c of cells) {
      const cell = document.createElement(tag);
      cell.textContent = c;
      tr.appendChild(cell);
    }
    return tr;
  };
  // The print document has no page margin of its own. The head and foot repeat on every
  // page, so a blank row in each keeps the table off the paper's edge from page 2 on.
  const gap = () => {
    const tr = document.createElement("tr");
    tr.className = "page-gap";
    const cell = document.createElement("td");
    cell.colSpan = 3;
    tr.appendChild(cell);
    return tr;
  };
  table.createTHead().append(gap(), line("th", ["Employee", "User ID", "FOB number"]));
  table.createTFoot().appendChild(gap());
  const body = table.createTBody();
  for (const r of rows) body.appendChild(line("td", [r.name, r.userId || "—", r.fob || "—"]));
  root.append(h, table);
  return root;
}

export const CODES_SHEET_CSS = `
  h1 { font-size: 14pt; font-weight: 700; margin: 0; }
  th, td { border: 1px solid #999; padding: 1.5mm 2.5mm; text-align: left; font-size: 10pt; }
  th { background: #eee; font-weight: 700; }
  th:nth-child(n+2), td:nth-child(n+2) { width: 25%; font-variant-numeric: tabular-nums; }
  tfoot { display: table-footer-group; }
  .page-gap td { border: 0; padding: 0; height: 10mm; }
`;
