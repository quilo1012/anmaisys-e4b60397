import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2, Minus, Plus, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShiftTag } from "@/components/ShiftTag";
import { cn } from "@/lib/utils";
import { announceSummary } from "@/lib/overtimeAnnounce";
import { asksOnDates, useOvertimeMutations, useOvertimeRequestsBetween, type RosterName } from "@/hooks/useOvertimeRequests";
import { windowLabel, hoursBetween, type OvertimeRequest } from "@/lib/overtimeRequests";
import { askShift, windowMinutes, OVERTIME_SHIFTS, type OvertimeShift } from "@/lib/overtimeShifts";
import { duplicateOf } from "@/lib/overtimeCalendar";
import {
  MAX_ASK_DATES, MAX_OVERTIME_HEADCOUNT, OVERTIME_LENGTHS, SHIFT_HOURS, SHIFT_HOURS_8,
  addDays, headcountHint, isoDay, monthWeeks, parseDay, parseHeadcount, planAskDates, plannedHoursCeiling, quickDates,
  type OvertimeLength, type PlanRow, type QuickPick,
} from "@/lib/overtimeAskForm";
import { bankHoliday } from "@/lib/ukBankHolidays";
import { SHIFT_ICON } from "@/components/workforce/shiftIcon";


const fmtDate = (d: string) => d.split("-").reverse().join("/");
const fmtDay = (d: string) => parseDay(d).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" });
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const QUICK: { pick: QuickPick; label: string }[] = [
  { pick: "tomorrow", label: "Tomorrow" },
  { pick: "weekend", label: "This weekend" },
  { pick: "workweek", label: "Next 5 working days" },
];

type Step = "details" | "confirm";

/**
 * New overtime ask, in one screen (22/12/2026).
 *
 * Left: what is asked — dates on a calendar (several at once, one ask each), length,
 * shift, people, who is asked and a note. Right: what will go out, live — each date with
 * what happens to it (published, or skipped as a duplicate or because the window has
 * begun), bank holidays, and the most overtime hours it can add. Nothing is written until
 * Confirm, and Confirm reads the dates fresh, so an ask published meanwhile is skipped.
 *
 * The write path is unchanged: one `createRequest` per date, one after another, each
 * with its own announcement, so a failure part-way says which dates went out.
 */
