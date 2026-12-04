import { useMemo, useState } from "react";
import { addMonths, format, startOfMonth } from "date-fns";
import { AlertCircle, ChevronLeft, ChevronRight, UserMinus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Figure } from "@/components/ui/Figure";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { staffShiftOn, type StaffShiftChange } from "@/lib/staffMonthlyReport";
import {
  buildEmployeeMovementGrid,
  buildEmployeeMovements,
  employeeMovementDate,
  employeeMovementsInMonth,
  missingEmployeeMovementDates,
  type EmployeeMovement,
  type EmployeeMovementKind,
  type EmployeeMovementPerson,
} from "@/lib/employeeMovementCalendar";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PER_CELL = 3;

type MovementFilter = "all" | EmployeeMovementKind;

function MovementChip({ event, onOpen }: { event: EmployeeMovement; onOpen: (id: string) => void }) {
  const started = event.kind === "started";
  const Icon = started ? UserPlus : UserMinus;
  return (
    <button
      type="button"
      aria-label={`${started ? "New starter" : "Leaver"}: ${event.name}`}
      title={`${event.name} · ${event.department ?? "No department"} · ${event.shift ?? "No shift"}`}
      onClick={() => onOpen(event.employeeId)}
      className={cn(
        "flex min-h-7 w-full items-center gap-1 truncate rounded border px-1.5 py-1 text-left text-[11px] leading-tight transition-colors",
        started
          ? "border-success/40 bg-success/10 text-success-strong hover:bg-success/20"
          : "border-destructive/40 bg-destructive/10 text-destructive-strong hover:bg-destructive/20",
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      <span className="truncate font-medium">{event.name}</span>
    </button>
  );
}

/**
 * Admissions and leavings on their real recorded dates. This is a view over the
 * existing employee register: opening a name edits that same record, and no date is
 * inferred from when a database row happened to be created.
 */
export function EmployeeMovementCalendar({
  people,
  onOpen,
  initialMonth,
  today = new Date(),
  shiftHistory,
}: {
  people: EmployeeMovementPerson[];
  onOpen: (id: string) => void;
  initialMonth?: Date;
  today?: Date;
  shiftHistory?: readonly StaffShiftChange[];
}) {
  const [anchor, setAnchor] = useState(() => startOfMonth(initialMonth ?? today));
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const allEvents = useMemo(() => {
    const byId = new Map(people.map((p) => [p.id, p]));
    return buildEmployeeMovements(people).map((event) => {
      const person = byId.get(event.employeeId);
      return person && shiftHistory ? { ...event, shift: staffShiftOn(person, event.on, shiftHistory) } : event;
    });
  }, [people, shiftHistory]);
  const events = useMemo(
    () => filter === "all" ? allEvents : allEvents.filter((event) => event.kind === filter),
    [allEvents, filter],
  );
  const monthEvents = useMemo(() => employeeMovementsInMonth(events, anchor), [events, anchor]);
  const weeks = useMemo(() => buildEmployeeMovementGrid(anchor, events, today), [anchor, events, today]);
  const missing = useMemo(() => missingEmployeeMovementDates(people), [people]);
  const starters = monthEvents.filter((event) => event.kind === "started").length;
  const leavers = monthEvents.length - starters;
  const selectedEvents = selectedDay ? monthEvents.filter((event) => event.on === selectedDay) : [];

  const moveMonth = (amount: number) => {
    setAnchor((current) => addMonths(current, amount));
    setSelectedDay(null);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Figure label="New starters" value={String(starters)} hint={format(anchor, "MMMM yyyy")} />
        <Figure label="Leavers" value={String(leavers)} hint={format(anchor, "MMMM yyyy")} />
      </div>

      <Card>
        <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div>
            <CardTitle className="text-base">Starters & leavers calendar</CardTitle>
            <CardDescription>
              Green entries are start dates; red entries are leaving dates. Select a name to open the employee record.
            </CardDescription>
          </div>
          <Select value={filter} onValueChange={(value: MovementFilter) => { setFilter(value); setSelectedDay(null); }}>
            <SelectTrigger className="h-11 w-full sm:w-48" aria-label="Calendar event type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Starters and leavers</SelectItem>
              <SelectItem value="started">New starters only</SelectItem>
              <SelectItem value="left">Leavers only</SelectItem>
            </SelectContent>
          </Select>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Previous month" onClick={() => moveMonth(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Next month" onClick={() => moveMonth(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <div className="min-w-36 text-sm font-semibold" aria-live="polite">{format(anchor, "MMMM yyyy")}</div>
            <Button variant="ghost" className="ml-auto h-11" onClick={() => { setAnchor(startOfMonth(today)); setSelectedDay(null); }}>
              Today
            </Button>
          </div>

          {(missing.starts > 0 || missing.leavings > 0) && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning-strong" role="status">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>
                Dates to complete: {missing.starts} active {missing.starts === 1 ? "employee has" : "employees have"} no start date
                {" · "}{missing.leavings} {missing.leavings === 1 ? "leaver has" : "leavers have"} no leaving date.
                They appear here after the date is added to the employee record.
              </p>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border">
            <div className="min-w-[52rem]">
              <div className="grid grid-cols-7 border-b bg-muted/50">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="border-r px-2 py-2 text-xs font-medium text-muted-foreground last:border-r-0">{day}</div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {weeks.flat().map((day) => {
                  const extra = day.items.length - PER_CELL;
                  return (
                    <div
                      key={day.key}
                      className={cn(
                        "min-h-32 border-b border-r p-1.5 [&:nth-child(7n)]:border-r-0",
                        !day.inMonth && "bg-muted/40",
                      )}
                    >
                      <span className={cn(
                        "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-figure",
                        day.isToday && "bg-primary font-semibold text-primary-foreground",
                        !day.isToday && !day.inMonth && "text-muted-foreground",
                      )}>
                        {day.date.getDate()}
                      </span>
                      <div className="mt-1 space-y-1">
                        {day.items.slice(0, PER_CELL).map((event) => (
                          <MovementChip key={event.key} event={event} onOpen={onOpen} />
                        ))}
                        {extra > 0 && (
                          <button
                            type="button"
                            className="min-h-7 w-full rounded px-1.5 text-left text-[11px] font-medium text-primary hover:bg-accent"
                            onClick={() => setSelectedDay(day.key)}
                          >
                            +{extra} more
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {monthEvents.length === 0 && (
            <p className="py-3 text-center text-sm text-muted-foreground">
              No {filter === "started" ? "new starters" : filter === "left" ? "leavers" : "starters or leavers"} recorded in {format(anchor, "MMMM yyyy")}.
            </p>
          )}

          {selectedDay && selectedEvents.length > 0 && (
            <section className="rounded-lg border bg-muted/20 p-3" aria-label={`Movements on ${format(employeeMovementDate(selectedDay), "d MMMM yyyy")}`}>
              <h3 className="mb-2 text-sm font-semibold">{format(employeeMovementDate(selectedDay), "EEEE, d MMMM yyyy")}</h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {selectedEvents.map((event) => <MovementChip key={event.key} event={event} onOpen={onOpen} />)}
              </div>
            </section>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
