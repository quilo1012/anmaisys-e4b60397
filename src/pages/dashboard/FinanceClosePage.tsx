import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FinanceCloseCommentDialog } from "@/components/workforce/FinanceCloseCommentDialog";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { DashboardLayout } from "@/components/DashboardLayout";
import { BackButton } from "@/components/BackButton";
import { WorkforceTabs } from "@/components/workforce/WorkforceTabs";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, Download, Printer, AlertTriangle, FileText, FileSpreadsheet, FileDown, Search, X, Rows3, Settings2, Columns3, ReceiptText, MessageSquare, Pencil } from "lucide-react";
import { assemblePayslipDrafts, fetchPayslipRaw } from "@/components/workforce/payslipDraftData";
import { printPayslipDrafts } from "@/components/workforce/PayslipDraftSheet";
import { CloseReadinessPanel } from "@/components/workforce/CloseReadinessPanel";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { downloadCsv } from "@/lib/exportCsv";
import { exportClosePdf, exportCloseExcel, buildCloseWorkbook, downloadCloseExcel, type CloseExportInput } from "@/lib/financeCloseExports";
import { CLOSE_COLUMNS, carryColumnChoice, closeBandSpans, closeTotalValues, pickPrintColumns, printOrientation } from "@/lib/financeCloseColumns";
import { ClosePrintSettings, ClosePrintTable, usePrintColumnKeys } from "@/components/workforce/FinanceClosePrint";
import { OvertimePanel } from "@/components/workforce/OvertimePanel";
import { useEmployees, useOvertimeEntries } from "@/hooks/useWorkforce";
import { boardShiftFor } from "@/hooks/useHeadcount";
import {
  buildClose, closeTotals, closeToCsvRows, CLOSE_HEADERS, round2,
  closeCrews, filterByCrew, crewLabel, NO_CREW,
  closeDepartments, departmentLabel, filterClose, inDepartments, NO_DEPARTMENT, countDaysAway, pickClosePeriod,
  searchClose, closeLineOptions, NO_LINE, inClosePeriod, ukDate, negativeHoursByPerson,
  type ClosePerson, type ClosePersonInput,
} from "@/lib/financeClose";
import { plannedBoardDates, periodElapsedTo } from "@/lib/shiftBalance";
import { partDay } from "@/lib/partDay";
import { ModuleHeader } from "@/components/ui/ModuleHeader";
import { currentShift } from "@/lib/operationalShift";
import { PayslipReviewPublish } from "@/components/workforce/PayslipReviewPublish";
import { useRole } from "@/hooks/useRole";

/** `10/08/2026`. A fábrica lê as datas ao contrário, e esta folha lê-se lá. */
const fmtDate = (d: string) => (d ? d.split("-").reverse().join("/") : "—");

/**
 * The pay period handed to finance: overtime and time off, per person.
 *
 * The factory keeps overtime in two places. `attendance_days` is what the clocks
 * recorded; `overtime_entries` is what the office keyed from the payroll sheet. They
 * disagreed by two hundred hours the last time anybody checked, so this screen puts
 * them side by side with the gap rather than adding them into one number that would
 * pay one of the two without saying which.
 */
