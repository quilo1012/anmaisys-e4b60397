import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import {
  Users, HandCoins, Hourglass, CheckCircle2, Ban, Gauge,
  UsersRound, CalendarCheck, CalendarDays, FileBarChart, History, Factory, RefreshCw,
} from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { ControlPlate, ControlField } from "@/components/ui/ControlPlate";
import { DateField } from "@/components/ui/DateField";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { KpiCard } from "@/components/reports/KpiCard";
import { DateRangeFilter, getPresetRange, type DateRange, type DateRangePreset } from "@/components/DateRangeFilter";
import { ShiftFilter, type ShiftValue } from "@/components/ShiftFilter";
import { Panel, BarList, QuickActions, NotYours, type Shortcut } from "@/components/dashboards/DashboardParts";
import { TrendColumns } from "@/components/dashboards/TrendColumns";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { currentShift } from "@/lib/operationalShift";
import { tallyBoard, boardTrend, type BoardTally } from "@/lib/boardTally";
import { foldTrainingArea, isTrainingArea } from "@/lib/headcountBlocks";
import { overtimeCoverage } from "@/lib/overtimeCoverage";
import { type OvertimeResponse } from "@/lib/overtimeRequests";
import { useShiftRoster, useAllocations, useHeadcountAreas, useBoardTrend } from "@/hooks/useHeadcount";
import { useOvertimeRequestsBetween, useOvertimeResponsesFor, useOvertimeOutcomesFor } from "@/hooks/useOvertimeRequests";
import { useReportSummary } from "@/hooks/useReportSummary";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Production's own dashboard: the people on the lines, the overtime asked for, and
 * what the lines made — each from the screen that owns it, by that screen's rules.
 *
 * Every section asks for its own permission, because each comes from a screen with
 * its own: the staffing figures are the Headcount board's (`headcount.view`), the
 * overtime is the overtime screen's (`overtime.manage`), the output is RAG Weekly's
 * (`rag.view`). Opening this page grants none of them — a manager who cannot open the
 * board does not read it here either, and the database's policies still decide every
 * row that comes back.
 */

type Shift = "Day" | "Night";
const SHIFTS: Shift[] = ["Day", "Night"];
const iso = (d: Date) => format(d, "yyyy-MM-dd");

const SHORTCUTS: Shortcut[] = [
  { label: "Board", to: "/dashboard/headcount", icon: UsersRound, action: "headcount.view" },
  { label: "Overtime", to: "/dashboard/overtime", icon: HandCoins, action: "overtime.manage" },
  { label: "Attendance", to: "/dashboard/attendance", icon: CalendarCheck, action: "workforce.view" },
  { label: "Annual Leave", to: "/dashboard/leave", icon: CalendarDays, action: "workforce.view" },
  { label: "RAG Weekly", to: "/dashboard/rag-weekly", icon: Gauge, action: "rag.view" },
  { label: "Production Control", to: "/dashboard/shift-history", icon: History, action: "production.manage" },
  { label: "Reports", to: "/dashboard/reports", icon: FileBarChart, action: "reports.analytics" },
];

