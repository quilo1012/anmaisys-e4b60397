import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleX, Clock, History, Loader2, Repeat, Search, ShieldCheck, UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { londonTime, minutesLabel } from "@/lib/punches";
import {
  breakFlag, breakIndicator, FLAG_LABEL, flagReason, fromShiftEndLabel, groupByEmployee, shiftChecks, shiftIndicator,
  type AutomaticCheck, type ComplianceBreakRow, type ComplianceShift, type Indicator, type Occurrence,
} from "@/lib/breakCompliance";

/**
 * Clock & Breaks → By employee: the Employee Break Tracker (BLOCO 190–191).
 *
 * One card per person with a compliance indicator — green (all OK), yellow (a break near
 * or overlapping the shift end, or inside the extra time), red (a break outside the
 * shift, or the allowance exceeded). Open a card for each shift: the shift end (moved by
 * approved overtime), every break with its start, length and distance from the end, why
 * it was flagged, and the automatic checks. A flag a supervisor approved, or recorded as
 * a registration error, leaves red and stays in the history.
 *
 * Reads `break_compliance_by_employee`, which counts on corrected times where a supervisor
 * corrected one; the punches themselves are never changed.
 */

const dayIso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
const dayLabel = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));

const DOT: Record<Indicator, string> = { green: "bg-emerald-600", yellow: "bg-amber-500", red: "bg-destructive" };
const INDICATOR_TEXT: Record<Indicator, string> = { green: "All OK", yellow: "Check near shift end", red: "Needs review" };
const INDICATOR_TONE: Record<Indicator, string> = {
  green: "border-emerald-600/40 text-emerald-700",
  yellow: "border-amber-500/60 bg-amber-500/10 text-amber-800",
  red: "border-transparent bg-destructive text-destructive-foreground",
};
const FLAG_TONE: Record<Indicator, string> = { green: "text-muted-foreground", yellow: "font-medium text-amber-700", red: "font-semibold text-destructive" };

function Dot({ value, label }: { value: Indicator; label?: string }) {
  return <span className={cn("inline-block h-3 w-3 shrink-0 rounded-full", DOT[value])} role="img" aria-label={label ?? INDICATOR_TEXT[value]} />;
}

const CHECK_ICON: Record<AutomaticCheck["result"], { Icon: typeof CircleCheck; cls: string; word: string }> = {
  pass: { Icon: CircleCheck, cls: "text-emerald-600", word: "OK" },
  warn: { Icon: CircleAlert, cls: "text-amber-600", word: "Check" },
  fail: { Icon: CircleX, cls: "text-destructive", word: "Flagged" },
  settled: { Icon: ShieldCheck, cls: "text-sky-700", word: "Approved by a supervisor" },
};

