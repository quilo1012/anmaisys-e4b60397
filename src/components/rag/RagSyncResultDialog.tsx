import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CommentCopyOutcome, SyncError, SyncFieldCounts, SyncRecordNote, SyncResult } from "@/lib/ragSharePointSync";

/**
 * What a SharePoint sync did, from the server's own counts. "Synced" is shown only when
 * the server reports full success; anything partial or failed says so, with the reasons.
 */

const FIELD_LABELS: [keyof SyncFieldCounts, string][] = [
  ["sharepoint_values_updated", "SharePoint values updated"],
  ["manual_values_overwritten", "Manually entered values replaced (confirmed)"],
  ["floor_values_replaced", "Floor-data actuals replaced (confirmed)"],
  ["actuals_recalculated_from_floor", "Actuals recalculated from floor data by the board's rule"],
  ["automatic_values_replaced", "Smart Target / workbook plans replaced"],
  ["ownership_adopted", "Same value, now marked as from SharePoint"],
  ["untracked_values_updated", "UPM / downtime values updated"],
];

const where = (r: SyncRecordNote) =>
  [r.entry_date, r.line, r.shift].filter(Boolean).join(" · ") || (r.index !== undefined ? `record ${r.index}` : "record");

function Counts({ r }: { r: SyncResult }) {
  const cells: [string, number | undefined][] = [
    ["Inserted", r.counts.inserted],
    ["Updated", r.counts.updated],
    ["Unchanged", r.counts.unchanged],
    ["Skipped", r.counts.skipped],
    ["Failed", r.counts.failed],
    ["Values not stored", r.counts.fields_not_stored],
  ];
  return (
    <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6" data-testid="rag-sync-counts">
      {cells.map(([label, n]) => (
        <div key={label} className="rounded-md border p-2 text-center">
          <dt className="text-2xs uppercase tracking-wide text-muted-foreground">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{n ?? 0}</dd>
        </div>
      ))}
    </dl>
  );
}

function CommentLine({ c }: { c: CommentCopyOutcome | null }) {
  if (!c) return null;
  if (c.status === "skipped") return <p className="text-xs text-muted-foreground">Comments: {c.reason}</p>;
  if (c.status === "failed") return <p className="text-xs text-amber-700">Comments were not copied: {c.reason}</p>;
  return (
    <p className="text-xs text-muted-foreground">
      Comments: {c.added} added, {c.filledBlank} empty comment{c.filledBlank === 1 ? "" : "s"} filled,{" "}
      {c.keptExisting} existing comment{c.keptExisting === 1 ? "" : "s"} kept as typed.
    </p>
  );
}

export function RagSyncResultDialog({
  outcome,
  comments,
  weekLabel,
  onClose,
}: {
  outcome: SyncResult | SyncError | null;
  comments: CommentCopyOutcome | null;
  weekLabel: string;
  onClose: () => void;
}) {
  const isResult = outcome?.kind === "result";
  const status = isResult ? outcome.status : "failed";
  const title = !outcome ? "" : status === "success" ? "Synced from SharePoint" : status === "partial" ? "Partly synced" : "Not synced";
  const Icon = status === "success" ? CheckCircle2 : status === "partial" ? AlertTriangle : XCircle;
  const tone = status === "success" ? "text-emerald-600" : status === "partial" ? "text-amber-600" : "text-destructive";

  return (
    <Dialog open={!!outcome} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2" data-testid="rag-sync-status">
            <Icon className={`h-5 w-5 ${tone}`} /> {title} — {weekLabel}
          </DialogTitle>
          <DialogDescription>
            {outcome?.kind === "error"
              ? `${outcome.message}${outcome.nothingSaved && !/nothing was saved|no changes were applied/i.test(outcome.message) ? " Nothing was saved." : ""}`
              : outcome?.message ?? (status === "success" ? "Every SharePoint value for this week was checked and saved." : "")}
          </DialogDescription>
        </DialogHeader>

        {isResult && (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1 text-sm">
            <Counts r={outcome} />
            <div>
              <h3 className="mb-1 font-medium">What changed</h3>
              <ul className="space-y-0.5 text-xs">
                {FIELD_LABELS.map(([k, label]) => {
                  const n = outcome.fields[k] ?? 0;
                  return n > 0 ? <li key={k}><b className="tabular-nums">{n}</b> {label}</li> : null;
                })}
                {FIELD_LABELS.every(([k]) => !(outcome.fields[k] ?? 0)) && <li className="text-muted-foreground">No values changed.</li>}
              </ul>
            </div>
            <CommentLine c={comments} />
            {outcome.failed.length > 0 && (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
                <p className="font-medium">Not saved</p>
                <ul className="list-disc pl-4">{outcome.failed.map((r, i) => <li key={i}>{where(r)} — {r.reason}</li>)}</ul>
              </div>
            )}
            {outcome.skipped.length > 0 && (
              <details className="rounded-md border p-2 text-xs">
                <summary className="cursor-pointer font-medium">Skipped ({outcome.skipped.length})</summary>
                <ul className="list-disc pl-4">{outcome.skipped.map((r, i) => <li key={i}>{where(r)} — {r.reason}</li>)}</ul>
              </details>
            )}
            {outcome.warnings.length > 0 && (
              <details className="rounded-md border border-amber-500/40 p-2 text-xs">
                <summary className="cursor-pointer font-medium">Values not stored or warnings ({outcome.warnings.length})</summary>
                <ul className="list-disc pl-4">
                  {outcome.warnings.map((w, i) => (
                    <li key={i}>{[w.date, w.line, w.shift, w.field].filter(Boolean).join(" · ")} — {w.reason}</li>
                  ))}
                </ul>
              </details>
            )}
            {outcome.auditId && <p className="text-2xs text-muted-foreground">Recorded in the audit log ({outcome.auditId}).</p>}
          </div>
        )}

        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