export default function ProductionDashboardPage() {
  const { role } = useAuth();
  const qc = useQueryClient();
  const opened = useMemo(() => currentShift(), []);
  const [day, setDay] = useState(opened.operationalDate);
  const [range, setRange] = useState<DateRange>(() => getPresetRange("7d"));
  const [preset, setPreset] = useState<DateRangePreset>("7d");
  const [shift, setShift] = useState<ShiftValue>("ALL");

  const from = iso(range.from ?? parseISO(day));
  const to = iso(range.to ?? parseISO(day));
  const shifts: Shift[] = shift === "DAY" ? ["Day"] : shift === "NIGHT" ? ["Night"] : SHIFTS;

  const mayStaff = can(role, "headcount.view");
  const mayOvertime = can(role, "overtime.manage");
  const mayOutput = can(role, "rag.view");

  return (
    <DashboardLayout>
      <PageHeader
        module="Production"
        title="Production Dashboard"
        description="Who is on the lines, the overtime asked for, and what the lines made."
        icon={<Factory />}
      />

      {/* The two dates answer different questions, so they are two controls with their
          own labels: the board is one day; trends, overtime and output are a period.
          On a phone they sit in a two-column plate — day and period side by side, the
          shift full width under them with Refresh — instead of three stacked rows of
          different widths that took the first screen before a single figure. */}
      <ControlPlate className="mb-4 grid grid-cols-2 gap-x-3 gap-y-3 sm:flex">
        <ControlField label="Board day" className="min-w-0">
          <DateField value={day} onChange={(d) => d && setDay(d)} aria-label="Board day" className="w-full sm:w-[8.5rem]" />
        </ControlField>
        <ControlField label="Period" className="min-w-0">
          <DateRangeFilter value={range} preset={preset} onChange={(r, p) => { setRange(r); setPreset(p); }} className="h-10 w-full sm:w-auto" />
        </ControlField>
        <ControlField label="Shift" className="col-span-2 min-w-0 sm:col-span-1">
          <div className="flex items-center gap-2">
            <ShiftFilter value={shift} onChange={setShift} fill className="sm:w-auto" />
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10 shrink-0 sm:hidden"
              onClick={() => void qc.invalidateQueries()}
              aria-label="Refresh all figures"
              title="Refresh all figures"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </ControlField>
        <Button
          variant="outline"
          className="hidden h-10 gap-1.5 self-end sm:ml-auto sm:inline-flex"
          onClick={() => void qc.invalidateQueries()}
          aria-label="Refresh all figures"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </ControlPlate>

      <div className="space-y-6">
        {/* The page answers two questions, and each section says which one it is: the
            board day on top, then everything that adds up the period. "Absence in the
            period" sat beside the day's cards and was read as a daily figure. */}
        <section className="space-y-3" aria-labelledby="staffing-h">
          <SectionHeading><span id="staffing-h">Staffing on the boards — {format(parseISO(day), "EEE dd/MM")}</span></SectionHeading>
          {mayStaff
            ? <Staffing day={day} shifts={shifts} />
            : <NotYours what="Staffing" />}
        </section>

        {mayStaff && (
          <section className="space-y-3" aria-labelledby="period-h">
            <SectionHeading><span id="period-h">In the period — {fmtRange(from, to)}</span></SectionHeading>
            <p className="-mt-1 text-xs text-muted-foreground">
              Every figure from here down adds up all the days in the period, both shifts unless one is chosen above.
            </p>
            <StaffingPeriod from={from} to={to} />
          </section>
        )}

        <section className="space-y-3" aria-labelledby="ot-h">
          <SectionHeading><span id="ot-h">Overtime — {fmtRange(from, to)}</span></SectionHeading>
          {mayOvertime ? <Overtime from={from} to={to} shifts={shifts} /> : <NotYours what="Overtime" />}
        </section>

        <section className="space-y-3" aria-labelledby="out-h">
          <SectionHeading><span id="out-h">Output — {fmtRange(from, to)}</span></SectionHeading>
          {mayOutput ? <Output from={from} to={to} shift={shift} /> : <NotYours what="Output against plan" />}
        </section>

        <section className="space-y-3" aria-labelledby="qa-h">
          <SectionHeading><span id="qa-h">Go to</span></SectionHeading>
          <QuickActions items={SHORTCUTS} />
        </section>
      </div>
    </DashboardLayout>
  );
}

function fmtRange(from: string, to: string) {
  const f = format(parseISO(from), "dd/MM");
  const t = format(parseISO(to), "dd/MM");
  return f === t ? f : `${f} – ${t}`;
}

/** The Headcount board's own figures for one shift on one day. */
function useBoardTally(shift: Shift, day: string) {
  const { data: roster = [], boardById, isLoading: rl } = useShiftRoster(shift, day);
  const { data: allocations = [], isLoading: al, error } = useAllocations(day, shift);
  const { data: allAreas = [], isLoading: ar } = useHeadcountAreas();
  // The board reads the Training area as the Training column (`foldTrainingArea`), so
  // this reads it the same way — or the dashboard would count them on a line.
  const areas = useMemo(() => allAreas.filter((a) => !isTrainingArea(a)), [allAreas]);
  const tally = useMemo(
    () => tallyBoard({
      allocations: foldTrainingArea(allocations, allAreas), areas, roster, drawable: (id) => boardById.has(id),
    }),
    [allocations, allAreas, areas, roster, boardById],
  );
  return { tally, areas, isLoading: rl || al || ar, error };
}

