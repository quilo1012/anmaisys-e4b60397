import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bot, CheckCircle2, ClipboardCheck, History, Loader2, Repeat, Search, ShieldAlert, XCircle, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { londonTime } from "@/lib/punches";
import { addDays, dayLabel, londonDay, londonInputToIso, londonInputValue } from "@/lib/londonDates";
import {
  applyFilter, auditLine, FILTER_LABEL, filterCounts, justificationError, KIND_LABEL, occurrenceSummary, REVIEW_FILTERS,
  STATUS_LABEL, STATUS_TONE, bulkResultLine, runHealthOf, type AuditRow, type BulkResult, type Occurrence, type OccurrenceStatus, type ReviewFilter, type RunRow,
} from "@/lib/breakCompliance";

/**
 * Clock & Breaks → Compliance (BLOCO 190): the supervisor's dashboard.
 *
 * Every occurrence the monitor found, by status — Open, Approved exception,
 * Registration error, Rejected — and the people who are a Recurring pattern. A decision
 * always carries a justification; a registration error may carry corrected break times,
 * which are stored beside the original punch, never over it. Everything lands in the
 * audit trail (`break_compliance_audit`), which nobody can edit or delete.
 */

const STAMP = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const stamp = (iso: string) => STAMP.format(new Date(iso));

const FILTER_ICON: Record<ReviewFilter, LucideIcon> = {
  open: AlertTriangle, approved_exception: CheckCircle2, registration_error: ClipboardCheck, rejected: XCircle, recurring: Repeat,
};

