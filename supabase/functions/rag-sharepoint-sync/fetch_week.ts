/**
 * Weekly retrieval from the SharePoint RAG reader (v6.3.0).
 *
 * One request: GET {base}/week/{week_start}. The reader serialises workbook
 * processing behind a lock (15 s wait), so parallel per-day calls are refused
 * with HTTP 503 "RAG processing is busy". This module:
 *  - makes a single weekly request, with every attempt bounded by one overall
 *    deadline that fits inside the Edge Function's 150 s request idle timeout
 *    (a cold Render host plus a cold workbook can take most of that);
 *  - retries only on HTTP 503, with backoff (honouring Retry-After), and only
 *    while enough of the deadline remains for a useful attempt;
 *  - checks the response for completeness: every record inside the requested
 *    week, every date of the week present, no errors reported by the source.
 */

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;
export type SleepFn = (ms: number) => Promise<void>;

export type Attempt = { attempt: number; status: number | null; ms: number; error?: string };

export type WeekFetchResult =
  | { ok: true; payload: unknown; attempts: Attempt[] }
  | { ok: false; error: "busy" | "timeout" | "http_error" | "network_error" | "invalid_json"; message: string; attempts: Attempt[]; status?: number };

export const RETRY_STATUSES = new Set([503]);
const MAX_ATTEMPTS = 4;
const BASE_BACKOFF_MS = 3_000;
const MAX_BACKOFF_MS = 15_000;
/** Do not start an attempt with less than this left: the reader's lock wait alone is 15 s. */
const MIN_ATTEMPT_MS = 20_000;

const sleepReal: SleepFn = (ms) => new Promise((r) => setTimeout(r, ms));

function retryAfterMs(res: Response): number | null {
  const h = res.headers.get("retry-after");
  if (!h) return null;
  const secs = Number(h);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const when = Date.parse(h);
  return Number.isFinite(when) ? Math.max(0, when - Date.now()) : null;
}

export async function fetchWeek(opts: {
  base: string;
  apiKey: string;
  weekStart: string;
  deadline: number; // epoch ms by which retrieval must finish
  fetchFn?: FetchFn;
  sleep?: SleepFn;
  now?: () => number;
}): Promise<WeekFetchResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const sleep = opts.sleep ?? sleepReal;
  const now = opts.now ?? Date.now;
  const url = `${opts.base}/week/${opts.weekStart}`;
  const attempts: Attempt[] = [];
  let lastBusy = "";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const remaining = opts.deadline - now();
    if (remaining < MIN_ATTEMPT_MS && attempt > 1) break;
    if (remaining <= 0) break;

    const started = now();
    let res: Response;
    try {
      res = await fetchFn(url, {
        headers: { "x-api-key": opts.apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(remaining),
      });
    } catch (e) {
      const err = e as Error;
      const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
      attempts.push({ attempt, status: null, ms: now() - started, error: timedOut ? "timeout" : err?.message ?? String(e) });
      return timedOut
        ? { ok: false, error: "timeout", message: `No response from the RAG reader within ${Math.round(remaining / 1000)} s.`, attempts }
        : { ok: false, error: "network_error", message: err?.message ?? String(e), attempts };
    }

    const ms = now() - started;
    if (res.ok) {
      attempts.push({ attempt, status: res.status, ms });
      try {
        return { ok: true, payload: await res.json(), attempts };
      } catch {
        return { ok: false, error: "invalid_json", message: "The RAG reader returned a response that is not JSON.", attempts };
      }
    }

    const body = (await res.text().catch(() => "")).slice(0, 200);
    attempts.push({ attempt, status: res.status, ms, error: body });

    if (!RETRY_STATUSES.has(res.status)) {
      return { ok: false, error: "http_error", status: res.status, message: `RAG reader replied ${res.status}: ${body}`, attempts };
    }

    lastBusy = body || "RAG processing is busy.";
    if (attempt === MAX_ATTEMPTS) break;
    const backoff = Math.min(MAX_BACKOFF_MS, retryAfterMs(res) ?? BASE_BACKOFF_MS * 2 ** (attempt - 1));
    const jitter = Math.floor(Math.random() * 500);
    if (opts.deadline - now() - backoff - jitter < MIN_ATTEMPT_MS) break;
    await sleep(backoff + jitter);
  }

  return {
    ok: false,
    error: "busy",
    status: 503,
    message: `The RAG reader stayed busy after ${attempts.length} attempt(s): ${lastBusy}`,
    attempts,
  };
}

// ---------------------------------------------------------------------------

