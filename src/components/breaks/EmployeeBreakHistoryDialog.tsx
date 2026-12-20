import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isOverBreakLimit } from "@/lib/breakRule";
import { cn } from "@/lib/utils";
import { londonTime, minutesLabel, PUNCH_LABEL, type PunchKind } from "@/lib/punches";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { KIND_LABEL, occurrenceSummary, STATUS_LABEL, STATUS_TONE, type Occurrence, type OccurrenceStatus } from "@/lib/breakCompliance";
import { ComplianceHistoryList, OccurrenceDecisionDialog } from "@/components/breaks/BreakComplianceReview";

/**
 * One employee's punches over the last 31 days, day by day, and the admin's
 * corrections (BLOCO 175): end a forgotten break, add a punch the kiosk missed, remove
 * a wrong one. A correction is a new row that says it came from an admin and why;
 * nothing is rewritten.
 */

type Row = { id: string; kind: string; punched_at: string; source: string; device: string | null; note: string | null };

const LONDON_DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "2-digit", month: "short" });
// The working day, as breaks_report counts it: London time minus 6 hours, so a night
// shift's 02:00 punches stay on the day the shift began.
const SIX_H = 6 * 3600_000;
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(new Date(iso).getTime() - SIX_H));

/** `yyyy-MM-ddTHH:mm` for a datetime-local box, in the tablet's own clock. */
function localInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function how(r: Row): string {
  if (r.source === "admin") return "Admin";
  if (r.source === "auto") return "At clock-out";
  if (r.device?.endsWith(":keypad")) return "Typed";
  if (r.device?.endsWith(":qr")) return "QR";
  return "FOB";
}

