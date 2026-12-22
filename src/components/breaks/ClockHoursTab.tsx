import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { AlarmClockOff, CalendarDays, Clock, Download, History, LogOut, UserX, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { londonTime, type Punch, type PunchKind } from "@/lib/punches";
import { boardVsClock, clockShifts, forgottenClockOuts, hoursLabel, londonDay, type ClockShift } from "@/lib/clockHours";

/**
 * Hours (owner, 21/12/2026): what the kiosk's clock in / clock out add up to, for one day.
 *
 * - Hours worked per person: in, out, breaks, hours, with an Excel export.
 * - The board against the clock: on the board and not clocked in; clocked in and not on
 *   the board. Shown only, never corrected either way (AGENTS.md: the board and the clock
 *   are two separate records).
 * - Forgot to clock out: still clocked in well past their shift; an admin closes it with
 *   a time and a reason through the same correction as a forgotten break.
 *
 * Shown and exported only: the board reconciliation and the month close keep reading the
 * TimeMoto import (owner's decision, 21/12/2026).
 */

type Person = { id: string; full_name: string; department: string | null; shift_hours: number | null };
type BoardRow = { employee_id: string; shift: string | null; status: string };

const STATUS: Record<ClockShift["status"] | "forgot", { label: string; tone: string }> = {
  done: { label: "Clocked out", tone: "bg-emerald-600/10 text-emerald-800 border-emerald-600/30" },
  at_work: { label: "At work", tone: "bg-an-blue/10 text-an-blue-ink border-an-blue/30" },
  forgot: { label: "Forgot to clock out", tone: "bg-destructive/10 text-destructive border-destructive/40" },
  no_clock_out: { label: "Forgot to clock out", tone: "bg-destructive/10 text-destructive border-destructive/40" },
};

const BOARD_STATUS: Record<string, string> = { assigned: "On the board", overtime: "Overtime", training: "Training" };

/** A range wide enough for every shift that starts on `day` (London), night shifts included. */
function windowFor(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  return { from: new Date(d.getTime() - 24 * 3600_000).toISOString(), to: new Date(d.getTime() + 36 * 3600_000).toISOString() };
}

export function ClockHoursTab({ people, canManage, clockOn, onCorrect, now }: {
  people: Person[];
  canManage: boolean;
  clockOn: boolean;
  onCorrect: (employeeId: string, preset: PunchKind | null) => void;
  now: Date;
}) {
  const today = londonDay(now);
  const [day, setDay] = useState(today);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const nameOf = (id: string) => byId.get(id)?.full_name ?? "Unknown";

  const punches = useQuery({
    queryKey: ["time_punches", "clock-hours", day],
    refetchInterval: day === today ? 60_000 : false,
    queryFn: async () => {
      const w = windowFor(day);
      const { data, error } = await supabase.from("time_punches")
        .select("id, employee_id, kind, punched_at, source")
        .gte("punched_at", w.from).lt("punched_at", w.to)
        .order("punched_at", { ascending: true }).limit(5000);
      if (error) throw error;
      return (data ?? []) as Punch[];
    },
  });
  // The board is read, never written (AGENTS.md: the board and the clock are separate).
  const board = useQuery({
    queryKey: ["daily_allocations", "clock-hours", day],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("daily_allocations")
        .select("employee_id, shift, status").eq("on_date", day);
      if (error) throw error;
      return (data ?? []) as BoardRow[];
    },
  });

  const shifts = useMemo(
    () => clockShifts(punches.data ?? [], now).filter((s) => s.day === day)
      .sort((a, b) => nameOf(a.employee_id).localeCompare(nameOf(b.employee_id)) || a.clock_in.localeCompare(b.clock_in)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [punches.data, now, day, byId],
  );
  const forgotten = useMemo(() => forgottenClockOuts(shifts, now, (id) => byId.get(id)?.shift_hours ?? null), [shifts, now, byId]);
  const vs = useMemo(() => boardVsClock(board.data ?? [], shifts), [board.data, shifts]);
  const boardOf = useMemo(() => new Map((board.data ?? []).map((b) => [b.employee_id, b])), [board.data]);
  // A shift with no clock out yet has no hours to pay: the total, the export and the
  // "worked" column count only shifts that were clocked out. While at work the column
  // shows the time so far, marked as such.
  const forgottenKeys = useMemo(() => new Set(forgotten.map((s) => s.employee_id + s.clock_in)), [forgotten]);
  const statusOf = (s: ClockShift) => (forgottenKeys.has(s.employee_id + s.clock_in) ? "forgot" : s.status);
  const totalMin = shifts.filter((s) => s.status === "done").reduce((t, s) => t + s.worked_min, 0);
  const openCount = shifts.filter((s) => s.status !== "done").length;
  const atWork = shifts.filter((s) => statusOf(s) === "at_work").length;

  const anyClock = shifts.length > 0;

  const exportXlsx = () => {
    const rows = shifts.map((s) => ({
      Date: s.day,
      Name: nameOf(s.employee_id),
      Department: byId.get(s.employee_id)?.department ?? "",
      "Clock in": londonTime(s.clock_in),
      "Clock out": s.clock_out ? londonTime(s.clock_out) : "",
      Breaks: s.breaks,
      "Break minutes": s.break_min,
      "Worked hours": s.status === "done" ? Math.round((s.worked_min / 60) * 100) / 100 : "",
      Status: STATUS[statusOf(s)].label + (s.corrected_out ? " (corrected by admin)" : ""),
      Board: BOARD_STATUS[boardOf.get(s.employee_id)?.status ?? ""] ?? (boardOf.has(s.employee_id) ? boardOf.get(s.employee_id)!.status : "Not on the board"),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [{ wch: 11 }, { wch: 28 }, { wch: 16 }, { wch: 9 }, { wch: 9 }, { wch: 7 }, { wch: 13 }, { wch: 13 }, { wch: 30 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Kiosk hours");
    XLSX.writeFile(wb, `kiosk-hours-${day}.xlsx`);
  };

  return (
    <div className="space-y-4" data-testid="clock-hours">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <label htmlFor="clock-hours-day" className="flex items-center gap-1.5 text-sm font-medium"><CalendarDays className="h-4 w-4" /> Day</label>
          <div className="mt-1 flex items-center gap-2">
            <Input id="clock-hours-day" type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-44" />
            {day !== today && <Button type="button" variant="ghost" size="sm" onClick={() => setDay(today)}>Today</Button>}
          </div>
        </div>
        <Button type="button" variant="outline" onClick={exportXlsx} disabled={!anyClock}>
          <Download className="mr-2 h-4 w-4" /> Export to Excel
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">
        Hours from clock in and clock out at the kiosk, the TimeMoto backup. They are not added to the TimeMoto import,
        the board reconciliation or the month close.{!clockOn && day === today && " The backup is off today, so the kiosk takes breaks only."}
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure icon={Users} label="Clocked in" value={String(shifts.length)} />
        <Figure icon={Clock} label="At work now" value={day === today ? String(atWork) : "—"} />
        <Figure icon={History} label="Hours, clocked out" value={hoursLabel(totalMin)} />
        <Figure icon={AlarmClockOff} label="Forgot to clock out" value={String(forgotten.length)} alert={forgotten.length > 0} />
      </div>

      {punches.isLoading ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Loading the day's punches…</CardContent></Card>
      ) : punches.isError ? (
        <Card><CardContent className="p-8 text-center text-sm text-destructive">Could not read the punches: {(punches.error as Error).message}</CardContent></Card>
      ) : !anyClock ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted"><Clock className="h-7 w-7 text-muted-foreground" /></div>
            <p className="text-base font-semibold">Nobody clocked in at the kiosk on this day</p>
            <p className="max-w-md text-sm text-muted-foreground">TimeMoto is the clock. Hours appear here only on days the TimeMoto backup was switched on and people clocked in at the kiosk.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {forgotten.length > 0 && (
            <Card className="border-destructive/40" data-testid="clock-forgotten">
              <CardHeader className="border-b pb-3">
                <CardTitle className="flex items-center gap-2 text-base text-destructive"><AlarmClockOff className="h-4 w-4" /> Forgot to clock out</CardTitle>
                <p className="text-sm text-muted-foreground">Still clocked in more than 30 minutes past the end of their shift. Clock them out at the time they left, with a reason.</p>
              </CardHeader>
              <CardContent className="p-0">
                <ul className="divide-y">
                  {forgotten.map((s) => (
                    <li key={s.employee_id + s.clock_in} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <p className="font-medium">{nameOf(s.employee_id)}</p>
                        <p className="text-sm text-muted-foreground">
                          Clocked in at {londonTime(s.clock_in)}
                          {s.day !== today ? ` on ${s.day}` : ""}. Shift of {byId.get(s.employee_id)?.shift_hours ?? 12} h.
                        </p>
                      </div>
                      {canManage && (
                        <Button type="button" size="sm" variant="outline" onClick={() => onCorrect(s.employee_id, "clock_out")}>
                          <LogOut className="mr-1 h-3.5 w-3.5" /> Clock out
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2" data-testid="clock-vs-board">
            <Card>
              <CardHeader className="border-b pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><UserX className="h-4 w-4" /> On the board, not clocked in</CardTitle>
                <p className="text-sm text-muted-foreground">Expected at work (on a line, overtime or training) with no clock in at the kiosk. Sick and holiday are left out.</p>
              </CardHeader>
              <CardContent className="p-0">
                {board.isError ? <p className="p-4 text-sm text-muted-foreground">The board is not available to this login.</p>
                  : vs.notClockedIn.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Everyone on the board clocked in.</p>
                  : (
                    <ul className="max-h-80 divide-y overflow-auto">
                      {vs.notClockedIn.map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => {
                        const b = boardOf.get(id);
                        return (
                          <li key={id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                            <span className="font-medium">{name}</span>
                            <span className="text-muted-foreground">{[b?.shift, BOARD_STATUS[b?.status ?? ""]].filter(Boolean).join(", ")}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="border-b pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4" /> Clocked in, not on the board</CardTitle>
                <p className="text-sm text-muted-foreground">Clocked in at the kiosk with no row on this day's board. The board is not changed from here.</p>
              </CardHeader>
              <CardContent className="p-0">
                {board.isError ? <p className="p-4 text-sm text-muted-foreground">The board is not available to this login.</p>
                  : vs.notOnBoard.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Everyone who clocked in is on the board.</p>
                  : (
                    <ul className="max-h-80 divide-y overflow-auto">
                      {vs.notOnBoard.map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => (
                        <li key={id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                          <span className="font-medium">{name}</span>
                          <span className="text-muted-foreground">{byId.get(id)?.department ?? ""}</span>
                        </li>
                      ))}
                    </ul>
                  )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="border-b pb-3">
              <CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4" /> Hours worked</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm" data-testid="clock-hours-table">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-3 font-medium">Name</th>
                    <th className="p-3 font-medium">Clock in</th>
                    <th className="p-3 font-medium">Clock out</th>
                    <th className="p-3 text-right font-medium">Breaks</th>
                    <th className="p-3 text-right font-medium">Worked</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shifts.map((s) => (
                    <tr key={s.employee_id + s.clock_in}>
                      <td className="p-3">
                        <p className="font-medium">{nameOf(s.employee_id)}</p>
                        {byId.get(s.employee_id)?.department && <p className="text-xs text-muted-foreground">{byId.get(s.employee_id)!.department}</p>}
                      </td>
                      <td className="p-3 font-figure tabular-nums">{londonTime(s.clock_in)}</td>
                      <td className="p-3 font-figure tabular-nums">
                        {s.clock_out ? londonTime(s.clock_out) : "—"}
                        {s.corrected_out && <span className="ml-1.5 font-sans text-xs text-muted-foreground" title="Entered by an admin">corrected</span>}
                      </td>
                      <td className="p-3 text-right tabular-nums">{s.breaks ? `${s.breaks} · ${s.break_min} min` : "—"}</td>
                      <td className="p-3 text-right font-figure tabular-nums">
                        {s.status === "done" ? <span className="font-semibold">{hoursLabel(s.worked_min)}</span>
                          : statusOf(s) === "at_work" ? <span className="text-muted-foreground" title="Not counted until they clock out">{hoursLabel(s.worked_min)} <span className="font-sans text-xs">so far</span></span>
                          : "—"}
                      </td>
                      <td className="p-3"><Badge variant="outline" className={cn("font-medium", STATUS[statusOf(s)].tone)}>{STATUS[statusOf(s)].label}</Badge></td>
                      <td className="whitespace-nowrap p-3 text-right">
                        <Button type="button" variant="ghost" size="sm" onClick={() => onCorrect(s.employee_id, null)}>
                          <History className="mr-1 h-4 w-4" /> History
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 bg-muted/30 font-semibold">
                  <tr>
                    <td className="p-3" colSpan={4}>
                      {shifts.length} {shifts.length === 1 ? "person" : "people"}
                      {openCount > 0 && <span className="ml-2 font-normal text-muted-foreground">Total of clocked-out shifts; {openCount} not clocked out yet.</span>}
                    </td>
                    <td className="p-3 text-right font-figure tabular-nums">{hoursLabel(totalMin)}</td>
                    <td className="p-3" colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function Figure({ icon: Icon, label, value, alert = false }: { icon: typeof Clock; label: string; value: string; alert?: boolean }) {
  return (
    <Card className={cn(alert && "border-destructive/50 bg-destructive/5")}>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", alert ? "bg-destructive text-destructive-foreground" : "bg-an-navy/10 text-an-navy")}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className={cn("font-figure text-2xl font-bold tabular-nums", alert && "text-destructive")}>{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
