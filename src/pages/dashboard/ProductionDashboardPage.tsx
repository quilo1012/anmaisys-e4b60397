import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import {
  Gauge, UsersRound, CalendarCheck, CalendarDays, FileBarChart, History, Factory, RefreshCw,
  TrendingUp, Target, UserCheck, UserMinus, GraduationCap, Clock, AlertTriangle, Thermometer,
  Palmtree, CalendarX, ArrowRight, type LucideIcon,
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
import { DateRangeFilter, getPresetRange, type DateRange, type DateRangePreset } from "@/components/DateRangeFilter";
import { ShiftFilter, type ShiftValue } from "@/components/ShiftFilter";
import { Panel, QuickActions, NotYours, type Shortcut } from "@/components/dashboards/DashboardParts";
import { TrendColumns } from "@/components/dashboards/TrendColumns";
import { OutputHero, LossFacts, LineBoard, DayByDay } from "@/components/production/ProductionOverview";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { currentShift } from "@/lib/operationalShift";
import { tallyBoard, boardTrend, type BoardTally } from "@/lib/boardTally";
import { foldTrainingArea, isTrainingArea } from "@/lib/headcountBlocks";
import { useShiftRoster, useAllocations, useHeadcountAreas, useBoardTrend } from "@/hooks/useHeadcount";
import { useReportSummary } from "@/hooks/useReportSummary";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Production's own dashboard: the people on the lines and
 * what the lines made — each from the screen that owns it, by that screen's rules.
 *
 * Every section asks for its own permission, because each comes from a screen with
 * its own: the staffing figures are the Headcount board's (`headcount.view`) and
 * the output is RAG Weekly's
 * (`rag.view`). Opening this page grants none of them — a manager who cannot open the
 * board does not read it here either, and the database's policies still decide every
 * row that comes back.
 */

type Shift = "Day" | "Night";
const SHIFTS: Shift[] = ["Day", "Night"];
const iso = (d: Date) => format(d, "yyyy-MM-dd");

const SHORTCUTS: Shortcut[] = [
  { label: "Board", to: "/dashboard/headcount", icon: UsersRound, action: "headcount.view" },
  { label: "Attendance", to: "/dashboard/attendance", icon: CalendarCheck, action: "workforce.view" },
  { label: "Annual Leave", to: "/dashboard/leave", icon: CalendarDays, action: "workforce.view" },
  { label: "RAG Weekly", to: "/dashboard/rag-weekly", icon: Gauge, action: "rag.view" },
  { label: "Performance", to: "/dashboard/production-performance", icon: TrendingUp, action: "production.performance.view" },
  { label: "Smart Target", to: "/dashboard/smart-target", icon: Target, action: "smarttarget.view" },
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
  const mayOutput = can(role, "rag.view");

  return (
    <DashboardLayout>
      <PageHeader
        module="Production"
        title="Production Dashboard"
        description="Who is on the lines, and what the lines made against plan."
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
  // Who is on overtime, by name. The count was on the card and only the ones with a
  // column showed in "Who is where": an overtime row with no area sits in the board's
  // own Overtime block, so on 16/12 three of the seven were on no part of this page.
  const areaName = useMemo(() => new Map(allAreas.map((a) => [a.id, a.name])), [allAreas]);
  const overtimePeople = useMemo(
    () => allocations
      .filter((a) => a.status === "overtime" && boardById.has(a.employee_id))
      .map((a) => ({
        id: a.id,
        name: boardById.get(a.employee_id)?.full_name ?? "Unknown",
        area: a.area_id ? areaName.get(a.area_id) ?? null : null,
        shift,
      }))
      .sort((x, y) => (x.area ?? "\uffff").localeCompare(y.area ?? "\uffff") || x.name.localeCompare(y.name)),
    [allocations, boardById, areaName, shift],
  );
  return { tally, areas, overtimePeople, isLoading: rl || al || ar, error };
}

function sumTallies(ts: BoardTally[]) {
  const s = { onRota: 0, working: 0, inProduction: 0, onLines: 0, support: 0, overtime: 0, training: 0, otherDepartment: 0, notPlaced: 0, sick: 0, holiday: 0, unpaid: 0, away: 0 };
  for (const t of ts) {
    s.onRota += t.onRota; s.working += t.working; s.inProduction += t.inProduction; s.onLines += t.onLines; s.support += t.support;
    s.overtime += t.overtime; s.training += t.training; s.otherDepartment += t.otherDepartment; s.notPlaced += t.notPlaced;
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
      <OvertimeToday people={shown.flatMap((b) => b.overtimePeople)} both={shifts.length > 1} loading={loading} boardLink={boardLink()} />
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
                  aria-label={`${s} shift: ${b.working} of ${b.onRota} due in working, ${b.away.total} away, ${b.training} in training, ${b.otherDepartment ? `${b.otherDepartment} in another department, ` : ""}${b.notPlaced} not placed. Open the board.`}
                >
                  <span className={cn(
                    "justify-self-start rounded px-2 py-0.5 text-sm font-semibold",
                    s === "Day" ? "bg-shift-day/15 text-shift-day-strong" : "bg-shift-night/15 text-shift-night-strong",
                  )}>{s}</span>
                  <span className="flex h-7 overflow-hidden rounded bg-muted" aria-hidden>
                    <span className={SEGMENTS.working} style={{ width: pct(b.working, widest) }} />
                    <span className={SEGMENTS.away} style={{ width: pct(b.away.total, widest) }} />
                    {/* Another department is here and paid, not on a line: drawn with Training. */}
                    <span className={SEGMENTS.training} style={{ width: pct(b.training + b.otherDepartment, widest) }} />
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

        <div className="grid grid-cols-2 gap-3 border-t pt-4 lg:grid-cols-5">
          <StatTile icon={UserCheck} label="Working" value={t.working} swatch={SEGMENTS.working} tone="text-primary"
            sub={`of ${t.onRota} due in`} />
          <StatTile icon={UserMinus} label="Away" value={t.away} swatch={SEGMENTS.away} tone="text-warning-strong">
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              <Breakdown icon={Thermometer} n={t.sick} label="sick" />
              <Breakdown icon={Palmtree} n={t.holiday} label="holiday" />
              <Breakdown icon={CalendarX} n={t.unpaid} label="unpaid" />
            </span>
          </StatTile>
          <StatTile icon={GraduationCap} label="Training" value={t.training} swatch={SEGMENTS.training} tone="text-muted-foreground"
            sub={t.otherDepartment ? `here and paid · ${t.otherDepartment} in another department` : "here and paid"} />
          <StatTile icon={Clock} label="Overtime" value={t.overtime} tone="text-shift-night-strong"
            sub={`${t.overtime === 1 ? "person" : "people"} on an overtime row`} />
          <StatTile icon={AlertTriangle} label="Not placed" value={t.notPlaced} swatch={SEGMENTS.notPlaced}
            tone={t.notPlaced ? "text-destructive-strong" : "text-muted-foreground"}
            className={cn("col-span-2 lg:col-span-1", t.notPlaced > 0 && "border-destructive/40 bg-destructive/5")}>
            {t.notPlaced > 0 ? (
              <Link to={boardLink()} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                Place {t.notPlaced === 1 ? "them" : `the ${t.notPlaced}`} on the board <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : "everyone due in has a row"}
          </StatTile>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * One figure under the bars: icon, small uppercase label, the number, and a muted line
 * under it. The swatch is the bar segment's own fill, so the tile doubles as its key.
 */
function StatTile({ icon: Icon, label, value, sub, tone, swatch, className, children }: {
  icon: LucideIcon; label: string; value: number; sub?: string; tone: string; swatch?: string;
  className?: string; children?: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className={cn("flex h-7 w-7 items-center justify-center rounded-md bg-muted", tone)} aria-hidden>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="flex items-center gap-2">
        {swatch && <span className={cn("h-3 w-3 shrink-0 rounded-sm", swatch)} aria-hidden />}
        <span className={cn("text-2xl font-bold leading-none tabular-nums", value > 0 ? "text-foreground" : "text-muted-foreground")}>{value}</span>
      </div>
      <div className="text-xs text-muted-foreground">{children ?? sub}</div>
    </div>
  );
}

function Breakdown({ icon: Icon, n, label }: { icon: LucideIcon; n: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <b className="font-semibold tabular-nums text-foreground">{n}</b> {label}
    </span>
  );
}

/**
 * Everybody on an overtime row on the board day, by name — those in a column and
 * those still in the board's Overtime block with no line, which "Who is where" cannot
 * show because it is keyed by area. Every `overtime` row counts, accepted or not, as
 * the board counts it.
 */
function OvertimeToday({ people, both, loading, boardLink }: {
  people: { id: string; name: string; area: string | null; shift: Shift }[];
  both: boolean; loading: boolean; boardLink: string;
}) {
  const noLine = people.filter((p) => !p.area).length;
  return (
    <Panel
      title={`On overtime${people.length ? ` · ${people.length}` : ""}`}
      description={noLine > 0
        ? `${noLine} still in the Overtime block with no line yet.`
        : "Everyone on an overtime row, with the column they are in."}
      loading={loading} to={boardLink} toLabel="Board"
    >
      {people.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody is on overtime on this day.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-shift-night-strong" aria-hidden>
                <Clock className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{p.name}</span>
                <span className={cn("block truncate text-xs", p.area ? "text-muted-foreground" : "font-medium text-warning-strong")}>
                  {p.area ?? "No line yet"}
                </span>
              </span>
              {both && (
                <span className={cn(
                  "shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold",
                  p.shift === "Day" ? "bg-shift-day/15 text-shift-day-strong" : "bg-shift-night/15 text-shift-night-strong",
                )}>{p.shift}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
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

/**
 * What the lines made against plan, and where time was lost — the production half of
 * the page, drawn by `ProductionOverview` from `useReportSummary`.
 */
function Output({ from, to, shift }: { from: string; to: string; shift: ShiftValue }) {
  const { data, isLoading, error, refetch } = useReportSummary(from, to, shift);
  if (error) return <Panel title="Output" error={error} onRetry={() => void refetch()}>{null}</Panel>;
  const p = data?.production;
  return (
    <div className="space-y-4">
      <OutputHero p={p} loading={isLoading} />
      <LossFacts s={data} loading={isLoading} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <LineBoard lines={p?.byLine} loading={isLoading} />
        <DayByDay days={p?.byDay} loading={isLoading} />
      </div>
    </div>
  );
}
