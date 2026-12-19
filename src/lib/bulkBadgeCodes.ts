import { newBadgeCode } from "@/lib/badgeSheet";

/**
 * A badge code for everybody who has none (19/12/2026, no SQL).
 *
 * Most of the floor has no FOB, and without a code nobody can use the kiosk: not with
 * the QR badge, not by typing it, not on My Break Badge. One press gives each active
 * person without a live code a new 10-digit one, and the office prints their badges.
 *
 * Who counts as "without a code": nobody holding an ACTIVE row in `employee_fobs`. A
 * person whose only FOB was switched off gets a new code too — the old number stays off.
 * Every new code is different from every number ever registered, live or not, so a
 * code never comes back to a different person.
 */
export interface Person { id: string; full_name: string; department?: string | null }
export interface FobRow { employee_id: string; fob_number: string; active: boolean }

export function peopleWithoutACode<P extends Person>(people: readonly P[], fobs: readonly FobRow[]): P[] {
  const covered = new Set(fobs.filter((f) => f.active).map((f) => f.employee_id));
  return people
    .filter((p) => !covered.has(p.id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export function codesForEveryone(
  people: readonly Person[],
  fobs: readonly FobRow[],
  random: () => number = Math.random,
): { employee_id: string; fob_number: string }[] {
  const taken = new Set(fobs.map((f) => f.fob_number));
  return people.map((p) => {
    const code = newBadgeCode(taken, random);
    taken.add(code);
    return { employee_id: p.id, fob_number: code };
  });
}
