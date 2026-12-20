import { useCallback, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { toast } from "sonner";
import { replacedAbsence } from "@/lib/halfDay";
import { attendanceForDay, attendanceForStatus, attendanceFromBoard } from "@/lib/attendanceFromBoard";
import { copyableDays, rowsToCopy, type BoardPlacement, type CopyableDay } from "@/lib/copyBoard";
import { dropReceipt, readReceipt, saveReceipt, type CopyReceipt } from "@/lib/copyUndo";
import { claimsLeadership, isTeamLeader, keepsLeadership } from "@/lib/leaderMark";
import { isOffRota, statusForPlacement, type RotaCover } from "@/lib/rotaStatus";
import { useShiftPatterns, useShiftHistory, worksOn, resolveShiftOn, type ShiftPosition } from "./useWorkforce";
import { planMatrixDelete, type MatrixSavePerson } from "@/lib/matrixSave";
import type { PreviousPlace } from "@/lib/headcountSuggestions";
import { boardSlotOf, type CancelledAskRow, type ConfirmedAsk, type ReservePromotion } from "@/lib/boardOvertime";
import { applyLineOrder, type LineOrder } from "@/lib/lineOrder";

export type HeadcountArea = {
  id: string;
  name: string;
  /** production | support — what the totals count it as. */
  kind: string;
  /** Which block of the board it is drawn in. Display only; `kind` still counts. */
  section: string;
  /** The department this area's work belongs to. */
  department: string | null;
  /** What the company spreadsheet calls this column. Null means use `name`. */
  sheet_label?: string | null;
  /** Areas sharing this print as one column — Capsules 1 and 2 are "Pill line". */
  sheet_group?: string | null;
  sort_order: number;
  active: boolean;
};

export type HeadcountEmployee = {
  id: string;
  full_name: string;
  shift_group: string | null;
  department: string | null;
  /** The job — "Team Leader" lives here, not in `department`. See `isTeamLeader`. */
  position?: string | null;
  /** Which rota they are on. Null means unrecorded, which is not the same as off. */
  shift_pattern_id: string | null;
  /** First day at work. Before it the rota does not have them due (`notStartedOn`). */
  started_on?: string | null;
  /** O número de funcionário. Separa no ecrã duas pessoas com o mesmo nome. */
  employee_ref?: string | null;
  /**
   * The other spellings the company spreadsheet uses for this person, comma separated.
   *
   * The factory's own headcount sheet is typed by hand every morning and calls people
   * what the line calls them: "LUCAS GLOR" for Lucas Gloor, "GYOVANI" for Giovany Gava,
   * "Gimenez" for Gabriel Chimenez. No matching rule should guess at those, and the
   * office should not have to place the same four people by hand every month — so the
   * spelling is written down once, on the person, and the import reads it.
   *
   * Same idea and same shape as `headcount_areas.sheet_label`, which already does this
   * for the columns.
   */
  sheet_aliases?: string | null;
  /**
   * Set only on somebody who has left: their last day. Active people are read without
   * it, so its presence on a card is what says "this person has gone".
   */
  left_on?: string | null;
};

export type Allocation = {
  id: string;
  on_date: string;
  shift: string;
  employee_id: string;
  area_id: string | null;
  status: string;
  half_day: boolean | null;
  /** How much of a part day is holiday: 0.5 or 0.75. Empty means a half. */
  holiday_portion?: number | null;
  /** They came in and went home early, at this time. Null means they worked the shift out. */
  left_early_at: string | null;
  /** They came in after the shift started, at this time. Null means they were in on time. */
  arrived_late_at: string | null;
  /** Why they came in late, as the supervisor typed it (BLOCO 139). Cleared with the time. */
  arrived_late_reason?: string | null;
  /** Why they went home early, as the supervisor typed it (BLOCO 139). Cleared with the time. */
  left_early_reason?: string | null;
  note: string | null;
  /** Leads this area on this day. A line can lead differently tomorrow. */
  is_leader: boolean | null;
  /** The name exactly as the SharePoint sheet writes it. Shown before full_name. */
  sheet_name?: string | null;
  sheet_start_time?: string | null;
  sheet_tag?: string | null;
  /** Set on a row the overtime bridge made for that ask (BLOCO 93); null on planned rows. */
  overtime_request_id?: string | null;
};

/**
 * How a day counts on the board.
 *
 * `absence` was one of these and said only "did not come in", which left the reason
 * to be guessed by whoever read it later — and the reason is what decides whether the
 * day is paid. It is now `unpaid`, with `sick` beside it, so the board records the
 * two separately at the moment somebody knows which it was.
 */
/**
 * `other_department`: in today, paid, working their shift for another department of
 * the company rather than on this board's lines — lent to the warehouse for the day,
 * say. Like Training it is neither an absence nor a place on a line: payroll reads it
 * as `present`, and it is not in "Total staff in Production".
 */
export type AllocStatus = "assigned" | "overtime" | "sick" | "unpaid" | "holiday" | "training" | "other_department";

/** Areas that make up the board columns (production first, then support). */
export function useHeadcountAreas() {
  return useQuery({
    queryKey: ["headcount-areas"],
    queryFn: async (): Promise<HeadcountArea[]> => {
      // `as any`: the two sheet columns are newer than the generated types, which is
      // the same reason the rest of this file casts.
      const { data, error } = await (supabase as any)
        .from("headcount_areas")
        .select("id,name,kind,section,department,sort_order,active,sheet_label,sheet_group")
        .eq("active", true)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return ((data ?? []) as HeadcountArea[]).sort(
        (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
      );
    },
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Every area's name by id, the switched-off ones included.
 *
 * `useHeadcountAreas` is the board's columns and so reads `active = true`, which is
 * right for drawing a board and wrong for reading one back: Pill Line is inactive and
 * still holds 101 placements, 2 to 4 of them a day into October. A screen counting
 * what was worked needs to be able to name an area it would never offer.
 */
export function useAllAreaNames() {
  return useQuery({
    queryKey: ["headcount-area-names"],
    queryFn: async (): Promise<Map<string, string>> => {
      const { data, error } = await supabase
        .from("headcount_areas")
        .select("id,name");
      if (error) throw error;
      return new Map(((data ?? []) as { id: string; name: string }[]).map((a) => [a.id, a.name]));
    },
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Who is due in on this shift, on this day.
 *
 * It used to be `shift_group = 'Day'` and nothing else — the date was on the screen
 * but not in the question. On a Sunday that listed all 68 people of the Day crew as
 * eligible, when no Mon–Thu rota covers Sunday and the 38 people actually in are the
 * Fri–Mon crew. A board that names 68 people who are at home is worse than an empty
 * one, because somebody will allocate them.
 *
 * Two rules, both borrowed from the Workforce board rather than rewritten, so there
 * is one definition of "is this person in today" in the codebase:
 *
 * - `worksOn` — the rota's weekdays must include this one. Someone with no rota
 *   recorded is kept: that is unknown, not off, and dropping them would quietly
 *   shrink the headcount.
 * - `resolveShiftOn` — the shift they held *on that date*, not the one they hold
 *   now. Somebody moved from nights to days in August was on nights in July, and
 *   July's board has to keep saying so.
 */
/**
 * A person's shift group, folded onto the board it belongs to.
 *
 * `daily_allocations.shift` only accepts Day, Night and Weekend — there is no
 * warehouse shift. Somebody on `Warehouse Day` works days and has to appear on the
 * day board; without this fold the allocation was saved as 'Day' and then nobody saw
 * it, because the roster looked for `shift_group = 'Day'` exactly.
 */
/**
 * Which board somebody is drawn on. Two boards, not five.
 *
 * The crews are Day, Night, Weekend, Warehouse Day and Warehouse Weekend, and the
 * board used to have one per crew. That is not how the factory plans: their own
 * headcount sheets draw a single sheet per day carrying everybody whose shift runs
 * while the lines do — the Fri–Mon crew beside the Mon–Thu crew beside the warehouse —
 * and only the night crew is planned apart.
 *
 * Splitting them cost more than it explained. The Weekend board held 45 rows against
 * the Day board's 1516, thirty-one of them duplicates of a day already on Day; a
 * weekend-crew person's approved holiday landed there alone while the board people
 * read showed them missing; and the Day picker would not offer a Fri–Mon name, so
 * nobody could place a Saturday call-in on the board their own allocation was on.
 *
 * The crew has not stopped mattering — it says which days somebody is due in, and it
 * is shown on their card. It just is not a separate wall chart.
 */
export function boardShiftFor(shiftGroup: string | null | undefined): string | null {
  if (!shiftGroup) return null;
  return shiftGroup === "Night" ? "Night" : "Day";
}

/** The crew, short enough for a badge on a card. Null for the plain day shift. */
export function crewBadge(shiftGroup: string | null | undefined): string | null {
  if (!shiftGroup) return null;
  if (shiftGroup === "Weekend") return "FRI–MON";
  if (shiftGroup === "Warehouse Weekend") return "WH FRI–MON";
  if (shiftGroup === "Warehouse Day") return "WH";
  if (shiftGroup === "Night") return "NIGHT";
  return null;
}

/**
 * The ISO weekdays somebody is due in: their pattern's, or else their crew's.
 *
 * A person with no pattern on file used to count as due every day. For the Fri–Mon
 * crews that put a weekend crew under "Not placed yet" on every Tuesday — 13/10 had
 * a column of FRI–MON badges there, people whose own card said they were at home. The
 * crew already says which days: it is what the FRI–MON badge reads. The other crews
 * (Day, Night, Warehouse Day) do not name their days, so without a pattern they stay
 * due every day — guessing would hide somebody who is in.
 */
const CREW_DAYS: Record<string, number[]> = {
  Weekend: [5, 6, 7, 1],
  "Warehouse Weekend": [5, 6, 7, 1],
};

export function dueDaysOf(
  shiftGroup: string | null | undefined,
  pattern: { days: number[] | null } | null | undefined,
): number[] | null {
  if (pattern) return pattern.days ?? [];
  return (shiftGroup && CREW_DAYS[shiftGroup]) || null;
}

/**
 * Active people with no crew on file on this date.
 *
 * The roster sorts everybody onto a board by crew, and `boardShiftFor(null)` is null,
 * so a person with no crew was on neither board's roster: not in a column, not under
 * "Not placed yet", nowhere. The sheet import creates exactly these people ("Created
 * active, with no crew on file"). They are listed apart rather than given a crew,
 * because which board they belong on is a decision nobody has made yet.
 */
export function withNoCrewOn<T extends Pick<HeadcountEmployee, "id" | "shift_group" | "shift_pattern_id">>(
  everyone: T[],
  history: ShiftPosition[] | undefined,
  onDate: string,
): T[] {
  return everyone.filter((e) => boardShiftFor(resolveShiftOn(history, e, onDate).shift_group) === null);
}

/**
 * Who the board can draw on a date: everybody active, plus anybody who has left, up to
 * and including their last day.
 *
 * A leaver keeps the days they worked. Before, the board read active people only, so
 * on 01/09 Ramon Oliveira and five others were on the Night board's lines in the
 * database and nowhere on the screen — the board of a day that has happened lied
 * about who was there. Three duplicate records deactivated on 11–12/10 did the same
 * to the days booked on them.
 *
 * Only up to their last day. After it there is nothing true to draw, and nobody can
 * place them there: the pickers, the trays and the copy all still read active people.
 * A leaver with no leaving date stays off every board, because "when" is the thing
 * this rule turns on and nobody has said it.
 */
export function boardPeopleOn<T extends { id: string; left_on?: string | null }>(
  active: ReadonlyMap<string, T>,
  leavers: readonly T[],
  onDate: string,
): Map<string, T> {
  const out = new Map(active);
  for (const p of leavers) {
    if (p.left_on && onDate <= p.left_on && !out.has(p.id)) out.set(p.id, p);
  }
  return out;
}

/**
 * Give each Team Leader just written onto a board the mark of the line they stand on,
 * when nobody holds it. `claimsLeadership` is the rule; this only reads what it needs
 * and writes one person at a time, so a column reached twice is only claimed once.
 * Returns the error message, or null.
 */
async function markTeamLeaders(
  onDate: string,
  shift: string,
  placed: Array<{ employee_id: string; area_id: string | null; status: AllocStatus }>,
): Promise<string | null> {
  const working = placed.filter((p) => p.area_id && (p.status === "assigned" || p.status === "overtime"));
  if (!working.length) return null;
  const { data: jobs, error: jobErr } = await supabase
    .from("employees").select("id,position,department").in("id", working.map((p) => p.employee_id));
  if (jobErr) return jobErr.message;
  const leaders = new Set(
    ((jobs ?? []) as Array<{ id: string; position: string | null; department: string | null }>)
      .filter(isTeamLeader).map((e) => e.id),
  );
  const mine = working.filter((p) => leaders.has(p.employee_id));
  if (!mine.length) return null;
  const { data: held, error: heldErr } = await supabase
    .from("daily_allocations").select("area_id")
    .eq("on_date", onDate).eq("shift", shift).eq("is_leader", true);
  if (heldErr) return heldErr.message;
  const taken = new Set(((held ?? []) as Array<{ area_id: string | null }>).map((r) => r.area_id));
  for (const p of mine) {
    if (!claimsLeadership({ teamLeader: true, areaId: p.area_id, status: p.status, columnTaken: taken.has(p.area_id) })) continue;
    const { error } = await supabase
      .from("daily_allocations").update({ is_leader: true })
      .eq("on_date", onDate).eq("shift", shift).eq("employee_id", p.employee_id);
    if (error && !/one_leader_per_area/.test(error.message ?? "")) return error.message;
    taken.add(p.area_id);
  }
  return null;
}

/**
 * Staff of a department outside production (Warehouse AC1) are not on the Headcount
 * roster; they appear only once a saved allocation (e.g. an overtime booking) puts them there.
 */
export function outsideProduction(e: { department: string | null }): boolean {
  return /warehouse\s*-?\s*ac\s*1/i.test(e.department ?? "");
}

/**
 * Somebody whose first day is after `onDate` is not due on that day's board. On
 * 14/12 starters with `started_on` 17/12 (first rota day Fri 18/12) sat in "Not
 * placed yet", and in the dashboard's Not placed count, from the day they were added.
 * A saved allocation still draws them (`boardById` is unchanged): that is a fact.
 */
export function notStartedOn(e: { started_on?: string | null }, onDate: string): boolean {
  return !!e.started_on && e.started_on > onDate;
}

export function useShiftRoster(shift: string, onDate: string, showAll = false) {
  const { data: patterns } = useShiftPatterns();
  const { data: history } = useShiftHistory();

  const { data: everyone, isLoading, isError } = useQuery({
    queryKey: ["headcount-roster-all"],
    queryFn: async (): Promise<HeadcountEmployee[]> => {
      const { data, error } = await supabase
        .from("employees")
        .select("id,full_name,employee_ref,shift_group,department,position,shift_pattern_id,sheet_aliases,started_on")
        .eq("active", true)
        .order("full_name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as HeadcountEmployee[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const data = useMemo(() => {
    const patternById = new Map((patterns ?? []).map((p) => [p.id, p]));
    // Midday, so a timezone an hour either side cannot move the weekday.
    const day = new Date(`${onDate}T12:00:00`);
    return (everyone ?? []).filter((e) => {
      if (outsideProduction(e)) return false;
      if (notStartedOn(e, onDate)) return false;
      const held = resolveShiftOn(history, e, onDate);
      if (boardShiftFor(held.shift_group) !== shift) return false;
      if (showAll) return true;
      const pattern = held.shift_pattern_id ? patternById.get(held.shift_pattern_id) ?? null : null;
      const days = dueDaysOf(held.shift_group, pattern);
      return !days || worksOn(days, day);
    });
  }, [everyone, patterns, history, shift, onDate, showAll]);

  /**
   * Everyone active, by id — not only whoever is eligible today.
   *
   * The board draws its columns from the saved allocations, and an allocation for
   * somebody who is not eligible today is still a fact: somebody put them there.
   * Before, anyone outside the roster vanished from the screen while still counting
   * in the totals — the board read "20 support" with the warehouse column at zero.
   */
  const byId = useMemo(
    () => new Map((everyone ?? []).map((e) => [e.id, e])),
    [everyone],
  );

  /**
   * Everyone on this shift, whether or not the rota puts them in today.
   *
   * The picker needs the wider list: nobody is fixed to a line, and a Saturday call-in
   * or tomorrow's plan has to be placeable. A picker that offers nobody on a day
   * nobody is rostered is a picker that cannot be used to change the roster. Each
   * person carries whether the rota covers the day, so placing an off-rota person is
   * a visible decision rather than a silent one.
   */
  const onShift = useMemo(() => {
    const patternById = new Map((patterns ?? []).map((p) => [p.id, p]));
    const day = new Date(`${onDate}T12:00:00`);
    return (everyone ?? [])
      .filter((e) => !outsideProduction(e) && boardShiftFor(resolveShiftOn(history, e, onDate).shift_group) === shift)
      .map((e) => {
        const held = resolveShiftOn(history, e, onDate);
        const pattern = held.shift_pattern_id ? patternById.get(held.shift_pattern_id) ?? null : null;
        const days = dueDaysOf(held.shift_group, pattern);
        return { ...e, offRota: !!days && !worksOn(days, day) };
      });
  }, [everyone, patterns, history, shift, onDate]);

  const noCrew = useMemo(() => withNoCrewOn((everyone ?? []).filter((e) => !outsideProduction(e) && !notStartedOn(e, onDate)), history, onDate), [everyone, history, onDate]);

  // Read apart from the roster, so nothing that offers or places a person can see them.
  const { data: leavers } = useQuery({
    queryKey: ["headcount-leavers"],
    queryFn: async (): Promise<HeadcountEmployee[]> => {
      const { data, error } = await supabase
        .from("employees")
        .select("id,full_name,employee_ref,shift_group,department,position,shift_pattern_id,sheet_aliases,left_on")
        .eq("active", false)
        .not("left_on", "is", null);
      if (error) throw error;
      return (data ?? []) as HeadcountEmployee[];
    },
    staleTime: 5 * 60 * 1000,
  });

  /** Everybody whose saved allocation the board draws on this date. See `boardPeopleOn`. */
  const boardById = useMemo(() => boardPeopleOn(byId, leavers ?? [], onDate), [byId, leavers, onDate]);

  return { data, byId, boardById, onShift, noCrew, isLoading, isError };
}

/**
 * Whether the rota puts somebody on this board, on this day.
 *
 * The roster already works this out to decide who to offer; this exposes the same
 * answer to the writers, so a placement outside the rota is saved as overtime instead
 * of relying on somebody remembering to drag the name onto the Overtime card.
 *
 * Uses `resolveShiftOn` for the same reason the roster does: the crew somebody held on
 * that date, not the one they hold now. Backfilling July must not be judged against an
 * August rota change.
 */
export function useRotaCover() {
  const { data: patterns } = useShiftPatterns();
  const { data: history } = useShiftHistory();
  const { data: everyone } = useQuery({
    queryKey: ["headcount-roster-all"],
    queryFn: async (): Promise<HeadcountEmployee[]> => {
      const { data, error } = await supabase
        .from("employees")
        .select("id,full_name,employee_ref,shift_group,department,position,shift_pattern_id,sheet_aliases,started_on")
        .eq("active", true)
        .order("full_name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as HeadcountEmployee[];
    },
    staleTime: 5 * 60 * 1000,
  });

  // Takes the date as an argument rather than closing over one: the sheet import
  // commits a month in a single call, and every row is a different weekday.
  return useCallback(
    (employeeId: string, onDate: string, shift: string): RotaCover => {
      const person = (everyone ?? []).find((e) => e.id === employeeId);
      if (!person) return { known: false, coversDay: false, onThisBoard: true };
      const held = resolveShiftOn(history, person, onDate);
      const pattern = held.shift_pattern_id
        ? (patterns ?? []).find((p) => p.id === held.shift_pattern_id) ?? null
        : null;
      const days = dueDaysOf(held.shift_group, pattern);
      return {
        known: !!days,
        // Midday, so a timezone an hour either side cannot move the weekday.
        coversDay: !!days && worksOn(days, new Date(`${onDate}T12:00:00`)),
        onThisBoard: boardShiftFor(held.shift_group) === shift,
      };
    },
    [everyone, patterns, history],
  );
}

export function useAllocations(onDate: string, shift: string) {
  return useQuery({
    queryKey: ["headcount-allocations", onDate, shift],
    queryFn: async (): Promise<Allocation[]> => {
      const { data, error } = await supabase
        .from("daily_allocations")
        .select("id,on_date,shift,employee_id,area_id,status,half_day,holiday_portion,left_early_at,arrived_late_at,arrived_late_reason,left_early_reason,note,is_leader,sheet_name,sheet_start_time,sheet_tag,overtime_request_id")
        .eq("on_date", onDate)
        .eq("shift", shift);
      if (error) throw error;
      return (data ?? []) as Allocation[];
    },
  });
}

const plusOneDay = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Confirmed overtime that belongs to this board, by employee: the source the board's
 * hours are laid over (`boardOvertime.ts`). Read from the answers themselves, so an
 * ask edited or cancelled after it was confirmed is read as it now stands.
 *
 * Kept fresh three ways: a change to an answer or to the board arrives by realtime
 * (once BLOCO 106 puts those tables in the publication), the query refetches every
 * 30 seconds and on focus, and a failure here never takes the board down with it — it
 * falls back to the shift hours the board always showed.
 */
export function useConfirmedOvertime(onDate: string, shift: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ["headcount-confirmed-overtime"] });
      void qc.invalidateQueries({ queryKey: ["headcount-allocations"] });
    };
    const channel = supabase
      .channel(`board_overtime_${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "overtime_responses" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_allocations" }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [qc]);

  return useQuery({
    queryKey: ["headcount-confirmed-overtime", onDate, shift],
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<Map<string, ConfirmedAsk[]>> => {
      const out = new Map<string, ConfirmedAsk[]>();
      // A night board reaches into the next morning, so its 02:00 ask is on the next date.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("overtime_responses")
        .select("request_id,employee_id,overtime_requests!inner(on_date,starts_at,ends_at,status),overtime_outcomes(outcome)")
        .eq("decision", "accepted")
        .in("overtime_requests.on_date", [onDate, plusOneDay(onDate)])
        .neq("overtime_requests.status", "cancelled");
      if (error) {
        console.warn("[headcount] confirmed overtime not read; board shows shift hours only:", error.message);
        return out;
      }
      type Row = {
        request_id: string; employee_id: string;
        overtime_requests: { on_date: string; starts_at: string; ends_at: string; status: string } | null;
        overtime_outcomes: { outcome: string }[] | { outcome: string } | null;
      };
      for (const r of (data ?? []) as Row[]) {
        const q = r.overtime_requests;
        if (!q) continue;
        // Somebody who dropped out no longer holds the hours (the same rule as the places).
        const outcomes = Array.isArray(r.overtime_outcomes) ? r.overtime_outcomes : r.overtime_outcomes ? [r.overtime_outcomes] : [];
        if (outcomes.some((o) => o.outcome !== "attended")) continue;
        const slot = boardSlotOf(q.on_date, q.starts_at);
        if (slot.date !== onDate || slot.shift !== shift) continue;
        const list = out.get(r.employee_id) ?? [];
        list.push({ request_id: r.request_id, employee_id: r.employee_id, on_date: q.on_date, starts_at: q.starts_at, ends_at: q.ends_at });
        out.set(r.employee_id, list);
      }
      return out;
    },
  });
}

/**
 * Accepted answers for this board that were then cancelled (`cancelledOnBoard` picks
 * this board's out), with what the panel needs beside them: each person's linked login,
 * to tell a supervisor's cancel from their own; the bookings on the same asks, to find
 * the reserve moved up; and the names of both, since a reserve may not be on this
 * board's roster. Under the confirmed-overtime key, so the same realtime refresh
 * reaches it: a cancel takes the person off `daily_allocations`, which fires it.
 * A failure here only hides the list.
 */
export function useCancelledOvertime(onDate: string, shift: string) {
  return useQuery({
    queryKey: ["headcount-confirmed-overtime", "cancelled", onDate, shift],
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<{ rows: CancelledAskRow[]; promotions: ReservePromotion[]; names: Map<string, string> }> => {
      const none = { rows: [], promotions: [], names: new Map<string, string>() };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = supabase as any;
      const { data, error } = await db
        .from("overtime_responses")
        .select("request_id,employee_id,overtime_requests!inner(on_date,starts_at,ends_at,status),overtime_outcomes!inner(outcome,recorded_at,recorded_by,note)")
        .eq("decision", "accepted")
        .in("overtime_requests.on_date", [onDate, plusOneDay(onDate)])
        .neq("overtime_requests.status", "cancelled")
        .in("overtime_outcomes.outcome", ["cancelled", "cancelled_in_time", "cancelled_late"]);
      if (error) {
        console.warn("[headcount] cancelled overtime not read:", error.message);
        return none;
      }
      type Outcome = { outcome: string; recorded_at: string; recorded_by: string | null; note: string | null };
      type Row = {
        request_id: string; employee_id: string;
        overtime_requests: { on_date: string; starts_at: string; ends_at: string } | null;
        overtime_outcomes: Outcome[] | Outcome | null;
      };
      const raw = ((data ?? []) as Row[]).flatMap((r) => {
        const q = r.overtime_requests;
        const o = Array.isArray(r.overtime_outcomes) ? r.overtime_outcomes[0] : r.overtime_outcomes;
        return q && o ? [{ r, q, o }] : [];
      });
      if (raw.length === 0) return none;

      // Who else is booked on those asks: the reserve moved up is among them.
      const { data: booked, error: bookedErr } = await db
        .from("overtime_responses")
        .select("request_id,employee_id,decided_at")
        .in("request_id", [...new Set(raw.map((x) => x.r.request_id))])
        .eq("decision", "accepted")
        .not("decided_at", "is", null);
      if (bookedErr) console.warn("[headcount] who took a cancelled place not read:", bookedErr.message);
      const promotions = (booked ?? []) as ReservePromotion[];

      const ids = [...new Set([...raw.map((x) => x.r.employee_id), ...promotions.map((p) => p.employee_id)])];
      const { data: people, error: peopleErr } = await supabase
        .from("employees")
        .select("id,full_name,user_id")
        .in("id", ids);
      if (peopleErr) console.warn("[headcount] names for cancelled overtime not read:", peopleErr.message);
      const loginOf = new Map<string, string | null>();
      const names = new Map<string, string>();
      for (const p of (people ?? []) as { id: string; full_name: string; user_id: string | null }[]) {
        loginOf.set(p.id, p.user_id);
        names.set(p.id, p.full_name);
      }

      const rows = raw.map(({ r, q, o }): CancelledAskRow => ({
        request_id: r.request_id, employee_id: r.employee_id,
        on_date: q.on_date, starts_at: q.starts_at, ends_at: q.ends_at,
        outcome: o.outcome, recorded_at: o.recorded_at, note: o.note,
        recorded_by: o.recorded_by, employee_user_id: loginOf.get(r.employee_id) ?? null,
      }));
      return { rows, promotions, names };
    },
  });
}

/**
 * The last earlier day this board had somebody working, with where each one stood.
 * Read only to suggest the day on screen; nothing is written until somebody saves it,
 * through the same copy the toolbar button runs.
 */
export function useLastWorkedDay(onDate: string, shift: string, enabled = true) {
  return useQuery({
    queryKey: ["headcount-last-worked-day", onDate, shift],
    enabled,
    queryFn: async (): Promise<{ on_date: string; rows: { employee_id: string; area_id: string }[] } | null> => {
      const { data: last, error } = await supabase
        .from("daily_allocations")
        .select("on_date")
        .eq("shift", shift)
        .lt("on_date", onDate)
        .in("status", ["assigned", "overtime"])
        .not("area_id", "is", null)
        .order("on_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      const day = (last as { on_date: string } | null)?.on_date;
      if (!day) return null;
      const { data, error: rowsErr } = await supabase
        .from("daily_allocations")
        .select("employee_id,area_id")
        .eq("shift", shift)
        .eq("on_date", day)
        .in("status", ["assigned", "overtime"])
        .not("area_id", "is", null);
      if (rowsErr) throw rowsErr;
      return { on_date: day, rows: (data ?? []) as { employee_id: string; area_id: string }[] };
    },
  });
}

/**
 * Read each person's earlier working positions, booked absences and standing place on
 * their record; never write on opening. The standing place is read only so somebody
 * whose place on file is Training can be suggested in the Training column.
 */
export function usePreviousWorkingPlaces(onDate: string, shift: string, enabled: boolean) {
  return useQuery({
    queryKey: ["headcount-previous-places", onDate, shift],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const [previous, attendance, standing] = await Promise.all([
        fetchAllRows<PreviousPlace>({
          range: (from, to) => supabase.from("daily_allocations")
            .select("employee_id,area_id,status,on_date")
            .eq("shift", shift).lt("on_date", onDate)
            .in("status", ["assigned", "overtime"]).not("area_id", "is", null)
            .order("on_date", { ascending: false }).order("id").range(from, to),
        }),
        supabase.from("employee_attendance").select("employee_id,status").eq("on_date", onDate),
        supabase.from("employees").select("id,headcount_area_id").eq("active", true).not("headcount_area_id", "is", null),
      ]);
      if (attendance.error) throw attendance.error;
      if (standing.error) throw standing.error;
      return {
        previous,
        awayIds: (attendance.data ?? []).filter((r) => r.status !== "present").map((r) => r.employee_id),
        standing: ((standing.data ?? []) as Array<{ id: string; headcount_area_id: string | null }>)
          .map((r) => ({ employee_id: r.id, area_id: r.headcount_area_id })),
      };
    },
  });
}

/**
 * Where a copy takes its placements from.
 *
 * `last` is the button itself and the answer most mornings. `day` is a date off the
 * menu, for the mornings it is not. `matrix` is the board as it is meant to look
 * rather than as it looked once — see `useHeadcountMatrix`.
 */
export type CopySource =
  | { kind: "last" }
  | { kind: "day"; on_date: string }
  | { kind: "matrix"; matrix: MatrixKind }
  | { kind: "suggested"; rows: BoardPlacement[] };

/**
 * Which of a board's two standards.
 *
 * Monday and Friday are the days one crew hands the factory to another — Fri–Mon
 * finishing as Mon–Thu starts, Tue–Fri finishing as Fri–Mon starts — and they are not
 * staffed like a Wednesday. Never inferred from the date: the menu shows both with the
 * number each has due in today, so the choice is made in front of somebody. A rule
 * guessing it would be a rule to get wrong the first time a rota changes.
 */
export type MatrixKind = "normal" | "changeover";

export const MATRIX_KINDS: { kind: MatrixKind; label: string; hint: string }[] = [
  { kind: "normal", label: "standard day", hint: "the middle of the week, one crew steady on each line" },
  { kind: "changeover", label: "changeover day", hint: "a crew finishing and a crew starting — Mondays and Fridays" },
];

/**
 * `headcount_matrix` in one cast rather than four.
 *
 * The table is newer than the generated types — the same reason `headcount_areas` is
 * cast a hundred lines above. Keeping it to one place means the day the types are
 * regenerated there is one line to delete, not a hunt.
 */
const matrixTable = () => (supabase as any).from("headcount_matrix");

/** One standing place on a board: this person, this column. */
export type MatrixRow = {
  employee_id: string;
  area_id: string | null;
  saved_from: string | null;
};

/** One board's standard, with how much of it this day would actually get. */
export type Matrix = {
  kind: MatrixKind;
  label: string;
  hint: string;
  rows: MatrixRow[];
  /** The people in it whose rota puts them on this board on the day being planned. */
  due: MatrixRow[];
  savedFrom: string | null;
};

/**
 * The standard board for a shift, and who of it is due in on a given day.
 *
 * The matrix holds everybody, and no day has everybody: every weekday here is a
 * crossover between two rotas — Monday is Mon–Thu plus Fri–Mon, Friday is Tue–Fri plus
 * Fri–Mon — so the matrix is only ever half true of a date until the rota is asked.
 * `due` is that half, and it is what the menu counts, because a menu offering "72" and
 * then writing 83 or 40 is a menu nobody trusts twice.
 *
 * The rota is deliberately not stored with the matrix. Somebody moved from Mon–Thu to
 * Tue–Fri changes which days they are offered on from that moment, with nobody having
 * to remember to save the matrix again.
 */
export function useHeadcountMatrix(shift: string, onDate: string) {
  const rotaCover = useRotaCover();
  const { data, isLoading } = useQuery({
    queryKey: ["headcount-matrix", shift],
    queryFn: async (): Promise<Array<MatrixRow & { kind: MatrixKind }>> => {
      const { data, error } = await matrixTable()
        .select("employee_id,area_id,saved_from,kind")
        .eq("shift", shift);
      if (error) throw error;
      return (data ?? []) as Array<MatrixRow & { kind: MatrixKind }>;
    },
    staleTime: 5 * 60 * 1000,
  });

  const matrices = useMemo<Matrix[]>(() => {
    const all = data ?? [];
    return MATRIX_KINDS.map(({ kind, label, hint }) => {
      const rows = all.filter((r) => r.kind === kind);
      return {
        kind,
        label,
        hint,
        rows,
        due: rows.filter((r) => !isOffRota(rotaCover(r.employee_id, onDate, shift))),
        savedFrom: rows[0]?.saved_from ?? null,
      };
    });
  }, [data, rotaCover, onDate, shift]);

  return { matrices, isLoading };
}

/**
 * Makes this board the standard its shift goes back to.
 *
 * Saved from a day rather than built on a screen of its own: a matrix that was a real
 * board on a real morning is one somebody has already checked, and the way to change it
 * is the way you already know — arrange a day, save it again.
 *
 * The new rows are written before the old ones are cleared. The other order is one
 * statement away from an empty matrix if the second half fails, and a matrix with two
 * people too many is a thing you can see and fix.
 */
export function useSaveMatrix(onDate: string, shift: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (kind: MatrixKind) => {
      const { data, error } = await supabase
        .from("daily_allocations")
        .select("employee_id,area_id")
        .eq("shift", shift)
        .eq("on_date", onDate)
        .in("status", ["assigned", "overtime"]);
      if (error) throw error;
      const rows = (data ?? []) as Array<{ employee_id: string; area_id: string | null }>;
      // Saving an empty board would wipe the standard with a day nobody had filled in
      // yet — the likeliest morning for somebody to press this by mistake.
      if (rows.length === 0) throw new Error(`Nobody is on the ${shift} board today, so there is no matrix to save`);

      const savedBy = (await supabase.auth.getUser()).data.user?.id ?? null;
      const { error: upErr } = await matrixTable()
        .upsert(
          rows.map((r) => ({
            shift,
            kind,
            employee_id: r.employee_id,
            area_id: r.area_id,
            saved_from: onDate,
            saved_by: savedBy,
          })),
          { onConflict: "shift,kind,employee_id" },
        );
      if (upErr) throw upErr;

      // Only this kind, and only the crews that were on this board today. A day never
      // holds everybody — Monday and Friday are different changeover crews — so the
      // other crews' rows stay. Also drops anyone no longer an active employee.
      const [{ data: existing, error: exErr }, { data: people, error: pErr }, { data: hist, error: hErr }] =
        await Promise.all([
          matrixTable().select("employee_id").eq("shift", shift).eq("kind", kind),
          supabase.from("employees").select("id,active,shift_group,shift_pattern_id"),
          (supabase as any)
            .from("employee_shift_history")
            .select("employee_id, shift_group, shift_pattern_id, effective_from, note")
            .order("effective_from", { ascending: false }),
        ]);
      const lookupErr = exErr ?? pErr ?? hErr;
      if (lookupErr) {
        toast.warning(`Matrix saved, but the people who left it are still on it: ${lookupErr.message}`);
      } else {
        const toDelete = planMatrixDelete({
          onDate,
          boardEmployeeIds: rows.map((r) => r.employee_id),
          existingMatrixIds: ((existing ?? []) as Array<{ employee_id: string }>).map((r) => r.employee_id),
          people: (people ?? []) as MatrixSavePerson[],
          history: (hist ?? []) as ShiftPosition[],
        });
        if (toDelete.length > 0) {
          const { error: delErr } = await matrixTable()
            .delete()
            .eq("shift", shift)
            .eq("kind", kind)
            .in("employee_id", toDelete);
          // Not fatal: the standard is saved, it just still names people this board no
          // longer has. Saying so is better than undoing the part that worked.
          if (delErr) toast.warning(`Matrix saved, but the people who left it are still on it: ${delErr.message}`);
        }
      }

      return { count: rows.length, label: MATRIX_KINDS.find((k) => k.kind === kind)?.label ?? kind };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["headcount-matrix", shift] });
      toast.success(`${shift} ${r.label} matrix saved — ${r.count} people from ${onDate}; other crews already in it were kept`, { id: "headcount-matrix" });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not save the matrix", { id: "headcount-matrix" }),
  });
}

/**
 * The earlier days this board could be copied from, with how many people each holds.
 *
 * Only days somebody worked. A day carrying nothing but two holiday marks is not a
 * board — 06/08 and 09/08 to 13/08 are exactly that — and offering it would offer an
 * empty one. The count is what makes the menu a decision rather than a guess: it is
 * the difference between a full Tuesday and a skeleton Saturday, said before pressing.
 *
 * The block is deliberately larger than the ten days shown — a thousand rows is a
 * fortnight of a full board — and asks for exactly what PostgREST caps a response at.
 * Asking for more would hide the cut: the answer would come back short of what was
 * asked for and look complete. At the cap, a full block means the oldest date in it
 * may be the half of one that fitted, and `copyableDays` drops that date rather than
 * show a Tuesday of seventy-five with twelve against it.
 */
const COPYABLE_BLOCK = 1000;

export function useCopyableDays(onDate: string, shift: string) {
  return useQuery({
    queryKey: ["headcount-copyable-days", onDate, shift],
    queryFn: async (): Promise<CopyableDay[]> => {
      const { data, error } = await supabase
        .from("daily_allocations")
        .select("on_date,employee_id")
        .eq("shift", shift)
        .lt("on_date", onDate)
        .in("status", ["assigned", "overtime"])
        .order("on_date", { ascending: false })
        .limit(COPYABLE_BLOCK);
      if (error) throw error;
      const rows = (data ?? []) as Array<{ on_date: string; employee_id: string }>;
      return copyableDays(rows, { maybeTruncated: rows.length >= COPYABLE_BLOCK });
    },
    staleTime: 60 * 1000,
  });
}

/** "Fri 08 Aug" — midday, so a timezone west of UTC cannot shift it to the day before. */
function dayLabel(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" });
}

/**
 * How many ids go into one `.in(...)`.
 *
 * PostgREST takes the list in the URL, and a full board is close to two hundred
 * people — six kilobytes of UUIDs in a query string, which is the sort of request a
 * proxy in front of the database rejects with a 414 nobody can read. Undoing in
 * batches is slower by milliseconds and cannot hit that wall.
 */
const DELETE_BATCH = 80;

function batched<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The longest reason the database keeps (`daily_allocations_late_early_reason_length`). */
export const LATE_EARLY_REASON_MAX = 300;

export function useAllocationMutations(onDate: string, shift: string) {
  const qc = useQueryClient();
  const rotaCover = useRotaCover();
  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ["headcount-allocations", onDate, shift] });

  const place = useMutation({
    mutationFn: async (input: {
      employeeId: string; areaId: string | null; status: AllocStatus;
      halfDay?: boolean;
      /** 0.75 for a three-quarter-day holiday, 0.5 for a half. Left out keeps what is saved. */
      holidayPortion?: number | null;
      /** "HH:MM" if they went home early, null if they worked the shift out. */
      leftEarlyAt?: string | null;
      /** "HH:MM" if they came in after the shift started, null if they were on time. */
      arrivedLateAt?: string | null;
      /**
       * True when the status is the thing being chosen, not a side effect of moving
       * somebody. Set by the day dialog's controls; left off by every drag and picker,
       * where "assigned" only ever means "put them here".
       */
      explicit?: boolean;
      /**
       * The overtime ask this row is for, when the board places a confirmed booking the
       * database could not (see `bookedNotOnBoard`). Carried so the row is the ask's:
       * a later cancellation takes it off the board like any row the ask wrote.
       */
      overtimeRequestId?: string;
    }) => {
      // What is being written over. Placing somebody on a line replaced an approved
      // holiday without a word: Ricardo Fernandes was booked off on 11/08, somebody
      // planned him onto Line 6 that afternoon, and the board simply showed him on the
      // line. The leave request still said approved, so the two screens disagreed and
      // neither said why.
      //
      // Read before writing rather than refused: he may genuinely have come in, and a
      // board nobody can override on the day is a board people work around. It just
      // has to be a decision instead of an accident.
      //
      // Read for every placement now, not only the working ones, because the row also
      // says where they stand and whether they lead it — and both decide what this
      // write is allowed to be.
      const { data: prevRow } = await supabase
        .from("daily_allocations")
        .select("status,area_id,is_leader")
        .eq("on_date", onDate).eq("shift", shift).eq("employee_id", input.employeeId)
        .maybeSingle();
      const prev = prevRow as { status?: string; area_id?: string | null; is_leader?: boolean } | null;
      const was = prev?.status;
      // A half-day holiday put on the line they worked replaces nothing — see `replacedAbsence`.
      const replaced = replacedAbsence(was, input.status, input.halfDay);

      // A shift nobody's rota covers is overtime whether or not anyone remembers to say
      // so. Eleven people were on the night board on Friday 07/08, which no night rota
      // covers; ten were saved as "assigned" and paid as an ordinary night.
      const status = statusForPlacement(
        input.status,
        (was ?? null) as AllocStatus | null,
        rotaCover(input.employeeId, onDate, shift),
        input.explicit === true,
      );

      const { error } = await supabase
        .from("daily_allocations")
        .upsert(
          {
            on_date: onDate,
            shift,
            employee_id: input.employeeId,
            // Overtime keeps its area. Somebody on an overtime day is working, and the
            // column they are working in is the point — wiping it left the board with
            // nowhere to show them but a list of names. Absence and holiday do lose it:
            // they are not at a place that day.
            area_id: status === "assigned" || status === "overtime" ? input.areaId : null,
            status,
            // Half a day off. The column has been on this table since it was created
            // and nothing ever wrote to it, so a half-day holiday was recorded as a
            // whole one — the difference between somebody who worked the morning and
            // somebody who was not there at all.
            half_day: input.halfDay ?? false,
            // How much of the day is holiday. Only written when asked, so every other
            // edit of the day (status, line, times) keeps a ¾ day a ¾ day; cleared with
            // the half day itself.
            ...(input.halfDay === false
              ? { holiday_portion: null }
              : input.holidayPortion !== undefined ? { holiday_portion: input.holidayPortion } : {}),
            // A day worked and cut short is not a day off, so it does not go through
            // `half_day`. Somebody who left at two was on the line all morning: the
            // headcount still counted them, and the supervisor still needs to see it.
            // Only a working status can carry it — you cannot leave early from a day
            // you were never at.
            left_early_at:
              status === "assigned" || status === "overtime"
                ? input.leftEarlyAt ?? null
                : null,
            // The other end of the same day, and the same rule: a late start is only a
            // late start if there was a shift to be late for. The board could say "went
            // home early" and had no way at all to say "came in at nine", so three hours
            // of a line running short lived nowhere.
            arrived_late_at:
              status === "assigned" || status === "overtime"
                ? input.arrivedLateAt ?? null
                : null,
            // Moving somebody out of a column ends their leadership of it. The rule is
            // in `keepsLeadership`, with the index it exists to satisfy and the evening
            // it was learnt on. The sheet import writes `area_id` too and asks the same
            // function: the rule had already been written twice, and the second copy is
            // how the import came to carry a mark the board would have dropped.
            is_leader: keepsLeadership(prev, { areaId: input.areaId, status }),
            ...(input.overtimeRequestId ? { overtime_request_id: input.overtimeRequestId } : {}),
          },
          { onConflict: "on_date,shift,employee_id" },
        );
      if (error) throw error;

      // A Team Leader put on a line leads it without anybody pressing LEAD, unless the
      // line already has a leader this day and shift. Everton Eduardo had to be marked
      // by hand every day he was placed.
      const leadErr = await markTeamLeaders(onDate, shift, [
        { employee_id: input.employeeId, area_id: status === "assigned" || status === "overtime" ? input.areaId : null, status },
      ]);
      if (leadErr) toast.warning(`Placed, but could not mark them as the line's leader: ${leadErr}`);

      // The board and the payroll record have to say the same thing.
      //
      // Marking somebody off here wrote only `daily_allocations`, so a holiday put on
      // the board never reached `employee_attendance` and the finance close never
      // counted it — eight of the thirteen days marked this way were invisible to
      // payroll. Anderson Cavalcante's 06/08 was one of them.
      //
      // Assigned and overtime write "present" for the same reason in reverse: moving
      // somebody back onto a line has to clear the holiday it replaced, or the close
      // pays a day they worked.
      // Each board status has a payroll record of its own now. Sick and unpaid used to
      // collapse into "absent", which the finance close could only report as an
      // absence of unstated kind — and the kind is what decides whether it is paid.
      // Shared with the sheet import, which is where the two last disagreed.
      //
      // The record is per person and day, the board per shift: somebody on a line on the
      // Day board and marked sick on the Night board worked. Read both boards' marks
      // for the day — this one included, it was just written — and let the same winner
      // the import picks decide. Writing this board's mark alone turned a day worked
      // into a sick day in the finance close.
      const { data: dayRows } = await supabase
        .from("daily_allocations")
        .select("status")
        .eq("on_date", onDate)
        .eq("employee_id", input.employeeId);
      const attendance =
        attendanceForDay([status, ...((dayRows ?? []) as { status: string }[]).map((r) => r.status)])
        ?? attendanceForStatus(status);
      const { error: attErr } = await (supabase as any)
        .from("employee_attendance")
        .upsert(
          { employee_id: input.employeeId, on_date: onDate, status: attendance },
          { onConflict: "employee_id,on_date" },
        );
      // Not fatal: the board placement is the thing the user asked for, and a failure
      // here must not undo it. It surfaces as a warning rather than a rollback.
      if (attErr) toast.warning(`Placed on the board, but the attendance record did not save: ${attErr.message}`);

      if (replaced) {
        toast.warning(
          replaced === "holiday"
            ? "That day was booked as holiday — putting them on a line has replaced it."
            : `That day was recorded as ${replaced} — putting them on a line has replaced it.`,
          { duration: 8000 },
        );
      }
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message ?? "Could not save the allocation", { id: "headcount-place" }),
  });

  const remove = useMutation({
    mutationFn: async (employeeId: string) => {
      const { error } = await supabase
        .from("daily_allocations")
        .delete()
        .eq("on_date", onDate)
        .eq("shift", shift)
        .eq("employee_id", employeeId);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message ?? "Could not remove the allocation", { id: "headcount-remove" }),
  });

  /**
   * Fills this day with the last day this board had people on it.
   *
   * It used to look for the most recent day of the same *type* — weekday, Saturday or
   * Sunday — inside a three-week window, and to throw "No previous day of the same
   * type found" when there was none. The night board is two days old, so on it that
   * was every weekend: Saturday 08/08 was typed in by hand, a name a minute for
   * twenty minutes, while the button sat there refusing to offer the Friday night
   * standing right behind it. No day in this table's history was ever filled by it.
   *
   * The last day worked is now simply the last day worked. A day that holds nothing
   * but a couple of holiday marks is not one — 06/08 and 09/08 to 13/08 are each two
   * or three absences and no one else — so the search is for somebody working, which
   * is also the only thing that gets copied. See `rowsToCopy` for what does not.
   *
   * A date can be named instead, from the menu of days `useCopyableDays` builds. The
   * last day worked is the one wanted most mornings, but not on a Monday: the day
   * behind it is a Sunday of thirty people and the board being planned is a weekday of
   * seventy. Naming the day is the same copy with the search skipped — every rule
   * below it is untouched, because which day it came from changes nothing about who
   * may be written over.
   *
   * Or the matrix: the board as it is meant to look, rather than as it looked once.
   * That one is filtered by the rota before anything else happens — the matrix holds
   * everybody on the board and only some of them are due in on any given date. Every
   * weekday here is a crossover: Monday is the Mon–Thu crew and the Fri–Mon crew,
   * Friday is Tue–Fri and Fri–Mon, and copying the lot onto a Friday would put the
   * thirty-nine of Mon–Thu on a day they are not due and record every one of them as
   * overtime.
   */
  const copyLastLikeDay = useMutation({
    mutationFn: async (from: CopySource = { kind: "last" }) => {
      let source: string | null = from.kind === "day" ? from.on_date : null;
      const matrixKind = from.kind === "matrix" ? from.matrix : null;
      if (from.kind === "last") {
        const { data: last, error: srcErr } = await supabase
          .from("daily_allocations")
          .select("on_date")
          .eq("shift", shift)
          .lt("on_date", onDate)
          .in("status", ["assigned", "overtime"])
          .order("on_date", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (srcErr) throw srcErr;
        source = (last as { on_date: string } | null)?.on_date ?? null;
        if (!source) throw new Error(`No earlier day on the ${shift} board has anybody to copy`);
      }

      // Where the placements come from, and what this day already says. Read together
      // because the second decides who is left out of the first.
      const [srcRows, hereRows] = await Promise.all([
        from.kind === "suggested"
          ? Promise.resolve({ data: from.rows, error: null })
          : source === null
          ? matrixTable().select("employee_id,area_id").eq("shift", shift).eq("kind", matrixKind)
          : supabase.from("daily_allocations").select("employee_id,area_id,status").eq("shift", shift).eq("on_date", source),
        supabase.from("daily_allocations").select("employee_id").eq("shift", shift).eq("on_date", onDate),
      ]);
      if (srcRows.error) throw srcRows.error;
      if (hereRows.error) throw hereRows.error;

      // The matrix says where somebody stands, never that they are in. Anybody the
      // rota does not put on this board on this date is dropped here rather than
      // written down as working outside their rota — they are simply not due.
      // Unknown is not off, exactly as everywhere else: an unrecorded rota is kept.
      // A suggested Training row has no area — the Training column is a state, not an
      // area — and is kept: it is the suggestion for somebody whose place is Training.
      const placements: BoardPlacement[] = from.kind === "suggested"
        ? from.rows.filter((r) => (!!r.area_id || r.status === "training") && !isOffRota(rotaCover(r.employee_id, onDate, shift)))
        : source === null
        ? ((srcRows.data ?? []) as Array<{ employee_id: string; area_id: string | null }>)
            // A matrix row with no line (somebody away on the day it was saved) says
            // nothing about where they stand. Written as `assigned` it put them on no
            // column and out of the tray at once; left out, they wait in the tray.
            .filter((r) => !!r.area_id && !isOffRota(rotaCover(r.employee_id, onDate, shift)))
            .map((r) => ({ employee_id: r.employee_id, area_id: r.area_id, status: "assigned" }))
        : ((srcRows.data ?? []) as BoardPlacement[]);
      // "Fri 08 Aug", not "2026-08-08". The label is read back in a toast and on the
      // undo strip, where an ISO date is a string somebody has to decode.
      const label = from.kind === "suggested"
        ? "habitual and previous working positions"
        : source === null
        ? `the ${shift} ${MATRIX_KINDS.find((k) => k.kind === matrixKind)?.label ?? ""} matrix`
        : dayLabel(source);

      const here = (hereRows.data ?? []) as Array<{ employee_id: string }>;
      const onBoard = new Set(here.map((r) => r.employee_id));
      // Only a suggested plan carries Training forward (see `rowsToCopy`'s `keepTraining`).
      const working = placements.filter((r) => r.status === "assigned" || r.status === "overtime"
        || (from.kind === "suggested" && r.status === "training"));
      // A named day can be a day nobody worked, and a matrix can be empty or hold
      // nobody due in today. Said plainly, because "nobody was copied" and "nobody was
      // there" are different answers and only one of them means try another day.
      if (working.length === 0) {
        throw new Error(
          source === null
            ? `Nobody in the ${shift} ${MATRIX_KINDS.find((k) => k.kind === matrixKind)?.label ?? ""} matrix is due in on this day`
            : `Nobody worked the ${shift} board on ${dayLabel(source)}`,
        );
      }
      const candidates = [...new Set(
        working.filter((r) => !onBoard.has(r.employee_id)).map((r) => r.employee_id),
      )];

      // The other two things this day can already say about somebody.
      //
      // A day off is recorded twice — `daily_allocations` and `employee_attendance` —
      // and the two are not always both there. Eleven days in the last week hold an
      // attendance row with no board row behind it, several of them holiday, sick and
      // unpaid: leave booked before anybody was placed, or booked on a day whose board
      // nobody has opened. Those people are not at work, and copying them onto a line
      // would have overwritten approved leave with a day the close pays for.
      //
      // And a leaver keeps the days they worked — the history is theirs — so they are
      // still on the source day. Copied forward they would land on a board that draws
      // only active people: a row nobody can see, nobody can drag off, and payroll
      // counts anyway.
      const [awayRows, activeRows] = candidates.length
        ? await Promise.all([
            supabase.from("employee_attendance").select("employee_id,status").eq("on_date", onDate).in("employee_id", candidates),
            supabase.from("employees").select("id").eq("active", true).in("id", candidates),
          ])
        : [{ data: [], error: null }, { data: [], error: null }];
      if (awayRows.error) throw awayRows.error;
      if (activeRows.error) throw activeRows.error;
      const attendanceHere = (awayRows.data ?? []) as Array<{ employee_id: string; status: string }>;
      // Everybody payroll already had a word about today, whatever the word was. The
      // undo below reads this: a row that was there before the copy ran is not the
      // copy's to delete, even where the copy wrote over it with the same answer.
      const hadAttendance = new Set(attendanceHere.map((r) => r.employee_id));
      const away = attendanceHere
        .filter((r) => r.status !== "present")
        .map((r) => r.employee_id);
      const active = new Set(((activeRows.data ?? []) as Array<{ id: string }>).map((r) => r.id));
      const gone = candidates.filter((id) => !active.has(id));

      const payload = rowsToCopy({
        source: placements,
        onDate,
        shift,
        alreadyOnTheDay: [...onBoard, ...away, ...gone],
        cover: (id) => rotaCover(id, onDate, shift),
        keepTraining: from.kind === "suggested",
      });
      if (payload.length === 0) {
        return { source: label, written: 0, kept: here.length, away: away.length, gone: gone.length, receipt: null };
      }

      // Ignoring duplicates rather than overwriting them, so nothing already on the
      // day can be replaced by a race between the reads above and this write. The rows
      // that come back are the ones that were actually inserted, which is what the
      // count and the payroll write below are both built from — claiming a row a race
      // dropped would be the same lie in two places.
      const { data: written, error: upErr } = await supabase
        .from("daily_allocations")
        .upsert(payload, { onConflict: "on_date,shift,employee_id", ignoreDuplicates: true })
        .select("employee_id,status");
      if (upErr) throw upErr;
      const inserted = (written ?? []) as Array<{ employee_id: string; status: string }>;

      // The Team Leaders the copy just placed lead the lines nobody leads yet, as a
      // placement by hand does. Not fatal: the copy is what was asked for.
      const leadErr = await markTeamLeaders(
        onDate, shift,
        inserted.map((r) => ({ employee_id: r.employee_id, area_id: payload.find((p) => p.employee_id === r.employee_id)?.area_id ?? null, status: r.status as AllocStatus })),
      );
      if (leadErr) toast.warning(`Copied, but the Team Leaders could not be marked: ${leadErr}`);

      // Payroll hears about it too, for the same reason `place` tells it: a day filled
      // only from here would otherwise be a full board the finance close cannot see.
      // Only for the rows just created — everybody this day already had a word about,
      // on the board or in payroll, was left out long before this line.
      if (inserted.length) {
        const { error: attErr } = await supabase
          .from("employee_attendance")
          .upsert(
            attendanceFromBoard(inserted.map((p) => ({ employeeId: p.employee_id, date: onDate, status: p.status }))),
            { onConflict: "employee_id,on_date" },
          );
        if (attErr) toast.warning(`Copied onto the board, but the attendance records did not save: ${attErr.message}`);
      }

      // The receipt: exactly the rows this press created, and nothing it found. It is
      // what lets Undo be an undo rather than a board wipe — the people already here,
      // and anybody placed by hand after this, are not in it and are never touched.
      const receipt: CopyReceipt = {
        allocations: inserted.map((p) => p.employee_id),
        attendance: inserted.map((p) => p.employee_id).filter((id) => !hadAttendance.has(id)),
        sources: [label],
        at: new Date().toISOString(),
      };

      return { source: label, written: inserted.length, kept: here.length, away: away.length, gone: gone.length, receipt };
    },
    onSuccess: (r) => {
      invalidate();
      // Written before the toast, so the Undo the toast offers has something to act on.
      if (r.receipt) saveReceipt(window.localStorage, onDate, shift, r.receipt);
      // The screens that read the other half of what this wrote. A copy that fills a
      // board also fills sixty attendance rows, and Leave and the finance close would
      // otherwise go on showing the day as empty until something else refetched them.
      qc.invalidateQueries({ queryKey: ["employee_attendance"] });
      qc.invalidateQueries({ queryKey: ["employee_attendance_range"] });
      // This day has just become one of the days another day can be copied from.
      qc.invalidateQueries({ queryKey: ["headcount-copyable-days"] });
      qc.invalidateQueries({ queryKey: ["headcount-previous-places"] });
      // Nobody to copy is not a failure — it is the answer to the question, and a red
      // toast for it reads like the button is broken again.
      if (r.written === 0) {
        toast.info(`Everybody in ${r.source} is already accounted for on this day`, { id: "headcount-copy" });
        return;
      }
      const left = [
        r.kept > 0 ? `${r.kept} already on this board` : null,
        r.away > 0 ? `${r.away} booked off` : null,
        r.gone > 0 ? `${r.gone} no longer with us` : null,
      ].filter(Boolean);
      toast.success(
        left.length
          ? `Copied ${r.written} people from ${r.source}. Left as they were: ${left.join(", ")}.`
          : `Copied ${r.written} people from ${r.source}`,
        { id: "headcount-copy" },
      );
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not copy the last day", { id: "headcount-copy" }),
  });

  /**
   * Takes back a copy that went onto the wrong day.
   *
   * The reason this is safe is the receipt, not a rule about which rows look copied.
   * A board after a copy holds three kinds of people — the ones already on it, the ones
   * the copy brought, and the ones placed by hand since — and only the middle group is
   * the mistake. The receipt names them one by one, so the delete cannot reach the
   * other two. That is also why this is not a "clear the board" button: clearing takes
   * back the morning's work along with the wrong press.
   *
   * Payroll is undone with it, and only where the copy created the row. Somebody who
   * already had an attendance record for the day keeps it — deleting that would take a
   * record the copy never made.
   *
   * Anybody who has since been dragged off the board simply matches nothing here, which
   * is why the count in the toast is what came back from the database rather than the
   * length of the receipt.
   */
  const undoCopy = useMutation({
    mutationFn: async (receipt: CopyReceipt) => {
      let removed = 0;
      for (const ids of batched(receipt.allocations, DELETE_BATCH)) {
        const { data, error } = await supabase
          .from("daily_allocations")
          .delete()
          .eq("on_date", onDate)
          .eq("shift", shift)
          .in("employee_id", ids)
          .select("employee_id");
        if (error) throw error;
        removed += (data ?? []).length;
      }

      // A warning rather than a throw: the board is already right, and failing the
      // whole undo over payroll would leave the receipt in place and invite a second
      // press that deletes nothing and says so.
      for (const ids of batched(receipt.attendance, DELETE_BATCH)) {
        const { error } = await supabase
          .from("employee_attendance")
          .delete()
          .eq("on_date", onDate)
          .in("employee_id", ids);
        if (error) {
          toast.warning(`Taken off the board, but the attendance records are still there: ${error.message}`);
          break;
        }
      }

      return { removed, of: receipt.allocations.length, sources: receipt.sources };
    },
    onSuccess: (r) => {
      invalidate();
      qc.invalidateQueries({ queryKey: ["employee_attendance"] });
      qc.invalidateQueries({ queryKey: ["employee_attendance_range"] });
      qc.invalidateQueries({ queryKey: ["headcount-copyable-days"] });
      // Undone is undone: leaving the receipt would offer the same button again on a
      // board it can no longer change.
      dropReceipt(window.localStorage, onDate, shift);
      const from = r.sources.length ? ` from ${r.sources.join(" and ")}` : "";
      toast.success(
        r.removed === r.of
          ? `Copy undone — ${r.removed} people taken back off this board${from}. Nobody else was touched.`
          : `Copy undone — ${r.removed} of the ${r.of} copied${from} were still on the board and have been taken off.`,
        { id: "headcount-copy" },
      );
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not undo the copy", { id: "headcount-copy" }),
  });

  /**
   * Who leads an area today.
   *
   * Leadership used to be read off `department`, which is free text holding things
   * like "Lab Operative" — a toggle there would have overwritten the person's role to
   * record a fact about one shift. It belongs on the day: the same line can be led by
   * somebody else tomorrow, and a leader on days is not the leader on nights.
   *
   * Setting one clears whoever held it on that area, so the column cannot show two.
   */
  const setLeader = useMutation({
    mutationFn: async ({ employeeId, areaId, leader }: { employeeId: string; areaId: string | null; leader: boolean }) => {
      if (leader && areaId) {
        const { error: clearErr } = await supabase
          .from("daily_allocations")
          .update({ is_leader: false })
          .eq("on_date", onDate).eq("shift", shift).eq("area_id", areaId).eq("is_leader", true);
        if (clearErr) throw clearErr;
      }
      const { error } = await supabase
        .from("daily_allocations")
        .update({ is_leader: leader })
        .eq("on_date", onDate).eq("shift", shift).eq("employee_id", employeeId);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message ?? "Could not set the leader"),
  });

  /**
   * Why somebody came in late or went home early (BLOCO 139).
   *
   * Its own write, not `place`: a reason is typed a word at a time and saved when the box
   * is left, and `place` re-reads the row, re-runs the rota rule and rewrites the payroll
   * mark every time it runs. This only touches the one column on a row that already has
   * the time — the database clears it again if the time goes (`late_early_reason_follows_the_time`).
   */
  const setLateEarlyReason = useMutation({
    mutationFn: async ({ employeeId, which, reason }: {
      employeeId: string; which: "arrived_late" | "left_early"; reason: string | null;
    }) => {
      const value = (reason ?? "").trim().slice(0, LATE_EARLY_REASON_MAX) || null;
      const { error } = await supabase
        .from("daily_allocations")
        .update(which === "arrived_late" ? { arrived_late_reason: value } : { left_early_reason: value })
        .eq("on_date", onDate).eq("shift", shift).eq("employee_id", employeeId);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message ?? "Could not save the reason", {
      description: "The time is saved; only the reason was not. Type it again.",
    }),
  });

  /** What can still be taken back off this board, read fresh from the browser. */
  const readUndo = useCallback(
    () => readReceipt(window.localStorage, onDate, shift),
    [onDate, shift],
  );

  /**
   * Accepting the copy.
   *
   * The receipt goes, not just the strip. Somebody who has decided the copy was right
   * should not be asked again by the next page load, and a receipt with no way to reach
   * it is only there to grow stale and be undone by mistake a week later.
   */
  const keepCopy = useCallback(
    () => dropReceipt(window.localStorage, onDate, shift),
    [onDate, shift],
  );

  /**
   * A whole line's team onto another line, as one statement.
   *
   * The ids come from `planTeamMove`, which the confirmation showed. The update is
   * guarded on the row still being on the source line, so anybody moved by hand since
   * the dialog opened is left where they now are — and the rows actually moved are read
   * back and counted, rather than assumed. Only `area_id` changes: status, half day,
   * times and the attendance record stay exactly as they were.
   *
   * The leadership trigger drops the mark on every row that changes column, so the
   * line's leader is marked again on the destination afterwards, when the plan says the
   * destination has none. That second write failing loses only the mark, which the
   * board shows and one press puts back — never the move.
   */
  const moveTeam = useMutation({
    mutationFn: async (input: {
      rowIds: string[]; from: string; to: string; carryLeaderRowId: string | null;
    }): Promise<{ moved: number; asked: number; leaderKept: boolean; movedIds: string[] }> => {
      if (!input.rowIds.length) return { moved: 0, asked: 0, leaderKept: false, movedIds: [] };
      if (!input.to || input.to === input.from) throw new Error("Pick a different line to move the team to.");
      const { data, error } = await supabase
        .from("daily_allocations")
        .update({ area_id: input.to })
        .in("id", input.rowIds)
        .eq("on_date", onDate)
        .eq("shift", shift)
        .eq("area_id", input.from)
        .in("status", ["assigned", "overtime"])
        .select("id,employee_id,area_id,status");
      if (error) throw error;
      const moved = (data ?? []) as Array<{ id: string; employee_id: string; area_id: string | null; status: AllocStatus }>;

      let leaderKept = false;
      if (input.carryLeaderRowId && moved.some((r) => r.id === input.carryLeaderRowId)) {
        const { error: leadErr } = await supabase
          .from("daily_allocations")
          .update({ is_leader: true })
          .eq("id", input.carryLeaderRowId)
          .eq("area_id", input.to);
        if (leadErr) toast.warning(`Team moved, but the line leader mark did not carry over: ${leadErr.message}`);
        else leaderKept = true;
      } else if (moved.length) {
        const leadErr = await markTeamLeaders(onDate, shift, moved);
        if (leadErr) toast.warning(`Team moved, but could not mark the line's leader: ${leadErr}`);
      }
      return { moved: moved.length, asked: input.rowIds.length, leaderKept, movedIds: moved.map((r) => r.id) };
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message ?? "Could not move the team", { id: "headcount-move-team" }),
  });

  return { place, remove, copyLastLikeDay, undoCopy, readUndo, keepCopy, setLeader, setLateEarlyReason, moveTeam };
}

/**
 * Which lines are hidden on which board (BLOCO 140, `headcount_area_hidden`).
 *
 * Until that block is pasted the table does not exist; the board then simply shows every
 * line and says the switch is not available yet, rather than failing to draw.
 */
export function useHiddenAreas() {
  return useQuery({
    queryKey: ["headcount-area-hidden"],
    queryFn: async (): Promise<{ available: boolean; byShift: Record<string, Set<string>> }> => {
      const { data, error } = await (supabase as any)
        .from("headcount_area_hidden")
        .select("area_id,shift");
      const byShift: Record<string, Set<string>> = { Day: new Set(), Night: new Set() };
      if (error) {
        if (error.code === "PGRST205" || error.code === "42P01") return { available: false, byShift };
        throw error;
      }
      for (const r of (data ?? []) as Array<{ area_id: string; shift: string }>) {
        (byShift[r.shift] ??= new Set()).add(r.area_id);
      }
      return { available: true, byShift };
    },
    staleTime: 60 * 1000,
  });
}

/** Hide or show one line on one board. Never touches the line or its allocations. */
export function useSetAreaHidden() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ areaId, shift, hidden }: { areaId: string; shift: string; hidden: boolean }) => {
      const table = (supabase as any).from("headcount_area_hidden");
      const { error } = hidden
        ? await table.upsert({ area_id: areaId, shift }, { onConflict: "area_id,shift", ignoreDuplicates: true })
        : await table.delete().eq("area_id", areaId).eq("shift", shift);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["headcount-area-hidden"] }),
    onError: (e: Error) => toast.error(e.message ?? "Could not change the line's visibility", { id: "headcount-hide-line" }),
  });
}

/**
 * Move somebody to another shift, and take their upcoming days with them.
 *
 * `daily_allocations.shift` is the board a person was planned onto, not a copy of
 * their crew — that is what lets the Fri–Mon crew be planned onto Monday's day board.
 * But when somebody genuinely changes shift, the days still ahead were planned on the
 * wrong board and would leave them showing on the tab they just left.
 *
 * Days already past are not touched. Somebody moved to nights in August was on days
 * in July, and July's board has to keep saying so.
 */
export function useChangeShift(onDate: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ employeeId, shiftGroup }: { employeeId: string; shiftGroup: string }) => {
      // The rota this move must not disturb. A position row carries the crew and the
      // rota together, so writing one without reading the other would blank it.
      const { data: held, error: readErr } = await supabase
        .from("employees")
        .select("shift_pattern_id")
        .eq("id", employeeId)
        .single();
      if (readErr) throw readErr;

      const { data: changed, error } = await supabase
        .from("employees").update({ shift_group: shiftGroup }).eq("id", employeeId).select("id");
      if (error) throw error;
      // Zero rows is a refusal PostgREST does not say out loud: the board would show the
      // new crew until the next load and then put them back.
      if (!changed?.length) throw new Error("The shift was not changed: your role cannot change employee records.");

      // And the record of it, which is what every date-aware read actually asks.
      // See `recordPosition`: the column alone was never enough.
      await recordPosition({
        employeeId,
        onDate,
        shiftGroup,
        shiftPatternId: (held as { shift_pattern_id: string | null }).shift_pattern_id,
        note: "Shift changed on the headcount board",
      });

      const board = boardShiftFor(shiftGroup);
      if (!board) return { alreadyThere: [] as string[] };

      // A person can be on both boards on the same day, and often is.
      //
      // `daily_allocations` is keyed on day + board + person exactly so that somebody
      // can work their own shift and take overtime on the other board the same day —
      // a thousand and twenty-six person-days in this factory are that pair, Day
      // assigned plus Night overtime. Rewriting `shift` on every future row therefore
      // asks Postgres for two rows with one key, and
      // `daily_allocations_on_date_shift_employee_id_key` refuses the whole statement:
      // the crew changed, `employee_shift_history` recorded it, not a single day moved,
      // and the board showed a raw constraint name to whoever pressed the button.
      //
      // So read the days ahead first and move only the ones whose destination is free.
      // The same guard the 07/08 migration used when it unstranded the Weekend board,
      // and for the same reason.
      //
      // Unpaged on purpose. The thousand rows PostgREST returns without a word is a
      // real hazard on this table and the sheet import pages around it — but that is a
      // range of both boards for everybody. This read is one person from one date, and
      // the worst case in the live board is thirteen rows ahead and fifty-four ever.
      const { data: ahead, error: aheadErr } = await supabase
        .from("daily_allocations")
        .select("id,on_date,shift")
        .eq("employee_id", employeeId)
        .gte("on_date", onDate);
      if (aheadErr) throw aheadErr;

      const rows = (ahead ?? []) as { id: string; on_date: string; shift: string }[];
      const taken = new Set(rows.filter((r) => r.shift === board).map((r) => r.on_date));
      const movable = rows.filter((r) => r.shift !== board && !taken.has(r.on_date));

      // The days that stay where they are. They are not lost: the person is already
      // drawn on the new board for each of them, so both shifts they had that day
      // survive. What is left over is which of the two is the ordinary one — the row
      // on the old board still says `assigned` where the crew change has made it
      // overtime, and only the rota can settle that. Say so rather than guess.
      const alreadyThere = [...new Set(rows.filter((r) => r.shift !== board && taken.has(r.on_date)).map((r) => r.on_date))].sort();

      if (movable.length > 0) {
        // The mark stays behind with the board it was on: leading Line 1 on days says
        // nothing about Line 1 on nights, and carrying it across could land a second
        // leader in a column that already has one — the same index, the same refusal.
        // Only the rows that actually move lose it; a row already on the new board
        // earned its mark there and a crew change is no reason to take it away.
        const { error: moveErr } = await supabase
          .from("daily_allocations")
          .update({ shift: board, is_leader: false })
          .in("id", movable.map((r) => r.id));
        if (moveErr) throw moveErr;
      }

      return { alreadyThere };
    },
    onSuccess: ({ alreadyThere }) => {
      qc.invalidateQueries({ queryKey: ["headcount-roster-all"] });
      qc.invalidateQueries({ queryKey: ["headcount-allocations"] });
      qc.invalidateQueries({ queryKey: ["employee_shift_history"] });
      toast.success("Shift changed. Days already past keep the shift they were worked on.");
      if (alreadyThere.length > 0) {
        toast.warning(
          `${alreadyThere.length} day${alreadyThere.length === 1 ? "" : "s"} were left on the old board because this person is already on the new one that day (${alreadyThere.join(", ")}). Check which of the two shifts is the ordinary one.`,
        );
      }
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not change the shift"),
  });
}

