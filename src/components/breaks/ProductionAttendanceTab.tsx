import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BellRing, History, Loader2, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { londonTime } from "@/lib/punches";
import {
  codeLabel, countBy, hoursLabel, matchesFilter, matchesSearch, MISSING_LABEL, normaliseRows, sortRows,
  STATE_LABEL, STATE_TONE, type ProductionFilter, type ProductionRow, type Tone,
} from "@/lib/productionAttendance";

/**
 * Production (BLOCO 203, owner 31/12/2026): every active Production employee on one board,
 * live from the kiosk. Green working, orange on a break, red not working, blue holiday, and
 * yellow where the office has to act. Shown only: it writes nothing, and a missing clock in
 * is the board and the clock disagreeing, which is shown and never corrected (AGENTS.md).
 */

const TONE: Record<Tone, string> = {
  green: "bg-emerald-600 text-white",
  orange: "bg-orange-500 text-white",
  red: "bg-red-600 text-white",
  blue: "bg-sky-600 text-white",
  yellow: "bg-yellow-300 text-yellow-950",
};

const FILTERS: { value: ProductionFilter; label: string; tone?: Tone }[] = [
  { value: "all", label: "Everyone" },
  { value: "in", label: "Working", tone: "green" },
  { value: "break", label: "On break", tone: "orange" },
  { value: "off", label: "Not working", tone: "red" },
  { value: "holiday", label: "Holiday", tone: "blue" },
  { value: "action", label: "Action needed", tone: "yellow" },
];

function Dot({ tone }: { tone: Tone }) {
  return <span className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", TONE[tone].split(" ")[0])} aria-hidden="true" />;
}

function StatusBadge({ row }: { row: ProductionRow }) {
  const tone = STATE_TONE[row.state];
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", TONE[tone])}>
      {STATE_LABEL[row.state]}
      {row.state === "break" && row.since ? ` since ${londonTime(row.since)}` : ""}
    </span>
  );
}

export function ProductionAttendanceTab({ onOpenPerson }: { onOpenPerson: (employeeId: string) => void }) {
  const { session } = useAuth();
  const [filter, setFilter] = useState<ProductionFilter>("all");
  const [q, setQ] = useState("");
  const board = useQuery({
    enabled: !!session,
    queryKey: ["production_attendance_today"],
    refetchInterval: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("production_attendance_today" as never);
      if (error) throw error;
      return normaliseRows(data);
    },
  });
  const rows = useMemo(() => board.data ?? [], [board.data]);
  const counts = useMemo(() => countBy(rows), [rows]);
  const shown = useMemo(() => sortRows(rows.filter((r) => matchesFilter(r, filter) && matchesSearch(r, q))), [rows, filter, q]);

  if (board.isLoading) {
    return <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading the Production board…</div>;
  }
  if (board.error) {
    const msg = (board.error as { message?: string }).message ?? String(board.error);
    const notYet = /production_attendance_today|schema cache|does not exist/i.test(msg);
    return (
      <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
        {notYet ? "The Production board needs BLOCO 203 in the database. Nothing is lost: the other tabs work as before." : `Could not read the Production board: ${msg}`}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" onClick={() => setFilter(f.value)} aria-pressed={filter === f.value}
            className={cn("flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-medium",
              filter === f.value ? "border-an-navy bg-an-navy text-white" : "bg-card hover:bg-accent")}>
            {f.tone && <Dot tone={f.tone} />}
            {f.label}
            <span className="tabular-nums opacity-70">{counts[f.value]}</span>
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or code" className="pl-8" aria-label="Search by name or code" />
        </div>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          {shown.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              {rows.length === 0 ? "No active employees are in the Production department." : "Nobody matches this filter."}
            </p>
          ) : (
            <table className="w-full min-w-[960px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-3 font-semibold">Employee</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold">Clock in</th>
                  <th className="p-3 font-semibold">Clock out</th>
                  <th className="p-3 font-semibold">Breaks</th>
                  <th className="p-3 text-right font-semibold">Worked</th>
                  <th className="p-3 font-semibold">Needs attention</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.employee_id} className={cn("border-b align-top last:border-0", r.missing && "bg-yellow-50")}>
                    <td className="p-3">
                      <div className="font-medium">{r.full_name}</div>
                      <div className="text-xs text-muted-foreground">{codeLabel(r)} · {r.department ?? "Production"}</div>
                    </td>
                    <td className="p-3"><StatusBadge row={r} /></td>
                    <td className="p-3 tabular-nums">{londonTime(r.clock_in_at)}</td>
                    <td className="p-3 tabular-nums">{londonTime(r.clock_out_at)}</td>
                    <td className="p-3 tabular-nums">
                      {(r.breaks ?? []).length === 0 ? "—" : (
                        <ul className="space-y-0.5">
                          {(r.breaks ?? []).map((b) => (
                            <li key={b.start}>{londonTime(b.start)}–{b.end ? londonTime(b.end) : "now"}</li>
                          ))}
                        </ul>
                      )}
                      {(r.break_min ?? 0) > 0 && <div className="text-xs text-muted-foreground">{hoursLabel(r.break_min)} in all</div>}
                    </td>
                    <td className="p-3 text-right font-semibold tabular-nums">{hoursLabel(r.worked_min)}</td>
                    <td className="p-3">
                      {r.missing && (
                        <span className="inline-flex items-start gap-1.5 rounded-md bg-yellow-300 px-2 py-1 text-xs font-semibold text-yellow-950">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {MISSING_LABEL[r.missing]}
                        </span>
                      )}
                      {r.reminder_at && (
                        <div className="mt-1 flex items-center gap-1 text-xs text-orange-700">
                          <BellRing className="h-3.5 w-3.5" aria-hidden="true" /> Supervisors told at {londonTime(r.reminder_at)}: not back from break
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => onOpenPerson(r.employee_id)}>
                        <History className="mr-1 h-4 w-4" /> History
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        From the kiosk, refreshed every 30 seconds. "No clock in" compares with the Headcount board and changes neither.
        Holiday is approved holiday leave. A break past its limit tells the break supervisors once.
      </p>
    </div>
  );
}
