import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3.23.8";
import { normalizeApiRecord, type NormalizedRecord, type NormalizeWarning } from "./normalize.ts";
import { assessWeek, fetchWeek } from "./fetch_week.ts";

/**
 * Reads the factory's Production RAG workbooks through the external SharePoint
 * reader API (v6.3.0) for one week.
 *
 * The reader lives on a fixed Render host (https URL saved in
 * `system_settings.rag_api_base_url`, editable by an admin). It may be asleep
 * (60-100+ s to wake) and its first workbook read after a change is slow, and it
 * serialises workbook processing behind a lock, answering HTTP 503 "busy" to
 * concurrent requests. So a week is read with ONE request, GET /week/{week_start},
 * bounded by a single deadline that fits inside the 150 s Edge Function idle
 * timeout, with controlled retries on 503. The API key never leaves the server.
 *
 * Modes:
 *  - week   : strictly read-only. Returns the week's records plus a completeness
 *             report; ok is false when the week is incomplete or the source
 *             reported errors.
 *  - sync   : takes the week's synchronisation lease (public.rag_sync_acquire),
 *             reads the week the same way and, only if the source response is
 *             usable, saves it with public.rag_sync_sharepoint_week (lease
 *             re-checked in the saving transaction; field-level, idempotent,
 *             never deletes, never writes nulls, only configured lines, week
 *             exclusions respected, one audit_logs record per sync). If manual
 *             values would be replaced by different SharePoint values nothing
 *             is written and `confirmation_required` is returned with the list
 *             and a token; the dashboard repeats the call with
 *             `confirm_overwrites: <token>` after the user confirms. The lease
 *             is released in `finally` whatever happens.
 *  - capabilities : read-only protocol handshake.
 *  - health / weeks : passthrough checks.
 */

const BodySchema = z.object({
  mode: z.enum(["week", "sync", "health", "weeks", "capabilities"]).default("week"),
  // Monday of the week to pull, yyyy-MM-dd.
  week_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  // Client protocol. The updated dashboard sends 2. Older dashboards send nothing
  // and wrote to the database themselves from `week` records, so they are not
  // given records any more (see client_outdated below).
  protocol: z.number().int().optional(),
  // Token from a previous `confirmation_required` answer, sent after the user
  // confirmed replacing the listed manual values.
  // One-time UUID issued by the database for this user, week, SharePoint data and
  // proposed replacements; valid 10 minutes.
  confirm_overwrites: z.string().uuid().optional(),
});

/** Recorded with each sync in audit_logs. */
const FUNCTION_VERSION = "rag-sharepoint-sync v28";

/** Bumped whenever request/response semantics change; the dashboard checks it. */
const PROTOCOL = 2;

const ALLOWED = ["admin", "manager", "planner", "production_office_admin", "supervisor"];

/** Edge Functions must answer within 150 s; keep retrieval well inside that. */
const RETRIEVAL_BUDGET_MS = 130_000;
/** Do not start persisting after this point; the save must finish inside 150 s. */
const PERSIST_CUTOFF_MS = 140_000;
/**
 * Lease lifetime. Longer than the platform's 150 s hard limit, so the lease
 * covers the whole retrieval + persistence even if `finally` never runs (the
 * isolate is killed); it then expires and the next sync recovers it.
 */
