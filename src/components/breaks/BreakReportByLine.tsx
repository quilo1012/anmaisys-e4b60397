import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Download, Loader2, Search, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { londonTime, minutesLabel } from "@/lib/punches";
import { breakState, countedMinutes, groupReport, howLabel, lineOf, reportCsv, type ReportRow } from "@/lib/breakReport";

/**
 * Clock & Breaks → By line & date (BLOCO 175): every break of the range, under the date
 * and the line the Headcount board had the person on that day.
 */

const dayIso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const DAY_LABEL = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function BreakReportByLine({ onOpenPerson }: { onOpenPerson: (employeeId: string) => void }) {
  const today = dayIso(new Date());
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [line, setLine] = useState("__all__");
  const [q, setQ] = useState("");
  const [onlyOver, setOnlyOver] = useState(false);
  const rangeError = from > to ? "The start is after the end" : Math.round((Date.parse(to) - Date.parse(from)) / 86400000) > 62 ? "Pick up to 62 days" : null;

  const report = useQuery({
    queryKey: ["breaks_report", from, to],
    enabled: !rangeError,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("breaks_report", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as ReportRow[];
    },
  });

  const lines = useMemo(() => [...new Set((report.data ?? []).map(lineOf))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [report.data]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (report.data ?? []).filter((r) => (line === "__all__" || lineOf(r) === line) && (!s || r.full_name.toLowerCase().includes(s)));
  }, [report.data, line, q]);
  const days = useMemo(() => {
    const all = groupReport(filtered);
    if (!onlyOver) return all;
    return all
      .map((d) => ({ ...d, lines: d.lines.map((l) => ({ ...l, rows: l.rows.filter((r) => d.byPerson.get(r.employee_id)?.over || breakState(r) === "forgotten") })).filter((l) => l.rows.length) }))
      .filter((d) => d.lines.length);
  }, [filtered, onlyOver]);

  const exportCsv = () => {
    const blob = new Blob(["\uFEFF" + reportCsv(filtered)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `breaks ${from} to ${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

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
            <Button type="button" variant="outline" size="sm" onClick={() => { const y = addDays(today, -1); setFrom(y); setTo(y); }}>Yesterday</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => { setFrom(addDays(today, -6)); setTo(today); }}>7 days</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => { setFrom(addDays(today, -29)); setTo(today); }}>30 days</Button>
          </div>
          <Select value={line} onValueChange={setLine}>
            <SelectTrigger className="h-9 w-48" aria-label="Line"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All lines</SelectItem>
              {lines.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Employee" className="h-9 pl-9" aria-label="Search employee" />
          </div>
          <Button type="button" variant={onlyOver ? "default" : "outline"} size="sm" onClick={() => setOnlyOver((v) => !v)}>
            <AlertTriangle className="mr-1 h-4 w-4" /> Only over / not ended
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={filtered.length === 0} onClick={exportCsv}>
            <Download className="mr-1 h-4 w-4" /> Excel (CSV)
          </Button>
        </CardContent>
      </Card>

      {rangeError ? <p className="text-sm text-destructive">{rangeError}</p>
        : report.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        : report.error ? <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Could not read the breaks: {(report.error as Error).message}</p>
        : days.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No breaks in this range{line !== "__all__" || q || onlyOver ? " for this filter" : ""}.</p>
        : days.map((d) => (
          <Card key={d.date}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted/40 px-4 py-2.5">
              <span className="flex items-center gap-2 font-semibold"><CalendarDays className="h-4 w-4" /> {DAY_LABEL.format(new Date(`${d.date}T00:00:00Z`))}</span>
              <span className="text-sm text-muted-foreground">{d.breaks} break{d.breaks === 1 ? "" : "s"} · {d.people} people</span>
              {d.overPeople > 0 && <Badge className="bg-destructive text-destructive-foreground">{d.overPeople} over allowance</Badge>}
              {d.forgotten > 0 && <Badge variant="outline" className="border-amber-500 text-amber-700">{d.forgotten} not ended</Badge>}
            </div>
            <CardContent className="p-0">
              {d.lines.map((l) => (
                <div key={l.line} className="border-b last:border-0">
                  <div className="flex items-center gap-2 px-4 pb-1 pt-3 text-sm font-semibold">
                    {l.line}
                    {l.shifts.map((s) => <Badge key={s} variant="outline" className="font-normal">{s}</Badge>)}
                  </div>
                  <table className="w-full table-fixed text-sm">
                    <colgroup><col className="w-[30%]" /><col className="w-[10%]" /><col className="w-[12%]" /><col className="w-[10%]" /><col className="w-[16%]" /><col className="w-[22%]" /></colgroup>
                    <thead className="text-left text-xs uppercase text-muted-foreground">
                      <tr><th className="px-4 py-1.5">Employee</th><th className="px-2 py-1.5">Out</th><th className="px-2 py-1.5">Back</th><th className="px-2 py-1.5 text-right">Break</th><th className="px-2 py-1.5">Via</th><th className="px-4 py-1.5 text-right">Day total / allowed</th></tr>
                    </thead>
                    <tbody>
                      {l.rows.map((r, i) => {
                        const p = d.byPerson.get(r.employee_id)!;
                        const st = breakState(r);
                        const firstOfPerson = i === 0 || l.rows[i - 1].employee_id !== r.employee_id;
                        return (
                          <tr key={`${r.employee_id}-${r.break_start}`} className={cn("border-t", p.over && "bg-destructive/5")}>
                            <td className="px-4 py-2">
                              {firstOfPerson && (
                                <button type="button" className="text-left font-medium hover:underline" onClick={() => onOpenPerson(r.employee_id)}>{r.full_name}</button>
                              )}
                              {(r.start_note || r.end_note) && <div className="text-xs text-muted-foreground">{[r.start_note, r.end_note].filter(Boolean).join(" / ")}</div>}
                            </td>
                            <td className="px-2 py-2 tabular-nums">{londonTime(r.break_start)}</td>
                            <td className="px-2 py-2 tabular-nums">
                              {st === "ended" ? londonTime(r.break_end) : st === "running"
                                ? <span className="font-medium text-amber-700">on break</span>
                                : <span className="font-medium text-destructive">never ended</span>}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">{st === "forgotten" ? "—" : minutesLabel(countedMinutes(r))}</td>
                            <td className={cn("px-2 py-2 text-xs", [r.start_how, r.end_how].includes("typed") ? "font-medium text-amber-700" : [r.start_how, r.end_how].includes("admin") ? "font-medium text-sky-700" : "text-muted-foreground")}>
                              {howLabel(r.start_how)}{r.end_how ? ` → ${howLabel(r.end_how)}` : ""}
                            </td>
                            <td className={cn("px-4 py-2 text-right tabular-nums", p.over && "font-bold text-destructive")}>
                              {firstOfPerson ? <>{minutesLabel(p.totalMin)} / {minutesLabel(p.allowanceMin)}{p.over && ` · over ${minutesLabel(p.totalMin - p.allowanceMin)}`}</> : ""}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
    </div>
  );
}