/**
 * Write down where somebody stands from a date.
 *
 * `employees.shift_group` and `employees.shift_pattern_id` are where the app looks
 * when it is not asking about a date. `employee_shift_history` is where it looks when
 * it is — and it is asking about a date every time it decides whether a shift is an
 * ordinary day or overtime, because July must be judged against July's rota.
 *
 * The board's two controls wrote only the columns. So a rota changed here reached
 * every screen and none of the rules: Josiley Rocon was put on Fri–Mon days, the
 * history still said Mon–Thu days, and the Saturday he was due in was saved as
 * overtime — while the dialog showed Fri–Mon back to the person who had just set it.
 * Eighty of a hundred and ninety-four active people had drifted the same way.
 *
 * Effective from the board's own date, not from today. Somebody correcting Tuesday's
 * board on Thursday means Tuesday, and that is also the date the allocations move on.
 */
async function recordPosition(input: {
  employeeId: string;
  onDate: string;
  shiftGroup: string | null;
  shiftPatternId: string | null;
  note: string;
}) {
  const { error } = await (supabase as any).from("employee_shift_history").upsert(
    {
      employee_id: input.employeeId,
      shift_group: input.shiftGroup,
      shift_pattern_id: input.shiftPatternId,
      effective_from: input.onDate,
      note: input.note,
    },
    { onConflict: "employee_id,effective_from" },
  );
  if (error) throw error;
}

