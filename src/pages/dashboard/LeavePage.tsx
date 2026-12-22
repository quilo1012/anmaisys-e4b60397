import { useMemo, useState } from "react";
import { DateField } from "@/components/ui/DateField";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { currentShift } from "@/lib/operationalShift";
import { ReadFailed } from "@/components/workforce/ReadFailed";
import { EditEntitlementDialog } from "@/components/workforce/EditEntitlementDialog";
import { ClockCoverageNote } from "@/components/workforce/ClockCoverageNote";
import { DashboardLayout } from "@/components/DashboardLayout";
import { BackButton } from "@/components/BackButton";
import { WorkforceTabs } from "@/components/workforce/WorkforceTabs";
import { ModuleHeader } from "@/components/ui/ModuleHeader";
import { Figure, FigureRow } from "@/components/ui/Figure";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CalendarDays, Check, X, Plus, Loader2, Pencil } from "lucide-react";
import { useRole } from "@/hooks/useRole";
import { useAuth } from "@/contexts/AuthContext";
import { leaveDays, describeLeaveDays, describeLeaveWrite, leaveBalance, leaveYearOf, countSpells, leaveRangeProblem, leaveSpellsInWindow, type LeaveWriteResult } from "@/lib/leaveDays";
import { boardShiftFor } from "@/hooks/useHeadcount";
import { boardShiftForPerson } from "@/lib/boardForPerson";

type Kind = "holiday" | "unpaid" | "sick";
type Status = "pending" | "approved" | "rejected" | "cancelled";

interface Req {
  id: string; employee_id: string; kind: Kind; start_date: string; end_date: string;
  working_days: number | null; note: string | null; status: Status;
  decided_at: string | null; created_at: string;
}

const KIND_LABEL: Record<Kind, string> = { holiday: "Holiday", unpaid: "Unpaid", sick: "Sick" };

/**
 * Leave asked for, and leave granted.
 *
 * Approving writes the days to two places, because two screens have to agree:
 * `employee_attendance`, which the finance close counts, and `daily_allocations`,
 * which the board draws. Doing it here rather than in a database trigger keeps it
 * visible and reversible — the same reason the rest of the workforce writes are
 * app-side.
 */