function sumTallies(ts: BoardTally[]) {
  const s = { onRota: 0, working: 0, inProduction: 0, onLines: 0, support: 0, overtime: 0, training: 0, notPlaced: 0, sick: 0, holiday: 0, unpaid: 0, away: 0 };
  for (const t of ts) {
    s.onRota += t.onRota; s.working += t.working; s.inProduction += t.inProduction; s.onLines += t.onLines; s.support += t.support;
    s.overtime += t.overtime; s.training += t.training; s.notPlaced += t.notPlaced;
    s.sick += t.away.sick; s.holiday += t.away.holiday; s.unpaid += t.away.unpaid; s.away += t.away.total;
  }
  return s;
}

function Staffing({ day, shifts }: { day: string; shifts: Shift[] }) {
  const dayBoard = useBoardTally("Day", day);
  const nightBoard = useBoardTally("Night", day);
  const boards = { Day: dayBoard, Night: nightBoard };
  const shown = shifts.map((s) => boards[s]);
  const loading = shown.some((b) => b.isLoading);
  const failed = shown.find((b) => b.error)?.error;
  const t = sumTallies(shown.map((b) => b.tally));
  const boardLink = (s?: Shift) => `/dashboard/headcount?date=${day}&shift=${s ?? (shifts.length === 1 ? shifts[0] : "Split")}`;

  if (failed) {
    return <Panel title="Staffing" error={failed}>{null}</Panel>;
  }

  return (
    <div className="space-y-3">
      <StaffingHero t={t} boards={boards} shifts={shifts} loading={loading} boardLink={boardLink} />
      <AreaTable boards={boards} shifts={shifts} loading={loading} day={day} />
    </div>
  );
}

/** The share of `of` that `n` is, as a CSS width. */
const pct = (n: number, of: number) => `${of > 0 ? (n / of) * 100 : 0}%`;

const SEGMENTS = {
  working: "bg-primary",
  away: "bg-warning",
  training: "bg-muted-foreground/50",
  // Striped, so "not placed" does not rest on colour alone.
  notPlaced: "bg-[repeating-linear-gradient(135deg,hsl(var(--destructive))_0_3px,hsl(var(--destructive)/0.25)_3px_7px)]",
} as const;

/**
 * The board day in one look: how many of the people due in are working, and, per
 * shift, one bar of who is working, away, in training or on no row of the board.
 * It replaces six cards of the same weight, where "Not placed" — the one figure
 * that needs somebody — read like the rest. The numbers are the board's own
 * (`tallyBoard`), unchanged.
 */
