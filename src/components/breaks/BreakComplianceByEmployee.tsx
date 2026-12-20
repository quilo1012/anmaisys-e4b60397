import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, Clock, Loader2, Repeat, Search, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { londonTime } from "@/lib/punches";
import { breakState, type ReportRow } from "@/lib/breakReport";
import {
  assessCompliance, automaticChecks, minLabel, shiftDate, DEFAULT_COMPLIANCE, FLAG_LABEL, REVIEW_LABEL,
  type Compliance, type ComplianceSettings, type EmployeeCompliance, type Occurrence, type ReviewRow, type ReviewStatus, type ShiftWindowRow,
} from "@/lib/breakCompliance";

/**
 * Clock & breaks → By employee (BLOCO 190): the Employee Break Tracker.
 *
 * Every break checked against the person's shift (rota + booked overtime) and every
 * shift against the allowance. Nothing is blocked: occurrences are listed with their
 * reason, and a supervisor approves an exception, marks a registration error or rejects
 * it, always with a justification. Reviews never replace each other; the newest counts.
 */

const dayIso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const DAY_LABEL = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
const dayLabel = (iso: string) => DAY_LABEL.format(new Date(`${iso}T12:00:00Z`));
const hm = (d: Date | string) => londonTime(typeof d === "string" ? d : d.toISOString());

type Row = ReportRow & { start_id?: string | null };

const DOT: Record<Compliance, string> = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-destructive" };
const COMPLIANCE_LABEL: Record<Compliance, string> = { green: "Within the rules", amber: "Needs attention", red: "Requires attention" };

function FlagBadge({ o }: { o: Occurrence }) {
  const muted = !o.counts;
  return (
    <Badge className={cn("whitespace-nowrap",
      muted ? "border bg-muted text-muted-foreground hover:bg-muted"
        : o.severity === "red" ? "bg-destructive text-destructive-foreground hover:bg-destructive"
        : "bg-amber-500 text-black hover:bg-amber-500")}>
      {FLAG_LABEL[o.kind]}{o.kind === "outside_shift" && o.minutesFromShift != null ? ` +${minLabel(o.minutesFromShift)}` : ""}
    </Badge>
  );
}

function StatusPill({ o }: { o: Occurrence }) {
  const tone = {
    open: "border-amber-500/50 text-amber-700",
    approved: "border-emerald-600/40 text-emerald-700",
    registration_error: "border-sky-600/40 text-sky-700",
    rejected: "border-destructive/50 text-destructive",
  }[o.status];
  return <Badge variant="outline" className={cn("whitespace-nowrap", tone)}>{REVIEW_LABEL[o.status]}</Badge>;
}

function useSettings() {
  return useQuery({
    queryKey: ["punch_settings", "compliance"],
    queryFn: async (): Promise<ComplianceSettings> => {
      // "*" so this keeps working before BLOCO 190's columns reach the database.
      const { data, error } = await supabase.from("punch_settings").select("*").eq("id", true).maybeSingle();
      if (error) throw error;
      const d = (data ?? {}) as Partial<{ near_shift_end_min: number; recurring_count: number; recurring_days: number }>;
      return {
        nearShiftEndMin: d.near_shift_end_min ?? DEFAULT_COMPLIANCE.nearShiftEndMin,
        recurringCount: d.recurring_count ?? DEFAULT_COMPLIANCE.recurringCount,
        recurringDays: d.recurring_days ?? DEFAULT_COMPLIANCE.recurringDays,
      };
    },
  });
}

