import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Loader2, Smartphone, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { reviewersChangeLine, type ReviewerCandidate } from "@/lib/breakCompliance";

/**
 * Break allowance → Who reviews breaks (BLOCO 199).
 *
 * The logins on this list decide on break occurrences and get the break-review alerts
 * (the owner always can). Empty, everyone with "Review break compliance" does, as before.
 * Saved on `punch_settings.break_reviewers`, so every change is in the break audit.
 * Shown only to whoever manages breaks, and only once BLOCO 199 is applied.
 */
export function BreakReviewersCard() {
  const qc = useQueryClient();
  const candidates = useQuery({
    queryKey: ["break_reviewer_candidates"],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_reviewer_candidates");
      if (error) throw error;
      return (data ?? []) as ReviewerCandidate[];
    },
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (candidates.data) setPicked(new Set(candidates.data.filter((c) => c.chosen).map((c) => c.user_id)));
  }, [candidates.data]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("punch_settings")
        .update({ break_reviewers: [...picked], updated_at: new Date().toISOString() }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(reviewersChangeLine(candidates.data ?? [], picked));
      qc.invalidateQueries({ queryKey: ["break_reviewer_candidates"] });
      qc.invalidateQueries({ queryKey: ["punch_settings"] });
      qc.invalidateQueries({ queryKey: ["can_review_breaks"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (candidates.isError) return null; // BLOCO 199 not applied yet, or not allowed: say nothing.
  const dirty = (candidates.data ?? []).some((c) => c.chosen !== picked.has(c.user_id));
  const toggle = (id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <section className="space-y-2 border-t pt-4" aria-labelledby="break-reviewers-title">
      <h3 id="break-reviewers-title" className="flex items-center gap-2 text-sm font-medium"><UserCheck className="h-4 w-4" aria-hidden /> Who reviews breaks</h3>
      <p className="text-xs text-muted-foreground">
        The people ticked here decide on break occurrences and get the alert <BellRing className="inline h-3 w-3" aria-hidden /> in the bell and on their phone.
        The owner always can. With nobody ticked, every admin and manager does. Everyone who can see Clock &amp; breaks still sees the Compliance tab.
      </p>
      {candidates.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p> : (
        <ul className="grid gap-1 sm:grid-cols-2">
          {(candidates.data ?? []).map((c) => (
            <li key={c.user_id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50">
                <Checkbox checked={picked.has(c.user_id)} onCheckedChange={() => toggle(c.user_id)} />
                <span className="font-medium">{c.name}</span>
                <span className="text-xs text-muted-foreground">{c.roles.replace(/_/g, " ")}</span>
                {c.has_push
                  ? <Smartphone className="ml-auto h-3.5 w-3.5 text-emerald-600" aria-label="Gets alerts on the phone" />
                  : <span className="ml-auto text-[11px] text-muted-foreground" title="This login has not allowed notifications on a phone yet: the alert stays in the bell">bell only</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-3">
        <Button type="button" size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save reviewers
        </Button>
        <span className="text-xs text-muted-foreground">{picked.size === 0 ? "Nobody ticked: every admin and manager reviews." : `${picked.size} ticked.`}</span>
      </div>
    </section>
  );
}
