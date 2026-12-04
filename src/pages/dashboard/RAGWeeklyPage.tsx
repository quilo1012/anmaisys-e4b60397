import { useCallback, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { ControlPlate, ControlRow } from "@/components/ui/ControlPlate";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DailyIssueSummary } from "@/components/rag/DailyIssueSummary";
import { getCurrentFactoryShift } from "@/lib/shifts";
import { ragDowntimeBucket } from "@/lib/ragDowntimeBucket";
import { useDailyIssueSummary, type DayShiftIssues } from "@/hooks/useDailyIssueSummary";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChevronLeft, ChevronRight, Download, RefreshCw, Target, BarChart3, Printer, CalendarIcon, Eye, EyeOff, ChevronDown, Upload, FileBarChart, AlertTriangle } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { format, startOfWeek, addDays, addWeeks, getISOWeek, startOfMonth, endOfMonth } from "date-fns";
import { Link } from "react-router-dom";
import { ManageLinesDialog } from "@/components/ManageLinesDialog";
import { EmptyState } from "@/components/EmptyState";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { FileText, FileSpreadsheet } from "lucide-react";
import { exportRagPdf, exportRagExcel } from "@/lib/ragExports";
import { useRagSmartTargets } from "@/hooks/useRagSmartTargets";
import { useShiftRuns } from "@/hooks/useShiftRuns";
import { shiftOutcome } from "@/lib/shiftOutcome";
import {
  addTallies,
  hasSmartTarget,
  NO_SMART,
  ragSmartKey,
  smartCoverage,
  smartOrigin,
  smartScopeNote,
  smartStatus,
  smartTally,
  smartVariancePct,
  type OutcomeOf,
  type RagSmartMap,
  type SmartTally,
} from "@/lib/ragSmartTarget";
import { useAuth } from "@/contexts/AuthContext";


import { Settings2 } from "lucide-react";
import { downloadRagTemplate, exportRagFilledTemplate, type RagFill } from "@/lib/ragTemplateExport";
import { parseRagTemplateFile, type ParsedTemplateRow } from "@/lib/ragTemplateImport";
import { mapRagApiRecords, type RagApiRecord } from "@/lib/ragApiMapping";
import { invokeFunction } from "@/lib/invokeFunction";
import { CloudDownload } from "lucide-react";
import { RagApiAddressDialog } from "@/components/rag/RagApiAddressDialog";
import { SharePointWorkbookImportDialog } from "@/components/rag/SharePointWorkbookImportDialog";
import { useRole } from "@/hooks/useRole";
import { useIsFetching } from "@tanstack/react-query";
import { RagSyncHealthBadge } from "@/components/rag/RagSyncHealthBadge";
import { planAfterPlannerSync } from "@/lib/ragPlanOwnership";
import { sumPlannedItemTargets } from "@/lib/productionPlanItems";
import { reconcileMinutes } from "@/lib/downtimeReconcile";
import { mapWoToStop } from "@/lib/ragDowntime";
import { splitRangeByExclusions, toExclusionIntervals } from "@/lib/downtimeExclusions";
import { bucketFromReason } from "@/lib/downtimeBuckets";
import { manualDowntimeFallbackMinutes } from "@/lib/ragManualDowntime";

/** "2026-08-24" → "24 Aug" (or "24 Aug 2026"). Parsed as local noon-free midnight, never UTC. */
function formatIsoDay(isoDay: string, withYear = false): string {
  return format(new Date(`${isoDay}T00:00:00`), withYear ? "dd MMM yyyy" : "dd MMM");
}
import { ragBoardLines } from "@/lib/ragBoardLines";
import { PlanHistoryPopover } from "@/components/rag/PlanHistoryPopover";
import { useRagPlanHistory } from "@/hooks/useRagPlanHistory";
import { WEEK, defaultMobileDay, stepMobileDay, swipeDirection, type MobileDay } from "@/lib/ragMobileDay";

/** Display-only label mapping for line names. Keeps DB identity untouched. */
function displayLineLabel(name: string): string {
  const s = (name ?? "").trim();
  const m = s.match(/^Line\s*0*(\d+)$/i);
  if (m) return `Filler Line ${m[1]}`;
  // GEL Line e Gel Machine são postos diferentes, cada um com a sua linha.
  if (/^gel line$/i.test(s)) return "GEL Line";
  if (/^gel machine$/i.test(s)) return "Gel Machine";
  // A linha chama-se "Tablet Line" na base, nas Machines e na boca de quem lá trabalha.
  // "Capsules & Tablets" era o nome antigo do quadro em Excel e mais ninguém o usava,
  // o que punha duas etiquetas para o mesmo posto no mesmo sistema. Fica o nome real;
  // o nome antigo continua a ser reconhecido para os lançamentos históricos.
  if (/^capsules?\s*&\s*tablets?$/i.test(s) || /^tablet line$/i.test(s)) return "Tablet Line";
  return s;
}

/** Compute UTC ms for a London-local time on a given date. */
function londonUtcMs(dateStr: string, hour: number): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d, hour);
  const local = new Date(utc).toLocaleString("en-GB", {
    timeZone: "Europe/London", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  const mm = local.match(/(\d{2})\/(\d{2})\/(\d{4}),\s*(\d{2}):(\d{2})/);
  const localHour = mm ? Number(mm[4]) : hour;
  return utc + (hour - localHour) * 3600_000;
}
function londonShiftWindow(dateStr: string, shift: "DAY" | "NIGHT"): [number, number] {
  if (shift === "DAY") return [londonUtcMs(dateStr, 6), londonUtcMs(dateStr, 18)];
  const [y, m, d] = dateStr.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const nextStr = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  return [londonUtcMs(dateStr, 18), londonUtcMs(nextStr, 6)];
}
/**
 * Return the UTC ms of the END of the London factory shift in which `startMs` falls.
 * Day shift (06:00–18:00) ends today at 18:00. Night shift (18:00–06:00) ends
 * next day at 06:00; a night stop that started after midnight (00:00–06:00 local)
 * ends today at 06:00. Used to cap ongoing/open stops so they can't bleed into
 * later shifts.
 */
function londonShiftEndForInstant(startMs: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
  }).formatToParts(new Date(startMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
  const y = g("year"), mo = g("month"), d = g("day");
  let h = g("hour"); if (h === 24) h = 0;
  const todayStr = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (h >= 6 && h < 18) return londonUtcMs(todayStr, 18);
  if (h < 6) return londonUtcMs(todayStr, 6);
  const nx = new Date(Date.UTC(y, mo - 1, d + 1));
  const nxStr = `${nx.getUTCFullYear()}-${String(nx.getUTCMonth() + 1).padStart(2, "0")}-${String(nx.getUTCDate()).padStart(2, "0")}`;
  return londonUtcMs(nxStr, 6);
}

type Shift = "DAY" | "NIGHT";

interface Entry {
  id: string;
  entry_date: string;
  line: string;
  shift: Shift;
  plan_qty: number;
  actual_qty: number;
  upm_target: number;
  upm_actual: number;
  downtime_min: number;
  notes: string | null;
  /** Where plan_qty came from: sharepoint, workbook, smart_target or manual (BLOCO 155). */
  plan_source?: string | null;
}

interface StopDetail {
  line: string;
  start: string;
  end: string | null;
  source: "WO" | "Manual" | "Prod";
  ref: string | null;
  machine: string | null;
  reason: string | null;
  status?: string | null;
  kind: string; // bucket label, e.g. "MAINT", "Cleaning", "Break", "Changeover", "Quality"
  category?: string | null;
}

interface ClampedStop extends StopDetail {
  clampedStart: string;
  clampedEnd: string;
  minutes: number;
  ongoing: boolean;
}

// Map a free-text category to a downtime bucket label.
// Rules:
//   - 'WO Request'                                          → WO Request (internal, opened by operator)
//   - 'Maintenance' / 'Maint Downtime (iTouching)' / 'Maint'→ MAINT (iTouching)
//   - 'Break'                                               → Break
//   - 'Brushing Cleaning' / 'Deep Clean' / etc              → Cleaning
//   - 'Changeover'                                          → Changeover
//   - 'Quality'                                             → Quality
//   - any other non-empty value                             → passed through verbatim
//   - empty / unknown                                       → MAINT (safe default)
export function categoryBucket(cat?: string | null): string {
  const raw = (cat ?? "").toString().trim();
  if (!raw) return "MAINT";
  const lc = raw.toLowerCase();
  if (
    lc === "wo request" ||
    lc === "wo_request" ||
    lc === "wo-request"
  ) return "WO Request";
  if (
    lc === "maintenance" ||
    lc === "maint" ||
    lc.includes("itouching")
  ) return "MAINT";
  return raw;
}




const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * A semana escrita como se diz: "10 – 16 Aug 2026".
 *
 * Escrevia-se "10 Aug – 16 Aug 2026", com o mês repetido dentro do mesmo mês e o ano
 * a aparecer só no fim, o que faz o lado esquerdo parecer uma data incompleta. Quando
 * a semana atravessa o mês — ou o ano, no Natal — cada extremo leva o que precisa.
 */
// Telemóvel é abaixo do `md` do Tailwind (768 px). O `useIsMobile` do projecto corta
// nos 1024 para a gaveta da barra lateral, e aí os tablets também contam — mas num
// tablet a semana inteira cabe e é útil vê-la junta.
const PHONE_QUERY = "(max-width: 767px)";
function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(PHONE_QUERY).matches
      : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(mql.matches);
    onChange();
    mql.addEventListener?.("change", onChange);
    return () => mql.removeEventListener?.("change", onChange);
  }, []);
  return phone;
}

function weekRangeLabel(weekStart: Date): string {
  const end = addDays(weekStart, 6);
  if (weekStart.getFullYear() !== end.getFullYear()) {
    return `${format(weekStart, "dd MMM yyyy")} – ${format(end, "dd MMM yyyy")}`;
  }
  if (weekStart.getMonth() !== end.getMonth()) {
    return `${format(weekStart, "dd MMM")} – ${format(end, "dd MMM yyyy")}`;
  }
  return `${format(weekStart, "dd")} – ${format(end, "dd MMM yyyy")}`;
}