const LEASE_TTL_SECONDS = 180;

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const startedAt = Date.now();

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);

    const authClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: claims, error: claimsErr } = await authClient.auth.getClaims(
      authHeader.replace("Bearer ", ""),
    );
    if (claimsErr || !claims?.claims?.sub) return json({ error: "unauthorized" }, 401);
    const userId = claims.claims.sub as string;

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: roleRows } = await admin.from("user_roles").select("role").eq("user_id", userId);
    const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
    const { data: owner } = await admin.rpc("is_owner", { _uid: userId }).maybeSingle?.() ?? { data: null };
    if (!roles.some((r) => ALLOWED.includes(r)) && owner !== true) {
      return json({ error: "forbidden" }, 403);
    }

    const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return json({ error: "invalid_body", details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { mode } = parsed.data;

    // Read-only handshake: lets the dashboard confirm it is talking to a backend
    // that supports protocol 2 before it ever asks for a sync. Does not call the
    // RAG service.
    if (mode === "capabilities") {
      return json({ ok: true, protocol: PROTOCOL, modes: ["week", "sync", "health", "weeks", "capabilities"] });
    }

    // Older dashboards turned `week` records into a client-side DELETE + upsert.
    // Without protocol 2 they get HTTP 426 and no records: supabase-js returns
    // { data: null, error } for any non-2xx answer, so the old code fails before
    // it reaches its delete, and there is nothing to upsert. The database policy
    // rag_weekly_no_client_delete additionally blocks browser deletes outright.
    if ((mode === "week" || mode === "sync") && parsed.data.protocol !== PROTOCOL) {
      return json({
        ok: false,
        error: "client_outdated",
        protocol: PROTOCOL,
        message: "This page is out of date. Reload the dashboard to use the updated SharePoint sync.",
      }, 426);
    }

    // Tolerate a value pasted as "RAG_API_KEY=..." or with stray quotes/whitespace.
    const apiKey = (Deno.env.get("RAG_API_KEY") ?? "")
      .trim()
      .replace(/^RAG_API_KEY\s*=\s*/i, "")
      .replace(/^["']|["']$/g, "")
      .trim();
    if (!apiKey) {
      return json({
        error: "not_configured",
        message: "The SharePoint RAG service access key is not configured.",
      });
    }

    const { data: settings } = await admin
      .from("system_settings")
      .select("rag_api_base_url")
      .limit(1)
      .maybeSingle();
    const base = String(settings?.rag_api_base_url ?? "").trim().replace(/\/+$/, "");
    if (!base) {
      return json({
        error: "not_configured",
        message: "The SharePoint RAG service address is not set. An admin can set it in Settings.",
      });
    }

    // An unavailable reader is an operational state the board knows how to display,
    // not a crash in this function. Return a structured 200 response so the preview
    // runtime does not turn an expected downstream outage into a blank-screen 502.
    const unreachable = (details: unknown) =>
      json({
        ok: false,
        error: "unreachable",
        message: `The SharePoint RAG service at ${base} is not responding. It may be waking up — wait a minute and try again. If it keeps failing, check the service on Render or update the address in Settings.`,
        details,
      });

    if (mode === "health" || mode === "weeks") {
      try {
        const res = await fetch(`${base}${mode === "health" ? "/health" : "/weeks"}`, {
          headers: { "x-api-key": apiKey, Accept: "application/json" },
          signal: AbortSignal.timeout(110_000),
        });
        if (!res.ok) throw new Error(`RAG service replied ${res.status}: ${(await res.text()).slice(0, 200)}`);
        const payload = await res.json();
        return json(mode === "health" ? { ok: true, base, health: payload } : { ok: true, base, ...payload });
      } catch (e) {
        return unreachable((e as Error).message);
      }
    }

    const weekStart = parsed.data.week_start;
    if (!weekStart) return json({ error: "week_start is required" }, 400);

    // ---- sync: take this week's lease before doing anything else ----
    // Unique per request; only this token can release the lease or save under it.
    const leaseHolder = crypto.randomUUID();
    let leaseHeld = false;
    if (mode === "sync") {
      const { data: lease, error: leaseErr } = await admin.rpc("rag_sync_acquire", {
        _week_start: weekStart,
        _holder: leaseHolder,
        _user: userId,
        _ttl_seconds: LEASE_TTL_SECONDS,
      });
      if (leaseErr || !lease) {
        console.error("rag-sharepoint-sync lease error", leaseErr?.message);
        return json({
          ok: false,
          status: "failed",
          error: "lock_unavailable",
          message: "Could not start the synchronisation (lock unavailable). Nothing was saved.",
          week_start: weekStart,
        });
      }
      const l = lease as { acquired: boolean; held_since?: string; expires_at?: string };
      if (!l.acquired) {
        return json({
          ok: false,
          status: "in_progress",
          error: "sync_in_progress",
          message: "Synchronisation already in progress for this week. Wait for it to finish, then refresh.",
          week_start: weekStart,
          in_progress_since: l.held_since,
          lock_expires_at: l.expires_at,
        });
      }
      leaseHeld = true;
    }

    try {
      const emptySync = { received: 0, shift_entries: 0, inserted: 0, updated: 0, unchanged: 0, skipped: 0, failed: 0 };

      // ---- expected coverage comes from configuration (lines.rag_sharepoint_sync) ----
      const { data: lineRows, error: linesErr } = await admin
        .from("lines")
        .select("name")
        .eq("active", true)
        .eq("rag_sharepoint_sync", true);
      if (linesErr || !lineRows) {
        console.error("rag-sharepoint-sync configuration error", linesErr?.message);
        return json({
          ok: false,
          status: "failed",
          error: "configuration_unavailable",
          message: "The list of SharePoint-integrated lines could not be read. Nothing was saved.",
          week_start: weekStart,
          ...(mode === "sync" ? { sync: emptySync } : { count: 0, records: [], errors: [] }),
        });
      }
      const integratedLines = (lineRows as { name: string }[]).map((l) => l.name);

      // ---- one weekly request, bounded by a single deadline, retries on 503 ----
      const fetched = await fetchWeek({ base, apiKey, weekStart, deadline: startedAt + RETRIEVAL_BUDGET_MS });

      if (!fetched.ok) {
        console.warn("rag-sharepoint-sync retrieval failed", JSON.stringify({
          mode, week_start: weekStart, error: fetched.error, attempts: fetched.attempts.map((a) => [a.attempt, a.status, a.ms]),
        }));
        if (fetched.error === "timeout" || fetched.error === "network_error") {
          return unreachable({ message: fetched.message, attempts: fetched.attempts });
        }
        return json({
          ok: false,
          status: "failed",
          error: fetched.error === "busy" ? "source_busy" : "source_error",
          message: fetched.error === "busy"
            ? "The SharePoint RAG service is busy processing the workbook. Nothing was saved. Try again in a minute."
            : fetched.message,
          week_start: weekStart,
          retrieval: { attempts: fetched.attempts },
          ...(mode === "sync" ? { sync: emptySync } : { count: 0, records: [], errors: [{ date: weekStart, error: fetched.message }] }),
        });
      }

      const week = assessWeek(fetched.payload, weekStart, integratedLines);
      const records = week.records;
      const retrieval = {
        attempts: fetched.attempts,
        usable: week.usable,
        days: week.days,
        blocking: week.blocking,
        lines_expected: week.lines_expected,
        lines_ignored: week.lines_ignored,
        lines_by_date: week.lines_by_date,
        lines_missing: week.lines_missing,
        duplicates: week.duplicates,
        out_of_range: week.out_of_range,
        source_errors: week.source_errors,
        source_keys: week.source_keys,
      };
      // Same shape the dashboard has always read: [{ date, error }].
      const errors = [
        ...week.source_errors.map((e) => ({ date: e.date ?? weekStart, error: typeof e.error === "string" ? e.error : JSON.stringify(e.error) })),
        ...week.blocking.filter((b) => !b.startsWith("source reported")).map((b) => ({ date: weekStart, error: b })),
      ];

      if (mode === "week") {
        // Strictly read-only: nothing below this point is reached in week mode.
        return json({
          ok: week.usable,
          status: week.usable ? "complete" : "failed",
          ...(week.usable ? {} : {
            error: "source_error",
            message: `SharePoint returned an incomplete or invalid week: ${week.problems.join("; ")}.`,
          }),
          week_start: weekStart,
          count: records.length,
          records,
          errors,
          retrieval,
        });
      }

      // ---- mode === "sync" ----
      if (!week.usable) {
        // Source failure: save nothing at all.
        return json({
          ok: false,
          status: "failed",
          error: "source_error",
          message: `SharePoint returned an incomplete or invalid week, so nothing was saved: ${week.blocking.join("; ")}.`,
          week_start: weekStart,
          sync: { ...emptySync, received: records.length },
          retrieval,
          errors,
        });
      }

      // One API record per line per date -> a DAY and a NIGHT entry. Dates with no
      // records are not sent at all, so their existing rows are left untouched.
      const normalized: NormalizedRecord[] = [];
      const warnings: NormalizeWarning[] = [];
      for (const raw of records) {
        const { entries, warnings: w } = normalizeApiRecord(raw, weekStart);
        normalized.push(...entries);
        warnings.push(...w);
      }
      const withAnyValue = normalized.filter((r) =>
        r.plan_qty !== null || r.actual_qty !== null || r.upm_target !== null ||
        r.upm_actual !== null || r.downtime_min !== null
      ).length;

      if (withAnyValue === 0) {
        return json({
          ok: false,
          status: "failed",
          error: "no_source_values",
          message: "SharePoint returned the week, but no DAY or NIGHT values for plan, actual, UPM or downtime. Nothing was saved.",
          week_start: weekStart,
          sync: { ...emptySync, received: records.length, shift_entries: normalized.length },
          retrieval,
          warnings,
        });
      }

      if (Date.now() - startedAt > PERSIST_CUTOFF_MS) {
        return json({
          ok: false,
          status: "failed",
          error: "time_budget_exceeded",
          message: "Retrieving the week took too long to save it safely in this request. Nothing was saved. Try again.",
          week_start: weekStart,
          sync: { ...emptySync, received: records.length, shift_entries: normalized.length },
          retrieval,
        });
      }

      // Non-confidential source details for the audit record (no URLs, item ids or file names).
      const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
      const recObjs = records as Record<string, unknown>[];
      const context = {
        function: FUNCTION_VERSION,
        week_commencing: str(recObjs[0]?.week_commencing) ?? weekStart,
        sheets: [...new Set(recObjs.map((r) => str(r?.sheet)).filter((x): x is string => !!x))],
        source_modified: recObjs.map((r) => str(r?.source_modified)).filter((x): x is string => !!x).sort().at(-1) ?? null,
        api_records: records.length,
        attempts: fetched.attempts.length,
        withheld_values: warnings.length,
      };

      // The only write path: lease re-checked and locked in the saving transaction,
      // manual overwrites require the confirmation token, one audit record per sync.
      const { data: summary, error: saveErr } = await admin.rpc("rag_sync_sharepoint_week", {
        _records: normalized,
        _week_start: weekStart,
        _user: userId,
        _holder: leaseHolder,
        _confirm_token: parsed.data.confirm_overwrites ?? null,
        _context: context,
      });

      if (saveErr || !summary) {
        const leaseLost = (saveErr?.message ?? "").includes("rag_sync_lease_not_held");
        console.error("rag-sharepoint-sync save failed", saveErr?.message);
        return json({
          ok: false,
          status: "failed",
          error: leaseLost ? "lock_lost" : "save_failed",
          message: leaseLost
            ? "The synchronisation lock expired before saving, so nothing was saved. Try again."
            : "SharePoint data was retrieved but could not be saved. No changes were applied.",
          details: saveErr?.message ?? "no result from database",
          week_start: weekStart,
          sync: { ...emptySync, received: records.length, shift_entries: normalized.length, failed: normalized.length },
          retrieval,
          warnings,
        });
      }

      type FieldChange = {
        field: string; old: unknown; new: unknown; old_source: string | null; kind: string;
        provenance?: "manual_entry" | "floor_derived" | "unverified" | null; floor_total?: number | null;
      };
      const s = summary as {
        status: "applied" | "confirmation_required" | "preview";
        received: number; inserted?: number; updated?: number; unchanged?: number; skipped?: number; failed?: number;
        planned?: { insert: number; update: number; unchanged: number; skipped: number; failed: number };
        fields?: Record<string, number>;
        manual_overwrites?: ({ entry_date: string; line: string; shift: string; set_by?: string; note?: string } & FieldChange)[];
        confirm_token?: string; confirm_expires_at?: string; reason?: string;
        manual_overwrite_confirmed?: boolean;
        skipped_records: unknown[]; failed_records: unknown[]; changes?: unknown[]; audit_id?: string;
      };

      if (s.status === "confirmation_required") {
        // Nothing was written. The dashboard shows the grouped list and, if the user
        // confirms, repeats the call with confirm_overwrites = confirm_token.
        const groups = groupOverwrites(s.manual_overwrites ?? []);
        console.log("rag-sharepoint-sync confirmation required", JSON.stringify({
          week_start: weekStart, reason: s.reason, token_sent: !!parsed.data.confirm_overwrites,
          counts: Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, g.items.length])),
        }));
        return json({
          ok: false,
          status: "confirmation_required",
          error: "confirmation_required",
          reason: s.reason,
          message: `${CONFIRM_REASON[s.reason ?? "not_confirmed"] ?? CONFIRM_REASON.not_confirmed} ${describeGroups(groups)} Nothing has been saved.`,
          week_start: weekStart,
          confirm_token: s.confirm_token,
          confirm_expires_at: s.confirm_expires_at,
          // Grouped for the dialog: values typed in the app are kept apart from
          // actuals that came from floor (InTouch) data and from unverified ones.
          overwrite_groups: groups,
          manual_overwrites: s.manual_overwrites ?? [],
          planned: s.planned,
          warnings,
          retrieval,
        });
      }

      // Fields with a source value that could not be stored safely (e.g. downtime of
      // unverified unit). Excel errors / blanks are "no value" in the source, not failures.
      const fieldsNotStored = warnings.filter((w) => w.reason.startsWith("downtime not stored") || w.reason.startsWith("not a number")).length;

      console.log("rag-sharepoint-sync", JSON.stringify({
        week_start: weekStart, received: records.length, shift_entries: s.received,
        inserted: s.inserted, updated: s.updated, unchanged: s.unchanged,
        skipped: s.skipped, failed: s.failed, fields: s.fields, fields_not_stored: fieldsNotStored,
        audit_id: s.audit_id, attempts: fetched.attempts.length, ms: Date.now() - startedAt,
      }));

      const reasons: string[] = [];
      if (s.failed) reasons.push(`${s.failed} shift entr${s.failed === 1 ? "y" : "ies"} could not be saved`);
      if (fieldsNotStored) reasons.push(`${fieldsNotStored} source value(s) were not stored (see warnings)`);
      const status = reasons.length === 0
        ? "success"
        : ((s.inserted ?? 0) + (s.updated ?? 0) + (s.unchanged ?? 0) > 0 ? "partial" : "failed");

      return json({
        ok: status === "success",
        status,
        ...(status === "success" ? {} : { error: "sync_incomplete", message: `Sync ${status}: ${reasons.join("; ")}.` }),
        week_start: weekStart,
        sync: {
          // API records (one per line per date) and the DAY/NIGHT entries made from them.
          // The counts below are per shift entry.
          received: records.length,
          shift_entries: s.received,
          inserted: s.inserted,
          updated: s.updated,
          unchanged: s.unchanged,
          skipped: s.skipped,
          failed: s.failed,
          fields_not_stored: fieldsNotStored,
        },
        // Per field: SharePoint values updated vs manual values overwritten vs floor-derived
        // actuals replaced vs automatic (smart target / workbook) values vs ownership only.
        fields: s.fields,
        // From the database: true only when a confirmation was actually consumed.
        manual_overwrite_confirmed: s.manual_overwrite_confirmed === true,
        audit_id: s.audit_id,
        skipped_records: s.skipped_records,
        failed_records: s.failed_records,
        changes: s.changes,
        warnings,
        retrieval,
      });
    } finally {
      // Always release, on success, failure or exception. Only our own token can.
      if (leaseHeld) {
        const { error: relErr } = await admin.rpc("rag_sync_release", { _week_start: weekStart, _holder: leaseHolder });
        if (relErr) console.error("rag-sharepoint-sync lease release failed (expires automatically)", relErr.message);
      }
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

// ---- confirmation dialog helpers -----------------------------------------------
const CONFIRM_REASON: Record<string, string> = {
  not_confirmed: "Confirmation needed.",
  token_issued_to_another_user: "That confirmation belongs to another user. Please review and confirm yourself.",
  token_for_another_week: "That confirmation was for another week. Please review this week's list.",
  sharepoint_data_changed: "SharePoint data changed since you confirmed. Please review the updated list.",
  proposed_changes_changed: "Values in the app changed since you confirmed. Please review the updated list.",
  token_expired: "Your confirmation expired (10 minutes). Please review again.",
  token_already_used: "That confirmation was already used. Please review again.",
  unknown_token: "The confirmation was not recognised. Please review again.",
};

type Overwrite = { entry_date: string; line: string; shift: string; field: string; old: unknown; new: unknown;
  provenance?: string | null; floor_total?: number | null; set_by?: string | null };
type Group = { label: string; description: string; items: Overwrite[] };

export function groupOverwrites(list: Overwrite[]): Record<string, Group> {
  const g: Record<string, Group> = {
    manual_plans: { label: "Manually entered plans", description: "Plan values typed in the app.", items: [] },
    manual_actuals: { label: "Manually entered actuals", description: "Actual values typed in the app; no floor data exists for these shifts.", items: [] },
    floor_actuals: { label: "Actuals from floor data", description: "Actual values calculated automatically from InTouch / floor production records (not typed by anyone).", items: [] },
    unverified_actuals: { label: "Actuals of uncertain origin", description: "Actual values that differ from the current floor total; they may have been typed or the floor data changed later.", items: [] },
  };
  for (const o of list) {
    const key = o.field === "plan_qty" ? "manual_plans"
      : o.provenance === "floor_derived" ? "floor_actuals"
      : o.provenance === "unverified" ? "unverified_actuals"
      : "manual_actuals";
    g[key].items.push(o);
  }
  return g;
}

export function describeGroups(g: Record<string, Group>): string {
  const n = (k: string) => g[k]?.items.length ?? 0;
  const typed = n("manual_plans") + n("manual_actuals");
  const parts: string[] = [];
  if (typed) parts.push(`${typed} manually entered value${typed === 1 ? "" : "s"}`);
  if (n("floor_actuals")) parts.push(`${n("floor_actuals")} actual${n("floor_actuals") === 1 ? "" : "s"} taken from floor data`);
  if (n("unverified_actuals")) parts.push(`${n("unverified_actuals")} actual${n("unverified_actuals") === 1 ? "" : "s"} of uncertain origin`);
  if (!parts.length) return "";
  const list = parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0];
  return `${list} would be replaced by different SharePoint values.`;
}
