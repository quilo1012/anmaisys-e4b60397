import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { refusalMessage } from "@/lib/functionRefusal";
import { getShiftWindows } from "@/hooks/useShiftDowntime";
import { shiftClockPct, lineReading, lastEntryAgeMinutes, BAND_BG, BAND_STATUS } from "@/lib/linePerformance";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { SkuSpeedPill } from "@/components/SkuSpeedPill";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { CircularProgress } from "@/components/ui/circular-progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ArrowLeft, Delete, Clock, Maximize2, Minimize2, MessageSquare, Save, AlertTriangle, Plus, LogOut, Lock, Unlock, ChevronUp, ChevronDown, Trash2 } from "lucide-react";
import { PinDialog, type EngineerIdentity } from "@/components/PinDialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SyncStatusIndicator } from "@/components/SyncStatusIndicator";
import { ProductionInputCard } from "@/components/ProductionInputCard";
import { LineChatButton } from "@/components/LineChatButton";
import { canUseLineChat } from "@/lib/permissions";
import { DailyTargetCard } from "@/components/DailyTargetCard";
import { useLineShiftTarget } from "@/hooks/useLineShiftTarget";
import { useConfirm } from "@/hooks/useConfirm";
import { useAuth } from "@/contexts/AuthContext";
import { useCreateWorkOrder } from "@/hooks/useWorkOrders";
import { useActiveProblemDescriptions } from "@/hooks/useProblemDescriptions";
import appliedLogo from "@/assets/appliedlogo.jpeg";

import {
  ResponsiveDialogBody,
  dialogContentResponsive,
  dialogTitleResponsive,
  dialogFooterResponsive,
  dialogFieldLabelResponsive,
  dialogControlResponsive,
  dialogPrimaryActionResponsive,
} from "@/components/ResponsiveDialogShell";
import { railEdge, type RailState } from "@/lib/rail";
import { isOffPlanProductionItem, plannedItemTarget } from "@/lib/productionPlanItems";


type Shift = "DAY" | "NIGHT";

function currentShift(): Shift {
  const h = londonNow().hour;
  return h >= 6 && h < 18 ? "DAY" : "NIGHT";
}

