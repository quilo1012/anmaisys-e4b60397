import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Coffee } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { londonTime } from "@/lib/punches";
import { TOLERANCE_PER_BREAK_MIN } from "@/lib/breakRule";
import { MAX_EXTRA_MIN, myBreakFigures, myBreakView, type MyBreakStatus } from "@/lib/myBreak";

/**
 * My breaks (BLOCO 176; laid out again 20/12/2026): the employee's own break, from the
 * kiosk punches.
 *
 * Reads `my_break_status()`, which answers only for the signed-in person's record and
 * counts with the same rules as the kiosk (the shift from their rota, the allowance,
 * 5 min extra per break up to 15). The card does no counting of its own beyond ticking
 * a break in progress between answers. It asks again every 15 seconds and whenever the
 * phone comes back to the page, so a pass at the kiosk shows up by itself.
 *
 * Silent until the function exists and for a login with no employee record.
 */

const min = (n: number) => `${n} min`;

function Figure({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "warn" | "bad" | "good" }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("font-figure text-2xl font-semibold leading-tight tabular-nums",
        tone === "bad" && "text-destructive", tone === "warn" && "text-warning-strong", tone === "good" && "text-success-strong")}>
        {value}
      </dd>
      {note && <dd className={cn("text-xs", tone === "bad" ? "text-destructive" : "text-muted-foreground")}>{note}</dd>}
    </div>
  );
}

export function MyBreaksCard() {
  const q = useQuery({
    queryKey: ["my-break-status"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_break_status");
      if (error) throw error;
      return { status: (data as unknown as MyBreakStatus | null) ?? null, at: new Date() };
    },
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  if (!q.data?.status) return null;
  const s = q.data.status;
  const v = myBreakView(s, q.data.at, now);
  const f = myBreakFigures(v);
  const inExtra = v.standing === "tolerance";

  // The bar runs to the allowance plus the most extra time there can be, so its length
  // never jumps when a break earns 5 more minutes. The earned extra is the striped zone.
  const scale = Math.max(1, f.allowanceMin + MAX_EXTRA_MIN);
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;

  const status = v.onBreak
    ? { text: `On a break since ${londonTime(v.since)} · ${min(v.breakNowMin)}`, cls: v.over ? "bg-destructive text-destructive-foreground" : "bg-warning/15 text-warning-strong" }
    : v.over
      ? { text: "Not on a break · over the limit", cls: "bg-destructive/10 text-destructive" }
      : { text: "Not on a break", cls: "bg-muted text-muted-foreground" };

  return (
    <Card className={cn("overflow-hidden", v.over && "border-destructive")} data-testid="my-breaks-card" aria-live="polite">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Coffee className="h-4 w-4" aria-hidden /> My breaks
          </h2>
          <span className={cn("rounded-full px-3 py-1 text-sm font-medium", status.cls)} data-testid="my-breaks-status">
            {status.text}
          </span>
        </div>

        <dl className="grid grid-cols-3 gap-3">
          <Figure label="Used" value={min(f.usedMin)} tone={v.over ? "bad" : inExtra ? "warn" : undefined} />
          <Figure label="Allowance" value={min(f.allowanceMin)} />
          <Figure
            label="Remaining"
            value={min(f.remainingMin)}
            tone={v.over ? "bad" : inExtra ? "warn" : "good"}
            note={v.over ? `Over by ${min(f.overByMin)}` : inExtra ? `${min(f.extraLeftMin)} extra time left` : undefined}
          />
        </dl>

        <div
          className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar" aria-label="Break time used" aria-valuemin={0} aria-valuemax={f.allowanceMin} aria-valuenow={f.usedMin}
        >
          {f.extraEarnedMin > 0 && (
            <div
              className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,hsl(var(--muted-foreground)/0.25)_0_3px,transparent_3px_6px)]"
              style={{ left: pct(f.allowanceMin), width: pct(f.extraEarnedMin) }}
              aria-hidden
            />
          )}
          <div
            className={cn("absolute inset-y-0 left-0 rounded-full", v.over ? "bg-destructive" : inExtra ? "bg-warning" : "bg-primary")}
            style={{ width: pct(f.usedMin) }}
            aria-hidden
          />
          <div className="absolute inset-y-0 w-0.5 bg-foreground/50" style={{ left: pct(f.allowanceMin) }} aria-hidden />
        </div>

        <div className="space-y-1 text-sm">
          <p data-testid="my-breaks-count">
            <span className="font-medium">{f.breaks === 1 ? "1 break" : `${f.breaks} breaks`}</span> this shift
            {" · "}extra time <span className="whitespace-nowrap"><span className="font-medium tabular-nums">{f.extraEarnedMin}</span> of {min(MAX_EXTRA_MIN)}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            Each break adds {TOLERANCE_PER_BREAK_MIN} min of extra time, up to {MAX_EXTRA_MIN} min. It is used only once the allowance runs out.
          </p>
          <p className="text-xs text-muted-foreground" data-testid="my-breaks-shift">
            {s.has_rota && s.shift_start
              ? `Counting this shift from ${londonTime(s.shift_start)}.`
              : "No shift times on your record yet, so the short allowance is used. Your supervisor can add your rota."}
            {" "}Updates by itself.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
