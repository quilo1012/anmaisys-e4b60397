import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { addMonths, format, startOfMonth } from "date-fns";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, Users } from "lucide-react";
import { toast } from "sonner";
import { useEmployees, useShiftHistory } from "@/hooks/useWorkforce";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ReadFailed } from "./ReadFailed";
import { EmployeeMovementCalendar } from "./EmployeeMovementCalendar";
import { buildStaffMonthlyReport, staffShiftOn } from "@/lib/staffMonthlyReport";
import { staffMonthlyWorkbook } from "@/lib/staffMonthlyWorkbook";

const OPEN_KEY = "board.staff-panel.open";

export function BoardStaffPanel({ today }: { today: string }) {
  const employees = useEmployees();
  const history = useShiftHistory();
  const [month, setMonth] = useState(() => startOfMonth(new Date(`${today}T12:00:00`)));
  // Folding the panel is now what "Board only" used to do, so open it lands on a view.
  const [view, setView] = useState("calendar");
  const [personId, setPersonId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  // Folded by default: the register is a reference, the board under it is the work.
  // Remembered per browser, so whoever keeps it open finds it open.
  const [open, setOpen] = useState(() => {
    try { return window.localStorage.getItem(OPEN_KEY) === "1"; } catch { return false; }
  });
  useEffect(() => {
    try { window.localStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch { /* storage blocked */ }
  }, [open]);
  const report = useMemo(() => buildStaffMonthlyReport(employees.data ?? [], month, today, history.data ?? []), [employees.data, month, today, history.data]);
  const selected = (employees.data ?? []).find((p) => p.id === personId);
  if (employees.isError || history.isError) return <ReadFailed what="Staff records" onRetry={() => { void employees.refetch(); void history.refetch(); }} />;
  if (employees.isLoading || history.isLoading) return <Skeleton className="h-24" />;
  const download = async () => {
    setDownloading(true);
    try {
      const buffer = await staffMonthlyWorkbook(report);
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `staff_${format(month, "yyyy-MM")}.xlsx`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { toast.error("Could not download the staff report. Please try again."); }
    finally { setDownloading(false); }
  };
  return (
    // One row: the register on the left, its two views on the right. The counts are the
    // employee register as it stands today, not the board being shown, so the heading
    // says so; read beside the board's band they were taken for that day's figures.
    <section className="no-print rounded-lg border bg-card" aria-label="Staff calendar and monthly report">
      <Tabs value={view} onValueChange={setView}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="board-staff-panel-body"
            className="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
            <span className="font-semibold">Staff by shift</span>
            <span className="text-muted-foreground">
              <span className="font-figure font-semibold text-foreground tabular-nums">{report.totals.current}</span> on the register
            </span>
          </button>
          {/* The counts are the employee register as it stands today, not the board being
              shown, so the heading says so; read beside the board they were taken for
              that day's figures. */}
          {open && (
            <dl className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
              {report.shifts.filter((r) => r.current > 0).map((r) => (
                <div key={r.shift} className="flex items-baseline gap-1.5">
                  <dt className="text-muted-foreground">{r.shift}</dt>
                  <dd className="font-figure font-semibold tabular-nums">{r.current}</dd>
                </div>
              ))}
              <div className="text-xs text-muted-foreground">
                register, {format(new Date(`${today}T12:00:00`), "d MMM yyyy")}
              </div>
            </dl>
          )}
          {open && (
            <TabsList className="ml-auto h-auto max-w-full flex-wrap justify-start">
              <TabsTrigger value="calendar" className="gap-2"><CalendarDays className="h-4 w-4" /> Starters & leavers</TabsTrigger>
              <TabsTrigger value="report">Monthly staff report</TabsTrigger>
            </TabsList>
          )}
        </div>
        <div id="board-staff-panel-body" hidden={!open} className="px-4 pb-3 empty:hidden">
        <TabsContent value="calendar"><EmployeeMovementCalendar people={employees.data ?? []} shiftHistory={history.data} today={new Date(`${today}T12:00:00`)} onOpen={setPersonId} /></TabsContent>
        <TabsContent value="report" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Previous report month" onClick={() => setMonth((m) => addMonths(m, -1))}><ChevronLeft className="h-4 w-4" /></Button>
            <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Next report month" onClick={() => setMonth((m) => addMonths(m, 1))}><ChevronRight className="h-4 w-4" /></Button>
            <h3 className="min-w-36 font-semibold">{format(month, "MMMM yyyy")}</h3>
            <Button variant="outline" className="ml-auto h-11 gap-2" disabled={downloading} onClick={() => void download()}><Download className="h-4 w-4" />{downloading ? "Preparing…" : "Download Excel"}</Button>
          </div>
          {report.last > today && <p className="text-xs text-muted-foreground">Provisional month: includes recorded future starters and leavers.</p>}
          {report.incomplete > 0 && <p role="status" className="text-sm text-warning-strong">{report.incomplete} employees have incomplete employment dates and are excluded from historical staff totals.</p>}
          <p className="text-xs text-muted-foreground">Opening: before this month's admissions. Closing: after this month's leaving dates. Shift transfers use recorded history; earlier shifts fall back to the register.</p>
          <Table>
            <TableHeader><TableRow>{["Shift", "Opening staff", "Starters", "Leavers", "Closing staff"].map((title) => <TableHead key={title}>{title}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{[...report.shifts, report.totals].map((r) => <TableRow key={r.shift} className={r === report.totals ? "font-semibold" : undefined}><TableCell>{r.shift}</TableCell>{[r.opening, r.starters, r.leavers, r.closing].map((count, i) => <TableCell key={i} className="font-figure">{count}</TableCell>)}</TableRow>)}</TableBody>
          </Table>
          <h3 className="font-semibold">Starters & leavers · {report.movements.length}</h3>
          <Table><TableHeader><TableRow>{["Date", "Employee", "Shift", "Department", "Event"].map((title) => <TableHead key={title}>{title}</TableHead>)}</TableRow></TableHeader><TableBody>
            {report.movements.map((e) => <TableRow key={e.key}><TableCell className="whitespace-nowrap">{e.on}</TableCell><TableCell><Button variant="link" className="h-auto whitespace-normal p-0 text-left" onClick={() => setPersonId(e.employeeId)}>{e.name}</Button></TableCell><TableCell>{e.shift}</TableCell><TableCell>{e.department ?? "Not recorded"}</TableCell><TableCell className={e.kind === "started" ? "text-success-strong" : "text-destructive-strong"}>{e.kind === "started" ? "Starter" : "Leaver"}</TableCell></TableRow>)}
            {report.movements.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No staff movements recorded this month.</TableCell></TableRow>}
          </TableBody></Table>
        </TabsContent>
        </div>
      </Tabs>
      <Dialog open={!!selected} onOpenChange={(open) => { if (!open) setPersonId(null); }}><DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>{selected?.full_name}</DialogTitle></DialogHeader><dl className="grid grid-cols-2 gap-3 text-sm"><dt>Shift</dt><dd>{selected ? staffShiftOn(selected, today, history.data ?? []) : ""}</dd><dt>Department</dt><dd>{selected?.department ?? "Not recorded"}</dd><dt>Started on</dt><dd>{selected?.started_on ?? "Not recorded"}</dd><dt>Left on</dt><dd>{selected?.left_on ?? "Not recorded"}</dd></dl></DialogContent></Dialog>
    </section>
  );
}