import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Coffee } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { londonTime, minutesLabel } from "@/lib/punches";
import { myBreakView, type MyBreakStatus } from "@/lib/myBreak";

/**
 * My breaks (BLOCO 176): the employee's own break, from the kiosk punches.
 *
 * Reads `my_break_status()`, which answers only for the signed-in person's record: the
 * supervisors' Clock & Breaks list stays behind `breaks.view`. Silent until the
 * function exists (BLOCO 176 not pasted yet) and for a login with no record.
 */
export function MyBreaksCard() {
  const q = useQuery({
    queryKey: ["my-break-status"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_break_status");
      if (error) throw error;
      return { status: (data as unknown as MyBreakStatus | null) ?? null, at: new Date() };
    },
    refetchInterval: 30_000,
    retry: false,
  });
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  if (!q.data?.status) return null;
  const v = myBreakView(q.data.status, q.data.at, now);
  const pct = v.allowanceMin > 0 ? Math.min(100, Math.round((v.usedMin / v.allowanceMin) * 100)) : 100;

  return (
    <Card className={cn(v.over && "border-destructive")} data-testid="my-breaks-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Coffee className="h-4 w-4" /> My breaks
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className={cn("text-lg font-semibold", v.over ? "text-destructive" : v.onBreak ? "text-amber-600" : "")}>
          {v.onBreak
            ? `On a break since ${londonTime(v.since)} · ${minutesLabel(v.breakNowMin)}`
            : "Not on a break"}
        </p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className={cn("h-full rounded-full", v.over ? "bg-destructive" : v.standing === "tolerance" ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <span>Used {minutesLabel(v.usedMin)} of {minutesLabel(v.allowanceMin)}</span>
          <span className={cn("font-semibold", v.over ? "text-destructive" : v.standing === "tolerance" && "text-amber-600")}>
            {v.over
              ? `Over by ${minutesLabel(v.usedMin - v.allowanceMin - v.toleranceMin)}`
              : v.standing === "tolerance"
                ? `In tolerance: ${minutesLabel(v.allowanceMin + v.toleranceMin - v.usedMin)} to go`
                : `${minutesLabel(v.leftMin)} left`}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {v.breaks === 1 ? "1 break" : `${v.breaks} breaks`} this shift · {v.toleranceMin} min extra allowed (5 min per break, max 15 min)
        </p>
      </CardContent>
    </Card>
  );
}