/**
 * Save the order the columns are shown in.
 *
 * `sort_order` already decided the order — it was just nobody's to change without a
 * SQL client. The order is a property of the area, not of a person or a day, so
 * moving Line 2 sticks for everyone and for every date; that is the point, because
 * the board is meant to read like the sheet the factory already has.
 *
 * The board moves first and the database catches up: the cached list is re-sorted
 * before any request goes out, so a dropped column stays where it was dropped instead
 * of springing back while the saves run. The changed lines are written together, and
 * any failure puts the whole band back as it was — a half-saved order is a board
 * nobody arranged.
 *
 * `.select("id")` because an update the row policy refuses is not an error to
 * PostgREST, just zero rows: without it a role that may not reorder would watch the
 * columns move, then quietly move back on the next refresh.
 */
export function useReorderAreas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (changes: LineOrder[]) => {
      const results = await Promise.all(
        changes.map((a) =>
          supabase.from("headcount_areas").update({ sort_order: a.sort_order }).eq("id", a.id).select("id"),
        ),
      );
      for (const { error, data } of results) {
        if (error) throw error;
        if (!data?.length) throw new Error("The new order was not saved — your role may not change the board's columns.");
      }
    },
    onMutate: async (changes) => {
      await qc.cancelQueries({ queryKey: ["headcount-areas"] });
      const before = qc.getQueryData<HeadcountArea[]>(["headcount-areas"]);
      if (before) qc.setQueryData(["headcount-areas"], applyLineOrder(before, changes));
      return { before };
    },
    onError: (e: Error, _changes, ctx) => {
      if (ctx?.before) qc.setQueryData(["headcount-areas"], ctx.before);
      toast.error(e.message ?? "Could not save the new order");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["headcount-areas"] }),
  });
}

