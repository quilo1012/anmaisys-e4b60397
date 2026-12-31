import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

/**
 * Clock in / clock out at the kiosk as a backup for TimeMoto (owner, 21/12/2026).
 *
 * TimeMoto is the clock. Only when it is not working does the office switch this on,
 * and then people clock in, take their breaks and clock out at the production kiosk.
 * It is off by default and should go off again as soon as TimeMoto works.
 *
 * The switch is `punch_settings.clock_punches_enabled` (BLOCO 190, already live): the
 * database refuses a kiosk clock punch while it is off (`time_punches_clock_switch`),
 * only whoever manages breaks may change it (`punch_settings_manage`), and every change
 * goes to the break compliance audit trail. The kiosk reads it on every pass.
 */
export function TimeMotoBackupCard({ on, canManage }: { on: boolean; canManage: boolean }) {
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: async (next: boolean) => {
      const { error } = await supabase.from("punch_settings")
        .update({ clock_punches_enabled: next, updated_at: new Date().toISOString() })
        .eq("id", true);
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      toast.success(next ? "Clock in / clock out is on at the kiosk" : "Clock in / clock out is off. The kiosk is back to breaks only");
      qc.invalidateQueries({ queryKey: ["punch_settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card className={on ? "max-w-lg border-amber-500" : "max-w-lg"} data-testid="timemoto-backup-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Clock className="h-4 w-4" /> TimeMoto backup</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="font-medium">Clock in / clock out at the kiosk</span>
            <span className="block text-muted-foreground">{on ? "On: people clock in and out at the kiosk." : "Off: TimeMoto is the clock."}</span>
          </span>
          <span className="flex items-center gap-2">
            {set.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Switch checked={on} disabled={!canManage || set.isPending} onCheckedChange={(v) => set.mutate(v)}
              aria-label="Clock in and clock out at the kiosk" />
          </span>
        </label>
        <p className="text-xs text-muted-foreground">
          Turn this on only when TimeMoto is not working. While it is on, a pass at the production kiosk asks the person to
          clock in, start a break or clock out; ending a break is still one pass. Turn it off as soon as TimeMoto works again.
          The hours clocked here are kept with the punches; they are not added to the TimeMoto import. Every change is kept
          in the audit trail.
        </p>
      </CardContent>
    </Card>
  );
}

/** Seen by everyone on Clock &amp; Breaks while the backup is on, so nobody forgets it. */
export function TimeMotoBackupBanner({ on }: { on: boolean }) {
  if (!on) return null;
  return (
    <p className="rounded-md border border-amber-500/60 bg-amber-500/10 p-3 text-sm" role="status" data-testid="timemoto-backup-banner">
      <b>TimeMoto backup is on:</b> people clock in and clock out at the kiosk. Turn it off in Settings once TimeMoto works again.
    </p>
  );
}

/**
 * Production clocks in and out at the kiosk (BLOCO 203, owner 31/12/2026), whatever the
 * TimeMoto backup says, and their Communication Hub status follows the clock. The switch is
 * `punch_settings.production_clock_at_kiosk`; `on === null` means the block is not applied yet.
 */
export function ProductionClockCard({ on, canManage }: { on: boolean | null; canManage: boolean }) {
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: async (next: boolean) => {
      const { error } = await supabase.from("punch_settings")
        .update({ production_clock_at_kiosk: next, updated_at: new Date().toISOString() } as never)
        .eq("id", true);
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      toast.success(next ? "Production clocks in and out at the kiosk" : "Production is back to breaks only at the kiosk");
      qc.invalidateQueries({ queryKey: ["punch_settings"] });
      qc.invalidateQueries({ queryKey: ["production_attendance_today"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card className="max-w-lg" data-testid="production-clock-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Clock className="h-4 w-4" /> Production clock</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="font-medium">Production clocks in and out at the kiosk</span>
            <span className="block text-muted-foreground">
              {on === null ? "Needs BLOCO 203 in the database." : on ? "On: Production uses the kiosk for clock in, breaks and clock out." : "Off: Production uses the kiosk for breaks only."}
            </span>
          </span>
          <span className="flex items-center gap-2">
            {set.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Switch checked={!!on} disabled={!canManage || on === null || set.isPending} onCheckedChange={(v) => set.mutate(v)}
              aria-label="Production clocks in and out at the kiosk" />
          </span>
        </label>
        <p className="text-xs text-muted-foreground">
          Only people whose department is Production, read at each pass, so a department change counts at once. Everyone else
          clocks in at the kiosk only while the TimeMoto backup is on. While this is on, a Production person shows Online in the
          Communication Hub when clocked in, Away on a break and Offline when clocked out; approved holiday shows On Holiday first.
          A break past its limit tells the break supervisors once.
        </p>
      </CardContent>
    </Card>
  );
}
