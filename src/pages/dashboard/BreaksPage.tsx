import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Timer, Clock, Nfc, Coffee, Search, ChevronsUpDown, Trash2, MonitorSmartphone, Loader2, Wand2, Printer, History, Pencil, Ban, RotateCcw, Square, Users, AlertTriangle, Activity, Factory, CalendarRange, ListOrdered, SlidersHorizontal, UserRound, ShieldCheck, type LucideIcon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { EmployeeBreakHistoryDialog } from "@/components/breaks/EmployeeBreakHistoryDialog";
import { BreakReportByLine } from "@/components/breaks/BreakReportByLine";
import { BreakComplianceByEmployee } from "@/components/breaks/BreakComplianceByEmployee";
import { BreakComplianceReview } from "@/components/breaks/BreakComplianceReview";
import { BreakReviewersCard } from "@/components/breaks/BreakReviewersCard";
import { settingError } from "@/lib/breakCompliance";
import brandLogo from "@/assets/applied-nutrition-white.png";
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
import { codesForEveryone, peopleWithoutACode } from "@/lib/bulkBadgeCodes";
import { TOLERANCE_PER_BREAK_MIN, TOLERATED_BREAKS, toleranceMin } from "@/lib/breakRule";
import { KioskPinCard } from "@/components/breaks/KioskPinCard";
import { BreakNoticesCard } from "@/components/breaks/BreakNoticesCard";
import { TimeMotoIdsCard } from "@/components/breaks/TimeMotoIdsCard";
import { PrintEmployeeCodesCard } from "@/components/breaks/PrintEmployeeCodesCard";
import { KioskStationsCard } from "@/components/breaks/KioskStationsCard";
import { ProductionClockCard, TimeMotoBackupBanner, TimeMotoBackupCard } from "@/components/breaks/TimeMotoBackupCard";
import { ProductionAttendanceTab } from "@/components/breaks/ProductionAttendanceTab";
import { ClockHoursTab } from "@/components/breaks/ClockHoursTab";
import { fobNorm, londonTime, minutesLabel, PUNCH_LABEL, whoIsInNow, type Punch, type PunchKind } from "@/lib/punches";

/**
 * Clock & breaks (BLOCO 174): who is in and who is on a break right now, the day's
 * punches, and which FOB belongs to whom.
 *
 * The punches come from the FOB kiosk only. They are not the board and not TimeMoto,
 * and this screen neither reads nor corrects either of those.
 */

type Employee = { id: string; full_name: string; department: string | null; allowance_min: number; shift_hours: number | null; shift_start: string; has_rota: boolean };
type Settings = {
  long_shift_break_min: number; short_shift_break_min: number; long_shift_from_hours: number;
  near_shift_end_min: number; recurring_threshold: number; recurring_period_days: number; clock_punches_enabled: boolean;
  /** BLOCO 203; absent until it is applied. */
  production_clock_at_kiosk?: boolean;
  /** BLOCO 204: the shifts it is for, null for all; absent until applied. */
  production_clock_shifts?: string[] | null;
  /** BLOCO 206: messages to the employee about their own break; absent until applied. */
  break_notices_enabled?: boolean; break_notice_shifts?: string[] | null;
  /** BLOCO 197; absent until that block is applied, so the screen never depends on it. */
  auto_review_enabled?: boolean; auto_review_grace_min?: number;
  /** BLOCO 199: who reviews breaks; absent until applied. */
  break_reviewers?: string[];
};
const SETTINGS_DEFAULTS: Settings = {
  long_shift_break_min: 75, short_shift_break_min: 60, long_shift_from_hours: 10,
  near_shift_end_min: 10, recurring_threshold: 3, recurring_period_days: 30, clock_punches_enabled: false,
};
type Fob = { id: string; employee_id: string; fob_number: string; active: boolean; created_at: string };

const WINDOW_HOURS = 20;

/**
 * One figure at the top of the screen (BLOCO 178): a coloured icon tile, the label, the
 * number and one line saying what it counts. `alert` turns the card red when the number
 * is not zero, so "over allowance" shouts only when there is somebody over.
 */
