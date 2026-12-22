import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, CalendarCheck, ChevronRight, Coffee, Hand, MessageCircle, type LucideIcon } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ModuleHeader } from "@/components/ui/ModuleHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ShiftTag } from "@/components/ShiftTag";
import { MyBreaksCard } from "@/components/workforce/MyBreaksCard";
import { MyLeaveRequestsCard } from "@/components/employee/MyLeaveRequestsCard";
import { useAuth } from "@/contexts/AuthContext";
import { useMyEmployee } from "@/hooks/useOvertimeRequests";
import { useMyOvertimeWaiting } from "@/hooks/useMyOvertimeWaiting";
import { useMyAttendance } from "@/hooks/useMyAttendance";
import { myShifts } from "@/lib/myAttendance";
import { leaveBalance } from "@/lib/leaveDays";
import { greetingFor, nextWorkingShift } from "@/lib/employeeHome";
import { currentShift } from "@/lib/operationalShift";
import { KIND_LABEL, areaTextOn, fmtDay, plusDays } from "@/lib/myShiftText";
import { isSharedTabletSession } from "@/lib/sharedTabletSession";
import { employeeFeatureOn } from "@/lib/employeeFeatures";
import { cn } from "@/lib/utils";

/**
 * The employee's home screen (20/12/2026): where an employee login lands.
 *
 * It answers the questions the floor asks first — when is my next shift, is any
 * overtime waiting for my answer, how much holiday is left, how are my breaks, do I
 * have messages — as the phone's widgets would, and links to
 * each of their own screens in one tap. Nothing new is read: every figure comes from the
 * same session-scoped reads the other screens use (`my_attendance`, the overtime asks,
 * `my_break_status`, the message count already loaded by the menu), so this screen can
 * only ever show the reader's own record, and never disagrees with the screen it links to.
 */
