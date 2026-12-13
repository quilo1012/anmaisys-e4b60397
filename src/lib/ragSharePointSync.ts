import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/invokeFunction";
import { mapRagApiRecords, type RagApiRecord } from "@/lib/ragApiMapping";
import type { Role } from "@/lib/permissions";

/**
 * "Sync from SharePoint", protocol 2 (rag-sharepoint-sync v28).
 *
 * The browser no longer writes RAG plan/actual figures from SharePoint. It asks the
 * server to do it (`mode: "sync"`), and the server checks, writes and audits in one
 * database transaction:
 *   - only lines configured as SharePoint-integrated (`lines.rag_sharepoint_sync`);
 *   - a blank in SharePoint never overwrites, a 0 is a value;
 *   - notes and week exclusions are left alone;
 *   - nothing is ever deleted;
 *   - one sync per week at a time;
 *   - values typed in the app, or worked out from floor data, are only replaced after
 *     the person confirms the exact list (see `RagSyncConfirmDialog`).
 *
 * Opening or refreshing the board never syncs. `mode: "week"` is read-only and is used
 * here only to read SharePoint's comments after a successful sync.
 */

export const RAG_SYNC_PROTOCOL = 2;
export const RAG_SYNC_FUNCTION = "rag-sharepoint-sync";

/**
 * Who the server lets run a sync (the function's `ALLOWED`; the owner too). The button
 * is shown only to them, so nobody is offered an action the server will refuse. The
 * server checks again on every call, so this list is a convenience, not the guard.
 */
export const RAG_SYNC_ROLES: readonly Role[] = ["admin", "manager", "planner", "production_office_admin", "supervisor"];

export function canRunRagSync(role: Role | null | undefined, isOwner = false): boolean {
  return isOwner || (!!role && RAG_SYNC_ROLES.includes(role));
}

// ---- server response shapes ------------------------------------------------------

export type OverwriteItem = {
  entry_date: string;
  line: string;
  shift: string;
  field: "plan_qty" | "actual_qty" | string;
  old: number | null;
  new: number | null;
  old_source?: string | null;
  kind?: string;
  provenance?: "manual_entry" | "floor_derived" | "unverified" | null;
  floor_total?: number | null;
  set_by?: string | null;
};

export type OverwriteGroupKey = "manual_plans" | "manual_actuals" | "floor_actuals" | "unverified_actuals";
export const OVERWRITE_GROUP_ORDER: OverwriteGroupKey[] = ["manual_plans", "manual_actuals", "floor_actuals", "unverified_actuals"];

export type OverwriteGroup = { label: string; description: string; items: OverwriteItem[] };

export type SyncCounts = {
  received: number;
  shift_entries?: number;
  inserted: number;
  updated: number;
  unchanged: number;
  skipped: number;
  failed: number;
  fields_not_stored?: number;
};

export type SyncFieldCounts = Partial<Record<
  | "sharepoint_values_updated"
  | "manual_values_overwritten"
  | "floor_values_replaced"
  | "actuals_recalculated_from_floor"
  | "automatic_values_replaced"
  | "ownership_adopted"
  | "untracked_values_updated",
  number
>>;

export type SyncWarning = { date?: string; line?: string; shift?: string; field?: string; reason: string; value?: unknown };
export type SyncRecordNote = { entry_date?: string; line?: string; shift?: string; reason?: string; index?: number };

export type ConfirmationNeeded = {
  kind: "confirm";
  weekStart: string;
  reason: string;
  message: string;
  token: string;
  expiresAt: string | null;
  groups: Record<OverwriteGroupKey, OverwriteGroup>;
  planned?: { insert: number; update: number; unchanged: number; skipped: number; failed: number };
};

export type SyncResult = {
  kind: "result";
  weekStart: string;
  status: "success" | "partial" | "failed";
  message: string | null;
  counts: SyncCounts;
  fields: SyncFieldCounts;
  manualOverwriteConfirmed: boolean;
  auditId: string | null;
  skipped: SyncRecordNote[];
  failed: SyncRecordNote[];
  warnings: SyncWarning[];
};

export type SyncError = {
  kind: "error";
  weekStart: string;
  /** The server's machine tag (`sync_in_progress`, `source_busy`, `client_outdated`…). */
  code: string;
  message: string;
  /** True when nothing can have been saved by this attempt. */
  nothingSaved: boolean;
};

export type SyncOutcome = ConfirmationNeeded | SyncResult | SyncError;

// ---- messages for codes the person can act on -------------------------------------

const ERROR_TEXT: Record<string, string> = {
  backend_outdated:
    "The server has not been updated for the new SharePoint sync yet, so nothing was synced. Try again after the update.",
  client_outdated: "This page is out of date. Reload the dashboard to use the updated SharePoint sync.",
  forbidden: "Your role cannot run a SharePoint sync.",
  unauthorized: "Your session has expired. Sign in again.",
  sync_in_progress: "A sync for this week is already running. Wait for it to finish, then refresh.",
};