function StaffingHero({ t, boards, shifts, loading, boardLink }: {
  t: ReturnType<typeof sumTallies>;
  boards: Record<Shift, ReturnType<typeof useBoardTally>>;
  shifts: Shift[];
  loading: boolean;
  boardLink: (s?: Shift) => string;
}) {
  if (loading) {
    return (
      <Card aria-busy="true" aria-label="Loading staffing">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <Skeleton className="h-12 w-72" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-3/4" />
        </CardContent>
      </Card>
    );
  }
  const widest = Math.max(1, ...shifts.map((s) => boards[s].tally.onRota));
  return (
    <Card>
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-5xl font-bold leading-none tracking-tight tabular-nums sm:text-6xl">{t.working}</span>
            <span className="text-base font-medium sm:text-lg">of {t.onRota} due in are working</span>
          </p>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-muted-foreground">
            <div>
              <dd className="text-2xl font-semibold tabular-nums text-foreground">{t.inProduction}</dd>
              <dt>in production: {t.onLines} on lines, {t.support} support</dt>
            </div>
            <div>
              <dd className="text-2xl font-semibold tabular-nums text-foreground">{t.overtime}</dd>
              <dt>on an overtime row</dt>
            </div>
          </dl>
        </div>

        <ul className="space-y-3">
          {shifts.map((s) => {
            const b = boards[s].tally;
            return (
              <li key={s}>
                <Link
                  to={boardLink(s)}
                  className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-md p-1 hover:bg-muted/50 sm:grid-cols-[5rem_minmax(0,1fr)_9rem]"
                  aria-label={`${s} shift: ${b.working} of ${b.onRota} due in working, ${b.away.total} away, ${b.training} in training, ${b.notPlaced} not placed. Open the board.`}
                >
                  <span className={cn(
                    "justify-self-start rounded px-2 py-0.5 text-sm font-semibold",
                    s === "Day" ? "bg-shift-day/15 text-shift-day-strong" : "bg-shift-night/15 text-shift-night-strong",
                  )}>{s}</span>
                  <span className="flex h-7 overflow-hidden rounded bg-muted" aria-hidden>
                    <span className={SEGMENTS.working} style={{ width: pct(b.working, widest) }} />
                    <span className={SEGMENTS.away} style={{ width: pct(b.away.total, widest) }} />
                    <span className={SEGMENTS.training} style={{ width: pct(b.training, widest) }} />
                    <span className={SEGMENTS.notPlaced} style={{ width: pct(b.notPlaced, widest) }} />
                  </span>
                  <span className="col-start-2 text-sm text-muted-foreground sm:col-start-auto">
                    <b className="text-base font-semibold tabular-nums text-foreground">{b.working}</b> of {b.onRota} working
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-4 text-sm">
          <Key className={SEGMENTS.working}>Working {t.working}</Key>
          <Key className={SEGMENTS.away}>Away {t.away}: {t.sick} sick, {t.holiday} holiday, {t.unpaid} unpaid</Key>
          {t.training > 0 && <Key className={SEGMENTS.training}>Training {t.training}</Key>}
          <Key className={SEGMENTS.notPlaced}>
            <span className={t.notPlaced ? "font-semibold text-destructive-strong" : undefined}>Not placed {t.notPlaced}</span>
            <span className="text-muted-foreground">, due in but on no row of the board</span>
          </Key>
          {t.notPlaced > 0 && (
            <Link to={boardLink()} className="font-medium text-primary hover:underline sm:ml-auto">
              Place {t.notPlaced === 1 ? "them" : `the ${t.notPlaced}`} on the board
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Key({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cn("h-3.5 w-3.5 shrink-0 rounded-sm", className)} aria-hidden />
      <span>{children}</span>
    </span>
  );
}

/** Everything that adds up the period, from the boards: who worked each day, and the days away. */
function StaffingPeriod({ from, to }: { from: string; to: string }) {
  const trend = useBoardTrend(from, to, true);
  const trendDays = useMemo(
    () => (trend.data ? boardTrend(trend.data.rows, from, to, trend.data.drawableOn) : []),
    [trend.data, from, to],
  );
  const sum = useMemo(() => {
    const s = { sick: 0, holiday: 0, unpaid: 0, training: 0 };
    for (const d of trendDays) { s.sick += d.sick; s.holiday += d.holiday; s.unpaid += d.unpaid; s.training += d.training; }
    return s;
  }, [trendDays]);
  const away = sum.sick + sum.holiday + sum.unpaid;
  const kinds = [
    { label: "sick", n: sum.sick, bar: "bg-destructive", text: "text-destructive-strong" },
    { label: "holiday", n: sum.holiday, bar: "bg-warning", text: "text-warning-strong" },
    { label: "unpaid", n: sum.unpaid, bar: "bg-muted-foreground", text: "text-foreground" },
  ];

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Panel className="lg:col-span-2" title="People working each day" description="Both shifts. Away days are stacked on top."
        loading={trend.isLoading} error={trend.error} onRetry={() => void trend.refetch()}>
        <TrendColumns
          title="People working each day"
          unit="working"
          points={trendDays.map((d) => ({
            on_date: d.on_date,
            value: d.working,
            stacked: d.sick + d.holiday + d.unpaid,
            stackedLabel: "away",
            detail: [`${d.overtime} on overtime`, `${d.sick + d.holiday + d.unpaid} away`],
          }))}
        />
      </Panel>
      <Panel title="Days away" description="One per person for each day marked away on a board."
        loading={trend.isLoading} error={trend.error} onRetry={() => void trend.refetch()} to="/dashboard/attendance" toLabel="Attendance">
        {away === 0 ? (
          <p className="text-sm text-muted-foreground">No absence marked on the boards in this period.</p>
        ) : (
          <div className="space-y-4">
            <p className="flex items-baseline gap-2">
              <span className="text-4xl font-bold leading-none tabular-nums">{away}</span>
              <span className="text-sm text-muted-foreground">day{away === 1 ? "" : "s"} away</span>
            </p>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              {kinds.map((k) => <span key={k.label} className={k.bar} style={{ width: pct(k.n, away) }} />)}
            </div>
            <dl className="grid grid-cols-3 gap-2 text-sm text-muted-foreground">
              {kinds.map((k) => (
                <div key={k.label}>
                  <dd className={cn("text-xl font-semibold tabular-nums", k.text)}>{k.n}</dd>
                  <dt>{k.label}</dt>
                </div>
              ))}
            </dl>
            {sum.training > 0 && (
              <p className="text-xs text-muted-foreground">
                Plus {sum.training} day{sum.training === 1 ? "" : "s"} of training, which count as here and paid.
              </p>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

function AreaTable({ boards, shifts, loading, day }: {
  boards: Record<Shift, ReturnType<typeof useBoardTally>>; shifts: Shift[]; loading: boolean; day: string;
}) {
  const areas = boards.Day.areas;
  const rows = areas
    .map((a) => ({
      area: a,
      cells: shifts.map((s) => boards[s].tally.byArea.get(a.id) ?? { working: 0, overtime: 0 }),
    }))
    .filter((r) => r.cells.some((c) => c.working + c.overtime > 0));
  const groups = [
    { title: "Lines", rows: rows.filter((r) => r.area.kind === "production") },
    { title: "Support", rows: rows.filter((r) => r.area.kind !== "production") },
  ].filter((g) => g.rows.length > 0);
  const both = shifts.length > 1;
  return (
    <Panel title="Who is where" description="Working per board column; overtime shown beside it." loading={loading}
      to={`/dashboard/headcount?date=${day}&shift=Split`} toLabel="Board">
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody is placed on a line or area on this day.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {groups.map((g) => (
            <div key={g.title} className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <caption className="sr-only">{g.title}</caption>
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th scope="col" className="py-2 pr-2 text-left font-medium">{g.title}</th>
                    {shifts.map((s) => <th key={s} scope="col" className="w-20 py-2 text-right font-medium">{s}</th>)}
                    {both && <th scope="col" className="w-16 py-2 text-right font-medium">Total</th>}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map(({ area, cells }) => (
                    <tr key={area.id} className="border-b last:border-b-0">
                      <th scope="row" className="py-2 pr-2 text-left font-medium">{area.name}</th>
                      {cells.map((c, i) => (
                        <td key={shifts[i]} className="py-2 text-right">
                          {c.working}
                          {c.overtime > 0 && <span className="ml-1 text-xs font-medium text-warning-strong">+{c.overtime} OT</span>}
                        </td>
                      ))}
                      {both && (
                        <td className="py-2 text-right font-semibold">
                          {cells.reduce((n, c) => n + c.working + c.overtime, 0)}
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
    </Panel>
  );
}

function useCoverage(from: string, to: string) {
  const asks = useOvertimeRequestsBetween(from, to);
  const ids = useMemo(() => (asks.data ?? []).map((r) => r.id), [asks.data]);
  const responses = useOvertimeResponsesFor(ids);
  const responseIds = useMemo(() => (responses.data ?? []).map((r) => r.id), [responses.data]);
  const outcomes = useOvertimeOutcomesFor(responseIds);
  const coverage = useMemo(() => {
    const byRequest = new Map<string, OvertimeResponse[]>();
    for (const r of responses.data ?? []) byRequest.set(r.request_id, [...(byRequest.get(r.request_id) ?? []), r]);
    const outcomeById = new Map((outcomes.data ?? []).map((o) => [o.response_id, o.outcome as string]));
    return overtimeCoverage(asks.data ?? [], byRequest, (id) => outcomeById.get(id));
  }, [asks.data, responses.data, outcomes.data]);
  return {
    coverage,
    isLoading: asks.isLoading || (ids.length > 0 && responses.isLoading),
    error: asks.error ?? responses.error,
    refetch: () => void asks.refetch(),
  };
}

function Overtime({ from, to, shifts }: { from: string; to: string; shifts: Shift[] }) {
  const navigate = useNavigate();
  const { coverage: c, isLoading, error, refetch } = useCoverage(from, to);
  if (error) return <Panel title="Overtime" error={error} onRetry={refetch}>{null}</Panel>;
  const go = () => navigate("/dashboard/overtime");
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="People booked" value={c.booked} loading={isLoading}
          icon={<HandCoins className="h-4 w-4" />} sublabel={`On ${c.asks} ask${c.asks === 1 ? "" : "s"}`} accent="info" onClick={go} />
        <KpiCard label="Nobody yet" value={c.unfilled.length} loading={isLoading} icon={<Hourglass className="h-4 w-4" />}
          sublabel={c.stillToFill ? `Open asks still short · ${c.stillToFill} numbered places free` : "Open asks nobody has said yes to"}
          accent={c.unfilled.length ? "warning" : "ok"} toneValue onClick={go} />
        <KpiCard label="Awaiting a decision" value={c.awaitingDecision} loading={isLoading} icon={<Users className="h-4 w-4" />}
          sublabel="Said yes, nobody has accepted or declined" accent={c.awaitingDecision ? "warning" : "muted"} toneValue onClick={go} />
        <KpiCard label="Worked" value={c.worked} loading={isLoading} icon={<CheckCircle2 className="h-4 w-4" />}
          sublabel="Marked as attended" accent="ok" onClick={go} />
        <KpiCard label="Cancelled" value={c.cancelled} loading={isLoading} icon={<Ban className="h-4 w-4" />}
          sublabel="Asks called off" accent="muted" onClick={go} />
      </div>
      <Panel title="Booked by shift" description="People booked on overtime, by the board it lands on." loading={isLoading} to="/dashboard/overtime" toLabel="Overtime">
        <BarList
          empty="Nobody is booked on overtime in this period."
          items={shifts.filter((s) => c.byShift[s].booked > 0).map((s) => ({
            label: `${s} shift`,
            count: c.byShift[s].booked,
            hint: c.byShift[s].wanted > 0 ? `${c.byShift[s].filled} of ${c.byShift[s].wanted} numbered places filled` : undefined,
          }))}
        />
      </Panel>
    </div>
  );
}

function Output({ from, to, shift }: { from: string; to: string; shift: ShiftValue }) {
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useReportSummary(from, to, shift);
  if (error) return <Panel title="Output" error={error} onRetry={() => void refetch()}>{null}</Panel>;
  const p = data?.production;
  const empty = !isLoading && p && p.plan === 0 && p.actual === 0;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      <KpiCard label="Made against plan" loading={isLoading} icon={<Gauge className="h-4 w-4" />}
        value={p?.efficiencyPct == null ? "—" : `${p.efficiencyPct}%`}
        sublabel={empty ? "Nothing entered in RAG Weekly for this period" : `${(p?.actual ?? 0).toLocaleString()} of ${(p?.plan ?? 0).toLocaleString()} planned`}
        accent={p?.efficiencyPct == null ? "muted" : p.efficiencyPct >= 95 ? "ok" : p.efficiencyPct >= 85 ? "warning" : "danger"}
        toneValue onClick={() => navigate("/dashboard/rag-weekly")} />
      <KpiCard label="Days with entries" loading={isLoading} icon={<CalendarDays className="h-4 w-4" />}
        value={p?.days ?? 0} sublabel="Days RAG Weekly has a plan or an actual for" accent="muted"
        onClick={() => navigate("/dashboard/rag-weekly")} />
    </div>
  );
}
