import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { AlertTriangle, CloudDownload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OVERWRITE_GROUP_ORDER, type ConfirmationNeeded, type OverwriteGroupKey, type OverwriteItem } from "@/lib/ragSharePointSync";

/**
 * Shown when a sync would replace values that SharePoint did not set. Nothing has been
 * saved at this point. The list is the server's own, grouped so a value somebody typed
 * is never mistaken for one the floor recorded:
 *   - manually entered plans and actuals,
 *   - actuals worked out from floor (InTouch) production records — not typed by anyone,
 *   - actuals of uncertain origin.
 * Confirming re-sends the request with the one-time token, which the server accepts only
 * from this person, for this week, with the same SharePoint data and the same list,
 * within 10 minutes.
 */

const GROUP_TONE: Record<OverwriteGroupKey, string> = {
  manual_plans: "border-amber-500/50 bg-amber-500/10",
  manual_actuals: "border-amber-500/50 bg-amber-500/10",
  floor_actuals: "border-sky-500/40 bg-sky-500/10",
  unverified_actuals: "border-muted-foreground/30 bg-muted/40",
};

const fieldLabel = (f: string) => (f === "plan_qty" ? "Plan" : f === "actual_qty" ? "Actual" : f);
const num = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("en-GB"));
const day = (iso: string) => {
  try { return format(parseISO(iso), "EEE dd/MM"); } catch { return iso; }
};

function secondsLeft(expiresAt: string | null, now: number): number | null {
  if (!expiresAt) return null;
  const t = Date.parse(expiresAt);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((t - now) / 1000));
}

function Extra({ group, item }: { group: OverwriteGroupKey; item: OverwriteItem }) {
  if (group === "manual_plans") return <>{item.set_by ? `Set by ${item.set_by}` : "Typed in the app"}</>;
  if (group === "floor_actuals" || group === "unverified_actuals") {
    return <>Floor total {num(item.floor_total ?? null)}</>;
  }
  return <>No floor data for this shift</>;
}

export function RagSyncConfirmDialog({
  confirmation,
  weekLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  confirmation: ConfirmationNeeded | null;
  weekLabel: string;
  busy: boolean;
  onConfirm: (token: string) => void;
  onCancel: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!confirmation) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [confirmation]);

  const left = secondsLeft(confirmation?.expiresAt ?? null, now);
  const expired = left === 0;
  const total = confirmation ? OVERWRITE_GROUP_ORDER.reduce((n, k) => n + confirmation.groups[k].items.length, 0) : 0;

  return (
    <Dialog open={!!confirmation} onOpenChange={(o) => { if (!o && !busy) onCancel(); }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CloudDownload className="h-4 w-4" /> Confirm SharePoint sync — {weekLabel}
          </DialogTitle>
          <DialogDescription>{confirmation?.message}</DialogDescription>
        </DialogHeader>

        {confirmation && (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1 text-sm" data-testid="rag-sync-confirm-groups">
            <p className="text-xs text-muted-foreground">
              SharePoint is the source for these lines. Confirming replaces the {total} value{total === 1 ? "" : "s"} below
              with SharePoint's. Values that SharePoint leaves blank, notes and comments are not changed.
            </p>
            {OVERWRITE_GROUP_ORDER.map((key) => {
              const g = confirmation.groups[key];
              if (!g.items.length) return null;
              return (
                <section key={key} className={`rounded-md border p-2 ${GROUP_TONE[key]}`} aria-label={g.label} data-group={key}>
                  <h3 className="font-medium">
                    {g.label} <span className="text-muted-foreground">({g.items.length})</span>
                  </h3>
                  <p className="mb-1 text-xs text-muted-foreground">{g.description}</p>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Day</TableHead>
                        <TableHead>Line</TableHead>
                        <TableHead>Shift</TableHead>
                        <TableHead>Field</TableHead>
                        <TableHead className="text-right">Now</TableHead>
                        <TableHead className="text-right">SharePoint</TableHead>
                        <TableHead>Where the current value came from</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {g.items.map((it) => (
                        <TableRow key={`${it.entry_date}|${it.line}|${it.shift}|${it.field}`}>
                          <TableCell className="whitespace-nowrap">{day(it.entry_date)}</TableCell>
                          <TableCell className="whitespace-nowrap">{it.line}</TableCell>
                          <TableCell>{it.shift}</TableCell>
                          <TableCell>{fieldLabel(it.field)}</TableCell>
                          <TableCell className="text-right tabular-nums">{num(it.old)}</TableCell>
                          <TableCell className="text-right tabular-nums font-medium">{num(it.new)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground"><Extra group={key} item={it} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </section>
              );
            })}
          </div>
        )}

        <div className="text-xs text-muted-foreground" aria-live="polite">
          {expired ? (
            <span className="flex items-center gap-1 text-amber-700">
              <AlertTriangle className="h-3.5 w-3.5" /> This confirmation has expired. Cancel and run the sync again to see the current list.
            </span>
          ) : left !== null ? (
            <>This confirmation is valid for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} more.</>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>Cancel — change nothing</Button>
          <Button onClick={() => confirmation && onConfirm(confirmation.token)} disabled={busy || expired || !confirmation}>
            {busy ? "Syncing…" : `Replace ${total} value${total === 1 ? "" : "s"} and sync`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