function AutomaticChecks({ shift }: { shift: ComplianceShift }) {
  return (
    <ul className="space-y-1.5" aria-label="Automatic checks">
      {shiftChecks(shift).map((c) => {
        const { Icon, cls, word } = CHECK_ICON[c.result];
        return (
          <li key={c.key} className="flex items-start gap-2 text-sm">
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", cls)} aria-label={word} />
            <div className="min-w-0">
              <span className={cn(c.result === "fail" && "font-medium text-destructive", c.result === "warn" && "font-medium text-amber-800")}>{c.label}</span>
              <span className="block text-xs text-muted-foreground">{c.detail}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ShiftBlock({ shift }: { shift: ComplianceShift }) {
  const pct = Math.min(100, Math.round(shift.usedShare * 100));
  const ind = shiftIndicator(shift);
  return (
    <div className="rounded-lg border">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-2">
          <Dot value={ind} />
          <span className="font-medium">{dayLabel(shift.workDate)}</span>
          <span className="text-sm text-muted-foreground">{londonTime(shift.shiftStart)}–{londonTime(shift.shiftEnd)}</span>
        </div>
        <div className="flex items-center gap-1.5 text-sm">
          <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          Shift end <span className="font-semibold tabular-nums">{londonTime(shift.effectiveEnd)}</span>
          {shift.overtime && <Badge variant="outline" className="border-sky-600/40 text-sky-700">approved overtime</Badge>}
        </div>
      </div>

      <div className="grid gap-4 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <div className="min-w-0 space-y-3">
          <div>
            <div className="flex justify-between text-sm tabular-nums">
              <span>Used <b>{shift.usedMin} min</b> of {shift.allowanceMin} min</span>
              <span className="text-muted-foreground">{pct >= 100 ? `${shift.usedMin - shift.allowanceMin} min over the allowance` : `${shift.allowanceMin - shift.usedMin} min left`}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className={cn("h-full rounded-full", shift.standing === "over" ? "bg-destructive" : shift.standing === "tolerance" ? "bg-amber-500" : "bg-emerald-600")} style={{ width: `${pct}%` }} />
            </div>
          </div>
          {/* On a phone each break is a short stack, so the flag is never scrolled out of view. */}
          <ul className="space-y-2 sm:hidden" aria-label="Breaks">
            {shift.breaks.map((b) => {
              const f = breakFlag(b);
              const ind = breakIndicator(b);
              return (
                <li key={b.start_id} className="flex items-start gap-2 border-t pt-2 text-sm">
                  <Dot value={ind} />
                  <div className="min-w-0">
                    <div className="tabular-nums">
                      <b>{londonTime(b.start_at)}</b>–{b.end_at ? londonTime(b.end_at) : b.forgotten ? "never ended" : "now"} · {minutesLabel(b.minutes)}
                      {b.corrected && <span className="ml-1 text-xs text-sky-700">corrected</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">{fromShiftEndLabel(b.after_end_min)}</div>
                    <div className={cn("text-sm", FLAG_TONE[ind])}>
                      {f === "normal" ? FLAG_LABEL.normal : flagReason(b)}
                      {f !== "normal" && ind === "green" && <span className="ml-1 text-xs font-normal text-sky-700">approved by a supervisor</span>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[460px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr><th className="pb-1 font-medium">Break start</th><th className="pb-1 font-medium">Duration</th><th className="pb-1 font-medium">From shift end</th><th className="pb-1 font-medium">Flag</th></tr>
              </thead>
              <tbody>
                {shift.breaks.map((b) => {
                  const f = breakFlag(b);
                  const ind = breakIndicator(b);
                  const settledNow = f !== "normal" && ind === "green";
                  return (
                    <tr key={b.start_id} className="border-t align-top">
                      <td className="py-1.5 tabular-nums">
                        {londonTime(b.start_at)}–{b.end_at ? londonTime(b.end_at) : b.forgotten ? "never ended" : "now"}
                        {b.corrected && <span className="block text-xs text-sky-700" title={`Original ${londonTime(b.orig_start)}–${b.orig_end ? londonTime(b.orig_end) : "—"}`}>corrected</span>}
                      </td>
                      <td className="py-1.5 tabular-nums">{minutesLabel(b.minutes)}</td>
                      <td className="py-1.5 tabular-nums">{fromShiftEndLabel(b.after_end_min)}</td>
                      <td className={cn("py-1.5", FLAG_TONE[ind])}>
                        {f === "normal" ? FLAG_LABEL.normal : flagReason(b)}
                        {settledNow && <span className="block text-xs font-normal text-sky-700">approved by a supervisor</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="min-w-0 rounded-md bg-muted/30 p-3">
          <p className="mb-2 text-sm font-medium">Automatic checks</p>
          <AutomaticChecks shift={shift} />
        </div>
      </div>
    </div>
  );
}

export function BreakComplianceByEmployee({ onOpenPerson }: { onOpenPerson: (employeeId: string) => void }) {
  const today = dayIso(new Date());
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | Indicator>("all");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const rangeError = from > to ? "The start is after the end" : Math.round((Date.parse(to) - Date.parse(from)) / 86400000) > 62 ? "Pick up to 62 days" : null;

  const rows = useQuery({
    queryKey: ["break_compliance", "by_employee", from, to],
    enabled: !rangeError,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_compliance_by_employee", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as unknown as ComplianceBreakRow[];
    },
  });
  // Who is a recurring pattern right now (the server counts it over its configured period).
  const recurring = useQuery({
    queryKey: ["break_compliance", "recurring", today],
    refetchInterval: 120_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_compliance_list", { p_from: addDays(today, -365), p_to: today });
      if (error) throw error;
      const m = new Map<string, number>();
      for (const o of (data ?? []) as unknown as Occurrence[]) if (o.recurring) m.set(o.employee_id, o.recent_count);
      return m;
    },
  });

  const people = useMemo(() => groupByEmployee(rows.data ?? []), [rows.data]);
  const counts = useMemo(() => {
    const c: Record<Indicator, number> = { green: 0, yellow: 0, red: 0 };
    for (const p of people) c[p.indicator]++;
    return c;
  }, [people]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return people
      .filter((p) => show === "all" || p.indicator === show)
      .filter((p) => !s || p.full_name.toLowerCase().includes(s) || (p.department ?? "").toLowerCase().includes(s));
  }, [people, q, show]);

  const toggle = (id: string) => setOpen((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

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
            <Button type="button" variant="outline" size="sm" onClick={() => { setFrom(addDays(today, -6)); setTo(today); }}>7 days</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => { setFrom(addDays(today, -29)); setTo(today); }}>30 days</Button>
          </div>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or department" className="h-9 pl-9" aria-label="Search employees" />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show by compliance">
        {(["all", "red", "yellow", "green"] as const).map((k) => (
          <Button key={k} type="button" size="sm" variant={show === k ? "default" : "outline"} aria-pressed={show === k} onClick={() => setShow(k)} className="gap-2">
            {k !== "all" && <Dot value={k} label="" />}
            {k === "all" ? `Everyone (${people.length})` : `${INDICATOR_TEXT[k]} (${counts[k]})`}
          </Button>
        ))}
      </div>

      {rangeError ? <p className="text-sm text-destructive">{rangeError}</p>
        : rows.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        : rows.error ? <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Could not read break compliance: {(rows.error as Error).message}</p>
        : shown.length === 0 ? (
          <Card><CardContent className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <UserRound className="h-8 w-8 text-muted-foreground" />
            <p className="font-semibold">{people.length === 0 ? "No breaks in this range" : "Nobody matches"}</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            {shown.map((p) => {
              const expanded = open.has(p.employee_id);
              const latest = p.shifts[0];
              const rec = recurring.data?.get(p.employee_id);
              const latestBreak = latest.breaks[latest.breaks.length - 1];
              return (
                <Card key={p.employee_id} className={cn(p.indicator === "red" && "border-destructive/50", p.indicator === "yellow" && "border-amber-500/50")}>
                  <CardContent className="p-0">
                    <button type="button" onClick={() => toggle(p.employee_id)} aria-expanded={expanded}
                      className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-3 text-left hover:bg-muted/30">
                      <span className="flex min-w-[12rem] flex-1 items-center gap-3">
                        {expanded ? <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
                        <Dot value={p.indicator} />
                        <span className="min-w-0">
                          <span className="block font-semibold">{p.full_name}</span>
                          <span className="block text-xs text-muted-foreground">{p.department ?? ""}{p.department ? " · " : ""}{p.shifts.length} shift{p.shifts.length === 1 ? "" : "s"}</span>
                        </span>
                      </span>
                      <span className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                        <span><span className="block text-muted-foreground">Shift end</span><span className="font-medium tabular-nums">{dayLabel(latest.workDate)} {londonTime(latest.effectiveEnd)}</span></span>
                        <span><span className="block text-muted-foreground">Last break</span><span className="font-medium tabular-nums">{latestBreak ? `${londonTime(latestBreak.start_at)} · ${minutesLabel(latestBreak.minutes)}` : "—"}</span></span>
                        <span><span className="block text-muted-foreground">Used</span><span className="font-medium tabular-nums">{latest.usedMin} / {latest.allowanceMin} min</span></span>
                        <span><span className="block text-muted-foreground">From shift end</span><span className="font-medium tabular-nums">{latestBreak ? fromShiftEndLabel(latestBreak.after_end_min) : "—"}</span></span>
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={INDICATOR_TONE[p.indicator]}>{INDICATOR_TEXT[p.indicator]}</Badge>
                        {p.openAlerts > 0 && <Badge className="bg-amber-500 text-black hover:bg-amber-500">{p.openAlerts} open</Badge>}
                        {rec != null && <Badge variant="outline" className="gap-1 border-destructive/50 text-destructive"><Repeat className="h-3 w-3" /> Recurring pattern · {rec}</Badge>}
                      </span>
                    </button>
                    {expanded && (
                      <div className="space-y-3 border-t p-3">
                        {p.shifts.map((s) => <ShiftBlock key={s.key} shift={s} />)}
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpenPerson(p.employee_id)}>
                          <History className="mr-1 h-4 w-4" /> Break history and occurrences
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        Breaks are checked against the shift end from each person's rota (overnight shifts end the next morning), moved later by approved overtime.
        Near shift end means a break started in the last minutes of the shift (set under Break allowance). Breaks are never blocked; each flag is recorded for review.
      </p>
    </div>
  );
}
