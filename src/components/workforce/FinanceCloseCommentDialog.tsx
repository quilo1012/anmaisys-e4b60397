import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageSquare, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface FinanceCloseCommentPerson {
  employeeId: string;
  name: string;
  comment?: string | null;
}

/** One comment per employee and pay period. The dialog closes only after the save. */
export function FinanceCloseCommentDialog({
  periodId,
  person,
  onClose,
}: {
  periodId: string;
  person: FinanceCloseCommentPerson | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");

  useEffect(() => {
    setDraft(person?.comment ?? "");
  }, [periodId, person]);

  const save = useMutation({
    mutationFn: async ({ selected, text }: { selected: FinanceCloseCommentPerson; text: string }) => {
      const db = supabase as any;
      if (!text) {
        const { error } = await db.from("finance_close_comments").delete()
          .eq("period_id", periodId).eq("employee_id", selected.employeeId);
        if (error) throw error;
        return;
      }
      const { error } = await db.from("finance_close_comments").upsert({
        period_id: periodId,
        employee_id: selected.employeeId,
        comment: text,
        updated_by: (await supabase.auth.getUser()).data.user?.id ?? null,
      }, { onConflict: "period_id,employee_id" });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["finance-close"] });
      toast.success("Comment saved");
      onClose();
    },
    onError: (error: { code?: string; message?: string }) => {
      toast.error("The comment could not be saved", {
        description: error.code === "PGRST205" || error.code === "42P01"
          ? "The Finance Close comments update must be applied to the production database first."
          : error.message ?? "Please try again.",
      });
    },
  });

  const selected = person;
  return (
    <Dialog open={!!selected} onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="print:hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" /> Finance Close comment
          </DialogTitle>
          <DialogDescription>
            {selected?.name} · this comment belongs to this pay period and appears in the PDF, print and Excel.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="finance-close-comment">Comment</Label>
          <Textarea
            id="finance-close-comment"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={2000}
            rows={5}
            autoComplete="off"
            placeholder="Add a payroll note for this employee and period"
            disabled={save.isPending}
          />
          <p className="text-xs text-muted-foreground">
            Leave it empty and save to remove the comment. It does not change any hours or totals.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button
            disabled={!selected || save.isPending || draft.trim() === (selected?.comment ?? "")}
            onClick={() => {
              if (selected) void save.mutateAsync({ selected, text: draft.trim() }).catch(() => undefined);
            }}
          >
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {save.isPending ? "Saving…" : "Save comment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