export default function EmployeeHomePage() {
  const sharedTablet = isSharedTabletSession();
  const { profile } = useAuth();
  const me = useMyEmployee();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const firstName = (me.data?.full_name ?? profile?.name ?? "").trim().split(/\s+/)[0] ?? "";
  const crew = me.data?.shift_group ? `${me.data.shift_group} crew` : null;
  const linked = !sharedTablet && !!me.data;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-4">
        <ModuleHeader
          module="Employee portal"
          title={`${greetingFor(now)}${firstName ? `, ${firstName}` : ""}`}
          description={crew ?? undefined}
          brand
        />

        {sharedTablet ? (
          <Card><CardContent className="p-4 text-sm">
            This tablet is signed in for the line, not for one person. Open the employee portal on your
            own phone, signed in with your badge, to see your shifts{employeeFeatureOn("myBreaks") ? ", overtime and breaks" : " and overtime"}.
          </CardContent></Card>
        ) : me.isPending ? (
          <div role="status" aria-label="Loading your overview" className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-28" /><Skeleton className="h-28" />
          </div>
        ) : !me.data && !me.isError ? (
          <Card data-testid="home-not-linked">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <span>Your account is not linked to your badge yet. Link it once and everything here fills in.</span>
              <Link to="/dashboard/my-overtime" className="font-semibold text-primary underline-offset-4 hover:underline">
                Link my badge
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {linked && (
          <div className="grid gap-3 sm:grid-cols-2">
            <NextShiftCard />
            <OvertimeWaitingCard now={now} />
            <HolidayCard />
          </div>
        )}
        {linked && employeeFeatureOn("askForLeave") && <MyLeaveSection />}
        {linked && employeeFeatureOn("myBreaks") && <MyBreaksCard />}

        <nav aria-label="Your screens" className="grid gap-3 sm:grid-cols-2">
          <HomeTile to="/dashboard/my-attendance" icon={CalendarCheck} title="My Attendance" text="Shifts, hours and attendance history" />
          <HomeTile to="/dashboard/my-overtime" icon={Hand} title="My Overtime" text="Overtime on offer and your answers" />
          {employeeFeatureOn("breakBadge") && (
            <HomeTile to="/dashboard/my-break-badge" icon={BadgeCheck} title="My Badge" text="Your code for the kiosk" />
          )}
          {employeeFeatureOn("myBreaks") && (
            <HomeTile to="/dashboard/my-breaks" icon={Coffee} title="My Breaks" text="Break used and remaining this shift" />
          )}
          <MessagesTile />
        </nav>
      </div>
    </DashboardLayout>
  );
}

function HomeTile({ to, icon: Icon, title, text, badge }: {
  to: string; icon: LucideIcon; title: string; text: string; badge?: number;
}) {
  return (
    <Link
      to={to}
      className="group flex min-h-[4.5rem] items-center gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-semibold">
          {title}
          {!!badge && badge > 0 && (
            <span className="rounded-full bg-destructive px-1.5 py-0.5 text-2xs font-semibold leading-none text-destructive-foreground">
              {badge > 99 ? "99+" : badge}
            </span>
          )}
        </span>
        <span className="block truncate text-sm text-muted-foreground">{text}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

/**
 * Messages, with the unread count the menu has already loaded (`useDMUnreadCount` in the
 * layout). Read from the cache, never fetched again here: calling that hook a second time
 * would open a second realtime subscription and ring every new message twice.
 */
function MessagesTile() {
  const { user } = useAuth();
  const { data: unread = 0 } = useQuery<number>({
    queryKey: ["dm_unread", user?.id],
    enabled: false,
    queryFn: async () => 0,
  });
  return (
    <HomeTile
      to="/dashboard/communication"
      icon={MessageCircle}
      title="Communication"
      text={unread > 0 ? `${unread} new message${unread === 1 ? "" : "s"}` : "Messages and updates"}
      badge={unread}
    />
  );
}

function SummaryCard({ title, children, to, testId }: { title: string; children: React.ReactNode; to: string; testId: string }) {
  return (
    <Link to={to} data-testid={testId} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Card className="h-full transition-colors hover:border-primary/40">
        <CardContent className="space-y-1 p-4">
          <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
          {children}
        </CardContent>
      </Card>
    </Link>
  );
}

function NextShiftCard() {
  const today = currentShift().operationalDate;
  const to = plusDays(today, 13);
  const { data, isPending, isError } = useMyAttendance(today, to);
  const next = useMemo(
    () => (data?.state === "ready" ? nextWorkingShift(myShifts(data.data, today, to)) : null),
    [data, today, to],
  );
  return (
    <SummaryCard title="Next shift" to="/dashboard/my-attendance" testId="home-next-shift">
      {isPending ? (
        <Skeleton className="h-6 w-40" />
      ) : isError || data?.state !== "ready" ? (
        <p className="text-sm text-muted-foreground">Open My Attendance to see your shifts.</p>
      ) : next ? (
        <>
          <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {next.date === today ? "Today" : fmtDay(next.date)}
            <ShiftTag shift={next.shift} />
          </p>
          <p className="text-sm text-muted-foreground">
            {[next.hours, next.kind !== "scheduled" ? KIND_LABEL[next.kind] : null, areaTextOn(next, today)].filter(Boolean).join(" · ")}
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No shifts planned in the next two weeks.</p>
      )}
    </SummaryCard>
  );
}

function OvertimeWaitingCard({ now }: { now: Date }) {
  const { ids, isPending } = useMyOvertimeWaiting(now);
  const waiting = ids.length;
  return (
    <SummaryCard title="Overtime" to="/dashboard/my-overtime" testId="home-overtime-waiting">
      {isPending ? (
        <Skeleton className="h-6 w-40" />
      ) : (
        <>
          <p className={cn("text-lg font-semibold", waiting > 0 && "text-primary")}>
            {waiting === 0 ? "Nothing waiting" : `${waiting} waiting for your answer`}
          </p>
          <p className="text-sm text-muted-foreground">
            {waiting === 0 ? "You have answered every overtime offer." : "Tap to say yes or no."}
          </p>
        </>
      )}
    </SummaryCard>
  );
}

/**
 * Holiday left this leave year, from the same `my_attendance` read as Next shift (same
 * range, same cache) and the same `leaveBalance` My Attendance shows, so the two agree.
 * With no entitlement on file it says so instead of inventing a number.
 */
function HolidayCard() {
  const today = currentShift().operationalDate;
  const to = plusDays(today, 13);
  const { data, isPending, isError } = useMyAttendance(today, to);
  const leave = useMemo(
    () => (data?.state === "ready"
      ? leaveBalance(data.data.holiday_marks.map((date) => ({ date })), data.data.pattern?.annual_leave_days ?? null, today)
      : null),
    [data, today],
  );
  const days = (n: number) => `${n % 1 === 0 ? n : n.toFixed(1)} day${n === 1 ? "" : "s"}`;
  return (
    <SummaryCard title="Holiday" to="/dashboard/my-attendance" testId="home-holiday">
      {isPending ? (
        <Skeleton className="h-6 w-40" />
      ) : isError || !leave ? (
        <p className="text-sm text-muted-foreground">Open My Attendance to see your holiday.</p>
      ) : leave.remaining == null ? (
        <>
          <p className="text-lg font-semibold">{days(leave.taken + leave.booked)} used or booked</p>
          <p className="text-sm text-muted-foreground">Your allowance is not on file yet. Ask the office.</p>
        </>
      ) : (
        <>
          <p className="text-lg font-semibold">{days(leave.remaining)} left</p>
          <p className="text-sm text-muted-foreground">
            {days(leave.taken)} taken{leave.booked > 0 ? `, ${days(leave.booked)} booked` : ""}{leave.total != null ? ` of ${days(leave.total)}` : ""}
          </p>
        </>
      )}
    </SummaryCard>
  );
}

/** My leave, fed the rota and the holiday left from the same `my_attendance` read. */
function MyLeaveSection() {
  const today = currentShift().operationalDate;
  const to = plusDays(today, 13);
  const { data } = useMyAttendance(today, to);
  const ready = data?.state === "ready" ? data.data : null;
  const remaining = useMemo(
    () => (ready ? leaveBalance(ready.holiday_marks.map((date) => ({ date })), ready.pattern?.annual_leave_days ?? null, today).remaining : null),
    [ready, today],
  );
  return <MyLeaveRequestsCard today={today} patternDays={ready?.pattern?.days ?? null} remaining={remaining} />;
}
