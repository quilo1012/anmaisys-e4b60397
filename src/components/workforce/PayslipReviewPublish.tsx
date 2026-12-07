import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { liveAccessToken } from "@/lib/authenticatedRpc";
import type { ReviewPeriod } from "@/lib/payslipReview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

export function PayslipReviewPublish({ period, employeeIds, today, disabled }: {
  period: ReviewPeriod | null; employeeIds: string[]; today: string; disabled?: boolean;
}) {
  // Capture the exact selection at confirmation time; changing filters cannot change recipients.
  const [selection, setSelection] = useState<{ period: ReviewPeriod; ids: string[] } | null>(null);
  const publish = useMutation({
    mutationFn: async (selected: NonNullable<typeof selection>) => {
      const token = await liveAccessToken();
      const { data, error } = await (supabase as any).rpc("publish_payslip_reviews", {
        p_period_id: selected.period.id, p_employee_ids: selected.ids,
      }).setHeader("Authorization", `Bearer ${token}`);
      if (error) throw error;
      return data as { sent: number; already_notified: number; unavailable: number };
    },
    onSuccess: result => {
      setSelection(null);
      toast.success(`${result.sent} review notices created`, { description:
        `${result.already_notified} already notified · ${result.unavailable} without an eligible linked account. Phone alerts require enabled notifications.` });
    },
    onError: (error: { code?: string; message?: string }) => toast.error("Review notices could not be sent", {
      description: error.code === "PGRST202"
        ? "The payslip review update must be applied to the production database first."
        : error.message ?? "Please try again.",
    }),
  });
  return <>
    <Button size="sm" variant="secondary" className="print:hidden"
      disabled={disabled || !period || period.end_date >= today || employeeIds.length === 0 || publish.isPending}
      onClick={() => { if (period) setSelection({ period, ids: [...new Set(employeeIds)] }); }}>
      <Bell className="mr-1.5 h-4 w-4" /> Ready for review
    </Button>
    <Dialog open={!!selection} onOpenChange={open => { if (!open && !publish.isPending) setSelection(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publish payslip hours for review</DialogTitle>
          <DialogDescription>{selection?.period.name} · {selection?.ids.length} selected employees. Each linked employee receives a private notice opening their own hours-only draft, not an official payslip. Previously notified employees will not receive another notice.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={publish.isPending} onClick={() => setSelection(null)}>Cancel</Button>
          <Button disabled={publish.isPending || !selection} onClick={() => { if (selection) publish.mutate(selection); }}>
            <Bell className="mr-2 h-4 w-4" /> {publish.isPending ? "Publishing…" : "Publish & notify"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
