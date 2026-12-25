import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, CalendarDays, Check, ChevronLeft, ChevronRight, Info, Loader2, Minus, Plus, StickyNote, X,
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
  ALERT_TITLE, addDays, alertBody, headcountHint, isoDay, monthWeeks, parseDay, parseHeadcount, planAskDates, plannedHoursCeiling, quickDates,
  firstFreeDay, startDays,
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
  /** Review is reading the dates; a second press must not start another read. */
  const [reviewing, setReviewing] = useState(false);
  const reviewingRef = useRef(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [seenDefault, setSeenDefault] = useState<string | null>(null);
  const [initial, setInitial] = useState("");

  /** Asks already on the picked dates: read live, so the summary says what will be skipped. */
  const [existing, setExisting] = useState<{ key: string; rows: OvertimeRequest[] } | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  /** The free day found after opening, waiting to be used; and the day it moved to, to say so. */
  const [found, setFound] = useState<string | null>(null);
  const [movedTo, setMovedTo] = useState<string | null>(null);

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
    // A check from the last time the dialog was open is not current: read again.
    setExisting(null); setCheckError(null); setFound(null); setMovedTo(null);
    const d = parseDay(first); setMonth({ y: d.getFullYear(), m: d.getMonth() });
    setInitial(JSON.stringify({ ...next, dates: [...next.dates].sort() }));
  }
  if (!open && seenDefault !== null) setSeenDefault(null);

  // The free day replaces tomorrow only while the form is untouched: once the supervisor has
  // changed anything or pressed Review, a date must not move under them.
  if (found) {
    setFound(null);
    if (open && step === "details" && !reviewing && !touched.dates && snapshot() === initial) {
      setDates([found]); setMovedTo(found);
      setInitial(JSON.stringify({ ...JSON.parse(initial), dates: [found] }));
      const d = parseDay(found); setMonth({ y: d.getFullYear(), m: d.getMonth() });
    }
  }

  // A day pressed on the calendar, or an ask being copied, keeps its own date.
  const findDay = open && !defaultDate && !copyFrom;
  useEffect(() => {
    if (!findDay) return;
    let live = true;
    const win = SHIFT_HOURS[defaultShift];
    asksOnDates(startDays(tomorrow))
      .then((rows) => {
        const free = firstFreeDay({ from: tomorrow, startsAt: win.starts, endsAt: win.ends, department: null, existing: rows, now: new Date(), duplicateOf });
        if (live && free && free !== tomorrow) setFound(free);
      })
      .catch(() => { /* stays on tomorrow; the check of the picked day says what failed */ });
    return () => { live = false; };
  }, [findDay, defaultShift, tomorrow]);

  // Opening puts the focus on the picked day; it follows when that day moves.
  useEffect(() => {
    if (!movedTo) return;
    const at = document.activeElement as HTMLElement | null;
    // In another month the old day's button is gone, and the focus fell back to the dialog.
    if (!at || at === document.body || at.dataset.day || at.getAttribute("role") === "dialog") document.querySelector<HTMLButtonElement>(`[data-day="${movedTo}"]`)?.focus();
  }, [movedTo]);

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

  // One day in the visible month takes Tab, so the calendar is always reachable by keyboard.
  const weeks = useMemo(() => monthWeeks(month.y, month.m), [month.y, month.m]);
  const visibleDays = weeks.flat().filter((d): d is string => !!d && d >= today);
  const wanted = focusDay ?? sortedDates[0] ?? tomorrow;
  const tabbableDay = visibleDays.includes(wanted) ? wanted : visibleDays[0];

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
  const nothingNew = plan.every((r) => r.reason === "started") ? "This shift has already begun. Pick another day, or switch shift."
    : plan.some((r) => r.reason === "started") ? "Every picked day already has this shift, or it has already begun. Pick another day, or switch shift."
    : "Every picked day already has this shift. Pick another day, or switch shift.";
  const planByDate = new Map(plan.map((r) => [r.date, r]));
  const holidays = toPublish.filter((r) => r.holiday);
  const hoursCeiling = plannedHoursCeiling(toPublish.length, parsedHeadcount.value, startsAt, endsAt);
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
    if (reviewingRef.current) return;
    setTouched({ headcount: true, dates: true });
    if (datesError) return;
    if (parsedHeadcount.error) { document.getElementById("ot-n")?.focus(); return; }
    if (startsAt === endsAt) { toast.error("Start and end cannot be the same time."); return; }
    reviewingRef.current = true; setReviewing(true);
    try {
      // Fresh: an ask somebody else published a minute ago is skipped, not doubled.
      const rows = await asksOnDates(sortedDates);
      setExisting({ key: datesKey, rows }); setCheckError(null);
      setStep("confirm");
    } catch (e) {
      toast.error((e as Error).message || "Could not check the dates");
    } finally {
      reviewingRef.current = false; setReviewing(false);
    }
  };

  const reset = () => { setNote(""); setDates([tomorrow]); setStep("details"); setInitial(""); };

  /**
   * One ask per date, one after another, skipping duplicates and started windows. Each is
   * its own write with its own announcement — the same path a single ask takes — so a
   * failure part-way says which dates went out and which did not.
   */
  const publishAll = async () => {
    // `checked`: never write on a plan whose dates have not been read (e.g. what is left after a failure).
    if (!open || step !== "confirm" || !checked || confirmClose || publishingRef.current || toPublish.length === 0) return;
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

  const requestClose = (next: boolean) => {
    if (next) { onOpenChange(true); return; }
    if (publishing) return;                      // never close while asks are going out
    if (confirmClose) return;                    // the question is on screen: its buttons decide
    if (dirty) { setConfirmClose(true); return; }
    onOpenChange(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // The shortcut only reaches Confirm. Publishing tells the whole factory, so it takes the
    // Publish button: a held or repeated Ctrl+Enter used to go straight through both steps.
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!e.repeat && open && step === "details" && !confirmClose) void toConfirm();
    }
  };

  const reviewLabel = sortedDates.length > 1 ? `Review ${sortedDates.length} days` : "Review the ask";
  const publishLabel = toPublish.length === 0 ? "Nothing to publish" : `Publish ${toPublish.length} ${toPublish.length === 1 ? "ask" : "asks"}`;

  // Only a day that will really be published gets a preview: a skipped day sends nothing.
  const firstOut = toPublish[0]?.date ?? null;
  const alertText = firstOut
    ? alertBody({ date: firstOut, startsAt, endsAt, department: department === "all" ? null : department, headcount: parsedHeadcount.value })
    : null;
  const whoIsTold = `${department === "all" ? "Every department" : department}, ${shiftGroup === "all" ? "every crew" : `${shiftGroup} crew`}`;
  const peopleLine = parsedHeadcount.value != null ? `First ${parsedHeadcount.value} who say yes, the rest in reserve` : "Everyone who says yes";

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent
        onKeyDown={onKeyDown}
        // Start on the picked day, not on the first button of the header.
        onOpenAutoFocus={(e) => { e.preventDefault(); document.querySelector<HTMLButtonElement>('[data-day][tabindex="0"]')?.focus(); }}
        className="flex max-h-[94vh] w-[calc(100vw-1.5rem)] max-w-6xl flex-col gap-0 overflow-hidden rounded-xl p-0 shadow-2xl">
        {/* ---------------- header ---------------- */}
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-x-8 gap-y-2 space-y-0 border-b px-6 py-4 pr-14 text-left">
          <div className="min-w-0">
            <DialogTitle className="text-lg font-semibold tracking-tight">{step === "confirm" ? "Review before publishing" : "New overtime ask"}</DialogTitle>
            <DialogDescription className="mt-0.5 text-sm">
              {step === "confirm" ? "Nothing is published until you press Publish." : "Whoever says yes is booked, and you get an alert."}
            </DialogDescription>
          </div>
          <ol className="flex items-center" aria-label="Steps">
            <StepDot n={1} label="Details" state={step === "details" ? "current" : "done"} />
            <li aria-hidden className={cn("mx-2 h-px w-8", step === "confirm" ? "bg-primary" : "bg-border")} />
            <StepDot n={2} label="Confirm" state={step === "confirm" ? "current" : "todo"} />
          </ol>
        </DialogHeader>

        {/* ---------------- body ----------------
            ≥1024 px: three columns (days · shift and fields · summary), each scrolling on its own.
            768–1023 px: days and fields side by side, the summary below; the body scrolls.
            <768 px: one column; the body scrolls. The footer never scrolls away. */}
        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
          {step === "details" ? (
            <div className="grid content-start gap-6 p-5 md:grid-cols-[272px_minmax(0,1fr)] md:p-6 lg:overflow-y-auto">
              {/* -------- column 1: days -------- */}
              <section aria-labelledby="ot-dates-label" className="grid content-start gap-3">
                <div className="flex items-baseline justify-between">
                  <h3 id="ot-dates-label" className="text-sm font-medium">Days</h3>
                  <span className="text-xs text-muted-foreground" aria-live="polite">
                    {sortedDates.length === 0 ? "None picked" : `${sortedDates.length} picked`}
                  </span>
                </div>
                <div className="rounded-lg border bg-card p-3 shadow-sm">
                  <div className="mb-2 flex items-center justify-between">
                    <Button type="button" variant="outline" size="icon" className="h-7 w-7" aria-label="Previous month"
                      disabled={monthFirst <= isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
                      onClick={() => moveMonth(-1)}><ChevronLeft className="h-4 w-4" /></Button>
                    <span className="text-sm font-semibold" aria-live="polite">
                      {new Date(month.y, month.m, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
                    </span>
                    <Button type="button" variant="outline" size="icon" className="h-7 w-7" aria-label="Next month"
                      onClick={() => moveMonth(1)}><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                  <div className="grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground" aria-hidden>
                    {WEEKDAYS.map((w) => <span key={w} className="pb-1">{w.slice(0, 2)}</span>)}
                  </div>
                  <div role="group" aria-label="Calendar dates" className="grid gap-1" onKeyDown={onGridKey}>
                    {weeks.map((week, i) => (
                      <div key={i} className="grid grid-cols-7 gap-1">
                        {week.map((d, j) => {
                          if (!d) return <span key={j} />;
                          const past = d < today, on = sortedDates.includes(d), hol = bankHoliday(d), n = asksPerDay.get(d) ?? 0;
                          // The calendar shows the outcome where the click was: a picked day that will be
                          // skipped (already published, or its window has begun) is amber, not solid blue.
                          const skip = on && checked && planByDate.get(d)?.action === "skip";
                          const tabbable = d === tabbableDay;
                          return (
                            <button key={d} type="button" data-day={d} disabled={past} aria-pressed={on}
                              tabIndex={tabbable ? 0 : -1} onClick={() => toggleDate(d)}
                              title={[hol, n && !past ? `${n} overtime ${n === 1 ? "ask" : "asks"} already on this day` : ""].filter(Boolean).join(" · ") || undefined}
                              aria-label={`${fmtDay(d)}${hol ? `, ${hol}` : ""}${n ? `, ${n} overtime ${n === 1 ? "ask" : "asks"} on this day` : ""}${skip ? ", will be skipped" : ""}`}
                              className={cn(
                                "relative h-8 rounded-md text-[13px] tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                                past && "cursor-not-allowed text-muted-foreground/40",
                                !past && !on && "text-foreground hover:bg-accent",
                                d === today && !on && "font-semibold ring-1 ring-inset ring-primary/40",
                                hol && !on && !past && "font-semibold text-destructive",
                                on && !skip && "bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary/90",
                                skip && "bg-warning/10 font-semibold text-warning-strong ring-[1.5px] ring-inset ring-warning hover:bg-warning/20",
                              )}>
                              {Number(d.slice(8))}
                              {/* Past days carry no marks: nothing can be asked for them. */}
                              {n > 0 && !past && (
                                <span aria-hidden className={cn("absolute bottom-[3px] left-1/2 h-1 w-1 -translate-x-1/2 rounded-full",
                                  on && !skip ? "bg-primary-foreground" : skip ? "bg-warning" : "bg-primary/60")} />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
                {/* The legend draws each state the way the calendar draws it. */}
                <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground" aria-label="Calendar key">
                  <li className="flex items-center gap-2"><span aria-hidden className="h-4 w-5 rounded bg-primary" />Picked</li>
                  <li className="flex items-center gap-2"><span aria-hidden className="h-4 w-5 rounded bg-warning/10 ring-[1.5px] ring-inset ring-warning" />Will be skipped</li>
                  <li className="flex items-center gap-2"><span aria-hidden className="grid h-4 w-5 place-items-end justify-center rounded border pb-px"><span className="h-1 w-1 rounded-full bg-primary/60" /></span>Has overtime</li>
                  <li className="flex items-center gap-2"><span aria-hidden className="grid h-4 w-5 place-items-center rounded border text-[10px] font-semibold text-destructive">25</span>Bank holiday</li>
                </ul>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick picks">
                  {QUICK.map((q) => (
                    <Button key={q.pick} type="button" size="sm" variant="outline" className="h-7 rounded-full px-3 text-xs font-normal" onClick={() => addQuick(q.pick)}>
                      {q.label}
                    </Button>
                  ))}
                  {sortedDates.length > 0 && (
                    <Button type="button" size="sm" variant="ghost" className="h-7 rounded-full px-3 text-xs font-normal text-muted-foreground" onClick={() => { setDates([]); setTouched((t) => ({ ...t, dates: true })); }}>
                      Clear
                    </Button>
                  )}
                </div>
                {movedTo && datesKey === movedTo && (
                  <p className="text-xs text-muted-foreground" data-testid="ot-moved-day">
                    Opened on {fmtDay(movedTo)}: the days before it already have the {defaultShift} shift.
                  </p>
                )}
                {touched.dates && datesError && <p role="alert" className="text-xs font-medium text-destructive">{datesError}</p>}
              </section>

              {/* -------- column 2: the shift, who, and the note -------- */}
              <section aria-label="Shift and people" className="grid content-start gap-5">
                <div className="grid gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <Label className="text-sm font-medium">Shift</Label>
                    <div className="inline-flex h-8 items-center rounded-md border bg-muted/60 p-0.5" role="group" aria-label="Overtime length">
                      {OVERTIME_LENGTHS.map((h) => (
                        <button key={h} type="button" aria-pressed={length === h} onClick={() => chooseLength(h)}
                          className={cn("h-full rounded px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            length === h ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                          {h} hours
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Same two shift cards for 8 and 12 hours; only the window changes. */}
                  <div className="grid grid-cols-2 gap-3" role="group" aria-label="Shift">
                    {OVERTIME_SHIFTS.map((sh) => {
                      const Icon = SHIFT_ICON[sh];
                      const win = length === 8 ? SHIFT_HOURS_8[sh] : SHIFT_HOURS[sh];
                      const on = shiftOn(sh);
                      const overnight = win.ends <= win.starts;
                      return (
                        <button key={sh} type="button" aria-pressed={on}
                          className={cn(
                            "relative flex items-center gap-3 rounded-lg border bg-card p-3 text-left transition-[border-color,box-shadow,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                            on ? "border-primary bg-primary/[0.04] shadow-sm ring-1 ring-primary" : "hover:border-foreground/25 hover:bg-accent/40",
                          )}
                          onClick={() => { setStartsAt(win.starts); setEndsAt(win.ends); }}>
                          <span aria-hidden className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-md",
                            sh === "Day" ? "bg-shift-day/10 text-shift-day-strong" : "bg-shift-night/10 text-shift-night-strong")}>
                            <Icon className="h-[18px] w-[18px]" />
                          </span>
                          <span className="grid min-w-0">
                            <span className="text-sm font-semibold">{sh} shift</span>
                            <span className="text-xs tabular-nums text-muted-foreground">{win.starts}–{win.ends}{overnight && <span className="ml-1 text-[10px]">next day</span>}</span>
                          </span>
                          <span aria-hidden className={cn("absolute right-2.5 top-2.5 grid h-4 w-4 place-items-center rounded-full border transition-colors",
                            on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background")}>
                            {on && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {/* The board this lands on is decided by the start time — the same rule the
                      database uses. Said out loud so a 17:00 start is not a surprise. */}
                  {target && (
                    <p className="text-xs text-muted-foreground" data-testid="ot-target-board">
                      Lands on the <span className="font-medium text-foreground">{target}</span> board{sortedDates[0] ? ` of ${fmtDate(sortedDates[0])}` : ""}
                      {sortedDates.length > 1 ? ` and ${sortedDates.length - 1} more` : ""}, {hoursBetween(startsAt, endsAt)} each.
                    </p>
                  )}
                </div>

                <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
                  <div className="grid content-start gap-1.5 sm:col-span-2">
                    <div className="flex items-baseline justify-between">
                      <Label htmlFor="ot-n" className="text-sm font-medium">People needed</Label>
                      <span className="text-xs text-muted-foreground">Optional</span>
                    </div>
                    <div className="flex h-10 w-full max-w-[200px] overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1"
                      data-invalid={headcountError ? "" : undefined}>
                      <button type="button" aria-label="One fewer" className="grid w-10 shrink-0 place-items-center border-r text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                        disabled={!parsedHeadcount.value}
                        onClick={() => { const v = parsedHeadcount.value; setHeadcount(v && v > 1 ? String(v - 1) : ""); setTouched((t) => ({ ...t, headcount: true })); }}>
                        <Minus className="h-4 w-4" />
                      </button>
                      <Input id="ot-n" type="number" min={1} max={MAX_OVERTIME_HEADCOUNT} step={1} inputMode="numeric" placeholder="No limit"
                        value={headcount} onChange={(e) => { setHeadcount(e.target.value); setTouched((t) => ({ ...t, headcount: true })); }}
                        aria-invalid={headcountError ? true : undefined} aria-describedby="ot-n-hint ot-n-error"
                        className={cn("h-full rounded-none border-0 text-center tabular-nums shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                          headcountError && "bg-destructive/5 text-destructive")} />
                      <button type="button" aria-label="One more" className="grid w-10 shrink-0 place-items-center border-l text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                        disabled={!!parsedHeadcount.error || (parsedHeadcount.value ?? 0) >= MAX_OVERTIME_HEADCOUNT}
                        onClick={() => { const v = parsedHeadcount.value ?? 0; setHeadcount(String(Math.min(MAX_OVERTIME_HEADCOUNT, v + 1))); setTouched((t) => ({ ...t, headcount: true })); }}>
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    <p id="ot-n-hint" className="text-xs text-muted-foreground">{headcountHint(headcount)}</p>
                    {headcountError && <p id="ot-n-error" role="alert" className="text-xs font-medium text-destructive">{headcountError}</p>}
                  </div>
                  <div className="grid content-start gap-1.5">
                    <Label className="text-sm font-medium">Department</Label>
                    <Select value={department} onValueChange={setDepartment}>
                      <SelectTrigger aria-label="Department" className="h-10"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Everyone</SelectItem>
                        {departments.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid content-start gap-1.5">
                    {/* Who is asked on their phone, by their own crew. Not the shift the
                        overtime is on — that is the time above. */}
                    <Label className="text-sm font-medium">Crew asked</Label>
                    <Select value={shiftGroup} onValueChange={setShiftGroup}>
                      <SelectTrigger aria-label="Crew asked" className="h-10"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Every crew</SelectItem>
                        {shiftGroups.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="-mt-3 text-xs text-muted-foreground sm:col-span-2">The crew only decides who is told. You can still book anybody from any crew.</p>
                </div>

                <div className="grid gap-1.5">
                  <div className="flex items-baseline justify-between">
                    <Label htmlFor="ot-note" className="text-sm font-medium">Note</Label>
                    <span className="text-xs text-muted-foreground">Optional</span>
                  </div>
                  <Textarea id="ot-note" rows={2} className="min-h-[64px] resize-y bg-background leading-relaxed" value={note}
                    onChange={(e) => setNote(e.target.value)} placeholder="e.g. Line 3, packing. Bring safety boots." aria-describedby="ot-note-hint" />
                  <p id="ot-note-hint" className="text-xs text-muted-foreground">Shown on the ask in My Overtime. It is not part of the phone alert.</p>
                </div>
              </section>
            </div>
          ) : (
            <div className="grid content-start gap-5 p-5 md:p-6 lg:overflow-y-auto">
              <ul className="divide-y overflow-hidden rounded-lg border bg-card text-sm shadow-sm" aria-label="Asks to publish">
                {plan.map((r) => (
                  <li key={r.date} className={cn("flex flex-wrap items-center justify-between gap-2 px-4 py-3", r.action === "skip" && "bg-muted/40 text-muted-foreground")}>
                    <span className="flex flex-wrap items-center gap-2.5 tabular-nums">
                      <strong className={cn("font-semibold", r.action === "skip" ? "font-medium line-through decoration-warning/70" : "text-foreground")}>{fmtDay(r.date)}</strong>
                      <span className="text-muted-foreground">{windowLabel(startsAt, endsAt)}</span>
                      <ShiftTag shift={target} />
                      {r.holiday && <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive">{r.holiday}</span>}
                    </span>
                    <StatusChip row={r} long />
                  </li>
                ))}
              </ul>
              {toPublish.length === 0 && (
                <p role="alert" className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm text-warning-strong">
                  Every picked day already has this ask, or its window has begun. Go back and change the days or the shift.
                </p>
              )}
              {toPublish.length > 0 && (
                <section aria-labelledby="ot-after" className="grid gap-3">
                  <h3 id="ot-after" className="text-sm font-medium">When you press Publish</h3>
                  <ol className="grid gap-3 sm:grid-cols-3">
                    {[
                      { t: "They are told", d: `${whoIsTold} get the alert on their phone and bell.` },
                      { t: "Yes books them", d: parsedHeadcount.value != null ? `The first ${parsedHeadcount.value} to say yes on each day are booked. Anyone after waits in reserve.` : "Everyone who says yes is booked. There is no limit." },
                      { t: "You hear back", d: "You get an alert for each yes, and the ask shows who is in on the Overtime screen." },
                    ].map((x, i) => (
                      <li key={x.t} className="rounded-lg border bg-card p-3.5 shadow-sm">
                        <span className="mb-2 grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
                        <p className="text-sm font-semibold">{x.t}</p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{x.d}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          )}

          {/* ---------------- column 3: what goes out ---------------- */}
          <aside aria-label="What goes out"
            className="grid min-w-0 content-start gap-5 border-t bg-muted/30 p-5 md:grid-cols-2 md:gap-x-6 md:p-6 lg:grid-cols-1 lg:overflow-y-auto lg:border-l lg:border-t-0 [&>*]:min-w-0">
            {/* The headline says the outcome in one sentence; the figures sit inside it. */}
            <div aria-live="polite" className="md:col-span-2 lg:col-span-1">
              {toPublish.length > 0 ? (
                <>
                  <h3 className="text-base font-semibold tracking-tight">
                    Publishing <span data-testid="ot-asks-count" className="tabular-nums">{toPublish.length}</span> {toPublish.length === 1 ? "ask" : "asks"}
                  </h3>
                  <p className="mt-0.5 text-sm text-muted-foreground" data-testid="ot-hours-ceiling">
                    {hoursCeiling != null
                      ? <>Up to <span className="font-semibold text-foreground tabular-nums">{hoursCeiling}h</span> of overtime if every place is filled.</>
                      : "No limit on people, so no limit on hours."}
                  </p>
                </>
              ) : (
                <div className="flex gap-3">
                  <span aria-hidden className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full",
                    plan.length === 0 ? "bg-muted text-muted-foreground" : "bg-warning/10 text-warning-strong")}>
                    {plan.length === 0 ? <CalendarDays className="h-4 w-4" /> : <Info className="h-4 w-4" />}
                  </span>
                  <div>
                    <h3 className="text-base font-semibold tracking-tight">{plan.length === 0 ? "Nothing picked yet" : "Nothing new to publish"}</h3>
                    <p className="mt-0.5 text-sm text-muted-foreground" data-testid="ot-hours-ceiling">
                      {plan.length === 0 ? "Pick one or more days on the calendar." : nothingNew}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {holidays.length > 0 && (
              <p className="flex gap-2 rounded-md border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs leading-relaxed text-destructive md:col-span-2 lg:col-span-1">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{holidays.length === 1 ? `${fmtDay(holidays[0].date)} is ${holidays[0].holiday}.` : `${holidays.length} of these days are bank holidays.`} Check the holiday pay rate before publishing.</span>
              </p>
            )}

            {/* On Confirm the dates are the main list on the left; not repeated here. */}
            {step === "details" && plan.length > 0 && (
              <ul className="grid grid-cols-[minmax(0,1fr)] divide-y rounded-lg border bg-card shadow-sm" aria-label="What happens to each date">
                {plan.map((r) => (
                  <li key={r.date} className="flex items-center gap-2 py-2 pl-3 pr-1.5 text-sm">
                    <span className="min-w-0 flex-1 font-medium tabular-nums">{fmtDay(r.date)}</span>
                    {checkError && r.action === "publish"
                      ? <span className="text-xs text-muted-foreground">Not checked yet</span>
                      : !checked && r.action === "publish"
                        ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" aria-hidden />Checking</span>
                        : <StatusChip row={r} />}
                    <button type="button" onClick={() => toggleDate(r.date)} aria-label={`Remove ${fmtDate(r.date)}`}
                      className="rounded p-1 text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {checkError && <p className="text-xs text-destructive md:col-span-2 lg:col-span-1">Could not check these days ({checkError}). Review checks them again.</p>}

            {/* The alert itself, as the database writes it — not a description of it. */}
            {alertText && (
              <figure className="grid gap-2" aria-label="Phone alert preview">
                <figcaption className="flex items-baseline justify-between text-xs">
                  <span className="font-medium text-foreground">Phone alert</span>
                  <span className="text-muted-foreground">{toPublish.length > 1 ? `one per day, ${toPublish.length} in all` : "as people receive it"}</span>
                </figcaption>
                <div className="rounded-[20px] bg-slate-800 px-2.5 pb-3 pt-2 shadow-inner dark:bg-slate-950">
                  <div aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/25" />
                  <div className="rounded-2xl bg-white/[0.93] p-3 text-slate-900 shadow-md backdrop-blur">
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <img src="/apple-touch-icon.png" alt="" className="h-4 w-4 rounded-[4px]" />
                      <span className="text-[11px] font-medium text-slate-500">AN PMSYSTEM</span>
                      <span className="ml-auto text-[11px] text-slate-500">now</span>
                    </div>
                    <p className="text-[13px] font-semibold leading-tight">{ALERT_TITLE}</p>
                    <p className="mt-0.5 text-[13px] leading-snug text-slate-700" data-testid="ot-alert-body">{alertText}</p>
                  </div>
                </div>
              </figure>
            )}

            <dl className="grid gap-3 text-sm">
              <div className="grid gap-0.5"><dt className="text-xs text-muted-foreground">People</dt><dd>{peopleLine}</dd></div>
              <div className="grid gap-0.5"><dt className="text-xs text-muted-foreground">Who is told</dt><dd>{whoIsTold}</dd></div>
            </dl>

            {/* The note is internal to the ask; kept apart so nobody thinks it goes in the alert. */}
            <div className="grid gap-1.5 rounded-lg border border-dashed bg-background/60 p-3" aria-label="Internal note">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <StickyNote className="h-3.5 w-3.5" aria-hidden /> Note on the ask, not in the alert
              </p>
              <p className="break-words text-sm">{note.trim() ? `“${note.trim()}”` : <span className="text-muted-foreground">No note</span>}</p>
            </div>
          </aside>
        </div>

        {/* ---------------- footer ---------------- */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-background px-6 py-3.5">
          {confirmClose ? (
            <div role="alertdialog" aria-label="Discard this ask?" className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm">
              <span>Discard this ask? Nothing has been published.</span>
              <span className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirmClose(false)} autoFocus>Keep editing</Button>
                <Button type="button" size="sm" variant="destructive" onClick={() => { setConfirmClose(false); onOpenChange(false); }}>Discard</Button>
              </span>
            </div>
          ) : (
            <>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {step === "confirm" ? "Each day is published as its own ask." : <>Press <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px]">Ctrl</kbd> <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px]">Enter</kbd> to continue</>}
              </span>
              <div className="ml-auto flex gap-2">
                {step === "confirm"
                  ? <Button type="button" variant="outline" className="h-10 px-4" onClick={() => setStep("details")} disabled={publishing}>Back</Button>
                  : <Button type="button" variant="ghost" className="h-10 px-4 text-muted-foreground" onClick={() => requestClose(false)}>Cancel</Button>}
                {/* Two buttons, not one that changes: a held Enter on Review must not land on Publish. */}
                {step === "details" ? (
                  <Button key="review" type="button" onClick={() => void toConfirm()} className="h-10 min-w-[10rem] px-5 font-semibold shadow-sm"
                    disabled={reviewing || !!headcountError || (touched.dates && !!datesError)}>
                    {reviewing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {reviewLabel}
                  </Button>
                ) : (
                  <Button key="publish" type="button" onClick={() => void publishAll()} className="h-10 min-w-[10rem] px-5 font-semibold shadow-sm"
                    disabled={publishing || createRequest.isPending || !checked || toPublish.length === 0}>
                    {(publishing || createRequest.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {publishLabel}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What happens to one picked day: compact in the summary, spelled out on Confirm. */
function StatusChip({ row, long = false }: { row: PlanRow; long?: boolean }) {
  if (row.action === "publish") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
        <Check className="h-3 w-3" aria-hidden />Will publish
      </span>
    );
  }
  const label = row.reason === "duplicate" ? (long ? "Already published, skipped" : "Already published") : (long ? "Already begun, skipped" : "Already begun");
  return (
    <span className="inline-flex items-center rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning-strong" title="Skipped">
      {label}
    </span>
  );
}

function StepDot({ n, label, state }: { n: number; label: string; state: "current" | "done" | "todo" }) {
  return (
    <li className={cn("inline-flex items-center gap-2 text-xs",
      state === "todo" ? "text-muted-foreground" : "font-medium text-foreground")} aria-current={state === "current" ? "step" : undefined}>
      <span className={cn("grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold transition-colors",
        state === "current" && "bg-primary text-primary-foreground shadow-sm",
        state === "done" && "bg-primary/10 text-primary",
        state === "todo" && "border bg-background")}>
        {state === "done" ? <Check className="h-3.5 w-3.5" aria-hidden /> : n}
      </span>
      {label}
    </li>
  );
}
