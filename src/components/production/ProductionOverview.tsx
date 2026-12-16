import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import type { ReportSummary } from "@/hooks/useReportSummary";

/**
 * The production dashboard's body: what the lines made against plan, and where time
 * was lost. Plan and made come from RAG Weekly; downtime from the work orders the line
 * went down in; quality from the actions recorded. Nothing here counts people.
 *
 * One element carries the design: each line drawn as a fill level against a mark at its
 * plan, the way a filler reads its target. Everything around it stays quiet.
 */

type Production = ReportSummary["production"];

const n = (v: number) => v.toLocaleString("en-GB");
const pctOf = (made: number, plan: number) => (plan > 0 ? Math.round((made / plan) * 100) : null);

/** The colour a result is read in: on plan, close, or well short. */
export function attainmentTone(pct: number | null): "ok" | "close" | "short" | "none" {
  if (pct == null) return "none";
  if (pct >= 95) return "ok";
  if (pct >= 85) return "close";
  return "short";
}

const FILL: Record<ReturnType<typeof attainmentTone>, string> = {
  ok: "bg-success",
  close: "bg-warning",
  short: "bg-destructive",
  none: "bg-muted-foreground/40",
};
const TEXT: Record<ReturnType<typeof attainmentTone>, string> = {
  ok: "text-success-strong",
  close: "text-warning-strong",
  short: "text-destructive-strong",
  none: "text-muted-foreground",
};