function StatCard({ icon: Icon, label, value, hint, tone, alert = false }: {
  icon: LucideIcon; label: string; value: number; hint?: string;
  tone: "navy" | "amber" | "emerald"; alert?: boolean;
}) {
  const tile = {
    navy: "bg-[#162636]/10 text-[#162636] dark:bg-white/10 dark:text-white",
    amber: "bg-amber-500/15 text-amber-700",
    emerald: "bg-emerald-600/10 text-emerald-700",
  }[tone];
  return (
    <Card className={cn("overflow-hidden transition-colors", alert && "border-destructive/50 bg-destructive/5")}>
      <CardContent className="flex items-center gap-3 p-3 sm:gap-4 sm:p-5">
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12", alert ? "bg-destructive text-destructive-foreground" : tile)}>
          <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className={cn("text-3xl font-bold leading-tight tabular-nums", alert ? "text-destructive" : tone === "amber" && value > 0 ? "text-amber-600" : "")}>{value}</p>
          {hint && <p className="hidden truncate text-xs text-muted-foreground sm:block">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

/** A tab in the strip: icon, name, and a count when there is one to show. */
function TabButton({ value, icon: Icon, label, count, alert = false }: { value: string; icon: LucideIcon; label: string; count?: number; alert?: boolean }) {
  return (
    <TabsTrigger value={value}
      className="group gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground data-[state=active]:bg-[#162636] data-[state=active]:text-white data-[state=active]:shadow sm:px-4">
      <Icon className="h-4 w-4" />
      <span>{label}</span>
      {count !== undefined && (
        <span className={cn("min-w-[1.5rem] rounded-full px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums",
          alert ? "bg-destructive text-destructive-foreground" : "bg-muted-foreground/15 text-foreground group-data-[state=active]:bg-white/20 group-data-[state=active]:text-white")}>
          {count}
        </span>
      )}
    </TabsTrigger>
  );
}

/** What a list says when it has nothing in it, instead of one grey line. */
function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted"><Icon className="h-7 w-7 text-muted-foreground" /></div>
      <p className="text-base font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

function useBreaksData() {
  // Só com sessão. Ao renovar o token, ou enquanto a sessão é restaurada, um pedido sai como
  // `anon` e volta 401 — o contador de "open" a cada 60 s chegou assim ao Root Diagnostics
  // como RLS_ERROR (HEAD break_compliance_occurrences → 401, 21/12). A permissão está certa;
  // faltava o token. O mesmo portão que `useHasSession` / `useMyGroups`.
  const { session } = useAuth();
  const hasSession = !!session;
  const punches = useQuery({
    enabled: hasSession,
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
    enabled: hasSession,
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
    enabled: hasSession,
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
    enabled: hasSession,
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
    enabled: hasSession,
    queryKey: ["punch_settings"],
    queryFn: async () => {
      // `*`, not a column list: a column a later block adds is simply absent until that
      // block is applied, instead of failing the whole read (and the tab with it).
      const { data, error } = await supabase.from("punch_settings").select("*").eq("id", true).maybeSingle();
      if (error) throw error;
      return { ...SETTINGS_DEFAULTS, ...(data ?? {}) } as Settings;
    },
  });
  // Break compliance (BLOCO 190): the monitor runs every 5 minutes on the server (pg_cron).
  // The screen runs it once more when it opens, so what it shows is current, and never on
  // a timer: the scan writes, and every open tab polling it would only queue behind the
  // cron's lock. A failure here hides nothing: the lists read what is already recorded.
  const scan = useQuery({
    enabled: hasSession,
    queryKey: ["break_compliance", "scan"],
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("break_compliance_scan", { p_days: 2 });
      if (error) throw error;
      return data ?? 0;
    },
  });
  const openOccurrences = useQuery({
    enabled: hasSession,
    queryKey: ["break_compliance", "open-count", scan.dataUpdatedAt],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase.from("break_compliance_occurrences").select("id", { count: "exact", head: true }).eq("status", "open");
      if (error) throw error;
      return count ?? 0;
    },
  });
  return { punches, employees, fobs, settings, todayLines, openOccurrences };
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
  const { role, user } = useAuth();
  const canManage = can(role, "breaks.manage");
  const canKiosk = can(role, "breaks.kiosk");
  // BLOCO 199: with a named list of reviewers, the server decides who may review
  // (`can_review_breaks`), not the role. The role's answer stands until the server's
  // arrives, and if it cannot be asked.
  const reviewerCheck = useQuery({
    queryKey: ["can_review_breaks", user?.id],
    enabled: !!user?.id,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("can_review_breaks", { uid: user!.id });
      if (error) throw error;
      return !!data;
    },
  });
  const canReview = reviewerCheck.data ?? can(role, "breaks.review");
  // The break-review alert links to ?tab=compliance (BLOCO 197).
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const qc = useQueryClient();
  const { punches, employees, fobs, settings, todayLines, openOccurrences } = useBreaksData();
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
  // The people just given a code in one go, kept so their badges can be printed.
  const [justGiven, setJustGiven] = useState<{ name: string; dept: string | null; fob_number: string }[]>([]);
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

  const [draft, setDraft] = useState({ long: "", short: "", from: "", near: "", threshold: "", period: "", autoOn: true, grace: "5" });
  const hasAutoReview = settings.data?.auto_review_enabled !== undefined;
  useEffect(() => {
    if (settings.data) setDraft({
      long: String(settings.data.long_shift_break_min), short: String(settings.data.short_shift_break_min), from: String(settings.data.long_shift_from_hours),
      near: String(settings.data.near_shift_end_min ?? 10), threshold: String(settings.data.recurring_threshold ?? 3), period: String(settings.data.recurring_period_days ?? 30),
      autoOn: settings.data.auto_review_enabled ?? true, grace: String(settings.data.auto_review_grace_min ?? 5),
    });
  }, [settings.data]);
  const saveLimit = useMutation({
    mutationFn: async () => {
      const long = Number(draft.long), short = Number(draft.short), from = Number(draft.from);
      if (![long, short].every((n) => Number.isInteger(n) && n >= 1 && n <= 240)) throw new Error("Break minutes must be whole numbers, 1 to 240");
      if (!(from >= 1 && from <= 24)) throw new Error("A long shift starts from 1 to 24 hours");
      const near = Number(draft.near), threshold = Number(draft.threshold), period = Number(draft.period);
      const bad = settingError("near_shift_end_min", near) ?? settingError("recurring_threshold", threshold) ?? settingError("recurring_period_days", period);
      if (bad) throw new Error(bad);
      const grace = Number(draft.grace);
      if (hasAutoReview) { const g = settingError("auto_review_grace_min", grace); if (g) throw new Error(g); }
      const { error } = await supabase.from("punch_settings").update({
        long_shift_break_min: long, short_shift_break_min: short, long_shift_from_hours: from,
        near_shift_end_min: near, recurring_threshold: threshold, recurring_period_days: period,
        // Only once BLOCO 197 is applied: sending an unknown column fails the whole save.
        ...(hasAutoReview ? { auto_review_enabled: draft.autoOn, auto_review_grace_min: grace } : {}),
        updated_at: new Date().toISOString(),
      }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Break settings saved"); qc.invalidateQueries({ queryKey: ["punch_settings"] }); qc.invalidateQueries({ queryKey: ["breaks_people"] }); qc.invalidateQueries({ queryKey: ["break_compliance"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const withoutCode = useMemo(() => peopleWithoutACode(employees.data ?? [], fobs.data ?? []), [employees.data, fobs.data]);
  const giveEveryoneACode = useMutation({
    mutationFn: async () => {
      const rows = codesForEveryone(withoutCode, fobs.data ?? []);
      const asBadge = (r: { employee_id: string; fob_number: string }) =>
        ({ name: names.get(r.employee_id)?.full_name ?? "Unknown", dept: names.get(r.employee_id)?.department ?? null, fob_number: r.fob_number });
      // In slices, so one long list is never one huge request. A slice that fails does
      // not hide the ones already saved: those people have codes now, so their badges
      // are still offered for printing, and the message says how many are missing.
      const saved: typeof rows = [];
      for (let i = 0; i < rows.length; i += 100) {
        const slice = rows.slice(i, i + 100);
        const { error } = await supabase.from("employee_fobs").insert(slice);
        if (error) return { made: saved.map(asBadge), missing: rows.length - saved.length, error: error.message };
        saved.push(...slice);
      }
      return { made: saved.map(asBadge), missing: 0, error: null as string | null };
    },
    onSuccess: ({ made, missing, error }) => {
      setJustGiven(made);
      if (missing > 0) toast.error(`${made.length} people got a code; ${missing} did not (${error}). Press the button again for the rest.`);
      else toast.success(`${made.length} people have a code now. Print their badges below.`);
      qc.invalidateQueries({ queryKey: ["employee_fobs"] });
    },
    onError: (e: Error) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["employee_fobs"] }); },
  });

  const printBadges = async (rows: { name: string; dept: string | null; fob_number: string }[]) => {
    if (rows.length === 0) { toast.error("No codes to print"); return; }
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) { toast.error("Allow pop-ups to print the badges"); return; }
    const logoUrl = new URL(brandLogo, window.location.origin).href;
    const markUrl = new URL("/android-chrome-512x512.png", window.location.origin).href;
    const images = writeBadgeSheet(w.document, rows.map((r) => ({ name: r.name, dept: r.dept, code: r.fob_number })), { logoUrl, markUrl });
    // Print once the logo has loaded, or it comes out as an empty band.
    await Promise.all(images.map((img) => img.decode().catch(() => undefined)));
    w.focus();
    w.print();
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
            <Button asChild size="sm" className="bg-[#162636] text-white hover:bg-[#22384d]" title="One kiosk inside production: a pass starts or ends the break">
              <Link to="/kiosk/breaks?station=breaks"><MonitorSmartphone className="mr-1.5 h-4 w-4 text-sky-400" /> Breaks kiosk · Production</Link>
            </Button>
          ) : undefined}
          className="mb-0 border-b pb-3" />

        {failed ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            Could not read the punches: {(failed as Error).message}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard icon={Users} tone="emerald" label="At work" value={present.filter((p) => p.clockedInAt).length} hint="Clocked in at a kiosk" />
          <StatCard icon={Coffee} tone="amber" label="On a break" value={onBreak.length} hint={onBreak.length ? "Right now" : "Nobody right now"} />
          <StatCard icon={AlertTriangle} tone="navy" label="Over the limit" value={over.length} hint="Past the allowance + 5 min per break" alert={over.length > 0} />
          <StatCard icon={Nfc} tone="navy" label="FOBs active" value={fobRows.length} hint="People who can use the kiosk" />
        </div>

        <TimeMotoBackupBanner on={!!settings.data?.clock_punches_enabled} />

        <Tabs defaultValue={["production", "compliance", "byemployee", "hours", "byline", "punches", "fobs", "settings"].includes(tabParam ?? "") ? tabParam! : "now"}>
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList className="h-auto w-max justify-start gap-1 rounded-xl border bg-card p-1.5 shadow-sm">
              <TabButton value="now" icon={Activity} label="Now" count={present.length} alert={over.length > 0} />
              <TabButton value="production" icon={Factory} label="Production" />
              <TabButton value="hours" icon={Clock} label="Hours" />
              <TabButton value="byemployee" icon={UserRound} label="By employee" />
              <TabButton value="compliance" icon={ShieldCheck} label="Compliance" count={openOccurrences.data ?? 0} alert={(openOccurrences.data ?? 0) > 0} />
              <TabButton value="byline" icon={CalendarRange} label="By line & date" />
              <TabButton value="punches" icon={ListOrdered} label="Punches" count={(punches.data ?? []).length} />
              <TabButton value="fobs" icon={Nfc} label="FOBs" count={fobRows.length} />
              {canManage && <TabButton value="settings" icon={SlidersHorizontal} label="Settings" />}
            </TabsList>
          </div>

          <TabsContent value="now">
            <Card>
              <CardContent className="overflow-x-auto p-0">
                {loading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
                  : present.length === 0 ? (
                    <EmptyState icon={Coffee} title="Nobody is on a break right now">
                      People appear here the moment they pass their FOB at a kiosk: on a break in amber, over their allowance in red.
                      {canKiosk && (
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                          <Button asChild size="sm" variant="outline"><Link to="/kiosk/breaks?station=breaks"><MonitorSmartphone className="mr-1.5 h-4 w-4" /> Open the breaks kiosk</Link></Button>
                        </div>
                      )}
                    </EmptyState>
                  )
                  : (
                    <table className="w-full min-w-[640px] text-sm">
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
                                ? <Badge className={cn("gap-1 whitespace-nowrap", p.overLimit ? "bg-destructive text-destructive-foreground" : "bg-amber-500 text-black hover:bg-amber-500")}><Coffee className="h-3 w-3" /> On break since {londonTime(p.since)}</Badge>
                                : <Badge variant="outline" className="border-emerald-600/40 text-emerald-700">Working</Badge>}
                            </td>
                            <td className="p-3 text-right tabular-nums">{p.state === "break" ? minutesLabel(p.breakMin) : "—"}</td>
                            <td className="p-3 text-right tabular-nums">
                              {minutesLabel(p.breakTotalMin)} / {minutesLabel(p.allowanceMin)}
                              <div className="text-xs text-muted-foreground">{p.breaks} break{p.breaks === 1 ? "" : "s"}{names.get(p.employee_id)?.has_rota === false ? " · no rota, 1h assumed" : ""}</div>
                            </td>
                            <td className={cn("p-3 text-right tabular-nums", p.overLimit ? "font-bold text-destructive" : p.remainingMin <= 10 ? "text-amber-600" : "")}>
                              {p.overLimit
                                ? `over ${minutesLabel(-p.remainingMin - toleranceMin(p.breaks))}`
                                : p.remainingMin < 0 ? `in tolerance (+${minutesLabel(-p.remainingMin)})` : minutesLabel(p.remainingMin)}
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

          <TabsContent value="production">
            <ProductionAttendanceTab onOpenPerson={(id) => setHistoryOf({ id, preset: null })} />
          </TabsContent>

          <TabsContent value="hours">
            <ClockHoursTab people={employees.data ?? []} canManage={canManage} clockOn={!!settings.data?.clock_punches_enabled}
              now={now} onCorrect={(id, preset) => setHistoryOf({ id, preset })} />
          </TabsContent>

          <TabsContent value="byemployee">
            <BreakComplianceByEmployee onOpenPerson={(id) => setHistoryOf({ id, preset: null })} />
          </TabsContent>

          <TabsContent value="compliance">
            <BreakComplianceReview canReview={canReview} onOpenPerson={(id) => setHistoryOf({ id, preset: null })}
              autoReview={hasAutoReview ? { on: !!settings.data?.auto_review_enabled, graceMin: settings.data?.auto_review_grace_min ?? 5 } : undefined} />
          </TabsContent>

          <TabsContent value="byline">
            <BreakReportByLine onOpenPerson={(id) => setHistoryOf({ id, preset: null })} />
          </TabsContent>

          <TabsContent value="punches">
            <Card>
              <CardHeader className="border-b pb-3"><CardTitle className="flex items-center gap-2 text-base"><ListOrdered className="h-4 w-4" /> Punches in the last {WINDOW_HOURS} hours</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto p-0">
                {(punches.data ?? []).length === 0 ? (
                  <EmptyState icon={ListOrdered} title="No punches yet">Every FOB pass, QR scan or typed code at a kiosk is listed here, newest first.</EmptyState>
                ) : (
                  <table className="w-full min-w-[640px] text-sm">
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
                                onClick={() => { if (window.confirm("Remove this punch? It leaves every screen; a copy is kept in the break audit trail.")) removePunch.mutate(p.id); }}>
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
            <PrintEmployeeCodesCard people={employees.data ?? []} fobs={fobs.data ?? []} ready={employees.isSuccess && fobs.isSuccess} />
            <TimeMotoIdsCard people={employees.data ?? []} withFob={withFob} canManage={canManage} />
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
              <CardContent className="overflow-x-auto p-0">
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
                  {canManage && withoutCode.length > 0 && (
                    <Button type="button" size="sm" className="bg-[#162636] text-white hover:bg-[#22384d]" disabled={giveEveryoneACode.isPending}
                      onClick={() => {
                        if (window.confirm(`Give a new 10-digit code to the ${withoutCode.length} active people who have none? Nobody who already has a code is changed.`)) giveEveryoneACode.mutate();
                      }}>
                      {giveEveryoneACode.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Wand2 className="mr-1 h-4 w-4" />}
                      Give a code to everyone without one ({withoutCode.length})
                    </Button>
                  )}
                </div>
                {justGiven.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-emerald-600/10 p-3 text-sm" role="status">
                    <span><b>{justGiven.length}</b> people were just given a code. Print their badges and hand them out.</span>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" onClick={() => void printBadges(justGiven)}>
                        <Printer className="mr-1 h-4 w-4" /> Print their {justGiven.length} badges
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setJustGiven([])}>Done</Button>
                    </div>
                  </div>
                )}
                {shownFobRows.length === 0 ? (
                  <EmptyState icon={Nfc} title={allFobRows.length === 0 ? "No FOBs registered yet" : "Nothing matches"}>
                    {allFobRows.length === 0 ? "Register a FOB above, or generate a code and print its QR badge." : "Try another name, department or code."}
                  </EmptyState>
                ) : (
                  <table className="w-full min-w-[640px] text-sm">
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
            <TabsContent value="settings" className="space-y-4">
              <ProductionClockCard on={typeof settings.data?.production_clock_at_kiosk === "boolean" ? settings.data.production_clock_at_kiosk : null}
                shifts={settings.data?.production_clock_shifts} canManage={canManage} />
              <BreakNoticesCard on={settings.data?.break_notices_enabled} shifts={settings.data?.break_notice_shifts} canManage={canManage} />
              <TimeMotoBackupCard on={!!settings.data?.clock_punches_enabled} canManage={canManage} />
              <Card className="max-w-lg">
                <CardHeader className="pb-2"><CardTitle className="text-base">Break allowance and compliance</CardTitle></CardHeader>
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
                    <p className="pt-2 text-sm font-medium">Break compliance</p>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="w-44">Near Shift End window</span>
                      <Input type="number" min={0} max={120} value={draft.near} onChange={(e) => setDraft({ ...draft, near: e.target.value })} className="w-24" aria-label="Near Shift End window minutes" /> minutes
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="w-44">Recurring pattern from</span>
                      <Input type="number" min={1} max={50} value={draft.threshold} onChange={(e) => setDraft({ ...draft, threshold: e.target.value })} className="w-24" aria-label="Recurring occurrence threshold" /> occurrences
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="w-44">… within</span>
                      <Input type="number" min={1} max={365} value={draft.period} onChange={(e) => setDraft({ ...draft, period: e.target.value })} className="w-24" aria-label="Recurring detection period days" /> days
                    </label>
                    {hasAutoReview && (
                      <>
                        <p className="pt-2 text-sm font-medium">Automatic review</p>
                        <label className="flex items-center gap-2 text-sm">
                          <Switch checked={draft.autoOn} onCheckedChange={(v) => setDraft({ ...draft, autoOn: v })} aria-label="Automatic review" />
                          <span>Approve minor occurrences automatically when the shift ends, and alert supervisors about the rest</span>
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <span className="w-44">Grace</span>
                          <Input type="number" min={0} max={30} value={draft.grace} disabled={!draft.autoOn} onChange={(e) => setDraft({ ...draft, grace: e.target.value })} className="w-24" aria-label="Automatic review grace minutes" /> minutes
                        </label>
                        <p className="text-xs text-muted-foreground">
                          Approved by the system: a break near the shift end; a break that overlapped or started after the end, or a shift over the allowance limit, by no more than the grace.
                          Never for a recurring pattern. Each automatic decision is kept in the audit trail.
                        </p>
                      </>
                    )}
                    <Button type="submit" disabled={saveLimit.isPending}>Save</Button>
                  </form>
                  {settings.data?.break_reviewers !== undefined && <BreakReviewersCard />}
                  <p className="text-xs text-muted-foreground">
                    The shift length comes from each employee's rota. The allowance is the total of all breaks in the shift. Each break taken adds {TOLERANCE_PER_BREAK_MIN} min
                    of tolerance, up to {TOLERATED_BREAKS} breaks ({TOLERANCE_PER_BREAK_MIN * TOLERATED_BREAKS} min): past the allowance but inside the tolerance shows amber, past both turns red on the Now list.
                    People with no rota get the short allowance. This does not change the unpaid break used for pay.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    A break that starts inside the Near Shift End window, or runs past the end of the shift (moved later by approved overtime), is an occurrence for review.
                    Someone with at least the recurring number of open or rejected occurrences in the period is a recurring pattern. Every change here is kept in the audit trail.
                  </p>
                </CardContent>
              </Card>
              <KioskPinCard />
              <KioskStationsCard />
            </TabsContent>
          )}
        </Tabs>
      </div>
      <EmployeeBreakHistoryDialog employee={historyEmployee} preset={historyOf?.preset ?? null} canManage={canManage} onClose={() => setHistoryOf(null)} />
    </DashboardLayout>
  );
}
