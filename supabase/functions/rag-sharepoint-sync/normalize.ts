/**
 * Converts records from the SharePoint RAG reader (v6.x) into per-shift
 * entries for public.rag_apply_sharepoint_records.
 *
 * The reader returns ONE record per production line per date, with DAY and
 * NIGHT values nested under `metrics.<field>.day` / `.night`:
 *
 *   { date: "2026-12-07", line: "Line 1",
 *     metrics: { plan: { day, night, total, yield_percent }, actual: {...},
 *                upm_target: {...}, upm_actual: {...}, downtime: {...},
 *                variance: {...}, comments: "..." },
 *     rag: {...} }
 *
 * Rules:
 *  - Each record yields a DAY and a NIGHT entry. `total` is an aggregate, not a
 *    shift, and is never stored. `variance` and `rag` are derived and ignored.
 *  - null / missing / blank means "SharePoint has no value": the field is left
 *    out, never written as 0. A real 0 is kept.
 *  - An Excel error string ("#DIV/0!", "#REF!", ...) in a field becomes "no value"
 *    for that field only, with a warning; the rest of the record is still used.
 *  - Downtime: Excel time strings ("01:00:00" -> 60 minutes) are converted;
 *    numeric downtime is stored only once its unit is verified
 *    (NUMERIC_DOWNTIME_UNIT); values of unknown unit are never stored.
 *  - `metrics.comments` is one comment for the whole line/day, so it is not copied
 *    into the shift-level notes, which stay manually managed.
 */

export type Shift = "DAY" | "NIGHT";

export type NormalizedRecord = {
  entry_date: string | null;
  line: string | null;
  shift: Shift;
  plan_qty: number | null;
  actual_qty: number | null;
  upm_target: number | null;
  upm_actual: number | null;
  downtime_min: number | null;
};

export type NormalizeWarning = {
  date: string | null;
  line: string | null;
  shift?: Shift;
  field?: string;
  value?: unknown;
  reason: string;
};

/** Database column <- metrics key. */
const FIELD_MAP: [keyof NormalizedRecord, string][] = [
  ["plan_qty", "plan"],
  ["actual_qty", "actual"],
  ["upm_target", "upm_target"],
  ["upm_actual", "upm_actual"],
  ["downtime_min", "downtime"],
];

const SHIFTS: [Shift, "day" | "night"][] = [["DAY", "day"], ["NIGHT", "night"]];

const EXCEL_ERROR = /^#(DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|SPILL!|CALC!|GETTING_DATA)$/i;

type NumResult = { value: number | null; excelError?: boolean; invalid?: boolean };

export function toNumber(v: unknown): NumResult {
  if (v === null || v === undefined) return { value: null };
  if (typeof v === "number") return Number.isFinite(v) ? { value: v } : { value: null, invalid: true };
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "" || s === "-") return { value: null };
    if (EXCEL_ERROR.test(s)) return { value: null, excelError: true };
    const n = Number(s.replace(/,/g, ""));
    return Number.isFinite(n) ? { value: n } : { value: null, invalid: true };
  }
  return { value: null, invalid: true };
}

const TIME_STRING = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d(?:\.\d+)?))?$/;

/** Longest downtime accepted for one shift entry (24 h). */
export const MAX_DOWNTIME_MIN = 1440;

/**
 * Unit of NUMERIC downtime values in the source workbook.
 * "unverified": numeric downtime is never stored (the existing value is kept and a
 * warning is reported) until the unit has been confirmed from the live /week
 * response. Change this ONE setting once confirmed:
 *   "minutes" -> value as is, "hours" -> x60, "excel_day_fraction" -> x1440.
 * Excel time strings ("01:00:00") are unambiguous and are always converted.
 */
export type DowntimeUnit = "unverified" | "minutes" | "hours" | "excel_day_fraction";
export const NUMERIC_DOWNTIME_UNIT: DowntimeUnit = "unverified";

const UNIT_FACTOR: Record<Exclude<DowntimeUnit, "unverified">, number> = {
  minutes: 1,
  hours: 60,
  excel_day_fraction: 1440,
};

/**
 * Downtime in minutes. Only values whose unit is known are returned; anything
 * else comes back as null ("no value", so the stored figure is kept) with
 * `ambiguous` set, so a wrong duration is never written.
 */
export function toMinutes(
  v: unknown,
  unit: DowntimeUnit = NUMERIC_DOWNTIME_UNIT,
): NumResult & { fromTime?: boolean; ambiguous?: string } {
  if (typeof v === "string") {
    const m = v.trim().match(TIME_STRING);
    if (m) {
      const minutes = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / 60 : 0);
      if (minutes > MAX_DOWNTIME_MIN) return { value: null, ambiguous: "time longer than 24 h" };
      return { value: Math.round(minutes * 100) / 100, fromTime: true };
    }
  }
  const n = toNumber(v);
  if (n.value === null) return n;
  if (unit === "unverified") {
    return { value: null, ambiguous: "numeric downtime unit not yet verified" };
  }
  const minutes = Math.round(n.value * UNIT_FACTOR[unit] * 100) / 100;
  if (minutes < 0 || minutes > MAX_DOWNTIME_MIN) {
    return { value: null, ambiguous: `${n.value} ${unit} is outside 0..${MAX_DOWNTIME_MIN} minutes` };
  }
  return { value: minutes };
}

function text(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

function isoDate(v: unknown): string | null {
  const s = text(v);
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function asObject(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * One API record -> up to two shift entries (DAY, NIGHT), plus warnings.
 * `fallbackDate` is the date that was requested from the API, used only when
 * the record itself carries no usable `date`.
 */
export function normalizeApiRecord(
  raw: unknown,
  fallbackDate: string,
): { entries: NormalizedRecord[]; warnings: NormalizeWarning[] } {
  const warnings: NormalizeWarning[] = [];
  const rec = asObject(raw);
  const date = isoDate(rec?.date) ?? fallbackDate;
  const line = text(rec?.line);
  const metrics = asObject(rec?.metrics);

  if (!rec || !metrics) {
    warnings.push({ date, line, reason: "record has no metrics object; ignored" });
    return { entries: [], warnings };
  }

  const entries: NormalizedRecord[] = SHIFTS.map(([shift, key]) => {
    const entry: NormalizedRecord = {
      entry_date: date,
      line,
      shift,
      plan_qty: null,
      actual_qty: null,
      upm_target: null,
      upm_actual: null,
      downtime_min: null,
    };
    for (const [column, metric] of FIELD_MAP) {
      const group = asObject(metrics[metric]);
      if (!group) continue;
      const raw = group[key];
      const n = column === "downtime_min" ? toMinutes(raw) : toNumber(raw);
      if ("ambiguous" in n && n.ambiguous) {
        warnings.push({ date, line, shift, field: `metrics.${metric}.${key}`, value: raw, reason: `downtime not stored, ${n.ambiguous}; existing value kept` });
      }
      if (n.excelError) {
        warnings.push({ date, line, shift, field: `metrics.${metric}.${key}`, value: raw, reason: "Excel error in source; field left unchanged" });
      } else if (n.invalid) {
        warnings.push({ date, line, shift, field: `metrics.${metric}.${key}`, value: raw, reason: "not a number; field left unchanged" });
      }
      (entry[column] as number | null) = n.value;
    }
    return entry;
  });

  return { entries, warnings };
}