export default function LeavePage() {
  const qc = useQueryClient();
  const { can, is } = useRole();
  const { user } = useAuth();
  const canDecide = can("workforce.manage");
  // The database lets only admins write shift_patterns, so the form is theirs alone.
  const isAdmin = is("admin");

  const [showNewEnt, setShowNewEnt] = useState(false);
  const [editEntId, setEditEntId] = useState<string | null>(null);
  const [entName, setEntName] = useState("");
  const [entDays, setEntDays] = useState<number[]>([1, 2, 3, 4]);
  const [entStart, setEntStart] = useState("06:00");
  const [entEnd, setEntEnd] = useState("18:00");
  const [entBreak, setEntBreak] = useState("60");
  const [entAnnual, setEntAnnual] = useState("");
  const [entBankHols, setEntBankHols] = useState(true);
  const [entBusy, setEntBusy] = useState(false);

  const [showNew, setShowNew] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [kind, setKind] = useState<Kind>("holiday");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: roster = [], isError: rosterErr, isLoading: rosterLoading, refetch: refetchRoster } = useQuery({
    queryKey: ["leave-roster"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employees")
        .select("id, full_name, department, shift_group, shift_pattern_id")
        .eq("active", true).order("full_name");
      if (error) throw error;
      return (data ?? []) as { id: string; full_name: string; department: string | null; shift_group: string | null; shift_pattern_id: string | null }[];
    },
  });

  const { data: patterns = [], isError: patternsErr, isLoading: patternsLoading, refetch: refetchPatterns } = useQuery({
    queryKey: ["leave-patterns"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("shift_patterns").select("id, name, days, annual_leave_days, leave_includes_bank_holidays");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; days: number[]; annual_leave_days: number | null; leave_includes_bank_holidays: boolean | null }[];
    },
  });

  /**
   * A new entitlement is a new shift pattern: the days it works, its hours, and how
   * many working days of leave a year on it carries. The entitlement belongs to the
   * pattern, not to any one person — everybody moved onto it gets the same figure.
   */
  const createEntitlement = async () => {
    const name = entName.trim();
    if (!name) { toast.error("Give the pattern a name"); return; }
    if (entDays.length === 0) { toast.error("Pick at least one working day"); return; }
    const annual = entAnnual.trim() === "" ? null : Number(entAnnual);
    if (annual != null && (!Number.isFinite(annual) || annual < 0)) {
      toast.error("Annual total must be a number of days"); return;
    }
    setEntBusy(true);
    try {
      const { error } = await (supabase as any).from("shift_patterns").insert({
        name,
        days: [...entDays].sort((a, b) => a - b),
        starts_at: entStart || null,
        ends_at: entEnd || null,
        break_minutes: Number(entBreak) || 0,
        annual_leave_days: annual,
        leave_includes_bank_holidays: entBankHols,
        active: true,
      });
      if (error) throw error;
      toast.success(`Entitlement "${name}" created`);
      setShowNewEnt(false);
      setEntName(""); setEntDays([1, 2, 3, 4]); setEntStart("06:00"); setEntEnd("18:00");
      setEntBreak("60"); setEntAnnual(""); setEntBankHols(true);
      await qc.invalidateQueries({ queryKey: ["leave-patterns"] });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not create the entitlement");
    } finally {
      setEntBusy(false);
    }
  };

  const { data: requests = [], isLoading, isError: requestsErr, refetch: refetchRequests } = useQuery({
    queryKey: ["leave-requests"],
    queryFn: async () => {
      return await fetchAllRows<Req>({
        range: (a, b) => (supabase as any)
          .from("leave_requests").select("*")
          .order("created_at", { ascending: true }).order("id", { ascending: true })
          .range(a, b),
      });
    },
  });

  /**
   * Time off put straight onto the headcount board, with no request behind it.
   *
   * The board is the faster way to mark somebody off and people use it, so this
   * screen showing only `leave_requests` meant a day like Anderson Cavalcante's 06/08
   * simply did not exist here. Listed rather than hidden: a day off is a day off,
   * whether it came through approval or not.
   */
  /**
   * Every holiday day actually on the record, whatever put it there.
   *
   * The same table the finance close counts. Reading approved requests instead made
   * this screen say 3 where the close said 4, because a day marked on the board has
   * no request behind it. One source, one number.
   */
  const { data: holidayDays = [], isError: holidayErr, isLoading: holidayLoading, refetch: refetchHoliday } = useQuery({
    queryKey: ["leave-holiday-days"],
    queryFn: async () => {
      // Paged, not capped. A hand-set ceiling is the same failure as PostgREST's own:
      // it returns a shorter list and says nothing, and every balance on this screen is
      // counted off it.
      return await fetchAllRows<{ employee_id: string; on_date: string }>({
        range: (a, b) => (supabase as any)
          .from("employee_attendance")
          .select("employee_id, on_date")
          .eq("status", "holiday")
          .order("on_date", { ascending: true }).order("employee_id", { ascending: true })
          .range(a, b),
      });
    },
  });

  /**
   * Sickness and unpaid days, from the same table the holiday count uses.
   *
   * Not from `leave_requests`: a sick day is almost never requested in advance, so
   * counting requests would have shown nearly nobody off sick while the board and the
   * finance close both said otherwise. One source, one number — the same reason the
   * holiday balance stopped reading requests.
   */
  const { data: otherDays = [], isError: otherErr, isLoading: otherLoading, refetch: refetchOther } = useQuery({
    queryKey: ["leave-sick-unpaid-days"],
    queryFn: async () => {
      return await fetchAllRows<{ employee_id: string; on_date: string; status: string }>({
        range: (a, b) => (supabase as any)
          .from("employee_attendance")
          .select("employee_id, on_date, status")
          .in("status", ["sick", "unpaid"])
          .order("on_date", { ascending: true }).order("employee_id", { ascending: true })
          .range(a, b),
      });
    },
  });

  const { data: boardOnly = [], isError: boardErr, isLoading: boardLoading, refetch: refetchBoard } = useQuery({
    queryKey: ["leave-board-only"],
    queryFn: async () => {
      // This sat at 197 rows against a ceiling of 200. Three more days marked off on
      // the board and the oldest would have dropped out of the "no request behind it"
      // list silently — a day off that stops being listed looks exactly like a day off
      // that was properly booked.
      return await fetchAllRows<{ employee_id: string; on_date: string; status: string }>({
        range: (a, b) => (supabase as any)
          .from("daily_allocations")
          .select("employee_id, on_date, status")
          .in("status", ["holiday", "sick", "unpaid"])
          .order("on_date", { ascending: false }).order("employee_id", { ascending: true })
          .range(a, b),
      });
    },
  });

  const person = useMemo(() => new Map(roster.map((e) => [e.id, e])), [roster]);
  const patternOf = (id: string) => {
    const p = person.get(id);
    return patterns.find((x) => x.id === p?.shift_pattern_id)?.days ?? null;
  };

  // What the person is asking for, worked out before anybody presses anything.
  const draft = useMemo(
    () => (employeeId && start && end ? leaveDays(start, end, patternOf(employeeId)) : null),
    [employeeId, start, end, patterns, roster],
  );
  const rangeProblem = useMemo(() => leaveRangeProblem(start, end, draft), [start, end, draft]);

  // Entitlement is per shift pattern, in working days of that pattern — 22.5 for
  // Mon–Thu, 21.5 for Tue–Fri. A flat 28 for everybody would hand the Tue–Fri crew a
  // day they do not have, and short the others.
  // The operational date, not the calendar's: at half past midnight the night crew is
  // still on yesterday.
  const today = currentShift().operationalDate;
  const year = leaveYearOf(today);
  const readFailed = rosterErr || patternsErr || requestsErr || holidayErr || otherErr || boardErr;
  const reading = isLoading || rosterLoading || patternsLoading || holidayLoading || otherLoading || boardLoading;
  const retryAll = () => {
    refetchRoster(); refetchPatterns(); refetchRequests(); refetchHoliday(); refetchOther(); refetchBoard();
  };
  const balances = useMemo(() => {
    return roster
      .map((e) => {
        const pat = patterns.find((p) => p.id === e.shift_pattern_id);
        const mine = holidayDays.filter((d) => d.employee_id === e.id);
        const b = leaveBalance(
          mine.map((d) => ({ date: d.on_date })),
          pat?.annual_leave_days ?? null,
          today,
        );
        return { id: e.id, name: e.full_name, pattern: pat?.name ?? null, ...b };
      })
      .filter((b) => b.taken > 0 || b.booked > 0)
      .sort((a, b) => (a.remaining ?? Infinity) - (b.remaining ?? Infinity));
  }, [roster, patterns, holidayDays, today]);

  /**
   * Sickness and unpaid, per person, over the same leave year as the holiday balance.
   *
   * Split into this year and the last twelve months because they answer different
   * questions. The leave year resets on 01 August, and somebody with nine sick days
   * in July and one in August is not a person with one sick day — the rolling count
   * is the one an absence policy is written against, and the year-to-date is the one
   * that matches the balance table above it.
   */
  const absenceCounts = useMemo(() => {
    const yearAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 365 * 86_400_000)
      .toISOString().slice(0, 10);
    return roster
      .map((e) => {
        const mine = otherDays.filter((d) => d.employee_id === e.id);
        const count = (status: string, from: string) =>
          mine.filter((d) => d.status === status && d.on_date >= from && d.on_date <= today).length;
        return {
          id: e.id,
          name: e.full_name,
          sickYear: count("sick", year.from),
          sickRolling: count("sick", yearAgo),
          unpaidYear: count("unpaid", year.from),
          unpaidRolling: count("unpaid", yearAgo),
          // Spells, not days. Five days in one go is one illness; five single days
          // scattered across the year is the pattern a manager is looking for, and
          // counting days alone cannot tell those apart.
          // Bounded at both ends, like the two counts beside it. Without the upper
          // bound a day marked sick for tomorrow — the board is a plan, so they
          // exist — added a spell to a row whose day counts stop at today, and the
          // Spells column could tip to amber above a "12 months" count of three.
          sickSpells: countSpells(
            mine.filter((d) => d.status === "sick" && d.on_date >= yearAgo && d.on_date <= today).map((d) => d.on_date),
          ),
        };
      })
      .filter((r) => r.sickRolling > 0 || r.unpaidRolling > 0)
      .sort((a, b) => b.sickRolling - a.sickRolling || b.unpaidRolling - a.unpaidRolling);
  }, [roster, otherDays, today, year.from]);

  /**
   * The same three figures BrightPay prints, but per shift pattern rather than per
   * person — the entitlement belongs to the pattern, so this is the row a manager
   * checks the individual balances against.
   */
  const byPattern = useMemo(() => {
    return patterns
      .map((pat) => {
        const people = roster.filter((e) => e.shift_pattern_id === pat.id);
        const ids = new Set(people.map((e) => e.id));
        const mine = holidayDays.filter((d) => ids.has(d.employee_id));
        const b = leaveBalance(
          mine.map((d) => ({ date: d.on_date })),
          pat.annual_leave_days ?? null,
          today,
        );
        return { id: pat.id, name: pat.name, people: people.length, bankHols: pat.leave_includes_bank_holidays, ...b };
      })
      .filter((p) => p.people > 0)
      .sort((a, b) => b.people - a.people);
  }, [patterns, roster, holidayDays, today]);
  const editing = byPattern.find((p) => p.id === editEntId);

  /** Approved leave running now or starting within a fortnight. */
  /**
   * From the days on the record, like every other number on this screen.
   *
   * This panel was the last thing here still reading `leave_requests`, and it is the
   * split the KPIs below were moved off: 7 requests on file against 169 holiday days,
   * because nearly every day off in this factory is marked straight onto the board and
   * raises no request at all. The panel showed almost nobody while the table under it
   * showed everybody, on one screen, about the same fortnight.
   */
  const whosOff = useMemo(() => {
    const horizon = new Date(`${today}T00:00:00Z`);
    horizon.setUTCDate(horizon.getUTCDate() + 14);
    const until = horizon.toISOString().slice(0, 10);
    return leaveSpellsInWindow([...holidayDays, ...otherDays], today, until);
  }, [holidayDays, otherDays, today]);

  /**
   * Counted from the days on the record, not from the requests behind them.
   *
   * These cards read `leave_requests` while the balance table under them read
   * `employee_attendance`, so the two halves of one screen counted different things.
   * There are 7 requests on file and 169 holiday days: nearly every day off in this
   * factory is marked straight onto the board, which raises no request at all. "Booked
   * days ahead: 4" sat above a table showing a hundred and sixty-nine.
   *
   * Same source as the balances and the finance close. One number.
   */
  const kpis = useMemo(() => {
    const inYear = (d: string) => d >= year.from && d <= year.to;
    const holiday = holidayDays.filter((d) => inYear(d.on_date));
    return {
      bookedAhead: holiday.filter((d) => d.on_date >= today).length,
      takenThisYear: holiday.filter((d) => d.on_date < today).length,
      offToday:
        holiday.filter((d) => d.on_date === today).length +
        otherDays.filter((d) => d.on_date === today).length,
      sickToday: otherDays.filter((d) => d.status === "sick" && d.on_date === today).length,
      unpaidThisYear: otherDays.filter((d) => d.status === "unpaid" && inYear(d.on_date)).length,
    };
  }, [holidayDays, otherDays, today, year.from, year.to]);

  // A board day is "covered" when an approved request already spans it.
  const uncovered = useMemo(() => {
    const approved = requests.filter((r) => r.status === "approved");
    return boardOnly
      .filter((d) => !approved.some(
        (r) => r.employee_id === d.employee_id && r.start_date <= d.on_date && r.end_date >= d.on_date,
      ))
      .sort((a, b) => b.on_date.localeCompare(a.on_date));
  }, [boardOnly, requests]);

  const pending = requests.filter((r) => r.status === "pending");
  const decided = requests.filter((r) => r.status !== "pending").slice().reverse();

  /**
   * Write a booking onto the two records a day off has to appear in.
   *
   * Shared by the form and by the decision buttons, because it has to be the same
   * write: the close counts `employee_attendance` and the board draws
   * `daily_allocations`, and doing one without the other is how the two screens come
   * to disagree about the same day.
   */
  const applyToRecords = async (
    r: Pick<Req, "id" | "employee_id" | "kind" | "start_date" | "end_date">,
  ): Promise<LeaveWriteResult> => {
    const days = leaveDays(r.start_date, r.end_date, patternOf(r.employee_id));
    if (days.workingDays == null) {
      throw new Error("No rota on file for this person — set their working pattern first");
    }
    if (days.workingDates.length === 0) return { attendanceDays: 0, boardDays: 0, boardShift: null };

    const status = r.kind === "sick" ? "sick" : r.kind === "unpaid" ? "unpaid" : "holiday";
    const { error: attErr } = await (supabase as any).from("employee_attendance").upsert(
      days.workingDates.map((d) => ({
        employee_id: r.employee_id, on_date: d, status,
        note: `Leave request ${r.id.slice(0, 8)}`,
      })),
      { onConflict: "employee_id,on_date" },
    );
    if (attErr) throw attErr;

    // Where this person is actually drawn, not where their crew says they belong. The
    // Fri–Mon crew works while the lines run and the factory's own sheets put them on
    // the day board with everybody else; mapping the crew sent Talita Melech's holiday
    // to a Weekend board holding nothing but her holiday, while the board people read
    // showed her missing from the plan.
    const { data: history } = await (supabase as any)
      .from("daily_allocations")
      .select("shift, on_date")
      .eq("employee_id", r.employee_id)
      .order("on_date", { ascending: false })
      .limit(120);
    const shift = boardShiftForPerson(
      (history ?? []) as { shift: string; on_date: string }[],
      today,
      boardShiftFor(person.get(r.employee_id)?.shift_group),
    );
    // No board to draw on: never placed, and no crew recorded either. The attendance
    // record above still carries the days — it is the board drawing that is missing,
    // and the caller has to say so rather than report a booking that reached the board.
    if (!shift) return { attendanceDays: days.workingDates.length, boardDays: 0, boardShift: null };
    const { error: allocErr } = await (supabase as any).from("daily_allocations").upsert(
      days.workingDates.map((d) => ({
        on_date: d, shift, employee_id: r.employee_id, area_id: null, status,
      })),
      { onConflict: "on_date,shift,employee_id" },
    );
    if (allocErr) throw allocErr;
    return { attendanceDays: days.workingDates.length, boardDays: days.workingDates.length, boardShift: shift };
  };

  /**
   * Booking leave here is the approval.
   *
   * There was a queue: raise a request, then somebody presses Approve, and only then
   * does the day reach the board and the payroll record. But the only people who can
   * reach this screen are the ones who would press Approve — it is behind the workforce
   * PIN and the `leave.decide` permission — so the queue was a manager approving their
   * own typing, with a window in between where the leave existed on this page and
   * nowhere else. Seven requests went through it; a hundred and sixty-nine holidays
   * were marked straight onto the board instead, which is the same act with one screen
   * fewer.
   *
   * So the form writes the booking and the two records in one go. Nothing is created
   * pending any more.
   */
  /**
   * Everything a booking moves, in one place.
   *
   * `create()` listed five keys and `decide()` listed two, while both write the same
   * two tables. Approving or cancelling a request therefore left the balances and the
   * day counts on screen exactly as they were — the numbers a person is about to act
   * on, stale, with nothing to say so. Two lists of the same thing is how they came to
   * disagree; there is one now.
   */
  const refreshLeaveViews = () => {
    for (const key of [
      "leave-requests", "leave-holiday-days", "leave-sick-unpaid-days",
      "leave-board-only", "headcount-allocations",
    ]) {
      qc.invalidateQueries({ queryKey: [key] });
    }
  };

  const create = async () => {
    if (!employeeId) return;
    // Checked here and not only on the button, because this is where the row is
    // written. A range nobody can take used to insert an APPROVED request, write
    // nothing to the board, and report "Booked and written to the board".
    const problem = leaveRangeProblem(start, end, draft);
    if (problem) { toast.error(problem); return; }
    setBusy(true);
    try {
      const { data, error } = await (supabase as any).from("leave_requests").insert({
        employee_id: employeeId, kind, start_date: start, end_date: end,
        working_days: draft.workingDays, note: note.trim() || null,
        requested_by: user?.id ?? null,
        status: "approved", decided_by: user?.id ?? null, decided_at: new Date().toISOString(),
      }).select("id, employee_id, kind, start_date, end_date").single();
      if (error) throw error;

      // If this throws, the booking row is already saved. Said out loud rather than
      // rolled back, because the row is the record of intent and losing it silently is
      // worse than a warning to press Re-apply.
      let written: LeaveWriteResult;
      try {
        written = await applyToRecords(data as Req);
      } catch (e) {
        toast.warning(`Booked, but the board and payroll records did not save: ${(e as Error).message}`);
        qc.invalidateQueries({ queryKey: ["leave-requests"] });
        return;
      }

      // Built from what came back, not from having reached this line.
      const said = describeLeaveWrite(written);
      if (said.ok) toast.success(said.message);
      else toast.warning(said.message);
      setShowNew(false); setEmployeeId(""); setStart(""); setEnd(""); setNote("");
      refreshLeaveViews();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const decide = async (r: Req, approve: boolean) => {
    setBusy(true);
    try {
      // Pending rows are the ones employees ask for from their phone (BLOCO 194), plus
      // a handful raised before booking here became immediate. Approving writes the
      // board and payroll records; the employee is told either way (trigger).
      let said: { ok: boolean; message: string } | null = null;
      if (approve) {
        // The same guard the form has. Approving an old row never had one, so a range
        // nobody can take could be marked approved with nothing written anywhere and
        // "Approved and written to the board" on screen.
        const days = leaveDays(r.start_date, r.end_date, patternOf(r.employee_id));
        const problem = leaveRangeProblem(r.start_date, r.end_date, days);
        if (problem) { toast.error(problem); return; }
        said = describeLeaveWrite(await applyToRecords(r));
      }
      const { error } = await (supabase as any).from("leave_requests")
        .update({ status: approve ? "approved" : "rejected", decided_by: user?.id ?? null, decided_at: new Date().toISOString() })
        .eq("id", r.id);
      if (error) throw error;
      if (!approve) toast.success("Rejected");
      else if (said?.ok) toast.success(said.message);
      else toast.warning(said?.message ?? "Approved, but nothing was written.");
      refreshLeaveViews();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const row = (r: Req) => {
    const p = person.get(r.employee_id);
    const d = leaveDays(r.start_date, r.end_date, patternOf(r.employee_id));
    return (
      <TableRow key={r.id}>
        <TableCell className="font-medium">{p?.full_name ?? "Unknown"}</TableCell>
        <TableCell><Badge variant="outline" className="text-2xs">{KIND_LABEL[r.kind]}</Badge></TableCell>
        <TableCell className="text-xs">{r.start_date} → {r.end_date}</TableCell>
        <TableCell className={`text-right font-figure text-xs tabular-nums ${d.workingDays == null ? "text-destructive-strong" : ""}`}>
          {describeLeaveDays(d)}
        </TableCell>
        <TableCell className="max-w-[220px] truncate text-2xs text-muted-foreground">{r.note ?? "—"}</TableCell>
        <TableCell className="text-right">
          {r.status === "pending" ? (
            canDecide && (
              <span className="flex justify-end gap-1.5">
                <Button size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => decide(r, false)}>
                  <X className="mr-1 h-3.5 w-3.5" />Reject
                </Button>
                <Button size="sm" className="h-7" disabled={busy} onClick={() => decide(r, true)}>
                  <Check className="mr-1 h-3.5 w-3.5" />Approve
                </Button>
              </span>
            )
          ) : (
            <Badge variant={r.status === "approved" ? "default" : "outline"} className="text-2xs capitalize">{r.status}</Badge>
          )}
        </TableCell>
      </TableRow>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <BackButton />
        <WorkforceTabs />

        <ModuleHeader
          title="Annual Leave"
          description={`Holidays & Unpaid Leave · leave year ${year.from} → ${year.to}`}
        >
          <Button size="sm" variant="secondary" onClick={() => setShowNew((v) => !v)}>
            <Plus className="mr-1.5 h-4 w-4" /> Book leave
          </Button>
        </ModuleHeader>

        {showNew && (
          <Card>
            <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="lg:col-span-2">
                <Label className="text-xs">Employee</Label>
                <Select value={employeeId} onValueChange={setEmployeeId}>
                  <SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Choose somebody" /></SelectTrigger>
                  <SelectContent>
                    {roster.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Type</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as Kind)}>
                  <SelectTrigger className="mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="holiday">Holiday</SelectItem>
                    <SelectItem value="unpaid">Unpaid</SelectItem>
                    <SelectItem value="sick">Sick</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label className="text-xs">From</Label><DateField value={start} onChange={(v) => setStart(v)} className="mt-1 h-9" /></div>
                <div><Label className="text-xs">To</Label><DateField value={end} onChange={(v) => setEnd(v)} className="mt-1 h-9" /></div>
              </div>
              <div className="lg:col-span-3">
                <Label className="text-xs">Note</Label>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1" placeholder="Optional" />
              </div>
              <div className="flex flex-col justify-end gap-2">
                {/* Worked out before anybody presses anything: a week off for a
                    Mon–Thu person is four days, and the form says so rather than
                    letting somebody find out after approval. */}
                {draft && (
                  <p className="text-2xs text-muted-foreground">
                    {describeLeaveDays(draft)} · {draft.calendarDays} calendar day{draft.calendarDays === 1 ? "" : "s"}
                  </p>
                )}
                {/* The reason is on screen before the press, not in a toast after
                    it: the commonest of these is a year typed wrong, and a disabled
                    button that does not say why reads as the app being broken. */}
                {rangeProblem && employeeId && start && end && (
                  <p className="text-2xs text-destructive">{rangeProblem}</p>
                )}
                <Button onClick={create} disabled={busy || !employeeId || !!rangeProblem}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Book leave
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {readFailed ? (
          <ReadFailed what="The leave record" onRetry={retryAll} />
        ) : reading ? (
          <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>
        ) : (
        <>
        {/* Compact, beside the figures rather than above them. Leave balances come off
            the board and never off the clock, so the gap matters here as provenance
            rather than as a warning about these numbers. */}
        <ClockCoverageNote todayIso={today} compact className="no-print" />

        {/* Booked ahead leads: it is the commitment nobody can take back, and the one
            figure that decides whether next month's board can be planned. */}
        <FigureRow>
          <Figure
            lead
            label="Booked days ahead"
            value={String(kpis.bookedAhead)}
            unit={kpis.bookedAhead === 1 ? "day" : "days"}
            hint="Approved and still to come"
          />
          <Figure label={`Taken since ${year.from.slice(8)}/${year.from.slice(5, 7)}`} value={String(kpis.takenThisYear)} unit="days" />
          <Figure label="Off today" value={String(kpis.offToday)} />
          <Figure label="Sick today" value={String(kpis.sickToday)} tone={kpis.sickToday > 0 ? "owed" : "neutral"} />
          <Figure label="Unpaid this year" value={String(kpis.unpaidThisYear)} unit="days" tone={kpis.unpaidThisYear > 0 ? "owed" : "neutral"} />
        </FigureRow>

        {byPattern.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-2xs font-bold uppercase tracking-widest text-muted-foreground">
                Entitlement by shift · {year.from} → {year.to}
              </h2>
              {isAdmin && (
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-2xs" onClick={() => setShowNewEnt(true)}>
                  <Plus className="h-3.5 w-3.5" /> New entitlement
                </Button>
              )}
            </div>
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Shift pattern</TableHead>
                      <TableHead className="text-right">People</TableHead>
                      <TableHead className="text-right">Taken</TableHead>
                      <TableHead className="text-right">Booked</TableHead>
                      <TableHead className="text-right">Remaining</TableHead>
                      <TableHead className="text-right">Annual total</TableHead>
                      <TableHead className="text-right">Bank hols</TableHead>
                      {isAdmin && <TableHead className="w-12"><span className="sr-only">Edit</span></TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {byPattern.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums">{p.people}</TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums">{p.taken}</TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums">{p.booked}</TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums">
                          {p.remaining == null ? <span className="text-muted-foreground">—</span> : p.remaining}
                        </TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums">
                          {/* BrightPay has not given the Mon–Fri or Sun figures, and nine
                              people are on those. "to confirm" asks for them; a zero
                              would quietly claim they have none. */}
                          {p.total ?? <span className="text-warning-strong">to confirm</span>}
                        </TableCell>
                        {/* Whether the entitlement already swallows the bank holidays
                            or they sit on top of it. Two patterns say no — Fri–Mon and
                            the Sunday crews — and paying either as though it said yes
                            is a real day, per person, per year. */}
                        <TableCell className="text-right text-2xs">
                          {p.bankHols == null ? <span className="text-muted-foreground">—</span>
                            : p.bankHols ? "included" : <span className="text-warning-strong">on top</span>}
                        </TableCell>
                        {isAdmin && (
                          <TableCell className="text-right">
                            <Button size="icon" variant="ghost" className="h-8 w-8"
                              aria-label={`Edit entitlement for ${p.name}`} onClick={() => setEditEntId(p.id)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        {isAdmin && editing && (
          <EditEntitlementDialog
            key={editing.id}
            entitlement={editing}
            onClose={() => setEditEntId(null)}
            onSaved={() => Promise.all([
              qc.invalidateQueries({ queryKey: ["leave-patterns"] }),
              qc.invalidateQueries({ queryKey: ["shift_patterns"] }),
            ])}
          />
        )}

        <Dialog open={showNewEnt} onOpenChange={(o) => { if (!entBusy) setShowNewEnt(o); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>New entitlement by shift</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ent-name">Pattern name</Label>
                <Input id="ent-name" value={entName} onChange={(e) => setEntName(e.target.value)}
                  placeholder="e.g. Mon–Thu days" autoComplete="off" />
              </div>
              <div className="space-y-1.5">
                <Label>Working days</Label>
                <div className="flex flex-wrap gap-2">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => {
                    const day = i + 1; // ISO weekday: 1 = Monday … 7 = Sunday
                    const on = entDays.includes(day);
                    return (
                      <button key={day} type="button"
                        onClick={() => setEntDays((d) => on ? d.filter((x) => x !== day) : [...d, day])}
                        className={`h-9 rounded-md border px-3 text-xs font-medium transition-colors ${
                          on ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:bg-accent"}`}>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ent-start">Starts</Label>
                  <Input id="ent-start" type="time" value={entStart} onChange={(e) => setEntStart(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ent-end">Ends</Label>
                  <Input id="ent-end" type="time" value={entEnd} onChange={(e) => setEntEnd(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ent-break">Break (min)</Label>
                  <Input id="ent-break" type="number" min={0} value={entBreak} onChange={(e) => setEntBreak(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ent-annual">Annual leave total (working days)</Label>
                <Input id="ent-annual" type="number" min={0} step="0.5" value={entAnnual}
                  onChange={(e) => setEntAnnual(e.target.value)} placeholder="e.g. 22.5" />
                <p className="text-2xs text-muted-foreground">
                  Counted in working days of this pattern, not calendar days — a week off Mon–Thu spends 4, not 7.
                </p>
              </div>
              <label className="flex items-center gap-2.5 text-xs">
                <Checkbox checked={entBankHols} onCheckedChange={(v) => setEntBankHols(v === true)} />
                Bank holidays are included in the annual total
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowNewEnt(false)} disabled={entBusy}>Cancel</Button>
              <Button onClick={createEntitlement} disabled={entBusy}>
                {entBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {uncovered.length > 0 && (
          <div>
            {/* Not a warning. The board is the day's plan and the fastest thing to
                reach when somebody does not turn up, so a day marked there is a
                decision already taken — not paperwork somebody forgot. It is listed
                because it counts, and it counts the same as an approved request. */}
            <h2 className="mb-2 text-2xs font-bold uppercase tracking-widest text-muted-foreground">
              Marked on the board ({uncovered.length})
            </h2>
            <Card>
              <CardContent className="divide-y p-0">
                {uncovered.slice(0, 20).map((d) => (
                  <div key={`${d.employee_id}-${d.on_date}`} className="flex items-center gap-2.5 px-3 py-2 text-xs">
                    <span className="font-medium">{person.get(d.employee_id)?.full_name ?? "Unknown"}</span>
                    <Badge variant="outline" className="text-2xs capitalize">{d.status}</Badge>
                    <span className="ml-auto font-figure text-2xs text-muted-foreground">{d.on_date}</span>
                  </div>
                ))}
                <p className="px-3 py-2 text-2xs text-muted-foreground">
                  Recorded straight on the headcount board rather than through a request. They count
                  the same — in the balance above and in the finance close — and need nothing else
                  doing. A request only adds who asked and who approved, for the days that want it.
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {whosOff.length > 0 && (
          <div>
            <h2 className="mb-2 text-2xs font-bold uppercase tracking-widest text-muted-foreground">
              Who is off · next two weeks
            </h2>
            <Card>
              <CardContent className="divide-y p-0">
                {whosOff.map((r) => (
                  <div key={`${r.employee_id}|${r.kind}|${r.start_date}`} className="flex items-center gap-2.5 px-3 py-2 text-xs">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${
                      r.kind === "sick" ? "bg-destructive" : r.kind === "unpaid" ? "bg-warning" : "bg-primary"}`} />
                    <span className="font-medium">{person.get(r.employee_id)?.full_name ?? "Unknown"}</span>
                    <Badge variant="outline" className="text-2xs">{KIND_LABEL[r.kind]}</Badge>
                    <span className="ml-auto font-figure text-2xs text-muted-foreground">
                      {r.start_date === r.end_date ? r.start_date : `${r.start_date} → ${r.end_date}`}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {balances.length > 0 && (
          <div>
            <h2 className="mb-2 text-2xs font-bold uppercase tracking-widest text-muted-foreground">
              Holiday balance · leave year {year.from} → {year.to}
              <span className="ml-2 font-normal normal-case tracking-normal text-muted-foreground">
                counted from the attendance record, the same days the finance close counts
              </span>
            </h2>
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead><TableHead>Pattern</TableHead>
                      <TableHead className="text-right">Taken</TableHead>
                      <TableHead className="text-right">Booked</TableHead>
                      <TableHead className="text-right">Remaining</TableHead>
                      <TableHead className="text-right">Entitlement</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {balances.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell className="font-medium">{b.name}</TableCell>
                        <TableCell className="text-2xs text-muted-foreground">{b.pattern ?? "no rota"}</TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums">{b.taken}</TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums">{b.booked}</TableCell>
                        {/* No entitlement on file is not "no days left" — it is nobody
                            having told us how many there are. BrightPay has not given
                            the Mon–Fri or Sun figures yet. */}
                        <TableCell className={`text-right font-figure text-xs font-semibold tabular-nums ${
                          b.remaining == null ? "text-muted-foreground"
                            : b.remaining < 0 ? "text-destructive-strong" : ""}`}>
                          {b.remaining == null ? "not set" : b.remaining}
                        </TableCell>
                        <TableCell className="text-right font-figure text-xs tabular-nums text-muted-foreground">
                          {b.total ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        {absenceCounts.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <h2 className="mb-2 text-2xs font-bold uppercase tracking-widest text-muted-foreground">
                Sickness
                <span className="ml-2 font-normal normal-case tracking-normal text-muted-foreground">
                  days on the attendance record, not requests — a sick day is rarely booked ahead
                </span>
              </h2>
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead className="text-right">This year</TableHead>
                        <TableHead className="text-right">12 months</TableHead>
                        {/* Spells, because five days in one go and five days across
                            the year both count five and only one is a pattern. */}
                        <TableHead className="text-right">Spells</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {absenceCounts.filter((r) => r.sickRolling > 0).map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-right font-figure text-xs tabular-nums">{r.sickYear}</TableCell>
                          <TableCell className="text-right font-figure text-xs font-semibold tabular-nums">{r.sickRolling}</TableCell>
                          <TableCell className={`text-right font-figure text-xs tabular-nums ${
                            r.sickSpells >= 4 ? "text-warning-strong" : "text-muted-foreground"}`}>
                            {r.sickSpells}
                          </TableCell>
                        </TableRow>
                      ))}
                      {absenceCounts.every((r) => r.sickRolling === 0) && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-xs text-muted-foreground">
                            Nobody has been off sick
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>

            <div>
              <h2 className="mb-2 text-2xs font-bold uppercase tracking-widest text-muted-foreground">
                Unpaid leave
                <span className="ml-2 font-normal normal-case tracking-normal text-muted-foreground">
                  agreed and unpaid — not an absence nobody agreed to
                </span>
              </h2>
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead className="text-right">This year</TableHead>
                        <TableHead className="text-right">12 months</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {absenceCounts.filter((r) => r.unpaidRolling > 0).map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-right font-figure text-xs tabular-nums">{r.unpaidYear}</TableCell>
                          <TableCell className="text-right font-figure text-xs font-semibold tabular-nums">{r.unpaidRolling}</TableCell>
                        </TableRow>
                      ))}
                      {absenceCounts.every((r) => r.unpaidRolling === 0) && (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center text-xs text-muted-foreground">
                            Nobody has taken unpaid leave
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Only shown when something is actually waiting. Booking leave here approves
            it at once; what lands in this queue now is what employees ask for from the
            employee portal (BLOCO 194), oldest first, for Approve or Reject. */}
        {pending.length > 0 && (
          <div>
            <h2 className="mb-2 text-2xs font-bold uppercase tracking-widest text-muted-foreground">
              Waiting for a decision ({pending.length}) · asked for by employees
            </h2>
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead><TableHead>Type</TableHead><TableHead>Dates</TableHead>
                      <TableHead className="text-right">Length</TableHead><TableHead>Note</TableHead><TableHead />
                    </TableRow>
                  </TableHeader>
                  {/* Oldest first: whoever has waited longest is at the top. */}
                  <TableBody>{pending.map(row)}</TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        {decided.length > 0 && (
          <div>
            <h2 className="mb-2 text-2xs font-bold uppercase tracking-widest text-muted-foreground">Decided</h2>
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead><TableHead>Type</TableHead><TableHead>Dates</TableHead>
                      <TableHead className="text-right">Length</TableHead><TableHead>Note</TableHead><TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>{decided.map(row)}</TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}
        </>
        )}

        <p className="flex items-start gap-1.5 text-2xs text-muted-foreground">
          <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Two ways in, one record. Marking somebody off on the headcount board counts immediately —
          it is the day's plan and the quickest thing to reach when somebody does not turn up.
          A request adds who asked and who approved, and writes the same days when it is approved.
          Either way the balance above and the finance close read the same attendance record.
          Days are counted against the person's rota: a week off for a Mon–Thu crew is four days,
          not seven.
        </p>
      </div>
    </DashboardLayout>
  );
}
