import { useMemo, useState } from "react";
import { CalendarPlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMyLeaveRequests, useRequestMyLeave, useCancelMyLeave, type MyLeaveRequest } from "@/hooks/useMyLeaveRequests";
import { checkLeaveRequest } from "@/lib/leaveRequestForm";
import { fmtDay } from "@/lib/myShiftText";
import { cn } from "@/lib/utils";

/**
 * Home → My leave (BLOCO 194): the employee asks for holiday or unpaid leave, sees what
 * they asked for and what was decided, and can withdraw a request still waiting.
 * Approval happens on the Annual Leave screen, by the people who already decide leave
 * there; nothing here books, approves or writes the rota.
 */

const STATUS: Record<MyLeaveRequest["status"], { label: string; tone: string }> = {
  pending: { label: "Waiting for a decision", tone: "border-amber-500/50 text-amber-700" },
  approved: { label: "Approved", tone: "border-emerald-600/40 text-emerald-700" },
  rejected: { label: "Not approved", tone: "border-destructive/50 text-destructive" },
  cancelled: { label: "Withdrawn", tone: "text-muted-foreground" },
};
const KIND: Record<MyLeaveRequest["kind"], string> = { holiday: "Holiday", unpaid: "Unpaid leave", sick: "Sick" };

const range = (a: string, b: string) => (a === b ? fmtDay(a) : `${fmtDay(a)} – ${fmtDay(b)}`);

export function MyLeaveRequestsCard({ today, patternDays, remaining }: {
  today: string; patternDays: number[] | null; remaining: number | null;
}) {
  const list = useMyLeaveRequests();
  const cancel = useCancelMyLeave();
  const [asking, setAsking] = useState(false);

  // Before BLOCO 194 is pasted there is nothing to ask through: say nothing at all.
  if (list.data && !list.data.setUp) return null;
  const rows = (list.data?.rows ?? []).filter((r) => r.status !== "cancelled").slice(0, 6);

  return (
    <Card data-testid="home-my-leave">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">My leave</h2>
          <Button type="button" size="sm" onClick={() => setAsking(true)}>
            <CalendarPlus className="mr-1.5 h-4 w-4" aria-hidden /> Ask for leave
          </Button>
        </div>
        {list.isPending ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
        ) : list.isError ? (
          <p className="text-sm text-destructive">Could not load your leave requests. Try again in a moment.</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No leave asked for. Ask here and your manager decides on Annual Leave.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{range(r.start_date, r.end_date)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {KIND[r.kind]}{r.working_days != null ? `, ${r.working_days} working day${r.working_days === 1 ? "" : "s"}` : ""}
                  </span>
                </span>
                <Badge variant="outline" className={cn("whitespace-nowrap", STATUS[r.status].tone)}>{STATUS[r.status].label}</Badge>
                {r.status === "pending" && (
                  <Button type="button" size="sm" variant="ghost" disabled={cancel.isPending}
                    onClick={() => cancel.mutate(r.id, {
                      onSuccess: () => toast.success("Request withdrawn"),
                      onError: (e) => toast.error((e as Error).message),
                    })}
                    aria-label={`Withdraw the request for ${range(r.start_date, r.end_date)}`}>
                    <X className="mr-1 h-4 w-4" aria-hidden /> Withdraw
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <AskForLeaveDialog open={asking} onClose={() => setAsking(false)} today={today} patternDays={patternDays} remaining={remaining} />
    </Card>
  );
}

function AskForLeaveDialog({ open, onClose, today, patternDays, remaining }: {
  open: boolean; onClose: () => void; today: string; patternDays: number[] | null; remaining: number | null;
}) {
  const [kind, setKind] = useState<"holiday" | "unpaid">("holiday");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const send = useRequestMyLeave();
  const check = useMemo(() => checkLeaveRequest(start, end || start, today, patternDays, kind, remaining), [start, end, today, patternDays, kind, remaining]);
  const reset = () => { setKind("holiday"); setStart(""); setEnd(""); setNote(""); };
  const close = () => { reset(); onClose(); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (check.problem) { toast.error(check.problem); return; }
    send.mutate(
      { kind, start, end: end || start, workingDays: check.days?.workingDays ?? null, note },
      {
        onSuccess: () => { toast.success("Leave asked for. You will get a notification when it is decided."); close(); },
        onError: (err) => toast.error((err as Error).message),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ask for leave</DialogTitle>
          <DialogDescription>Your manager approves or rejects it. Nothing is booked until then.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <RadioGroup value={kind} onValueChange={(v) => setKind(v as "holiday" | "unpaid")} className="grid grid-cols-2 gap-2">
            {(["holiday", "unpaid"] as const).map((k) => (
              <label key={k} className={cn("flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm", kind === k && "border-primary bg-primary/5")}>
                <RadioGroupItem value={k} /> {k === "holiday" ? "Holiday" : "Unpaid leave"}
              </label>
            ))}
          </RadioGroup>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium">First day
              <Input type="date" min={today} value={start} required className="mt-1"
                onChange={(e) => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value); }} />
            </label>
            <label className="text-sm font-medium">Last day
              <Input type="date" min={start || today} value={end} className="mt-1" onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
          {start && (
            <div aria-live="polite" className="space-y-1 text-sm">
              {check.problem ? (
                <p className="text-destructive">{check.problem}</p>
              ) : (
                <p>
                  {check.days?.workingDays != null
                    ? <><span className="font-semibold">{check.days.workingDays} working day{check.days.workingDays === 1 ? "" : "s"}</span> on your rota</>
                    : "Your rota is not on file: the office counts the days."}
                  {kind === "holiday" && remaining != null && check.days?.workingDays != null && ` · ${Math.max(0, remaining - check.days.workingDays)} left after this`}
                </p>
              )}
              {check.warning && <p className="text-amber-700">{check.warning}</p>}
            </div>
          )}
          <label className="block text-sm font-medium">Note for your manager (optional)
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className="mt-1" />
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
            <Button type="submit" disabled={send.isPending || !start || !!check.problem}>
              {send.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Send request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
