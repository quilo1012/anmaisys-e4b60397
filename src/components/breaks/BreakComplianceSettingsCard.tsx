import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_COMPLIANCE } from "@/lib/breakCompliance";

/**
 * Clock & breaks → Break allowance: the By employee checks' settings (BLOCO 190).
 * How close to the shift's end a break counts as "near shift end", and how many
 * occurrences in how many days make a recurring pattern.
 */
export function BreakComplianceSettingsCard() {
  const qc = useQueryClient();
  const current = useQuery({
    queryKey: ["punch_settings", "compliance-form"],
    queryFn: async () => {
      const { data, error } = await supabase.from("punch_settings").select("*").eq("id", true).maybeSingle();
      if (error) throw error;
      return (data ?? {}) as Partial<{ near_shift_end_min: number; recurring_count: number; recurring_days: number }>;
    },
  });
  const ready = current.data != null && "near_shift_end_min" in current.data;
  const [draft, setDraft] = useState({ near: "", count: "", days: "" });
  useEffect(() => {
    const d = current.data;
    if (d) setDraft({
      near: String(d.near_shift_end_min ?? DEFAULT_COMPLIANCE.nearShiftEndMin),
      count: String(d.recurring_count ?? DEFAULT_COMPLIANCE.recurringCount),
      days: String(d.recurring_days ?? DEFAULT_COMPLIANCE.recurringDays),
    });
  }, [current.data]);

  const save = useMutation({
    mutationFn: async () => {
      const near = Number(draft.near), count = Number(draft.count), days = Number(draft.days);
      if (!(Number.isInteger(near) && near >= 0 && near <= 120)) throw new Error("Near shift end: 0 to 120 minutes");
      if (!(Number.isInteger(count) && count >= 1 && count <= 50)) throw new Error("Recurring: 1 to 50 occurrences");
      if (!(Number.isInteger(days) && days >= 1 && days <= 62)) throw new Error("Recurring: 1 to 62 days");
      const { error } = await supabase.from("punch_settings").update({
        near_shift_end_min: near, recurring_count: count, recurring_days: days, updated_at: new Date().toISOString(),
      }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Break checks saved"); qc.invalidateQueries({ queryKey: ["punch_settings"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card className="max-w-lg">
      <CardHeader className="pb-2"><CardTitle className="text-base">Break checks (By employee)</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <label className="flex items-center gap-2 text-sm">
            <span className="w-44">Near shift end</span>
            <Input type="number" min={0} max={120} value={draft.near} onChange={(e) => setDraft({ ...draft, near: e.target.value })} className="w-24" aria-label="Near shift end minutes" /> minutes before the end
          </label>
          <label className="flex items-center gap-2 text-sm">
            <span className="w-44">Recurring pattern</span>
            <Input type="number" min={1} max={50} value={draft.count} onChange={(e) => setDraft({ ...draft, count: e.target.value })} className="w-20" aria-label="Recurring occurrences" />
            in
            <Input type="number" min={1} max={62} value={draft.days} onChange={(e) => setDraft({ ...draft, days: e.target.value })} className="w-20" aria-label="Recurring days" /> days
          </label>
          <Button type="submit" disabled={save.isPending || !ready}>Save</Button>
        </form>
        <p className="text-xs text-muted-foreground">
          {ready
            ? "A break that starts after the shift ends is always flagged; it is never blocked. A supervisor can approve it as an exception, with a justification."
            : "These settings arrive with BLOCO 190 (APLICAR-190). Until it is applied, the defaults are used: 10 minutes, 3 in 30 days."}
        </p>
      </CardContent>
    </Card>
  );
}
