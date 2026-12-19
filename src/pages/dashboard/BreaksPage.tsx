import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Timer, Nfc, Coffee, Search, ChevronsUpDown, Trash2, MonitorSmartphone, Loader2, Wand2, Printer, History, Pencil, Ban, RotateCcw, Square } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { EmployeeBreakHistoryDialog } from "@/components/breaks/EmployeeBreakHistoryDialog";
import { BreakReportByLine } from "@/components/breaks/BreakReportByLine";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { newBadgeCode, writeBadgeSheet } from "@/lib/badgeSheet";
import { imageAsDataUrl } from "@/lib/brandedQr";
import wordmarkUrl from "@/assets/applied-nutrition-white.png";
import { fobNorm, londonTime, minutesLabel, PUNCH_LABEL, whoIsInNow, type Punch, type PunchKind } from "@/lib/punches";

/**
 * Clock & breaks (BLOCO 174): who is in and who is on a break right now, the day's
 * punches, and which FOB belongs to whom.
 *
 * The punches come from the FOB kiosk only. They are not the board and not TimeMoto,
 * and this screen neither reads nor corrects either of those.
 */

type Employee = { id: string; full_name: string; department: string | null; allowance_min: number; shift_hours: number | null; shift_start: string; has_rota: boolean };
type Settings = { long_shift_break_min: number; short_shift_break_min: number; long_shift_from_hours: number };
type Fob = { id: string; employee_id: string; fob_number: string; active: boolean; created_at: string };

const WINDOW_HOURS = 20;

