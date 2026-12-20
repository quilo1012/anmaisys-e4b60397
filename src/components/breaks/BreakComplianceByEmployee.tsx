import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronRight, Clock, Loader2, Search, UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { londonTime, minutesLabel } from "@/lib/punches";
import { groupByEmployee, shiftEndNote, STANDING_LABEL, type ComplianceBreakRow, type ComplianceShift, type Standing } from "@/lib/breakCompliance";

/**
 * Clock & Breaks → By employee (BLOCO 190): each person's break compliance, shift by
 * shift — when the shift ends (moved by approved overtime), every break's start and
 * length, how much of the allowance it used, where it stands, and what is still open.
 *
 * It reads `break_compliance_by_employee`, which counts on a supervisor's corrected
 * times where there are any; the punches themselves are never changed.
 */

const dayIso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
const dayLabel = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));

const STANDING_TONE: Record<Standing, string> = {
  within: "border-emerald-600/40 text-emerald-700",
  tolerance: "border-amber-500/60 bg-amber-500/10 text-amber-700",
  over: "border-transparent bg-destructive text-destructive-foreground",
};

function UsedBar({ shift }: { shift: ComplianceShift }) {
  const pct = Math.min(100, Math.round(shift.usedShare * 100));
  return (
    <div className="w-32">
      <div className="flex justify-between text-xs tabular-nums">
        <span>{minutesLabel(shift.usedMin)} / {minutesLabel(shift.allowanceMin)}</span>
        <span className="text-muted-foreground">{Math.round(shift.usedShare * 100)}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className={cn("h-full rounded-full", shift.standing === "over" ? "bg-destructive" : shift.standing === "tolerance" ? "bg-amber-500" : "bg-emerald-600")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function BreakCell({ b }: { b: ComplianceBreakRow }) {
  const note = shiftEndNote(b);
  return (
    <div className={cn("whitespace-nowrap text-xs tabular-nums", note && "font-medium text-amber-700")}>
      {londonTime(b.start_at)}–{b.end_at ? londonTime(b.end_at) : b.forgotten ? "never ended" : "now"} · {minutesLabel(b.minutes)}
      {b.corrected && <span className="ml-1 text-sky-700" title={`Original ${londonTime(b.orig_start)}–${b.orig_end ? londonTime(b.orig_end) : "—"}`}>(corrected)</span>}
      {note && <span className="ml-1" title={note}>⚑</span>}
    </div>
  );
}

export function BreakComplianceByEmployee({ onOpenPerson }: { onOpenPerson: (employeeId: string) => void }) {
  const today = dayIso(new Date());
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [q, setQ] = useState("");
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const rangeError = from > to ? "The start is after the end" : Math.round((Date.parse(to) - Date.parse(from)) / 86400000) > 62 ? "Pick up to 62 days" : null;

  const rows = useQuery({
    queryKey: ["break_compliance", "by_employee", from, to],
    enabled: !rangeError,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_compliance_by_employee", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as ComplianceBreakRow[];
    },
  });

  const people = useMemo(() => {
    const s = q.trim().toLowerCase();
    return groupByEmployee(rows.data ?? [])
      .filter((p) => !s || p.full_name.toLowerCase().includes(s) || (p.department ?? "").toLowerCase().includes(s))
      .filter((p) => !onlyAlerts || p.openAlerts > 0 || p.worst === "over" || p.shiftEndFlags > 0);
  }, [rows.data, q, onlyAlerts]);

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
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={onlyAlerts} onCheckedChange={setOnlyAlerts} aria-label="Only people with alerts" /> Only with alerts
          </label>
        </CardContent>
      </Card>

      {rangeError ? <p className="text-sm text-destructive">{rangeError}</p>
        : rows.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        : rows.error ? <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Could not read break compliance: {(rows.error as Error).message}</p>
        : people.length === 0 ? (
          <Card><CardContent className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <UserRound className="h-8 w-8 text-muted-foreground" />
            <p className="font-semibold">{(rows.data ?? []).length === 0 ? "No breaks in this range" : "Nobody matches"}</p>
          </CardContent></Card>
        ) : (
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3">Employee / shift</th>
                    <th className="p-3">Shift end</th>
                    <th className="p-3">Breaks (start–end · duration)</th>
                    <th className="p-3">Allowance used</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Open alerts</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => {
                    const expanded = open.has(p.employee_id) || q.trim() !== "";
                    const latest = p.shifts[0];
                    return [
                      <tr key={p.employee_id} className={cn("border-b bg-muted/10", p.openAlerts > 0 && "bg-amber-500/5")}>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => toggle(p.employee_id)} aria-label={expanded ? "Hide shifts" : "Show shifts"} className="text-muted-foreground hover:text-foreground">
                              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </button>
                            <div>
                              <button type="button" className="font-medium hover:underline" onClick={() => onOpenPerson(p.employee_id)}>{p.full_name}</button>
                              <div className="text-xs text-muted-foreground">{p.department ?? ""} · {p.shifts.length} shift{p.shifts.length === 1 ? "" : "s"}</div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">Latest: {dayLabel(latest.workDate)} {londonTime(latest.effectiveEnd)}</td>
                        <td className="p-3 text-xs text-muted-foreground">{p.shiftEndFlags > 0 && <span className="font-medium text-amber-700">{p.shiftEndFlags} near/past shift end</span>}</td>
                        <td className="p-3"><UsedBar shift={latest} /></td>
                        <td className="p-3">
                          <Badge variant="outline" className={STANDING_TONE[p.worst]}>{p.overShifts > 0 ? `Over on ${p.overShifts} shift${p.overShifts === 1 ? "" : "s"}` : STANDING_LABEL[p.worst]}</Badge>
                        </td>
                        <td className="p-3 text-right">
                          {p.openAlerts > 0
                            ? <Badge className="gap-1 bg-amber-500 text-black hover:bg-amber-500"><AlertTriangle className="h-3 w-3" /> {p.openAlerts}</Badge>
                            : <span className="text-muted-foreground">—</span>}
                        </td>
                      </tr>,
                      ...(expanded ? p.shifts.map((s) => (
                        <tr key={s.key} className={cn("border-b last:border-0", s.standing === "over" && "bg-destructive/5")}>
                          <td className="p-3 pl-10 text-xs">
                            <div className="font-medium">{dayLabel(s.workDate)}</div>
                            <div className="text-muted-foreground">{londonTime(s.shiftStart)}–{londonTime(s.shiftEnd)}{s.basis === "overtime" ? " · overtime shift" : s.basis !== "rota" ? " · no rota times" : ""}</div>
                          </td>
                          <td className="p-3 text-xs tabular-nums">
                            <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {londonTime(s.effectiveEnd)}</span>
                            {s.overtime && s.basis !== "overtime" && <span className="text-sky-700">+ approved overtime (rota {londonTime(s.shiftEnd)})</span>}
                          </td>
                          <td className="space-y-0.5 p-3">{s.breaks.map((b) => <BreakCell key={b.start_id} b={b} />)}</td>
                          <td className="p-3"><UsedBar shift={s} /><div className="text-[11px] text-muted-foreground">limit {minutesLabel(s.limitMin)} with tolerance</div></td>
                          <td className="p-3"><Badge variant="outline" className={STANDING_TONE[s.standing]}>{STANDING_LABEL[s.standing]}</Badge></td>
                          <td className="p-3 text-right tabular-nums">{s.openAlerts > 0 ? <span className="font-semibold text-amber-700">{s.openAlerts}</span> : <span className="text-muted-foreground">—</span>}</td>
                        </tr>
                      )) : []),
                    ];
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      <p className="text-xs text-muted-foreground">
        Shift times come from each person's rota (overnight shifts end the next morning); an approved overtime ask that runs on from the shift moves its end.
        ⚑ marks a break that started inside the Near Shift End window or ran past the end. Corrected times are a supervisor's correction: the original punch is kept.
      </p>
    </div>
  );
}