/** The audit trail, for one occurrence or one person. */
export function ComplianceHistoryList({ occurrenceId, employeeId, limit = 100 }: { occurrenceId?: string; employeeId?: string; limit?: number }) {
  const history = useQuery({
    queryKey: ["break_compliance", "history", occurrenceId ?? null, employeeId ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_compliance_history", { p_occurrence: occurrenceId, p_employee: employeeId, p_limit: limit });
      if (error) throw error;
      return (data ?? []) as unknown as AuditRow[];
    },
  });
  if (history.isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading history…</div>;
  if (history.error) return <p className="text-sm text-destructive">Could not read the history: {(history.error as Error).message}</p>;
  if ((history.data ?? []).length === 0) return <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>;
  return (
    <ol className="space-y-2 text-sm">
      {(history.data ?? []).map((a) => (
        <li key={a.id} className="rounded-md border p-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{auditLine(a, londonTime)}</span>
            <span className="text-xs text-muted-foreground">{stamp(a.at)} · {a.actor_name ?? "Unknown user"}</span>
          </div>
          {a.justification && <p className="mt-1 text-xs text-muted-foreground">“{a.justification}”</p>}
        </li>
      ))}
    </ol>
  );
}

/** Decide on one occurrence. Only offered to someone with breaks.review; the database checks again. */
export function OccurrenceDecisionDialog({ occurrence, onClose }: { occurrence: Occurrence | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<OccurrenceStatus>("approved_exception");
  const [justification, setJustification] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const facts = occurrence?.latest ?? {};

  useEffect(() => {
    if (!occurrence) return;
    setStatus(occurrence.status === "open" ? "approved_exception" : "open");
    setJustification("");
    setStart(londonInputValue(occurrence.latest.break_start));
    setEnd(londonInputValue(occurrence.latest.break_end ?? null));
    setFormError(null);
  }, [occurrence]);

  const decide = useMutation({
    mutationFn: async () => {
      const err = justificationError(justification);
      if (err) throw new Error(err);
      // The boxes are London time (`londonDates`), whatever zone this device is set to.
      const changed = (value: string, was: string | null | undefined) => {
        if (!value || value === londonInputValue(was)) return undefined;
        const iso = londonInputToIso(value);
        if (!iso) throw new Error("Type a full date and time");
        return iso;
      };
      const corrStart = status === "registration_error" ? changed(start, facts.break_start) : undefined;
      const corrEnd = status === "registration_error" ? changed(end, facts.break_end ?? null) : undefined;
      const { error } = await supabase.rpc("break_occurrence_decide", {
        p_id: occurrence!.id, p_status: status, p_justification: justification.trim(),
        p_corrected_start: corrStart, p_corrected_end: corrEnd,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`Saved: ${STATUS_LABEL[status]}`);
      qc.invalidateQueries({ queryKey: ["break_compliance"] });
      onClose();
    },
    onError: (e: Error) => setFormError(e.message),
  });

  const choices: OccurrenceStatus[] = ["approved_exception", "registration_error", "rejected", "open"];
  return (
    <Dialog open={!!occurrence} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{occurrence?.full_name} · {occurrence && KIND_LABEL[occurrence.kind]}</DialogTitle>
          <DialogDescription>
            {occurrence && `${dayLabel(occurrence.work_date)} · now ${STATUS_LABEL[occurrence.status]}`}
          </DialogDescription>
        </DialogHeader>
        {occurrence && (
          <div className="space-y-4">
            <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2">
              {(() => {
                // One block when nothing moved since detection; two when the facts changed
                // (a break still running, a correction, overtime approved later).
                const now = occurrenceSummary(occurrence.kind, occurrence.latest, londonTime);
                const then = occurrenceSummary(occurrence.kind, occurrence.original, londonTime);
                return then === now ? (
                  <div className="sm:col-span-2"><p className="text-xs text-muted-foreground">What happened</p><p>{now}</p>
                    <p className="text-xs text-muted-foreground">Detected {stamp(occurrence.detected_at)}</p></div>
                ) : (
                  <>
                    <div><p className="text-xs text-muted-foreground">As detected</p><p>{then}</p>
                      <p className="text-xs text-muted-foreground">Detected {stamp(occurrence.detected_at)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Now</p><p>{now}</p></div>
                  </>
                );
              })()}
              <div className="sm:col-span-2">
                {occurrence.latest.still_applies === false && <p className="text-xs font-medium text-sky-700">No longer applies after a correction or approved overtime.</p>}
                {occurrence.recurring && <p className="text-xs font-medium text-destructive">Recurring pattern: {occurrence.recent_count} open or rejected recently.</p>}</div>
              <div className="sm:col-span-2 text-xs text-muted-foreground">
                Original punches: {londonTime(occurrence.latest.original_break_start ?? occurrence.original.break_start ?? null)}–{occurrence.latest.original_break_end ? londonTime(occurrence.latest.original_break_end) : "not ended"}
                {occurrence.latest.corrected && " · counted on corrected times"}
                {" · "}shift {londonTime(occurrence.shift_start)}–{londonTime(occurrence.effective_end)}{occurrence.overtime ? " (with approved overtime)" : ""}
              </div>
            </div>

            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setFormError(null); decide.mutate(); }}>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Decision">
                {choices.filter((c) => c !== occurrence.status || c === "registration_error").map((c) => (
                  <Button key={c} type="button" size="sm" variant={status === c ? "default" : "outline"} role="radio" aria-checked={status === c}
                    onClick={() => { setStatus(c); setFormError(null); }}>
                    {c === "open" ? "Reopen" : STATUS_LABEL[c]}
                  </Button>
                ))}
              </div>
              {status === "registration_error" && (
                <div className="space-y-2 rounded-lg border p-3">
                  <p className="text-sm font-medium">Corrected break times (optional)</p>
                  <div className="flex flex-wrap gap-2">
                    <label className="text-xs text-muted-foreground">Break start
                      <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 w-56" />
                    </label>
                    <label className="text-xs text-muted-foreground">Break end
                      <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} className="mt-1 w-56" />
                    </label>
                  </div>
                  <p className="text-xs text-muted-foreground">London time. Only a time you change is saved as a correction; the original punch stays as it was, beside it.</p>
                </div>
              )}
              <Textarea value={justification} onChange={(e) => { setJustification(e.target.value); setFormError(null); }} rows={3} maxLength={500}
                placeholder="Justification (required): why this decision" aria-label="Justification" />
              {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
              <Button type="submit" disabled={decide.isPending}>{decide.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save decision</Button>
            </form>

            <div>
              <p className="mb-2 flex items-center gap-1 text-sm font-medium"><History className="h-4 w-4" /> Audit trail</p>
              <ComplianceHistoryList occurrenceId={occurrence.id} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** One justification for many occurrences (BLOCO 197): each is decided and audited on its own. */
function BulkDecisionDialog({ ids, status, onClose }: { ids: string[]; status: OccurrenceStatus | null; onClose: (decided: boolean) => void }) {
  const qc = useQueryClient();
  const [justification, setJustification] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  useEffect(() => { if (status) { setJustification(""); setFormError(null); } }, [status]);
  const run = useMutation({
    mutationFn: async () => {
      const err = justificationError(justification);
      if (err) throw new Error(err);
      const { data, error } = await supabase.rpc("break_occurrence_decide_many", { p_ids: ids, p_status: status!, p_justification: justification.trim() });
      if (error) throw error;
      return data as unknown as BulkResult;
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["break_compliance"] });
      toast.success(bulkResultLine(r, STATUS_LABEL[status!]));
      if (r.skipped.length) toast.message(r.skipped.slice(0, 3).map((x) => x.reason).join(" · "));
      onClose(true);
    },
    onError: (e: Error) => setFormError(e.message),
  });
  return (
    <Dialog open={!!status} onOpenChange={(o) => { if (!o) onClose(false); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{status && `${STATUS_LABEL[status]}: ${ids.length} occurrence${ids.length === 1 ? "" : "s"}`}</DialogTitle>
          <DialogDescription>One justification for all of them. Each is decided and kept in the audit trail on its own; your own breaks are skipped.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setFormError(null); run.mutate(); }}>
          <Textarea value={justification} onChange={(e) => { setJustification(e.target.value); setFormError(null); }} rows={3} maxLength={500}
            placeholder="Justification (required)" aria-label="Justification" autoFocus />
          {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
          <Button type="submit" disabled={run.isPending}>{run.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{status && STATUS_LABEL[status]} {ids.length}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function BreakComplianceReview({ canReview, onOpenPerson, autoReview }: { canReview: boolean; onOpenPerson: (employeeId: string) => void; autoReview?: { on: boolean; graceMin: number } }) {
  const today = londonDay();
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [filter, setFilter] = useState<ReviewFilter>("open");
  const [q, setQ] = useState("");
  const [deciding, setDeciding] = useState<Occurrence | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<OccurrenceStatus | null>(null);
  const rangeError = from > to ? "The start is after the end" : null;

  const list = useQuery({
    queryKey: ["break_compliance", "list", from, to],
    enabled: !rangeError,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_compliance_list", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as unknown as Occurrence[];
    },
  });

  const counts = useMemo(() => filterCounts(list.data ?? []), [list.data]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return applyFilter(list.data ?? [], filter).filter((o) => !s || o.full_name.toLowerCase().includes(s) || (o.department ?? "").toLowerCase().includes(s));
  }, [list.data, filter, q]);
  // Only open occurrences can be decided many at once; a filter or search drops the rest.
  const selectable = useMemo(() => shown.filter((o) => o.status === "open").map((o) => o.id), [shown]);
  const picked = useMemo(() => selectable.filter((id) => selected.has(id)), [selectable, selected]);
  const allPicked = selectable.length > 0 && picked.length === selectable.length;
  const togglePick = (id: string) => setSelected((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const autoCount = useMemo(() => (list.data ?? []).filter((o) => o.decided_automatically).length, [list.data]);
  // Deciding many at once needs BLOCO 197's function; `autoReview` is only passed once
  // that block is applied, so the bar never offers a button the database cannot answer.
  const canBulk = canReview && !!autoReview;

  // BLOCO 198: when the server's 5-minute check last ran, and whether it went wrong. Absent
  // (the table not there yet, or no run) it says nothing rather than guess.
  const lastRun = useQuery({
    queryKey: ["break_compliance", "last-run"],
    enabled: !!autoReview,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("break_compliance_runs")
        .select("started_at, finished_at, found, auto_approved, alerts, errors")
        .eq("skipped", false).order("started_at", { ascending: false }).limit(1).maybeSingle();
      if (error) return null;
      return data as RunRow | null;
    },
  });
  const runHealth = lastRun.data ? runHealthOf(lastRun.data, new Date()) : null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {REVIEW_FILTERS.map((f) => {
          const Icon = FILTER_ICON[f];
          const active = filter === f;
          return (
            <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={active}
              className={cn("flex items-center gap-3 rounded-xl border bg-card p-3 text-left shadow-sm transition-colors",
                active ? "border-[#162636] ring-2 ring-[#162636]/30" : "hover:bg-accent")}>
              <Icon className={cn("h-5 w-5 shrink-0", f === "open" || f === "recurring" ? (counts[f] > 0 ? "text-destructive" : "text-muted-foreground") : "text-muted-foreground")} />
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{FILTER_LABEL[f]}</p>
                <p className="text-2xl font-bold tabular-nums">{counts[f]}</p>
              </div>
            </button>
          );
        })}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-3">
          <label className="text-xs text-muted-foreground">From
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-9 w-40" />
          </label>
          <label className="text-xs text-muted-foreground">To
            <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="mt-1 h-9 w-40" />
          </label>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or department" className="h-9 pl-9" aria-label="Search occurrences" />
          </div>
        </CardContent>
      </Card>

      {autoReview && (
        <p className="flex items-start gap-2 rounded-md border bg-muted/30 p-2 text-xs text-muted-foreground">
          <Bot className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {autoReview.on
            ? <span>Automatic review is on. When a shift ends, the system approves what is minor (near the end, or up to {autoReview.graceMin} min over) unless the person is a recurring pattern, and alerts the supervisors about the rest. {autoCount > 0 && <b>{autoCount} approved automatically in this range.</b>}</span>
            : <span>Automatic review is off: every occurrence waits for a supervisor. Turn it on under Break allowance.</span>}
        </p>
      )}

      {runHealth && (
        <p className={cn("flex items-center gap-2 text-xs", runHealth.ok ? "text-muted-foreground" : "font-medium text-destructive")} role={runHealth.ok ? undefined : "alert"}>
          <span className={cn("inline-block h-2 w-2 rounded-full", runHealth.ok ? "bg-emerald-600" : "bg-destructive")} aria-hidden />
          {runHealth.text}
        </p>
      )}

      {canBulk && picked.length > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 shadow-md" role="region" aria-label="Decide selected">
          <span className="px-1 text-sm font-medium">{picked.length} selected</span>
          <Button type="button" size="sm" onClick={() => setBulk("approved_exception")}>Approve</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setBulk("registration_error")}>Registration error</Button>
          <Button type="button" size="sm" variant="outline" className="text-destructive" onClick={() => setBulk("rejected")}>Reject</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}

      {!canReview && (
        <p className="flex items-center gap-2 rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">
          <ShieldAlert className="h-4 w-4" /> You can see occurrences. Deciding on them needs the "Review break compliance" permission.
        </p>
      )}

      {rangeError ? <p className="text-sm text-destructive">{rangeError}</p>
        : list.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        : list.error ? <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Could not read the occurrences: {(list.error as Error).message}</p>
        : shown.length === 0 ? (
          <Card><CardContent className="px-6 py-12 text-center text-sm text-muted-foreground">Nothing under {FILTER_LABEL[filter]} in this range.</CardContent></Card>
        ) : (
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    {canBulk && (
                      <th className="w-10 p-3">
                        {selectable.length > 0 && (
                          <Checkbox checked={allPicked} aria-label="Select every open occurrence shown"
                            onCheckedChange={(v) => setSelected(v ? new Set(selectable) : new Set())} />
                        )}
                      </th>
                    )}
                    <th className="p-3">Date</th><th className="p-3">Employee</th><th className="p-3">Occurrence</th><th className="p-3">Status</th><th className="p-3">Decision</th><th className="p-3" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((o) => (
                    <tr key={o.id} className={cn("border-b align-top last:border-0", selected.has(o.id) && o.status === "open" && "bg-primary/5")}>
                      {canBulk && (
                        <td className="p-3">
                          {o.status === "open" && (
                            <Checkbox checked={selected.has(o.id)} onCheckedChange={() => togglePick(o.id)} aria-label={`Select ${o.full_name}, ${KIND_LABEL[o.kind]}`} />
                          )}
                        </td>
                      )}
                      <td className="whitespace-nowrap p-3">{dayLabel(o.work_date)}</td>
                      <td className="p-3">
                        <button type="button" className="font-medium hover:underline" onClick={() => onOpenPerson(o.employee_id)}>{o.full_name}</button>
                        <div className="text-xs text-muted-foreground">{o.department ?? ""}</div>
                        {o.recurring && <Badge variant="outline" className="mt-1 gap-1 border-destructive/50 text-destructive"><Repeat className="h-3 w-3" /> Recurring · {o.recent_count}</Badge>}
                      </td>
                      <td className="p-3">
                        <div className="font-medium">{KIND_LABEL[o.kind]}</div>
                        <div className="text-xs text-muted-foreground">{occurrenceSummary(o.kind, o.latest, londonTime)}</div>
                        {o.latest.still_applies === false && <div className="text-xs text-sky-700">No longer applies</div>}
                        {o.corrections > 0 && <div className="text-xs text-sky-700">{o.corrections} correction{o.corrections === 1 ? "" : "s"}</div>}
                      </td>
                      <td className="p-3"><Badge className={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge></td>
                      <td className="max-w-[220px] p-3 text-xs text-muted-foreground">
                        {o.decided_at ? (
                          o.decided_automatically
                            ? <span className="inline-flex items-center gap-1 font-medium text-sky-700"><Bot className="h-3.5 w-3.5" aria-hidden /> Automatic · {stamp(o.decided_at)}</span>
                            : <>{o.decided_by_name ?? "—"} · {stamp(o.decided_at)}</>
                        ) : o.notified_at ? <span>Supervisors alerted {stamp(o.notified_at)}</span> : null}
                        {o.justification && <div className="truncate" title={o.justification}>“{o.justification}”</div>}
                      </td>
                      <td className="whitespace-nowrap p-3 text-right">
                        <Button type="button" size="sm" variant={o.status === "open" && canReview ? "default" : "outline"} onClick={() => setDeciding(o)}>
                          {canReview ? (o.status === "open" ? "Review" : "Change") : "History"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

      {canBulk && <BulkDecisionDialog ids={picked} status={bulk} onClose={(done) => { setBulk(null); if (done) setSelected(new Set()); }} />}
      {canReview
        ? <OccurrenceDecisionDialog occurrence={deciding} onClose={() => setDeciding(null)} />
        : (
          <Dialog open={!!deciding} onOpenChange={(o) => { if (!o) setDeciding(null); }}>
            <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
              <DialogHeader><DialogTitle>{deciding?.full_name} · {deciding && KIND_LABEL[deciding.kind]}</DialogTitle>
                <DialogDescription>Audit trail</DialogDescription></DialogHeader>
              {deciding && <ComplianceHistoryList occurrenceId={deciding.id} />}
            </DialogContent>
          </Dialog>
        )}
    </div>
  );
}