function useBreaksData() {
  const punches = useQuery({
    queryKey: ["time_punches", "recent"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const since = new Date(Date.now() - WINDOW_HOURS * 3600_000).toISOString();
      const { data, error } = await supabase.from("time_punches")
        .select("id, employee_id, kind, punched_at, source, device")
        .gte("punched_at", since).order("punched_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return (data ?? []) as (Punch & { device?: string | null })[];
    },
  });
  const employees = useQuery({
    queryKey: ["breaks_people"],
    queryFn: async () => {
      // Through breaks_people(): name and department only, for whoever may see breaks.
      // The employees table itself is HR's, read behind workforce.view / employees.view.
      const { data, error } = await supabase.rpc("breaks_people");
      if (error) throw error;
      return (data ?? []) as Employee[];
    },
  });
  const fobs = useQuery({
    queryKey: ["employee_fobs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("employee_fobs")
        .select("id, employee_id, fob_number, active, created_at").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Fob[];
    },
  });
  // The line each person is on today, from the Headcount board (read through
  // breaks_report, which never writes the board). Yesterday too, for a night shift.
  const todayLines = useQuery({
    queryKey: ["breaks_report", "today-lines"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
      const { data, error } = await supabase.rpc("breaks_report", { p_from: day(new Date(Date.now() - 86400_000)), p_to: day(new Date()) });
      if (error) throw error;
      const m = new Map<string, string>();
      for (const r of [...(data ?? [])].sort((a, b) => a.break_start.localeCompare(b.break_start))) {
        m.set(r.employee_id, [r.line ?? "Not on the board", r.shift].filter(Boolean).join(" · "));
      }
      return m;
    },
  });
  const settings = useQuery({
    queryKey: ["punch_settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("punch_settings")
        .select("long_shift_break_min, short_shift_break_min, long_shift_from_hours").eq("id", true).maybeSingle();
      if (error) throw error;
      return (data ?? { long_shift_break_min: 75, short_shift_break_min: 60, long_shift_from_hours: 10 }) as Settings;
    },
  });
  return { punches, employees, fobs, settings, todayLines };
}

function EmployeePicker({ employees, value, onChange, exclude }: {
  employees: Employee[]; value: string; onChange: (id: string) => void; exclude: Set<string>;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = employees.find((e) => e.id === value);
  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return employees
      .filter((e) => !exclude.has(e.id))
      .filter((e) => !query || e.full_name.toLowerCase().includes(query) || (e.department ?? "").toLowerCase().includes(query))
      .slice(0, 60);
  }, [employees, q, exclude]);
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(""); }}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-label="Employee" className="w-full justify-between font-normal sm:w-72">
          <span className="truncate">{selected?.full_name ?? "Pick an employee"}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <div className="relative border-b p-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name..." className="h-9 pl-8" autoComplete="off" />
        </div>
        <div className="max-h-72 overflow-auto">
          {list.length === 0
            ? <div className="p-3 text-sm text-muted-foreground">No one found without a FOB</div>
            : list.map((e) => (
              <button key={e.id} type="button" onClick={() => { onChange(e.id); setOpen(false); setQ(""); }}
                className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-accent">
                <span className="text-sm font-medium">{e.full_name}</span>
                {e.department && <span className="text-xs text-muted-foreground">{e.department}</span>}
              </button>
            ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default function BreaksPage() {
  const { role } = useAuth();
  const canManage = can(role, "breaks.manage");
  const canKiosk = can(role, "breaks.kiosk");
  const qc = useQueryClient();
  const { punches, employees, fobs, settings, todayLines } = useBreaksData();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(t); }, []);

  const names = useMemo(() => new Map((employees.data ?? []).map((e) => [e.id, e])), [employees.data]);
  const present = useMemo(() => whoIsInNow(punches.data ?? [], now, (id) => {
    const e = names.get(id);
    return { allowanceMin: e?.allowance_min ?? 60, shiftStart: e?.shift_start ?? null };
  }), [punches.data, now, names]);
  const onBreak = present.filter((p) => p.state === "break");
  const over = present.filter((p) => p.overLimit);

  // FOB form
  const [fobEmployee, setFobEmployee] = useState("");
  const [fobNumber, setFobNumber] = useState("");
  const liveFobs = useMemo(() => (fobs.data ?? []).filter((f) => f.active), [fobs.data]);
  const withFob = useMemo(() => new Set(liveFobs.map((f) => f.employee_id)), [liveFobs]);
  const [historyOf, setHistoryOf] = useState<{ id: string; preset: PunchKind | null } | null>(null);
  const [fobSearch, setFobSearch] = useState("");
  const [showDisabled, setShowDisabled] = useState(false);
  const addFob = useMutation({
    mutationFn: async () => {
      const n = fobNorm(fobNumber);
      if (!fobEmployee) throw new Error("Pick an employee");
      if (!n) throw new Error("Type or scan the FOB number");
      const owner = liveFobs.find((f) => f.fob_number === n);
      if (owner) throw new Error(`FOB ${n} already belongs to ${names.get(owner.employee_id)?.full_name ?? "someone"}`);
      const { error } = await supabase.from("employee_fobs").insert({ employee_id: fobEmployee, fob_number: n });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("FOB registered"); setFobEmployee(""); setFobNumber(""); qc.invalidateQueries({ queryKey: ["employee_fobs"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Disable / enable keeps the row, so who held a FOB on a given day stays answerable.
  const setFobActive = useMutation({
    mutationFn: async ({ id, active, employeeId, number }: { id: string; active: boolean; employeeId: string; number: string }) => {
      if (active) {
        if (withFob.has(employeeId)) throw new Error(`${names.get(employeeId)?.full_name ?? "This person"} already has a live FOB. Disable that one first.`);
        const owner = liveFobs.find((f) => f.fob_number === number);
        if (owner) throw new Error(`FOB ${number} is now with ${names.get(owner.employee_id)?.full_name ?? "someone else"}`);
      }
      const { error } = await supabase.from("employee_fobs").update({ active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => { toast.success(v.active ? "FOB enabled" : "FOB disabled: it no longer works at the kiosk"); qc.invalidateQueries({ queryKey: ["employee_fobs"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // A new number for the same person (lost FOB, new badge): the old row is switched off
  // and a new one added, never rewritten.
  const changeFob = useMutation({
    mutationFn: async ({ id, employeeId, raw }: { id: string; employeeId: string; raw: string }) => {
      const n = fobNorm(raw);
      if (!n) throw new Error("Type the new number");
      const owner = liveFobs.find((f) => f.fob_number === n);
      if (owner) throw new Error(`FOB ${n} already belongs to ${names.get(owner.employee_id)?.full_name ?? "someone"}`);
      const off = await supabase.from("employee_fobs").update({ active: false }).eq("id", id);
      if (off.error) throw off.error;
      const { error } = await supabase.from("employee_fobs").insert({ employee_id: employeeId, fob_number: n });
      if (error) {
        await supabase.from("employee_fobs").update({ active: true }).eq("id", id);
        throw error;
      }
    },
    onSuccess: () => { toast.success("New number saved; the old one no longer works"); qc.invalidateQueries({ queryKey: ["employee_fobs"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const removePunch = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("time_punches").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Punch removed"); qc.invalidateQueries({ queryKey: ["time_punches"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const [draft, setDraft] = useState({ long: "", short: "", from: "" });
  useEffect(() => {
    if (settings.data) setDraft({ long: String(settings.data.long_shift_break_min), short: String(settings.data.short_shift_break_min), from: String(settings.data.long_shift_from_hours) });
  }, [settings.data]);
  const saveLimit = useMutation({
    mutationFn: async () => {
      const long = Number(draft.long), short = Number(draft.short), from = Number(draft.from);
      if (![long, short].every((n) => Number.isInteger(n) && n >= 1 && n <= 240)) throw new Error("Break minutes must be whole numbers, 1 to 240");
      if (!(from >= 1 && from <= 24)) throw new Error("A long shift starts from 1 to 24 hours");
      const { error } = await supabase.from("punch_settings").update({
        long_shift_break_min: long, short_shift_break_min: short, long_shift_from_hours: from, updated_at: new Date().toISOString(),
      }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Break allowance saved"); qc.invalidateQueries({ queryKey: ["punch_settings"] }); qc.invalidateQueries({ queryKey: ["breaks_people"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const printBadges = async (rows: { name: string; dept: string | null; fob_number: string }[]) => {
    if (rows.length === 0) { toast.error("No codes to print"); return; }
    // Opened inside the click, before anything is awaited, or the browser blocks it.
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) { toast.error("Allow pop-ups to print the badges"); return; }
    void (async () => {
      // The print window is blank: the brand images go in as data, loaded before printing.
      const [mark, wordmark] = await Promise.all([imageAsDataUrl("/android-chrome-512x512.png"), imageAsDataUrl(wordmarkUrl)]);
      writeBadgeSheet(w.document, rows.map((r) => ({ name: r.name, dept: r.dept, code: r.fob_number })), { mark, wordmark });
      await Promise.all(Array.from(w.document.images, (img) => (img.complete ? null : new Promise((ok) => { img.onload = ok; img.onerror = ok; }))));
      w.focus();
      w.print();
    })();
  };

  const failed = punches.error || employees.error || fobs.error;
  const loading = punches.isLoading || employees.isLoading;
  const allFobRows = useMemo(() => (fobs.data ?? [])
    .map((f) => ({ ...f, name: names.get(f.employee_id)?.full_name ?? "Unknown", dept: names.get(f.employee_id)?.department ?? null }))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)), [fobs.data, names]);
  const fobRows = useMemo(() => allFobRows.filter((f) => f.active), [allFobRows]);
  const shownFobRows = useMemo(() => {
    const q = fobSearch.trim().toLowerCase();
    return allFobRows
      .filter((f) => showDisabled || f.active)
      .filter((f) => !q || f.name.toLowerCase().includes(q) || f.fob_number.includes(q) || (f.dept ?? "").toLowerCase().includes(q));
  }, [allFobRows, fobSearch, showDisabled]);
  const historyEmployee = historyOf ? (() => {
    const e = names.get(historyOf.id);
    return { id: historyOf.id, full_name: e?.full_name ?? "Employee", allowance_min: e?.allowance_min ?? 60 };
  })() : null;

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader dense module="Production" title="Clock & breaks"
          description="Who is clocked in and on a break now, from the FOB kiosk. A record of its own: it does not change the board or TimeMoto."
          icon={<Timer className="h-5 w-5" />}
          actions={canKiosk ? (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm"><Link to="/kiosk/breaks?station=break_start"><Coffee className="mr-1 h-4 w-4" /> Reception: break start</Link></Button>
              <Button asChild variant="outline" size="sm"><Link to="/kiosk/breaks?station=break_end"><MonitorSmartphone className="mr-1 h-4 w-4" /> Production: break end</Link></Button>
            </div>
          ) : undefined}
          className="mb-0 border-b pb-3" />

        {failed ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            Could not read the punches: {(failed as Error).message}
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="p-4"><p className="text-xs uppercase text-muted-foreground">At work (kiosk clock-in)</p><p className="text-3xl font-bold">{present.filter((p) => p.clockedInAt).length}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs uppercase text-muted-foreground">On a break</p><p className="text-3xl font-bold text-amber-600">{onBreak.length}</p></CardContent></Card>
          <Card className={cn(over.length > 0 && "border-destructive/50 bg-destructive/5")}><CardContent className="p-4"><p className="text-xs uppercase text-muted-foreground">Over their break allowance</p><p className={cn("text-3xl font-bold", over.length > 0 && "text-destructive")}>{over.length}</p></CardContent></Card>
        </div>

        <Tabs defaultValue="now">
          <TabsList>
            <TabsTrigger value="now">Now</TabsTrigger>
            <TabsTrigger value="byline">By line &amp; date</TabsTrigger>
            <TabsTrigger value="punches">Punches</TabsTrigger>
            <TabsTrigger value="fobs">FOBs ({fobRows.length})</TabsTrigger>
            {canManage && <TabsTrigger value="settings">Break allowance</TabsTrigger>}
          </TabsList>

          <TabsContent value="now">
            <Card>
              <CardContent className="p-0">
                {loading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
                  : present.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nobody is on a break or clocked in at a kiosk right now.</p>
                  : (
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                        <tr><th className="p-3">Employee</th><th className="p-3">Status</th><th className="p-3 text-right">Break now</th><th className="p-3 text-right">Used / allowed this shift</th><th className="p-3 text-right">Left</th><th className="p-3" /></tr>
                      </thead>
                      <tbody>
                        {present.map((p) => (
                          <tr key={p.employee_id} className={cn("border-b last:border-0", p.overLimit && "bg-destructive/5")}>
                            <td className="p-3 font-medium">
                              <button type="button" className="text-left hover:underline" onClick={() => setHistoryOf({ id: p.employee_id, preset: null })}>{names.get(p.employee_id)?.full_name ?? "Unknown"}</button>
                              <div className="text-xs font-normal text-muted-foreground">{todayLines.data?.get(p.employee_id) ?? names.get(p.employee_id)?.department ?? ""}</div>
                            </td>
                            <td className="p-3">
                              {p.state === "break"
                                ? <Badge className={cn("gap-1", p.overLimit ? "bg-destructive text-destructive-foreground" : "bg-amber-500 text-black hover:bg-amber-500")}><Coffee className="h-3 w-3" /> On break since {londonTime(p.since)}</Badge>
                                : <Badge variant="outline" className="border-emerald-600/40 text-emerald-700">Working</Badge>}
                            </td>
                            <td className="p-3 text-right tabular-nums">{p.state === "break" ? minutesLabel(p.breakMin) : "—"}</td>
                            <td className="p-3 text-right tabular-nums">
                              {minutesLabel(p.breakTotalMin)} / {minutesLabel(p.allowanceMin)}
                              <div className="text-xs text-muted-foreground">{p.breaks} break{p.breaks === 1 ? "" : "s"}{names.get(p.employee_id)?.has_rota === false ? " · no rota, 1h assumed" : ""}</div>
                            </td>
                            <td className={cn("p-3 text-right tabular-nums", p.overLimit ? "font-bold text-destructive" : p.remainingMin <= 10 ? "text-amber-600" : "")}>
                              {p.overLimit ? `over ${minutesLabel(-p.remainingMin)}` : minutesLabel(p.remainingMin)}
                            </td>
                            <td className="whitespace-nowrap p-3 text-right">
                              {canManage && p.state === "break" && (
                                <Button type="button" variant="outline" size="sm" onClick={() => setHistoryOf({ id: p.employee_id, preset: "break_end" })}
                                  title="End a break somebody forgot to end, with a reason">
                                  <Square className="mr-1 h-3.5 w-3.5" /> End break
                                </Button>
                              )}
                              <Button type="button" variant="ghost" size="sm" onClick={() => setHistoryOf({ id: p.employee_id, preset: null })}>
                                <History className="mr-1 h-4 w-4" /> History
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="byline">
            <BreakReportByLine onOpenPerson={(id) => setHistoryOf({ id, preset: null })} />
          </TabsContent>

          <TabsContent value="punches">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Last {WINDOW_HOURS} hours</CardTitle></CardHeader>
              <CardContent className="p-0">
                {(punches.data ?? []).length === 0 ? <p className="p-4 text-sm text-muted-foreground">No punches yet.</p> : (
                  <table className="w-full text-sm">
                    <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                      <tr><th className="p-3">Time</th><th className="p-3">Employee</th><th className="p-3">Punch</th><th className="p-3">How</th>{canManage && <th className="p-3" />}</tr>
                    </thead>
                    <tbody>
                      {(punches.data ?? []).map((p) => (
                        <tr key={p.id} className="border-b last:border-0">
                          <td className="p-3 tabular-nums">{londonTime(p.punched_at)}</td>
                          <td className="p-3">
                            <button type="button" className="text-left hover:underline" onClick={() => setHistoryOf({ id: p.employee_id, preset: null })}>
                              {names.get(p.employee_id)?.full_name ?? "Unknown"}
                            </button>
                          </td>
                          <td className="p-3">{PUNCH_LABEL[p.kind as PunchKind] ?? p.kind}{p.source === "auto" && <span className="ml-1 text-xs text-muted-foreground">(at clock-out)</span>}</td>
                          <td className={cn("p-3 text-xs", p.device?.endsWith(":keypad") ? "font-medium text-amber-700" : "text-muted-foreground")}>
                            {p.source === "admin" ? "Admin" : p.device?.endsWith(":keypad") ? "Typed" : p.device?.endsWith(":qr") ? "QR" : p.source === "auto" ? "—" : "FOB"}
                          </td>
                          {canManage && (
                            <td className="p-3 text-right">
                              <Button type="button" variant="ghost" size="icon" aria-label="Remove punch" title="Remove a wrong punch"
                                onClick={() => { if (window.confirm("Remove this punch? It cannot be undone.")) removePunch.mutate(p.id); }}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="fobs" className="space-y-3">
            {canManage && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Nfc className="h-4 w-4" /> Register a FOB</CardTitle></CardHeader>
                <CardContent>
                  <form className="flex flex-col gap-2 sm:flex-row sm:items-center"
                    onSubmit={(e) => { e.preventDefault(); addFob.mutate(); }}>
                    <EmployeePicker employees={employees.data ?? []} value={fobEmployee} onChange={setFobEmployee} exclude={withFob} />
                    <Input value={fobNumber} onChange={(e) => setFobNumber(e.target.value)} inputMode="numeric" autoComplete="off"
                      placeholder="FOB number (type it or scan it here)" className="font-figure sm:w-72" aria-label="FOB number" />
                    <Button type="button" variant="outline" title="Make a new 10-digit code for someone without a FOB (print it as a QR badge)"
                      onClick={() => setFobNumber(newBadgeCode(new Set(liveFobs.map((f) => f.fob_number))))}>
                      <Wand2 className="mr-1 h-4 w-4" /> Generate code
                    </Button>
                    <Button type="submit" disabled={addFob.isPending}>{addFob.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Add</Button>
                  </form>
                  <p className="mt-2 text-xs text-muted-foreground">
                    The number printed on the FOB (e.g. 2905548547). With the reader plugged in, click the box and pass the FOB.
                    No FOB? Press <b>Generate code</b> and print the QR badge: the kiosk reads it with the tablet camera, or the person types the number.
                  </p>
                </CardContent>
              </Card>
            )}
            <Card>
              <CardContent className="p-0">
                <div className="flex flex-wrap items-center gap-3 border-b p-3">
                  <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={fobSearch} onChange={(e) => setFobSearch(e.target.value)} placeholder="Search name, department or code" className="h-9 pl-9" aria-label="Search FOBs" />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Switch checked={showDisabled} onCheckedChange={setShowDisabled} aria-label="Show disabled FOBs" /> Show disabled
                  </label>
                  <Button type="button" variant="outline" size="sm" disabled={fobRows.length === 0} onClick={() => void printBadges(fobRows)}>
                    <Printer className="mr-1 h-4 w-4" /> Print all QR badges ({fobRows.length})
                  </Button>
                </div>
                {shownFobRows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{allFobRows.length === 0 ? "No FOBs registered yet." : "Nothing matches."}</p> : (
                  <table className="w-full text-sm">
                    <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                      <tr><th className="p-3">Employee</th><th className="p-3">FOB / code</th><th className="p-3">Status</th><th className="p-3">Since</th><th className="p-3" /></tr>
                    </thead>
                    <tbody>
                      {shownFobRows.map((f) => (
                        <tr key={f.id} className={cn("border-b last:border-0", !f.active && "text-muted-foreground")}>
                          <td className="p-3 font-medium">{f.name}<div className="text-xs font-normal text-muted-foreground">{f.dept ?? ""}</div></td>
                          <td className="p-3 font-figure">{f.fob_number}</td>
                          <td className="p-3">
                            {f.active
                              ? <Badge variant="outline" className="border-emerald-600/40 text-emerald-700">Active</Badge>
                              : <Badge variant="outline" className="text-muted-foreground">Disabled</Badge>}
                          </td>
                          <td className="p-3 text-muted-foreground">{new Date(f.created_at).toLocaleDateString("en-GB")}</td>
                          <td className="whitespace-nowrap p-3 text-right">
                            <Button type="button" variant="ghost" size="sm" onClick={() => setHistoryOf({ id: f.employee_id, preset: null })}><History className="mr-1 h-4 w-4" /> History</Button>
                            {f.active && <Button type="button" variant="ghost" size="sm" onClick={() => void printBadges([f])}><Printer className="mr-1 h-4 w-4" /> QR</Button>}
                            {canManage && f.active && (
                              <Button type="button" variant="ghost" size="sm" title="Give this person a new number (lost FOB, new badge)"
                                onClick={() => { const v = window.prompt(`New FOB or code number for ${f.name}:`, ""); if (v) changeFob.mutate({ id: f.id, employeeId: f.employee_id, raw: v }); }}>
                                <Pencil className="mr-1 h-4 w-4" /> Change
                              </Button>
                            )}
                            {canManage && (f.active
                              ? <Button type="button" variant="ghost" size="sm" className="text-destructive"
                                  onClick={() => { if (window.confirm(`Disable FOB ${f.fob_number} (${f.name})? It stops working at the kiosk at once.`)) setFobActive.mutate({ id: f.id, active: false, employeeId: f.employee_id, number: f.fob_number }); }}>
                                  <Ban className="mr-1 h-4 w-4" /> Disable
                                </Button>
                              : <Button type="button" variant="ghost" size="sm"
                                  onClick={() => setFobActive.mutate({ id: f.id, active: true, employeeId: f.employee_id, number: f.fob_number })}>
                                  <RotateCcw className="mr-1 h-4 w-4" /> Enable
                                </Button>)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {canManage && (
            <TabsContent value="settings">
              <Card className="max-w-lg">
                <CardHeader className="pb-2"><CardTitle className="text-base">Break allowance per shift</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveLimit.mutate(); }}>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="w-44">Long shift (12 h)</span>
                      <Input type="number" min={1} max={240} value={draft.long} onChange={(e) => setDraft({ ...draft, long: e.target.value })} className="w-24" aria-label="Long shift break minutes" /> minutes in total
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="w-44">Short shift (8 h)</span>
                      <Input type="number" min={1} max={240} value={draft.short} onChange={(e) => setDraft({ ...draft, short: e.target.value })} className="w-24" aria-label="Short shift break minutes" /> minutes in total
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="w-44">A shift is long from</span>
                      <Input type="number" min={1} max={24} step="0.5" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className="w-24" aria-label="Long shift from hours" /> hours
                    </label>
                    <Button type="submit" disabled={saveLimit.isPending}>Save</Button>
                  </form>
                  <p className="text-xs text-muted-foreground">
                    The shift length comes from each employee's rota. The allowance is the total of all breaks in the shift; whoever goes past it turns red on the Now list.
                    People with no rota get the short allowance. This does not change the unpaid break used for pay.
                  </p>
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </Tabs>
      </div>
      <EmployeeBreakHistoryDialog employee={historyEmployee} preset={historyOf?.preset ?? null} canManage={canManage} onClose={() => setHistoryOf(null)} />
    </DashboardLayout>
  );
}