export function BreakComplianceByEmployee({ canManage, onOpenPerson }: { canManage: boolean; onOpenPerson: (employeeId: string) => void }) {
  const today = dayIso(new Date());
  const [from, setFrom] = useState(shiftDate(today, -29));
  const [to, setTo] = useState(today);
  const [q, setQ] = useState("");
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<Occurrence | null>(null);
  const rangeError = from > to ? "The start is after the end" : Math.round((Date.parse(to) - Date.parse(from)) / 86400000) > 62 ? "Pick up to 62 days" : null;

  const settings = useSettings();
  const report = useQuery({
    queryKey: ["breaks_report", from, to],
    enabled: !rangeError,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("breaks_report", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const windows = useQuery({
    queryKey: ["breaks_shift_windows", from, to],
    enabled: !rangeError,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("breaks_shift_windows", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as ShiftWindowRow[];
    },
  });
  const reviews = useQuery({
    queryKey: ["breaks_occurrence_reviews", from, to],
    enabled: !rangeError,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("breaks_occurrence_reviews", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as ReviewRow[];
    },
  });

  const people = useMemo(() => assessCompliance(
    report.data ?? [], windows.data ?? [], reviews.data ?? [], settings.data ?? DEFAULT_COMPLIANCE, new Date(), to,
  ), [report.data, windows.data, reviews.data, settings.data, to]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return people.filter((p) => (!onlyAttention || p.compliance !== "green" || p.recurring) && (!s || p.full_name.toLowerCase().includes(s) || (p.department ?? "").toLowerCase().includes(s)));
  }, [people, q, onlyAttention]);

  const counts = useMemo(() => ({
    red: people.filter((p) => p.compliance === "red").length,
    amber: people.filter((p) => p.compliance === "amber").length,
    green: people.filter((p) => p.compliance === "green").length,
    recurring: people.filter((p) => p.recurring).length,
  }), [people]);

  const failed = report.error || windows.error || reviews.error;
  const loading = report.isLoading || windows.isLoading;

  return (
    <div className="space-y-3">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-3">
          <label className="text-xs text-muted-foreground">From
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-9 w-40" />
          </label>
          <label className="text-xs text-muted-foreground">To
            <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="mt-1 h-9 w-40" />
          </label>
          <div className="flex gap-1">
            <Button type="button" variant="outline" size="sm" onClick={() => { setFrom(today); setTo(today); }}>Today</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => { setFrom(shiftDate(today, -6)); setTo(today); }}>7 days</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => { setFrom(shiftDate(today, -29)); setTo(today); }}>30 days</Button>
          </div>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or department" className="h-9 pl-9" aria-label="Search employees" />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={onlyAttention} onCheckedChange={setOnlyAttention} aria-label="Needs attention only" /> Needs attention only
          </label>
        </CardContent>
      </Card>

      {rangeError && <p className="text-sm text-destructive">{rangeError}</p>}
      {failed ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          Could not read the break compliance: {(failed as Error).message}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><span className={cn("h-2.5 w-2.5 rounded-full", DOT.red)} /> {counts.red} require attention</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><span className={cn("h-2.5 w-2.5 rounded-full", DOT.amber)} /> {counts.amber} need attention</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><span className={cn("h-2.5 w-2.5 rounded-full", DOT.green)} /> {counts.green} within the rules</span>
        {counts.recurring > 0 && <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 px-3 py-1 text-destructive"><Repeat className="h-3.5 w-3.5" /> {counts.recurring} recurring</span>}
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
          ) : shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted"><CheckCircle2 className="h-7 w-7 text-muted-foreground" /></div>
              <p className="text-base font-semibold">{people.length === 0 ? "No breaks in this range" : "Nobody matches"}</p>
            </div>
          ) : (
            <ul className="divide-y">
              {shown.map((p) => (
                <li key={p.employee_id}>
                  <button type="button" onClick={() => setOpen(open === p.employee_id ? null : p.employee_id)}
                    className="flex w-full items-center gap-3 p-3 text-left hover:bg-accent/50" aria-expanded={open === p.employee_id}>
                    {open === p.employee_id ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                    <span className={cn("h-3 w-3 shrink-0 rounded-full", DOT[p.compliance])} title={COMPLIANCE_LABEL[p.compliance]} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.full_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{p.department ?? ""} · {p.breaks} break{p.breaks === 1 ? "" : "s"}</span>
                    </span>
                    {p.recurring && <Badge variant="outline" className="gap-1 border-destructive/50 text-destructive"><Repeat className="h-3 w-3" /> Recurring pattern</Badge>}
                    {p.needingAttention > 0
                      ? <Badge className={cn(p.compliance === "red" ? "bg-destructive text-destructive-foreground hover:bg-destructive" : "bg-amber-500 text-black hover:bg-amber-500")}>{p.needingAttention} open</Badge>
                      : <Badge variant="outline" className="border-emerald-600/40 text-emerald-700">OK</Badge>}
                  </button>
                  {open === p.employee_id && (
                    <EmployeeTracker person={p} settings={settings.data ?? DEFAULT_COMPLIANCE} canManage={canManage}
                      onReview={setReviewing} onOpenPerson={() => onOpenPerson(p.employee_id)} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        The shift comes from each person's rota, stretched by overtime they were booked for. Breaks are never blocked: an occurrence is recorded
        with its reason for a supervisor to review. Approved exceptions and registration errors leave the colour but stay in the history.
        {" "}A recurring pattern is {settings.data?.recurringCount ?? DEFAULT_COMPLIANCE.recurringCount}+ occurrences in {settings.data?.recurringDays ?? DEFAULT_COMPLIANCE.recurringDays} days.
      </p>

      <ReviewDialog occurrence={reviewing} onClose={() => setReviewing(null)} />
    </div>
  );
}

function EmployeeTracker({ person, settings, canManage, onReview, onOpenPerson }: {
  person: EmployeeCompliance; settings: ComplianceSettings; canManage: boolean;
  onReview: (o: Occurrence) => void; onOpenPerson: () => void;
}) {
  const focus = person.occurrences.find((o) => o.counts) ?? person.occurrences[0] ?? null;
  const byKey = new Map<string, Occurrence[]>();
  for (const o of person.occurrences) {
    const k = o.kind.startsWith("allowance") ? `day:${o.work_date}` : `break:${o.row.break_start}`;
    byKey.set(k, [...(byKey.get(k) ?? []), o]);
  }

  return (
    <div className="space-y-3 border-t bg-muted/20 p-3 sm:p-4">
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Employee Break Tracker</p>
            <p className="text-lg font-bold">{person.full_name}</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge className={cn("gap-1",
              person.compliance === "red" ? "bg-destructive text-destructive-foreground hover:bg-destructive"
                : person.compliance === "amber" ? "bg-amber-500 text-black hover:bg-amber-500"
                : "bg-emerald-600 text-white hover:bg-emerald-600")}>
              {person.compliance === "green" ? <CheckCircle2 className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
              {COMPLIANCE_LABEL[person.compliance]}
            </Badge>
            <Button type="button" size="sm" variant="ghost" onClick={onOpenPerson}><Clock className="mr-1 h-4 w-4" /> Punches</Button>
          </div>
        </div>

        {focus ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <Tile label="Shift ends" value={focus.shift.end ? hm(focus.shift.end) : "—"} />
                <Tile label="Break started" value={hm(focus.row.break_start)} />
                <Tile label={FLAG_LABEL[focus.kind]} tone={focus.counts ? focus.severity : "muted"}
                  value={focus.minutesFromShift != null && (focus.kind === "outside_shift" || focus.kind === "overlaps_shift_end")
                    ? `+${minLabel(focus.minutesFromShift)}`
                    : focus.kind.startsWith("allowance") ? minLabel(focus.usedMin) : focus.minutesFromShift != null ? minLabel(focus.minutesFromShift) : "—"} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">{dayLabel(focus.work_date)}</span>
                <FlagBadge o={focus} /><StatusPill o={focus} />
                {canManage && <Button type="button" size="sm" variant="outline" onClick={() => onReview(focus)}><ClipboardCheck className="mr-1 h-4 w-4" /> Review</Button>}
              </div>
              {focus.review && (
                <p className="text-xs text-muted-foreground">
                  {REVIEW_LABEL[focus.review.status]} by {focus.review.reviewer_name}, {new Date(focus.review.reviewed_at).toLocaleString("en-GB", { timeZone: "Europe/London" })}: “{focus.review.justification}”
                </p>
              )}
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Automatic checks</p>
              <ul className="list-disc space-y-0.5 pl-5 text-sm">
                {automaticChecks(focus, hm).map((l) => <li key={l}>{l}</li>)}
              </ul>
            </div>
          </div>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Every break in this range was inside the shift and the allowance.</p>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-2.5">Day</th><th className="p-2.5">Shift</th><th className="p-2.5">Break</th><th className="p-2.5 text-right">Length</th><th className="p-2.5">Checks</th><th className="p-2.5">Review</th><th className="p-2.5" /></tr>
          </thead>
          <tbody>
            {person.days.map((d) => {
              const dayOcc = byKey.get(`day:${d.work_date}`) ?? [];
              return d.rows.map((r, i) => {
                const occ = [...(byKey.get(`break:${r.break_start}`) ?? []), ...(i === d.rows.length - 1 ? dayOcc : [])];
                return (
                  <tr key={r.break_start} className={cn("border-b last:border-0 align-top", occ.some((o) => o.counts && o.severity === "red") && "bg-destructive/5")}>
                    <td className="whitespace-nowrap p-2.5">{i === 0 ? dayLabel(d.work_date) : ""}</td>
                    <td className="whitespace-nowrap p-2.5 text-muted-foreground">
                      {i === 0 ? (d.shift.start && d.shift.end ? `${hm(d.shift.start)}–${hm(d.shift.end)}${d.shift.extendedByOvertime ? " (OT)" : ""}` : "No rota times") : ""}
                    </td>
                    <td className="whitespace-nowrap p-2.5 tabular-nums">
                      {hm(r.break_start)}–{r.break_end ? hm(r.break_end) : breakState(r) === "forgotten" ? "never ended" : "running"}
                    </td>
                    <td className="p-2.5 text-right tabular-nums">
                      {minLabel(r.minutes)}
                      {i === d.rows.length - 1 && <div className="text-xs text-muted-foreground">{minLabel(d.usedMin)} / {minLabel(d.allowanceMin)}</div>}
                    </td>
                    <td className="p-2.5">
                      <div className="flex flex-wrap gap-1">
                        {occ.length === 0 ? <Badge variant="outline" className="border-emerald-600/40 text-emerald-700">Normal</Badge> : occ.map((o) => <FlagBadge key={o.key} o={o} />)}
                      </div>
                    </td>
                    <td className="p-2.5">
                      <div className="space-y-1">
                        {occ.map((o) => (
                          <div key={o.key} className="text-xs">
                            <StatusPill o={o} />
                            {o.review && <div className="mt-0.5 max-w-[240px] text-muted-foreground">{o.review.reviewer_name}: “{o.review.justification}”</div>}
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap p-2.5 text-right">
                      {canManage && occ.map((o) => (
                        <Button key={o.key} type="button" size="sm" variant="ghost" onClick={() => onReview(o)} title={`Review: ${FLAG_LABEL[o.kind]}`}>
                          <ClipboardCheck className="mr-1 h-4 w-4" /> Review
                        </Button>
                      ))}
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      </div>
      {person.recurring && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" /> {person.recentCount} occurrences in the last {settings.recurringDays} days: a recurring pattern, not a one-off.
        </p>
      )}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "red" | "amber" | "muted" }) {
  return (
    <div className={cn("rounded-lg border p-3",
      tone === "red" && "border-destructive/50 bg-destructive/5", tone === "amber" && "border-amber-500/50 bg-amber-500/10")}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn("text-2xl font-bold tabular-nums", tone === "red" && "text-destructive", tone === "amber" && "text-amber-700")}>{value}</p>
    </div>
  );
}

function ReviewDialog({ occurrence, onClose }: { occurrence: Occurrence | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<ReviewStatus>("approved");
  const [text, setText] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      if (!occurrence) return;
      if (text.trim().length < 3) throw new Error("Write a justification (at least 3 characters)");
      const { error } = await supabase.rpc("breaks_review_occurrence", {
        p_employee: occurrence.employee_id, p_work_date: occurrence.work_date, p_key: occurrence.key,
        p_kind: occurrence.kind, p_status: status, p_justification: text.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Review saved");
      qc.invalidateQueries({ queryKey: ["breaks_occurrence_reviews"] });
      setText(""); setStatus("approved"); onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={!!occurrence} onOpenChange={(o) => { if (!o) { setText(""); setStatus("approved"); onClose(); } }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Review: {occurrence ? FLAG_LABEL[occurrence.kind] : ""}</DialogTitle>
          <DialogDescription>
            {occurrence && `${occurrence.row.full_name}, ${dayLabel(occurrence.work_date)}, break at ${hm(occurrence.row.break_start)}. The occurrence stays in the history whatever you choose.`}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <RadioGroup value={status} onValueChange={(v) => setStatus(v as ReviewStatus)} className="space-y-1">
            {(["approved", "registration_error", "rejected"] as ReviewStatus[]).map((s) => (
              <label key={s} className="flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm hover:bg-accent/50">
                <RadioGroupItem value={s} className="mt-0.5" />
                <span>
                  <span className="font-medium">{REVIEW_LABEL[s]}</span>
                  <span className="block text-xs text-muted-foreground">
                    {s === "approved" ? "Authorised: no longer counts against the employee." : s === "registration_error" ? "The punch was wrong; fix it in Punches if needed." : "Not justified: stays red and counts."}
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <label className="block text-sm font-medium">Justification
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000} className="mt-1" placeholder="Why, and who authorised it" required />
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save review</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
