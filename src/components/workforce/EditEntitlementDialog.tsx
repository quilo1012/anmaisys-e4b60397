import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface EditableEntitlement {
  id: string;
  name: string;
  people: number;
  total: number | null;
  bankHols: boolean | null;
}

/**
 * Corrects a shift pattern's name and the leave it carries, on the row that already exists.
 *
 * People are tied to the pattern by id, so a new name moves nobody. The pattern's days and hours also decide the rota, overtime
 * clashes and pay, so they are not changed from a holiday screen.
 *
 * Mount it with a `key` per pattern: the fields start from the row it is given.
 */
export function EditEntitlementDialog({ entitlement, onClose, onSaved }: {
  entitlement: EditableEntitlement;
  onClose: () => void;
  onSaved: () => Promise<unknown> | void;
}) {
  const [name, setName] = useState(entitlement.name);
  const [annual, setAnnual] = useState(entitlement.total == null ? "" : String(entitlement.total));
  const [bankHols, setBankHols] = useState<boolean | null>(entitlement.bankHols);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const newName = name.trim();
    if (!newName) { toast.error("Give the pattern a name"); return; }
    // Blank stays "to confirm". A zero would claim they have no leave at all.
    const total = annual.trim() === "" ? null : Number(annual);
    if (total != null && (!Number.isFinite(total) || total < 0 || total > 366)) {
      toast.error("Annual total must be between 0 and 366 days");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await (supabase as any)
        .from("shift_patterns")
        .update({ name: newName, annual_leave_days: total, leave_includes_bank_holidays: bankHols })
        .eq("id", entitlement.id)
        .select("id");
      if (error?.code === "23505") throw new Error(`There is already a pattern called "${newName}"`);
      if (error) throw error;
      // A write the database's policy refuses comes back as no rows, not as an error.
      if (!data?.length) throw new Error("Nothing was saved — your login cannot change entitlements");
      toast.success(`Entitlement "${newName}" updated`);
      await onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save the entitlement");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit entitlement · {entitlement.name}</DialogTitle>
          <DialogDescription>
            Applies to everybody on this pattern ({entitlement.people} {entitlement.people === 1 ? "person" : "people"}).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-ent-name">Pattern name</Label>
            <Input id="edit-ent-name" value={name} onChange={(e) => setName(e.target.value)}
              autoComplete="off" disabled={busy} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-ent-annual">Annual leave total per person (working days)</Label>
            <Input id="edit-ent-annual" type="number" min={0} max={366} step="0.5" value={annual}
              onChange={(e) => setAnnual(e.target.value)} placeholder="e.g. 22.5" disabled={busy} />
            <p className="text-2xs text-muted-foreground">
              Counted in working days of this pattern, not calendar days. Leave blank for "to confirm".
            </p>
          </div>
          <label className="flex items-center gap-2.5 text-xs">
            <Checkbox checked={bankHols ?? "indeterminate"} disabled={busy}
              onCheckedChange={(v) => setBankHols(v === true)} />
            Bank holidays are included in the annual total
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