export default function RAGWeeklyPage() {
  const qc = useQueryClient();
  const { is: isRole, can } = useRole();
  const { user, profile } = useAuth();
  const isAdmin = isRole("admin");
  const isManager = isRole("manager");
  // Single source of truth: the permission matrix (admin/manager/supervisor).
  const canComment = can("rag.comment");
  const canEditRagEntries = can("rag.manage");
  const [weekStart, setWeekStart] = useState<Date>(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 })
  );
  const isPhone = useIsPhone();
  const [mobileDay, setMobileDay] = useState<MobileDay>(() =>
    defaultMobileDay(startOfWeek(new Date(), { weekStartsOn: 1 }), getCurrentFactoryShift().sessionDate),
  );
  // Antes de mudar de dia, o campo que está a ser escrito perde o foco — é no blur que
  // o Plan e as notas gravam. Num toque do iOS o botão não rouba o foco, e um gesto
  // de arrastar também não; sem isto o número escrito ia-se com o dia.
  const flushEditing = () => {
    const el = document.activeElement as HTMLElement | null;
    if (el && el !== document.body && typeof el.blur === "function") el.blur();
  };
  const pickMobileDay = (day: MobileDay) => {
    flushEditing();
    setMobileDay(day);
  };
  const stepDay = (dir: -1 | 1) => {
    flushEditing();
    const next = stepMobileDay(weekStart, mobileDay, dir);
    if (next.weekStart.getTime() !== weekStart.getTime()) setWeekStart(next.weekStart);
    setMobileDay(next.day);
  };
  const [editing, setEditing] = useState<{
    date: string; line: string; shift: Shift; entry?: Entry;
  } | null>(null);
  const [manageLinesOpen, setManageLinesOpen] = useState(false);
  // Manual reader for the SharePoint "Production RAG Performance" workbook.
  // Independent of the rag-sharepoint-sync service: writes plan only, in the browser.
  const [spWorkbookOpen, setSpWorkbookOpen] = useState(false);
  type ImportPayload = {
    rows: ParsedTemplateRow[];
    comments: { line: string; comment: string; entry_date: string; week_start: string }[];
    datesDetected: string[];
  };
  type ImportRequest = {
    source: "file" | "sharepoint";
    payload: ImportPayload;
  };
  const [importPreview, setImportPreview] = useState<
    {
      source: "file" | "sharepoint";
      payload: ImportPayload;
      fileName: string;
      rows: number;
      comments: number;
      lines: string[];
      linesIgnored: { name: string; reason: string }[];
      sheets: string[];
      dates: string[];
      outOfWeek: string[];
    } | null
  >(null);
  const [syncingSharePoint, setSyncingSharePoint] = useState(false);
  const [ragApiSettingsOpen, setRagApiSettingsOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFile = async (file: File) => {
    try {
      const parsed = await parseRagTemplateFile(file, lines);
      if (!parsed.rows.length && !parsed.comments.length) {
        toast.error("No RAG data found in that file. Use a sheet from ‘Download Excel’, the blank template, or the factory RAG workbook.");
        return;
      }
      const inWeek = new Set(weekDates.map((d) => format(d, "yyyy-MM-dd")));
      setImportPreview({
        source: "file",
        payload: {
          rows: parsed.rows,
          comments: parsed.comments,
          datesDetected: parsed.datesDetected,
        },
        fileName: file.name,
        rows: parsed.rows.length,
        comments: parsed.comments.length,
        lines: parsed.linesDetected,
        linesIgnored: parsed.linesIgnored,
        sheets: parsed.sheetsProcessed,
        dates: parsed.datesDetected,
        outOfWeek: parsed.datesDetected.filter((d) => !inWeek.has(d)),
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  /**
   * Pulls the same week straight from the factory's RAG workbooks on SharePoint,
   * through the reader service. Nothing is written until the preview is confirmed.
   */
  const handleSyncFromSharePoint = async () => {
    setSyncingSharePoint(true);
    try {
      const { data, error } = await invokeFunction<any>("rag-sharepoint-sync", {
        mode: "week",
        week_start: format(weekStart, "yyyy-MM-dd"),
      });
      const payload = (error as any)?.details ?? data;
      const kind = payload?.error;
      if (kind === "unreachable" || kind === "not_configured") {
        toast.error("The SharePoint reader is offline", {
          description:
            "Its address changed or the reader is not running. Open the service address settings, paste the new address and test the connection.",
          action: { label: "Open settings", onClick: () => setRagApiSettingsOpen(true) },
          duration: 10000,
        });
        return;
      }
      if (error) throw new Error(payload?.message || error.message || "Could not reach the SharePoint RAG service.");
      if (data?.error) throw new Error(data.message || data.error);


      const mapped = mapRagApiRecords((data?.records ?? []) as RagApiRecord[], lines);
      if (!mapped.rows.length && !mapped.comments.length) {
        toast.error("SharePoint has no RAG data for this week yet.");
        return;
      }
      const inWeek = new Set(weekDates.map((d) => format(d, "yyyy-MM-dd")));
      setImportPreview({
        source: "sharepoint",
        payload: {
          rows: mapped.rows,
          comments: mapped.comments,
          datesDetected: mapped.datesDetected,
        },
        fileName: mapped.files[0] ?? "SharePoint RAG workbook",
        rows: mapped.rows.length,
        comments: mapped.comments.length,
        lines: mapped.linesDetected,
        linesIgnored: mapped.linesIgnored,
        sheets: mapped.sheets,
        dates: mapped.datesDetected,
        outOfWeek: mapped.datesDetected.filter((d) => !inWeek.has(d)),
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSyncingSharePoint(false);
    }
  };

  

  

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );
  const weekStartStr = format(weekStart, "yyyy-MM-dd");
  const weekEndStr = format(addDays(weekStart, 6), "yyyy-MM-dd");
  // Read-only, and only for those who see the Smart Target (Q71, Q74).
  const smartMap = useRagSmartTargets(weekStartStr, weekEndStr, can("smarttarget.view"));
  // When each line last ran (BLOCO 154): a shift that closed early is compared with its hours open.
  const shiftRuns = useShiftRuns(weekStartStr, weekEndStr, can("smarttarget.view"));

  // Target ±1% adjuster: pick a date + shift, then bump/drop all its targets at once.
  const [bumpDate, setBumpDate] = useState<string>(weekStartStr);
  const [bumpShift, setBumpShift] = useState<Shift>("DAY");
  useEffect(() => { setBumpDate(weekStartStr); }, [weekStartStr]);

  const { data: lines = [], error: linesError } = useQuery({
    queryKey: ["rag-lines"],
    queryFn: async () => {
      const { data, error } = await supabase.from("lines").select("name,active").order("name");
      if (error) throw error;
      return ragBoardLines(data ?? []);
    },
  });

  const { data: entries = [], error: entriesError } = useQuery({
    queryKey: ["rag-week", weekStartStr],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rag_weekly_entries")
        .select("*")
        .gte("entry_date", weekStartStr)
        .lte("entry_date", weekEndStr);
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
  });

  const entryMap = useMemo(() => {
    const map = new Map<string, Entry>();
    for (const e of entries) map.set(`${e.entry_date}|${e.line}|${e.shift}`, e);
    return map;
  }, [entries]);

  // Realtime: when production_items actual/plan change, the trigger updates
  // rag_weekly_entries. Subscribe to both so line totals update live.
  useEffect(() => {
    const ch = supabase
      .channel(`rag-live-${weekStartStr}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rag_weekly_entries" }, () => {
        qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
        qc.invalidateQueries({ queryKey: ["rag-plan-history"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "production_items" }, () => {
        qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
        qc.invalidateQueries({ queryKey: ["rag-plan-history"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [weekStartStr, qc]);


  // Auto downtime per (date|line|shift) from maintenance orders + manual downtime.
  const padStartIso = new Date(weekStart.getTime() - 24 * 3600_000).toISOString();
  const padEndIso = addDays(weekStart, 8).toISOString();
  const { data: lineStops = [], error: lineStopsError } = useQuery({
    queryKey: ["rag-week-line-stops", weekStartStr],
    queryFn: async () => {
      // Downtime source: WO Request only. iTouching production_downtimes were
      // pulling in "No Planned Shift" and other stop codes that artificially
      // inflated downtime — excluded here so RAG reflects operator-reported stops.
      const [woRes, manRes] = await Promise.all([
        supabase.from("work_orders")
          .select("id, wo_number, status, machine, description, line_at_time, line_stopped_at, line_resumed_at, created_at, finished_at, closed_at, operator_id, intouch_stop_code, engineer_id")
          .not("line_stopped_at", "is", null)
          .gte("line_stopped_at", padStartIso)
          .lte("line_stopped_at", padEndIso),
        (supabase as any).from("downtime")
          .select("line, machine, reason, category, started_at, ended_at")
          .gte("started_at", padStartIso).lte("started_at", padEndIso),
      ]);
      if (woRes.error) throw woRes.error;
      if ((manRes as any).error) throw (manRes as any).error;

      // Team-activity exclusions (break / filling blender / brushing & cleaning)
      // are carved out of each WO stop before it becomes downtime.
      const woIds = ((woRes.data ?? []) as any[]).map((r) => r.id).filter(Boolean);
      const exclByWo: Record<string, ReturnType<typeof toExclusionIntervals>> = {};
      if (woIds.length) {
        const { data: exRows } = await (supabase as any)
          .from("wo_downtime_exclusions")
          .select("work_order_id, started_at, ended_at")
          .in("work_order_id", woIds);
        const grouped: Record<string, any[]> = {};
        for (const row of (exRows ?? []) as any[]) (grouped[row.work_order_id] ||= []).push(row);
        for (const [k, v] of Object.entries(grouped)) exclByWo[k] = toExclusionIntervals(v);
      }

      const wo: StopDetail[] = ((woRes.data ?? []) as any[]).flatMap((r) => {
        const mapped = mapWoToStop(r);
        const base = {
          line: mapped?.line ?? (r.line_at_time as string | null),
          start: (mapped?.start ?? r.line_stopped_at) as string,
          end: (mapped?.end ?? null) as string | null,
          source: "WO" as const,
          ref: r.wo_number as string | null,
          machine: r.machine as string | null,
          reason: r.description as string | null,
          status: r.status as string | null,
          kind: "WO Request",
          category: "WO Request",
        };
        const merged = exclByWo[r.id] ?? [];
        if (merged.length === 0) return [base];
        return splitRangeByExclusions(base.start, base.end, merged)
          .map((piece) => ({ ...base, start: piece.start, end: piece.end }));
      });


      // Map reason -> bucket. Rows returning `null` (e.g. "No Planned Shift")
      // are excluded from all downtime calculations.
      const mapRow = (r: any, source: "Manual" | "Prod"): StopDetail | null => {
        const bucket = bucketFromReason(r.reason, r.category);
        if (bucket === null) return null;
        return {
          line: r.line as string | null,
          start: r.started_at as string,
          end: r.ended_at as string | null,
          source,
          ref: null,
          machine: r.machine as string | null,
          reason: r.reason as string | null,
          kind: bucket,
          category: r.category ?? null,
        };
      };

      const man = ((manRes.data ?? []) as any[])
        .map((r) => mapRow(r, "Manual"))
        .filter((s): s is StopDetail => s !== null);

      return [...wo, ...man].filter((s) => s.line && s.start) as StopDetail[];

    },
  });

  // Items by week — drives scrap impact in popover + rounding mismatch detection.
  const weekStartIso = weekStartStr;
  const weekEndIso = format(addDays(weekStart, 6), "yyyy-MM-dd");
  const { data: weekItems = [] } = useQuery({
    queryKey: ["rag-week-items", weekStartStr],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("production_sessions")
        .select("session_date, line, shift, production_items(planned_qty, target_qty, scrap_qty, notes)")
        .gte("session_date", weekStartIso)
        .lte("session_date", weekEndIso);
      if (error) throw error;
      return (data ?? []) as Array<{
        session_date: string; line: string; shift: "DAY" | "NIGHT";
        production_items?: { planned_qty: number | null; target_qty: number | null; scrap_qty: number | null; notes: string | null }[];
      }>;
    },
  });

  const { cellScrapMap, cellItemTargetMap, cellSessionKeys } = useMemo(() => {
    const scrap = new Map<string, number>();
    const tgt = new Map<string, number>();
    // Que células tiveram turno a sério. Ver src/lib/ragManualDowntime.ts: é isto que
    // impede o total escrito à mão de aparecer numa noite que a linha não trabalhou.
    const worked = new Set<string>();
    for (const s of weekItems) {
      const k = `${s.session_date}|${s.line}|${s.shift}`;
      const items = s.production_items ?? [];
      scrap.set(k, items.reduce((a, i) => a + Number(i.scrap_qty ?? 0), 0));
      tgt.set(k, sumPlannedItemTargets(items));
      worked.add(k);
    }
    return { cellScrapMap: scrap, cellItemTargetMap: tgt, cellSessionKeys: worked };
  }, [weekItems]);

  // What became of each shift, for the Smart Target rows (Q77–Q78).
  const smartOutcome: OutcomeOf = useCallback(
    (date, line, shift, _plan, actual) =>
      shiftOutcome({
        date,
        shift,
        hasSession: cellSessionKeys.has(`${date}|${line}|${shift}`),
        logged: actual,
        run: shiftRuns.get(`${date}|${line}|${shift}`),
        nowMs: Date.now(),
      }),
    [cellSessionKeys, shiftRuns],
  );




  const { autoDtMap, autoDtBucketMap, autoDtBreakdown } = useMemo(() => {
    const byLine = new Map<string, StopDetail[]>();
    for (const s of lineStops) {
      const arr = byLine.get(s.line) ?? [];
      arr.push(s);
      byLine.set(s.line, arr);
    }
    const out = new Map<string, number>();
    // bucket -> (cellKey -> minutes)
    const buckets = new Map<string, Map<string, number>>();
    const breakdown = new Map<string, ClampedStop[]>();
    const now = Date.now();
    for (const line of lines) {
      const stops = byLine.get(line) ?? [];
      if (!stops.length) continue;
      // Cap open/ongoing stops at the END of the shift they started in, so a
      // single unresolved WO can't keep growing indefinitely and bleed into
      // later shifts/days. Keep the original `end=null` on the source object
      // for the "ongoing" label; only the effective end used for minutes is
      // bounded.
      const capEndFor = (s: StopDetail): string | null => {
        if (s.end) return s.end;
        const sMs = new Date(s.start).getTime();
        const cap = Math.min(now, londonShiftEndForInstant(sMs));
        return new Date(cap).toISOString();
      };
      const capped = stops.map((s) => ({ ...s, end: capEndFor(s) }));
      // Group stops by bucket once per line.
      const byBucket = new Map<string, StopDetail[]>();
      for (const s of capped) {
        const b = s.kind || "MAINT";
        const arr = byBucket.get(b) ?? [];
        arr.push(s);
        byBucket.set(b, arr);
      }
      for (const d of weekDates) {
        const ds = format(d, "yyyy-MM-dd");
        for (const shift of ["DAY", "NIGHT"] as Shift[]) {
          const [ws, we] = londonShiftWindow(ds, shift);
          const k = `${ds}|${line}|${shift}`;
          let cellTotal = 0;
          for (const [bucket, bStops] of byBucket.entries()) {
            const m = reconcileMinutes(bStops, ws, we);
            if (m > 0) {
              const map = buckets.get(bucket) ?? new Map<string, number>();
              map.set(k, m);
              buckets.set(bucket, map);
              cellTotal += m;
            }
          }
          if (cellTotal > 0) out.set(k, cellTotal);
          const clamped: ClampedStop[] = [];
          for (const s of stops) {
            const sMs = new Date(s.start).getTime();
            const effEndMs = s.end
              ? new Date(s.end).getTime()
              : Math.min(now, londonShiftEndForInstant(sMs));
            const cs = Math.max(sMs, ws);
            const ce = Math.min(effEndMs, we);
            if (ce > cs) {
              clamped.push({
                ...s,
                clampedStart: new Date(cs).toISOString(),
                clampedEnd: new Date(ce).toISOString(),
                minutes: Math.round((ce - cs) / 60_000),
                ongoing: !s.end,
              });
            }
          }
          if (clamped.length) {
            clamped.sort((a, b) => a.clampedStart.localeCompare(b.clampedStart));
            breakdown.set(k, clamped);
          }
        }
      }
    }
    return { autoDtMap: out, autoDtBucketMap: buckets, autoDtBreakdown: breakdown };
  }, [lineStops, lines, weekDates]);

  /* O detector de inconsistências saiu daqui.
     Uma ordem de manutenção que atravessa as 06:00 ou as 18:00 conta minutos em dois
     turnos, e isso é o comportamento certo — o aviso dizia-o em todas as semanas em que
     houvesse uma paragem à hora da rendição, que são quase todas. Um aviso que está
     sempre ligado deixa de ser lido, e este abria a página com um bloco âmbar por cima
     do relatório. Os minutos por ordem continuam no export e no detalhe da paragem,
     que é onde se confere um número que se desconfia. */


  const upsertMutation = useMutation({
    mutationFn: async (payload: Omit<Entry, "id">) => {
      const { error } = await supabase
        .from("rag_weekly_entries")
        .upsert(payload as never, { onConflict: "entry_date,line,shift" });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
      qc.invalidateQueries({ queryKey: ["rag-plan-history"] });
      toast.success("Saved");
      setEditing(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Adjust every target (plan_qty) for a chosen date + shift by ±1% in one click —
  // compounds ×1.01 / ×0.99, rounded, at least ±1, across all lines of that slot.
  const bumpMutation = useMutation({
    mutationFn: async ({ date, shift, dir }: { date: string; shift: Shift; dir: 1 | -1 }) => {
      const targets = entries.filter((e) => e.entry_date === date && e.shift === shift && Number(e.plan_qty) > 0);
      if (targets.length === 0) throw new Error("No targets for that date & shift");
      const rows = targets.map((e) => {
        const cur = Number(e.plan_qty) || 0;
        const next = dir > 0
          ? Math.max(cur + 1, Math.round(cur * 1.01))
          : Math.max(0, Math.min(cur - 1, Math.round(cur * 0.99)));
        return {
          entry_date: e.entry_date, line: e.line, shift: e.shift,
          plan_qty: next, actual_qty: e.actual_qty,
          upm_target: e.upm_target, upm_actual: e.upm_actual,
          downtime_min: e.downtime_min, notes: e.notes ?? null,
        };
      });
      const { error } = await supabase
        .from("rag_weekly_entries")
        .upsert(rows, { onConflict: "entry_date,line,shift" });
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n, vars) => {
      qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
      qc.invalidateQueries({ queryKey: ["rag-plan-history"] });
      toast.success(`${vars.dir > 0 ? "+" : "−"}1% applied to ${n} target${n === 1 ? "" : "s"}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Excel imports merge non-blank cells. SharePoint is authoritative for the
  // selected week, so its sync first removes stale rows and rebuilds the week
  // strictly from records whose API date falls between Monday and Sunday.
  const importTemplateMutation = useMutation({
    mutationFn: async ({ payload: parsed, source }: ImportRequest) => {
      if (!parsed.rows.length && !parsed.comments.length) {
        throw new Error(
          "No RAG data found. Use a sheet from ‘Download Excel’, the blank template, or the factory RAG workbook.",
        );
      }

      const isSharePoint = source === "sharepoint";
      const rowsForImport = isSharePoint
        ? parsed.rows.filter((row) => row.entry_date >= weekStartStr && row.entry_date <= weekEndStr)
        : parsed.rows;
      const dates = isSharePoint
        ? [weekStartStr, weekEndStr]
        : parsed.datesDetected;

      const existing = new Map<string, Entry>(entryMap);
      if (!isSharePoint && dates.length) {
        const { data: cur } = await supabase
          .from("rag_weekly_entries")
          .select("*")
          .gte("entry_date", dates[0])
          .lte("entry_date", dates[dates.length - 1]);
        for (const e of (cur ?? []) as Entry[]) {
          existing.set(`${e.entry_date}|${e.line}|${e.shift}`, e);
        }
      }

      // 1) Entries — only Excel merges blanks over stored values. SharePoint rows
      // are rebuilt after the selected week was cleared (hand-typed targets
      // excepted), so stale Sunday/WTD values cannot survive a new sync.
      const rows = rowsForImport.map((r) => {
        const prev = existing.get(`${r.entry_date}|${r.line}|${r.shift}`);
        const keep = (v: number | undefined, old: number | null | undefined) =>
          v !== undefined ? v : (isSharePoint ? 0 : (old ?? 0));
        // The last write wins (owner, 09/11/2026). A sync that brings a plan for this
        // cell replaces a hand-typed one; a sync with no plan for it leaves the
        // hand-typed target alone, because SharePoint did not say anything there.
        const keepManualPlan =
          isSharePoint &&
          prev?.plan_source === "manual" &&
          !(r.plan_qty !== undefined && r.plan_qty > 0);
        return {
          entry_date: r.entry_date,
          line: r.line,
          shift: r.shift,
          plan_qty: keepManualPlan ? Number(prev?.plan_qty ?? 0) : keep(r.plan_qty, prev?.plan_qty),
          actual_qty: keep(r.actual_qty, prev?.actual_qty),
          upm_target: keep(r.upm_target, prev?.upm_target),
          upm_actual: keep(r.upm_actual, prev?.upm_actual),
          downtime_min: keep(r.downtime_min, prev?.downtime_min),
          notes: prev?.notes ?? null,
          // Where the plan came from. A SharePoint row with no plan sends none, so the
          // database can give a running line its Smart Target (BLOCO 155); a plan from
          // SharePoint later replaces it.
          plan_source: keepManualPlan
            ? "manual"
            : r.plan_qty !== undefined && r.plan_qty > 0
              ? (isSharePoint ? "sharepoint" : "workbook")
              : (isSharePoint ? null : (prev?.plan_source ?? null)),
          // SharePoint is the master source: mark the row so the workbook's
          // Actual is kept as-is instead of being overwritten by floor logging.
          actual_source: isSharePoint ? "sharepoint" : "manual",
        };

      });

      // SharePoint is authoritative only for the lines it actually returned for
      // this week. Clearing is scoped to those lines (and only once we have
      // replacement rows) so hand-typed data for other lines survives.
      // A row whose target was typed by hand is never cleared: a day SharePoint does
      // not return keeps it, and a day it does return is updated in place (the plan
      // only if SharePoint has one), so the row keeps its id and its target history.
      if (isSharePoint && rows.length) {
        const syncedLines = Array.from(new Set(rows.map((r) => r.line)));
        const { error: deleteError } = await supabase
          .from("rag_weekly_entries")
          .delete()
          .gte("entry_date", weekStartStr)
          .lte("entry_date", weekEndStr)
          .in("line", syncedLines)
          .or("plan_source.is.null,plan_source.neq.manual");
        if (deleteError) throw deleteError;
      }


      const BATCH = 500;
      let count = 0;
      for (let i = 0; i < rows.length; i += BATCH) {
        const slice = rows.slice(i, i + BATCH);
        if (!slice.length) continue;
        const { error } = await supabase
          .from("rag_weekly_entries")
          .upsert(slice as never, { onConflict: "entry_date,line,shift" });
        if (error) throw error;
        count += slice.length;
      }

      // 2) Comments — kept against the day they were written for.
      let commentCount = 0;
      const commentRows = parsed.comments
        .filter((c) => c.comment.trim())
        .map((c) => ({
          line: c.line,
          entry_date: c.entry_date,
          week_start: c.week_start,
          comment: c.comment.trim(),
        }));
      if (commentRows.length) {
        const userId = (await supabase.auth.getUser()).data.user?.id ?? null;
        const now = new Date().toISOString();
        const withMeta = commentRows.map((c) => ({ ...c, updated_by: userId, updated_at: now }));
        const { error } = await (supabase as any)
          .from("rag_weekly_comments")
          .upsert(withMeta, { onConflict: "line,entry_date" });
        if (error) throw error;
        commentCount = withMeta.length;
      }

      return { count, commentCount };
    },

    onSuccess: ({ count, commentCount }) => {
      qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
      qc.invalidateQueries({ queryKey: ["rag-plan-history"] });
      qc.invalidateQueries({ queryKey: ["rag-comments", weekStartStr] });
      qc.invalidateQueries({ queryKey: ["rag-comments"] });
      toast.success(
        `${importPreview?.source === "sharepoint" ? "Synced" : "Imported"} ${count} cell${count === 1 ? "" : "s"}` +
          (commentCount ? ` and ${commentCount} comment${commentCount === 1 ? "" : "s"}` : ""),
      );
      setImportPreview(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const syncMutation = useMutation({
    mutationFn: async () => {
      // 1. Plan/Actual from production sessions
      const { data: sessions, error: sErr } = await supabase
        .from("production_sessions")
        .select("line, session_date, shift, production_items(planned_qty, actual_qty, target_qty, notes)")
        .gte("session_date", weekStartStr)
        .lte("session_date", weekEndStr);
      if (sErr) throw sErr;

      // 2. Downtime from work_orders + events
      const { data: linesRows } = await supabase.from("lines").select("id, name");
      const lineMap = new Map((linesRows ?? []).map((l: { id: string; name: string }) => [l.id, l.name]));
      const { data: events, error: eErr } = await supabase
        .from("downtime_events")
        .select("stopped_at, duration_minutes, work_orders(line_id)")
        .gte("stopped_at", `${weekStartStr}T00:00:00Z`)
        .lte("stopped_at", `${weekEndStr}T23:59:59Z`)
        .not("resumed_at", "is", null);
      if (eErr) throw eErr;

      const agg = new Map<string, { plan: number; actual: number; downtime: number }>();
      const bump = (k: string, patch: Partial<{ plan: number; actual: number; downtime: number }>) => {
        const ex = agg.get(k) ?? { plan: 0, actual: 0, downtime: 0 };
        agg.set(k, {
          plan: ex.plan + (patch.plan ?? 0),
          actual: ex.actual + (patch.actual ?? 0),
          downtime: ex.downtime + (patch.downtime ?? 0),
        });
      };

      for (const s of sessions ?? []) {
        const items = (s as { production_items?: { planned_qty: number; actual_qty: number; target_qty: number | null; notes: string | null }[] }).production_items ?? [];
        const plan = sumPlannedItemTargets(items);
        const actual = items.reduce((a, i) => a + Number(i.actual_qty ?? 0), 0);
        bump(`${s.session_date}|${s.line}|${s.shift}`, { plan, actual });
      }

      for (const ev of events ?? []) {
        const wo = (ev as { work_orders?: { line_id: string | null } | null }).work_orders;
        const lineName = wo?.line_id ? lineMap.get(wo.line_id) : null;
        if (!lineName) continue;
        // Same rule the session rows above already carry, instead of a second one
        // derived here. See src/lib/ragDowntimeBucket.ts.
        const { date: dateStr, shift } = ragDowntimeBucket(ev.stopped_at as string);
        bump(`${dateStr}|${lineName}|${shift}`, { downtime: Number(ev.duration_minutes ?? 0) });
      }

      const rows: Omit<Entry, "id">[] = [];
      for (const [key, v] of agg) {
        const [entry_date, line, shift] = key.split("|");
        const existing = entryMap.get(key);
        rows.push({
          entry_date,
          line,
          shift: shift as Shift,
          // O quadro e dono do plano; o Planner so semeia uma celula que ainda nao
          // tem plano nenhum. Ver src/lib/ragPlanOwnership.ts para porque a direccao
          // e esta, e nao a soma dos target_qty por cima do plan_qty.
          plan_qty: planAfterPlannerSync(v.plan, existing?.plan_qty),
          actual_qty: v.actual || existing?.actual_qty || 0,
          upm_target: existing?.upm_target ?? 0,
          upm_actual: existing?.upm_actual ?? 0,
          downtime_min: v.downtime || existing?.downtime_min || 0,
          notes: existing?.notes ?? null,
        });
      }
      if (!rows.length) return 0;
      const { error } = await supabase
        .from("rag_weekly_entries")
        .upsert(rows as never, { onConflict: "entry_date,line,shift" });
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
      qc.invalidateQueries({ queryKey: ["rag-plan-history"] });
      toast.success(`Synced ${n} cells from Planner & Downtime`);
    },
    onError: (e: Error) => toast.error(e.message),
  });



  const weekNumber = getISOWeek(weekStart);
  const monthAnchor = startOfMonth(weekStart);
  const monthWeeks = useMemo(() => {
    const first = startOfWeek(monthAnchor, { weekStartsOn: 1 });
    const last = endOfMonth(monthAnchor);
    const out: Date[] = [];
    let cur = first;
    while (cur <= last) { out.push(cur); cur = addWeeks(cur, 1); }
    return out;
  }, [monthAnchor]);

  const ragFetching = useIsFetching({ queryKey: ["rag-week", weekStartStr] });

  return (
    <DashboardLayout>
      {/* Sem padding próprio: o shell já dá `p-3 sm:p-4 md:p-6` a toda a área de
          conteúdo, e este ecrã somava-lhe outro tanto — 48 px de margem no desktop
          contra os 24 px de todos os outros. Era por isso que a RAG parecia encolhida
          ao lado das restantes. `space-y-6` é o degrau entre secções da escada. */}
      <div className="space-y-6">
        {/* O ecrã abria directamente no navegador de semanas, que é um controlo e não
            um título: dizia em que semana se está, nunca em que ecrã. Numa só linha,
            porque o que se vem cá ver é a grelha: o cabeçalho alto mais os dois andares
            da placa comiam metade de um portátil antes do primeiro número. */}
        <PageHeader
          dense
          module="Production"
          title="Weekly RAG"
          description="Red, amber and green by line, with the issues behind each rating."
          icon={<FileBarChart className="h-5 w-5" />}
          className="mb-0 border-b pb-3"
          actions={
            <>
                {/* As acções do ecrã — gerir linhas, saltar para uma linha, entrar e sair
                    ficheiros — vivem no cabeçalho, não na placa. A placa é a semana: as
                    setas, o mês, as chapas. Misturadas, faziam a fila cair para uma
                    segunda linha num portátil de 1440 e punham "Import / export" ao lado
                    de "Sync from system" a disputar o mesmo olhar.

                    O template e o import estão dentro do menu porque são dois passos de
                    um só trabalho: descarregar, preencher, devolver. O input fica montado
                    aqui porque é o item do menu que lhe dá o clique. */}
                {isAdmin && (
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportFile(f);
                      e.target.value = "";
                    }}
                  />
                )}
                {isAdmin && (
                  <Button size="sm" variant="outline" className="h-8" onClick={() => setManageLinesOpen(true)}>
                    <Settings2 className="h-3.5 w-3.5 mr-1" />Manage lines
                  </Button>
                )}
                <Select
                  onValueChange={(v) => {
                    const id = v === "__all__" ? "rag-line-all" : `rag-line-${v.replace(/\s+/g, "-")}`;
                    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  <SelectTrigger aria-label="Jump to line" className="h-8 w-[150px]">
                    <SelectValue placeholder="Jump to line" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover z-50">
                    {lines.map((l) => (
                      <SelectItem key={l} value={l}>{displayLineLabel(l)}</SelectItem>
                    ))}
                    <SelectItem value="__all__">All lines</SelectItem>
                  </SelectContent>
                </Select>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" className="h-8">
                      <Download className="h-3.5 w-3.5 mr-1" />Import / export
                      <ChevronDown className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="bg-popover z-50">
                    {isAdmin && (
                      <>
                        <DropdownMenuItem
                          onClick={() => downloadRagTemplate(weekStart, lines).catch((e) => toast.error(e.message))}
                        >
                          <Download className="h-4 w-4 mr-2" />Download template
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => importInputRef.current?.click()}>
                          <Upload className="h-4 w-4 mr-2" />Import Excel
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setRagApiSettingsOpen(true)}>
                          <Settings2 className="h-4 w-4 mr-2" />SharePoint service address
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />

                      </>
                    )}
                    {/* Reading the SharePoint workbook by hand. Gated by the same
                        permission as editing entries — opening the board must not
                        imply being able to overwrite the plan. */}
                    {canEditRagEntries && (
                      <>
                        <DropdownMenuItem onClick={() => setSpWorkbookOpen(true)}>
                          <FileSpreadsheet className="h-4 w-4 mr-2" />Import from SharePoint file
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    <DropdownMenuItem
                      onClick={async () => {
                        try {
                          const weekStartStrLocal = format(weekStart, "yyyy-MM-dd");
                          const { data: cRows } = await (supabase as any)
                            .from("rag_weekly_comments")
                            .select("line, comment")
                            .eq("week_start", weekStartStrLocal);
                          const cMap = new Map<string, string>();
                          for (const r of (cRows ?? []) as { line: string; comment: string }[]) cMap.set(r.line, r.comment ?? "");
                          await exportRagPdf({
                            weekStart,
                            lines,
                            entries,
                            autoDtBucketMap,
                            comments: cMap,
                            generatedBy: profile?.name || user?.email || "System",
                            smart: smartMap,
                            smartOutcome,
                          });
                        } catch (e) { toast.error((e as Error).message); }
                      }}
                    >
                      <FileText className="h-4 w-4 mr-2" />Download PDF
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={async () => {
                        try {
                          const weekStartStrLocal = format(weekStart, "yyyy-MM-dd");
                          const { data: cRows } = await (supabase as any)
                            .from("rag_weekly_comments")
                            .select("line, comment")
                            .eq("week_start", weekStartStrLocal);
                          const cMap = new Map<string, string>();
                          for (const r of (cRows ?? []) as { line: string; comment: string }[]) cMap.set(r.line, r.comment ?? "");
                          const fill: RagFill = {
                            get: (line, dateStr, shift) => {
                              const e = entryMap.get(`${dateStr}|${line}|${shift}`);
                              if (!e) return undefined;
                              return {
                                plan: e.plan_qty,
                                actual: e.actual_qty,
                                upmTarget: e.upm_target,
                                upmActual: e.upm_actual,
                                downtime: e.downtime_min,
                              };
                            },
                            comment: (line) => cMap.get(line),
                          };
                          await exportRagFilledTemplate(weekStart, lines, fill);
                        } catch (e) { toast.error((e as Error).message); }
                      }}
                    >
                      <FileSpreadsheet className="h-4 w-4 mr-2" />Download Excel <span className="ml-1 text-xs text-muted-foreground">(edit &amp; re-import)</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={async () => {
                        try {
                          const weekStartStrLocal = format(weekStart, "yyyy-MM-dd");
                          const { data: cRows } = await (supabase as any)
                            .from("rag_weekly_comments")
                            .select("line, comment")
                            .eq("week_start", weekStartStrLocal);
                          const cMap = new Map<string, string>();
                          for (const r of (cRows ?? []) as { line: string; comment: string }[]) cMap.set(r.line, r.comment ?? "");
                          exportRagExcel({
                            weekStart,
                            lines,
                            entries,
                            autoDtBucketMap,
                            comments: cMap,
                            generatedBy: profile?.name || user?.email || "System",
                            smart: smartMap,
                            smartOutcome,
                          });
                        } catch (e) { toast.error((e as Error).message); }
                      }}
                    >
                      <FileSpreadsheet className="h-4 w-4 mr-2" />Excel report <span className="ml-1 text-xs text-muted-foreground">(analytics)</span>
                    </DropdownMenuItem>

                  </DropdownMenuContent>
                </DropdownMenu>
            </>
          }
        />

        {/* A mesma placa de comando da Performance.
            Isto era um cartão com gradiente, sombra e um bordo azul de 4 px à esquerda
            — e é uma barra de ferramentas. O bordo esquerdo colorido é o mecanismo do
            `StatusRail`, que existe para dizer o ESTADO de uma coisa; gasto aqui, num
            controlo que não tem estado nenhum, deixa de significar o que significa nos
            cartões de linha. A placa fica nua, e a cor volta a ser dos números. */}
        <ControlPlate className="gap-y-0 p-0">
          <ControlRow className="items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
              {/* As setas e a semana são um só instrumento: numa régua fechada, com os
                  filetes entre elas, e não três controlos soltos com espaço à volta. */}
              <div className="flex h-8 items-center overflow-hidden rounded-md border">
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() => setWeekStart(addWeeks(weekStart, -1))}
                  className="flex h-8 w-8 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {/* O período é um controlo só.
                    Havia dois andares para escolher uma semana: setas e a data em cima;
                    o mês, um calendário e seis chapas de semana em baixo — quatro
                    maneiras de dizer a mesma coisa, e a barra ocupava mais ecrã do que a
                    primeira linha do relatório. A semana escrita é o botão: abre-se e lá
                    dentro está o mês inteiro, o calendário e as semanas dele.

                    A face de algarismos porque é uma medida do calendário e muda a cada
                    clique nas setas — com a face de texto os dígitos dançavam de largura
                    e o rótulo saltava debaixo do rato. */}
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      title="Choose a week"
                      className="flex h-8 items-center gap-1.5 whitespace-nowrap border-x px-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="font-display text-2xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                        Wk {weekNumber}
                      </span>
                      <span className="font-figure text-sm font-bold leading-none text-foreground">
                        {weekRangeLabel(weekStart)}
                      </span>
                      <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={weekStart}
                      onSelect={(d) => d && setWeekStart(startOfWeek(d, { weekStartsOn: 1 }))}
                      weekStartsOn={1}
                      showWeekNumber
                      initialFocus
                      className={cn("p-3 pointer-events-auto")}
                    />
                    {/* As semanas do mês, que antes eram uma régua na barra. Aqui não
                        disputam espaço com nada e continuam a um clique. */}
                    <div className="border-t p-2">
                      <div className="mb-1.5 px-1 font-display text-2xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                        Weeks in {format(monthAnchor, "MMMM yyyy")}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {monthWeeks.map((w) => {
                          const active = format(w, "yyyy-MM-dd") === weekStartStr;
                          return (
                            <button
                              key={w.toISOString()}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setWeekStart(w)}
                              className={cn(
                                "rounded px-2 py-1 font-figure text-2xs font-bold whitespace-nowrap transition-colors",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                active
                                  ? "bg-primary text-primary-foreground"
                                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
                              )}
                            >
                              W{getISOWeek(w)} · {format(w, "dd/MM")}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
                <button
                  type="button"
                  aria-label="Next week"
                  onClick={() => setWeekStart(addWeeks(weekStart, 1))}
                  className="flex h-8 w-8 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              {/* `min-w-0`: sem ele o grupo não encolhe abaixo da largura de uma linha só, e a
                  320 px o "This week" e o +1% ficavam cortados na margem em vez de descer. */}
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                {/* The truth is whether the reader answered, not whether the screen
                    finished its own refetch. A green badge over a dead tunnel is how
                    the plan figures drifted from the workbook unnoticed. */}
                <RagSyncHealthBadge
                  isBusy={
                    ragFetching > 0 ||
                    upsertMutation.isPending ||
                    importTemplateMutation.isPending ||
                    syncMutation.isPending
                  }
                  isAdmin={isAdmin}
                  onOpenSettings={() => setRagApiSettingsOpen(true)}
                  onOpenManualImport={canEditRagEntries ? () => setSpWorkbookOpen(true) : undefined}
                />

                <Button size="sm" variant="outline" className="h-8" onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}>This week</Button>
                <Button size="sm" variant="default" className="h-8" onClick={() => void handleSyncFromSharePoint()} disabled={syncingSharePoint}>
                  <CloudDownload className={`h-3.5 w-3.5 mr-1 ${syncingSharePoint ? "animate-pulse" : ""}`} />
                  {syncingSharePoint ? "Reading SharePoint…" : "Sync from SharePoint"}
                </Button>
                {canEditRagEntries && (
                  <div className="flex min-h-8 flex-wrap items-center gap-1 rounded-md border bg-muted/30 px-1.5 py-0.5">
                    {/* `break-normal`: o `overflow-wrap: anywhere` global parte palavras a
                        meio quando a caixa aperta, e num telemóvel esta chapa lia-se
                        "TARGE / T". Um rótulo de seis letras nunca se parte. */}
                    <span className="whitespace-nowrap break-normal pl-1 font-display text-2xs font-bold uppercase tracking-[0.1em] text-muted-foreground">Target</span>
                    <Select value={bumpDate} onValueChange={setBumpDate}>
                      <SelectTrigger aria-label="Target date" className="h-7 w-[110px] text-xs"><SelectValue placeholder="Date" /></SelectTrigger>
                      <SelectContent>
                        {weekDates.map((d) => {
                          const ds = format(d, "yyyy-MM-dd");
                          return <SelectItem key={ds} value={ds}>{format(d, "EEE dd/MM")}</SelectItem>;
                        })}
                      </SelectContent>
                    </Select>
                    <Select value={bumpShift} onValueChange={(v) => setBumpShift(v as Shift)}>
                      <SelectTrigger aria-label="Target shift" className="h-7 w-[78px] text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DAY">Day</SelectItem>
                        <SelectItem value="NIGHT">Night</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline" size="sm" className="h-7 px-2 font-figure text-xs font-bold"
                      disabled={bumpMutation.isPending}
                      onClick={() => bumpMutation.mutate({ date: bumpDate, shift: bumpShift, dir: -1 })}
                      title="Decrease targets for this date & shift by 1%"
                      aria-label="Decrease targets for this date and shift by 1%"
                    >−1%</Button>
                    <Button
                      variant="outline" size="sm" className="h-7 px-2 font-figure text-xs font-bold"
                      disabled={bumpMutation.isPending}
                      onClick={() => bumpMutation.mutate({ date: bumpDate, shift: bumpShift, dir: 1 })}
                      title="Increase targets for this date & shift by 1%"
                      aria-label="Increase targets for this date and shift by 1%"
                    >+1%</Button>
                  </div>
                )}
              </div>
          </ControlRow>
        </ControlPlate>

        {/* A failed read leaves every cell at "—", which on this board means "nothing
            recorded". Say it failed, so an empty week and a broken one never look alike. */}
        {(linesError || entriesError || lineStopsError) && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive-strong">
            <span>
              Could not load {[linesError && "the lines", entriesError && "the plan and actuals", lineStopsError && "the downtime"].filter(Boolean).join(", ")}.
              The figures below are incomplete.
            </span>
            <Button
              size="sm" variant="outline"
              onClick={() => {
                qc.invalidateQueries({ queryKey: ["rag-lines"] });
                qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
                qc.invalidateQueries({ queryKey: ["rag-week-line-stops", weekStartStr] });
              }}
            >Retry</Button>
          </div>
        )}

        <DayNightTotalSummary
          lines={lines}
          weekDates={weekDates}
          entryMap={entryMap}
          autoDtMap={autoDtMap}
          autoDtBucketMap={autoDtBucketMap}
          autoDtBreakdown={autoDtBreakdown}
          cellScrapMap={cellScrapMap}
          cellItemTargetMap={cellItemTargetMap}
          cellSessionKeys={cellSessionKeys}
          smartMap={smartMap}
          smartOutcome={smartOutcome}
          isAdmin={isAdmin}
          canEditEntries={canEditRagEntries}
          canComment={canComment}
          weekStartStr={weekStartStr}
          isPhone={isPhone}
          mobileDay={mobileDay}
          onPickMobileDay={pickMobileDay}
          onStepDay={stepDay}
          onSave={(payload) => upsertMutation.mutate(payload)}
          onOpenFull={(date, line, shift) => {
            const e = entryMap.get(`${date}|${line}|${shift}`);
            setEditing({ date, line, shift, entry: e });
          }}
        />











        {entries.some((e) => e.notes) && (
          <Card>
            <CardHeader><CardTitle>Notes</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {entries.filter((e) => e.notes).map((e) => (
                <div key={e.id} className="border-l-2 border-primary/40 pl-3">
                  <div className="text-xs text-muted-foreground">
                    {e.entry_date} · {e.line} · {e.shift}
                  </div>
                  <div>{e.notes}</div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      {editing && (
        <EditDialog
          key={`${editing.date}-${editing.line}-${editing.shift}`}
          editing={editing}
          onClose={() => setEditing(null)}
          onSave={(payload) => upsertMutation.mutate(payload)}
          saving={upsertMutation.isPending}
        />
      )}

      <ManageLinesDialog open={manageLinesOpen} onOpenChange={setManageLinesOpen} />

      <RagApiAddressDialog open={ragApiSettingsOpen} onOpenChange={setRagApiSettingsOpen} />

      <SharePointWorkbookImportDialog
        open={spWorkbookOpen}
        onOpenChange={setSpWorkbookOpen}
        lineLabel={displayLineLabel}
        onImported={() => qc.invalidateQueries({ queryKey: ["rag-week", weekStartStr] })}
      />

      <Dialog open={!!importPreview} onOpenChange={(o) => { if (!o) setImportPreview(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {importPreview?.source === "sharepoint"
                ? <><CloudDownload className="h-4 w-4" /> Sync RAG from SharePoint</>
                : <><Upload className="h-4 w-4" /> Import RAG Excel</>}
            </DialogTitle>
          </DialogHeader>
          {importPreview && (
            <div className="space-y-2 text-sm">

              <p className="font-medium break-all">{importPreview.fileName}</p>
              <p>
                This will import <b>{importPreview.rows}</b> cell{importPreview.rows === 1 ? "" : "s"}
                {importPreview.comments > 0 && (
                  <> and <b>{importPreview.comments}</b> comment{importPreview.comments === 1 ? "" : "s"}</>
                )}{" "}
                across <b>{importPreview.lines.length}</b> line{importPreview.lines.length === 1 ? "" : "s"}
                {importPreview.dates.length > 0 && (
                  <>
                    , covering{" "}
                    <b>
                      {formatIsoDay(importPreview.dates[0])} –{" "}
                      {formatIsoDay(importPreview.dates[importPreview.dates.length - 1], true)}
                    </b>
                  </>
                )}
                .
              </p>
              {importPreview.sheets.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Read from {importPreview.sheets.length === 1 ? "sheet" : "sheets"}{" "}
                  {importPreview.sheets.join(", ")}.
                </p>
              )}

              {/* The parser knows what it could not use. Saying nothing here is how an
                  import silently drops a whole line or a whole week. */}
              {importPreview.linesIgnored.length > 0 && (
                <div className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="space-y-1">
                    <p className="font-medium">
                      {importPreview.linesIgnored.length} line
                      {importPreview.linesIgnored.length === 1 ? "" : "s"} in the file will not be imported:
                    </p>
                    <ul className="list-disc pl-4">
                      {importPreview.linesIgnored.map((l) => (
                        <li key={l.name}>
                          <b className="break-all">{l.name}</b> — {l.reason}
                        </li>
                      ))}
                    </ul>
                    <p className="text-muted-foreground">
                      Fix it in <b>Manage lines</b>, so the name matches the sheet exactly.
                    </p>
                  </div>
                </div>
              )}

              {importPreview.outOfWeek.length > 0 && (
                <div className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="space-y-1">
                    <p className="font-medium">
                      {importPreview.outOfWeek.length} day
                      {importPreview.outOfWeek.length === 1 ? "" : "s"} fall outside the week on screen
                      ({format(weekStart, "dd MMM")} – {format(addDays(weekStart, 6), "dd MMM yyyy")}).
                    </p>
                    <p>
                      {importPreview.outOfWeek.slice(0, 8).map((d) => formatIsoDay(d)).join(", ")}
                      {importPreview.outOfWeek.length > 8 && ` +${importPreview.outOfWeek.length - 8} more`}
                    </p>
                    <p className="text-muted-foreground">
                      They are imported as well — the week you are looking at does not limit what the file
                      writes. Change the week to see them.
                    </p>
                  </div>
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                {importPreview.source === "sharepoint"
                  ? "The selected week is replaced with records matched strictly by the API date. Missing values clear stale data."
                  : "Existing values for those cells are overwritten; blank values are ignored."}
                Auto-calculated cells (Total, Variance %, Week Total) are not imported.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportPreview(null)} disabled={importTemplateMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => importPreview && importTemplateMutation.mutate({
                source: importPreview.source,
                payload: importPreview.payload,
              })}
              disabled={importTemplateMutation.isPending}
            >
              {importTemplateMutation.isPending
                ? "Importing…"
                : importPreview?.source === "sharepoint" ? "Sync" : "Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

function InlineCell({
  entry, date, line, shift, onSave, onOpenFull,
}: {
  entry?: Entry;
  date: string;
  line: string;
  shift: Shift;
  onSave: (payload: Omit<Entry, "id">) => void;
  onOpenFull: () => void;
}) {
  const [plan, setPlan] = useState<string>(entry?.plan_qty?.toString() ?? "");
  const [actual, setActual] = useState<string>(entry?.actual_qty?.toString() ?? "");
  const [dt, setDt] = useState<string>(entry?.downtime_min?.toString() ?? "");
  const focusedRef = useRef<"plan" | "actual" | "dt" | null>(null);

  useEffect(() => {
    // Skip the field currently being edited so realtime refetch doesn't blur/overwrite the user's typing.
    if (focusedRef.current !== "plan") setPlan(entry?.plan_qty?.toString() ?? "");
    if (focusedRef.current !== "actual") setActual(entry?.actual_qty?.toString() ?? "");
    if (focusedRef.current !== "dt") setDt(entry?.downtime_min?.toString() ?? "");
  }, [entry?.id, entry?.plan_qty, entry?.actual_qty, entry?.downtime_min]);

  const commit = (next: { plan?: string; actual?: string; dt?: string }) => {
    const p = Number(next.plan ?? plan) || 0;
    // Sent for shape only; the database overwrites it from the floor's own logging.
    const a = Number(next.actual ?? actual) || 0;
    const d = Number(next.dt ?? dt) || 0;
    if (
      p === (entry?.plan_qty ?? 0) &&
      a === (entry?.actual_qty ?? 0) &&
      d === (entry?.downtime_min ?? 0)
    ) return;
    onSave({
      entry_date: date,
      line,
      shift,
      plan_qty: p,
      actual_qty: a,
      upm_target: entry?.upm_target ?? 0,
      upm_actual: entry?.upm_actual ?? 0,
      downtime_min: d,
      notes: entry?.notes ?? null,
    });
  };

  const inputCls = "h-6 w-14 px-1 text-center text-2xs bg-background/60 border rounded";

  return (
    <div className="flex flex-col items-center gap-0.5">
      {/* Actual is not typed here. It is the sum of what operators logged for this
          line and shift, and the database derives it on write — a value sent from
          this screen is discarded. Two thirds of the output on file (534,624 units
          across 120 rows) exists only in RAG and was never logged on the floor;
          that is the gap this closes going forward. Read-only so the number and its
          source can never disagree. */}
      <div
        className={`${inputCls} flex items-center justify-center font-semibold tabular-nums bg-muted/60 cursor-default`}
        title="Comes from what the operator logged on My Production — not editable here"
        aria-label="Actual, from operator logging"
      >
        {actual === "" ? "—" : Number(actual).toLocaleString("en-GB")}
      </div>
      <input
        className={`${inputCls} opacity-80`}
        type="number"
        value={plan}
        placeholder="Plan"
        onFocus={() => { focusedRef.current = "plan"; }}
        onChange={(e) => setPlan(e.target.value)}
        onBlur={() => { focusedRef.current = null; commit({ plan }); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      />
      <input
        className={`${inputCls} text-destructive-strong`}
        type="number"
        value={dt}
        placeholder="DT"
        onFocus={() => { focusedRef.current = "dt"; }}
        onChange={(e) => setDt(e.target.value)}
        onBlur={() => { focusedRef.current = null; commit({ dt }); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      />

      <button
        type="button"
        onClick={onOpenFull}
        className="text-2xs text-muted-foreground hover:text-foreground underline"
      >
        more…
      </button>
    </div>
  );
}

function EditDialog({
  editing, onClose, onSave, saving,
}: {
  editing: { date: string; line: string; shift: Shift; entry?: Entry };
  onClose: () => void;
  onSave: (e: Omit<Entry, "id">) => void;
  saving: boolean;
}) {
  const [plan, setPlan] = useState(editing.entry?.plan_qty ?? 0);
  const [actual] = useState(editing.entry?.actual_qty ?? 0);
  const [upmT, setUpmT] = useState(editing.entry?.upm_target ?? 0);
  const [upmA, setUpmA] = useState(editing.entry?.upm_actual ?? 0);
  const [dt, setDt] = useState(editing.entry?.downtime_min ?? 0);
  const [shift, setShift] = useState<Shift>(editing.shift);
  const [notes, setNotes] = useState(editing.entry?.notes ?? "");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing.line} · {editing.date}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label>Shift</Label>
            <Select value={shift} onValueChange={(v) => setShift(v as Shift)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DAY">Day</SelectItem>
                <SelectItem value="NIGHT">Night</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Plan</Label><Input type="number" inputMode="numeric" value={plan} onChange={(e) => setPlan(Number(e.target.value))} /></div>
            <div>
              <Label>Actual <span className="text-xs text-muted-foreground">(from My Production)</span></Label>
              {/* Not editable: the database derives this from what operators logged for
                  this line and shift, so anything typed here would be discarded on save. */}
              <div
                className="flex h-10 items-center rounded-md border border-input bg-muted/60 px-3 text-sm font-semibold tabular-nums"
                title="Comes from what the operator logged on My Production — not editable here"
              >
                {actual ? actual.toLocaleString("en-GB") : "—"}
              </div>
            </div>
            <div><Label>UPM Target</Label><Input type="number" inputMode="decimal" value={upmT} onChange={(e) => setUpmT(Number(e.target.value))} /></div>
            <div><Label>UPM Actual</Label><Input type="number" inputMode="decimal" value={upmA} onChange={(e) => setUpmA(Number(e.target.value))} /></div>
            <div className="col-span-2"><Label>Downtime (min)</Label><Input type="number" inputMode="numeric" value={dt} onChange={(e) => setDt(Number(e.target.value))} /></div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
          {plan > 0 && (
            <div className="text-sm text-muted-foreground">
              Variance: <span className="font-medium">{((actual / plan) * 100).toFixed(1)}%</span>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={saving}
            onClick={() => onSave({
              entry_date: editing.date,
              line: editing.line,
              shift,
              plan_qty: plan,
              actual_qty: actual,
              upm_target: upmT,
              upm_actual: upmA,
              downtime_min: dt,
              notes: notes || null,
            })}
          >{saving ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────
// Day / Night / Total summary table (mirrors leadership layout)
// Columns: per weekday × {Day | Night | Total}
// Rows per line: Plan / Actual / Variance % / UPM / Downtime (h:mm)
// Plus a grand-total "All Lines" block at the bottom.
// ─────────────────────────────────────────────────────────────
function DayNightTotalSummary({
  lines,
  weekDates,
  entryMap,
  autoDtMap,
  autoDtBucketMap,
  autoDtBreakdown,
  cellScrapMap,
  cellItemTargetMap,
  cellSessionKeys,
  smartMap,
  smartOutcome,
  isAdmin = false,
  canEditEntries = false,
  canComment = false,
  weekStartStr,
  isPhone = false,
  mobileDay = WEEK,
  onPickMobileDay,
  onStepDay,
  onSave,
  onOpenFull,
}: {
  lines: string[];
  weekDates: Date[];
  entryMap: Map<string, Entry>;
  autoDtMap?: Map<string, number>;
  autoDtBucketMap?: Map<string, Map<string, number>>;
  autoDtBreakdown?: Map<string, ClampedStop[]>;
  cellScrapMap?: Map<string, number>;
  cellItemTargetMap?: Map<string, number>;
  cellSessionKeys?: Set<string>;
  smartMap?: RagSmartMap;
  smartOutcome?: OutcomeOf;
  isAdmin?: boolean;
  canEditEntries?: boolean;
  canComment?: boolean;
  weekStartStr?: string;
  isPhone?: boolean;
  mobileDay?: MobileDay;
  onPickMobileDay?: (day: MobileDay) => void;
  onStepDay?: (dir: -1 | 1) => void;
  onSave?: (payload: Omit<Entry, "id">) => void;
  onOpenFull?: (date: string, line: string, shift: Shift) => void;
}) {


  const qcExcl = useQueryClient();
  const fromDate = weekDates.length ? format(weekDates[0], "yyyy-MM-dd") : null;
  const toDate = weekDates.length ? format(weekDates[weekDates.length - 1], "yyyy-MM-dd") : null;

  const COLLAPSE_KEY = "rag-weekly-collapsed-lines";
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(COLLAPSE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsed)); } catch { /* noop */ }
  }, [collapsed]);
  const toggleCollapsed = (label: string) =>
    setCollapsed((prev) => ({ ...prev, [label]: !prev[label] }));
  const allLabels = [...lines, "All Lines"];
  const allCollapsed = allLabels.every((l) => collapsed[l]);
  const setAll = (val: boolean) => {
    const next: Record<string, boolean> = {};
    allLabels.forEach((l) => { next[l] = val; });
    setCollapsed(next);
  };

  const { data: exclusionRows = [] } = useQuery({
    queryKey: ["rag-exclusions", fromDate, toDate],
    enabled: !!fromDate && !!toDate,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rag_week_exclusions")
        .select("entry_date,line,shift")
        .gte("entry_date", fromDate!)
        .lte("entry_date", toDate!);
      if (error) throw error;
      return (data ?? []) as { entry_date: string; line: string; shift: "DAY" | "NIGHT" | "ALL" }[];
    },
  });

  // Comments per line per day for the week
  const { data: commentRows = [] } = useQuery({
    queryKey: ["rag-comments", fromDate, toDate],
    enabled: !!fromDate && !!toDate,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("rag_weekly_comments")
        .select("line, comment, entry_date")
        .gte("entry_date", fromDate!)
        .lte("entry_date", toDate!);
      if (error) throw error;
      return (data ?? []) as { line: string; comment: string; entry_date: string }[];
    },
  });
  const commentMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of commentRows) m.set(`${r.line}|${r.entry_date}`, r.comment ?? "");
    return m;
  }, [commentRows]);

  // One query for the whole week, shared by all 7 × n boxes through the query cache.
  const { byLineDay: issueMap } = useDailyIssueSummary(
    format(weekDates[0], "yyyy-MM-dd"),
    format(weekDates[weekDates.length - 1], "yyyy-MM-dd"),
  );

  useEffect(() => {
    if (!weekStartStr) return;
    const ch = supabase
      .channel(`rag-comments-${weekStartStr}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rag_weekly_comments" }, () => {
        qcExcl.invalidateQueries({ queryKey: ["rag-comments", weekStartStr] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [weekStartStr, qcExcl]);

  useEffect(() => {
    if (!fromDate || !toDate) return;
    const ch = supabase
      .channel(`rag-exclusions-${fromDate}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rag_week_exclusions" }, () => {
        qcExcl.invalidateQueries({ queryKey: ["rag-exclusions", fromDate, toDate] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [fromDate, toDate, qcExcl]);

  const excludedDates = useMemo(() => {
    const s = new Set<string>();
    for (const r of exclusionRows) {
      s.add(r.shift === "ALL" ? `${r.line}|${r.entry_date}` : `${r.line}|${r.entry_date}|${r.shift}`);
    }
    return s;
  }, [exclusionRows]);

  const toggleExclusion = async (line: string, ds: string, shift: "DAY" | "NIGHT" | "ALL") => {
    const exists = exclusionRows.some(r => r.line === line && r.entry_date === ds && r.shift === shift);
    if (exists) {
      const { error } = await supabase.from("rag_week_exclusions").delete()
        .eq("line", line).eq("entry_date", ds).eq("shift", shift);
      if (error) { toast.error(error.message); return; }
    } else {
      const { error } = await supabase.from("rag_week_exclusions")
        .insert({ line, entry_date: ds, shift });
      if (error) { toast.error(error.message); return; }
    }
    qcExcl.invalidateQueries({ queryKey: ["rag-exclusions", fromDate, toDate] });
  };
  const toggleDate = (label: string, ds: string) => toggleExclusion(label, ds, "ALL");
  const toggleShift = (label: string, ds: string, shift: Shift) => toggleExclusion(label, ds, shift);
  const isDateExcluded = (label: string, ds: string) => excludedDates.has(`${label}|${ds}`);
  const isShiftExcluded = (label: string, ds: string, shift: Shift) =>
    excludedDates.has(`${label}|${ds}`) || excludedDates.has(`${label}|${ds}|${shift}`);

  // All non-empty bucket names found anywhere in the auto map.
  // IMPORTANT: hook must run on every render — keep it ABOVE any early return.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const allBucketNames = useMemo(() => {
    return Array.from(autoDtBucketMap?.keys() ?? []);
  }, [autoDtBucketMap]);

  // Target history for the whole week in ONE request, keyed by entry id. The board
  // draws 100–200 Plan cells; a request per cell (or per popover) would crawl.
  const weekEntryIds = useMemo(
    () => Array.from(entryMap.values()).map((e) => e.id).filter(Boolean),
    [entryMap],
  );
  const { byEntry: planHistoryByEntry } = useRagPlanHistory(weekEntryIds);

  // O bloco de cada linha tem de ser o MESMO componente de um render para o outro.
  // Era uma função nova a cada render do resumo, e o React desmontava e voltava a
  // montar todos os blocos sempre que chegava uma resposta — as notas, as exclusões,
  // o histórico do plano, ou a troca de dia no telemóvel. O Plan que se estava a
  // escrever desaparecia a meio, e a grelha voltava ao início da rolagem. O
  // componente estável lê o corpo mais recente por uma ref, e assim os estados lá
  // dentro (campos, rolagem, popovers) sobrevivem a um render novo.
  type BlockProps = { label: string; lineFilter: string[] };
  const blockBody = useRef<(p: BlockProps) => JSX.Element>();
  const Block = useMemo(() => {
    const StableBlock = (p: BlockProps) => blockBody.current!(p);
    return StableBlock;
  }, []);

  if (!lines.length) return null;

  // Os dias que têm alguma coisa: um plano, um actual ou uma nota em qualquer linha.
  const nowIsoSummary = getCurrentFactoryShift().sessionDate;
  const daysWithData = new Set<string>();
  for (const e of entryMap.values()) {
    if ((Number(e.plan_qty) || 0) > 0 || (Number(e.actual_qty) || 0) > 0) daysWithData.add(e.entry_date);
  }
  for (const r of commentRows) if ((r.comment ?? "").trim()) daysWithData.add(r.entry_date);

  const fmtHm = (min: number) => {
    if (!min || min <= 0) return "—";
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return `${h}:${m.toString().padStart(2, "0")}`;
  };
  const pct = (a: number, p: number) => {
    const plan = Number(p) || 0;
    const actual = Number(a) || 0;
    if (plan <= 0 && actual <= 0) return "—";
    if (plan <= 0 && actual > 0) return "N/A";
    if (plan > 0 && actual <= 0) return "-100%";
    return `${Math.round(((actual - plan) / plan) * 100)}%`;
  };
  const pctClass = (a: number, p: number) => {
    const plan = Number(p) || 0;
    const actual = Number(a) || 0;
    if (plan <= 0) return "text-muted-foreground";
    if (actual <= 0) return "bg-destructive/10 text-destructive-strong font-semibold rounded px-1.5";
    if (actual >= plan) return "bg-success/15 text-success-strong font-semibold rounded px-1.5";
    const r = (actual / plan) * 100;
    if (r >= 90) return "bg-warning/15 text-warning-strong font-semibold rounded px-1.5";
    return "bg-destructive/10 text-destructive-strong font-semibold rounded px-1.5";
  };

  type Cell = {
    plan: number;
    /** The plan of the shifts that have started. A shift still to come has a plan and,
     *  rightly, nothing made yet; measured against it, Tuesday read -100% on Monday
     *  night and the week's badge sank under a plan nobody could have met yet. */
    planDue: number;
    actual: number;
    dt: number;
    dtBuckets: Record<string, number>;
    upm: number;
    smart: SmartTally;
  };
  const empty: Cell = { plan: 0, planDue: 0, actual: 0, dt: 0, dtBuckets: {}, upm: 0, smart: NO_SMART };


  const getCell = (dateStr: string, line: string, shift: Shift): Cell => {
    const key = `${dateStr}|${line}|${shift}`;
    const e = entryMap.get(key);
    const dtBuckets: Record<string, number> = {};
    let auto = 0;
    for (const bucket of allBucketNames) {
      const m = autoDtBucketMap?.get(bucket)?.get(key) ?? 0;
      if (m > 0) {
        dtBuckets[bucket] = m;
        auto += m;
      }
    }
    // Sem downtime automático nenhum, entra o total escrito à mão — mas só se a linha
    // tiver trabalhado o turno. Um turno que não correu não tem paragens para contar,
    // e era daí que vinham 1:30 de "Maint Downtime (iTouching)" na noite de domingo da
    // Line 4, numa coluna sem plano, sem actual e sem sessão. Ver src/lib/ragManualDowntime.ts.
    const manual = manualDowntimeFallbackMinutes({
      manualMinutes: Number(e?.downtime_min) || 0,
      autoMinutes: auto,
      hasSession: cellSessionKeys?.has(key) ?? false,
      planQty: Number(e?.plan_qty) || 0,
      actualQty: Number(e?.actual_qty) || 0,
    });
    if (manual > 0) {
      dtBuckets["MAINT"] = manual;
      auto = manual;
    }
    if (!e) return { ...empty, dt: auto, dtBuckets, smart: smartOutcome ? smartTally(smartMap, dateStr, line, shift, 0, 0, smartOutcome(dateStr, line, shift, 0, 0)) : NO_SMART };
    const plan = Number(e.plan_qty) || 0;
    const actual = Number(e.actual_qty) || 0;
    const outcome = smartOutcome?.(dateStr, line, shift, plan, actual);
    return {
      plan,
      planDue: outcome?.kind === "upcoming" ? 0 : plan,
      actual,
      dt: auto,
      dtBuckets,
      upm: Number(e.upm_actual) || 0,
      smart: outcome ? smartTally(smartMap, dateStr, line, shift, plan, actual, outcome) : NO_SMART,
    };
  };

  const sumCells = (cells: Cell[]): Cell => {
    const upms = cells.map((c) => c.upm).filter((v) => v > 0);
    const dtBuckets: Record<string, number> = {};
    for (const c of cells) {
      for (const [b, m] of Object.entries(c.dtBuckets)) {
        dtBuckets[b] = (dtBuckets[b] ?? 0) + m;
      }
    }
    return {
      plan: cells.reduce((s, c) => s + c.plan, 0),
      planDue: cells.reduce((s, c) => s + c.planDue, 0),
      actual: cells.reduce((s, c) => s + c.actual, 0),
      dt: cells.reduce((s, c) => s + c.dt, 0),
      dtBuckets,
      upm: upms.length ? upms.reduce((s, v) => s + v, 0) / upms.length : 0,
      smart: addTallies(cells.map((c) => c.smart)),
    };
  };

  // No telemóvel a grelha desenha um dia (Day / Night / Total) ou só o total da
  // semana. As contas não mudam: o total da semana continua a somar os sete dias e
  // as linhas de downtime continuam a ser as que a semana tem, para que a grelha não
  // mude de forma ao passar de um dia para o outro.
  const shownDays = weekDates
    .map((d, i) => ({ d, i }))
    .filter(({ i }) => !isPhone || (mobileDay !== WEEK && i === mobileDay));
  const showWeekCols = !isPhone || mobileDay === WEEK;

  const BlockBody = ({ label, lineFilter }: BlockProps) => {
    const scrollRef = useRef<HTMLDivElement>(null);
    const scroll = (dx: number) => scrollRef.current?.scrollBy({ left: dx, behavior: "smooth" });
    const [showLeft, setShowLeft] = useState(false);
    const [showRight, setShowRight] = useState(false);
    const updateScroll = () => {
      const el = scrollRef.current;
      if (!el) return;
      const canScroll = el.scrollWidth > el.clientWidth + 1;
      setShowLeft(canScroll && el.scrollLeft > 0);
      setShowRight(canScroll && el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    useEffect(() => {
      updateScroll();
      const onResize = () => updateScroll();
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }, []);

    const buildCol = (dateStr: string, shift: Shift | "TOTAL"): Cell => {
      if (shift === "TOTAL") {
        return sumCells(lineFilter.flatMap((l) => [getCell(dateStr, l, "DAY"), getCell(dateStr, l, "NIGHT")]));
      }
      return sumCells(lineFilter.map((l) => getCell(dateStr, l, shift)));
    };

    const weekTotal = (shift: Shift | "TOTAL"): Cell => {
      const cells: Cell[] = [];
      for (const d of weekDates) {
        const ds = format(d, "yyyy-MM-dd");
        if (isDateExcluded(label, ds)) continue;
        if (shift === "TOTAL") {
          const inc: Cell[] = [];
          if (!isShiftExcluded(label, ds, "DAY")) inc.push(buildCol(ds, "DAY"));
          if (!isShiftExcluded(label, ds, "NIGHT")) inc.push(buildCol(ds, "NIGHT"));
          cells.push(sumCells(inc));
        } else {
          if (isShiftExcluded(label, ds, shift)) continue;
          cells.push(buildCol(ds, shift));
        }
      }
      return sumCells(cells);
    };



    // Discover which downtime buckets actually have minutes in the visible
    // block (all visible dates, both shifts, all filtered lines). One table
    // row will be rendered per bucket so categories never collapse into a
    // single "DOWNTIME · MAINT" line.
    const visibleBuckets = (() => {
      const totals = new Map<string, number>();
      for (const d of weekDates) {
        const ds = format(d, "yyyy-MM-dd");
        for (const shift of ["DAY", "NIGHT"] as Shift[]) {
          for (const ln of lineFilter) {
            const c = getCell(ds, ln, shift);
            for (const [b, m] of Object.entries(c.dtBuckets)) {
              totals.set(b, (totals.get(b) ?? 0) + m);
            }
          }
        }
      }
      // Stable display order: MAINT (iTouching) first, then WO Request, Quality, then alphabetical.
      const names = Array.from(totals.keys()).filter((b) => (totals.get(b) ?? 0) > 0);
      const rank = (b: string) =>
        b === "MAINT" ? 0 : b === "WO Request" ? 1 : b === "Quality" ? 2 : 3;
      names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      return names;
    })();

    const bucketClass = (b: string) =>
      b === "MAINT"
        ? "text-destructive-strong"
        : b === "WO Request"
        ? "text-warning-strong"
        : b === "Quality"
        ? "text-warning-strong"
        : b === "Break"
        ? "text-primary"
        : b === "Cleaning"
        ? "text-primary"
        : b === "Changeover"
        ? "text-accent-foreground"
        : "text-muted-foreground";


    // Where "now" is, in twenty-one columns.
    //
    // The first thing anybody asks of a week grid is which column is today, and the
    // grid answered it nowhere — you counted across from Monday. A rule down today's
    // day column says it before a single number is read.
    const nowIso = getCurrentFactoryShift().sessionDate;
    const todayCol = (ds: string) => (ds === nowIso ? "border-l-2 border-l-primary" : "");

    // A day that has not happened yet is empty for a different reason than a day
    // nobody filled in, and the grid said the same thing about both. Future days are
    // muted so a gap in the past still reads as a gap.
    const futureCol = (ds: string) => ds > nowIso;

    const linesWithoutSmart = lineFilter.filter((l) => !hasSmartTarget(l));
    const rows: { key: string; label: string; render: (c: Cell) => React.ReactNode; bold?: boolean; bucket?: string }[] = [
      // An absent figure recedes rather than competing. A dash carried the same
      // weight as "5,348", and across twenty-one columns of a week opened on a
      // Tuesday that is a wall of punctuation with the real numbers hidden in it.
      // The dash stays — nothing recorded is not the same as zero — it just stops
      // shouting.
      // At the top of each line (07/11). The number kept before the shift, never typed here (Q71). A total adds the shifts
      // that have one and carries a * when a shift that ran had none (Q73).
      // On a view that also holds lines without a Smart Target (All Lines: Gel Packing, the
      // Tablet Line, the capsule machines) the row says it covers Lines 1–6 only, and its
      // hover gives the plan of those same lines. Plan and Actual below count every line, so
      // 23,140 sat next to 32,500 with nothing saying the 10,500 between them had no
      // Smart Target at all (18/11/2026). Nothing is added to the Smart Target for them.
      ...(smartMap && lineFilter.some(hasSmartTarget)
        ? [
            {
              key: "smart",
              label: linesWithoutSmart.length ? "Smart Target (Lines 1–6)" : "Smart Target",
              render: (c: Cell) =>
                c.smart.withNumber ? (
                  <span title={[smartScopeNote(c.smart, linesWithoutSmart), smartCoverage(c.smart)].filter(Boolean).join(" ") || undefined}>
                    {c.smart.smart.toLocaleString("en-GB")}
                    {c.smart.missing ? "*" : ""}
                    {/* A line that closed early: its target for the hours it was open (Q78). */}
                    {c.smart.cut && (
                      <span className="block whitespace-normal text-2xs font-normal leading-tight text-muted-foreground">
                        {smartStatus(c.smart)} · {c.smart.cut.target.toLocaleString("en-GB")}
                      </span>
                    )}
                  </span>
                ) : c.smart.notRun ? (
                  // Did not run (Q77): kept in sight, out of every total.
                  <span className="text-muted-foreground/60" title="No shift was opened and nothing was logged, so it is out of the totals.">
                    <span className="line-through">{c.smart.notRunSmart.toLocaleString("en-GB")}</span>
                    <span className="block text-2xs">Not run</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground/70">—</span>
                ),
            },
            {
              key: "smartvar",
              label: linesWithoutSmart.length ? "Smart variance % (Lines 1–6)" : "Smart variance %",
              render: (c: Cell) => {
                const v = smartVariancePct(c.smart);
                return v === null ? (
                  <span className="text-muted-foreground/70">—</span>
                ) : (
                  <span className={pctClass(c.smart.actual, c.smart.comparedSmart)}>{v}%</span>
                );
              },
            },
          ]
        : []),
      { key: "plan", label: "Plan", render: (c) => c.plan ? c.plan.toLocaleString("en-GB") : <span className="text-muted-foreground/70">—</span> },
      { key: "actual", label: "Actual", render: (c) => c.actual ? c.actual.toLocaleString("en-GB") : <span className="text-muted-foreground/70">—</span>, bold: true },
      {
        key: "var",
        label: "Variance %",
        render: (c) => <span className={pctClass(c.actual, c.planDue)}>{pct(c.actual, c.planDue)}</span>,
      },
      { key: "upm", label: "UPM", render: (c) => (c.upm ? c.upm.toFixed(2) : <span className="text-muted-foreground/70">—</span>) },
      // Downtime, always. The rows below it are the breakdown by bucket and each one
      // only appears when that bucket has minutes somewhere in the week — so a line
      // that ran clean showed no downtime row at all, and a line that stopped for two
      // hours showed one. The reader could not tell "nothing stopped" from "this
      // grid does not report stoppages", which is the question the row exists for.
      {
        key: "dt",
        label: "Downtime",
        bold: true,
        render: (c: Cell) => (
          <span className={c.dt > 0 ? "text-warning-strong" : "text-muted-foreground/70"}>{fmtHm(c.dt)}</span>
        ),
      },
      ...visibleBuckets.map((b) => ({
        key: `dt:${b}`,
        label:
          b === "MAINT"
            ? "Maint Downtime (iTouching)"
            : b === "WO Request"
            ? "WO Requests (internal)"
            : `Downtime · ${b}`,
        bucket: b,

        render: (c: Cell) => {
          const v = c.dtBuckets[b] ?? 0;
          return <span className={v > 0 ? bucketClass(b) : "text-muted-foreground/70"}>{fmtHm(v)}</span>;
        },
      })),
    ];

    const isCollapsed = !!collapsed[label];

    /* O veredicto da linha, ao lado do nome da linha.
       O ecrã chama-se RAG e cada bloco abria com o nome e mais nada: a cor estava nas
       células, uma a uma, e a semana inteira só se lia somando de olho vinte e uma
       colunas — ou rolando até à ponta direita, onde mora o total. Aqui está a única
       pergunta que se faz a uma linha ao fim da semana: cumpriu o plano? Verde a
       cumprir, âmbar a menos de dez por cento de distância, vermelho abaixo disso —
       os mesmos degraus das células, para que a cor queira dizer sempre o mesmo. */
    const weekAll = weekTotal("TOTAL");
    const attainment = weekAll.planDue > 0 ? Math.round((weekAll.actual / weekAll.planDue) * 100) : null;
    const attainmentTone =
      attainment === null
        ? ""
        : attainment >= 100
          ? "border-success/40 bg-success/15 text-success-strong"
          : attainment >= 90
            ? "border-warning/40 bg-warning/15 text-warning-strong"
            : "border-destructive/40 bg-destructive/10 text-destructive";

    // Quantos dos sete dias já têm nota escrita nesta linha — o que a chapa do bloco
    // recolhido diz, para que fechá-lo não esconda que há lá alguma coisa.
    const commentedDays = weekDates.reduce(
      (n, d) => n + ((commentMap.get(`${label}|${format(d, "yyyy-MM-dd")}`) ?? "").trim() ? 1 : 0),
      0,
    );
    return (
      <div key={label} className="mb-6">
        {/* `flex-wrap` e o nome sem quebra: num telemóvel, o veredicto ao lado do título
            espremia "Filler Line 1" em duas linhas partidas a meio. Falta espaço, desce
            o veredicto — não se parte o nome da linha. */}
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => toggleCollapsed(label)}
            className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.13em] text-muted-foreground transition-colors hover:text-foreground"
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? `Expand ${label}` : `Collapse ${label}`}
          >
            <ChevronDown className={cn("h-4 w-4 transition-transform", isCollapsed && "-rotate-90")} />
            <span className="whitespace-nowrap">{label === "All Lines" ? label : displayLineLabel(label)}</span>
          </button>
          {attainment !== null && (
            <span
              className={cn(
                "flex items-baseline gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5",
                attainmentTone,
              )}
              title={`${weekAll.actual.toLocaleString("en-GB")} made against a plan of ${weekAll.planDue.toLocaleString("en-GB")} for the shifts so far${weekAll.plan > weekAll.planDue ? ` (${weekAll.plan.toLocaleString("en-GB")} for the whole week)` : ""}`}
            >
              <span className="font-figure text-sm font-bold leading-none">{attainment}%</span>
              {/* No telemóvel a grelha é de um dia; a chapa continua a ser da semana e
                  tem de o dizer, ou lia-se como o resultado do dia escolhido. */}
              <span className="font-display text-2xs font-bold uppercase tracking-[0.1em] opacity-80">{weekAll.plan > weekAll.planDue ? "of plan to date" : isPhone ? "of week plan" : "of plan"}</span>
            </span>
          )}
          <span className="flex-1" />
          {/* As setas eram só para o telemóvel, e a tabela corta-se num portátil e num
              tablet exactamente da mesma maneira: sábado e domingo ficam do lado de lá
              da margem, e uma coluna cortada a meio de um algarismo não se lê como uma
              coluna que continua. Aparecem quando há para onde rolar, e cada uma apaga-se
              quando chega ao seu fim. */}
          {!isCollapsed && (showLeft || showRight) && (
            <div className="flex gap-1">
              <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => scroll(-220)} disabled={!showLeft} aria-label="Scroll left">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => scroll(220)} disabled={!showRight} aria-label="Scroll right">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
        {isCollapsed ? null : (
        <div className="relative">
          <div
            ref={scrollRef}
            data-rag-scroll
            className="overflow-x-auto overflow-y-hidden scroll-smooth rounded-md border"
            onScroll={updateScroll}
            onWheel={(e) => {
              // Do not trap vertical wheel — forward it to the page so users can
              // scroll normally with the cursor over the wide table.
              if (e.deltaY !== 0 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                window.scrollBy({ top: e.deltaY });
                e.preventDefault();
              }
            }}
          >

            {/* 11px and tighter padding: twenty-one columns at 12px pushed two days off
                  the right of a laptop, and the numbers here are read in a column,
                  not in a sentence — the scale that suits prose is not the one that
                  suits a dense grid.

                  E na face de algarismos, que é a mesma dos cartões de linha e da
                  tabela de indicadores. Vinte e uma colunas só se comparam de relance
                  se os dígitos tiverem todos a mesma largura — era o que faltava aqui,
                  onde havia `tabular-nums` aparafusado a uma face de texto. */}
            {/* No telemóvel são três colunas e cabem a 320 px: sem largura mínima, e no
                corpo de 12 px, porque já não há vinte e uma colunas a disputar a linha. */}
            <table className={cn("w-full border-collapse font-figure", isPhone ? "text-xs" : "min-w-[880px] text-2xs")}>
              <thead className="sticky top-0 z-30 bg-background shadow-[0_2px_0_0_hsl(var(--border))]">
                <tr className="border-b bg-background">
                  <th className={cn("text-left p-1.5 sticky left-0 bg-background z-30", isPhone ? "w-[38%]" : "w-[144px] min-w-[144px]")} />
                  {shownDays.map(({ d, i }) => {
                    const ds = format(d, "yyyy-MM-dd");
                    const excluded = isDateExcluded(label, ds);
                    return (
                      /* O dia inteiro é o interruptor.
                         Havia uma chapa por dia e uma por turno — vinte e uma por bloco
                         de linha, cento e vinte e seis na semana — e vinte delas diziam
                         "ON", que é o estado normal. Um cabeçalho onde tudo está
                         assinalado não assinala nada: era mais tinta do que a grelha que
                         se vem ler. Fica o nome do dia e a data; clica-se no dia para o
                         tirar do total, e só então aparece a marca. */
                      <th key={i} colSpan={3} className={`border-l p-0 text-center align-middle ${todayCol(ds)} ${excluded ? "bg-muted/60" : futureCol(ds) ? "bg-background" : "bg-background"}`}>
                        <button
                          type="button"
                          onClick={() => toggleDate(label, ds)}
                          aria-pressed={!excluded}
                          title={excluded ? `Include ${format(d, "EEEE dd MMM")} in the week total` : `Exclude ${format(d, "EEEE dd MMM")} from the week total`}
                          className={cn(
                            "group/day w-full whitespace-nowrap px-1.5 py-1.5 transition-colors",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                            excluded ? "text-muted-foreground" : "hover:bg-muted/60",
                          )}
                        >
                          <span className="flex items-center justify-center gap-1.5">
                            <span className={cn("font-display font-bold uppercase tracking-[0.1em]", excluded && "line-through decoration-warning/70")}>
                              {DAY_LABELS[i]}
                            </span>
                            {excluded && (
                              <span className="rounded border border-warning/50 bg-warning/15 px-1 py-px text-2xs font-bold leading-none text-warning-strong">
                                OFF
                              </span>
                            )}
                          </span>
                          {/* No telemóvel a data já está na régua dos dias, por cima. */}
                          {!isPhone && <span className="mt-0.5 block font-normal text-muted-foreground">{format(d, "dd MMM")}</span>}
                        </button>
                      </th>
                    );
                  })}

                  {/* A régua do total fecha com um filete grosso, não com um banho azul.
                      O azul é a marca de HOJE nesta grelha — uma coluna com ele ao
                      fundo dizia "hoje" a sete dias de distância. */}
                  {showWeekCols && (
                    <th colSpan={3} className={cn("whitespace-nowrap bg-muted/50 p-1.5 text-center font-bold", !isPhone && "border-l-2 border-l-foreground/25")}>
                      <div className="font-display uppercase tracking-[0.1em]">Week total</div>
                      <div className="font-normal text-muted-foreground">All days</div>
                    </th>
                  )}
                </tr>
                <tr className="border-b bg-muted/40">
                  <th className="sticky left-0 bg-muted/40 z-30" />
                  {shownDays.map(({ d, i }) => {
                    const ds = format(d, "yyyy-MM-dd");
                    const dayOff = isShiftExcluded(label, ds, "DAY");
                    const nightOff = isShiftExcluded(label, ds, "NIGHT");
                    // O rótulo do turno é o interruptor, pela mesma razão que o dia:
                    // "Day on" e "Night on" repetidos catorze vezes por bloco só dizem
                    // que não há nada a assinalar. Riscado é que se lê à primeira.
                    const Btn = ({ off, onClick, children, shift }: { off: boolean; onClick: () => void; children: string; shift: string }) => (
                      <button
                        type="button"
                        onClick={onClick}
                        aria-pressed={!off}
                        title={off ? `Include the ${shift} shift` : `Exclude the ${shift} shift`}
                        className={cn(
                          "w-full px-1 text-right font-display",
                          isPhone ? "py-2" : "py-0.5",
                          "font-display font-bold uppercase tracking-[0.08em] transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          off ? "text-muted-foreground/60 line-through decoration-warning/70" : "hover:text-foreground",
                        )}
                      >
                        {children}
                      </button>
                    );
                    return (
                      <Fragment key={i}>
                        {/* As chapas dos turnos deixam de ser âmbar e azul. Repetidas
                            oito vezes, eram dezasseis manchas de cor de sinalética a
                            dizer "Day" e "Night" — e o âmbar, três linhas abaixo, é o
                            que marca uma variância perdida. A coluna distingue-se pela
                            posição e pelo filete, que é o que uma grelha usa. */}
                        <th className={`min-w-[52px] border-l p-0 text-muted-foreground ${dayOff ? "bg-muted/60" : "bg-muted/40"}`}>
                          <Btn off={dayOff} shift="day" onClick={() => toggleShift(label, ds, "DAY")}>Day</Btn>
                        </th>
                        <th className={`min-w-[52px] p-0 text-muted-foreground ${nightOff ? "bg-muted/60" : "bg-muted/40"}`}>
                          <Btn off={nightOff} shift="night" onClick={() => toggleShift(label, ds, "NIGHT")}>Night</Btn>
                        </th>
                        <th className={`min-w-[52px] bg-muted/60 p-1 text-right font-display font-bold uppercase tracking-[0.08em] text-foreground`}>Total</th>
                      </Fragment>
                    );
                  })}
                  {showWeekCols && (
                    <>
                      <th className={cn("bg-muted/50 p-1 text-right font-display font-bold uppercase tracking-[0.08em] text-muted-foreground", isPhone ? "min-w-[52px]" : "min-w-[58px] border-l-2 border-l-foreground/25")}>Day</th>
                      <th className={cn("bg-muted/50 p-1 text-right font-display font-bold uppercase tracking-[0.08em] text-muted-foreground", isPhone ? "min-w-[52px]" : "min-w-[58px]")}>Night</th>
                      <th className={cn("bg-muted/70 p-1 text-right font-display font-bold uppercase tracking-[0.08em] text-foreground", isPhone ? "min-w-[52px]" : "min-w-[58px]")}>Total</th>
                    </>
                  )}
                </tr>

              </thead>
              <tbody>
                {rows.map((row) => {
                  const wtDay = weekTotal("DAY");
                  const wtNight = weekTotal("NIGHT");
                  const wtTot = weekTotal("TOTAL");
                  const cls = `${isPhone ? "px-1.5 py-1.5" : "px-1 py-1"} text-right whitespace-nowrap tabular-nums ${row.bold ? "font-semibold" : ""}`;
                  // Plan is typed here; actual is not. Actual is the sum of what
                  // operators logged for the line and shift, derived on write, so an
                  // inline editor would silently discard whatever was entered.
                  const editable = canEditEntries && lineFilter.length === 1 && row.key === "plan";
                  const lineName = lineFilter[0];
                  const commitValue = async (ds: string, shift: Shift, v: number) => {
                    const existing = entryMap.get(`${ds}|${lineName}|${shift}`);
                    const patch: Partial<Entry> =
                      row.key === "plan" ? { plan_qty: v } : { downtime_min: v };
                    if (existing?.id) {
                      // Patch ONLY the edited field so we never clobber
                      // sibling values (actual, downtime, notes, etc.).
                      const { error } = await supabase
                        .from("rag_weekly_entries")
                        .update(patch as never)
                        .eq("id", existing.id);
                      if (error) { toast.error(error.message); return; }
                      toast.success("Saved");
                      qcExcl.invalidateQueries({ queryKey: ["rag-week", weekStartStr] });
                      qcExcl.invalidateQueries({ queryKey: ["rag-plan-history"] });
                    } else if (onSave) {
                      onSave({
                        entry_date: ds,
                        line: lineName,
                        shift,
                        plan_qty: row.key === "plan" ? v : 0,
                        actual_qty: 0, // derived server-side from operator logging
                        upm_target: 0,
                        upm_actual: 0,
                        downtime_min: row.key === "dt" ? v : 0,
                        notes: null,
                      });
                    }
                  };
                  const isDt = row.key.startsWith("dt:");
                  const dtBucket: string | null = isDt ? (row.bucket ?? row.key.slice(3)) : null;
                  const isPlan = row.key === "plan";
                  const historyFor = (ds: string, shift: Shift) => {
                    if (lineFilter.length !== 1) return null;
                    const e = entryMap.get(`${ds}|${lineFilter[0]}|${shift}`);
                    if (!e?.id) return null;
                    return planHistoryByEntry.get(e.id) ?? [];
                  };
                  const renderEdit = (ds: string, shift: Shift) => {
                    const existing = entryMap.get(`${ds}|${lineName}|${shift}`);
                    const current =
                      row.key === "plan" ? (existing?.plan_qty ?? 0) : (existing?.downtime_min ?? 0);
                    const input = (
                      <SummaryInlineInput
                        value={current}
                        onCommit={(v) => commitValue(ds, shift, v)}
                        onOpen={() => onOpenFull?.(ds, lineName, shift)}
                        ariaLabel={`${isPlan ? "Plan" : "Downtime minutes"}, ${displayLineLabel(lineName)}, ${formatIsoDay(ds)}, ${shift === "DAY" ? "day" : "night"} shift`}
                      />
                    );
                    // The cell stays typeable — the history marker floats over the
                    // input's corner (absolute, zero width), so the input keeps its
                    // full width and editing never fights with reading the history.
                    const hist = isPlan ? historyFor(ds, shift) : null;
                    if (!hist) return input;
                    return (
                      <span className="relative flex items-center justify-end">
                        {input}
                        <PlanHistoryPopover
                          markerOnly
                          history={hist}
                          line={displayLineLabel(lineName)}
                          shift={shift === "DAY" ? "Day" : "Night"}
                          dateLabel={formatIsoDay(ds, true)}
                        />
                      </span>
                    );
                  };
                  const wrapDt = (ds: string, shift: Shift, cellEl: React.ReactNode) => {
                    if (!isDt || lineFilter.length !== 1) return cellEl;
                    const key = `${ds}|${lineFilter[0]}|${shift}`;
                    const all = autoDtBreakdown?.get(key) ?? [];
                    const details = dtBucket ? all.filter((s) => s.kind === dtBucket) : all;
                    if (!details.length) return cellEl;
                    const scrap = cellScrapMap?.get(key) ?? 0;
                    return <DowntimeBreakdownPopover trigger={cellEl} stops={details} dateStr={ds} shift={shift} line={lineFilter[0]} totalScrap={scrap} />;
                  };
                  const wrapPlan = (ds: string, shift: Shift, cellEl: React.ReactNode) => {
                    if (!isPlan || lineFilter.length !== 1) return cellEl;
                    const key = `${ds}|${lineFilter[0]}|${shift}`;
                    const e = entryMap.get(key);
                    const itemSum = cellItemTargetMap?.get(key) ?? 0;
                    const plan = Number(e?.plan_qty ?? 0);
                    const diff = plan && itemSum ? Math.abs(plan - itemSum) : 0;
                    const withWarn =
                      diff === 0 ? cellEl : (
                        <span className="inline-flex items-center gap-1" title={`Plan ${plan} ≠ sum of SKU targets ${itemSum} (Δ${diff})`}>
                          {cellEl}
                          <span className="text-warning-strong text-2xs leading-none cursor-help" aria-label="rounding mismatch">⚠</span>
                        </span>
                      );
                    // A plan the Smart Target filled because SharePoint had none says so,
                    // and is replaced as soon as SharePoint has a plan (BLOCO 155).
                    const fromSmart = e?.plan_source === "smart_target" && plan > 0;
                    const withSource = !fromSmart ? withWarn : (
                      <span
                        className="inline-flex items-center gap-1"
                        title="Target from the Smart Target: SharePoint had no plan for this running line. It is replaced when SharePoint has one."
                      >
                        {withWarn}
                        <span className="rounded-sm bg-primary/10 px-1 text-2xs font-semibold leading-none text-primary" aria-label="Target from the Smart Target">ST</span>
                      </span>
                    );
                    const hist = historyFor(ds, shift);
                    if (!hist) return withSource;
                    return (
                      <PlanHistoryPopover
                        value={withSource}
                        history={hist}
                        line={displayLineLabel(lineFilter[0])}
                        shift={shift === "DAY" ? "Day" : "Night"}
                        dateLabel={formatIsoDay(ds, true)}
                      />
                    );
                  };
                  // One shift's Smart Target says when and how it was made.
                  const wrapSmart = (ds: string, shift: Shift, cellEl: React.ReactNode) => {
                    const f = lineFilter.length === 1 ? smartMap?.get(ragSmartKey(ds, lineFilter[0], shift)) : undefined;
                    return f ? <span title={smartOrigin(f)}>{cellEl}</span> : cellEl;
                  };
                  const wrapCell = (ds: string, shift: Shift, cellEl: React.ReactNode) =>
                    isDt ? wrapDt(ds, shift, cellEl) : isPlan ? wrapPlan(ds, shift, cellEl) : row.key === "smart" ? wrapSmart(ds, shift, cellEl) : cellEl;
                  return (
                    <tr key={row.key} className="border-b hover:bg-muted/20">
                      <td className={cn("sticky left-0 z-10 bg-background px-1.5 font-display text-2xs font-bold uppercase tracking-[0.1em] text-muted-foreground", isPhone ? "py-1.5" : "py-1", "break-normal leading-tight")}>{row.label}</td>
                      {shownDays.map(({ d, i }) => {
                        const ds = format(d, "yyyy-MM-dd");
                        const dayDim = isShiftExcluded(label, ds, "DAY") ? "bg-muted/60 text-muted-foreground" : "";
                        const nightDim = isShiftExcluded(label, ds, "NIGHT") ? "bg-muted/60 text-muted-foreground" : "";
                        const totalDim = isDateExcluded(label, ds) ? "bg-muted/60 text-muted-foreground" : "bg-muted/40";
                        return (
                          <Fragment key={i}>
                            <td className={`${cls} border-l ${todayCol(ds)} ${dayDim}`}>{editable ? renderEdit(ds, "DAY") : wrapCell(ds, "DAY", row.render(buildCol(ds, "DAY")))}</td>
                            <td className={`${cls} ${nightDim}`}>{editable ? renderEdit(ds, "NIGHT") : wrapCell(ds, "NIGHT", row.render(buildCol(ds, "NIGHT")))}</td>
                            <td className={`${cls} ${totalDim}`}>{row.render(buildCol(ds, "TOTAL"))}</td>
                          </Fragment>
                        );

                      })}


                      {showWeekCols && (
                        <>
                          <td className={cn(cls, "bg-muted/30", !isPhone && "border-l-2 border-l-foreground/25")}>{row.render(wtDay)}</td>
                          <td className={`${cls} bg-muted/30`}>{row.render(wtNight)}</td>
                          <td className={`${cls} bg-muted/50 font-bold`}>{row.render(wtTot)}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>

            </table>
          </div>
          {/* Horizontal-scroll hint: desktop-only gradient overlays that fade out when the edge is reached. */}
          <div
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-card to-transparent transition-opacity duration-300",
              showLeft ? "opacity-100" : "opacity-0"
            )}
            aria-hidden="true"
          />
          <div
            className={cn(
              "pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-card to-transparent transition-opacity duration-300",
              showRight ? "opacity-100" : "opacity-0"
            )}
            aria-hidden="true"
          />
        </div>
        )}
        {!isCollapsed && label !== "All Lines" && (
          /* Recolhido, e a dizer quanto lá está dentro.
             Sete caixas de texto vazias por linha, seis linhas: metade do ecrã era
             espaço para escrever, por baixo dos números que ninguém tinha ainda lido.
             Quem escreve abre a sua linha; quem lê vê o resumo — quantos dias já têm
             nota, de sete — e passa à frente. */
          <details className="group mt-2 rounded-md border bg-muted/10 px-3 py-2">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <span className="font-display text-2xs font-bold uppercase tracking-[0.13em] text-muted-foreground">
                Daily comments
              </span>
              <span className="font-figure text-2xs text-muted-foreground">
                {commentedDays} of {weekDates.length} days written
              </span>
              <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-2 grid gap-2 md:grid-cols-7">
              {(isPhone && mobileDay !== WEEK ? [weekDates[mobileDay]] : weekDates).map((d) => {
                const ds = format(d, "yyyy-MM-dd");
                return (
                  <LineCommentBox
                    key={ds}
                    line={label}
                    entryDate={ds}
                    dayLabel={format(d, "EEE dd/MM")}
                    initialValue={commentMap.get(`${label}|${ds}`) ?? ""}
                    canEdit={canComment}
                    issues={issueMap.get(`${label}|${ds}`)}
                  />
                );
              })}
            </div>
          </details>
        )}
      </div>
    );
  };
  blockBody.current = BlockBody;

  return (
    /* Sem barra âmbar. Um bordo esquerdo colorido diz "atenção a isto" — é o mecanismo
       do `StatusRail` — e esta grelha não é um aviso, é o corpo do relatório. Gasto
       aqui, o âmbar deixava de significar seja o que for nos sítios onde é mesmo um
       problema, três centímetros acima. */
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <CardTitle className="font-display text-sm font-bold uppercase tracking-[0.13em] text-muted-foreground">Day / Night / Total summary</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setAll(!allCollapsed)}>
          {allCollapsed ? <><Eye className="h-4 w-4 mr-1" />Expand all</> : <><EyeOff className="h-4 w-4 mr-1" />Collapse all</>}
        </Button>
      </CardHeader>
      <CardContent
        className={cn(isPhone && "px-2 pb-3")}
        onTouchStart={isPhone ? (e) => {
          const t = e.touches[0];
          touchStart.current = t ? { x: t.clientX, y: t.clientY } : null;
        } : undefined}
        onTouchEnd={isPhone ? (e) => {
          const s0 = touchStart.current;
          touchStart.current = null;
          const t = e.changedTouches[0];
          if (!s0 || !t) return;
          // Um arrasto que começou dentro de uma grelha que ainda rola de lado é
          // dessa grelha, não da página.
          const target = e.target as HTMLElement | null;
          const scroller = target?.closest?.("[data-rag-scroll]") as HTMLElement | null;
          if (scroller && scroller.scrollWidth > scroller.clientWidth + 1) return;
          const dir = swipeDirection(t.clientX - s0.x, t.clientY - s0.y);
          if (dir !== 0) onStepDay?.(dir);
        } : undefined}
      >
        {isPhone && lines.length > 0 && (
          /* A régua dos dias. Fica colada ao topo enquanto se desce pelas linhas,
             porque é ela que diz de que dia são os números que se estão a ler. */
          <div className="sticky top-0 z-40 -mx-2 mb-3 border-b bg-card px-2 pb-2 pt-1">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-11 w-11 shrink-0"
                onClick={() => onStepDay?.(-1)}
                aria-label="Previous day"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <div className="min-w-0 flex-1 text-center" aria-live="polite">
                <div className="font-display text-2xs font-bold uppercase tracking-[0.13em] text-muted-foreground">
                  {mobileDay === WEEK
                    ? "Whole week"
                    : format(weekDates[mobileDay], "yyyy-MM-dd") === nowIsoSummary
                      ? "Today"
                      : format(weekDates[mobileDay], "EEEE")}
                </div>
                <div className="font-figure text-base font-bold leading-tight text-foreground">
                  {mobileDay === WEEK
                    ? `${format(weekDates[0], "dd MMM")} – ${format(weekDates[6], "dd MMM")}`
                    : format(weekDates[mobileDay], "EEE dd MMM yyyy")}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-11 w-11 shrink-0"
                onClick={() => onStepDay?.(1)}
                aria-label="Next day"
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>
            <div className="mt-2 grid grid-cols-8 gap-1" role="tablist" aria-label="Day of the week">
              {weekDates.map((d, i) => {
                const ds = format(d, "yyyy-MM-dd");
                const active = mobileDay === i;
                return (
                  <button
                    key={ds}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`${format(d, "EEEE dd MMM")}${daysWithData.has(ds) ? ", has RAG data" : ""}`}
                    onClick={() => onPickMobileDay?.(i)}
                    className={cn(
                      "flex h-12 flex-col items-center justify-center rounded-md border text-center transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : ds === nowIsoSummary
                          ? "border-primary/60 text-foreground"
                          : "border-border text-muted-foreground",
                    )}
                  >
                    <span className="font-display text-2xs font-bold uppercase leading-none">{DAY_LABELS[i].slice(0, 2)}</span>
                    <span className="mt-0.5 font-figure text-xs font-bold leading-none">{format(d, "dd")}</span>
                    {/* O ponto diz que o dia tem números; um dia sem ponto está vazio. */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1 h-1 w-1 rounded-full",
                        daysWithData.has(ds) ? (active ? "bg-primary-foreground" : "bg-primary") : "bg-transparent",
                      )}
                    />
                  </button>
                );
              })}
              <button
                type="button"
                role="tab"
                aria-selected={mobileDay === WEEK}
                aria-label="Week total"
                onClick={() => onPickMobileDay?.(WEEK)}
                className={cn(
                  "flex h-12 flex-col items-center justify-center rounded-md border text-center transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  mobileDay === WEEK
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-muted/40 text-muted-foreground",
                )}
              >
                <span className="font-display text-2xs font-bold uppercase leading-none">Wk</span>
                <span className="mt-0.5 font-figure text-2xs font-bold leading-none">Σ</span>
              </button>
            </div>
          </div>
        )}

        {lines.length === 0 ? (
          <EmptyState
            title="No lines to display"
            description="No lines match the current filters for the selected week. Adjust the week or line filter above to see the RAG summary."
          />
        ) : (
          <>
            {lines.map((line) => (
              <div key={line} id={`rag-line-${line.replace(/\s+/g, "-")}`} className="scroll-mt-24">
                <Block label={line} lineFilter={[line]} />
              </div>
            ))}
            <div id="rag-line-all" className="scroll-mt-24">
              <Block label="All Lines" lineFilter={lines} />
            </div>
          </>
        )}

      </CardContent>
    </Card>
  );
}

function LineCommentBox({
  line,
  entryDate,
  dayLabel,
  initialValue,
  canEdit,
  issues,
}: {
  line: string;
  entryDate: string;
  dayLabel: string;
  initialValue: string;
  canEdit: boolean;
  issues: DayShiftIssues | undefined;
}) {
  const qc = useQueryClient();
  const [value, setValue] = useState<string>(initialValue ?? "");
  const [saving, setSaving] = useState(false);
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!focusedRef.current) setValue(initialValue ?? "");
  }, [initialValue, line, entryDate]);

  /**
   * A caixa cresce com o que lá está escrito, até sete linhas.
   *
   * Com duas linhas fixas, uma nota de três — "Changeover ran long after the label
   * roll split" — aparecia cortada a meio da última palavra, sem barra de rolagem
   * visível: quem lê a semana não sabia que faltava texto. Depois das sete linhas
   * volta a rolar por dentro, para que uma nota longa não empurre a linha seguinte
   * para fora do ecrã. O `resize-y` continua a mandar se o utilizador puxar a pega.
   *
   * O `ResizeObserver` é por causa do bloco recolhido: dentro de um `<details>`
   * fechado a caixa não tem altura nenhuma, medi-la ali daria zero, e a medição certa
   * só é possível no instante em que o bloco abre.
   */
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const fittedRef = useRef(-1);
  const fit = () => {
    const el = boxRef.current;
    if (!el || el.offsetParent === null) return; // escondido: medir agora daria zero
    const before = el.style.height;
    el.style.height = "auto";
    const target = Math.min(el.scrollHeight, 140);
    if (target <= 0) {
      el.style.height = before;
      return;
    }
    fittedRef.current = target;
    el.style.height = `${target}px`;
  };
  useEffect(fit, [value]);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      // Sem esta guarda, ajustar a altura acordava o observador que a ajustou.
      if (boxRef.current && Math.round(boxRef.current.clientHeight) === fittedRef.current) return;
      fit();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commit = async () => {
    focusedRef.current = false;
    const next = value.trim();
    if (next === (initialValue ?? "").trim()) return;
    if (!canEdit) return;
    setSaving(true);
    const { error } = await (supabase as any)
      .from("rag_weekly_comments")
      .upsert(
        {
          line,
          entry_date: entryDate,
          week_start: entryDate,
          comment: next,
          updated_by: (await supabase.auth.getUser()).data.user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "line,entry_date" },
      );
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["rag-comments"] });
  };

  return (
    <div className="border rounded-md bg-card p-2">
      <div className="flex items-center justify-between mb-1">
        <div className="text-2xs uppercase tracking-wider text-muted-foreground font-semibold">{dayLabel}</div>
        {saving && <div role="status" className="text-2xs text-muted-foreground">Saving…</div>}
      </div>
      <DailyIssueSummary
        issues={issues}
        canEdit={canEdit}
        onUseAsDraft={(text) => {
          // Straight into the box, not into the database: the point of the draft is
          // that somebody reads it and corrects it before it counts as the record.
          focusedRef.current = true;
          setValue((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
        }}
      />
      <Textarea
        ref={boxRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => { focusedRef.current = true; }}
        onBlur={commit}
        disabled={!canEdit}
        placeholder="Notes…"
        aria-label={`Comment, ${displayLineLabel(line)}, ${dayLabel}`}
        rows={2}
        className="min-h-[44px] resize-y text-xs bg-background text-foreground"
      />
    </div>
  );
}



function SummaryInlineInput({
  value,
  onCommit,
  onOpen,
  ariaLabel,
}: {
  value: number;
  onCommit: (v: number) => void;
  onOpen?: () => void;
  ariaLabel?: string;
}) {
  const [v, setV] = useState<string>(value ? String(value) : "");
  const focusedRef = useRef(false);
  // Em repouso mostra-se o número agrupado, como o resto da coluna: a linha do Plano
  // dizia "1119" ao lado de um Total que dizia "2.088", e dois milhares escritos de
  // duas maneiras na mesma coluna leem-se como duas grandezas. A digitar volta a ser
  // dígitos limpos — ninguém quer escrever por cima de pontos.
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focusedRef.current) setV(value ? String(value) : "");
  }, [value]);
  const commit = () => {
    focusedRef.current = false;
    const n = Number(v.replace(/[, ]/g, ""));
    // A typo is not a zero. Emptying the box still clears the cell on purpose.
    if (isNaN(n)) { toast.error("That is not a number — nothing was saved."); setV(value ? String(value) : ""); return; }
    const next = n;
    if (next !== value) onCommit(next);
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      value={focused ? v : value ? value.toLocaleString("en-GB") : ""}
      placeholder="—"
      onFocus={() => { focusedRef.current = true; setFocused(true); }}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { setFocused(false); commit(); }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") { focusedRef.current = false; setV(value ? String(value) : ""); }
        // Double-click is the only other way in, and a keyboard has none.
        if (e.key === "F2" && onOpen) { e.preventDefault(); onOpen(); }
      }}
      onDoubleClick={() => onOpen?.()}
      aria-label={ariaLabel}
      aria-keyshortcuts={onOpen ? "F2" : undefined}
      className="w-full bg-transparent text-right tabular-nums focus:outline-none focus:ring-1 focus:ring-primary/50 rounded px-1"
      title="Double-click (or F2) to open full editor"
    />
  );
}

function DowntimeBreakdownPopover({
  trigger, stops, dateStr, shift, line, totalScrap = 0,
}: {
  trigger: React.ReactNode;
  stops: ClampedStop[];
  dateStr: string;
  shift: Shift;
  line: string;
  totalScrap?: number;
}) {
  const fmtTs = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", {
      timeZone: "Europe/London",
      day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
    });
  const totalMin = stops.reduce((s, x) => s + x.minutes, 0);
  const statusBadge = (st?: string | null) => {
    if (!st) return null;
    const s = String(st).toLowerCase();
    const tone =
      ["finished","closed","completed","force_closed"].includes(s) ? "bg-success/15 text-success-strong" :
      ["in_progress","arrived","received"].includes(s) ? "bg-primary/15 text-primary" :
      s === "open" ? "bg-destructive/15 text-destructive-strong" :
      "bg-muted text-muted-foreground";
    return <span className={`ml-1 inline-block px-1 py-0.5 rounded text-2xs font-bold uppercase tracking-wider ${tone}`}>{s.replace("_"," ")}</span>;
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="w-full text-right cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">
          {trigger}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[440px] max-w-[92vw] p-0">
        <div className="px-3 py-2 border-b bg-muted/40">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{line} · {shift} · {dateStr}</div>
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-semibold">{stops.length} stop{stops.length === 1 ? "" : "s"} · {totalMin}m total</div>
            {totalScrap > 0 && <div className="text-xs text-warning-strong font-medium">Scrap: {totalScrap.toLocaleString("en-GB")}</div>}
          </div>
          <Link
            to={`/dashboard/engineer?line=${encodeURIComponent(line)}&date=${encodeURIComponent(dateStr)}`}
            className="text-2xs text-primary hover:underline"
          >
            Open Maintenance Orders →
          </Link>
        </div>

        <div className="max-h-[320px] overflow-y-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="sticky top-0 bg-background border-b">
              <tr className="text-left">
                <th className="px-2 py-1.5 font-medium">Ref WO #</th>
                <th className="px-2 py-1.5 font-medium">Start</th>
                <th className="px-2 py-1.5 font-medium">End</th>
                <th className="px-2 py-1.5 font-medium text-right">Min</th>
              </tr>
            </thead>
            <tbody>
              {stops.map((s, i) => {
                const woLabel = s.source === "WO" && s.ref ? `WO #${s.ref}` : (s.ref ?? s.source);
                return (
                <tr key={i} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-2 py-1.5">
                    {s.source === "WO" && s.ref ? (
                      // `Link`, not `href`: an anchor reloaded the whole app to show
                      // one order, throwing away every cached query on the way.
                      <Link
                        to={`/dashboard/work-orders?wo=${encodeURIComponent(s.ref)}`}
                        className="font-figure text-2xs text-primary hover:underline"
                      >
                        {woLabel}
                      </Link>
                    ) : (
                      <div className="font-figure text-2xs">{woLabel}</div>
                    )}
                    {statusBadge(s.status)}
                    {(s.machine || s.reason) && (
                      <div className="text-2xs text-muted-foreground truncate max-w-[180px]" title={s.reason ?? ""}>
                        {[s.machine, s.reason].filter(Boolean).join(" — ")}
                      </div>
                    )}
                  </td>

                  <td className="px-2 py-1.5 font-figure text-2xs">{fmtTs(s.clampedStart)}</td>
                  <td className="px-2 py-1.5 font-figure text-2xs">
                    {s.ongoing ? <span className="text-destructive-strong font-semibold">ongoing</span> : fmtTs(s.clampedEnd)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-semibold">{s.minutes}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </PopoverContent>
    </Popover>
  );
}


