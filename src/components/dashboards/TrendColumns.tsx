import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { format, parseISO } from "date-fns";

export interface TrendPoint {
  on_date: string;
  value: number;
  /** A second measure drawn on top of the first, e.g. people away. */
  stacked?: number;
  /** What `stacked` counts, for the key and the table ("away"). */
  stackedLabel?: string;
  /** Extra lines for the hover card, e.g. "Away 4". */
  detail?: string[];
}

/**
 * One measure over days, as columns, with each day's number written above its
 * column so nobody has to hover to read it. An optional second measure is stacked
 * on top in the warning colour, with a key. The same numbers are in a table below
 * the chart for anyone who cannot read it.
 */
export function TrendColumns({ title, points, unit }: { title: string; points: TrendPoint[]; unit: string }) {
  if (points.length === 0) return <p className="text-sm text-muted-foreground">No days in this period.</p>;
  const data = points.map((p) => ({ ...p, label: format(parseISO(p.on_date), "EEE dd/MM") }));
  const stackedLabel = points.find((p) => p.stacked != null)?.stackedLabel;
  const hasStack = points.some((p) => (p.stacked ?? 0) > 0);
  // Labels stay readable on a week; on a month or more they would collide.
  const labelled = points.length <= 14;
  return (
    <figure className="space-y-2">
      <figcaption className="sr-only">{title}</figcaption>
      {hasStack && stackedLabel && (
        <div className="flex gap-4 text-xs text-muted-foreground" aria-hidden>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />{unit}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-warning" />{stackedLabel}</span>
        </div>
      )}
      <div className="h-56 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: -20 }} barCategoryGap="25%">
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval="preserveStartEnd"
              stroke="hsl(var(--muted-foreground))" />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={10} width={36}
              stroke="hsl(var(--muted-foreground))" />
            <Tooltip
              cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
              content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as (TrendPoint & { label: string }) | undefined;
                if (!p) return null;
                return (
                  <div className="rounded-md border bg-popover px-2 py-1.5 text-xs text-popover-foreground shadow-sm">
                    <div className="font-medium">{format(parseISO(p.on_date), "EEE dd/MM")}</div>
                    <div className="tabular-nums">{p.value} {unit}</div>
                    {p.detail?.map((d) => <div key={d} className="text-muted-foreground tabular-nums">{d}</div>)}
                  </div>
                );
              }}
            />
            <Bar dataKey="value" stackId="day" fill="hsl(var(--primary))" maxBarSize={40}
              radius={hasStack ? [0, 0, 0, 0] : [4, 4, 0, 0]}>
              {labelled && !hasStack && (
                <LabelList dataKey="value" position="top" fontSize={12} fontWeight={600} fill="hsl(var(--foreground))" />
              )}
            </Bar>
            {hasStack && (
              <Bar dataKey="stacked" stackId="day" fill="hsl(var(--warning))" maxBarSize={40} radius={[4, 4, 0, 0]}>
                {labelled && (
                  <LabelList dataKey="value" position="top" fontSize={12} fontWeight={600} fill="hsl(var(--foreground))" />
                )}
              </Bar>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="font-medium">Day</th>
              <th scope="col" className="font-medium">{unit}</th>
              <th scope="col" className="font-medium">Also</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.on_date} className="border-t">
                <td>{format(parseISO(p.on_date), "EEE dd/MM")}</td>
                <td>{p.value}</td>
                <td className="text-muted-foreground">{p.detail?.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
