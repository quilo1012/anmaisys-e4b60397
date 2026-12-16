// smart-target-ahead — each line's target for the shift (Q32–Q40), made at 07:15 / 19:15.
//
// pg_cron calls this at :15 and :35 of 06, 07, 18 and 19 UTC (BLOCO 172; from 05/11 to
// 16/12 it ran 30 and 10 minutes before the shift). Only the runs 75–115 minutes after a
// shift starts do anything (`aheadShift`), so 07:15/07:35 and 19:15/19:35 London in GMT
// and BST alike. By then the office has corrected iTouch's queue. Each run:
//   1. reads iTouch's queue for the shift, through intouch-list-scheduled-jobs;
//   2. keeps the first read as the shift's queue snapshot (the page reads it later);
//   3. works out each line's performance factor and observed rates from the eight weeks
//      before, exactly as the page does (the code is the same:
//      _shared/smartTarget);
//   4. forecasts each line from the queue and saves it, first save per line wins.
// A line with no jobs is saved as such only on the last run (Q36).
//
// Halfway through each shift (BLOCO 170, decided 30/11) pg_cron calls it again, at :00
// and :20 of 00, 11, 12 and 23 UTC; only the runs 0–40 minutes after the midpoint act
// (`midShift`), so 12:00 and 00:00 London in GMT and BST alike. That run reads iTouch's
// queue again, puts back before it the start-of-shift orders closed since, and saves a
// revised target for the whole shift in smart_target_revisions. The target made before
// the shift is never changed, and it stays the one measured (Q40a).
//
// Both runs take off each queued order what the line has already logged of it
// (`takeOffLogged`), because iTouch never reports what is made (15/12, Line 3).
//
// A dry run ({"dry_run": true}) reads and forecasts but saves nothing.
//
// Auth: the cron secret only. Deployed with --no-verify-jwt (supabase/config.toml).
// It writes through save_smart_target_queue/save_smart_target_forecasts as service_role,
// the same first-wins functions the page uses.

import { createClient } from "npm:@supabase/supabase-js@2";
import { aheadShift, forecastAhead, midShift, type MidShift } from "../_shared/smartTarget/ahead.ts";
import { queueRowsFromSections, type QueueRow, type ScheduledJobItem } from "../_shared/smartTarget/queue.ts";
import { midShiftQueue, takeOffLogged, type LoggedOutput, type SnapshotOrder } from "../_shared/smartTarget/logged.ts";
import { cleanCycles, lineFactors, type CycleRecord } from "../_shared/smartTarget/rates.ts";
import { FORECAST_LINES, canonicalQueue, canonicalQueueCode, factorWindow, familyWithQueue, skuIsSample, historyFromSessions, type HistoryItem } from "../_shared/smartTarget/history.ts";
import { buildShiftInputs, previousShiftOf, type SmartTargetItem, type SmartTargetSession } from "../_shared/smartTarget/input.ts";
import { buildSkuCatalogue, identifyItemSku, type SkuCatalogue } from "../_shared/production/lineSku.ts";
import { CLEAN_HISTORY_DAYS, cleanMinutesByLine, cleaningRule, type CleaningRule } from "../_shared/smartTarget/cleaning.ts";
import type { LineNo, ShiftType } from "../_shared/smartTarget/engine.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// The names intouch-poll and calculate-shift-targets accept: one pg_cron secret opens all.
const CRON_SECRETS = ["CRON_SECRET", "CRON_TRIGGER_TOKEN", "CRON_POLL_KEY"]
  .map((k) => (Deno.env.get(k) ?? "").trim())
  .filter((v) => v.length > 0);

const PAGE = 1000;
/** How far back the saved queues and the logged output are read to take off what is made. */
const TAKE_OFF_DAYS = 21;
const IDS_PER_REQUEST = 150;

const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

async function allRows<T>(build: (from: number, to: number) => Page): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
  }
}