export function NewOvertimeAskDialog({ open, onOpenChange, defaultShift, defaultDate, roster, copyFrom }: {
  open: boolean; onOpenChange: (v: boolean) => void; defaultShift: OvertimeShift;
  /** The day pressed on the calendar, or null for tomorrow. */
  defaultDate: string | null; roster: RosterName[];
  /**
   * Mais um turno para um pedido já publicado: a mesma data, crew, departamento,
   * número e nota, no outro turno e com a mesma duração. Continua a ser um pedido
   * novo, com a revisão e o aviso de sempre — um pedido é uma janela só.
   */
  copyFrom?: OvertimeRequest | null;
}) {
  const { createRequest } = useOvertimeMutations();
  const today = isoDay(new Date());
  const tomorrow = addDays(today, 1);

  const [dates, setDates] = useState<string[]>([tomorrow]);
  const [startsAt, setStartsAt] = useState(SHIFT_HOURS[defaultShift].starts);
  const [endsAt, setEndsAt] = useState(SHIFT_HOURS[defaultShift].ends);
  const [length, setLength] = useState<OvertimeLength>(12);
  /** Optional. Empty: every yes is booked. A number: the first that many, then reserve. */
  const [headcount, setHeadcount] = useState("");
  const [department, setDepartment] = useState<string>("all");
  const [shiftGroup, setShiftGroup] = useState<string>("all");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>("details");
  const [month, setMonth] = useState(() => { const d = parseDay(tomorrow); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const [touched, setTouched] = useState({ headcount: false, dates: false });
  const [publishing, setPublishing] = useState(false);
  /** Um duplo clique em "Publish" não pode correr o ciclo duas vezes antes de o botão desligar. */
  const publishingRef = useRef(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [seenDefault, setSeenDefault] = useState<string | null>(null);
  const [initial, setInitial] = useState("");

  /** Asks already on the picked dates: read live, so the summary says what will be skipped. */
  const [existing, setExisting] = useState<{ key: string; rows: OvertimeRequest[] } | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const snapshot = () => JSON.stringify({ dates: [...dates].sort(), startsAt, endsAt, headcount, department, shiftGroup, note });

  // Opening from the Night tab starts on the night's hours, from a calendar day on that day,
  // and from "Add night shift" on the copied ask. Only on opening: once the supervisor has
  // changed something, switching tabs behind the dialog must not undo it.
  const openKey = `${defaultShift}|${defaultDate ?? ""}|${copyFrom?.id ?? ""}`;
  if (open && seenDefault !== openKey) {
    setSeenDefault(openKey);
    const len: OvertimeLength = copyFrom && windowMinutes(copyFrom.starts_at, copyFrom.ends_at) === 8 * 60 ? 8 : 12;
    const win = len === 8 ? SHIFT_HOURS_8[defaultShift] : SHIFT_HOURS[defaultShift];
    const first = defaultDate ?? tomorrow;
    const next = {
      dates: [first], startsAt: win.starts, endsAt: win.ends,
      headcount: copyFrom ? (copyFrom.headcount == null ? "" : String(copyFrom.headcount)) : "",
      department: copyFrom?.department ?? "all", shiftGroup: copyFrom?.shift_group ?? "all", note: copyFrom?.note ?? "",
    };
    setLength(len); setDates(next.dates); setStartsAt(next.startsAt); setEndsAt(next.endsAt);
    setHeadcount(next.headcount); setDepartment(next.department); setShiftGroup(next.shiftGroup); setNote(next.note);
    setStep("details"); setTouched({ headcount: false, dates: false }); setConfirmClose(false); setFocusDay(null);
    const d = parseDay(first); setMonth({ y: d.getFullYear(), m: d.getMonth() });
    setInitial(JSON.stringify({ ...next, dates: [...next.dates].sort() }));
  }
  if (!open && seenDefault !== null) setSeenDefault(null);

  const sortedDates = useMemo(() => Array.from(new Set(dates)).sort(), [dates]);
  const datesKey = sortedDates.join(",");

  useEffect(() => {
    if (!open || sortedDates.length === 0) return;
    let live = true;
    asksOnDates(sortedDates)
      .then((rows) => { if (live) { setExisting({ key: datesKey, rows }); setCheckError(null); } })
      .catch((e: Error) => { if (live) setCheckError(e.message || "Could not check the dates"); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- datesKey stands for sortedDates
  }, [open, datesKey]);

  const departments = useMemo(
    () => Array.from(new Set(roster.map((e) => e.department).filter(Boolean) as string[])).sort(), [roster]);
  const shiftGroups = useMemo(
    () => Array.from(new Set(roster.map((e) => e.shift_group).filter(Boolean) as string[])).sort(), [roster]);

  // Dots on the calendar: asks already published on each day of the month shown.
  const monthFirst = isoDay(new Date(month.y, month.m, 1));
  const monthLast = isoDay(new Date(month.y, month.m + 1, 0));
  const monthAsks = useOvertimeRequestsBetween(monthFirst, monthLast, open);
  const asksPerDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of monthAsks.data ?? []) if (r.status !== "cancelled") m.set(r.on_date, (m.get(r.on_date) ?? 0) + 1);
    return m;
  }, [monthAsks.data]);

  const target = /^\d{2}:\d{2}/.test(startsAt) ? askShift({ starts_at: startsAt }) : null;
  const shiftOn = (sh: OvertimeShift) => {
    const win = length === 8 ? SHIFT_HOURS_8[sh] : SHIFT_HOURS[sh];
    return startsAt === win.starts && endsAt === win.ends;
  };
  const parsedHeadcount = parseHeadcount(headcount);
  const headcountError = touched.headcount ? parsedHeadcount.error : null;
  const datesError = sortedDates.length === 0 ? "Pick at least one date."
    : sortedDates.length > MAX_ASK_DATES ? `At most ${MAX_ASK_DATES} dates in one go.` : null;

  const checked = existing?.key === datesKey;
  const plan: PlanRow[] = planAskDates({
    dates: sortedDates, startsAt, endsAt, department: department === "all" ? null : department,
    existing: checked ? existing!.rows : [], now: new Date(), duplicateOf,
  });
  const toPublish = plan.filter((r) => r.action === "publish");
  const holidays = toPublish.filter((r) => r.holiday);
  const hoursCeiling = plannedHoursCeiling(toPublish.length, parsedHeadcount.value, startsAt, endsAt);
  const crewLabel = shiftGroup === "all" ? "Every crew" : `${shiftGroup} crew`;
  const dirty = open && initial !== "" && snapshot() !== initial;

  const payload = (date: string) => ({
    // No number: the ask books everybody who says yes (BLOCO 102).
    on_date: date, starts_at: startsAt, ends_at: endsAt, headcount: parsedHeadcount.value,
    department: department === "all" ? null : department,
    shift_group: shiftGroup === "all" ? null : shiftGroup,
    note: note.trim() || null,
  });

  /* ---------- dates ---------- */
  const toggleDate = (d: string) => {
    setTouched((t) => ({ ...t, dates: true }));
    setDates((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d]));
    setFocusDay(d);
  };
  const addQuick = (pick: QuickPick) => {
    const add = quickDates(pick, today);
    setTouched((t) => ({ ...t, dates: true }));
    setDates((xs) => Array.from(new Set([...xs, ...add])));
    const d = parseDay(add[0]); setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };
  const moveMonth = (delta: number) => setMonth(({ y, m }) => { const d = new Date(y, m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const day = (e.target as HTMLElement).dataset.day; if (!day) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = addDays(day, step);
    if (next < today) return;
    const d = parseDay(next);
    if (d.getMonth() !== month.m || d.getFullYear() !== month.y) setMonth({ y: d.getFullYear(), m: d.getMonth() });
    setFocusDay(next);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus());
  };

  /* ---------- steps ---------- */
  const chooseLength = (h: OvertimeLength) => {
    // Keep the shift the supervisor chose; only the length of its window changes.
    const sh: OvertimeShift = shiftOn("Night") ? "Night" : "Day";
    const win = h === 8 ? SHIFT_HOURS_8[sh] : SHIFT_HOURS[sh];
    setLength(h); setStartsAt(win.starts); setEndsAt(win.ends);
  };

  /** Always confirm first: the wrong date or shift is the mistake this form exists to stop. */
  const toConfirm = async () => {
    setTouched({ headcount: true, dates: true });
    if (datesError) return;
    if (parsedHeadcount.error) { document.getElementById("ot-n")?.focus(); return; }
    if (startsAt === endsAt) { toast.error("Start and end cannot be the same time."); return; }
    try {
      // Fresh: an ask somebody else published a minute ago is skipped, not doubled.
      const rows = await asksOnDates(sortedDates);
      setExisting({ key: datesKey, rows }); setCheckError(null);
      setStep("confirm");
    } catch (e) {
      toast.error((e as Error).message || "Could not check the dates");
    }
  };

  const reset = () => { setNote(""); setDates([tomorrow]); setStep("details"); setInitial(""); };

  /**
   * One ask per date, one after another, skipping duplicates and started windows. Each is
   * its own write with its own announcement — the same path a single ask takes — so a
   * failure part-way says which dates went out and which did not.
   */
  const publishAll = async () => {
    if (step !== "confirm" || publishingRef.current || toPublish.length === 0) return;
    publishingRef.current = true;
    setPublishing(true);
    const done: string[] = []; const failed: string[] = [];
    let lastPush: Awaited<ReturnType<typeof createRequest.mutateAsync>>["push"] | undefined;
    for (const row of toPublish) {
      try { lastPush = (await createRequest.mutateAsync(payload(row.date))).push; done.push(row.date); }
      catch { failed.push(row.date); }
    }
    publishingRef.current = false;
    setPublishing(false);
    const skipped = plan.length - toPublish.length;
    if (done.length === 1 && !failed.length && !skipped) {
      // One ask: say only what is known about the phone alert, as a single ask always has.
      const { tone, text } = announceSummary(`Published for ${fmtDate(done[0])}`, lastPush);
      (tone === "warning" ? toast.warning : toast.success)(text, { duration: 8000 });
      onOpenChange(false); reset();
      return;
    }
    const parts = [`Published ${done.length} ${done.length === 1 ? "ask" : "asks"}`];
    if (skipped) parts.push(`${skipped} skipped`);
    if (failed.length) parts.push(`failed: ${failed.map(fmtDate).join(", ")}`);
    (failed.length ? toast.error : toast.success)(parts.join(" · "), { duration: 10000 });
    if (!failed.length) { onOpenChange(false); reset(); }
    else setDates(failed); // what is left to send, still on the confirm step
  };

  const primary = () => { if (step === "details") void toConfirm(); else void publishAll(); };

  const requestClose = (next: boolean) => {
    if (next) { onOpenChange(true); return; }
    if (publishing) return;                      // never close while asks are going out
    if (dirty && !confirmClose) { setConfirmClose(true); return; }
    setConfirmClose(false); onOpenChange(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); primary(); }
  };

  const reviewLabel = sortedDates.length > 1 ? `Review ${sortedDates.length} asks` : "Review the ask";
  const publishLabel = toPublish.length === 0 ? "Nothing to publish" : `Publish ${toPublish.length} ${toPublish.length === 1 ? "ask" : "asks"}`;

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent
        onKeyDown={onKeyDown}
        // Start on the picked day, not on the first button of the header.
        onOpenAutoFocus={(e) => { e.preventDefault(); document.querySelector<HTMLButtonElement>('[data-day][tabindex="0"]')?.focus(); }}
        className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="space-y-1 border-b px-6 pb-4 pt-5 text-left">
          <DialogTitle>{step === "confirm" ? "Review before publishing" : "New overtime ask"}</DialogTitle>
          <DialogDescription>
            {step === "confirm"
              ? "Each date becomes its own ask, and everyone it applies to is told. Nothing is published until you confirm."
              : "Say when. Everyone it applies to will see it. Whoever says yes is booked, and you get an alert."}
          </DialogDescription>
          <ol className="flex items-center gap-2 pt-2 text-xs text-muted-foreground" aria-label="Steps">
            <StepDot n={1} label="Details" state={step === "details" ? "current" : "done"} />
            <ChevronRight className="h-3 w-3" aria-hidden />
            <StepDot n={2} label="Confirm" state={step === "confirm" ? "current" : "todo"} />
          </ol>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_320px]">
          {/* ---------------- left: the ask ---------------- */}
          {step === "details" ? (
            <div className="grid content-start gap-6 p-6">
              <section aria-labelledby="ot-dates-label" className="grid gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 id="ot-dates-label" className="text-sm font-semibold">Dates</h3>
                  <span className="text-xs text-muted-foreground">Pick one or more. Each date becomes its own ask.</span>
                </div>
                <div className="rounded-xl border p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Previous month"
                      disabled={monthFirst <= isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
                      onClick={() => moveMonth(-1)}><ChevronLeft className="h-4 w-4" /></Button>
                    <span className="text-sm font-semibold" aria-live="polite">
                      {new Date(month.y, month.m, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
                    </span>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Next month"
                      onClick={() => moveMonth(1)}><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground" aria-hidden>
                    {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
                  </div>
                  <div role="group" aria-label="Calendar dates" className="mt-1 grid gap-1" onKeyDown={onGridKey}>
                    {monthWeeks(month.y, month.m).map((week, i) => (
                      <div key={i} className="grid grid-cols-7 gap-1">
                        {week.map((d, j) => {
                          if (!d) return <span key={j} />;
                          const past = d < today, on = sortedDates.includes(d), hol = bankHoliday(d), n = asksPerDay.get(d) ?? 0;
                          const tabbable = d === (focusDay ?? sortedDates[0] ?? tomorrow);
                          return (
                            <button key={d} type="button" data-day={d} disabled={past} aria-pressed={on}
                              tabIndex={tabbable ? 0 : -1} onClick={() => toggleDate(d)}
                              title={[hol, n ? `${n} ask${n === 1 ? "" : "s"} already published` : ""].filter(Boolean).join(" · ") || undefined}
                              aria-label={`${fmtDay(d)}${hol ? `, ${hol}` : ""}${n ? `, ${n} already asked` : ""}`}
                              className={cn(
                                "relative h-10 rounded-lg text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                past ? "cursor-not-allowed text-muted-foreground/40" : "hover:bg-accent",
                                d === today && !on && "ring-1 ring-inset ring-border",
                                hol && !on && "font-semibold text-destructive",
                                on && "bg-primary font-semibold text-primary-foreground hover:bg-primary/90",
                              )}>
                              {Number(d.slice(8))}
                              {n > 0 && <span aria-hidden className={cn("absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full", on ? "bg-primary-foreground" : "bg-warning")} />}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-warning" />Already has an ask</span>
                    <span className="inline-flex items-center gap-1.5"><span className="font-semibold text-destructive">25</span>Bank holiday</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {QUICK.map((q) => (
                    <Button key={q.pick} type="button" size="sm" variant="outline" className="h-8 rounded-full" onClick={() => addQuick(q.pick)}>
                      {q.label}
                    </Button>
                  ))}
                  {sortedDates.length > 0 && (
                    <Button type="button" size="sm" variant="ghost" className="h-8 rounded-full" onClick={() => { setDates([]); setTouched((t) => ({ ...t, dates: true })); }}>
                      Clear
                    </Button>
                  )}
                </div>
                {sortedDates.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label="Picked dates">
                    {sortedDates.map((d) => (
                      <li key={d} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pl-2.5 pr-1 text-xs font-medium text-primary tabular-nums">
                        {fmtDay(d)}
                        <button type="button" aria-label={`Remove ${fmtDate(d)}`} onClick={() => toggleDate(d)}
                          className="rounded-full p-0.5 hover:bg-primary/15"><X className="h-3 w-3" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                {touched.dates && datesError && <p role="alert" className="text-xs font-medium text-destructive">{datesError}</p>}
              </section>

              <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
                <div className="grid gap-1.5">
                  <Label>Overtime length</Label>
                  <div className="inline-grid grid-cols-2 rounded-lg border bg-muted/50 p-1" role="group" aria-label="Overtime length">
                    {OVERTIME_LENGTHS.map((h) => (
                      <button key={h} type="button" aria-pressed={length === h} onClick={() => chooseLength(h)}
                        className={cn("rounded-md px-4 py-1.5 text-sm font-semibold transition-colors",
                          length === h ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                        {h} hours
                      </button>
                    ))}
                  </div>
                </div>
                {/* Same two shift buttons for 8 and 12 hours; only the window changes. */}
                <div className="grid gap-1.5">
                  <Label>Shift ({length} hours)</Label>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Shift">
                    {OVERTIME_SHIFTS.map((sh) => {
                      const Icon = SHIFT_ICON[sh];
                      const win = length === 8 ? SHIFT_HOURS_8[sh] : SHIFT_HOURS[sh];
                      const on = shiftOn(sh);
                      const overnight = win.ends <= win.starts;
                      const look = sh === "Day"
                        ? (on ? "border-shift-day bg-shift-day/10 ring-1 ring-shift-day text-shift-day-strong" : "hover:border-shift-day/60")
                        : (on ? "border-shift-night bg-shift-night/10 ring-1 ring-shift-night text-shift-night-strong" : "hover:border-shift-night/60");
                      return (
                        <button key={sh} type="button" aria-pressed={on}
                          className={cn("flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors", look)}
                          onClick={() => { setStartsAt(win.starts); setEndsAt(win.ends); }}>
                          <span className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="h-4 w-4" aria-hidden /> {sh.toUpperCase()} SHIFT</span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {win.starts}–{win.ends}{overnight && <sup className="ml-0.5">+1</sup>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              {/* The board this lands on is decided by the start time — the same rule the
                  database uses. Said out loud so a 17:00 start is not a surprise. */}
              {target && (
                <p className="-mt-3 text-xs text-muted-foreground" data-testid="ot-target-board">
                  Goes on the <strong className="text-foreground">{target}</strong> board{sortedDates[0] ? ` of ${fmtDate(sortedDates[0])}` : ""}
                  {sortedDates.length > 1 ? ` and ${sortedDates.length - 1} more` : ""} · {hoursBetween(startsAt, endsAt)}.
                  The crew only decides who is asked; you can still add anybody from any crew.
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="ot-n">People needed <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <div className="flex">
                    <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-r-none" aria-label="One fewer"
                      onClick={() => { const v = parsedHeadcount.value; setHeadcount(v && v > 1 ? String(v - 1) : ""); setTouched((t) => ({ ...t, headcount: true })); }}>
                      <Minus className="h-4 w-4" />
                    </Button>
                    <Input id="ot-n" type="number" min={1} max={MAX_OVERTIME_HEADCOUNT} step={1} inputMode="numeric" placeholder="No limit"
                      value={headcount} onChange={(e) => { setHeadcount(e.target.value); setTouched((t) => ({ ...t, headcount: true })); }}
                      aria-invalid={headcountError ? true : undefined} aria-describedby="ot-n-hint ot-n-error"
                      className={cn("rounded-none border-x-0 text-center tabular-nums", headcountError && "border-destructive focus-visible:ring-destructive")} />
                    <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-l-none" aria-label="One more"
                      onClick={() => { const v = parsedHeadcount.value ?? 0; setHeadcount(String(Math.min(MAX_OVERTIME_HEADCOUNT, v + 1))); setTouched((t) => ({ ...t, headcount: true })); }}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  <p id="ot-n-hint" className="text-xs text-muted-foreground">{headcountHint(headcount)}</p>
                  {headcountError && <p id="ot-n-error" role="alert" className="text-xs font-medium text-destructive">{headcountError}</p>}
                </div>
                <div className="grid content-start gap-1.5">
                  <Label>Department</Label>
                  <Select value={department} onValueChange={setDepartment}>
                    <SelectTrigger aria-label="Department"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Everyone</SelectItem>
                      {departments.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid content-start gap-1.5">
                  {/* Who is asked on their phone, by their own crew. Not the shift the
                      overtime is on — that is the time above. */}
                  <Label>Crew asked</Label>
                  <Select value={shiftGroup} onValueChange={setShiftGroup}>
                    <SelectTrigger aria-label="Crew asked"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Every crew</SelectItem>
                      {shiftGroups.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ot-note">Note <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Textarea id="ot-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Line 3, packing. Bring safety boots." />
                <p className="text-xs text-muted-foreground">Sent with the ask to everyone's phone.</p>
              </div>
            </div>
          ) : (
            <div className="grid content-start gap-4 p-6">
              <ul className="divide-y rounded-xl border text-sm" aria-label="Asks to publish">
                {plan.map((r) => (
                  <li key={r.date} className={cn("flex flex-wrap items-center justify-between gap-2 px-4 py-3", r.action === "skip" && "bg-warning/5")}>
                    <span className="tabular-nums">
                      <strong>{fmtDay(r.date)}</strong> · {windowLabel(startsAt, endsAt)} · <ShiftTag shift={target} />
                      {r.holiday && <span className="ml-2 text-xs font-semibold text-destructive">{r.holiday}</span>}
                    </span>
                    <span className="text-xs">
                      {r.action === "publish"
                        ? <span className="inline-flex items-center gap-1 font-medium text-success"><Check className="h-3.5 w-3.5" aria-hidden />Will publish</span>
                        : <span className="font-medium text-warning-strong">{r.reason === "duplicate" ? "Already asked — skipped" : "Already started — skipped"}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {toPublish.length === 0 && (
                <p role="alert" className="text-sm font-medium text-warning-strong">
                  Nothing new to publish: every date already has this ask. Go back and change the date or the shift.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                The people it applies to are told as soon as you publish. Whoever says yes first is booked; you get an alert for each.
              </p>
            </div>
          )}

          {/* ---------------- right: what goes out ---------------- */}
          <aside aria-label="Summary" className="grid content-start gap-4 border-t bg-muted/40 p-5 md:border-l md:border-t-0">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summary</h3>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border bg-background p-3">
                <div className="text-2xl font-bold tabular-nums" data-testid="ot-asks-count">{toPublish.length}</div>
                <div className="text-xs text-muted-foreground">{toPublish.length === 1 ? "ask to publish" : "asks to publish"}</div>
              </div>
              <div className="rounded-lg border bg-background p-3" data-testid="ot-hours-ceiling"
                title={hoursCeiling == null && toPublish.length ? "No number of people, so no ceiling on the hours" : undefined}>
                <div className="text-2xl font-bold tabular-nums">{hoursCeiling != null ? `${hoursCeiling}h` : toPublish.length ? "No limit" : "—"}</div>
                <div className="text-xs text-muted-foreground">
                  {hoursCeiling == null && toPublish.length ? "hours: people not set" : "max. overtime hours"}
                </div>
              </div>
            </div>

            {holidays.length > 0 && (
              <p className="flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                <span>{holidays.length === 1 ? `${fmtDay(holidays[0].date)} is ${holidays[0].holiday}` : `${holidays.length} dates are bank holidays`}. Check the holiday rate before publishing.</span>
              </p>
            )}

            <div className="grid gap-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Per date</h4>
              {plan.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">Pick dates on the calendar.</p>
              ) : (
                <ul className="grid gap-1.5" aria-label="What happens to each date">
                  {plan.map((r) => (
                    <li key={r.date} className={cn("flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs",
                      r.action === "skip" && "border-warning/40 bg-warning/5")}>
                      <span className="font-medium tabular-nums">{fmtDay(r.date)}</span>
                      {!checked && r.action === "publish"
                        ? <span className="inline-flex items-center gap-1 text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" aria-hidden />Checking</span>
                        : r.action === "publish"
                          ? <span className="inline-flex items-center gap-1 font-medium text-success"><Check className="h-3 w-3" aria-hidden />Will publish</span>
                          : <span className="font-medium text-warning-strong">{r.reason === "duplicate" ? "Already asked" : "Already started"}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {checkError && <p className="text-xs text-destructive">{checkError} — the review checks again.</p>}
            </div>

            {/* Tudo o que vai sair, e não só a data: a nota, a crew e as horas também chegam ao telemóvel. */}
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-lg border bg-background p-3 text-xs" aria-label="What goes out">
              <dt className="text-muted-foreground">Hours</dt>
              <dd className="tabular-nums">{windowLabel(startsAt, endsAt)} · {hoursBetween(startsAt, endsAt)}</dd>
              <dt className="text-muted-foreground">People</dt>
              <dd>{parsedHeadcount.value != null ? `${parsedHeadcount.value} per ask (the rest go to reserve)` : "No limit — everyone who says yes"}</dd>
              <dt className="text-muted-foreground">Who is asked</dt>
              <dd>{department === "all" ? "Everyone" : department} · {crewLabel}</dd>
              <dt className="text-muted-foreground">Note</dt>
              <dd className="break-words">{note.trim() ? `“${note.trim()}”` : <span className="text-muted-foreground">—</span>}</dd>
            </dl>
          </aside>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-background px-6 py-3">
          {confirmClose ? (
            <div role="alertdialog" aria-label="Discard this ask?" className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
              <span>Discard this ask? Nothing has been published.</span>
              <span className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirmClose(false)} autoFocus>Keep editing</Button>
                <Button type="button" size="sm" variant="destructive" onClick={() => { setConfirmClose(false); onOpenChange(false); }}>Discard</Button>
              </span>
            </div>
          ) : (
            <>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {step === "confirm" ? "Nothing is published until you confirm." : <><kbd className="rounded border px-1 font-mono">Ctrl</kbd> + <kbd className="rounded border px-1 font-mono">Enter</kbd> to continue</>}
              </span>
              <div className="ml-auto flex gap-2">
                {step === "confirm"
                  ? <Button type="button" variant="outline" onClick={() => setStep("details")} disabled={publishing}>Back</Button>
                  : <Button type="button" variant="ghost" onClick={() => requestClose(false)}>Cancel</Button>}
                <Button type="button" onClick={primary}
                  disabled={publishing || createRequest.isPending || (step === "details" ? !!headcountError || (touched.dates && !!datesError) : toPublish.length === 0)}>
                  {(publishing || createRequest.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {step === "details" ? reviewLabel : publishLabel}
                </Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function StepDot({ n, label, state }: { n: number; label: string; state: "current" | "done" | "todo" }) {
  return (
    <li className={cn("inline-flex items-center gap-1.5", state === "current" && "font-semibold text-foreground")} aria-current={state === "current" ? "step" : undefined}>
      <span className={cn("grid h-5 w-5 place-items-center rounded-full border text-[11px]",
        state === "current" && "border-primary bg-primary text-primary-foreground",
        state === "done" && "border-success bg-success text-white")}>
        {state === "done" ? <Check className="h-3 w-3" aria-hidden /> : n}
      </span>
      {label}
    </li>
  );
}
