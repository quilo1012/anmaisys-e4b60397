/**
 * Dates and times on the factory's clock (Europe/London), whatever clock the device has.
 *
 * Every time the break screens show is London time (`londonTime`). A `datetime-local` box
 * has no time zone, so it must be filled and read in London time too: reading it with
 * `new Date(value)` uses the device's own zone, and a supervisor on a laptop set to
 * another zone (or a phone abroad) would save a correction hours away from what they
 * typed. These helpers convert both ways, summer time included.
 */
const ZONE = "Europe/London";

const PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function londonParts(d: Date): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of PARTS.formatToParts(d)) if (p.type !== "literal") out[p.type] = Number(p.value);
  return out;
}

/** Minutes London is ahead of UTC at that instant (0 in winter, 60 in summer). */
function londonOffsetMin(d: Date): number {
  const p = londonParts(d);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60_000);
}

/** `yyyy-MM-dd` of an instant, on the London calendar. */
export const londonDay = (d: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(d);

/** A `yyyy-MM-dd` date moved by whole days (calendar arithmetic, no time zone). */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from one `yyyy-MM-dd` to another. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
/** "Sun 20 Dec" for a `yyyy-MM-dd` working date. */
export const dayLabel = (iso: string): string => DAY.format(new Date(`${iso}T00:00:00Z`));

/** The value for a `datetime-local` box: the instant in London time, `yyyy-MM-ddTHH:mm`. */
export function londonInputValue(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  const p = londonParts(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * The instant a `datetime-local` value means on the London clock, as ISO, or null when the
 * box is empty or not a date. In the hour that is repeated when summer time ends, the
 * first (summer-time) reading is taken.
 */
export function londonInputToIso(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Two passes: the offset at a first guess, then at the corrected instant.
  let t = wall - londonOffsetMin(new Date(wall)) * 60_000;
  t = wall - londonOffsetMin(new Date(t)) * 60_000;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