/** Hours and minutes, the way a shift reports lost time: "3 h 20 min". */
export function lostTime(min: number): string {
  const m = Math.round(min);
  if (m <= 0) return "none";
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${r} min`;
}

/**
 * A fill level against a plan mark. The track is scaled so 100 % of plan sits at a
 * fixed point and an over-plan line still has room to show it ran over.
 */
function FillTrack({ made, plan, tall }: { made: number; plan: number; tall?: boolean }) {
  const pct = pctOf(made, plan);
  const tone = attainmentTone(pct);
  // 100 % of plan sits at 80 % of the track; anything above runs into the last fifth.
  const scale = 0.8;
  const width = plan > 0 ? Math.min(1, (made / plan) * scale) : made > 0 ? 1 : 0;
  return (
    <div
      className={cn("relative w-full overflow-hidden rounded-sm bg-muted", tall ? "h-4" : "h-2.5")}
      role="img"
      aria-label={plan > 0 ? `${n(made)} made of ${n(plan)} planned, ${pct}%` : `${n(made)} made, no plan`}
    >
      <div className={cn("absolute inset-y-0 left-0", FILL[tone])} style={{ width: `${width * 100}%` }} />
      {plan > 0 && (
        <div
          className="absolute inset-y-[-2px] w-0.5 bg-foreground/70"
          style={{ left: `${scale * 100}%` }}
          aria-hidden
          title="Plan"
        />
      )}
    </div>
  );
}

/** The opening statement: made against planned for the whole factory. */
export function OutputHero({ p, loading }: { p?: Production; loading?: boolean }) {
  if (loading || !p) {
    return <div className="h-32 animate-pulse rounded-lg border bg-card" aria-busy="true" aria-label="Loading output" />;
  }
  const pct = p.efficiencyPct;
  const tone = attainmentTone(pct);
  const empty = p.plan === 0 && p.actual === 0;
  return (
    <section aria-labelledby="output-hero" className="rounded-lg border bg-card p-5 sm:p-6">
      {empty ? (
        <p id="output-hero" className="text-sm text-muted-foreground">
          Nothing has been entered in RAG Weekly for this period yet.{" "}
          <Link to="/dashboard/rag-weekly" className="font-medium text-primary underline-offset-4 hover:underline">Open RAG Weekly</Link>
        </p>
      ) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1 space-y-4">
            <h2 id="output-hero" className="text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
              Made <span className="tabular-nums">{n(p.actual)}</span> units of{" "}
              <span className="tabular-nums">{n(p.plan)}</span> planned
            </h2>
            <FillTrack made={p.actual} plan={p.plan} tall />
            <p className="text-xs text-muted-foreground">
              {p.plan > p.actual
                ? <><span className="font-medium text-foreground tabular-nums">{n(p.plan - p.actual)}</span> short of plan. </>
                : p.actual > p.plan ? <><span className="font-medium text-foreground tabular-nums">{n(p.actual - p.plan)}</span> over plan. </> : null}
              The mark on the bar is the plan · {p.days} {p.days === 1 ? "day" : "days"} with entries in RAG Weekly.
            </p>
          </div>
          <div className="shrink-0 text-left lg:text-right">
            <div className={cn("text-6xl font-bold leading-none tracking-tight tabular-nums", TEXT[tone])}>
              {pct == null ? "—" : `${pct}%`}
            </div>
            <div className="mt-1 text-sm text-muted-foreground">of plan</div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Lost time and quality, as a quiet row of facts under the headline. */
export function LossFacts({ s, loading }: { s?: ReportSummary; loading?: boolean }) {
  const facts: { label: string; value: string; note?: string; to: string; warn?: boolean }[] = s ? [
    {
      label: "Downtime",
      value: lostTime(s.downtime.minutes),
      note: `${s.downtime.stops} ${s.downtime.stops === 1 ? "stop" : "stops"}`,
      to: "/dashboard/downtime",
      warn: s.downtime.minutes > 0,
    },
    {
      label: "Hardest hit",
      value: s.downtime.worstLine && s.downtime.worstMinutes > 0 ? s.downtime.worstLine : "No line",
      note: s.downtime.worstMinutes > 0 ? lostTime(s.downtime.worstMinutes) : "lost time",
      to: "/dashboard/downtime",
    },
    {
      label: "Quality actions",
      value: `${s.quality.open} open`,
      note: s.quality.critical ? `${s.quality.critical} critical` : `${s.quality.total} recorded`,
      to: "/dashboard/quality",
      warn: s.quality.critical > 0,
    },
  ] : [];
  return (
    <dl className="grid grid-cols-1 divide-y rounded-lg border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0" aria-busy={loading}>
      {(loading || !s ? [0, 1, 2] : facts).map((f, i) => (
        typeof f === "number" ? (
          <div key={i} className="h-[76px] animate-pulse p-4" />
        ) : (
          <Link key={f.label} to={f.to} className="group block p-4 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none">
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="mt-1 flex items-baseline gap-2">
              <span className={cn("text-lg font-semibold", f.warn && "text-warning-strong")}>{f.value}</span>
              {f.note && <span className="text-xs text-muted-foreground">{f.note}</span>}
            </dd>
          </Link>
        )
      ))}
    </dl>
  );
}

/** Every line as a fill level against its plan, with the time it lost. */
export function LineBoard({ lines, loading }: { lines?: NonNullable<Production["byLine"]>; loading?: boolean }) {
  return (
    <section aria-labelledby="lines-h" className="rounded-lg border bg-card">
      <header className="flex items-baseline justify-between gap-3 border-b px-5 py-3">
        <h2 id="lines-h" className="text-base font-semibold">Lines against plan</h2>
        <Link to="/dashboard/rag-weekly" className="text-xs font-medium text-primary underline-offset-4 hover:underline">RAG Weekly</Link>
      </header>
      {loading ? (
        <div className="space-y-4 p-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-8 animate-pulse rounded bg-muted" />)}</div>
      ) : !lines || lines.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">No line has a plan or a figure in this period.</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">Units made against plan per line, with downtime</caption>
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-5 pb-1 pt-3 text-left font-normal">Line</th>
              <th scope="col" className="hidden pb-1 pt-3 text-left font-normal sm:table-cell"><span className="sr-only">Against plan</span></th>
              <th scope="col" className="px-3 pb-1 pt-3 text-right font-normal">Made / plan</th>
              <th scope="col" className="px-3 pb-1 pt-3 text-right font-normal">%</th>
              <th scope="col" className="hidden px-5 pb-1 pt-3 text-right font-normal sm:table-cell">Downtime</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const pct = pctOf(l.actual, l.plan);
              const tone = attainmentTone(pct);
              return (
                <tr key={l.line} className="border-t first:border-t-0">
                  <th scope="row" className="px-4 py-3 text-left font-medium sm:whitespace-nowrap sm:px-5">
                    {l.line}
                    {/* On a phone the downtime column is gone, so it rides under the name. */}
                    <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                      Downtime {lostTime(l.downtimeMin)}
                    </span>
                  </th>
                  <td className="hidden w-[38%] py-3 sm:table-cell"><FillTrack made={l.actual} plan={l.plan} /></td>
                  <td className="px-2 py-3 text-right tabular-nums sm:whitespace-nowrap sm:px-3">
                    {n(l.actual)} <span className="block text-muted-foreground sm:inline">/ {l.plan > 0 ? n(l.plan) : "no plan"}</span>
                  </td>
                  <td className={cn("px-2 py-3 text-right font-semibold tabular-nums sm:px-3", TEXT[tone])}>
                    {pct == null ? "—" : `${pct}%`}
                  </td>
                  <td className={cn("hidden whitespace-nowrap px-5 py-3 text-right tabular-nums sm:table-cell",
                    l.downtimeMin > 0 ? "text-foreground" : "text-muted-foreground")}>
                    {lostTime(l.downtimeMin)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Day by day: the plan as an outline, what was made filled inside it. */
export function DayByDay({ days, loading }: { days?: NonNullable<Production["byDay"]>; loading?: boolean }) {
  const max = Math.max(1, ...(days ?? []).map((d) => Math.max(d.plan, d.actual)));
  return (
    <section aria-labelledby="days-h" className="rounded-lg border bg-card">
      <header className="border-b px-5 py-3">
        <h2 id="days-h" className="text-base font-semibold">Day by day</h2>
        <p className="text-xs text-muted-foreground">Outline is the plan, the fill is what was made.</p>
      </header>
      {loading ? (
        <div className="h-48 animate-pulse p-5" />
      ) : !days || days.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">No days with entries in this period.</p>
      ) : (
        <ul className="space-y-2.5 p-5" aria-label="Units made against plan per day">
          {days.map((d) => {
            const pct = pctOf(d.actual, d.plan);
            return (
              <li key={d.date} className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-3 text-sm">
                <span className="text-xs text-muted-foreground">{format(parseISO(d.date), "EEE dd/MM")}</span>
                <span className="relative h-3" role="img"
                  aria-label={`${format(parseISO(d.date), "EEEE dd/MM")}: ${n(d.actual)} made of ${n(d.plan)} planned`}>
                  <span className="absolute inset-y-0 left-0 rounded-sm border border-foreground/30"
                    style={{ width: `${(d.plan / max) * 100}%` }} aria-hidden />
                  <span className={cn("absolute inset-y-0.5 left-0.5 rounded-[1px]", FILL[attainmentTone(pct)])}
                    style={{ width: `calc(${(d.actual / max) * 100}% - 4px)` }} aria-hidden />
                </span>
                <span className={cn("text-right text-xs font-semibold tabular-nums", TEXT[attainmentTone(pct)])}>
                  {pct == null ? "—" : `${pct}%`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
