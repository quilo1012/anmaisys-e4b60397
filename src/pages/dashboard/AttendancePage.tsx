import { Fragment, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout } from "@/components/DashboardLayout";
import { BackButton } from "@/components/BackButton";
import { WorkforceTabs } from "@/components/workforce/WorkforceTabs";
import { ModuleHeader } from "@/components/ui/ModuleHeader";
import { Figure, FigureRow } from "@/components/ui/Figure";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/DateField";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Clock, Upload, Loader2, AlertTriangle, CalendarClock, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRole } from "@/hooks/useRole";
import { MonthlySummary } from "@/components/workforce/MonthlySummary";
import { useEmployees } from "@/hooks/useWorkforce";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { currentShift } from "@/lib/operationalShift";
import { ReadFailed } from "@/components/workforce/ReadFailed";
import { ClockCoverageNote } from "@/components/workforce/ClockCoverageNote";
import { ClockReconciliation } from "@/components/workforce/ClockReconciliation";
import { earlyFinishesFromClock, followsClock, type BoardDay } from "@/lib/clockToBoard";
import { parseTimeMotoWorkbook, dropDaysNotWorkedYet, matchNames, mergeClockRowsPerDay, settlementsFor, timeMotoIdsToFill, type TimeMotoParse } from "@/lib/timeMotoSheet";
import { saveSettlement } from "@/lib/saveSettlement";
import { splitAbsences } from "@/lib/absenceKind";


/** `13/07/2026`. The factory reads dates day-first, and a printed sheet is read here. */
const fmtDate = (d: string) => (d ? d.split("-").reverse().join("/") : "—");

/** `7h 30m`, `−1h 15m`, or a dash. Signed, because a balance that loses its sign is a lie. */
function hm(mins: number | null | undefined): string {
  if (mins == null) return "—";
  const neg = mins < 0;
  const a = Math.abs(mins);
  const s = a < 60 ? `${a}m` : `${Math.floor(a / 60)}h ${String(a % 60).padStart(2, "0")}m`;
  return neg ? `−${s}` : s;
}

/**
 * Where the name→employee choices live between imports.
 *
 * The browser, not the database: it is a reading aid for whoever runs the import, not
 * a fact about the payroll, and it is re-shown for approval every time.
 */
const ASSIGNED_KEY = "timemoto-name-assignments";

function readAssigned(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(ASSIGNED_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(([, v]) => typeof v === "string"),
    ) as Record<string, string>;
  } catch {
    return {};
  }
}

function writeAssigned(v: Record<string, string>) {
  // A private window that refuses storage must not sink an import that otherwise worked.
  try { localStorage.setItem(ASSIGNED_KEY, JSON.stringify(v)); } catch { /* not worth a toast */ }
}

/**
 * Time & attendance, from the clocks rather than from the board.
 *
 * The headcount board says who was *meant* to be on a line. TimeMoto says who
 * actually badged in. They are different questions and the gap between them is the
 * one nobody could see: somebody rostered who never clocked on.
 */
/**
 * Copies the clock's early finishes onto the board for the days just imported, and
 * says how many it marked. See `clockToBoard` for the rule.
 */
async function markEarlyFinishesOnBoard(
  rows: ReadonlyArray<{ employee_id: string; on_date: string; start_time: string | null; end_time: string | null }>,
): Promise<number> {
  if (rows.length === 0) return 0;
  const dates = rows.map((r) => r.on_date).sort();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- same untyped client as the rest of this page
  const db = supabase as any;
  // Only the Weekend crew in Production, Lab and Office (owner's decision, 16/12/2026).
  const allIds = [...new Set(rows.map((r) => r.employee_id))];
  const ids: string[] = [];
  for (let i = 0; i < allIds.length; i += 200) {
    const { data, error } = await db.from("employees").select("id, shift_group, department").in("id", allIds.slice(i, i + 200));
    if (error) throw error;
    for (const e of (data ?? []) as { id: string; shift_group: string | null; department: string | null }[]) {
      if (followsClock(e)) ids.push(e.id);
    }
  }
  if (ids.length === 0) return 0;
  const board: BoardDay[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("daily_allocations")
      .select("id, employee_id, on_date, shift, status, left_early_at, overtime_request_id, half_day")
      .in("employee_id", ids.slice(i, i + 200))
      .gte("on_date", dates[0]).lte("on_date", dates[dates.length - 1])
      .eq("status", "assigned").is("left_early_at", null);
    if (error) throw error;
    board.push(...(data ?? []));
  }
  const marks = earlyFinishesFromClock(rows, board);
  let done = 0;
  for (let i = 0; i < marks.length; i += 20) {
    const results = await Promise.all(marks.slice(i, i + 20).map((m) =>
      db.from("daily_allocations")
        .update({ left_early_at: m.leftAt, left_early_reason: "From the TimeMoto clock" })
        .eq("id", m.allocationId).is("left_early_at", null)));
    for (const r of results) { if (r.error) throw r.error; done += 1; }
  }
  return done;
}