export function EmployeeBreakHistoryDialog({ employee, preset, canManage, onClose }: {
  employee: { id: string; full_name: string; allowance_min: number } | null;
  preset?: PunchKind | null;
  canManage: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const open = !!employee;
  const { role } = useAuth();
  const canReview = can(role, "breaks.review");
  const [deciding, setDeciding] = useState<Occurrence | null>(null);
  const [showAudit, setShowAudit] = useState(false);

  // Break compliance (BLOCO 190–191): this person's occurrences, by date range and status.
  const isoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
  const [occFrom, setOccFrom] = useState(() => isoDay(new Date(Date.now() - 30 * 86400_000)));
  const [occTo, setOccTo] = useState(() => isoDay(new Date()));
  const [occStatus, setOccStatus] = useState<"all" | OccurrenceStatus>("all");
  const occurrences = useQuery({
    queryKey: ["break_compliance", "employee", employee?.id, occFrom, occTo, occStatus],
    enabled: open && occFrom <= occTo,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_compliance_list", {
        p_from: occFrom, p_to: occTo, p_employee: employee!.id, p_status: occStatus === "all" ? undefined : occStatus,
      });
      if (error) throw error;
      return (data ?? []) as unknown as Occurrence[];
    },
  });
  const [kind, setKind] = useState<PunchKind>("break_end");
  const [at, setAt] = useState(localInput(new Date()));
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!employee) return;
    setKind(preset ?? "break_end");
    setAt(localInput(new Date()));
    setNote(preset === "break_end" ? "Forgot to pass the FOB when coming back" : "");
    setFormError(null);
  }, [employee, preset]);

  const history = useQuery({
    queryKey: ["time_punches", "employee", employee?.id],
    enabled: open,
    queryFn: async () => {
      const since = new Date(Date.now() - 31 * 86400_000).toISOString();
      const { data, error } = await supabase.from("time_punches")
        .select("id, kind, punched_at, source, device, note")
        .eq("employee_id", employee!.id).gte("punched_at", since)
        .order("punched_at", { ascending: false }).limit(1000);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  // The line the board had them on each day (read only).
  const lines = useQuery({
    queryKey: ["breaks_report", "employee", employee?.id],
    enabled: open,
    queryFn: async () => {
      const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
      const { data, error } = await supabase.rpc("breaks_report", {
        p_from: day(new Date(Date.now() - 31 * 86400_000)), p_to: day(new Date()), p_employee: employee!.id,
      });
      if (error) throw error;
      const m = new Map<string, string>();
      for (const r of data ?? []) m.set(r.work_date, [r.line ?? "Not on the board", r.shift].filter(Boolean).join(" · "));
      return m;
    },
  });

  const days = useMemo(() => {
    const byDay = new Map<string, Row[]>();
    for (const r of history.data ?? []) byDay.set(dayKey(r.punched_at), [...(byDay.get(dayKey(r.punched_at)) ?? []), r]);
    return [...byDay.entries()].map(([key, rows]) => {
      const asc = [...rows].sort((a, b) => a.punched_at.localeCompare(b.punched_at));
      let open: number | null = null;
      let total = 0;
      let breaks = 0;
      for (const r of asc) {
        if (r.kind === "break_start") { open = new Date(r.punched_at).getTime(); breaks++; }
        else if (r.kind === "break_end" && open !== null) { total += new Date(r.punched_at).getTime() - open; open = null; }
      }
      return { key, label: LONDON_DAY.format(new Date(new Date(rows[0].punched_at).getTime() - SIX_H)), rows, breakMin: Math.floor(total / 60000), breaks, unfinished: open !== null };
    });
  }, [history.data]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["time_punches"] });
  };

  const add = useMutation({
    mutationFn: async () => {
      const when = new Date(at);
      if (Number.isNaN(when.getTime())) throw new Error("Pick a date and time");
      if (!note.trim()) throw new Error("Say why: a correction needs a reason");
      const { error } = await supabase.rpc("breaks_admin_punch", {
        p_employee: employee!.id, p_kind: kind, p_at: when.toISOString(), p_note: note.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Correction saved"); setNote(""); refresh(); },
    onError: (e: Error) => setFormError(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("time_punches").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Punch removed"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{employee?.full_name}</DialogTitle>
          <DialogDescription>
            Breaks and punches, last 31 days · allowance {minutesLabel(employee?.allowance_min ?? 60)} per shift
          </DialogDescription>
        </DialogHeader>

        {canManage && (
          <form className="space-y-3 rounded-lg border bg-muted/30 p-3"
            onSubmit={(e) => { e.preventDefault(); setFormError(null); add.mutate(); }}>
            <p className="text-sm font-medium">Add a correction</p>
            <div className="flex flex-wrap gap-2">
              <Select value={kind} onValueChange={(v) => setKind(v as PunchKind)}>
                <SelectTrigger className="w-44" aria-label="Punch"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(["break_start", "break_end", "clock_in", "clock_out"] as PunchKind[]).map((k) => (
                    <SelectItem key={k} value={k}>{PUNCH_LABEL[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input type="datetime-local" value={at} onChange={(e) => { setAt(e.target.value); setFormError(null); }} className="w-56" aria-label="When" />
            </div>
            <Textarea value={note} onChange={(e) => { setNote(e.target.value); setFormError(null); }} rows={2} maxLength={300}
              placeholder="Why (required): e.g. forgot to pass the FOB coming back" aria-label="Reason" />
            {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
            <Button type="submit" size="sm" disabled={add.isPending}>{add.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save correction</Button>
          </form>
        )}

        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Break compliance</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowAudit((v) => !v)}>{showAudit ? "Hide audit trail" : "Audit trail"}</Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted-foreground">From
              <Input type="date" value={occFrom} max={occTo} onChange={(e) => setOccFrom(e.target.value)} className="mt-1 h-8 w-36" />
            </label>
            <label className="text-xs text-muted-foreground">To
              <Input type="date" value={occTo} min={occFrom} onChange={(e) => setOccTo(e.target.value)} className="mt-1 h-8 w-36" />
            </label>
            <Select value={occStatus} onValueChange={(v) => setOccStatus(v as "all" | OccurrenceStatus)}>
              <SelectTrigger className="h-8 w-48" aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {(Object.keys(STATUS_LABEL) as OccurrenceStatus[]).map((k) => <SelectItem key={k} value={k}>{STATUS_LABEL[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {occurrences.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p>
            : occurrences.error ? <p className="text-sm text-destructive">Could not read compliance: {(occurrences.error as Error).message}</p>
            : (occurrences.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No occurrences in this range.</p>
            : (
              <ul className="space-y-1.5 text-sm">
                {occurrences.data!.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-start justify-between gap-2 border-b pb-1.5 last:border-0">
                    <div>
                      <span className="font-medium">{o.work_date.split("-").reverse().join("/")} · {KIND_LABEL[o.kind]}</span>
                      <div className="text-xs text-muted-foreground">{occurrenceSummary(o.kind, o.latest, londonTime)}</div>
                      {o.justification && <div className="text-xs text-muted-foreground">“{o.justification}”{o.decided_by_name ? ` — ${o.decided_by_name}` : ""}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge className={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                      {canReview && <Button type="button" size="sm" variant="outline" onClick={() => setDeciding(o)}>{o.status === "open" ? "Review" : "Change"}</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          {(occurrences.data ?? [])[0]?.recurring && (
            <Badge variant="outline" className="border-destructive/50 text-destructive">Recurring pattern · {occurrences.data![0].recent_count} open or rejected recently</Badge>
          )}
          {showAudit && employee && <ComplianceHistoryList employeeId={employee.id} />}
        </div>

        {history.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
          : history.error ? <p className="text-sm text-destructive">Could not read the punches: {(history.error as Error).message}</p>
          : days.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No punches in the last 31 days.</p>
          : (
            <div className="space-y-3">
              {days.map((d) => (
                <div key={d.key} className="rounded-lg border">
                  <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2 text-sm">
                    <span className="font-medium">{d.label}{lines.data?.get(d.key) && <span className="ml-2 font-normal text-muted-foreground">{lines.data.get(d.key)}</span>}</span>
                    <span className={cn("tabular-nums", isOverBreakLimit(d.breakMin, employee?.allowance_min ?? 60, d.breaks) && "font-semibold text-destructive")}>
                      Break {minutesLabel(d.breakMin)}{d.unfinished ? " + one not ended" : ""}
                    </span>
                  </div>
                  <table className="w-full text-sm">
                    <tbody>
                      {d.rows.map((r) => (
                        <tr key={r.id} className="border-b last:border-0">
                          <td className="w-16 p-2 tabular-nums">{londonTime(r.punched_at)}</td>
                          <td className="p-2">{PUNCH_LABEL[r.kind as PunchKind] ?? r.kind}{r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}</td>
                          <td className={cn("p-2 text-xs", r.source === "admin" ? "font-medium text-sky-700" : how(r) === "Typed" ? "font-medium text-amber-700" : "text-muted-foreground")}>{how(r)}</td>
                          {canManage && (
                            <td className="w-10 p-1 text-right">
                              <Button type="button" variant="ghost" size="icon" aria-label="Remove punch" title="Remove a wrong punch"
                                onClick={() => { if (window.confirm("Remove this punch? It leaves every screen; a copy is kept in the break audit trail.")) remove.mutate(r.id); }}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
      </DialogContent>
      <OccurrenceDecisionDialog occurrence={deciding} onClose={() => setDeciding(null)} />
    </Dialog>
  );
}