function londonNow(date = new Date()): { ymd: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { ymd: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

function previousDate(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function sessionDateForShift(shift: Shift, date = new Date()): string {
  const london = londonNow(date);
  return shift === "NIGHT" && london.hour < 6 ? previousDate(london.ymd) : london.ymd;
}

function normalizeLineName(value: string | null | undefined): string {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function lineNumberKey(value: string | null | undefined): string | null {
  const normalized = normalizeLineName(value);
  const match = normalized.match(/\bline\s*0*(\d+)\b/) ?? normalized.match(/\bfiller\s*[-_/ ]*0*(\d+)\b/);
  return match ? `line:${Number(match[1])}` : null;
}

function lineNamesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeLineName(a);
  const right = normalizeLineName(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftKey = lineNumberKey(left);
  const rightKey = lineNumberKey(right);
  return !!leftKey && leftKey === rightKey;
}

function ragColor(pct: number): string {
  if (pct >= 95) return "bg-success";
  if (pct >= 80) return "bg-warning";
  return "bg-destructive";
}

interface ItemRow {
  id: string;
  sku_id: string;
  code: string;
  name: string;
  target_qty: number;
  actual_qty: number;
  intouch_qty: number | null;
  is_off_plan: boolean;
  display_order: number;
  /** `production_items.updated_at` — a idade da última entrada sai daqui. */
  updated_at: string | null;
}


const LS_LINE_KEY = "lps:line";
const LS_TABLET_KEY = "lps:tablet_id";
const EDIT_TABLET_ID = "1"; // only this tablet can edit actuals/observations

export default function LineProductionScreen() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const { role, signOut, user } = useAuth();
  const isOperator = role === "operator";
  const [line, setLine] = useState<string>(() => localStorage.getItem(LS_LINE_KEY) || "");
  const [tabletId, setTabletId] = useState<string>(() => localStorage.getItem(LS_TABLET_KEY) || EDIT_TABLET_ID);
  const canEdit = true; // tablet is fixed via operator account; any paired tablet can edit its own line
  const [shift, setShift] = useState<Shift>(currentShift());
  const [now, setNow] = useState<Date>(new Date());
  const [editing, setEditing] = useState<ItemRow | null>(null);
  const [pad, setPad] = useState<string>("");
  const [padFresh, setPadFresh] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [assetScope, setAssetScope] = useState<"line" | "sealer_printer">("line");
  const [targetUnlock, setTargetUnlock] = useState<EngineerIdentity | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const activeSessionDate = useMemo(() => sessionDateForShift(shift, now), [shift, now]);

  // Operator is locked to current shift — auto-update as time passes.
  useEffect(() => {
    if (!isOperator) return;
    const cur = currentShift();
    if (cur !== shift) setShift(cur);
  }, [now, isOperator, shift]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleKiosk = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (e: any) {
      toast.error(e?.message || "Fullscreen not available");
    }
  };

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Listen for admin-triggered "refresh all tablets" broadcast
  useEffect(() => {
    const ch = supabase
      .channel("tablet-control", { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "reload" }, () => {
        try { window.location.reload(); } catch { /* noop */ }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  useEffect(() => {
    if (line) localStorage.setItem(LS_LINE_KEY, line);
  }, [line]);

  useEffect(() => {
    localStorage.setItem(LS_TABLET_KEY, tabletId);
  }, [tabletId]);

  // Operator account context: allowed lines + tablet label (e.g. "Tablet 4")
  const operatorAcctQ = useQuery({
    queryKey: ["lps-operator-acct", user?.id],
    enabled: !!user?.id,
    staleTime: 0,
    queryFn: async () => {
      const uid = user?.id;
      if (!uid) return null;
      const { data, error } = await (supabase as any)
        .from("operator_line_accounts")
        .select("line_ids, label")
        .eq("user_id", uid)
        .maybeSingle();
      if (error) throw error;
      return data as { line_ids: string[]; label: string } | null;
    },
  });

  const linesQ = useQuery({
    queryKey: ["lps-lines-scoped", user?.id, operatorAcctQ.data?.line_ids?.join(",")],
    queryFn: async () => {
      const { data: lines, error } = await (supabase as any)
        .from("lines")
        .select("id, name, display_order")
        .order("display_order", { ascending: true })
        .order("name", { ascending: true });
      if (error) throw error;
      const all = (lines || []) as { id: string; name: string }[];
      const allowed: string[] = operatorAcctQ.data?.line_ids ?? [];
      // Operators MUST be scoped to their account's lines. If account row is
      // missing or empty, show nothing instead of falling back to all lines.
      if (isOperator) return all.filter((l) => allowed.includes(l.id));
      if (!allowed || allowed.length === 0) return all;
      return all.filter((l) => allowed.includes(l.id));
    },
    enabled: !operatorAcctQ.isLoading && (!isOperator || !!operatorAcctQ.data),
  });

  // Auto-select first allowed line; clear stale stored line.
  useEffect(() => {
    const list = linesQ.data;
    if (!list) return;
    if (list.length >= 1 && (!line || !list.some((l) => l.name === line))) {
      setLine(list[0].name);
    }
  }, [linesQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lock tabletId from the operator account label (e.g. "Tablet 4" -> "4")
  useEffect(() => {
    if (!isOperator) return;
    const lbl = operatorAcctQ.data?.label || "";
    const m = lbl.match(/(\d+)/);
    if (m && m[1] !== tabletId) setTabletId(m[1]);
  }, [isOperator, operatorAcctQ.data?.label]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentLineRecord = useMemo(() => {
    if (!normalizeLineName(line)) return null;
    return (linesQ.data || []).find((l) => lineNamesMatch(l.name, line)) ?? null;
  }, [linesQ.data, line]);

  const currentLineId = currentLineRecord?.id ?? null;
  const canonicalLineName = currentLineRecord?.name ?? line.trim();

  const sessionQ = useQuery({
    enabled: !!canonicalLineName,
    queryKey: ["lps-session", canonicalLineName, shift, activeSessionDate],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("production_sessions")
        .select("id, line, leader_name, locked, notes, intouch_good_total")
        .eq("session_date", activeSessionDate)
        .eq("shift", shift);
      if (error) throw error;
      return (data || []).find((row: any) => lineNamesMatch(row.line, canonicalLineName)) ?? null;
    },
    refetchInterval: 30_000,
  });

  const lineIdQ = useQuery({
    enabled: !!canonicalLineName,
    queryKey: ["lps-line-id", canonicalLineName],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("lines").select("id").eq("name", canonicalLineName).maybeSingle();
      if (error) throw error;
      return (data?.id as string) ?? null;
    },
    staleTime: 5 * 60_000,
  });

  const itemsQ = useQuery({
    enabled: !!sessionQ.data?.id,
    queryKey: ["lps-items", sessionQ.data?.id],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("production_items")
        .select("id, sku_id, sku_code_text, target_qty, planned_qty, actual_qty, intouch_qty, notes, display_order, created_at, updated_at, sku:sku_products(code, name)")
        .eq("session_id", sessionQ.data!.id)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      // One card per scheduled row (no dedup by sku_id — duplicates were
      // hiding scheduled SKUs on lines with repeat orders). Prefer manually
      // entered actual_qty; fall back to iTouching's live count only when
      // operator hasn't submitted anything yet so #6 (save syncs KPI + bar).
      return (data || []).map((r: any) => {
        const actualNum = Number(r.actual_qty ?? 0);
        const intouchNum = r.intouch_qty == null ? 0 : Number(r.intouch_qty);
        return {
          id: r.id,
          sku_id: r.sku_id,
          // Um cartão desta linha entrado à mão traz o produto em `sku_code_text`
          // e `sku_id` a NULL. O ecrã da própria linha mostrava "—" no lugar do
          // produto, ao lado da quantidade que o operador acabara de registar.
          code: r.sku?.code || r.sku_code_text || "—",
          name: r.sku?.name || r.sku_code_text || "—",
          target_qty: plannedItemTarget(r),
          actual_qty: actualNum > 0 ? actualNum : intouchNum,
          intouch_qty: r.intouch_qty == null ? null : Number(r.intouch_qty),
          is_off_plan: isOffPlanProductionItem(r),
          display_order: Number(r.display_order ?? 0),
          // Levado até ao fim de propósito: é daqui que sai a idade da última
          // entrada. Sem isto o campo vinha na consulta e morria neste `map`, e
          // o rodapé dizia "nothing entered yet" numa linha a produzir.
          updated_at: r.updated_at ?? null,
        } as ItemRow;
      });
    },
    refetchInterval: 15_000,
  });

  // RAG Weekly plan for this line/shift/today — drives the displayed target
  const ragPlanQ = useLineShiftTarget({
    line: canonicalLineName,
    date: activeSessionDate,
    shift,
    matchLine: (rowLine) => lineNamesMatch(rowLine, canonicalLineName),
    refetchIntervalMs: 15_000,
  });

  // Realtime: refresh when RAG Weekly changes for this line/shift/today
  useEffect(() => {
    const channel = supabase
      .channel(`lps_rag_sync_${canonicalLineName}_${shift}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rag_weekly_entries" },
        (payload) => {
          const row: any = (payload as any).new ?? (payload as any).old ?? {};
          if (!row.entry_date) {
            qc.invalidateQueries({ queryKey: ragPlanQ.queryKey as unknown as unknown[] });
            return;
          }
          if (row.entry_date === activeSessionDate && lineNamesMatch(row.line, canonicalLineName) && row.shift === shift) {
            qc.invalidateQueries({ queryKey: ragPlanQ.queryKey as unknown as unknown[] });
            qc.invalidateQueries({ queryKey: ["lps-items", sessionQ.data?.id] });
            toast.info("Target updated");
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc, canonicalLineName, shift, activeSessionDate, sessionQ.data?.id]);

  const items = itemsQ.data || [];

  const totals = useMemo(() => {
    const ragTotal = ragPlanQ.data || 0;
    // RAG Weekly plan_qty is the single source of truth for the shift target.
    const target = ragTotal;
    // Actual = operator-submitted total (sum of production_items.actual_qty).
    // iTouching's live estimate is shown separately and never mixed into target/gap/pct.
    const actual = items.reduce((s, it: any) => s + (Number(it.actual_qty) || 0), 0);
    const remaining = Math.max(0, target - actual);
    const pct = target > 0 ? (actual / target) * 100 : 0;
    return { target, actual, remaining, pct };
  }, [items, ragPlanQ.data]);

  /**
   * Quanto do turno já passou — o denominador que faltava a este ecrã.
   *
   * O tablet comparava o acumulado com o plano do TURNO INTEIRO e pintava a
   * moldura abaixo de 80%. Às 11h de um turno que abre às 6h e fecha às 18h,
   * uma linha exactamente a horas lê 41,6% e fica vermelha — durante cerca de
   * dez das doze horas, todos os dias, no ecrã onde os números são escritos.
   * É o mesmo erro que o board corrigiu em ee062e29 e que aqui sobreviveu.
   *
   * A janela sai de `getShiftWindows(activeSessionDate)` e não do turno
   * corrente: esta página deixa escolher o turno, e `getCurrentShiftEnd(now)`
   * responderia sobre outro. `shiftClockPct` fecha nas duas pontas, por isso um
   * turno já fechado dá 100 — o plano todo era devido — e um ainda por abrir dá
   * zero.
   */
  const shiftWindow = useMemo(() => {
    const w = getShiftWindows(activeSessionDate);
    return shift === "DAY" ? { start: w.dayStart, end: w.dayEnd } : { start: w.nightStart, end: w.nightEnd };
  }, [activeSessionDate, shift]);

  const elapsedPct = useMemo(
    () => shiftClockPct(shiftWindow.start, shiftWindow.end, now),
    [shiftWindow, now],
  );

  /** A mesma leitura, e a mesma cor, que o board e o ecrã de parede. */
  const reading = useMemo(
    () => lineReading({ target: totals.target, actual: totals.actual, elapsedPct }),
    [totals.target, totals.actual, elapsedPct],
  );

  /**
   * Há quanto tempo alguém escreveu isto.
   *
   * O ecrã de parede diz-lo desde que foi corrigido; este, que é onde os números
   * são ESCRITOS, imprimia a percentagem sozinha. A diferença entre "a linha fez
   * isto" e "alguém disse isto há três horas" não estava em lado nenhum, e quem
   * pega no tablet a meio do turno não tem como a adivinhar.
   *
   * A ressalva é a mesma da parede: `updated_at` é mexido por qualquer escrita na
   * linha, não só pela do operador. Hoje é dele — a sincronização do iTouching que
   * também lhe tocaria está desligada por decisão de um admin — mas se voltar a
   * ser ligada este número passa a envelhecer mais devagar do que a entrada real.
   */
  const entryAge = useMemo(
    () => lastEntryAgeMinutes(items.map((it) => it.updated_at), now),
    [items, now],
  );

  const intouchLive = Number((sessionQ.data as any)?.intouch_good_total ?? 0);
  const plannedItemCount = items.filter((it) => !it.is_off_plan).length;


  const updateActual = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: number }) => {
      const { error } = await (supabase as any)
        .from("production_items")
        .update({ actual_qty: value })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      // Narrow invalidation to this session only — avoids re-fetching every tablet view.
      qc.invalidateQueries({ queryKey: ["lps-items", sessionQ.data?.id] });
      toast.success("Saved");
    },
    onError: (e: any) => toast.error(e.message || "Failed to save"),
  });

  const syncSkus = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("intouch-sync-production", {
        body: { session_date: activeSessionDate, shift, line: canonicalLineName, force: true, debug_discover: true },
      });
      if (error) throw error;
      // invoke() only raises on 400 and up. This function refuses with a 200 body
      // when the sync flag is off, and it has been off since 29/07 — so without this
      // the button reported a sync that never happened. See src/lib/functionRefusal.ts.
      const refusal = refusalMessage(data);
      if (refusal) throw new Error(refusal);
      return data;
    },
    onSuccess: () => {
      setLastSyncAt(new Date());
      qc.invalidateQueries({ queryKey: ["lps-session", canonicalLineName, shift, activeSessionDate] });
      qc.invalidateQueries({ queryKey: ["lps-items", sessionQ.data?.id] });
      toast.success("SKUs synced from iTouching");
    },
    onError: (e: any) => toast.error(e.message || "Sync failed"),
  });

  // Is this line mapped to an iTouching machine? Lines without a mapping
  // (e.g. Capsules Machine 1/2) are maintenance-only terminals.
  // IMPORTANT: wait for linesQ so name-based matching (Filler Line N ↔ Line N)
  // can resolve. Re-key on linesQ data length so a late lines fetch re-runs the
  // matcher rather than leaving a stale "not mapped" verdict cached.
  const intouchMapQ = useQuery({
    enabled: !!canonicalLineName && !linesQ.isLoading,
    queryKey: [
      "lps-intouch-map",
      currentLineId,
      canonicalLineName,
      (linesQ.data || []).length,
    ],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("intouch_machine_map")
        .select("intouch_machine_id, intouch_machine_name, machine_name, active, line_id");
      if (error) throw error;
      const rows = (data || []) as Array<{
        intouch_machine_id: string | null;
        intouch_machine_name: string | null;
        machine_name: string | null;
        active: boolean;
        line_id: string | null;
      }>;
      const mappedRow = rows.find((row) => {
        const mappedLine = (linesQ.data || []).find((l) => l.id === row.line_id);
        return (
          (!!currentLineId && row.line_id === currentLineId) ||
          lineNamesMatch(mappedLine?.name, canonicalLineName) ||
          lineNamesMatch(row.intouch_machine_name, canonicalLineName) ||
          lineNamesMatch(row.machine_name, canonicalLineName)
        );
      });
      return mappedRow
        ? { ...mappedRow, has_active_machine: !!mappedRow.active && !!mappedRow.intouch_machine_id }
        : null;
    },
  });
  const hasActiveItouchMachine = !!intouchMapQ.data?.has_active_machine;
  const hasItouchMapping = intouchMapQ.data !== null && intouchMapQ.data !== undefined;
  const hasItouch = hasItouchMapping;

  // Auto-pull live actuals from iTouching for THIS line/shift so the operator
  // screen reflects real production without waiting for the global cron.
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  useEffect(() => {
    if (!canonicalLineName || !sessionQ.data?.id || !hasActiveItouchMachine) return;
    let cancelled = false;
    const runOnce = async (): Promise<boolean> => {
      try {
        if (cancelled) return false;
        setLastSyncAt(new Date());
        // Re-read the session row so we can decide whether to retry before
        // flagging "unavailable".
        const { data: fresh } = await (supabase as any)
          .from("production_sessions")
          .select("intouch_good_total")
          .eq("id", sessionQ.data!.id)
          .maybeSingle();
        const got = fresh?.intouch_good_total;
        const missing = got === null || got === undefined;
        qc.invalidateQueries({ queryKey: ["lps-session", canonicalLineName, shift, activeSessionDate] });
        qc.invalidateQueries({ queryKey: ["lps-items", sessionQ.data?.id] });
        qc.invalidateQueries({ queryKey: ["lps-rag-plan", canonicalLineName, shift, activeSessionDate] });
        return missing;
      } catch { return true; }
    };
    const run = async () => {
      const missing = await runOnce();
      // One immediate retry when the machine IS mapped but iTouching returned
      // null — absorbs transient API blips before we show the amber warning.
      if (missing && !cancelled && hasActiveItouchMachine) {
        await new Promise((r) => setTimeout(r, 4000));
        if (!cancelled) await runOnce();
      }
    };
    run();
    const t = setInterval(run, 60_000);
    return () => { cancelled = true; clearInterval(t); };
  }, [canonicalLineName, shift, activeSessionDate, sessionQ.data?.id, hasActiveItouchMachine, qc]);

  // The "live count unavailable" warning is reserved for lines that have NO
  // iTouching mapping at all. When any mapping row exists, a null live count is
  // treated as a temporary sync condition and must not be shown to operators.
  const intouchGoodMissing = !!canonicalLineName && intouchMapQ.isFetched && !hasItouchMapping;

  // Per-shift observations (notes on production_sessions)
  const [notes, setNotes] = useState<string>("");
  useEffect(() => {
    setNotes(sessionQ.data?.notes ?? "");
  }, [sessionQ.data?.id, sessionQ.data?.notes]);

  const saveNotes = useMutation({
    mutationFn: async (value: string) => {
      if (!sessionQ.data?.id) throw new Error("No session");
      // Operators have no direct UPDATE policy on production_sessions; this
      // SECURITY DEFINER RPC lets them save observations on their own unlocked
      // line (and management roles anywhere) while touching only `notes`.
      const { error } = await (supabase.rpc as any)("save_session_notes", {
        _session_id: sessionQ.data.id, _notes: value,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["lps-session", canonicalLineName, shift, activeSessionDate] });
      toast.success("Observations saved");
    },
    onError: (e: any) => toast.error(e.message || "Failed to save observations"),
  });

  // Open downtimes for current line/shift/date
  const openDowntimesQ = useQuery({
    queryKey: ["lps-open-downtimes", line, shift, activeSessionDate],
    queryFn: async () => {
      const { dayStart, dayEnd, nightStart, nightEnd } = getShiftWindows(activeSessionDate);
      const winStart = shift === "DAY" ? dayStart : nightStart;
      const winEnd = shift === "DAY" ? dayEnd : nightEnd;
      const { data, error } = await (supabase as any)
        .from("downtime")
        .select("id, category, reason, started_at, line")
        .eq("line", canonicalLineName)
        .is("ended_at", null)
        .gte("started_at", winStart.toISOString())
        .lt("started_at", winEnd.toISOString())
        .not("category", "in", '("WO Request","Maintenance")')
        .order("started_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).filter((d: any) => lineNamesMatch(d.line, canonicalLineName)) as Array<{
        id: string;
        category: string | null;
        reason: string | null;
        started_at: string;
      }>;
    },
    refetchInterval: 30_000,
  });

  const openEditor = useCallback((row: ItemRow) => {
    if (!canEdit) {
      toast.error("Read-only");
      return;
    }
    setEditing(row);
    setPad(String(row.actual_qty || ""));
    setPadFresh(true); // first key press replaces the pre-filled value (#5)
  }, [canEdit]);

  const padPress = useCallback((k: string) => {
    if (k === "C") { setPad(""); setPadFresh(false); return; }
    if (k === "←") { setPad((p) => p.slice(0, -1)); setPadFresh(false); return; }
    setPad((p) => {
      // Fresh entry after opening editor: first digit replaces pre-filled value
      if (padFresh) return k === "." ? "0." : k;
      if (k === "." && p.includes(".")) return p;
      if (p.length >= 9) return p;
      return p === "0" && k !== "." ? k : p + k;
    });
    setPadFresh(false);
  }, [padFresh]);

  const saveEditor = async () => {
    if (!editing) return;
    const v = Number(pad);
    if (!Number.isFinite(v) || v < 0) {
      toast.error("Invalid value");
      return;
    }
    await updateActual.mutateAsync({ id: editing.id, value: v });
    setEditing(null);
  };

  // #12 Reorder / delete SKU cards — admin / manager only.
  // Operators must NOT be able to change the production sequence,
  // since it silently alters what iTouching shows as the next job.
  const canManageSkus = role === "admin" || role === "manager" || role === "maintenance_manager";
  // Operators are allowed to reorder SKUs on their line so they can sequence the next job themselves.
  const canReorderSkus = canManageSkus || role === "operator";
  const deleteItem = useMutation({
    mutationFn: async (id: string) => {
      await (supabase as any).from("production_blender_entries").delete().eq("production_item_id", id);
      const { error } = await (supabase as any).from("production_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["lps-items", sessionQ.data?.id] });
      toast.success("SKU removed from shift");
    },
    onError: (e: any) => toast.error(e.message || "Failed to remove SKU"),
  });
  const moveItem = useMutation({
    mutationFn: async ({ id, direction }: { id: string; direction: "up" | "down" }) => {
      const arr = [...(itemsQ.data || [])];
      const idx = arr.findIndex((r) => r.id === id);
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= arr.length) return;
      // Assign sequential display_order based on new positions
      [arr[idx], arr[swapIdx]] = [arr[swapIdx], arr[idx]];
      await Promise.all(
        arr.map((r, i) =>
          (supabase as any).from("production_items").update({ display_order: i }).eq("id", r.id),
        ),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lps-items", sessionQ.data?.id] }),
    onError: (e: any) => toast.error(e.message || "Failed to reorder"),
  });

  return (
    <div className="min-h-screen bg-background p-3 md:p-6 select-none">
      {/* Header */}
      <Card className="mb-4">
        <CardContent className="p-3 md:p-4 flex flex-wrap items-center gap-3">
          <img
            src={appliedLogo}
            alt="Applied Nutrition"
            className="h-10 md:h-12 w-auto rounded-md object-cover shrink-0"
          />
          {!isOperator && (
            <Button variant="ghost" size="lg" onClick={() => navigate("/")}>
              <ArrowLeft className="h-5 w-5 mr-2" /> Exit
            </Button>
          )}

          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Line</span>
            {isOperator ? (
              <Badge className="h-12 px-4 text-xl font-bold">{line || "—"}</Badge>
            ) : (
              <Select value={line} onValueChange={setLine}>
                <SelectTrigger className="h-12 min-w-[180px] text-lg">
                  <SelectValue placeholder="Select line" />
                </SelectTrigger>
                <SelectContent>
                  {(linesQ.data || []).map((l) => (
                    <SelectItem key={l.id} value={l.name} className="text-lg">
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {isOperator ? (
            <Badge className="h-12 px-4 text-xl font-bold" variant="secondary">{shift}</Badge>
          ) : (
            <div className="flex gap-1">
              {(["DAY", "NIGHT"] as Shift[]).map((s) => (
                <Button
                  key={s}
                  size="lg"
                  variant={shift === s ? "default" : "outline"}
                  onClick={() => setShift(s)}
                  className="h-12 px-6"
                >
                  {s}
                </Button>
              ))}
            </div>
          )}
          <Badge variant="outline" className="h-10 px-3 text-sm">
            {activeSessionDate}
          </Badge>
          {/* Asset scope toggle: report problem for Line or Sealer/Printer */}
          <div className="flex gap-1" data-testid="asset-scope-toggle">
            <Button
              size="lg"
              variant={assetScope === "line" ? "default" : "outline"}
              onClick={() => setAssetScope("line")}
              className="h-12 px-4"
            >
              Line
            </Button>
            <Button
              size="lg"
              variant={assetScope === "sealer_printer" ? "default" : "outline"}
              onClick={() => setAssetScope("sealer_printer")}
              className="h-12 px-4"
            >
              Sealer / Printer
            </Button>
          </div>
          {/* Tablet selector removed — each operator login is bound to its own tablet/line */}
          {isOperator && (
            targetUnlock ? (
              <Button
                size="lg"
                variant="outline"
                className="h-12 border-success/60 text-success-strong"
                onClick={() => setTargetUnlock(null)}
                title="Click to lock again"
              >
                <Unlock className="h-5 w-5 mr-2" />
                Target ({targetUnlock.name})
              </Button>
            ) : (
              <Button
                size="lg"
                className="h-12 bg-primary text-primary-foreground hover:bg-primary/90 shadow-md"
                onClick={() => setPinOpen(true)}
              >
                <Lock className="h-5 w-5 mr-2" />
                Show Target
              </Button>
            )
          )}

          {/* flex-wrap, not just on the parent. The header card wraps, but this group
              did not, so its children formed one indivisible ~1148px row: below 1440px
              the tail of it — the clock, Sync SKUs, Kiosk and Sign out — was cut off by
              the `overflow-x: hidden` safety net in index.css, with no scrollbar and no
              clipped edge to hint at it. Measured on a 390px phone: 17 elements past the
              viewport, Sign out reaching 1016px. On an 820px line tablet: 10, including
              Sign out. See e2e/every-screen-empty.spec.ts. */}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3 min-w-0">
            <SyncStatusIndicator
              isSyncing={itemsQ.isFetching || ragPlanQ.isFetching || sessionQ.isFetching || updateActual.isPending}
              error={updateActual.error || itemsQ.error || ragPlanQ.error}
              label={isOperator ? "" : "Sync"}
              className={isOperator ? "px-1.5 py-0.5 text-2xs [&_span]:hidden" : ""}
            />

            <Button
              size="lg"
              className="h-12 bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              onClick={() => setRequestOpen(true)}
              disabled={!line}
            >
              <AlertTriangle className="h-5 w-5 mr-2" />
              Request Maintenance
            </Button>
            {/* #11 Chat access on Operator screen */}
            {canUseLineChat(role) && <LineChatButton />}
            <Button variant="outline" size="lg" onClick={toggleKiosk} className="h-12">
              {isFullscreen ? <Minimize2 className="h-5 w-5 mr-2" /> : <Maximize2 className="h-5 w-5 mr-2" />}
              {isFullscreen ? "Exit Kiosk" : "Kiosk"}
            </Button>
            {!isOperator && (
              <Button
                variant="outline"
                size="lg"
                className="h-12"
                disabled={syncSkus.isPending || !line}
                onClick={() => syncSkus.mutate()}
              >
                {syncSkus.isPending ? "Syncing…" : "Sync SKUs"}
              </Button>
            )}
            <div className="flex items-center gap-2 text-2xl font-figure">
              <Clock className="h-6 w-6" />
              {now.toLocaleTimeString("en-GB", { hour12: false })}
            </div>
            <Button
              variant="outline"
              size="lg"
              className="h-12"
              onClick={async () => { await signOut(); navigate("/login"); }}
            >
              <LogOut className="h-5 w-5 mr-2" />
              Sign out
            </Button>
          </div>
        </CardContent>
      </Card>

      {!line && (
        <Card>
          <CardContent className="p-10 text-center text-muted-foreground text-lg">
            Select a line to begin.
          </CardContent>
        </Card>
      )}

      {line && linesQ.data && currentLineId && intouchMapQ.isFetched && !hasItouchMapping && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="p-10 text-center space-y-2">
            <div className="text-2xl font-semibold">Maintenance terminal</div>
            <div className="text-muted-foreground">
              <span className="font-medium">{line}</span> is not mapped to iTouching.
              <br />Use <strong>Request Maintenance</strong> above to open a maintenance order.
              No production tracking is available for this line.
            </div>
          </CardContent>
        </Card>
      )}

      {line && hasItouch && (
        <DailyTargetCard
          line={canonicalLineName || line}
          entryDate={activeSessionDate}
          shift={shift}
          canEdit={canEdit}
        />
      )}

      {line && hasItouch && !ragPlanQ.isLoading && (ragPlanQ.data ?? 0) <= 0 && (
        <Card className="border-warning/40 bg-warning/5">
          <CardContent className="p-4 text-sm text-warning-strong">
            No RAG Weekly target set for <span className="font-medium">{line}</span> · {shift} · {activeSessionDate}. Ask your manager to add it or import from iTouching. You can still record Actual above.
          </CardContent>
        </Card>
      )}

      {line && hasItouch && (ragPlanQ.data ?? 0) > 0 && !sessionQ.isLoading && !sessionQ.data && (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <div className="text-xl font-semibold">No session yet for {line} – {shift}</div>
            <div className="text-muted-foreground">
              RAG plan = {(ragPlanQ.data ?? 0).toLocaleString("en-US")}. Start the shift to begin tracking actuals.
            </div>
            <Button
              className="h-12"
              onClick={async () => {
                const { error } = await (supabase as any)
                  .from("production_sessions")
                  .upsert(
                    { session_date: activeSessionDate, line: canonicalLineName, shift, notes: "[Started from tablet]" },
                    { onConflict: "session_date,line,shift" },
                  );
                if (error) { toast.error(error.message); return; }
                qc.invalidateQueries({ queryKey: ["lps-session", canonicalLineName, shift, activeSessionDate] });
                toast.success("Shift started");
              }}
            >
              Start shift
            </Button>
          </CardContent>
        </Card>
      )}


      {intouchGoodMissing && (
        <Card className="mb-3 border-warning/50 bg-warning/10">
          <CardContent className="p-3 flex items-start gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 mt-0.5 text-warning-strong shrink-0" />
            <div className="flex-1 text-warning-strong">
              <strong>iTouching machine not mapped</strong> for {line}. Current Shift will show 0 until this line is mapped in iTouching Settings → Machine Map.
            </div>
          </CardContent>
        </Card>
      )}

      {hasItouch && sessionQ.data && (ragPlanQ.data ?? 0) > 0 && (
        <>



          {/* KPI — Production Performance style (hidden for operators until unlocked by leader PIN) */}
          {(!isOperator || targetUnlock) && (<>
          {/* KPI — Production Performance style */}
          {(() => {
            const eff = totals.pct;
            const gap = totals.actual - totals.target;
            /* Era `border-success` — sem o `-l`, com `border-l-4` a seguir, isto
                pintava a moldura INTEIRA do cartão de verde ou de vermelho. Um cartão
                contornado a cor grita mais alto do que o número que ele existe para
                mostrar, que é o problema que a barra resolve. */
            /* A cor sai do relógio, e não de `eff >= 100 / 80` escrito aqui. Eram
               limiares próprios desta página, e diziam vermelho a meio de um turno
               por causa das horas que ninguém ainda tinha trabalhado. */
            const band = reading.kind === "SCORED" ? reading.band : null;
            const railState: RailState = band === "GO" ? "go" : band === "HOLD" ? "hold" : band === "STOP" ? "stop" : "idle";
            const headerBg = band === "GO" ? "bg-success/15" : band === "HOLD" ? "bg-warning/15" : band === "STOP" ? "bg-destructive/15" : "bg-muted";
            const headerText = band === "GO" ? "text-success-strong" : band === "HOLD" ? "text-warning-strong" : band === "STOP" ? "text-destructive-strong" : "text-muted-foreground";
            return (
              <Card className={cn("mb-4 overflow-hidden", railEdge(railState))}>
                <div className={cn("px-4 py-2 flex items-center justify-between", headerBg, headerText)}>
                  <div className="font-semibold">{line}</div>
                  <div className="text-xs">{sessionQ.data.leader_name ?? "—"} · {shift}</div>
                </div>
                <CardContent className="p-4 md:p-6 flex items-center gap-6 flex-wrap">
                  <CircularProgress value={eff} size={120} strokeWidth={10} />
                  <div className="flex-1 min-w-[200px] space-y-1 text-base md:text-lg">
                    <div className="flex justify-between"><span className="text-muted-foreground">Target</span><span className="font-semibold tabular-nums">{totals.target.toLocaleString("en-US")}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Actual Produced</span><span className="font-semibold tabular-nums text-primary">{totals.actual.toLocaleString("en-US")}</span></div>
                    {!isOperator && (
                      <div className="flex justify-between text-xs pt-1 border-t border-border/50 mt-1">
                        <span className="text-muted-foreground">Live Count (iTouching)</span>
                        <span className="font-medium tabular-nums text-muted-foreground">{intouchLive.toLocaleString("en-US")}</span>
                      </div>
                    )}
                    <div className="flex justify-between"><span className="text-muted-foreground">Gap</span><span className={cn("font-semibold tabular-nums", gap >= 0 ? "text-success-strong" : "text-destructive-strong")}>{gap.toLocaleString("en-US")}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Remaining</span><span className="font-semibold tabular-nums">{totals.remaining.toLocaleString("en-US")}</span></div>
                  </div>
                </CardContent>
              </Card>
            );
          })()}

          {/* Progress */}
          <Card className="mb-4">
            <CardContent className="p-4 md:p-6 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold">Shift progress</span>
                <span className="text-2xl font-bold tabular-nums">
                  {totals.pct.toFixed(1)}%
                </span>
              </div>
              <div className="h-5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full transition-all", reading.kind === "SCORED" ? BAND_BG[reading.band] : "bg-muted-foreground/30")}
                  style={{ width: `${Math.min(100, totals.pct)}%` }}
                />
              </div>
              {/* As duas parcelas que produzem a cor, ambas escritas. Sem o relógio
                  ao lado, "41,6%" a meio da manhã não diz se é atraso ou se é a
                  hora que é — e era com esse número sozinho que a barra ficava
                  vermelha. */}
              <div className="flex items-center justify-between text-sm text-muted-foreground tabular-nums">
                <span>Shift elapsed {elapsedPct.toFixed(0)}%</span>
                {reading.kind === "SCORED" && (
                  <span>
                    {BAND_STATUS[reading.band]}
                    {reading.band !== "GO" && ` · ${(elapsedPct - reading.attainedPct).toFixed(0)} pts behind the clock`}
                  </span>
                )}
              </div>
              {/* O que estes números SÃO. A parede diz-lo desde que foi corrigida
                  e este ecrã não dizia nada — e é aqui que eles são escritos, por
                  isso é aqui que a diferença entre "a linha fez isto" e "alguém
                  disse isto há três horas" se resolve indo perguntar. */}
              <div className="text-sm text-muted-foreground">
                Operator entries, not a live machine count
                {entryAge == null
                  ? " · nothing entered yet"
                  : ` · last entry ${entryAge} min ago`}
              </div>
              {sessionQ.data.leader_name && (
                <div className="text-sm text-muted-foreground">
                  Leader: <span className="font-medium">{sessionQ.data.leader_name}</span>
                </div>
              )}
            </CardContent>
          </Card>
          </>)}



          {/* SKU list */}
          <div className="grid gap-3 md:grid-cols-2">
            {items.length === 0 && !itemsQ.isLoading && (
              <Card className="md:col-span-2">
                <CardContent className="p-8 text-center text-muted-foreground">
                  No SKUs for this session.
                </CardContent>
              </Card>
            )}
            {items.map((it, idx) => {
              const effTarget = it.is_off_plan
                ? 0
                : it.target_qty > 0
                  ? it.target_qty
                  : (plannedItemCount > 0 ? Math.round((ragPlanQ.data || 0) / plannedItemCount) : 0);
              return (
                <SkuCard
                  key={it.id}
                  item={it}
                  effTarget={effTarget}
                  onOpen={openEditor}
                  hideTarget={isOperator && !targetUnlock}
                  lineId={lineIdQ.data ?? null}
                  lineName={canonicalLineName}
                  canManage={canManageSkus}
                  onMoveUp={canReorderSkus && idx > 0 ? () => moveItem.mutate({ id: it.id, direction: "up" }) : undefined}
                  onMoveDown={canReorderSkus && idx < items.length - 1 ? () => moveItem.mutate({ id: it.id, direction: "down" }) : undefined}
                  onDelete={canManageSkus ? () => {
                    void confirm({ title: `Remove ${it.code} from this shift?`, destructive: true, confirmText: "Remove" }).then((ok) => { if (ok) deleteItem.mutate(it.id); });
                  } : undefined}
                />
              );
            })}
          </div>

          {/* Production Input (per-SKU with optional blender split) */}
          {isOperator && sessionQ.data?.id && (
            <ProductionInputCard
              sessionId={sessionQ.data.id as string}
              sessionDate={activeSessionDate}
              line={canonicalLineName}
              shift={shift}
              ragPlanQty={ragPlanQ.data || 0}
              items={items.map((i) => ({
                id: i.id,
                sku_id: i.sku_id,
                code: i.code,
                name: i.name,
                target_qty: i.target_qty,
                actual_qty: i.actual_qty,
              }))}
              canEdit={canEdit}
            />
          )}

          {/* Shift observations */}
          <Card className="mt-4">
            <CardContent className="p-4 md:p-6 space-y-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-muted-foreground" />
                <span className="text-base font-semibold">Shift observations</span>
                <span className="text-xs text-muted-foreground ml-auto">
                  Downtime, problems, notes for this shift
                </span>
              </div>
              {(openDowntimesQ.data?.length ?? 0) > 0 && (
                <div className="space-y-1">
                  <div className="text-xs text-muted-foreground">Open downtimes:</div>
                  {openDowntimesQ.data!.map((d) => {
                    const started = new Date(d.started_at);
                    const hh = String(started.getHours()).padStart(2, "0");
                    const mm = String(started.getMinutes()).padStart(2, "0");
                    return (
                      <div key={d.id} className="text-sm text-muted-foreground">
                        {d.category || "Downtime"} — {d.reason || "—"} — started {hh}:{mm}
                      </div>
                    );
                  })}
                </div>
              )}
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="E.g. Filler 2 stopped 14:20–14:55 (sensor), changeover SKU-123→SKU-456 at 16:00…"
                className="min-h-[120px] text-base"
                readOnly={!canEdit}
              />
              <div className="flex justify-end">
                <Button
                  className="h-12 px-6"
                  onClick={() => saveNotes.mutate(notes)}
                  disabled={!canEdit || saveNotes.isPending || notes === (sessionQ.data?.notes ?? "")}
                >
                  <Save className="h-5 w-5 mr-2" />
                  Save observations
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Numpad editor */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl">
              {editing?.code}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                · Target {editing?.target_qty.toLocaleString("en-US")}
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg bg-muted p-4 text-right text-5xl font-figure min-h-[80px]">
              {pad || "0"}
            </div>
            {editing && editing.target_qty > 0 && (
              <div className="text-right text-sm text-muted-foreground">
                {((Number(pad || 0) / editing.target_qty) * 100).toFixed(1)}% of target
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "←"].map((k) => (
                <Button
                  key={k}
                  variant={k === "←" ? "secondary" : "outline"}
                  className="h-16 text-2xl"
                  onClick={() => padPress(k)}
                >
                  {k === "←" ? <Delete className="h-6 w-6" /> : k}
                </Button>
              ))}
            </div>
            <Button variant="outline" className="w-full h-12" onClick={() => { setPad(""); setPadFresh(false); }}>
              Clear
            </Button>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-12" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button className="h-12" onClick={saveEditor} disabled={updateActual.isPending}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RequestOrderDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        line={line}
        operatorLabel={operatorAcctQ.data?.label || `Tablet ${tabletId}`}
        assetScope={assetScope}
      />

      <PinDialog
        open={pinOpen}
        onOpenChange={setPinOpen}
        title="Unlock Target"
        description="Enter Line Leader PIN to reveal target & progress for this shift."
        onSuccess={async (eng) => {
          // Validate against the actual production_sessions record for this
          // exact line + date + shift (same source as the RAG target shown).
          // Only the leader assigned to THAT specific session can unlock.
          const { data: sessions, error } = await (supabase as any)
            .from("production_sessions")
            .select("line, leader_name")
            .eq("session_date", activeSessionDate)
            .eq("shift", shift);
          if (error) {
            toast.error(`Could not verify session leader: ${error.message}`);
            return;
          }
          const sessionRow = (sessions || []).find((r: any) =>
            lineNamesMatch(r.line, canonicalLineName)
          );
          if (!sessionRow) {
            toast.error(
              `No production session found for ${canonicalLineName} on this shift. Ask a supervisor to assign the shift leader first.`
            );
            return;
          }
          const sessionLeader = String(sessionRow.leader_name ?? "").trim().toLowerCase();
          const pinLeader = String(eng.name ?? "").trim().toLowerCase();
          if (!sessionLeader || sessionLeader !== pinLeader) {
            toast.error(
              `PIN not authorized for ${canonicalLineName} on this shift. Only the leader assigned to this shift can unlock the target.`
            );
            return;
          }
          setTargetUnlock(eng);
        }}
      />

      {confirmDialog}
    </div>
  );
}

const SkuCard = memo(function SkuCard({
  item,
  effTarget,
  onOpen,
  hideTarget = false,
  lineId = null,
  lineName = null,
  canManage = false,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  item: ItemRow;
  effTarget: number;
  onOpen: (row: ItemRow) => void;
  hideTarget?: boolean;
  lineId?: string | null;
  lineName?: string | null;
  canManage?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDelete?: () => void;
}) {
  const pct = effTarget > 0 ? (item.actual_qty / effTarget) * 100 : 0;
  const done = pct >= 100;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <Card
      onClick={() => onOpen({ ...item, target_qty: effTarget })}
      className={cn(
        "cursor-pointer active:scale-[0.99] transition relative",
        !hideTarget && done && "bg-success/10 border-success/40",
      )}
    >
      {canManage && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1" onClick={stop}>
          <Button
            size="icon"
            variant="outline"
            className="h-10 w-10 touch-manipulation"
            disabled={!onMoveUp}
            onClick={(e) => { e.stopPropagation(); onMoveUp?.(); }}
            title="Move up"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            className="h-10 w-10 touch-manipulation"
            disabled={!onMoveDown}
            onClick={(e) => { e.stopPropagation(); onMoveDown?.(); }}
            title="Move down"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            className="h-10 w-10 touch-manipulation text-destructive-strong hover:text-destructive-strong hover:bg-destructive/10"
            onClick={(e) => { e.stopPropagation(); onDelete?.(); }}
            title="Remove SKU"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      <CardContent className="p-5 md:p-6 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-mono font-bold text-base flex items-center gap-2">
              {item.code}
              {!hideTarget && item.target_qty === 0 && effTarget === 0 && (
                <Badge variant="secondary" className="text-2xs px-1.5 py-0">
                  Intouch
                </Badge>
              )}
            </div>
            <div className="text-sm text-muted-foreground truncate">{item.name}</div>
          </div>
          {!hideTarget && (
            <Badge variant="outline" className="text-base tabular-nums shrink-0">
              {effTarget === 0 ? "No plan" : `${pct.toFixed(0)}%`}
            </Badge>
          )}
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-3xl font-bold tabular-nums">
            {item.actual_qty.toLocaleString("en-US")}
          </span>
          {!hideTarget && (
            <span className="text-sm text-muted-foreground tabular-nums">
              / {effTarget.toLocaleString("en-US")}
            </span>
          )}
        </div>
        {!hideTarget && (
          <div className="h-3 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full transition-all", ragColor(pct))}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
        )}
        {lineId && item.sku_id && (
          <SkuSpeedPill
            lineId={lineId}
            skuId={item.sku_id}
            currentUph={effTarget > 0 ? effTarget / 8 : null}
            lineName={lineName}
          />
        )}
      </CardContent>
    </Card>
  );
});

// placeholder removed

function RequestOrderDialog({
  open,
  onOpenChange,
  line,
  operatorLabel,
  assetScope = "line",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  line: string;
  operatorLabel: string;
  assetScope?: "line" | "sealer_printer";
}) {
  const createWO = useCreateWorkOrder();
  const problemsQ = useActiveProblemDescriptions();
  const [problem, setProblem] = useState<string>("");
  const [customDesc, setCustomDesc] = useState<string>("");
  const [priority, setPriority] = useState<string>("high");
  const [machine, setMachine] = useState<string>("");
  const [requestedBy, setRequestedBy] = useState<string>("");
  const [lineStatus, setLineStatus] = useState<"stopped" | "running">("stopped");

  // Lookup line_id for the selected line name
  const lineQ = useQuery({
    enabled: open && !!line,
    queryKey: ["lps-req-line-id", line],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("lines").select("id").eq("name", line).maybeSingle();
      if (error) throw error;
      return data?.id as string | null;
    },
  });

  // Machines on this line (optional)
  const machinesQ = useQuery({
    enabled: open && !!lineQ.data,
    queryKey: ["lps-req-machines", lineQ.data],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("machines")
        .select("id, name, fixed_line, current_line, line")
        .or(`fixed_line.eq.${line},current_line.eq.${line},line.eq.${line}`);
      if (error) throw error;
      return (data || []) as { id: string; name: string }[];
    },
  });

  const filteredMachines = useMemo(() => {
    const list = machinesQ.data || [];
    const isSP = (n: string) => /sealer|printer/i.test(n);
    return assetScope === "sealer_printer" ? list.filter((m) => isSP(m.name)) : list.filter((m) => !isSP(m.name));
  }, [machinesQ.data, assetScope]);

  // Reset machine selection when scope changes
  useEffect(() => { setMachine(""); }, [assetScope]);

  const submit = async () => {
    const description = problem === "__custom__" || !problem ? customDesc.trim() : problem;
    if (!description) {
      toast.error("Please describe the problem");
      return;
    }
    try {
      await createWO.mutateAsync({
        requester_name: requestedBy.trim() || operatorLabel || "Operator",
        machine: machine || "",
        description,
        priority: lineStatus === "stopped" ? "high" : priority,
        line_id: lineQ.data || null,
        line_stopped: lineStatus === "stopped",
      } as any);
      toast.success("Maintenance order opened");
      onOpenChange(false);
      setProblem(""); setCustomDesc(""); setMachine(""); setRequestedBy(""); setPriority("high"); setLineStatus("stopped");
    } catch (e: any) {
      toast.error(e?.message || "Failed to open order");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="maintenance-dialog"
        className={dialogContentResponsive}
      >
        <DialogHeader>
          <DialogTitle className={dialogTitleResponsive}>
            <AlertTriangle className="h-5 w-5 sm:h-6 sm:w-6 text-destructive-strong shrink-0" />
            <span className="truncate">Request Maintenance — {line}</span>
          </DialogTitle>
        </DialogHeader>
        <ResponsiveDialogBody data-testid="maintenance-dialog-body">
          <div className="space-y-2">
            <Label className={dialogFieldLabelResponsive}>Line status</Label>
            <div
              data-testid="line-status-grid"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3"
            >
              <Button
                type="button"
                variant={lineStatus === "stopped" ? "default" : "outline"}
                className={`h-12 sm:h-14 text-sm sm:text-base whitespace-normal ${lineStatus === "stopped" ? "bg-destructive hover:bg-destructive/90 text-destructive-foreground" : ""}`}
                onClick={() => setLineStatus("stopped")}
              >
                🛑 Machine stopped
              </Button>
              <Button
                type="button"
                variant={lineStatus === "running" ? "default" : "outline"}
                className={`h-12 sm:h-14 text-sm sm:text-base whitespace-normal ${lineStatus === "running" ? "bg-warning hover:bg-warning/90 text-warning-foreground" : ""}`}
                onClick={() => { setLineStatus("running"); setPriority("medium"); }}
              >
                ⚙️ Running — needs maintenance
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <Label className={dialogFieldLabelResponsive}>Requested by</Label>
            <Input
              className={dialogControlResponsive}
              placeholder={operatorLabel || "Your name / tablet"}
              value={requestedBy}
              onChange={(e) => setRequestedBy(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label className={dialogFieldLabelResponsive}>Machine (optional)</Label>
            <Select value={machine || "__none__"} onValueChange={(v) => setMachine(v === "__none__" ? "" : v)}>
              <SelectTrigger className={dialogControlResponsive}><SelectValue placeholder="Any" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Any —</SelectItem>
                {filteredMachines.map((m) => (
                  <SelectItem key={m.id} value={m.name} className="text-base sm:text-lg">{m.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className={dialogFieldLabelResponsive}>Problem</Label>
            <Select value={problem} onValueChange={setProblem}>
              <SelectTrigger className={dialogControlResponsive}><SelectValue placeholder="Select problem" /></SelectTrigger>
              <SelectContent>
                {(problemsQ.data || []).map((p: any) => (
                  <SelectItem key={p.id} value={p.name} className="text-base sm:text-lg">{p.name}</SelectItem>
                ))}
                <SelectItem value="__custom__" className="text-base sm:text-lg">— Other (describe) —</SelectItem>
              </SelectContent>
            </Select>
            {(problem === "__custom__" || !problem) && (
              <Textarea
                className="min-h-[80px] text-base mt-2"
                placeholder="Describe the problem"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
              />
            )}
          </div>
        </ResponsiveDialogBody>
        <DialogFooter className={dialogFooterResponsive}>
          <Button variant="outline" className={dialogPrimaryActionResponsive} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            className={`${dialogPrimaryActionResponsive} bg-destructive hover:bg-destructive/90 text-destructive-foreground`}
            onClick={submit}
            disabled={createWO.isPending}
          >
            <Plus className="h-5 w-5 mr-2" /> {createWO.isPending ? "Opening…" : "Open Order"}
          </Button>
        </DialogFooter>
      </DialogContent>

    </Dialog>
  );
}