export default function FinanceClosePage() {
  const { can } = useRole();
  const [periodId, setPeriodId] = useState<string>("");
  const [groupExcelBusy, setGroupExcelBusy] = useState(false);
  const [groupExcel, setGroupExcel] = useState<{ blob: Blob; filename: string } | null>(null);
  const [commentFor, setCommentFor] = useState<ClosePerson | null>(null);

  // The overtime register, which used to live on the Workforce screen. It is the
  // source of the Payroll OT column, so keying it anywhere else meant leaving this page
  // to fill in the very number this page says is missing.
  //
  // It had a period picker of its own, reading a SECOND table of periods
  // (`overtime_periods`, two rows, against `workforce_payroll_periods`' twenty-nine).
  // So the register could sit on June while the close above it read July. Both tables
  // described the same pay periods; the entries table was empty, so the key was
  // repointed and the duplicate dropped.
  const { data: otEmployees } = useEmployees();

  const { data: periods = [] } = useQuery({
    queryKey: ["payroll-periods"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("workforce_payroll_periods")
        .select("id, name, start_date, end_date")
        .order("start_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; start_date: string; end_date: string }[];
    },
  });

  /**
   * The period covering today, so the screen opens on the one being closed.
   *
   * Two things this used to get wrong, and both of them quietly.
   *
   * The date was `new Date()`, the calendar's. At half past midnight the night crew is
   * still on yesterday, and on the first or last day of a period that is the difference
   * between opening on the period being closed and opening on the next one.
   *
   * And when no period covered today it fell through to `periods[0]`. The list is
   * ordered by start_date DESCENDING, so that is the period FURTHEST IN THE FUTURE —
   * today it would be January 2028. The screen opened on a period two years out,
   * showing zeros, and zeros on a close screen read as a quiet period rather than as
   * the wrong period. 84 days of 2026 are in no period at all, so this is reachable.
   *
   * It still falls back, because a blank screen helps nobody, but to the last period
   * that has actually STARTED — and it says so.
   */
  const today = currentShift().operationalDate;
  // A regra mora no `financeClose.ts`, com testes. Aqui era uma linha e foi assim que
  // ficou errada em silencio durante meses.
  const { period, periodIsFallback } = useMemo(() => {
    const r = pickClosePeriod(periods, today, periodId || undefined);
    return { period: r.period, periodIsFallback: r.isFallback };
  }, [periods, periodId, today]);

  // The register reads the same period as everything else on the page.
  const { data: otEntries } = useOvertimeEntries(period?.id ?? null);

  const from = period?.start_date ?? "";
  const periodEnd = period?.end_date ?? "";

  /**
   * The close counts the days that have HAPPENED, not the days the period contains.
   *
   * The screen opens on the period covering today, which is by definition still
   * running. Counting the rest of it as shifts due charges everybody with the days
   * nobody has worked yet: on 07/09, the first day of 07/09-11/10, the night crew read
   * 787 shifts due against 36 worked - 751 shifts short on a period one day old.
   *
   * A no-op on a period that has closed, so the document finance is handed at the end
   * is unchanged. It only bites on the period being watched while it runs, which is the
   * only one this screen ever opens on.
   */
  // Mesmo `today` operacional de cima, e pela mesma razao: a meia-noite e meia a noite
  // de ontem ainda esta a correr, logo ontem ainda nao aconteceu por inteiro. Eram duas
  // declaracoes com a mesma intencao e fontes diferentes.
  const to = periodEnd ? periodElapsedTo(periodEnd, today) : "";
  const stillRunning = !!periodEnd && to !== periodEnd;

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["finance-close", from, to, period?.id],
    enabled: !!period,
    queryFn: async () => {
      const db = supabase as any;
      const [emp, clocked, opening, payroll, manual, board, rotas, comments] = await Promise.all([
        db.from("employees")
          // Leavers too: whoever left on or after the period's first day worked part of
          // it and is owed for it. `inClosePeriod` below keeps the rest out.
          .select("id, full_name, employee_ref, headcount_area_id, department, shift_group, shift_pattern_id, active, left_on, started_on, shift_patterns(name, days)")
          .or(`active.eq.true,left_on.gte.${from}`),
        // Paged, because this is what somebody is paid from. A pay period holds more
        // than a thousand attendance rows and PostgREST caps an unbounded select there
        // silently — the close would simply have counted fewer days for whoever sorted
        // last.
        fetchAllRows<any>({
          range: (a, b) => db.from("attendance_days")
            // `on_date`, because the hand-marked board records the SAME days and the
            // two used to be added. Without the date there is no way to tell a day
            // both recorded from two days one of them did.
            .select("employee_id, on_date, worked_minutes, balance_minutes, absence_name")
            .gte("on_date", from).lte("on_date", to)
            .order("on_date", { ascending: true }).order("employee_id", { ascending: true })
            .range(a, b),
        }).then((data: any[]) => ({ data, error: null })),
        // Everything before the period: the hour bank as it stood when it opened.
        // REPORTED, NOT PAID FROM. Nothing ever settles this bank — no period has ever
        // had a payroll figure keyed — so adding it to the period's balance paid June's
        // overtime again in August. It stays on the row as the running history.
        fetchAllRows<any>({
          range: (a, b) => db.from("attendance_days")
            .select("employee_id, balance_minutes")
            .lt("on_date", from)
            .order("on_date", { ascending: true }).order("employee_id", { ascending: true })
            .range(a, b),
        }).then((data: any[]) => ({ data, error: null })),
        db.from("overtime_entries").select("employee_id, hours").eq("period_id", period!.id),
        // `on_date`, not `date` — the column the manual marks actually use.
        fetchAllRows<any>({
          range: (a, b) => db.from("employee_attendance").select("employee_id, on_date, status")
            .gte("on_date", from).lte("on_date", to)
            .order("on_date", { ascending: true }).order("employee_id", { ascending: true })
            .range(a, b),
        }).then((data: any[]) => ({ data, error: null })),
        // Days somebody came in for and was only there for part of — in late, home
        // early, or both. Nothing has ever counted these: the board stored the time and
        // every screen still recorded a full day.
        // The whole board for the period, not just the early leavers. It answers the
        // other question — how many shifts were they due and how many did they come to
        // — which used to be a second table underneath this one, over the same people
        // and the same dates. Paged: this period holds 1524 rows and PostgREST returns
        // a thousand without a word.
        fetchAllRows<any>({
          range: (a, b) => db.from("daily_allocations")
            .select("employee_id, on_date, status, shift, left_early_at, arrived_late_at")
            .gte("on_date", from).lte("on_date", to)
            .order("on_date", { ascending: true }).order("employee_id", { ascending: true })
            .range(a, b),
        }).then((data: any[]) => ({ data, error: null })),
        db.from("shift_patterns").select("id, starts_at, ends_at, break_minutes"),
        db.from("finance_close_comments").select("employee_id, comment").eq("period_id", period!.id),
      ]);
      for (const r of [emp, clocked, opening, payroll, manual, board, rotas, comments]) if (r.error) throw r.error;

      // Which DAYS each board was filled in for, not merely whether it ever was.
      //
      // This was a set of shift names, and one planned day made a whole period count.
      // The Night board holds thirty names on 07/08 and nothing on the other
      // twenty-seven days of this period, so that single day flipped all forty-eight of
      // the night crew from excluded to a full period short. The Day board is empty on
      // 31/07 and holds two names on 06/08 — two Fridays and Thursdays that would read
      // as everybody failing to turn up.
      // And not every row on a date plans it. A HOLIDAY IS BOOKED BEFORE THE DAY
      // EXISTS: on 07/09 the Night board held one drawn day and sixteen dates of leave
      // keyed on 14/08, three weeks earlier. Counted as planned, those sixteen dates
      // charged forty-eight people with shifts they could not yet have failed to work.
      const plannedByShift = plannedBoardDates((board.data ?? []) as any[]);

      const byId = new Map<string, ClosePersonInput>();
      for (const e of (emp.data ?? []) as any[]) {
        if (!inClosePeriod(e, from, to)) continue;
        // The crew and the board are two different answers and this used to ask for
        // one of them twice.
        //
        // `boardShiftFor` folds the five crews onto the two wall charts the factory
        // plans, so Weekend, Warehouse Day and Warehouse Weekend all came back "Day":
        // fifty-eight people inside a subtotal of seventy-seven, and no filter that
        // could ask for any of them. The close groups by CREW — it is what says which
        // days somebody was due in.
        //
        // The board is still what `plannedDates` has to be read from. `daily_
        // allocations.shift` only ever holds Day and Night, so looking that up by crew
        // would find nothing for the Fri–Mon crew and hand all forty of them an empty
        // set — every one of them reading as a full period over their rota.
        const crew = (e.shift_group as string | null) ?? null;
        const board = boardShiftFor(e.shift_group);
        byId.set(e.id, {
          employeeId: e.id, name: e.full_name, department: e.department ?? null,
          employeeRef: (e.employee_ref ?? "").trim() || null,
          comment: null,
          lineId: e.headcount_area_id ?? null,
          shift: crew,
          leftOn: e.active === false ? (e.left_on ?? null) : null,
          // Only a first day inside the period is worth saying: everybody else was here
          // when it opened.
          startedOn: e.started_on && e.started_on > from ? e.started_on : null,
          openingBalanceMin: null, clockedBalanceMin: null,
          payrollOtHours: null, absences: {}, daysPresent: 0,
          partDayHours: 0,
          patternName: e.shift_patterns?.name ?? null,
          patternDays: e.shift_patterns?.days ?? null,
          shiftsWorked: 0, shiftsHoliday: 0,
          plannedDates: plannedByShift.get(board ?? "Day") ?? new Set<string>(),
        });
      }

      // The rota is what says how long the shift was, so a person with none on file
      // contributes nothing to the part-day figure rather than a guessed shortfall.
      const rotaById = new Map(((rotas.data ?? []) as any[]).map((p) => [p.id, p]));
      const patternOf = new Map(
        ((emp.data ?? []) as any[]).map((e) => [e.id, rotaById.get(e.shift_pattern_id)]),
      );

      // One pass over the board for both answers it holds: shifts turned up for, and
      // hours of a shift somebody came in for and was not there for.
      for (const a of (board.data ?? []) as any[]) {
        const p = byId.get(a.employee_id); if (!p) continue;
        if (a.status === "assigned" || a.status === "overtime") p.shiftsWorked += 1;
        else if (a.status === "holiday") p.shiftsHoliday += 1;

        if (!a.left_early_at && !a.arrived_late_at) continue;
        const rota = patternOf.get(a.employee_id);
        if (!rota) continue;
        // The two ends of the day read together, not summed. A person in at nine and
        // home at two was there for one window, and two separate shortfalls added up
        // would take the break off both halves of a break they had once.
        const cut = partDay({ arrivedLateAt: a.arrived_late_at, leftEarlyAt: a.left_early_at }, {
          startsAt: rota.starts_at, endsAt: rota.ends_at, breakMinutes: rota.break_minutes,
        });
        if (cut) p.partDayHours = round2(p.partDayHours + cut.missedHours);
      }

      for (const o of (opening.data ?? []) as any[]) {
        const p = byId.get(o.employee_id); if (!p) continue;
        p.openingBalanceMin = (p.openingBalanceMin ?? 0) + (o.balance_minutes ?? 0);
      }

      for (const d of (clocked.data ?? []) as any[]) {
        const p = byId.get(d.employee_id); if (!p) continue;
        p.clockedBalanceMin = (p.clockedBalanceMin ?? 0) + (d.balance_minutes ?? 0);
      }

      // The days themselves are counted once, across BOTH records of them.
      //
      // The clocks and the hand-marked board describe the same day, and this read each
      // in a loop of its own and added them: 1072 days counted twice as present and 145
      // twice as an absence, over eighty-two people. `countDaysAway` keys on the day, so
      // the clocks answer for a day they recorded and the mark answers for a day they
      // did not.
      // What the short hours were, per person: all of them, and those of sick and
      // unpaid days. Read from the same clock rows as the balance.
      for (const [id, h] of negativeHoursByPerson((clocked.data ?? []) as any[])) {
        const p = byId.get(id); if (!p) continue;
        p.sickHours = h.sickHours; p.unpaidHours = h.unpaidHours; p.negativeHours = h.negativeHours;
      }

      for (const [id, c] of countDaysAway(
        (clocked.data ?? []) as any[], (manual.data ?? []) as any[],
      )) {
        const p = byId.get(id); if (!p) continue;
        p.daysPresent = c.daysPresent;
        p.absences = c.absences;
      }

      for (const o of (payroll.data ?? []) as any[]) {
        const p = byId.get(o.employee_id); if (!p) continue;
        p.payrollOtHours = (p.payrollOtHours ?? 0) + Number(o.hours ?? 0);
      }

      for (const c of (comments.data ?? []) as any[]) {
        const p = byId.get(c.employee_id); if (!p) continue;
        p.comment = c.comment || null;
      }

      // Only people with something to report in the period.
      // Anybody the period touched — a rota that expected them, a clock that recorded
      // them, or a mark on the board. The shift side works for everybody today, which
      // the hours side does not: `attendance_days` is empty until TimeMoto is imported.
      return buildClose(
        [...byId.values()].filter(
          (p) => p.clockedBalanceMin != null || p.payrollOtHours != null
            || p.openingBalanceMin != null
            || p.daysPresent > 0 || Object.keys(p.absences).length > 0
            || p.partDayHours > 0
            || p.shiftsWorked > 0 || p.shiftsHoliday > 0
            || !!p.patternDays?.length,
        ),
        from, to,
      );
    },
  });

  /**
   * The board's areas — every line and support area, switched-off ones included.
   *
   * Read here rather than written down, so a line added on the board is a line here.
   * The switched-off ones are read too: Pill Line is inactive and still has people
   * placed on it, and a close that could not name their line would print a blank.
   */
  const { data: areas = [] } = useQuery({
    queryKey: ["finance-close-areas"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("headcount_areas")
        .select("id, name, active, sort_order");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; active: boolean; sort_order: number }[];
    },
    staleTime: 5 * 60 * 1000,
  });
  /** The close's rows with their line named. No figure changes: only a label is added. */
  const closeRows = useMemo(() => {
    const name = new Map(areas.map((a) => [a.id, a.name]));
    return rows.map((r) => ({ ...r, lineName: r.lineId ? name.get(r.lineId) ?? null : null }));
  }, [rows, areas]);

  /**
   * One crew, or the whole factory.
   *
   * The night crew is sixty people on a rota of its own and the Fri–Mon crew is forty
   * more; their overtime behaves nothing like the Mon–Thu crews' — reading one figure
   * for the whole factory hid which side of it the hours were on. This offered two
   * choices and the factory has five crews, so three of them had no view at all.
   *
   * "Everybody" is the default because the close is a whole-factory document; the
   * subtotals add up to it exactly, since a person belongs to one crew.
   */
  const [shiftFilter, setShiftFilter] = useState<string>("all");

  /**
   * And one department, which is the other half of the question people actually ask.
   *
   * "Production weekend" is not a crew. The Weekend crew is forty people and thirty-one
   * of them are on the lines; the rest are Hygiene, Lab and Office working the same
   * days. Asked for by crew alone, a question about thirty-one came back as a subtotal
   * of forty.
   *
   * A second select rather than a "Production Weekend" entry in the first: composed,
   * the same two answer Production Night and Hygiene Weekend too, and the crew list
   * stays a list of crews.
   *
   * Ticked rather than picked: "Hygiene and Lab" is one question too, and with a
   * single choice it was two exports added up by hand. Nothing ticked is every
   * department.
   */
  const [deptFilter, setDeptFilter] = useState<string[]>([]);
  const departments = useMemo(() => closeDepartments(closeRows), [closeRows]);
  // Departments are read off the WHOLE period, not off the chosen crew: narrowing both
  // ways round would make each select rewrite the other's options as you used them.
  // A ticked department the new period does not hold drops out of the filter rather
  // than leaving it narrowed to somebody who is not there.
  const department = useMemo(
    () => deptFilter.filter((d) => departments.includes(d)),
    [deptFilter, departments],
  );
  const allDepartments = department.length === 0;
  const departmentNames = department.map(departmentLabel).join(" + ");
  const toggleDepartment = (d: string) => setDeptFilter((cur) =>
    (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  /**
   * Lines, ticked like the departments. Every area the board knows is offered, with
   * how many people of this close sit on it — a line with nobody is offered with a
   * zero rather than left out, so "nobody on L7" is something the screen can say.
   * Keyed on the area's id, not its name.
   */
  const [lineFilter, setLineFilter] = useState<string[]>([]);
  const lineOptions = useMemo(() => closeLineOptions(closeRows, areas), [closeRows, areas]);
  const line = useMemo(
    () => lineFilter.filter((l) => lineOptions.some((o) => o.id === l)),
    [lineFilter, lineOptions],
  );
  const allLines = line.length === 0;
  const lineLabel = (id: string) => lineOptions.find((o) => o.id === id)?.label ?? "—";
  const lineNames = line.map(lineLabel).join(" + ");
  const toggleLine = (id: string) => setLineFilter((cur) =>
    (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  /**
   * One person, or a few, by name or badge number. Narrows everything the filters
   * narrow — the table, the subtotals, the figures and the paper — so the printed
   * total is always the total of the rows printed above it.
   */
  const [search, setSearch] = useState("");
  const query = search.trim();

  // The crews are read off the chosen department, so picking Warehouse does not leave
  // Night in the list offering a view of nobody.
  const inDept = useMemo(
    () => filterClose(closeRows, { crew: "all", department, line }),
    [closeRows, department, line],
  );
  const crews = useMemo(() => closeCrews(inDept), [inDept]);
  // A crew that emptied when the period or the department changed must not leave the
  // page showing nothing with a filter nobody can see the effect of.
  const crew = shiftFilter !== "all" && !crews.includes(shiftFilter) ? "all" : shiftFilter;
  /** Everything but the search: what "Showing 3 of 41" is out of. */
  const filtered = useMemo(
    () => filterClose(closeRows, { crew, department, line }),
    [closeRows, crew, department, line],
  );
  const shown = useMemo(() => searchClose(filtered, query), [filtered, query]);
  const inDeptSearched = useMemo(() => searchClose(inDept, query), [inDept, query]);

  const totals = useMemo(() => closeTotals(shown), [shown]);
  /**
   * Every crew side by side, so the split is readable without touching the filter.
   * Within the chosen department, so the subtotals still add up to the table below.
   */
  const byShift = useMemo(
    () => crews.map((s) => ({ shift: s, ...closeTotals(filterByCrew(inDeptSearched, s)) }))
      .filter((t) => t.people > 0),
    [inDeptSearched, crews],
  );

  /** What the page is showing, said out loud — it is printed and handed to somebody. */
  const scope = [
    allDepartments ? null : departmentNames,
    crew === "all" ? null : crewLabel(crew),
    allLines ? null : lineNames,
    query ? `matching “${query}”` : null,
  ].filter(Boolean).join(" · ");

  /**
   * The filter goes in the filename, whatever the format.
   *
   * A close of thirty-one people and a close of a hundred and seventy-six are the same
   * file otherwise, and the one that lands in payroll's inbox is whichever was
   * downloaded second.
   */
  const fileBase = `finance-close-${period?.name?.replace(/\s+/g, "-").toLowerCase() ?? from}${
    scope ? `-${scope.replace(/\W+/g, "-").toLowerCase()}` : ""}`;

  useEffect(() => { setGroupExcel(null); }, [shown, fileBase]);

  /**
   * The period's own dates, and separately the part of it that has run.
   *
   * The clamped end shown as the period's end would say the period is shorter than it
   * is; the period's end alone would say the figures cover days nobody has worked yet.
   * Both are stated, because the second is why the shift counts look low.
   */
  const headerDescription = period
    ? `${period.name} · ${fmtDate(from)} → ${fmtDate(periodEnd)}`
      + `${stillRunning ? ` · counted to ${fmtDate(to)}` : ""}`
      + `${scope ? ` · ${scope} only` : ""}`
    : "No pay period set";

  /** Everything the PDF and the workbook need, built once for both. */
  const exportInput = (): CloseExportInput => ({
    periodName: period?.name ?? "No period",
    from, to: periodEnd, countedTo: to, scope,
    rows: shown,
    totals,
    byCrew: byShift.map((t) => ({ crew: crewLabel(t.shift), totals: t })),
    fileBase,
    columns: printColumns,
    payrollRegister: otShown.map((entry) => {
      const employee = (otEmployees ?? []).find((e) => e.id === entry.employee_id);
      return { name: employee?.full_name ?? "Employee no longer on file", employeeRef: employee?.employee_ref ?? null,
        department: employee?.department ?? "", hours: Number(entry.hours), note: entry.note ?? "",
        importedAt: entry.imported_at ?? null, sourceNote: entry.source_note ?? null };
    }),
  });

  const prepareGroupedExcel = async () => {
    if (groupExcelBusy || shown.length === 0) return;
    setGroupExcelBusy(true);
    setGroupExcel(null);
    try {
      const input = exportInput();
      const wb = await buildCloseWorkbook(input, { groupByShiftDepartment: true });
      const bytes = await wb.xlsx.writeBuffer();
      setGroupExcel({
        blob: new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        filename: `${input.fileBase}-by-shift-department.xlsx`,
      });
    } catch (e) {
      toast.error("The workbook could not be built.", { description: String((e as Error)?.message ?? e) });
    } finally {
      setGroupExcelBusy(false);
    }
  };

  /* ─── Paper ───────────────────────────────────────────────────────────── */
  const [printKeys, setPrintKeys] = usePrintColumnKeys();
  const [printOpen, setPrintOpen] = useState(false);
  const printColumns = useMemo(() => pickPrintColumns(printKeys), [printKeys]);
  // Screen-only column choice: what the register shows on this device. Separate from the
  // print settings, so hiding a column on screen never changes what gets printed or exported.
  const [screenKeys, setScreenKeys] = useState<string[]>(() => {
    try {
      const current = window.localStorage.getItem("finance-close.screen-columns.v3");
      const raw = current
        ?? window.localStorage.getItem("finance-close.screen-columns.v2")
        ?? window.localStorage.getItem("finance-close.screen-columns.v1");
      const saved = raw ? JSON.parse(raw) : null;
      if (Array.isArray(saved) && saved.every((k) => typeof k === "string")) {
        // An older saved choice predates the newer columns: include them once, then
        // respect whatever this browser chooses under the v3 key from then on.
        return current ? saved : carryColumnChoice(saved);
      }
    } catch { /* storage blocked: show everything */ }
    return CLOSE_COLUMNS.map((c) => c.key);
  });
  useEffect(() => {
    try { window.localStorage.setItem("finance-close.screen-columns.v3", JSON.stringify(screenKeys)); } catch { /* ignore */ }
  }, [screenKeys]);
  const screenSet = useMemo(() => new Set(screenKeys), [screenKeys]);
  const show = (key: string) => screenSet.has(key);
  const screenColumns = useMemo(
    () => CLOSE_COLUMNS.filter((c) => c.alwaysPrinted || screenSet.has(c.key)),
    [screenSet],
  );
  const toggleScreenColumn = (key: string) =>
    setScreenKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const orientation = printOrientation(printColumns);
  const printCaption = `Applied Nutrition · Finance Close · ${period?.name ?? "No period"} · ${fmtDate(from)} → ${fmtDate(periodEnd)}`
    + `${stillRunning ? ` · counted to ${fmtDate(to)}` : ""}`
    + `${scope ? ` · ${scope} only` : ""}`;
  const printFooter = `Applied Nutrition · Finance Close · ${period?.name ?? "No period"} · ${shown.length} people`
    + `${scope ? ` · ${scope}` : ""} · printed ${fmtDate(today)}`;
  /**
   * Payslip drafts: one A4 per person, hours only, never money (07/11/2026). For the
   * people the filters show, or for one person from their row. Read when printed and
   * kept nowhere, so the sheet is always what the close says now.
   */
  const [payslipBusy, setPayslipBusy] = useState(false);
  const printPayslips = async (people: typeof shown) => {
    if (!period || !to || people.length === 0 || payslipBusy) return;
    setPayslipBusy(true);
    try {
      const raw = await fetchPayslipRaw(from, to);
      const drafts = assemblePayslipDrafts(people, raw, { period, to, today, now: new Date() });
      await printPayslipDrafts(drafts, `Payslip drafts · ${period.name}${people.length === 1 ? ` · ${people[0].name}` : ""}`);
    } catch (e) {
      toast.error("The payslip drafts could not be built.", { description: String((e as Error)?.message ?? e) });
    } finally {
      setPayslipBusy(false);
    }
  };

  /** Closed first, then printed: an open dialog over the page would print over it. */
  const printNow = () => {
    setPrintOpen(false);
    window.setTimeout(() => window.print(), 300);
  };

  /**
   * The register below, narrowed to the same crew.
   *
   * Filtered on the ENTRY's employee, not by handing the panel a shorter employee
   * list: the panel builds its rows from the entries and looks each name up, so a
   * shortened list would have turned the other crews' rows into "Employee no longer on
   * file" instead of hiding them.
   */
  const otShown = useMemo(() => {
    if (crew === "all" && allDepartments && allLines && !query) return otEntries ?? [];
    // The search reads the same rows the close does, so the register shows exactly the
    // people the table above it found.
    const found = query ? new Set(shown.map((r) => r.employeeId)) : null;
    const byId = new Map((otEmployees ?? []).map((e) => [e.id, {
      crew: e.shift_group ?? NO_CREW,
      department: (e.department ?? "").trim() || NO_DEPARTMENT,
      line: e.headcount_area_id ?? NO_LINE,
    }]));
    return (otEntries ?? []).filter((e) => {
      const who = byId.get(e.employee_id);
      // Keyed against somebody no longer on file: there is no crew or department to
      // match, so they only appear under the unfiltered view. Which is where anybody
      // reconciling the register will be looking for them.
      if (!who) return false;
      return (crew === "all" || who.crew === crew)
        && inDepartments(who.department, department)
        && (allLines || line.includes(who.line))
        && (!found || found.has(e.employee_id));
    });
  }, [otEntries, otEmployees, crew, department, allDepartments, line, allLines, query, shown]);
  const num = (n: number | null) => (n == null ? "—" : n.toFixed(2));

  return (
    <DashboardLayout>
      {/* `print-content` é o que a folha de impressão global tem por gancho, e este ecrã
          nunca lha deu: sem ela nada em `@media print` toca nesta tabela, que sai com a
          largura do ecrã — 1506px numa folha A4 retrato de 794px. Present, Sick,
          Holiday, Unpaid e Part day eram impressas para fora do papel, sem um corte,
          uma barra ou um aviso que o dissesse.
          `print-landscape` porque as larguras destas dezoito colunas somam 264mm: não
          cabem em pé de maneira nenhuma. `print-dense` porque são duzentas e uma
          pessoas, e o padding de ecrã por fila custa folhas. */}
      {/* `close-portrait` when the ticked columns fit standing up — see
          `printOrientation` and `@page finance-close-portrait`. */}
      <div className={`space-y-4 print-content print-landscape print-dense close-sheet${
        orientation === "portrait" ? " close-portrait" : ""}`}>
        <BackButton className="print:hidden" />
        <WorkforceTabs />

        {/* Dito quando o ecra abriu num periodo que nao e o de hoje.
            Sem isto o fecho abria noutro periodo sem o declarar, e um ecra de folha a
            mostrar o periodo errado com numeros certos e pior do que um vazio: le-se
            como se fosse sobre agora. Imprime, porque a folha que sai daqui e arquivada
            e tem de dizer que nao e a do periodo corrente. */}
        {periodIsFallback && period && (
          <p className="print-keep rounded border border-warning/50 bg-warning/5 p-2 text-xs">
            Today is not inside any pay period, so this opened on the last one that had
            started — <b>{period.name}</b>. Pick another above if that is not the one you want.
          </p>
        )}

        <ModuleHeader
          title="Finance Close"
          description={`Overtime Verification & Payroll · ${headerDescription}`}
          // Todo o `<header>` é escondido na impressão, e este carrega o nome do
          // documento, o período, as datas e o filtro que o produziu. Sem `print-keep`
          // a folha começava na tabela dos turnos: uma folha de pagamento sem data
          // nenhuma, que ninguém pode arquivar nem conferir.
          className="print-keep"
        >
          {/* In the header rather than under it: choosing the period and the shift is
              choosing what the whole page is about, and both were sitting below the
              title as though they were filters on a table. */}
          <Select value={period?.id ?? ""} onValueChange={setPeriodId}>
            <SelectTrigger className="h-9 w-[260px] border-white/25 bg-white/10 text-white">
              <SelectValue placeholder="Choose a period" />
            </SelectTrigger>
            <SelectContent>
              {periods.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name} · {p.start_date} → {p.end_date}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* Department first, crew second — it is the order the question is asked in
              ("production weekend"), and the department is what narrows the crew list
              rather than the other way round. */}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                aria-label="Departments"
                className="h-9 w-[190px] justify-between print:hidden border-white/25 bg-white/10 px-3 font-normal text-white hover:bg-white/15 hover:text-white"
              >
                <span className="truncate">
                  {allDepartments ? "Every department"
                    : department.length <= 2 ? departmentNames
                    : `${department.length} departments`}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-1">
              <Label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 font-normal hover:bg-muted">
                <Checkbox checked={allDepartments} onCheckedChange={() => setDeptFilter([])} />
                Every department
              </Label>
              <div className="my-1 h-px bg-border" />
              {departments.map((d) => (
                <Label key={d} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 font-normal hover:bg-muted">
                  <Checkbox checked={department.includes(d)} onCheckedChange={() => toggleDepartment(d)} />
                  {departmentLabel(d)}
                </Label>
              ))}
            </PopoverContent>
          </Popover>
          <Select value={crew} onValueChange={setShiftFilter}>
            <SelectTrigger className="h-9 w-[190px] border-white/25 bg-white/10 text-white"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every crew</SelectItem>
              {crews.map((c) => (
                <SelectItem key={c} value={c}>{crewLabel(c)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {/* Opens the print settings first: which columns go on paper is decided before
              the paper, not discovered on it. */}
          <Button size="sm" variant="secondary" className="print:hidden" onClick={() => setPrintOpen(true)}>
            <Printer className="mr-1.5 h-4 w-4" /> Print
          </Button>
          <Button
            size="sm" variant="secondary" className="print:hidden"
            disabled={shown.length === 0 || payslipBusy}
            onClick={() => { void printPayslips(shown); }}
            title="One A4 per person shown: hours, overtime, schedule and time off. No pay amounts."
          >
            <ReceiptText className="mr-1.5 h-4 w-4" /> {payslipBusy ? "Building…" : `Payslip drafts (${shown.length})`}
          </Button>
          {/* Three formats for three jobs, behind one button. The PDF is the sheet you
              hand somebody, the workbook is the one payroll sums, and the CSV is what
              feeds another system. They were one CSV, and the print button was the only
              way to get a readable page out of an eighteen-column table. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="secondary" className="print:hidden" disabled={shown.length === 0 || groupExcelBusy}>
                <Download className="mr-1.5 h-4 w-4" /> {groupExcelBusy ? "Preparing Excel…" : "Export"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {/* Caught, because building a PDF is async and a rejected promise here
                  would be a click that does nothing and says nothing — on the one
                  screen where "no file arrived" is indistinguishable from "the period
                  is empty". */}
              <DropdownMenuItem onSelect={() => {
                exportClosePdf(exportInput()).catch((e) => {
                  toast.error("The PDF could not be built.", { description: String(e?.message ?? e) });
                });
              }}>
                <FileText className="mr-2 h-4 w-4" /> PDF · to hand over
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => {
                // Inside a promise, so a throw while gathering the input reaches the
                // same toast as one while building the file.
                Promise.resolve().then(() => exportCloseExcel(exportInput())).catch((e) => {
                  toast.error("The workbook could not be built.", { description: String(e?.message ?? e) });
                });
              }}>
                <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel · to add up
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { void prepareGroupedExcel(); }}>
                <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel · employees by shift & department
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => downloadCsv(
                `${fileBase}.csv`, CLOSE_HEADERS, closeToCsvRows(shown),
              )}>
                <FileDown className="mr-2 h-4 w-4" /> CSV · to feed another system
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {groupExcel && (
            <Button size="sm" variant="secondary" className="print:hidden" onClick={() => downloadCloseExcel(groupExcel.blob, groupExcel.filename)}>
              <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Download Excel · shift & department
            </Button>
          )}
        </ModuleHeader>

        <div className="print:hidden">
          {can("workforce.manage") && <PayslipReviewPublish period={period ?? null} employeeIds={shown.map(r => r.employeeId)} today={today} disabled={isLoading} />}
        </div>

        {/* Sem resumo por cima do registo: as oito caixas e a tabela por tripulação
            repetiam o que a tabela já diz, e empurravam-na para a segunda folha. O
            documento começa no registo e fecha com a fila de totais no fim dele. */}

        {/* Said before the table, not in a footnote: somebody is about to pay from
            this, and the two columns are not two halves of a total. */}
        {/* What still stands between this period and a close nobody has to redo. For the
            people the filters show; a name puts them in the search. */}
        <CloseReadinessPanel rows={filtered} period={period ?? null} to={to} today={today} onPick={(name) => setSearch(name)} />

        <p className="flex items-start gap-1.5 rounded-md border border-warning/30 bg-warning/5 p-2.5 text-2xs print:hidden">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-strong" />
          <span>
            <b>Each period settles on its own.</b> Overtime is what this period ended above zero
            and hours deducted is what it ended below. <b>Opening</b> and <b>closing</b> are the hour
            bank — the running history, printed so a person paid 5 h this period can still be seen
            50 h down since June — and they are <b>not</b> added to what is paid.{" "}
            <b>Payroll OT</b> is what the office keyed in; the two are never added together, and the{" "}
            <b>Δ</b> is the disagreement to settle before anybody is paid. A dash means that side
            reported nothing, which is not zero.
            {totals.payrollEmpty && (
              <> <b className="text-warning-strong">No payroll overtime has been keyed for this period at all</b>,
                so there is nothing to compare and the gap cannot be read as agreement.</>
            )}
            {!totals.payrollEmpty && totals.unreconciled > 0 && (
              <> <b>{totals.unreconciled}</b> {totals.unreconciled === 1 ? "person has" : "people have"} a
                figure on one side only.</>
            )}
          </span>
        </p>

        {/* Search, lines and the paper: the controls that act on the register below,
            kept beside it rather than in the title band with the period. */}
        <section aria-label="Find and print" className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setSearch(""); }}
              placeholder="Search by employee name or number"
              aria-label="Search by employee"
              className="h-9 pl-8 pr-8"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" aria-label="Columns" className="h-9 justify-between gap-2 font-normal">
                <Columns3 className="h-4 w-4 opacity-60" />
                <span>Columns</span>
                <span className="text-xs text-muted-foreground">{screenColumns.length}/{CLOSE_COLUMNS.length}</span>
                <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-h-[60vh] w-64 overflow-y-auto p-1">
              {CLOSE_COLUMNS.map((c) => (
                <Label key={c.key} className={`flex items-center gap-2 rounded-sm px-2 py-1.5 font-normal hover:bg-muted ${c.alwaysPrinted ? "cursor-default opacity-60" : "cursor-pointer"}`}>
                  <Checkbox
                    checked={c.alwaysPrinted || screenSet.has(c.key)}
                    disabled={c.alwaysPrinted}
                    onCheckedChange={() => toggleScreenColumn(c.key)}
                  />
                  {c.header}
                </Label>
              ))}
              <div className="my-1 h-px bg-border" />
              <Button variant="ghost" size="sm" className="h-8 w-full justify-start font-normal"
                onClick={() => setScreenKeys(CLOSE_COLUMNS.map((c) => c.key))}>
                Show all
              </Button>
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" aria-label="Lines" className="h-9 justify-between gap-2 font-normal">
                <Rows3 className="h-4 w-4 opacity-60" />
                <span className="max-w-[180px] truncate">
                  {allLines ? "Every line" : line.length <= 2 ? lineNames : `${line.length} lines`}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-h-[60vh] w-72 overflow-y-auto p-1">
              <Label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 font-normal hover:bg-muted">
                <Checkbox checked={allLines} onCheckedChange={() => setLineFilter([])} />
                Every line
              </Label>
              <div className="my-1 h-px bg-border" />
              {lineOptions.length === 0 && (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  No lines are set up on the headcount board.
                </p>
              )}
              {lineOptions.map((o) => (
                <Label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 font-normal hover:bg-muted">
                  <Checkbox checked={line.includes(o.id)} onCheckedChange={() => toggleLine(o.id)} />
                  <span className={`flex-1 truncate ${o.people === 0 ? "text-muted-foreground" : ""}`}>
                    {o.label}{o.inactive && <span className="text-2xs text-muted-foreground"> · switched off</span>}
                  </span>
                  <span className="font-figure text-xs tabular-nums text-muted-foreground"
                    title={o.people === 0 ? "Nobody in this close is placed on this line" : undefined}>
                    {o.people}
                  </span>
                </Label>
              ))}
            </PopoverContent>
          </Popover>

          <span className="text-xs text-muted-foreground" aria-live="polite" data-testid="close-count">
            {query || !allLines
              ? <>Showing <b className="text-foreground">{shown.length}</b> of {query ? filtered.length : closeRows.length}</>
              : <>{shown.length} {shown.length === 1 ? "person" : "people"}</>}
          </span>

          <Button size="sm" variant="outline" className="ml-auto h-9" onClick={() => setPrintOpen(true)}>
            <Settings2 className="mr-1.5 h-4 w-4" /> Print settings
            <span className="ml-1.5 text-xs text-muted-foreground">
              {printColumns.length}/{CLOSE_COLUMNS.length}
            </span>
          </Button>
        </section>

        <ClosePrintSettings
          open={printOpen}
          onOpenChange={setPrintOpen}
          keys={printKeys}
          onKeysChange={setPrintKeys}
          rows={shown}
          caption={printCaption}
          footer={printFooter}
          onPrint={printNow}
        />
        <FinanceCloseCommentDialog
          periodId={period?.id ?? ""}
          person={commentFor}
          onClose={() => setCommentFor(null)}
        />

        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>
            ) : shown.length === 0 ? (
              // An empty filter and an empty period are different facts, and the period
              // message read as "the factory recorded nothing" when it meant "nobody in
              // Warehouse works nights".
              <div className="p-6 text-center text-sm text-muted-foreground">
                {query
                  ? <>No employee matches <b>“{query}”</b>{filtered.length < closeRows.length ? " with the filters above" : ""}.{" "}
                      <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setSearch("")}>Clear the search</Button></>
                  : !allLines && filtered.length === 0
                  ? <>Nobody in this close is placed on <b>{lineNames}</b>{scope !== lineNames ? <> within <b>{scope}</b></> : null}.
                      Lines are assigned on the employee&apos;s record.</>
                  : scope
                  ? <>Nobody in <b>{scope}</b> in this period.</>
                  : <>Nothing recorded in this period. Overtime arrives from a TimeMoto import on the
                     Attendance page, or from the office keying it into the overtime register.</>}
              </div>
            ) : (
              <>
              {/* The sheet: only the ticked columns, so it can change without the
                  screen changing. See FinanceClosePrint.tsx. */}
              <ClosePrintTable
                rows={shown}
                columns={printColumns}
                caption={printCaption}
                footer={printFooter}
                className="hidden print:table close-register w-full"
              />
              <div className="overflow-x-auto print:hidden">
                <Table className="close-screen">
                  {/* Ecrã apenas. As larguras do papel, a legenda que se repete em cada
                      folha e o rodapé que a assina vivem na `ClosePrintTable`, que lê
                      só as colunas escolhidas nas definições de impressão. */}
                  <TableHeader>
                    {/* A banded row above the column names, because this row carries
                        two answers that must never be added: the board says whether
                        somebody turned up, the clocks say how long they stayed.
                        Somebody who works every shift and goes home at two is level
                        under SHIFTS and short under HOURS, and without the band a
                        reader has fifteen columns and no way to tell which question
                        any of them answered. */}
                    <TableRow className="hover:bg-transparent">
                      {/* Counted off CLOSE_COLUMNS, not written by hand. Written by hand
                          they read 3 + 3 + 5 + 5 over a table of EIGHTEEN columns, so
                          everything past the tenth sat one band to the left: Payroll OT
                          and Δ were printed under "Days away" — hours labelled as days
                          of absence, on the sheet somebody is paid from — and the last
                          two columns had no band at all. */}
                      {closeBandSpans(screenColumns).map((b) => (
                        <TableHead
                          key={b.band}
                          colSpan={b.span}
                          className={b.label
                            ? "close-band border-l text-center text-2xs font-bold uppercase tracking-widest text-muted-foreground"
                            : undefined}
                        >
                          {b.label}
                        </TableHead>
                      ))}
                    </TableRow>
                    {/* Same source as the band above it, so a column added to one can
                        never leave the other a cell short. */}
                    <TableRow>
                      {screenColumns.map((c, i) => (
                        <TableHead
                          key={c.key}
                          className={[
                            c.align === "right" ? "text-right" : "",
                            // A rule where a band starts, so the eye can see the join.
                            i > 0 && screenColumns[i - 1].band !== c.band ? "border-l" : "",
                          ].filter(Boolean).join(" ") || undefined}
                        >
                          {c.header}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((r) => (
                      <TableRow key={r.employeeId}>
                        {show("name") && (<TableCell className="font-medium">
                          <span className="inline-flex items-center gap-1">
                            {r.name}
                            {r.startedOn && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-2xs font-semibold text-emerald-900"
                                title="Started during this period — due shifts only from this date">
                                Started {ukDate(r.startedOn)}
                              </span>
                            )}
                            {r.leftOn && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-2xs font-semibold text-amber-900"
                                title="Left the company — paid for the days worked up to this date">
                                Left {ukDate(r.leftOn)}
                              </span>
                            )}
                            <Button
                              type="button" size="icon" variant="ghost" className="h-6 w-6 print:hidden"
                              aria-label={`Payslip draft for ${r.name}`} title="Payslip draft (hours only)"
                              disabled={payslipBusy} onClick={() => { void printPayslips([r]); }}
                            >
                              <ReceiptText className="h-3.5 w-3.5" />
                            </Button>
                          </span>
                        </TableCell>)}
                        {show("employeeRef") && (<TableCell className="font-figure text-xs tabular-nums text-muted-foreground">{r.employeeRef ?? "—"}</TableCell>)}
                        {show("shift") && (<TableCell className="text-xs text-muted-foreground">{r.shift ?? "—"}</TableCell>)}
                        {show("department") && (<TableCell className="text-xs text-muted-foreground">{r.department ?? "—"}</TableCell>)}
                        {show("startedOn") && (<TableCell className={`whitespace-nowrap text-xs ${r.startedOn ? "font-semibold text-emerald-900" : "text-muted-foreground"}`}>{r.startedOn ? ukDate(r.startedOn) : "—"}</TableCell>)}
                        {show("leftOn") && (<TableCell className={`whitespace-nowrap text-xs ${r.leftOn ? "font-semibold text-amber-900" : "text-muted-foreground"}`}>{r.leftOn ? ukDate(r.leftOn) : "—"}</TableCell>)}
                        {show("line") && (<TableCell className="text-xs text-muted-foreground">{r.lineName ?? "—"}</TableCell>)}
                        {show("rota") && (<TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.patternName ?? "—"}</TableCell>)}
                        {show("comment") && (<TableCell className="min-w-[220px] max-w-[360px] text-xs">
                          <div className="flex items-start gap-1.5">
                            <span className={`whitespace-pre-wrap break-words ${r.comment ? "" : "text-muted-foreground"}`} title={r.comment ?? undefined}>
                              {r.comment || "—"}
                            </span>
                            {can("workforce.manage") && (
                              <Button
                                type="button" size="icon" variant="ghost" className="ml-auto h-7 w-7 shrink-0 print:hidden"
                                aria-label={`${r.comment ? "Edit" : "Add"} comment for ${r.name}`}
                                title={r.comment ? "Edit comment" : "Add comment"}
                                onClick={() => setCommentFor(r)}
                              >
                                {r.comment ? <Pencil className="h-3.5 w-3.5" /> : <MessageSquare className="h-3.5 w-3.5" />}
                              </Button>
                            )}
                          </div>
                        </TableCell>)}

                        {/* Shifts. Whole numbers, so no decimals — a half shift is not
                            a thing the board can record. */}
                        {show("shiftsDue") && (<TableCell className="border-l text-right font-figure tabular-nums text-muted-foreground">
                          {r.shiftsDue ?? "—"}
                        </TableCell>)}
                        {show("shiftsWorked") && (<TableCell className="text-right font-figure tabular-nums">{r.shiftsWorked}</TableCell>)}
                        {show("shiftBalance") && (<TableCell
                          className={`text-right font-figure font-semibold tabular-nums ${
                            r.shiftBalance == null ? "text-muted-foreground"
                              : r.shiftBalance > 0 ? "text-success-strong"
                              : r.shiftBalance < 0 ? "text-warning-strong" : ""}`}
                          // Shifts due is counted only over days somebody filled the
                          // board in, so a gap in the board cannot read as an absence.
                          // Said out loud when the board covers none of their days.
                          title={r.plannedDates?.size === 0
                            ? "This board was not planned on any day of the period — nothing to measure against"
                            : undefined}
                        >
                          {r.shiftBalance == null ? "—"
                            : `${r.shiftBalance > 0 ? "+" : ""}${r.shiftBalance}`}
                        </TableCell>)}

                        {show("openingHours") && (<TableCell className={`border-l text-right font-figure tabular-nums ${
                          r.openingHours < 0 ? "text-warning-strong" : "text-muted-foreground"}`}>
                          {r.openingHours.toFixed(2)}
                        </TableCell>)}
                        {show("clockedOtHours") && (<TableCell className={`text-right font-figure tabular-nums ${
                          (r.clockedOtHours ?? 0) < 0 ? "text-destructive-strong" : ""}`}>
                          {num(r.clockedOtHours)}
                        </TableCell>)}
                        {show("closingHours") && (<TableCell className={`text-right font-figure font-semibold tabular-nums ${
                          (r.closingHours ?? 0) < 0 ? "text-destructive-strong" : ""}`}>
                          {num(r.closingHours)}
                        </TableCell>)}
                        {show("overtimeHours") && (<TableCell className="text-right font-figure font-semibold tabular-nums">
                          {num(r.overtimeHours)}
                        </TableCell>)}
                        {show("negativeHours") && (<TableCell className={`text-right font-figure tabular-nums ${
                          (r.negativeHours ?? 0) > 0 ? "text-destructive-strong" : "text-muted-foreground"}`}
                          title="Every short hour of the period, day by day — sickness, unpaid and short days — before the days over are set against them">
                          {r.negativeHours ? `-${r.negativeHours.toFixed(2)}` : "—"}
                        </TableCell>)}
                        {show("owedHours") && (<TableCell className={`text-right font-figure tabular-nums ${
                          (r.owedHours ?? 0) > 0 ? "text-destructive-strong" : "text-muted-foreground"}`}>
                          {r.owedHours ? `-${r.owedHours.toFixed(2)}` : "—"}
                        </TableCell>)}
                        {show("payrollOtHours") && (<TableCell className="text-right font-figure tabular-nums">{num(r.payrollOtHours)}</TableCell>)}
                        {show("deltaHours") && (<TableCell className={`text-right font-figure font-semibold tabular-nums ${
                          r.deltaHours == null ? "text-muted-foreground"
                            : Math.abs(r.deltaHours) >= 1 ? "text-destructive-strong" : ""}`}>
                          {num(r.deltaHours)}
                        </TableCell>)}
                        {show("daysPresent") && (<TableCell className="border-l text-right font-figure tabular-nums">{r.daysPresent}</TableCell>)}
                        {show("sick") && (<TableCell className="text-right font-figure tabular-nums">{r.sick || "—"}</TableCell>)}
                        {show("holiday") && (<TableCell className="text-right font-figure tabular-nums">{r.holiday || "—"}</TableCell>)}
                        {show("unpaid") && (<TableCell className="text-right font-figure tabular-nums">{r.unpaid || "—"}</TableCell>)}
                        {show("otherAbsence") && (<TableCell className="text-right font-figure tabular-nums">{r.otherAbsence || "—"}</TableCell>)}
                        {show("sickHours") && (<TableCell className="border-l text-right font-figure tabular-nums"
                          title="Hours the clocks took off for sickness days (TimeMoto credits 1 h of each)">
                          {r.sickHours ? r.sickHours.toFixed(2) : "—"}
                        </TableCell>)}
                        {show("unpaidHours") && (<TableCell className="text-right font-figure tabular-nums"
                          title="Hours of unpaid leave (11 of a 12 h shift, 7 of an 8 h one)">
                          {r.unpaidHours ? r.unpaidHours.toFixed(2) : "—"}
                        </TableCell>)}
                        {/* Hours, where every column beside it is days — a day cut
                            short is not a day off, and rounding it to one would say
                            Elias Soares had a whole day away when he worked two hours
                            of it. */}
                        {show("partDayHours") && (<TableCell className={`border-l text-right font-figure tabular-nums ${
                          r.partDayHours > 0 ? "text-warning-strong" : "text-muted-foreground"}`}>
                          {r.partDayHours ? r.partDayHours.toFixed(2) : "—"}
                        </TableCell>)}
                      </TableRow>
                    ))}
                  </TableBody>
                  {/* A fila de totais: o registo fecha a somar-se a si próprio, em
                      vez de deixar a soma num bloco separado por cima da tabela. */}
                  <TableFooter>
                    <TableRow className="hover:bg-transparent">
                      {closeTotalValues(shown, screenColumns).map((v, i) => (
                        <TableCell
                          key={screenColumns[i].key}
                          className={[
                            screenColumns[i].align === "right" ? "text-right" : "",
                            i > 0 && screenColumns[i - 1].band !== screenColumns[i].band ? "border-l" : "",
                            "font-figure font-semibold tabular-nums",
                            screenColumns[i].showNegative && v.startsWith("-") ? "text-destructive-strong" : "",
                          ].filter(Boolean).join(" ") || undefined}
                        >
                          {v}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* As notas, no fim, que é onde as notas de um documento vivem.
            No ecrã isto é um aviso acima da tabela, porque quem lê o ecrã pode estar a
            ver só as figuras do topo. Em papel o leitor tem a folha toda na mão: a nota
            antes do registo era um bloco âmbar de seis linhas a empurrar o registo para
            a folha seguinte, e depois de o ler ninguém volta lá. */}
        <div className="hidden close-notes">
          <p>
            <b>Each period settles on its own.</b> Overtime is what this period ended above zero
            and hours deducted is what it ended below. <b>Opening</b> and <b>closing</b> are the
            hour bank — the running history, printed so a person paid 5 h this period can still
            be seen 50 h down since June — and they are not added to what is paid.
            <b> Payroll OT</b> is what the office keyed in; the two are never added together, and
            the <b>Δ</b> is the disagreement to settle before anybody is paid. A dash means that
            side reported nothing, which is not zero.
          </p>
          <p className="mt-1.5">
            <b>Shifts</b> come from the headcount board and <b>hours</b> from the clocks: somebody
            who works every shift and goes home at two is level under shifts and short under
            hours. <b>Part day</b> is hours, where every column beside it is days.
            {totals.payrollEmpty && (
              <> <b>No payroll overtime has been keyed for this period at all</b>, so there is
                nothing to compare and the gap cannot be read as agreement.</>
            )}
            {!totals.payrollEmpty && totals.unreconciled > 0 && (
              <> <b>{totals.unreconciled}</b> {totals.unreconciled === 1 ? "person has" : "people have"} a
                figure on one side only.</>
            )}
            {totals.onUnplannedBoard > 0 && (
              <> <b>{totals.onUnplannedBoard}</b> {totals.onUnplannedBoard === 1 ? "person has" : "people have"} a
                rota but no board in this period, so their shifts cannot be measured and read as
                a clean zero.</>
            )}
          </p>
          {/* Duas linhas, porque esta folha muda de mãos: quem a tirou e quem a
              conferiu antes de alguém ser pago. */}
          <div className="close-signoff">
            <div>Prepared by</div>
            <div>Checked by</div>
            <div>Date</div>
          </div>
        </div>

        {/* Where the Payroll OT column above is filled in. */}
        <div className="space-y-2 close-payroll-register">
          <h2 className="text-lg font-semibold tracking-tight">Overtime register</h2>
          <p className="text-sm text-muted-foreground">
            Hours keyed from the payroll sheet. What is entered here becomes the
            <b> Payroll OT</b> column above.
            {scope && (
              <> Showing <b>{scope}</b> only, to match the filter above.</>
            )}
          </p>
          <table className="hidden print:table w-full close-payroll-table">
            <thead><tr><th>Employee</th><th>Emp. no.</th><th>Department</th><th className="text-right">Balance (h)</th><th>Note / import source</th></tr></thead>
            <tbody>
              {exportInput().payrollRegister?.map((r, i) => (
                <tr key={otShown[i].id}><td>{r.name}</td><td>{r.employeeRef ?? "—"}</td><td>{r.department || "to confirm"}</td><td className="text-right">{r.hours.toFixed(2)}</td>
                  <td>{[r.note || (r.hours < 0 ? "Sickness against banked hours" : ""), r.sourceNote, r.importedAt ? new Date(r.importedAt).toLocaleString("en-GB") : null].filter(Boolean).join(" · ")}</td></tr>
              ))}
              {otShown.length === 0 && <tr><td colSpan={5}>No overtime recorded for this period</td></tr>}
            </tbody>
          </table>
          <div className="print:hidden"><OvertimePanel
            employees={otEmployees ?? []}
            entries={otShown}
            activePeriod={period}
          /></div>
        </div>
      </div>
    </DashboardLayout>
  );
}
