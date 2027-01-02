import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellRing, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ShiftTicks } from "@/components/breaks/TimeMotoBackupCard";

type Change = { break_notices_enabled: boolean } | { break_notice_shifts: string[] | null };

/**
 * Messages to the employee about their own break (BLOCO 206). `on` undefined means the
 * block is not applied yet, so the card is not shown.
 */
export function BreakNoticesCard({ on, shifts, canManage }: { on?: boolean; shifts?: string[] | null; canManage: boolean }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async (change: Change) => {
      const { error } = await supabase.from("punch_settings")
        .update({ ...change, updated_at: new Date().toISOString() } as never).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Break messages saved"); return qc.invalidateQueries({ queryKey: ["punch_settings"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (on === undefined) return null;
  const locked = !canManage || save.isPending;
  return (
    <Card className="max-w-lg" data-testid="break-notices-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><BellRing className="h-4 w-4" /> Break messages to employees</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="font-medium">Tell employees about their own break</span>
            <span className="block text-muted-foreground">{on ? "On: sent to the shifts below." : "Off: nobody gets a message."}</span>
          </span>
          <span className="flex items-center gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <Switch checked={on} disabled={locked} onCheckedChange={(v) => save.mutate({ break_notices_enabled: v })} aria-label="Tell employees about their own break" />
          </span>
        </label>
        <ShiftTicks legend="Production shifts that get them" shifts={shifts ?? null} disabled={locked}
          onChange={(next) => save.mutate({ break_notice_shifts: next })} note="For nobody, turn the switch off." />
        <p className="text-xs text-muted-foreground">
          When the break starts, 5 minutes before the time left runs out, once if it passes the limit, and when it ends. Each message
          replaces the last one. They appear in the app's bell, and on the phone of anyone who has allowed notifications.
        </p>
      </CardContent>
    </Card>
  );
}