/** iTouch's queue for the shift, or why there is none. Never throws. */
async function readQueue(date: string, shift: string, secret: string): Promise<{ rows: QueueRow[] } | { error: string }> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/intouch-list-scheduled-jobs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SERVICE_ROLE}`,
        apikey: SERVICE_ROLE,
        "x-cron-secret": secret,
      },
      body: JSON.stringify({ session_date: date, shift }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) return { error: `intouch-list-scheduled-jobs answered ${res.status}` };
    if (body?.skipped) return { error: body.reason ?? "iTouch did not answer" };
    return { rows: queueRowsFromSections((body?.sections ?? []) as { line: string; items: ScheduledJobItem[] }[]) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

async function factorsFor(date: string) {
  const cycleRows = await allRows<{ machine: string; sku: string; cycle_seconds: number | null; cavities: number | null; source: string }>(
    (a, b) => admin.from("itouch_cycle_times").select("machine, sku, cycle_seconds, cavities, source").order("id").range(a, b),
  );
  const records: CycleRecord[] = cycleRows.map((r) => ({
    line: r.machine,
    sku: r.sku,
    cycleSeconds: r.cycle_seconds === null ? null : Number(r.cycle_seconds),
    cavities: r.cavities === null ? null : Number(r.cavities),
    source: r.source,
  }));
  const { cycles } = cleanCycles(records);

  const { from, to } = factorWindow(date);
  const sessions = await allRows<SmartTargetSession>(
    (a, b) => admin.from("production_sessions").select("id, line, session_date, shift, started_at")
      .gte("session_date", from).lte("session_date", to).order("id").range(a, b),
  );
  const ids = sessions.map((s) => s.id);
  const items: HistoryItem[] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
    items.push(...await allRows<HistoryItem>(
      (a, b) => admin.from("production_items").select("session_id, display_order, sku_id, sku_code_text, actual_qty")
        .in("session_id", ids.slice(i, i + IDS_PER_REQUEST)).order("id").range(a, b),
    ));
  }
  const skus = await allRows<{ id: string; code: string; name: string; target_per_hour: number | null }>(
    (a, b) => admin.from("sku_products").select("id, code, name, target_per_hour").order("code").range(a, b),
  );
  const catalogue = buildSkuCatalogue(skus);
  const history = historyFromSessions(sessions, items, catalogue);
  return { cycles, history, catalogue, factors: cycles.length ? lineFactors(history, cycles) : [] };
}

/**
 * Deep and drill cleans (Q81–Q83): each line's logged clean times over eight weeks, and the
 * products' confirmed allergens. Without BLOCO 158 the allergens read fails and the rule
 * goes by the name's suggestion; a failed read of the stops leaves the plan sheet's times.
 */
async function cleaningFor(catalogue: SkuCatalogue): Promise<(line: LineNo) => CleaningRule> {
  const from = new Date(Date.now() - CLEAN_HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);
  const stops = await allRows<{ line: string | null; shift: string | null; downtime_date: string | null; occurred_date: string | null; reason: string | null; duration_minutes: number | null }>(
    (a, b) => admin.from("production_downtimes").select("line, shift, downtime_date, occurred_date, reason, duration_minutes")
      .or("reason.ilike.%drill clean%,reason.ilike.%deep clean%").gte("occurred_date", from).order("id").range(a, b),
  ).catch(() => []);
  const allergens = new Map<string, string[]>();
  try {
    const rows = await allRows<{ code: string; allergens: string[] | null }>(
      (a, b) => admin.from("sku_products").select("code, allergens").not("allergens", "is", null).order("code").range(a, b),
    );
    for (const r of rows) if (r.allergens) allergens.set(r.code.trim().toUpperCase(), r.allergens);
  } catch {
    // BLOCO 158 not pasted yet.
  }
  const minutes = cleanMinutesByLine(stops.map((s) => ({ line: s.line, shift: s.shift, date: s.downtime_date ?? s.occurred_date, reason: s.reason, duration_minutes: s.duration_minutes })));
  const productOf = (sku: string) => {
    const row = identifyItemSku({ sku_id: null, sku_code_text: sku, actual: 0, started_at: null, finished_at: null }, catalogue);
    if (!row || row.uncatalogued) return null;
    return { name: row.name, allergens: allergens.get(String(row.code ?? sku).trim().toUpperCase()) ?? null };
  };
  return (line) => cleaningRule(line, productOf, minutes);
}

/** What each line last logged on the shift before, the same way the page reads it (Q17). */
async function previousSkusFor(date: string, shift: "DAY" | "NIGHT", catalogue: ReturnType<typeof buildSkuCatalogue>) {
  const prev = previousShiftOf(date, shift);
  const sessions = await allRows<SmartTargetSession>(
    (a, b) => admin.from("production_sessions").select("id, line, session_date, shift, started_at")
      .eq("session_date", prev.date).eq("shift", prev.shift).order("id").range(a, b),
  );
  const items = sessions.length
    ? await allRows<SmartTargetItem>(
      (a, b) => admin.from("production_items").select("id, session_id, display_order, sku_id, sku_code_text, planned_qty, created_at")
        .in("session_id", sessions.map((s) => s.id)).order("id").range(a, b),
    )
    : [];
  const { lines } = buildShiftInputs(date, shift, sessions, items, catalogue);
  return Object.fromEntries(lines.map((l) => [l.line, l.input.previousSku ?? undefined]));
}

/**
 * The saved start-of-shift queues and what each line logged, over the last three weeks,
 * with codes as the product list knows them, for takeOffLogged().
 */
async function takeOffInputs(date: string, catalogue: SkuCatalogue): Promise<{ snapshots: SnapshotOrder[]; logged: LoggedOutput[] }> {
  const d = new Date(`${date}T00:00:00Z`);
  const from = new Date(d.getTime() - TAKE_OFF_DAYS * 86_400_000).toISOString().slice(0, 10);
  const canon = canonicalQueueCode(catalogue);
  const snaps = await allRows<{ session_date: string; shift: ShiftType; line: string; sku: string }>(
    (a, b) => admin.from("smart_target_queue_snapshots").select("session_date, shift, line, sku")
      .gte("session_date", from).lte("session_date", date).order("id").range(a, b),
  );
  const sessions = await allRows<{ id: string; line: string; session_date: string; shift: ShiftType }>(
    (a, b) => admin.from("production_sessions").select("id, line, session_date, shift")
      .gte("session_date", from).lte("session_date", date).order("id").range(a, b),
  );
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const ids = sessions.map((s) => s.id);
  const logged: LoggedOutput[] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
    const items = await allRows<{ session_id: string; sku_id: string | null; sku_code_text: string | null; actual_qty: number | null }>(
      (a, b) => admin.from("production_items").select("session_id, sku_id, sku_code_text, actual_qty")
        .in("session_id", ids.slice(i, i + IDS_PER_REQUEST)).order("id").range(a, b),
    );
    for (const it of items) {
      const s = byId.get(it.session_id);
      const qty = Number(it.actual_qty ?? 0);
      if (!s || !(qty > 0)) continue;
      const sku = identifyItemSku({ sku_id: it.sku_id, sku_code_text: it.sku_code_text, actual: qty, started_at: null, finished_at: null }, catalogue);
      if (!sku?.code) continue;
      logged.push({ session_date: s.session_date, shift: s.shift, line: s.line, sku: canon(String(sku.code)), qty });
    }
  }
  return { snapshots: snaps.map((r) => ({ ...r, sku: canon(r.sku) })), logged };
}

/**
 * Halfway through the shift: iTouch's queue read again, the start-of-shift orders closed
 * since put back first, what is already logged taken off, and the whole shift forecast
 * again from that plan. Saved once per line in smart_target_revisions; never touches the
 * target made before the shift. A line with nothing to plan gets no revision, so the tablet
 * keeps the target from before the shift.
 */
async function runMidShift(mid: MidShift, dryRun: boolean, secret: string) {
  const { date, shift, minutesSinceMid, final } = mid;
  const { data: revised, error: revisedErr } = await admin
    .from("smart_target_revisions").select("line").eq("session_date", date).eq("shift", shift);
  if (revisedErr) throw new Error(revisedErr.message);
  const done = new Set(((revised ?? []) as { line: number }[]).map((r) => r.line));
  if (done.size >= 6) return json({ ok: true, date, shift, mode: "midshift", skipped: "Every line already has its revision." });

  const live = await readQueue(date, shift, secret);
  if ("error" in live) {
    return json({ ok: false, date, shift, mode: "midshift", final, error: `iTouch queue not read: ${live.error}` }, 502);
  }
  const atStart = await allRows<QueueRow>(
    (a, b) => admin.from("smart_target_queue_snapshots").select("line, seq, sku, order_qty, done_qty, status")
      .eq("session_date", date).eq("shift", shift).order("seq").range(a, b),
  );
  const { cycles, factors, history, catalogue } = await factorsFor(date);
  const previousSkus = await previousSkusFor(date, shift, catalogue);
  const cleaning = await cleaningFor(catalogue);
  const merged = canonicalQueue(midShiftQueue(live.rows, atStart.map((r) => ({ ...r, order_qty: r.order_qty === null ? null : Number(r.order_qty), done_qty: r.done_qty === null ? null : Number(r.done_qty) }))), catalogue);
  const { snapshots, logged } = await takeOffInputs(date, catalogue);
  const { queue, taken } = takeOffLogged(merged, snapshots, logged, { date, shift });
  const { rows } = forecastAhead({ date, shift, minutesToStart: 0, final: false, queue, cycles, factors, history, shownLines: FORECAST_LINES, previousSkus, familyOf: familyWithQueue(catalogue, live.rows), isSample: skuIsSample(catalogue), cleaningFor: cleaning });
  const readAt = new Date().toISOString();
  const toSave = rows
    .filter((r) => !done.has(r.line))
    .map((r) => ({ ...r, queue_read_at: readAt, notes: [...taken.filter((t) => t.line === r.line).map((t) => t.notes), ...r.notes] }));

  if (dryRun) return json({ ok: true, dry_run: true, mode: "midshift", date, shift, minutesSinceMid, final, rows: toSave });
  let savedCount = 0;
  if (toSave.length) {
    const { data, error } = await admin.rpc("save_smart_target_revisions", { p_date: date, p_shift: shift, p_rows: toSave });
    if (error) throw new Error(`Revisions not saved: ${error.message}`);
    savedCount = (data as { saved?: number } | null)?.saved ?? 0;
  }
  return json({
    ok: true, mode: "midshift", date, shift, minutesSinceMid, final,
    queued: live.rows.length, saved: savedCount,
    lines: toSave.map((r) => ({ line: r.line, status: r.status, expected_total: r.expected_total })),
  });
}

Deno.serve(async (req) => {
  const presented = (req.headers.get("x-cron-secret") ?? "").trim();
  if (!CRON_SECRETS.length) return json({ ok: false, error: "server_misconfigured" }, 503);
  if (!presented || !CRON_SECRETS.includes(presented)) return json({ ok: false, error: "unauthorized" }, 401);

  const body = await req.json().catch(() => ({}));
  const dryRun = body?.dry_run === true;
  // A dry run may pretend to be another moment ({"dry_run": true, "at": "…Z"}), to see what
  // a run before a shift would save. Only a dry run: it saves nothing.
  const at = dryRun && typeof body?.at === "string" ? new Date(body.at) : new Date();
  if (Number.isNaN(at.getTime())) return json({ ok: false, error: "at is not a date" }, 400);
  const ahead = aheadShift(at);
  if (!ahead) {
    const mid = midShift(at);
    if (!mid) return json({ ok: true, skipped: "No shift is at its target time (07:15/19:15) or halfway through." });
    try {
      return await runMidShift(mid, dryRun, presented);
    } catch (e) {
      console.error("[smart-target-ahead midshift]", e);
      return json({ ok: false, date: mid.date, shift: mid.shift, mode: "midshift", error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }
  const { date, shift, minutesSinceStart, final } = ahead;
  // The target is for the whole shift from its start, though the shift began 75 minutes ago.
  const minutesToStart = 0;

  try {
    const { data: saved, error: savedErr } = await admin
      .from("smart_target_forecasts").select("line, expected_total").eq("session_date", date).eq("shift", shift);
    if (savedErr) throw new Error(savedErr.message);
    // A line saved without a number can still get one (Q57a).
    const rowsSaved = (saved ?? []) as { line: number; expected_total: number | null }[];
    const done = new Set(rowsSaved.filter((r) => r.expected_total !== null).map((r) => r.line));
    const saidNothing = new Set(rowsSaved.filter((r) => r.expected_total === null).map((r) => r.line));
    if (done.size >= 6) return json({ ok: true, date, shift, skipped: "Every line already has its forecast." });

    const queue = await readQueue(date, shift, presented);
    if ("error" in queue) {
      // Never save "no jobs" when iTouch did not answer: that would blame the import.
      return json({ ok: false, date, shift, final, error: `iTouch queue not read: ${queue.error}` }, 502);
    }
    if (!dryRun && queue.rows.length) {
      const { error } = await admin.rpc("save_smart_target_queue", { p_date: date, p_shift: shift, p_rows: queue.rows.map(({ description: _d, ...r }) => r) });
      if (error) throw new Error(`Queue not saved: ${error.message}`);
    }

    const { cycles, factors, history, catalogue } = await factorsFor(date);
    const previousSkus = await previousSkusFor(date, shift, catalogue);
    const cleaning = await cleaningFor(catalogue);
    // Codes as the product list knows them, and iTouch's descriptions for the rest (Q85).
    // What the line has logged comes off iTouch's orders, which never say what is made.
    const { snapshots, logged } = await takeOffInputs(date, catalogue);
    const { queue: queued, taken } = takeOffLogged(canonicalQueue(queue.rows, catalogue), snapshots, logged, { date, shift });
    const { rows: forecastRows } = forecastAhead({ date, shift, minutesToStart, final, queue: queued, cycles, factors, history, shownLines: FORECAST_LINES, previousSkus, familyOf: familyWithQueue(catalogue, queued), isSample: skuIsSample(catalogue), cleaningFor: cleaning });
    const rows = forecastRows.map((r) => ({ ...r, notes: [...taken.filter((t) => t.line === r.line).map((t) => t.notes), ...r.notes] }));
    const toSave = rows
      .filter((r) => !done.has(r.line) && (r.expected_total !== null || !saidNothing.has(r.line)))
      .map((r) => ({ ...r, source: "ahead", queue_read_at: new Date().toISOString() }));

    if (dryRun) return json({ ok: true, dry_run: true, date, shift, minutesSinceStart, final, rows: toSave });
    let savedCount = 0;
    if (toSave.length) {
      const { data, error } = await admin.rpc("save_smart_target_forecasts", { p_date: date, p_shift: shift, p_rows: toSave });
      if (error) throw new Error(`Forecasts not saved: ${error.message}`);
      savedCount = (data as { saved?: number } | null)?.saved ?? 0;
    }
    return json({
      ok: true, date, shift, minutesSinceStart, final,
      queued: queue.rows.length, saved: savedCount,
      lines: toSave.map((r) => ({ line: r.line, status: r.status, expected_total: r.expected_total })),
    });
  } catch (e) {
    console.error("[smart-target-ahead]", e);
    return json({ ok: false, date, shift, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