/**
 * Per-date state, so genuinely failed source data is never confused with a day
 * that simply has no production figures:
 *  - "values"     : records with at least one DAY/NIGHT figure
 *  - "no_values"  : records exist but every figure is empty (future day, or no
 *                   production scheduled) - normal, existing data is kept
 *  - "error"      : the source reported an error for this date - blocks saving
 *  - "absent"     : no records at all for the date - blocks saving
 *
 * Verified contract of GET /week/{week_start} (RAG API v6.3.0, 13 Dec 2026):
 * every date of the week is returned, each date carries the same set of lines,
 * records are returned even when a day has no figures, and no source errors.
 *
 * Expected coverage comes from configuration, not code: the lines flagged
 * `lines.rag_sharepoint_sync` (and active). Every configured line must be
 * present on every date. Lines in the response that are not configured are
 * ignored (never written) and reported, so a new workbook line cannot block a
 * sync or be written by accident. A response that breaks this (missing date,
 * configured line missing on a date, duplicate date+line, out-of-range date,
 * source error, no configured lines) is a failed retrieval: nothing is saved.
 */
export type DayState = "values" | "no_values" | "error" | "absent";

export type WeekAssessment = {
  /** True when the response meets the contract and can be saved. */
  usable: boolean;
  /** Same as usable (kept for callers that read `complete`). */
  complete: boolean;
  records: unknown[];
  expected_dates: string[];
  days: Record<string, DayState>;
  dates_present: string[];
  dates_missing: string[];
  out_of_range: { index: number; date: string | null; line: string | null }[];
  lines_by_date: Record<string, string[]>;
  source_errors: SourceError[];
  source_keys: string[];
  /** Lines expected on every date: the configured integrated lines. */
  lines_expected: string[];
  /** Lines present in the response but not configured: ignored, never written. */
  lines_ignored: string[];
  /** Lines missing on a date that other dates of the week have. */
  lines_missing: Record<string, string[]>;
  /** date|line pairs returned more than once. */
  duplicates: string[];
  /** Reasons the response must not be saved (empty when usable). */
  blocking: string[];
  /** Same as blocking, for display. */
  problems: string[];
};

const METRICS = ["plan", "actual", "upm_target", "upm_actual", "downtime"];

