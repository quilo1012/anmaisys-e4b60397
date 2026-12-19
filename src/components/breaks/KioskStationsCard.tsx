import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Coffee, MonitorSmartphone, Play } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STATION_LABEL } from "@/lib/punches";

const NONE = "none";

/**
 * Which kiosk login is which station (BLOCO 184, 19/12/2026).
 *
 * A break ends only at the production kiosk: the server refuses a "break end" from any
 * other login once one login here is set to "Break end · Production". The reception
 * login starts breaks. A login given a station shows that station on its tablet,
 * whatever the tablet's own lock says.
 */
export function KioskStationsCard() {
  const qc = useQueryClient();
  const logins = useQuery({
    queryKey: ["breaks_kiosk_logins"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("breaks_kiosk_logins");
      if (error) throw error;
      return data ?? [];
    },
    retry: false,
  });
  const save = useMutation({
    mutationFn: async ({ user, station }: { user: string; station: string | null }) => {
      const { error } = await supabase.rpc("breaks_set_kiosk_login_station", { p_user: user, p_station: station });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Kiosk station saved"); qc.invalidateQueries({ queryKey: ["breaks_kiosk_logins"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (logins.isError) return null; // BLOCO 184 not applied to this database yet.
  const rows = logins.data ?? [];
  const hasProduction = rows.some((r) => r.station === "break_end" || r.station === "breaks");

  return (
    <Card className="max-w-lg" data-testid="kiosk-stations-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><MonitorSmartphone className="h-4 w-4" /> Kiosk logins</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No kiosk login yet. Create one on Users with the role Kiosk.</p>}
        {rows.map((r) => (
          <div key={r.user_id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">{r.email}</span>
            <Select value={r.station ?? NONE} disabled={save.isPending}
              onValueChange={(v) => save.mutate({ user: r.user_id, station: v === NONE ? null : v })}>
              <SelectTrigger className="w-56" aria-label={`Station of ${r.email}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="breaks"><span className="flex items-center gap-2"><Coffee className="h-4 w-4 text-sky-700" /> {STATION_LABEL.breaks}</span></SelectItem>
                {/* One screen for everybody since 19/12/2026; an old station still shows until it is changed. */}
                {r.station === "break_start" && <SelectItem value="break_start"><span className="flex items-center gap-2"><Coffee className="h-4 w-4 text-amber-600" /> {STATION_LABEL.break_start} (old)</span></SelectItem>}
                {r.station === "break_end" && <SelectItem value="break_end"><span className="flex items-center gap-2"><Play className="h-4 w-4 text-sky-700" /> {STATION_LABEL.break_end} (old)</span></SelectItem>}
                <SelectItem value={NONE}>No fixed station</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          {hasProduction
            ? "A break ends only at a production kiosk (Breaks · Production starts and ends them). Clocking out still closes a break, and you can still correct a punch here."
            : "No login is set to Break end · Production yet, so a break can still be ended on any kiosk. Set one to make the production kiosk the only place a break ends."}
        </p>
      </CardContent>
    </Card>
  );
}