/**
 * Put somebody on a different rota.
 *
 * The rota and the shift are two answers, not one. The shift says which crew they
 * belong to — which board they show on. The rota says which weekdays they are due in,
 * and it is what decides whether today is a normal day or a call-in. "Mon–Thu" exists
 * for both days and nights, so folding them into one list would make one of the two
 * unanswerable.
 */
export function useSetShiftPattern(onDate: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ employeeId, patternId }: { employeeId: string; patternId: string | null }) => {
      // The crew this change must not disturb — the position row holds both.
      const { data: held, error: readErr } = await supabase
        .from("employees")
        .select("shift_group")
        .eq("id", employeeId)
        .single();
      if (readErr) throw readErr;

      const { error } = await supabase
        .from("employees")
        .update({ shift_pattern_id: patternId })
        .eq("id", employeeId);
      if (error) throw error;

      await recordPosition({
        employeeId,
        onDate,
        shiftGroup: (held as { shift_group: string | null }).shift_group,
        shiftPatternId: patternId,
        note: "Rota changed on the headcount board",
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["headcount-roster-all"] });
      qc.invalidateQueries({ queryKey: ["headcount-allocations"] });
      qc.invalidateQueries({ queryKey: ["employee_shift_history"] });
      toast.success("Rota changed. Which days they are due in follows it from this day on.");
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not change the rota"),
  });
}