function hasAnyFigure(rec: unknown): boolean {
  const m = obj(obj(rec)?.metrics);
  if (!m) return false;
  return METRICS.some((k) => {
    const g = obj(m[k]);
    return !!g && ["day", "night"].some((s) => g[s] !== null && g[s] !== undefined && g[s] !== "");
  });
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  const p = (v: number) => String(v).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Pulls the record list out of the weekly payload: `records`, a per-day map, or a bare array. */
export function extractRecords(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  const p = obj(payload);
  if (!p) return null;
  if (Array.isArray(p.records)) return p.records;
  const days = p.days ?? p.dates;
  if (Array.isArray(days)) {
    return days.flatMap((d) => (Array.isArray(obj(d)?.records) ? (obj(d)!.records as unknown[]) : []));
  }
  if (obj(days)) {
    return Object.values(obj(days)!).flatMap((d) =>
      Array.isArray(d) ? d : (Array.isArray(obj(d)?.records) ? (obj(d)!.records as unknown[]) : [])
    );
  }
  return null;
}

export type SourceError = { date: string | null; error: unknown };

/** Errors the source itself reports alongside data: top level, per day, or per record. */
function sourceErrors(payload: unknown, records: unknown[]): SourceError[] {
  const p = obj(payload);
  const out: SourceError[] = [];
  const push = (date: string | null, v: unknown) => {
    if (v === null || v === undefined || v === "" || v === false) return;
    if (Array.isArray(v)) v.forEach((e) => out.push({ date: dateOf(e) ?? date, error: e }));
    else out.push({ date: dateOf(v) ?? date, error: v });
  };
  if (p) {
    push(null, p.errors);
    push(null, p.error);
    if (p.partial === true) push(null, "source marked the response as partial");
    if (p.complete === false) push(null, "source marked the response as incomplete");
    const days = p.days ?? p.dates;
    if (Array.isArray(days)) {
      for (const d of days) push(dateOf(d), [obj(d)?.errors, obj(d)?.error].filter((x) => x).flat());
    } else if (obj(days)) {
      for (const [k, d] of Object.entries(obj(days)!)) push(k.slice(0, 10), [obj(d)?.errors, obj(d)?.error].filter((x) => x).flat());
    }
  }
  for (const r of records) {
    const o = obj(r);
    if (o?.error || (Array.isArray(o?.errors) && o!.errors.length)) push(dateOf(o), o!.errors ?? o!.error);
  }
  return out;
}

function dateOf(v: unknown): string | null {
  const d = obj(v)?.date;
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null;
}

const lineKey = (l: string) => l.toLowerCase().replace(/\s+/g, "");

/**
 * @param integratedLines configured SharePoint-integrated line names. When
 *   omitted (tests only), the union of the response's lines is expected instead.
 */
export function assessWeek(payload: unknown, weekStart: string, integratedLines?: string[]): WeekAssessment {
  const expected = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const blocking: string[] = [];
  const recs = extractRecords(payload);
  const records = recs ?? [];
  if (!recs) blocking.push("weekly response contains no record list");
  else if (records.length === 0) blocking.push("weekly response contains no records");

  const lines: Record<string, Set<string>> = {};
  const lineNames = new Map<string, string>(); // key -> display name
  const seen = new Map<string, number>();
  const withFigures = new Set<string>();
  const outOfRange: WeekAssessment["out_of_range"] = [];
  let noLine = 0;
  records.forEach((r, index) => {
    const o = obj(r);
    const date = dateOf(o);
    const line = typeof o?.line === "string" && o.line.trim() ? o.line.trim() : null;
    if (!date || !expected.includes(date)) {
      outOfRange.push({ index, date, line });
      return;
    }
    if (!line) {
      noLine++;
      return;
    }
    const k = lineKey(line);
    if (!lineNames.has(k)) lineNames.set(k, line);
    (lines[date] ??= new Set()).add(k);
    seen.set(`${date}|${k}`, (seen.get(`${date}|${k}`) ?? 0) + 1);
    if (hasAnyFigure(r)) withFigures.add(date);
  });

  const errs = sourceErrors(payload, records);
  const errorDates = new Set(errs.map((e) => e.date).filter((d): d is string => !!d));
  const days: Record<string, DayState> = {};
  for (const d of expected) {
    days[d] = errorDates.has(d) ? "error" : !lines[d]?.size ? "absent" : withFigures.has(d) ? "values" : "no_values";
  }

  // Contract: every date present; every expected line on every date, once each.
  const absent = expected.filter((d) => days[d] === "absent");
  const configured = integratedLines?.filter((l) => l.trim()) ?? null;
  for (const l of configured ?? []) lineNames.set(lineKey(l), l.trim()); // configured spelling wins for display
  const expectedKeys = (configured ? configured.map(lineKey) : [...lineNames.keys()]).filter((k, i, a) => a.indexOf(k) === i).sort();
  const ignoredKeys = configured ? [...lineNames.keys()].filter((k) => !expectedKeys.includes(k) && Object.values(lines).some((s) => s.has(k))) : [];
  const linesMissing: Record<string, string[]> = {};
  for (const d of expected) {
    if (!lines[d]?.size) continue;
    const miss = expectedKeys.filter((k) => !lines[d].has(k)).map((k) => lineNames.get(k)!);
    if (miss.length) linesMissing[d] = miss;
  }
  if (configured && configured.length === 0) blocking.push("no production lines are configured for SharePoint sync");
  const duplicates = [...seen.entries()].filter(([, n]) => n > 1)
    .map(([key]) => { const [d, k] = key.split("|"); return `${d} ${lineNames.get(k)}`; });

  if (absent.length) blocking.push(`no records returned for ${absent.join(", ")}`);
  if (Object.keys(linesMissing).length) {
    blocking.push(`configured line(s) missing on some dates: ${Object.entries(linesMissing).map(([d, l]) => `${d} (${l.join(", ")})`).join("; ")}`);
  }
  if (duplicates.length) blocking.push(`duplicate records for ${duplicates.join(", ")}`);
  if (outOfRange.length) blocking.push(`${outOfRange.length} record(s) dated outside ${expected[0]}..${expected[6]} or without a date`);
  if (noLine) blocking.push(`${noLine} record(s) without a production line`);
  if (errs.length) blocking.push(`source reported ${errs.length} error(s)${errorDates.size ? ` for ${[...errorDates].sort().join(", ")}` : ""}`);

  const usable = blocking.length === 0;
  return {
    usable,
    complete: usable,
    records,
    expected_dates: expected,
    days,
    dates_present: expected.filter((d) => lines[d]?.size),
    dates_missing: absent,
    out_of_range: outOfRange,
    lines_by_date: Object.fromEntries(Object.entries(lines).map(([d, s]) => [d, [...s].map((k) => lineNames.get(k)!).sort()])),
    lines_expected: expectedKeys.map((k) => lineNames.get(k)!).sort(),
    lines_ignored: ignoredKeys.map((k) => lineNames.get(k)!).sort(),
    lines_missing: linesMissing,
    duplicates,
    source_errors: errs,
    source_keys: obj(payload) ? Object.keys(obj(payload)!).sort() : [],
    blocking,
    problems: [...blocking],
  };
}
