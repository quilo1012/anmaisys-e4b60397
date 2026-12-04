import { addDays, endOfMonth, endOfWeek, format, isSameDay, startOfMonth, startOfWeek } from "date-fns";
import { compareNames } from "@/lib/employeeDirectory";

export type EmployeeMovementKind = "started" | "left";

export interface EmployeeMovementPerson {
  id: string;
  full_name: string;
  department: string | null;
  shift_group: string | null;
  active: boolean;
  started_on: string | null;
  left_on: string | null;
}

export interface EmployeeMovement {
  key: string;
  employeeId: string;
  kind: EmployeeMovementKind;
  /** The recorded calendar day, yyyy-MM-dd. Never the record's creation timestamp. */
  on: string;
  name: string;
  department: string | null;
  shift: string | null;
}

export interface EmployeeMovementDay {
  date: Date;
  key: string;
  inMonth: boolean;
  isToday: boolean;
  items: EmployeeMovement[];
}

/** Only real ISO calendar days qualify; 2026-02-31 must not roll into March. */
export function validEmployeeMovementDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

/** Local noon avoids a date moving back a day when the browser is not in London. */
export function employeeMovementDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

/**
 * One calendar entry per recorded start and leaving date. A rehired person may have
 * both entries on the same day; neither event replaces the other.
 */
export function buildEmployeeMovements(people: readonly EmployeeMovementPerson[]): EmployeeMovement[] {
  const events: EmployeeMovement[] = [];
  for (const person of people) {
    const base = {
      employeeId: person.id,
      name: person.full_name,
      department: person.department,
      shift: person.shift_group,
    };
    const started = validEmployeeMovementDate(person.started_on);
    if (started) events.push({ ...base, key: `${person.id}:started:${started}`, kind: "started", on: started });
    const left = validEmployeeMovementDate(person.left_on);
    if (left) events.push({ ...base, key: `${person.id}:left:${left}`, kind: "left", on: left });
  }
  return events.sort((a, b) =>
    a.on.localeCompare(b.on)
    || (a.kind === b.kind ? compareNames(a.name, b.name) : a.kind === "started" ? -1 : 1));
}

/** Events in the anchor's own month, not the adjacent days used to close its weeks. */
export function employeeMovementsInMonth(
  events: readonly EmployeeMovement[],
  anchor: Date,
): EmployeeMovement[] {
  const month = format(anchor, "yyyy-MM");
  return events.filter((event) => event.on.startsWith(`${month}-`));
}

/** Monday-first month grid. Only dates already present in the events are looked up. */
export function buildEmployeeMovementGrid(
  anchor: Date,
  events: readonly EmployeeMovement[],
  today: Date = new Date(),
): EmployeeMovementDay[][] {
  const first = startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
  const last = endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 });
  const byDay = new Map<string, EmployeeMovement[]>();
  for (const event of events) {
    const list = byDay.get(event.on);
    if (list) list.push(event);
    else byDay.set(event.on, [event]);
  }

  const weeks: EmployeeMovementDay[][] = [];
  for (let cursor = first; cursor <= last; cursor = addDays(cursor, 1)) {
    const week: EmployeeMovementDay[] = [];
    for (let weekday = 0; weekday < 7; weekday++) {
      const key = format(cursor, "yyyy-MM-dd");
      week.push({
        date: cursor,
        key,
        inMonth: cursor.getMonth() === anchor.getMonth() && cursor.getFullYear() === anchor.getFullYear(),
        isToday: isSameDay(cursor, today),
        items: byDay.get(key) ?? [],
      });
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
    cursor = addDays(cursor, -1);
  }
  return weeks;
}

/** Missing dates stay visible as data to complete, never guessed from created_at. */
export function missingEmployeeMovementDates(people: readonly EmployeeMovementPerson[]) {
  return {
    starts: people.filter((p) => p.active && !validEmployeeMovementDate(p.started_on)).length,
    leavings: people.filter((p) => !p.active && !validEmployeeMovementDate(p.left_on)).length,
  };
}