export default function AttendancePage() {
  const qc = useQueryClient();
  // Everybody, leavers included — the monthly view covers days already worked.
  const { data: allEmployees } = useEmployees();
  const { can } = useRole();
  const canManage = can("workforce.manage");

  // The operational date, not the calendar's: at half past midnight the night crew is
  // still on yesterday, and on 1 January at 02:00 the TimeMoto year would be wrong.
  const todayKey = currentShift().operationalDate;
  const [from, setFrom] = useState(`${todayKey.slice(0, 7)}-01`);
  const [to, setTo] = useState(todayKey);
  const [periodTouched, setPeriodTouched] = useState(false);

  /**
   * Opens on the pay period, not on the calendar month.
   *
   * It opened on the 1st to today — four days on 04/08 — while the finance close
   * covered 13/07 to 09/08. The same two figures read 497h and 3,359h, and a balance
   * of −321h beside one of −345h, which looks like two screens disagreeing when it
   * is one question asked of two different fortnights.
   */
  useQuery({
    queryKey: ["attendance-default-period"],
    queryFn: async () => {
      const d = currentShift().operationalDate;
      const { data } = await (supabase as any)
        .from("workforce_payroll_periods")
        .select("start_date, end_date")
        .lte("start_date", d).gte("end_date", d)
        .limit(1).maybeSingle();
      // Never overrides a range somebody has chosen.
      if (data && !periodTouched) { setFrom(data.start_date); setTo(data.end_date); }
      return data ?? null;
    },
  });

  /**
   * Qual dos dois registos está aberto.
   *
   * Controlado, e não `defaultValue`, porque a banda no topo tem de dizer qual deles é
   * que está a ser lido: são dois registos de dias diferentes — o do TimeMoto corre no
   * período de pagamento, o do quadro no mês de calendário — e uma banda só. Em papel
   * isto deixa de ser uma imprecisão e passa a ser a única data da folha, porque os
   * seletores não são impressos.
   */
  const [tab, setTab] = useState("clocks");

  const [preview, setPreview] = useState<TimeMotoParse | null>(null);
  /**
   * Which employee a name in the sheet means, when the sheet cannot say.
   *
   * Keyed by the name as TimeMoto spells it. Seeded from the last import so the
   * weekly file does not ask the same question every Monday, and always shown in the
   * preview before anything is written — a remembered choice that decides silently is
   * worse than the question.
   */
  const [assigned, setAssigned] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: roster = [], isError: rosterErr, refetch: refetchRoster } = useQuery({
    queryKey: ["attendance-roster"],
    queryFn: async () => {
      const { data, error } = await supabase.from("employees").select("id, full_name, department, sheet_aliases, timemoto_user_id").eq("active", true);
      if (error) throw error;
      return (data ?? []) as { id: string; full_name: string; department: string | null; sheet_aliases: string | null; timemoto_user_id: string | null }[];
    },
  });

  const { data: days = [], isLoading, isError: daysErr, refetch: refetchDays } = useQuery({
    queryKey: ["attendance-days", from, to],
    queryFn: async () => {
      // Paged: one row per person per day clears a thousand rows inside a fortnight,
      // and the totals below go onto the printed payroll sheet.
      return await fetchAllRows<{ employee_id: string; on_date: string; worked_minutes: number | null; balance_minutes: number | null; absence_name: string | null }>({
        range: (a, b) => (supabase as any)
          .from("attendance_days")
          .select("employee_id, on_date, worked_minutes, balance_minutes, absence_name")
          .gte("on_date", from).lte("on_date", to)
          .order("on_date", { ascending: true }).order("employee_id", { ascending: true })
          .range(a, b),
      });
    },
  });

  /** The picker's fallback list, in the order a person would look for a name. */
  const rosterByName = useMemo(
    () => [...roster].sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [roster],
  );

  const nameById = useMemo(() => new Map(roster.map((e) => [e.id, e.full_name])), [roster]);
  // Already fetched and never read. A sheet of a hundred and seventy-six names is
  // handed to somebody who supervises one department, and without it they have to know
  // every name in the factory to find their own dozen.
  const deptById = useMemo(() => new Map(roster.map((e) => [e.id, e.department])), [roster]);

  const byPerson = useMemo(() => {
    const m = new Map<string, { worked: number; balance: number; present: number; absences: Record<string, number> }>();
    for (const d of days) {
      const cur = m.get(d.employee_id) ?? { worked: 0, balance: 0, present: 0, absences: {} };
      cur.worked += d.worked_minutes ?? 0;
      cur.balance += d.balance_minutes ?? 0;
      if (d.absence_name) cur.absences[d.absence_name] = (cur.absences[d.absence_name] ?? 0) + 1;
      else if ((d.worked_minutes ?? 0) > 0) cur.present += 1;
      m.set(d.employee_id, cur);
    }
    return [...m.entries()]
      .map(([id, v]) => {
        // Booked holiday is not an absence. It was asked for, granted and paid, and it
        // comes off an entitlement that has a balance — so it is counted, like the days
        // present beside it. What is left is the unplanned time, which is read for its
        // reason rather than its total.
        const split = splitAbsences(v.absences);
        return {
          id, name: nameById.get(id) ?? "Unknown", department: deptById.get(id) ?? null, ...v,
          holiday: split.holiday,
          unplanned: split.unplanned,
          unplannedDays: split.sick + split.unpaid + split.other,
        };
      })
      .sort((a, b) => b.worked - a.worked);
  }, [days, nameById, deptById]);

  /**
   * A folha agrupada por departamento, para quem a recebe.
   *
   * No ecrã a tabela está ordenada por horas trabalhadas, e está certo: o ecrã existe
   * para dizer o que os relógios registaram, e a pessoa que o lê está a olhar para a
   * fábrica toda. No papel a folha é entregue também ao chefe de um departamento, que
   * tem doze pessoas nela e cento e setenta e seis nomes para percorrer até lhes
   * chegar. A coluna Department existe exactamente para isso, e uma ordenação por
   * horas derrota-a: espalha os doze por toda a folha.
   *
   * Dentro do grupo a ordem é o nome, que é por onde se procura uma pessoa, e nunca
   * por horas — uma folha cuja ordem muda de quinzena para quinzena não se compara
   * com a anterior.
   */
  const byDepartment = useMemo(() => {
    const m = new Map<string, typeof byPerson>();
    for (const p of byPerson) {
      const key = p.department ?? "No department recorded";
      m.set(key, [...(m.get(key) ?? []), p]);
    }
    return [...m.entries()]
      .map(([department, people]) => ({
        department,
        people: [...people].sort((a, b) => a.name.localeCompare(b.name)),
        worked: people.reduce((a, p) => a + p.worked, 0),
        balance: people.reduce((a, p) => a + p.balance, 0),
        present: people.reduce((a, p) => a + p.present, 0),
        holiday: people.reduce((a, p) => a + p.holiday, 0),
        // Quem deve horas ao fim da quinzena. É a conta que esta folha existe para
        // fechar, e a única razão pela qual uma linha é marcada na margem.
        toSettleCount: people.filter((p) => p.balance < 0).length,
      }))
      .sort((a, b) => a.department.localeCompare(b.department));
  }, [byPerson]);

  /** Quantas pessoas fecham a quinzena a dever horas. A conta que a folha vai saldar. */
  const owingHours = useMemo(() => byPerson.filter((p) => p.balance < 0).length, [byPerson]);

  const totals = useMemo(() => ({
    worked: byPerson.reduce((a, p) => a + p.worked, 0),
    balance: byPerson.reduce((a, p) => a + p.balance, 0),
    people: byPerson.length,
    // Summed off the same split the rows are drawn from, not counted again off the raw
    // days. Counting twice is how a header and the column under it start disagreeing.
    holidayDays: byPerson.reduce((a, p) => a + p.holiday, 0),
    absenceDays: byPerson.reduce((a, p) => a + p.unplannedDays, 0),
  }), [byPerson]);

  /**
   * Who each name in the sheet is, recomputed as the choices are made.
   *
   * Derived rather than stored, so picking a person in the dialog moves the name out
   * of the unsettled list and into the count in the same breath.
   */
  const match = useMemo(
    () => (preview ? matchNames(preview.names, roster, assigned, preview.userIdByName) : { matched: [], unmatched: [] }),
    [preview, roster, assigned],
  );

  /**
   * The names this import had to be told about — the ones it cannot settle, and the
   * ones a person settled for it.
   *
   * A remembered choice that quietly resolves a name is the same silent guess this
   * whole screen refuses to make, so it stays on show, with the person it points at
   * and the picker still live to change it.
   */
  const toSettle = useMemo(() => {
    if (!preview) return [];
    const unsettled = new Map(match.unmatched.map((u) => [u.name, u]));
    return preview.names
      .filter((n) => unsettled.has(n) || assigned[n])
      .map((n) => unsettled.get(n) ?? { name: n, reason: "chosen" as const, candidates: [] });
  }, [preview, match.unmatched, assigned]);

  const readFile = async (file: File) => {
    // Without the roster every name would read as unknown and the import would block
    // for a reason that is not in the file.
    if (rosterErr) { toast.error("The employee list could not be read, so the file cannot be matched. Try again."); return; }
    setBusy(true);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const today = currentShift().operationalDate;
      const parsed = dropDaysNotWorkedYet(parseTimeMotoWorkbook(wb, Number(today.slice(0, 4))), today);
      setAssigned(readAssigned());
      setPreview(parsed);
    } catch (e) {
      toast.error(`Could not read the file: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const idOf = new Map(match.matched.map((m) => [m.name, m.employeeId]));
      // Merged per person per day before it goes anywhere near the upsert: two
      // spellings of one name both resolve here, and the upsert is keyed on
      // (on_date, employee_id) — two rows for one pair and Postgres refuses the whole
      // import. See mergeClockRowsPerDay for why the minutes add up rather than one
      // winning.
      const rows = mergeClockRowsPerDay(preview.rows
        .filter((r) => idOf.has(r.name))
        .map((r) => ({
          employee_id: idOf.get(r.name)!,
          on_date: r.date,
          start_time: r.start,
          end_time: r.end,
          worked_minutes: r.workedMinutes,
          balance_minutes: r.balanceMinutes,
          absence_name: r.absence,
          // The table has had these two columns since it was created and the first
          // version of this import left them null: what the contract said the day
          // should be, and any correction the office made by hand.
          scheduled_minutes: r.scheduledMinutes,
          overtime_adj_minutes: r.overtimeAdjMinutes,
          remarks: r.remarks,
          source: "timemoto",
        })));
      if (rows.length === 0) { toast.error("Nothing to import — no name in the file is settled on somebody"); return; }
      const { error } = await (supabase as any)
        .from("attendance_days")
        .upsert(rows, { onConflict: "on_date,employee_id" });
      if (error) throw error;
      // The board follows the clock on early finishes (owner's decision, 16/12/2026):
      // a plain rota day the clock shows ending more than 15 minutes early gets the
      // same "went home at" on the board. Nothing a supervisor typed is overwritten,
      // and a failure here does not undo the import.
      const boardMarked = await markEarlyFinishesOnBoard(rows).catch((e: Error) => {
        toast.error(`Imported, but the board could not be updated: ${e.message}`);
        return 0;
      });
      // Remembered only once the import went through, so a choice made for a file that
      // then failed to write does not come back pre-approved next week.
      writeAssigned(assigned);
      // The choices are written to the payroll records, so the next import matches
      // these people by itself. A failure here does not undo the import.
      const settled = settlementsFor(assigned, roster);
      let renamed = 0;
      for (const change of settled) {
        const saved = await saveSettlement(
          change,
          async (id, patch) => await supabase.from("employees").update(patch).eq("id", id),
          // Every record, inactive ones included: they keep their names on the unique index.
          // `ilike` with the wildcards escaped is the case-insensitive equality the index uses.
          async (name, exceptId) => {
            const { count } = await supabase.from("employees")
              .select("id", { count: "exact", head: true })
              .ilike("full_name", name.trim().replace(/\s+/g, " ").replace(/[\\%_]/g, (c) => `\\${c}`))
              .neq("id", exceptId);
            return (count ?? 0) > 0;
          },
        );
        if (!saved.ok) toast.error(`Could not save the TimeMoto name for one employee: ${saved.message}`);
        else if (saved.renamed) renamed++;
      }
      // The TimeMoto user ID is the employee number (BLOCO 189). When the file carries
      // it, people who have none yet get theirs; the database never overwrites one and
      // never gives one ID to two people. A failure here does not undo the import.
      const idPairs = timeMotoIdsToFill(match.matched, preview.userIdByName ?? {}, roster);
      let idsSet = 0;
      if (idPairs.length) {
        const { data: filled, error: idErr } = await (supabase as any).rpc("attendance_fill_timemoto_ids", { p_pairs: idPairs });
        if (idErr) toast.error(`Imported, but the TimeMoto IDs could not be saved: ${idErr.message}`);
        else idsSet = Number((filled as { set?: number } | null)?.set ?? 0);
      }
      if (renamed > 0 || idsSet > 0) qc.invalidateQueries({ queryKey: ["attendance-roster"] });
      toast.success(`Imported ${rows.length} day${rows.length === 1 ? "" : "s"}`
        + (idsSet ? ` · ${idsSet} TimeMoto ID${idsSet === 1 ? "" : "s"} saved` : "")
        + (boardMarked ? ` · ${boardMarked} early finish${boardMarked === 1 ? "" : "es"} copied to the board` : ""));
      if (boardMarked) qc.invalidateQueries({ queryKey: ["headcount-allocations"] });
      // Marked as chosen: the default-period query writes `from`/`to` from a
      // `periodTouched` it captured in its own closure, and without this the next
      // refetch-on-focus jumped the range back to the current payroll period —
      // silently, right after an import of a different one.
      if (preview.from) { setPeriodTouched(true); setFrom(preview.from); }
      if (preview.to) setTo(preview.to);
      qc.invalidateQueries({ queryKey: ["attendance-days"] });
      setPreview(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardLayout>
      {/* `print-content` is what the global print sheet hangs its rules off; without it
          the table keeps its screen scroll container and the right-hand columns simply
          do not come out on paper.

          A folha por separador, porque não são a mesma tabela: as horas levam sete
          colunas com larguras fixas — nomes, horas, saldos e o motivo da falta — que
          não cabem em retrato sem se partirem, e por isso viram o papel. As marcas do
          quadro são um nome e seis contagens curtas; deitadas ficavam com o nome numa
          ponta e os números na outra, e a última página trazia uma linha só. */}
      <div
        className={cn(
          "attendance-sheet space-y-4 print-content print-dense",
          tab === "clocks" && "print-landscape",
        )}
      >
        <BackButton className="no-print" />
        <div className="no-print"><WorkforceTabs /></div>

        <ModuleHeader
          title="Attendance"
          // The period, on the band, because the band is the only part of this screen
          // that survives onto paper — and a sheet of hours with no dates on it is a
          // sheet nobody can file or check.
          description={
            tab === "clocks"
              ? `Time & Attendance Management · ${fmtDate(from)} → ${fmtDate(to)}`
              // Sem datas: as do quadro são as da tabela, e é a tabela que as leva para
              // o papel, em cada página.
              : "Time & Attendance Management · Board records shown separately"
          }
          // Sem `print-keep`. A banda é o cabeçalho do ECRÃ — navio, sobrancelha do
          // módulo, dois controlos — e ia para o papel por o papel não ter cabeçalho
          // seu. A folha de salários abria com WORKFORCE em capitais espaçadas, que é
          // a resposta a "em que módulo estou" dada a quem já tem a folha na mão. O
          // cabeçalho do documento está abaixo, escrito para o meio onde é lido.
        >
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" /> Print
          </Button>
          {canManage && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ""; }}
              />
              <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                Import TimeMoto
              </Button>
            </>
          )}
        </ModuleHeader>

        {/* Prominent here, and not compact, because this is the screen that gives the
            wrong impression: the Clocks tab says "Nothing clocked in this period" over
            a period nobody has imported, and the sentence reads as a quiet month. */}
        <ClockCoverageNote todayIso={currentShift().operationalDate} className="no-print" />

        {/* Two records of the same days, kept apart. The clocks are what TimeMoto
            saw; the board marks are what a supervisor wrote down. Merging them would
            hide which one a number came from, and right now the clocks are empty
            while the board is not. */}
        <Tabs value={tab} onValueChange={setTab} className="space-y-4">
          {/* The tab strip is a control, and on paper a control is a row of grey boxes
              saying which one you could have pressed. Which record this IS gets said in
              the band above instead. */}
          <TabsList className="no-print flex h-auto w-full flex-wrap justify-start sm:inline-flex sm:w-auto">
            <TabsTrigger value="clocks">Clocks (TimeMoto)</TabsTrigger>
            <TabsTrigger value="marks">Board marks</TabsTrigger>
            {/* The third tab is where the two above are put side by side. It belongs
                here and not on the board: this is the screen that already holds both
                records, and the comparison is a reading of them rather than a third
                record of its own. */}
            <TabsTrigger value="compare">Board vs clock</TabsTrigger>
          </TabsList>

          <TabsContent value="clocks" className="space-y-4">
        {/* The dates chosen here are printed in the band, so the pickers themselves are
            two empty boxes on paper. */}
        <div className="flex flex-wrap items-end gap-2 no-print">
          <div><Label className="text-xs">From</Label><DateField aria-label="From" value={from} onChange={(v) => { setPeriodTouched(true); setFrom(v); }} className="mt-1 h-8 w-40" /></div>
          <div><Label className="text-xs">To</Label><DateField aria-label="To" value={to} min={from} onChange={(v) => { setPeriodTouched(true); setTo(v); }} className="mt-1 h-8 w-40" /></div>
        </div>

        {rosterErr || daysErr ? (
          <ReadFailed what="The attendance record" onRetry={() => { refetchRoster(); refetchDays(); }} />
        ) : (
        <>
        {/* ── A cabeça da folha, só no papel ───────────────────────────────────────
            O cabeçalho de um ecrã e o cabeçalho de um documento não são o mesmo
            objecto. A banda responde "onde estou" a quem navega; isto responde "o que
            é isto" a quem pega na folha quinze dias depois, sem a aplicação à frente:
            o que é, que dias cobre, de onde vêm os números e quando foram tirados.

            O período vai na face dos algarismos e vai grande, porque o período é o que
            a folha É: duas folhas desta tabela não diferem em mais nada. */}
        <header className="print-keep hidden print:block sheet-head">
          <div className="sheet-head-title">
            <h1>Time &amp; Attendance</h1>
            <p className="sheet-period">{fmtDate(from)} — {fmtDate(to)}</p>
            <p className="sheet-provenance">
              Hours clocked on TimeMoto, taken off the system{" "}
              {fmtDate(currentShift().operationalDate)}.
            </p>
          </div>

          {/* O bloco de registo, e não uma fila de cinco números iguais.
              Uma fila dá o mesmo peso a "24 pessoas", que é contexto, e a um saldo de
              horas que ninguém reconciliou, que é trabalho por fazer — e quem lê tem
              de ler os cinco ou nenhum. Aqui os números estão alinhados à direita numa
              coluna, como na caixa de uma guia de remessa, e o que lidera é a única
              figura que pede uma acção: quantas pessoas é que ficam a dever horas. */}
          <dl className="sheet-record">
            <div className="sheet-record-lead">
              <dt>To settle</dt>
              <dd>{owingHours === 0 ? "none" : `${owingHours} ${owingHours === 1 ? "person" : "people"}`}</dd>
            </div>
            <div><dt>Worked</dt><dd>{hm(totals.worked)}</dd></div>
            <div><dt>Balance</dt><dd>{hm(totals.balance)}</dd></div>
            <div><dt>People clocked</dt><dd>{totals.people}</dd></div>
            <div><dt>Holiday days</dt><dd>{totals.holidayDays}</dd></div>
            <div><dt>Absence days</dt><dd>{totals.absenceDays}</dd></div>
          </dl>
        </header>

        {/* Hours worked leads: this screen exists to say what the clocks recorded, and
            the other three are how to read that number. */}
        {/* Só no ecrã: o papel diz as mesmas cinco figuras numa linha, acima. */}
        <div className="no-print">
        <FigureRow>
          <Figure lead label="Hours worked" value={hm(totals.worked)} hint="What TimeMoto recorded" />
          <Figure
            label="Balance"
            value={hm(totals.balance)}
            // The one figure on this screen that carries a sign, so it is the one that
            // gets the rule: above the line is worked, below it is owed.
            tone={totals.balance > 0 ? "earned" : totals.balance < 0 ? "owed" : "neutral"}
          />
          <Figure label="People clocked" value={String(totals.people)} />
          <Figure label="Holiday days" value={String(totals.holidayDays)} />
          <Figure
            label="Absence days"
            value={String(totals.absenceDays)}
            // The hint is here and not on the holiday figure because this is the number
            // that changed meaning: it used to include holiday, and read as absenteeism
            // that a shift could act on when most of it was booked leave.
            hint="Sick, unpaid or unexplained"
          />
        </FigureRow>
        </div>

        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>
            ) : byPerson.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                Nothing clocked in this period. Import a TimeMoto timesheet to fill it.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    {/* Paper only, and the reason is pagination: a browser repeats the
                        header group on every page and nothing else, so this is the one
                        line that can tell page two of a payroll sheet whose hours these
                        are and which fortnight they cover. It also holds each page clear
                        of the paper's edge — see `.print-caption` in index.css. */}
                    <TableRow className="hidden print-caption-row hover:bg-transparent">
                      <TableHead colSpan={7} className="print-caption">
                        Time &amp; Attendance, {fmtDate(from)} — {fmtDate(to)}
                      </TableHead>
                    </TableRow>
                    {/* A banded row over the column names, because the six figures under
                        it answer two questions that must not be added: how LONG somebody
                        was here, and how many DAYS they were or were not. Somebody who
                        clocks every day and leaves at two is whole on days and short on
                        hours, and without the band a reader has six columns and no way
                        to tell which question any of them answered. */}
                    <TableRow className="hover:bg-transparent">
                      <TableHead colSpan={2} />
                      <TableHead
                        colSpan={2}
                        className="border-l text-center text-2xs font-bold uppercase tracking-widest text-muted-foreground"
                      >
                        Hours
                      </TableHead>
                      <TableHead
                        colSpan={3}
                        className="border-l text-center text-2xs font-bold uppercase tracking-widest text-muted-foreground"
                      >
                        Days
                      </TableHead>
                    </TableRow>
                    {/* Os nomes das colunas no papel. O departamento não é uma
                        coluna aqui: é a banda que abre cada grupo, e repeti-lo em cada
                        linha era escrever "Blending" cinco vezes seguidas debaixo de um
                        cabeçalho que já o diz. A largura que ele ocupava passa para o
                        nome e para o motivo da falta, que são as duas colunas cujo
                        conteúdo não tem largura previsível. */}
                    <TableRow className="hidden print:table-row sheet-head-row hover:bg-transparent">
                      <TableHead colSpan={2}>Employee</TableHead>
                      <TableHead className="border-l text-right">Worked</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead className="border-l text-right">Present</TableHead>
                      <TableHead className="text-right">Holiday</TableHead>
                      <TableHead>Absence</TableHead>
                    </TableRow>
                    {/* Widths on the figures, none on the words. Six unsized columns
                        spread evenly across a 1900px window, so a name sat at the far
                        left and its hours at the far right with a hand's width of white
                        between them — a row nobody could read across without a finger on
                        the screen. Fixed here, the digits line up in a column and the
                        slack goes to the reason column, which is the one that varies. */}
                    <TableRow className="no-print">
                      <TableHead>Employee</TableHead>
                      <TableHead className="w-[9rem]">Department</TableHead>
                      <TableHead className="w-[6.5rem] border-l text-right">Worked</TableHead>
                      <TableHead className="w-[6.5rem] text-right">Balance</TableHead>
                      <TableHead className="w-[5rem] border-l text-right">Present</TableHead>
                      <TableHead className="w-[5rem] text-right">Holiday</TableHead>
                      <TableHead className="w-[13rem]">Absence</TableHead>
                    </TableRow>
                  </TableHeader>
                  {/* O corpo do ecrã: por horas trabalhadas, que é a pergunta que o
                      ecrã responde. O papel tem o seu, agrupado, logo a seguir. */}
                  <TableBody className="no-print">
                    {byPerson.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {p.department ?? "—"}
                        </TableCell>
                        <TableCell className="border-l text-right font-figure tabular-nums">{hm(p.worked)}</TableCell>
                        <TableCell className={`text-right font-figure tabular-nums ${p.balance < 0 ? "text-destructive-strong" : p.balance > 0 ? "text-success-strong" : ""}`}>
                          {hm(p.balance)}
                        </TableCell>
                        <TableCell className="border-l text-right font-figure tabular-nums">{p.present}</TableCell>
                        {/* A count, set like the days present next to it, because that is
                            what a holiday is: days off an entitlement. A dash where there
                            are none, so the column shows at a glance who was away. */}
                        <TableCell className="text-right font-figure tabular-nums">
                          {p.holiday === 0 ? <span className="text-muted-foreground">—</span> : p.holiday}
                        </TableCell>
                        {/* Names rather than a number: on an unplanned day the reason is
                            the thing being read. "Sickness ×1" and "Unpaid Leave ×1" are
                            two different conversations. */}
                        <TableCell className="text-2xs">
                          {Object.keys(p.unplanned).length === 0
                            ? <span className="text-muted-foreground">—</span>
                            : Object.entries(p.unplanned).map(([k, n]) => `${k} ×${n}`).join(" · ")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>

                  {/* ── O corpo da folha, agrupado por departamento ──────────────────
                      A mesma gente, pela ordem por que é lida em papel. A banda nomeia
                      o departamento e diz quantos são e quantos ficam a dever horas,
                      que é a frase com que um chefe decide se tem alguma coisa a
                      fazer antes de virar a página.

                      `data-settle` marca quem deve horas. A marca é uma régua na
                      margem da linha e não uma cor: esta folha sai de uma laser
                      monocromática, onde o vermelho e o verde saem o mesmo cinzento. */}
                  <TableBody className="hidden print:table-row-group sheet-body">
                    {byDepartment.map((g) => (
                      <Fragment key={g.department}>
                        <TableRow className="sheet-band hover:bg-transparent">
                          <TableCell colSpan={2}>{g.department}</TableCell>
                          <TableCell colSpan={5} className="sheet-band-note">
                            {g.people.length} {g.people.length === 1 ? "person" : "people"}
                            {g.toSettleCount > 0 && `, ${g.toSettleCount} to settle`}
                          </TableCell>
                        </TableRow>

                        {g.people.map((p) => (
                          <TableRow key={p.id} data-settle={p.balance < 0 ? "" : undefined}>
                            <TableCell colSpan={2} className="font-medium">{p.name}</TableCell>
                            <TableCell className="border-l text-right font-figure tabular-nums">{hm(p.worked)}</TableCell>
                            <TableCell className={`text-right font-figure tabular-nums ${p.balance < 0 ? "text-destructive-strong" : ""}`}>
                              {hm(p.balance)}
                            </TableCell>
                            <TableCell className="border-l text-right font-figure tabular-nums">{p.present}</TableCell>
                            <TableCell className="text-right font-figure tabular-nums">
                              {p.holiday === 0 ? "—" : p.holiday}
                            </TableCell>
                            {/* Sem "×" e sem pontos a meio: numa coluna estreita cada
                                um custa uma linha a mais, e com cento e setenta e seis
                                nomes uma linha a mais por pessoa é uma folha a mais. */}
                            <TableCell className="sheet-reason">
                              {Object.keys(p.unplanned).length === 0
                                ? "—"
                                : Object.entries(p.unplanned)
                                    .map(([k, n]) => (n > 1 ? `${k} ${n}` : k))
                                    .join(", ")}
                            </TableCell>
                          </TableRow>
                        ))}

                        <TableRow className="sheet-subtotal hover:bg-transparent">
                          <TableCell colSpan={2} />
                          <TableCell className="border-l text-right font-figure tabular-nums">{hm(g.worked)}</TableCell>
                          {/* Um departamento a dever dezassete horas é precisamente o
                              que o chefe tem de ver ao virar a página. A regra do
                              negativo vale onde a conta fecha e não só nas pessoas. */}
                          <TableCell className={`text-right font-figure tabular-nums ${g.balance < 0 ? "text-destructive-strong" : ""}`}>
                            {hm(g.balance)}
                          </TableCell>
                          <TableCell className="border-l text-right font-figure tabular-nums">{g.present}</TableCell>
                          <TableCell className="text-right font-figure tabular-nums">{g.holiday}</TableCell>
                          <TableCell />
                        </TableRow>
                      </Fragment>
                    ))}

                    {/* Os números do cabeçalho são o resumo da folha; este é a
                        aritmética da coluna que está por cima dele, e tem de ficar
                        debaixo da coluna que soma. */}
                    <TableRow className="sheet-total hover:bg-transparent">
                      <TableCell colSpan={2}>
                        All departments, {byPerson.length} people
                      </TableCell>
                      <TableCell className="border-l text-right font-figure tabular-nums">{hm(totals.worked)}</TableCell>
                      <TableCell className={`text-right font-figure tabular-nums ${totals.balance < 0 ? "text-destructive-strong" : ""}`}>
                        {hm(totals.balance)}
                      </TableCell>
                      <TableCell className="border-l text-right font-figure tabular-nums">
                        {byPerson.reduce((a, p) => a + p.present, 0)}
                      </TableCell>
                      <TableCell className="text-right font-figure tabular-nums">{totals.holidayDays}</TableCell>
                      <TableCell className="sheet-reason">{totals.absenceDays} absence days</TableCell>
                    </TableRow>
                  </TableBody>
                  {/* An empty repeating foot, for the same reason the caption above has
                      a top padding: it keeps the last row of every page off the edge. */}
                  <tfoot className="hidden print-edge">
                    <tr><td colSpan={7} /></tr>
                  </tfoot>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
        </>
        )}

        {/* Do lado das horas, e não da página: fala do que este separador é e de como
            se importa para ele. Na folha das marcas do quadro dizia a uma sala que
            aquilo eram horas picadas, que é precisamente o contrário. */}
        <p className="no-print flex items-start gap-1.5 text-2xs text-muted-foreground">
          <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          The headcount board says who was meant to be on a line; this says who actually
          clocked on. Importing the same period twice updates those days rather than
          duplicating them.
        </p>

        {/* ── O pé do documento ─────────────────────────────────────────────────────
            Um documento que na prática se assina e não tem onde, assina-se na margem —
            e é assim que duas cópias da mesma quinzena deixam de se distinguir. */}
        <footer className="print-keep hidden print:block sheet-foot">
          <p className="sheet-provenance">
            Clock data from TimeMoto. The headcount board records who was rostered; this
            records who clocked on. The two are read together.
          </p>
          <div className="sheet-signoff">
            <span>Checked by</span>
            <span>Signature</span>
            <span>Date</span>
          </div>
        </footer>
          </TabsContent>

          <TabsContent value="marks">
            {/* Was the Workforce screen's Attendance tab. It reads `employee_attendance`
                — the statuses marked on the headcount board — which no other screen
                shows month by month. */}
            <MonthlySummary employees={allEmployees ?? []} />
          </TabsContent>

          <TabsContent value="compare">
            {/* Shares the period pickers with the Clocks tab, so moving between the
                two does not silently change the days being talked about. */}
            <ClockReconciliation from={from} to={to} nameById={nameById} />
          </TabsContent>
        </Tabs>

        <Dialog open={preview !== null} onOpenChange={(v) => !v && setPreview(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Import TimeMoto timesheet</DialogTitle>
              <DialogDescription>Nothing is saved until you confirm.</DialogDescription>
            </DialogHeader>
            {preview && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{preview.rows.length} rows</Badge>
                  <Badge variant="outline">{match.matched.length} of {preview.names.length} people matched</Badge>
                  {preview.from && <Badge variant="outline">{preview.from} → {preview.to}</Badge>}
                </div>

                {/* The columns it read, because a parser that guessed wrong imports a
                    thousand rows of confident nonsense and this is where that shows. */}
                <div className="rounded-md border p-2.5 text-2xs">
                  <div className="font-semibold">Columns read</div>
                  <div className="text-muted-foreground">
                    {Object.entries(preview.columns).map(([label, field]) => `${label} → ${field}`).join(" · ") || "none"}
                  </div>
                  {preview.ignoredColumns.length > 0 && (
                    <div className="mt-1 text-muted-foreground">Ignored: {preview.ignoredColumns.join(", ")}</div>
                  )}
                </div>

                {/* An export for one person carries a Firstname and no surname, so
                    "Daniel" is all the sheet knows and two Daniels are on the payroll.
                    Refusing was right; refusing and calling it a name nobody answers to
                    sent the office away from an import that only needed one answer. */}
                {toSettle.length > 0 && (
                  <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border p-2.5 text-2xs">
                    <div className="font-semibold">Who does the sheet mean?</div>
                    {toSettle.map((u) => (
                      <div key={u.name} className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold">{u.name}</div>
                          <div className="text-muted-foreground">
                            {u.reason === "chosen"
                              ? "Chosen by hand, remembered from the last import"
                              : u.reason === "ambiguous"
                                ? `${u.candidates.length} people answer to this`
                                : "Nobody on the payroll answers to this"}
                          </div>
                        </div>
                        <Select
                          value={assigned[u.name] ?? "__none"}
                          onValueChange={(v) =>
                            setAssigned((prev) => {
                              const next = { ...prev };
                              if (v === "__none") delete next[u.name];
                              else next[u.name] = v;
                              return next;
                            })
                          }
                        >
                          <SelectTrigger className="h-8 w-48 text-xs"><SelectValue placeholder="Leave out…" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none">— leave this name out —</SelectItem>
                            {/* The people who actually answer to the name first: on a
                                payroll of a hundred and seventy-six, a flat list is a
                                scroll, and the two candidates are the whole question. */}
                            {u.candidates.map((c) => (
                              <SelectItem key={c.id} value={c.id}>{c.full_name}</SelectItem>
                            ))}
                            {rosterByName
                              .filter((e) => !u.candidates.some((c) => c.id === e.id))
                              .map((e) => (
                                <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                    <div className="text-muted-foreground">
                      A name left out imports nothing. What you choose is remembered for the next
                      import — read it before importing, because another person's sheet can spell
                      their name exactly the same way.
                    </div>
                  </div>
                )}

                {!!preview.notWorkedYet && (
                  <p className="text-2xs text-muted-foreground" data-testid="timemoto-not-worked-yet">
                    {preview.notWorkedYet} day{preview.notWorkedYet === 1 ? "" : "s"} from today on with nothing clocked left out —
                    not worked yet, so not absences. The next import after those days brings them.
                  </p>
                )}

                {preview.skipped.length > 0 && (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-md border border-warning/30 bg-warning/5 p-2.5 text-2xs">
                    <div className="flex items-center gap-1.5 font-semibold text-warning-strong">
                      <AlertTriangle className="h-3.5 w-3.5" /> Not imported
                    </div>
                    {preview.skipped.length > 0 && (
                      <div>
                        <div className="font-semibold">{preview.skipped.length} row(s) skipped</div>
                        <div className="text-muted-foreground">
                          {preview.skipped.slice(0, 6).map((s) => `line ${s.row}: ${s.reason}`).join(" · ")}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => setPreview(null)}>Cancel</Button>
                  <Button className="flex-1" onClick={commit} disabled={busy || !canManage || match.matched.length === 0}>
                    {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Import
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

      </div>
    </DashboardLayout>
  );
}