/** Codes after which the server is known not to have written anything. */
const NOTHING_SAVED = new Set([
  "backend_outdated", "client_outdated", "forbidden", "unauthorized", "invalid_body", "sync_in_progress",
  "lock_unavailable", "configuration_unavailable", "source_busy", "source_error", "unreachable", "not_configured",
  "no_source_values", "time_budget_exceeded", "save_failed", "lock_lost", "network_error",
]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Payload = Record<string, any>;

/** The body of the answer, whether it came back as 2xx or as an error with `details`. */
function bodyOf(data: unknown, error: unknown): Payload | null {
  if (data && typeof data === "object") return data as Payload;
  const details = (error as { details?: unknown } | null)?.details;
  if (details && typeof details === "object") return details as Payload;
  return null;
}

function toError(weekStart: string, code: string, message: string | undefined): SyncError {
  return {
    kind: "error",
    weekStart,
    code,
    message: ERROR_TEXT[code] ?? message ?? "The SharePoint sync did not complete. Nothing was saved.",
    nothingSaved: NOTHING_SAVED.has(code),
  };
}

function emptyGroups(): Record<OverwriteGroupKey, OverwriteGroup> {
  return {
    manual_plans: { label: "Manually entered plans", description: "Plan values typed in the app.", items: [] },
    manual_actuals: { label: "Manually entered actuals", description: "Actual values typed in the app.", items: [] },
    floor_actuals: { label: "Actuals from floor data", description: "Actual values calculated from floor production records.", items: [] },
    unverified_actuals: { label: "Actuals of uncertain origin", description: "Actual values that differ from the current floor total.", items: [] },
  };
}

/** Groups as the server sent them; any missing group is present and empty. */
function readGroups(raw: unknown): Record<OverwriteGroupKey, OverwriteGroup> {
  const out = emptyGroups();
  if (raw && typeof raw === "object") {
    for (const key of OVERWRITE_GROUP_ORDER) {
      const g = (raw as Record<string, Partial<OverwriteGroup>>)[key];
      if (g) {
        out[key] = {
          label: typeof g.label === "string" ? g.label : out[key].label,
          description: typeof g.description === "string" ? g.description : out[key].description,
          items: Array.isArray(g.items) ? (g.items as OverwriteItem[]) : [],
        };
      }
    }
  }
  return out;
}

/**
 * Turns whatever the function answered into one of three outcomes. Anything that is not
 * a recognisable confirmation or result is an error: a sync is never shown as done
 * unless the server said what it saved.
 */
export function interpretSyncResponse(weekStart: string, data: unknown, error: unknown): SyncOutcome {
  const p = bodyOf(data, error);
  if (!p) {
    const msg = (error as { message?: string } | null)?.message;
    return toError(weekStart, "network_error", msg ? `Could not reach the sync service: ${msg}` : undefined);
  }
  if (p.status === "confirmation_required" && typeof p.confirm_token === "string") {
    return {
      kind: "confirm",
      weekStart,
      reason: String(p.reason ?? "not_confirmed"),
      message: String(p.message ?? "Some values typed in the app would be replaced. Nothing has been saved."),
      token: p.confirm_token,
      expiresAt: typeof p.confirm_expires_at === "string" ? p.confirm_expires_at : null,
      groups: readGroups(p.overwrite_groups),
      planned: p.planned,
    };
  }
  // A refusal before anything was written (source busy, invalid week, lock, save failed…)
  // also carries an empty `sync` block; it is an error, not a result with zero counts.
  if (p.status === "failed" && typeof p.error === "string" && NOTHING_SAVED.has(p.error)) {
    return toError(weekStart, p.error, typeof p.message === "string" ? p.message : undefined);
  }
  if ((p.status === "success" || p.status === "partial" || p.status === "failed") && p.sync && typeof p.sync === "object") {
    return {
      kind: "result",
      weekStart,
      status: p.status,
      message: typeof p.message === "string" ? p.message : null,
      counts: {
        received: Number(p.sync.received ?? 0),
        shift_entries: p.sync.shift_entries,
        inserted: Number(p.sync.inserted ?? 0),
        updated: Number(p.sync.updated ?? 0),
        unchanged: Number(p.sync.unchanged ?? 0),
        skipped: Number(p.sync.skipped ?? 0),
        failed: Number(p.sync.failed ?? 0),
        fields_not_stored: p.sync.fields_not_stored,
      },
      fields: (p.fields ?? {}) as SyncFieldCounts,
      manualOverwriteConfirmed: p.manual_overwrite_confirmed === true,
      auditId: typeof p.audit_id === "string" ? p.audit_id : null,
      skipped: Array.isArray(p.skipped_records) ? p.skipped_records : [],
      failed: Array.isArray(p.failed_records) ? p.failed_records : [],
      warnings: Array.isArray(p.warnings) ? p.warnings : [],
    };
  }
  return toError(weekStart, typeof p.error === "string" ? p.error : "unexpected_response",
    typeof p.message === "string" ? p.message : (error as { message?: string } | null)?.message);
}

/**
 * Read-only handshake. A server that does not speak protocol 2 (the previous version,
 * which still has a browser-driven write path) is never asked to sync.
 */
export async function checkRagSyncBackend(): Promise<{ ok: true } | { ok: false; error: SyncError }> {
  const { data, error } = await invokeFunction<Payload>(RAG_SYNC_FUNCTION, { mode: "capabilities" });
  const p = bodyOf(data, error);
  if (p?.protocol === RAG_SYNC_PROTOCOL && p.ok === true) return { ok: true };
  if (p?.error === "forbidden" || p?.error === "unauthorized") return { ok: false, error: toError("", p.error, p.message) };
  return { ok: false, error: toError("", "backend_outdated", undefined) };
}

/** Asks the server to sync one week. `confirmToken` only after the person confirmed the list. */
export async function requestRagSync(weekStart: string, confirmToken?: string): Promise<SyncOutcome> {
  const handshake = await checkRagSyncBackend();
  if ("error" in handshake) return { ...handshake.error, weekStart };
  const body: Payload = { mode: "sync", protocol: RAG_SYNC_PROTOCOL, week_start: weekStart };
  if (confirmToken) body.confirm_overwrites = confirmToken;
  const { data, error } = await invokeFunction<Payload>(RAG_SYNC_FUNCTION, body);
  return interpretSyncResponse(weekStart, data, error);
}

// ---- SharePoint comments: fill empty only -----------------------------------------

export type CommentCopyOutcome =
  | { status: "skipped"; reason: string }
  | { status: "done"; added: number; filledBlank: number; keptExisting: number }
  | { status: "failed"; reason: string };

type CommentRow = { line: string; entry_date: string; week_start: string; comment: string };

/**
 * Copies SharePoint's per-line daily comments into the board, only where the board has
 * no comment yet (owner's decision, 13/12/2026). A comment typed in the app is never
 * replaced; a new one is inserted with "do nothing on conflict", and a blank one is
 * filled only while it is still blank, so a comment typed meanwhile also survives.
 */
export async function fillEmptyRagComments(
  weekStart: string,
  weekEnd: string,
  boardLines: string[],
  userId: string | null,
): Promise<CommentCopyOutcome> {
  const { data, error } = await invokeFunction<Payload>(RAG_SYNC_FUNCTION, {
    mode: "week", protocol: RAG_SYNC_PROTOCOL, week_start: weekStart,
  });
  const p = bodyOf(data, error);
  if (!p || error || p.ok !== true || !Array.isArray(p.records)) {
    return { status: "failed", reason: (p?.message as string) || (error as { message?: string } | null)?.message || "SharePoint comments could not be read." };
  }
  const mapped = mapRagApiRecords(p.records as RagApiRecord[], boardLines);
  const wanted: CommentRow[] = mapped.comments
    .filter((c) => c.comment.trim() && c.entry_date >= weekStart && c.entry_date <= weekEnd)
    .map((c) => ({ line: c.line, entry_date: c.entry_date, week_start: c.week_start, comment: c.comment.trim() }));
  if (!wanted.length) return { status: "done", added: 0, filledBlank: 0, keptExisting: 0 };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- table not in the generated types' narrow helpers used here
  const comments = () => (supabase as any).from("rag_weekly_comments");
  const { data: existing, error: readErr } = await comments()
    .select("line, entry_date, comment")
    .gte("entry_date", weekStart)
    .lte("entry_date", weekEnd);
  if (readErr) return { status: "failed", reason: readErr.message };

  const key = (r: { line: string; entry_date: string }) => `${r.line}|${r.entry_date}`;
  // The stored text exactly as it is, so a blank is filled only if it is still that blank.
  const have = new Map<string, string>(((existing ?? []) as { line: string; entry_date: string; comment: string | null }[])
    .map((r) => [key(r), r.comment ?? ""]));
  const now = new Date().toISOString();
  const toInsert = wanted.filter((c) => !have.has(key(c)));
  const toFill = wanted.filter((c) => have.has(key(c)) && (have.get(key(c)) ?? "").trim() === "");
  const keptExisting = wanted.length - toInsert.length - toFill.length;

  if (toInsert.length) {
    const { error: insErr } = await comments()
      .upsert(toInsert.map((c) => ({ ...c, updated_by: userId, updated_at: now })), { onConflict: "line,entry_date", ignoreDuplicates: true });
    if (insErr) return { status: "failed", reason: insErr.message };
  }
  for (const c of toFill) {
    const { error: updErr } = await comments()
      .update({ comment: c.comment, updated_by: userId, updated_at: now })
      .eq("line", c.line)
      .eq("entry_date", c.entry_date)
      .eq("comment", have.get(key(c)) ?? "");
    if (updErr) return { status: "failed", reason: updErr.message };
  }
  return { status: "done", added: toInsert.length, filledBlank: toFill.length, keptExisting };
}
