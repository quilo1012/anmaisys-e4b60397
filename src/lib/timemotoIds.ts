/**
 * TimeMoto user IDs typed or pasted on Clock & breaks (BLOCO 188, 19/12/2026).
 *
 * Until somebody has a FOB, their TimeMoto user ID is their kiosk code. The office can
 * type one per person, or paste the TimeMoto user list ("ID  Name", one per line, from
 * the TimeMoto users page or a spreadsheet) and match it to the employees by name.
 * Nothing is guessed: a name that matches nobody, or more than one person, is listed
 * for the office to set by hand.
 */
export interface PersonName { id: string; full_name: string }

/** A name the way two lists can agree on it: no accents, case, dots or extra spaces. */
export function nameKey(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

export const isTimeMotoId = (s: string) => /^[0-9A-Za-z-]{1,20}$/.test(s.trim());

export interface PastedId { line: number; id: string; name: string }
export interface IdMatch { employee_id: string; full_name: string; id: string }

/**
 * Lines like "123 Maria Silva", "123,Maria Silva", "123\tMaria Silva", or the name
 * first ("Maria Silva 123" / "Maria Silva;123"). Header lines and blanks are skipped.
 */
export function parsePastedIds(text: string): { rows: PastedId[]; unreadable: number[] } {
  const rows: PastedId[] = [];
  const unreadable: number[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const parts = line.split(/\s*[\t,;|]\s*/).filter(Boolean);
    let id = "", name = "";
    if (parts.length >= 2) {
      const first = parts[0], last = parts[parts.length - 1];
      if (/^\d+$/.test(first)) { id = first; name = parts.slice(1).join(" "); }
      else if (/^\d+$/.test(last)) { id = last; name = parts.slice(0, -1).join(" "); }
    } else {
      const m = line.match(/^(\d+)\s+(.+)$/) ?? line.match(/^(.+?)\s+(\d+)$/);
      if (m) { if (/^\d+$/.test(m[1])) { id = m[1]; name = m[2]; } else { name = m[1]; id = m[2]; } }
    }
    if (!id || !name || !isTimeMotoId(id)) { if (!/^(id|user|name|employee)/i.test(line)) unreadable.push(i + 1); return; }
    rows.push({ line: i + 1, id, name: name.trim() });
  });
  return { rows, unreadable };
}

/** Each pasted line to exactly one employee by name, or left for the office. */
export function matchPastedIds(rows: PastedId[], people: PersonName[]): { matched: IdMatch[]; unmatched: PastedId[]; ambiguous: PastedId[] } {
  const byName = new Map<string, PersonName[]>();
  for (const p of people) byName.set(nameKey(p.full_name), [...(byName.get(nameKey(p.full_name)) ?? []), p]);
  const matched: IdMatch[] = [], unmatched: PastedId[] = [], ambiguous: PastedId[] = [];
  for (const r of rows) {
    const hits = byName.get(nameKey(r.name)) ?? [];
    if (hits.length === 1) matched.push({ employee_id: hits[0].id, full_name: hits[0].full_name, id: r.id });
    else if (hits.length > 1) ambiguous.push(r);
    else unmatched.push(r);
  }
  return { matched, unmatched, ambiguous };
}