export interface TrendRow { on_date: string; employee_id: string; status: string }

/**
 * Board rows over a period, and who the board can draw on each date.
 *
 * Both shifts, three columns only: the trend counts statuses per day and needs nothing
 * else. Paged, because a month of two boards is well past PostgREST's thousand rows
 * and a short read would draw the last days of the month as a staffing collapse.
 *
 * `drawableOn` is `boardPeopleOn`'s rule, by date: active people always, and a leaver
 * up to their last day. A leaver with no leaving date stays out, as on the board.
 */
export function useBoardTrend(from: string, to: string, enabled: boolean) {
  return useQuery({
    queryKey: ["dept-dashboard", "board-trend", from, to],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const [rows, people] = await Promise.all([
        fetchAllRows<TrendRow>({
          range: (a, b) => supabase
            .from("daily_allocations")
            .select("on_date,employee_id,status")
            .gte("on_date", from).lte("on_date", to)
            .order("on_date", { ascending: true }).order("id", { ascending: true })
            .range(a, b) as never,
        }),
        fetchAllRows<{ id: string; active: boolean; left_on: string | null }>({
          range: (a, b) => (supabase as any)
            .from("employees")
            .select("id,active,left_on")
            .order("id", { ascending: true })
            .range(a, b),
        }),
      ]);
      const byId = new Map(people.map((p) => [p.id, p]));
      const drawableOn = (employeeId: string, onDate: string) => {
        const p = byId.get(employeeId);
        if (!p) return false;
        return p.active || (!!p.left_on && onDate <= p.left_on);
      };
      return { rows, drawableOn };
    },
  });
}
