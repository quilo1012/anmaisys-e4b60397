import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { UserMinus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { LATE_EARLY_REASON_MAX, type AllocStatus, type HeadcountArea } from "@/hooks/useHeadcount";
import { describeSchedule, type ShiftPattern } from "@/hooks/useWorkforce";
import { partDay } from "@/lib/partDay";

/** The shifts a board can be, which is what `daily_allocations.shift` accepts. */
const BOARD_SHIFTS = ["Day", "Night", "Weekend"] as const;

/**
 * An hour into the shift, which is the time to offer somebody ticking "arrived late".
 *
 * A hard-coded default cannot serve both boards: 09:00 is a sensible late start on a
 * 06:00 day and a nonsense one on a night that begins at six in the evening. The rota
 * knows, so it answers. 09:00 only when there is no rota to ask.
 */
function anHourIn(startsAt: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec((startsAt ?? "").trim());
  if (!m) return "09:00";
  return `${String((Number(m[1]) + 1) % 24).padStart(2, "0")}:${m[2]}`;
}

/**
 * The reasons a supervisor reaches for most, offered as they type. Anything else can be
 * written in full: these only save thumbs on a phone held on the line.
 */
export const LATE_EARLY_REASONS = [
  "Doctor / hospital appointment",
  "Felt unwell",
  "Family emergency",
  "Childcare",
  "Transport / traffic",
  "Overslept",
  "Agreed with supervisor",
  "Sent home — no work on the line",
] as const;

/**
 * Why they came in late or went home early (BLOCO 139).
 *
 * Saved when the box is left or Enter is pressed, not on every key: each save is a write,
 * and a supervisor typing "doctor's appointment" on a phone is twenty of them otherwise.
 * Kept in the box while typing, and put back to what the board holds when the board
 * changes underneath (another supervisor, a refresh).
 */
function ReasonField({ id, label, value, disabled, onSave }: {
  id: string; label: string; value: string | null; disabled: boolean;
  onSave: (v: string | null) => void;
}) {
  const [text, setText] = useState(value ?? "");
  // What was last sent, so Enter followed by leaving the box is one save, not two: the
  // board has not refetched yet when the blur arrives, so `value` still holds the old text.
  const sent = useRef<string | null>(value ?? null);
  useEffect(() => { sent.current = value ?? null; setText(value ?? ""); }, [value]);
  const listId = useId();
  const commit = () => {
    const next = text.trim() || null;
    if (next === sent.current) return;
    sent.current = next;
    onSave(next);
  };
  return (
    <div className="mt-1.5 pl-7">
      <Label htmlFor={id} className="text-2xs text-muted-foreground">{label}</Label>
      <Input
        id={id}
        value={text}
        disabled={disabled}
        maxLength={LATE_EARLY_REASON_MAX}
        list={listId}
        placeholder="Why? e.g. doctor's appointment"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); (e.target as HTMLInputElement).blur(); } }}
        className="mt-1 h-8 text-xs"
      />
      <datalist id={listId}>
        {LATE_EARLY_REASONS.map((r) => <option key={r} value={r} />)}
      </datalist>
    </div>
  );
}

const STATUS: { value: AllocStatus; label: string; hint: string; cls: string }[] = [
  { value: "assigned", label: "In", hint: "Working their normal day", cls: "border-success/40 bg-success/10 text-success-strong" },
  { value: "overtime", label: "Overtime", hint: "Working, and the day counts as overtime", cls: "border-primary/40 bg-primary/10 text-primary" },
  { value: "sick", label: "Sickness", hint: "Off ill", cls: "border-destructive/40 bg-destructive/10 text-destructive-strong" },
  { value: "unpaid", label: "Unpaid", hint: "Away, and not paid for the day", cls: "border-warning/40 bg-warning/10 text-warning-strong" },
  { value: "holiday", label: "Holiday", hint: "Booked leave", cls: "border-primary/40 bg-primary/10 text-primary" },
];

/**
 * One person, on one day.
 *
 * Two kinds of fact live here and the dialog keeps them apart, because they do not
 * undo the same way. The status and the area are about *this day* — change them and
 * only this day moves. The shift is about the person: changing it moves every day
 * still ahead of them and is the thing somebody means by "he moved to nights".
 */
export function PersonDayDialog({
  open, onOpenChange, name, fullName, shiftGroup, status, areaId, areas, canManage, isLeader, halfDay, onSetHalfDay,
  holidayPortion = 0.5, onSetHolidayPortion,
  leftEarlyAt, onSetLeftEarlyAt,
  arrivedLateAt, onSetArrivedLateAt,
  arrivedLateReason = null, onSetArrivedLateReason,
  leftEarlyReason = null, onSetLeftEarlyReason,
  bookedEnd = null,
  patterns, patternId,
  onSetStatus, onSetArea, onSetShift, onSetPattern, onSetLeader, onRemove,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  name: string;
  /** The other spelling of the same person — the sheet's — shown small under the title. */
  fullName?: string;
  shiftGroup: string | null;
  /** Null when they are on the roster but not placed on the day. */
  status: AllocStatus | null;
  areaId: string | null;
  areas: HeadcountArea[];
  canManage: boolean;
  onSetStatus: (s: AllocStatus) => void;
  /** Half a day: worked the morning, off the afternoon, or the other way round. */
  halfDay: boolean;
  onSetHalfDay: (v: boolean) => void;
  /** How much of a part day is holiday, 0.5 or 0.75. Only read when `halfDay` is on. */
  holidayPortion?: number;
  /** Switches a part day between a half and three quarters of holiday. */
  onSetHolidayPortion?: (portion: number) => void;
  /** `"HH:MM"` if they came in and went home early, null if they worked the shift out. */
  leftEarlyAt: string | null;
  onSetLeftEarlyAt: (v: string | null) => void;
  /** `"HH:MM"` if they came in after the shift started, null if they were in on time. */
  arrivedLateAt: string | null;
  onSetArrivedLateAt: (v: string | null) => void;
  /** Why they came in late. Absent from a board read before BLOCO 139. */
  arrivedLateReason?: string | null;
  /** Saves the reason. Without it the box is not offered. */
  onSetArrivedLateReason?: (v: string | null) => void;
  /** Why they went home early. */
  leftEarlyReason?: string | null;
  onSetLeftEarlyReason?: (v: string | null) => void;
  /** "HH:MM" the booked hours end (the ask's end on an overtime row). Lets a time after it read as a stay-late. */
  bookedEnd?: string | null;
  onSetArea: (areaId: string) => void;
  onSetShift: (shiftGroup: string) => void;
  onSetPattern: (patternId: string | null) => void;
  onSetLeader: (leader: boolean) => void;
  patterns: ShiftPattern[];
  patternId: string | null;
  onRemove: () => void;
  isLeader: boolean;
}) {
  const areaName = areaId ? areas.find((a) => a.id === areaId)?.name ?? null : null;

  // Null when the person has no rota: without one there is no shift length to measure
  // the shortfall against, and "0h unpaid" would be worse than saying nothing.
  const rota = patternId ? patterns.find((p) => p.id === patternId) : null;
  // One reading for both ends of the day. Two calls added together would deduct the
  // break twice from somebody who came in late and went home early.
  const cut = rota
    ? partDay({ arrivedLateAt, leftEarlyAt }, {
        startsAt: rota.starts_at,
        endsAt: rota.ends_at,
        breakMinutes: rota.break_minutes,
      })
    : null;
  // "Went home at" after the booked end is a stay-late, not an early finish.
  const wentHome = leftEarlyAt && bookedEnd ? goneHomeAgainst(leftEarlyAt, bookedEnd) : null;
  // Shown under whichever box was ticked last, so the figure sits beside the time that
  // changed it. Under both would print the same two numbers twice.
  const cost = cut && (
    <span className="text-2xs text-muted-foreground">
      {cut.workedHours}h worked ·{" "}
      <b className="text-warning-strong">{cut.missedHours}h unpaid</b>
    </span>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          {fullName && fullName !== name && (
            <p className="text-2xs text-muted-foreground">{fullName}</p>
          )}
          <DialogDescription>
            {areaName ? `On ${areaName} today` : "Not on an area today"}
            {shiftGroup ? ` · ${shiftGroup} shift` : " · no shift recorded"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-xs">How the day counts</Label>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {STATUS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  disabled={!canManage}
                  onClick={() => onSetStatus(s.value)}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-left text-xs transition-colors",
                    status === s.value ? s.cls : "hover:bg-muted",
                  )}
                >
                  <div className="font-semibold">{s.label}</div>
                  <div className="text-2xs text-muted-foreground">{s.hint}</div>
                </button>
              ))}
            </div>
            {/* Said here because it is the one that surprises people: overtime keeps
                the line, absence and holiday take them off it. */}
            <p className="mt-1.5 text-2xs text-muted-foreground">
              Overtime keeps the area — they are working. Sickness, unpaid and holiday clear it.
            </p>

            {/* Half a day is not a smaller version of a day off; it is a different
                fact. Somebody on a half-day holiday worked a shift, and counting them
                as absent loses the hours they were on the line.
                Offered on a working day too, because the factory's own sheet writes
                "half day" beside people who were on a line — two of them in the month
                imported — and with the box hidden those marks could be seen and never
                changed. */}
            {status !== null && (
              <label className={cn(
                "mt-2 flex items-center gap-2.5 rounded-lg border p-2.5 text-xs",
                canManage ? "cursor-pointer hover:bg-muted" : "opacity-60",
              )}>
                <Checkbox
                  checked={halfDay}
                  disabled={!canManage}
                  onCheckedChange={(v) => onSetHalfDay(v === true)}
                />
                <span>
                  <span className="font-semibold">Half day</span>
                  <span className="block text-2xs text-muted-foreground">
                    {status === "assigned" || status === "overtime"
                      ? "They worked half the shift. Use Left early below when the time is known."
                      : "They worked part of the shift. Counts as ½ against the day, not a whole one."}
                  </span>
                </span>
              </label>
            )}
            {/* How much of the day was holiday: half, or three quarters. Vacation is the
                shift's hours times this — 6 h or 9 h of a 12 h shift. */}
            {status !== null && halfDay && onSetHolidayPortion && (
              <div className="mt-1 flex items-center gap-1.5 text-xs" role="radiogroup" aria-label="Holiday part of the day">
                {[0.5, 0.75].map((p) => (
                  <Button
                    key={p} type="button" size="sm"
                    variant={holidayPortion === p ? "default" : "outline"}
                    role="radio" aria-checked={holidayPortion === p}
                    disabled={!canManage}
                    onClick={() => onSetHolidayPortion(p)}
                  >
                    {p === 0.75 ? "¾ day holiday" : "½ day holiday"}
                  </Button>
                ))}
              </div>
            )}

            {/* Went home early, which the board had no way to say. Somebody who left
                at two was on the line all morning, so this is not an absence and not a
                half day off — it is a day worked that got cut short. Kept as its own
                fact, with the time, because "he went early" and "he wasn't in" are
                the two things a supervisor must never have to guess between. */}
            {(status === "assigned" || status === "overtime") && (
              <div className="mt-2 space-y-2 rounded-lg border p-2.5">
                {/* Came in late, which is the same fact as leaving early read from the
                    other end and the one the board had no word for at all. Somebody due
                    at six who walked in at nine was stored exactly like somebody who was
                    there at six, and the three hours the line ran a body short existed
                    nowhere. First in the box because it happens first in the day. */}
                <div>
                  <label className={cn(
                    "flex items-center gap-2.5 text-xs",
                    canManage ? "cursor-pointer" : "opacity-60",
                  )}>
                    <Checkbox
                      checked={arrivedLateAt !== null}
                      disabled={!canManage}
                      // An hour into their own shift, so the common case is one click.
                      // The time stays editable and is what actually gets recorded.
                      onCheckedChange={(v) =>
                        onSetArrivedLateAt(v === true ? anHourIn(rota?.starts_at) : null)}
                    />
                    <span>
                      <span className="font-semibold">Arrived late</span>
                      <span className="block text-2xs text-muted-foreground">
                        Came in after the shift had started.
                      </span>
                    </span>
                  </label>

                  {arrivedLateAt !== null && (
                    <div className="mt-2 flex items-center gap-2 pl-7">
                      <Label htmlFor="arrived-late-at" className="text-2xs text-muted-foreground">
                        Came in at
                      </Label>
                      <Input
                        id="arrived-late-at"
                        type="time"
                        value={arrivedLateAt}
                        disabled={!canManage}
                        onChange={(e) => onSetArrivedLateAt(e.target.value || null)}
                        className="h-8 w-28"
                      />
                      {leftEarlyAt === null && cost}
                    </div>
                  )}
                  {arrivedLateAt !== null && onSetArrivedLateReason && (
                    <ReasonField
                      id="arrived-late-reason"
                      label="Reason for arriving late"
                      value={arrivedLateReason}
                      disabled={!canManage}
                      onSave={onSetArrivedLateReason}
                    />
                  )}
                </div>

                <div className="border-t pt-2">
                  <label className={cn(
                    "flex items-center gap-2.5 text-xs",
                    canManage ? "cursor-pointer" : "opacity-60",
                  )}>
                    <Checkbox
                      checked={leftEarlyAt !== null}
                      disabled={!canManage}
                      // A default of 14:00 so the common case is one click; the time
                      // stays editable and is what actually gets recorded.
                      onCheckedChange={(v) => onSetLeftEarlyAt(v === true ? "14:00" : null)}
                    />
                    <span>
                      <span className="font-semibold">Left early / stayed late</span>
                      <span className="block text-2xs text-muted-foreground">
                        Went home before — or after — the booked end.
                      </span>
                    </span>
                  </label>

                  {leftEarlyAt !== null && (
                    <div className="mt-2 flex items-center gap-2 pl-7">
                      <Label htmlFor="left-early-at" className="text-2xs text-muted-foreground">
                        Went home at
                      </Label>
                      <Input
                        id="left-early-at"
                        type="time"
                        value={leftEarlyAt}
                        disabled={!canManage}
                        onChange={(e) => onSetLeftEarlyAt(e.target.value || null)}
                        className="h-8 w-28"
                      />
                      {/* What the times cost, said where they are typed. The board stored
                          the early finish for months and no screen ever turned it into
                          hours, so somebody who went home two hours into an eleven-hour
                          shift counted as a full day everywhere. */}
                      {wentHome && wentHome.after > 0
                        ? <span data-testid="went-home-meaning" className="text-2xs text-muted-foreground">
                            Went home at {leftEarlyAt} — {wentHome.text} after the booked {bookedEnd}
                          </span>
                        : cost}
                    </div>
                  )}
                  {leftEarlyAt !== null && onSetLeftEarlyReason && (
                    <ReasonField
                      id="left-early-reason"
                      // A time after the booked end is a stay-late (20/10: booked 06–14,
                      // "went home at 18:00"), and the question has to say so.
                      label={wentHome && wentHome.after > 0 ? "Reason for staying late" : "Reason for leaving early"}
                      value={leftEarlyReason}
                      disabled={!canManage}
                      onSave={onSetLeftEarlyReason}
                    />
                  )}
                </div>

                {/* Said once, under both, because it is the pair that surprises people:
                    neither of these takes the person off the line. They were there for
                    the part between the two times, and the column still counts them. */}
                {(arrivedLateAt !== null || leftEarlyAt !== null) && !rota && (
                  <p className="text-2xs text-muted-foreground">
                    No rota on file, so the hours cannot be worked out — the times are
                    recorded, but nothing can say what they cost.
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <Label className="text-xs">Area today</Label>
            <Select value={areaId ?? ""} onValueChange={onSetArea} disabled={!canManage}>
              <SelectTrigger className="mt-1.5 h-9"><SelectValue placeholder="Not on an area" /></SelectTrigger>
              <SelectContent>
                {areas.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                    <span className="ml-2 text-2xs text-muted-foreground">
                      {a.kind === "production" ? "production" : "support"}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border border-dashed p-2.5">
            <Label className="text-xs">Shift</Label>
            <Select value={shiftGroup ?? ""} onValueChange={onSetShift} disabled={!canManage}>
              <SelectTrigger className="mt-1.5 h-9"><SelectValue placeholder="No shift recorded" /></SelectTrigger>
              <SelectContent>
                {BOARD_SHIFTS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                <SelectItem value="Warehouse Day">Warehouse Day</SelectItem>
                <SelectItem value="Warehouse Weekend">Warehouse Weekend</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-2xs text-muted-foreground">
              Changes the person, not just today: every day still ahead moves to the new
              board. Days already worked keep the shift they were worked on.
            </p>

            {/* The rota is the other half, and a different question: the shift says
                which crew, the rota says which weekdays. Mon–Thu exists on days and on
                nights, so one list could not answer both. */}
            <Label className="mt-3 block text-xs">Working pattern</Label>
            <Select value={patternId ?? "__none__"} onValueChange={(v) => onSetPattern(v === "__none__" ? null : v)} disabled={!canManage}>
              <SelectTrigger className="mt-1.5 h-9"><SelectValue placeholder="No rota recorded" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">No rota recorded</SelectItem>
                {patterns.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    <span className="ml-2 text-2xs text-muted-foreground">{describeSchedule(p)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-2xs text-muted-foreground">
              Decides which weekdays they are due in. Somebody put on a line on a day
              their rota does not cover is a call-in, and the board says so.
            </p>
          </div>

          {/* Leadership is a fact about the day, not about the person: the same line
              can be led by somebody else tomorrow, and the leader on days is not the
              leader on nights. Kept off `department`, which holds their trade. */}
          <label className={cn(
            "flex items-center gap-2.5 rounded-lg border p-2.5 text-xs",
            areaId && canManage ? "cursor-pointer hover:bg-muted" : "opacity-60",
          )}>
            <Checkbox
              checked={isLeader}
              disabled={!canManage || !areaId}
              onCheckedChange={(v) => onSetLeader(v === true)}
            />
            <span>
              <span className="font-semibold">Leads this area today</span>
              <span className="block text-2xs text-muted-foreground">
                {areaId ? "Goes to the top of the column. Only one leader per area." : "Put them on an area first."}
              </span>
            </span>
          </label>

          {status && canManage && (
            <Button variant="outline" size="sm" className="w-full" onClick={onRemove}>
              <UserMinus className="mr-1.5 h-4 w-4" /> Take off the day
            </Button>
          )}

          {!canManage && (
            <Badge variant="outline" className="text-2xs">Read only — you cannot change allocations</Badge>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Signed minutes from the booked end to "went home at", nearest way round the clock. */
export function goneHomeAgainst(left: string, bookedEnd: string): { after: number; text: string } {
  const m = (t: string) => { const [h, mm] = t.split(":").map(Number); return h * 60 + (mm || 0); };
  let d = (((m(left) - m(bookedEnd)) % 1440) + 1440) % 1440;
  if (d > 720) d -= 1440;
  const a = Math.abs(d);
  const text = `${Math.floor(a / 60)}h${a % 60 ? String(a % 60).padStart(2, "0") : ""}`;
  return { after: d, text };
}
