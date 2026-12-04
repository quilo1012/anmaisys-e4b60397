import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calculator, Zap, Clock } from "lucide-react";
import { buildSkuCatalogue, identifyItemSku } from "@/lib/lineSku";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { fetchRowsByIds } from "@/lib/fetchRowsByIds";
import { plannedItemTarget } from "@/lib/productionPlanItems";

const SHIFT_MIN = 660; // available production minutes per shift

type SkuRow = { id: string; code: string; name: string; target_per_hour: number | null };

type Estimate = {
  line: string;
  upm: number; // units per minute (effective, blended actual/standard)
  source: "actual" | "standard";
  runs: number;
  minutes: number;
  shifts: number;
  remainderMin: number; // unused minutes in last shift
};

function fmtDuration(min: number) {
  if (!isFinite(min) || min <= 0) return "—";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function ProductionForecastPage() {
  const [search, setSearch] = useState("");
  const [skuId, setSkuId] = useState<string>("");
  const [qty, setQty] = useState<string>("");
  const [line, setLine] = useState<string>("any");
  const [calculated, setCalculated] = useState<{ sku: SkuRow; qty: number; line: string } | null>(null);

  const { data: skus = [] } = useQuery({
    queryKey: ["forecast-skus"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sku_products")
        .select("id, code, name, target_per_hour")
        .eq("active", true)
        .order("name");
      if (error) throw error;
      return (data ?? []) as SkuRow[];
    },
  });

  // Lines list (independent from estimates so dropdown is populated up-front)
  const { data: allLines = [] } = useQuery({
    queryKey: ["forecast-lines"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lines")
        .select("name")
        .order("name");
      if (error) throw error;
      return (data ?? []).map((l: any) => l.name as string);
    },
  });

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return skus
      .filter((s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))
      .slice(0, 8);
  }, [skus, search]);

  const { data: estimates, isFetching, refetch } = useQuery({
    queryKey: ["forecast", calculated?.sku.id, calculated?.qty, calculated?.line],
    enabled: !!calculated,
    queryFn: async (): Promise<Estimate[]> => {
      if (!calculated) return [];
      const { sku, qty, line: pickedLine } = calculated;
      const since = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);

      // target_per_hour is units/hour → convert to units/minute
      const stdUpm = Number(sku.target_per_hour ?? 0) / 60;

      // 1) Prefer real historical throughput from sku_line_speeds (Apr-Jun 2026 import)
      const { data: speeds } = await (supabase as any)
        .from("sku_line_speeds")
        .select("line_name, shift, avg_units_per_hour, total_sessions")
        .eq("sku_code", sku.code);
      const speedByLine = new Map<string, { uph: number; sessions: number }>();
      for (const s of (speeds ?? []) as Array<{ line_name: string; avg_units_per_hour: number; total_sessions: number | null }>) {
        const prev = speedByLine.get(s.line_name);
        // If both DAY and NIGHT exist for a SKU/line, blend by session count
        if (prev) {
          const totalSess = prev.sessions + (Number(s.total_sessions) || 0);
          const totalUnits = prev.uph * prev.sessions + Number(s.avg_units_per_hour) * (Number(s.total_sessions) || 0);
          speedByLine.set(s.line_name, {
            uph: totalSess > 0 ? totalUnits / totalSess : Number(s.avg_units_per_hour),
            sessions: totalSess,
          });
        } else {
          speedByLine.set(s.line_name, {
            uph: Number(s.avg_units_per_hour) || 0,
            sessions: Number(s.total_sessions) || 0,
          });
        }
      }

      // 2) Fallback: aggregate from production_sessions/items for the last 90 days
      const sessions = await fetchAllRows<{ id: string; line: string; session_date: string }>({
        range: (a, b) => supabase
          .from("production_sessions")
          .select("id, line, session_date")
          .gte("session_date", since)
          .order("session_date", { ascending: true })
          .order("id", { ascending: true })
          .range(a, b),
      });
      const sessionMap = new Map(sessions.map((s) => [s.id, s]));
      const ids = Array.from(sessionMap.keys());

      const perLine = new Map<string, { actual: number; target: number; runs: number }>();
      // A catalogue of one: the only question here is whether a row means THIS
      // SKU, so a text code that matches anything else stays out.
      const catalogue = buildSkuCatalogue([sku]);
      if (ids.length) {
        // `.eq("sku_id", sku.id)` alone left this SKU's own history short: a run
        // entered by hand on the line carries the code in `sku_code_text` with no
        // link, so the units it made were never part of the speed this forecast is
        // built on. The filter widens to "linked to this SKU, or unlinked at all"
        // — no code interpolated into a PostgREST expression — and the match by
        // code is settled here, by the same rule every other screen uses.
        // Chunked and paged: the ninety-day window is 956 sessions, which is 35kB of
        // UUIDs in one query string and more item rows than a single read is given.
        // The speed this forecast is built on was short by whatever fell off the end.
        const items = await fetchRowsByIds<{
          session_id: string; sku_id: string | null; sku_code_text: string | null;
          target_qty: number | null; planned_qty: number | null; actual_qty: number | null; notes: string | null;
        }>(ids, (chunk, a, b) => supabase
          .from("production_items")
          .select("session_id, sku_id, sku_code_text, target_qty, planned_qty, actual_qty, notes")
          .or(`sku_id.eq.${sku.id},sku_id.is.null`)
          .in("session_id", chunk)
          .order("id", { ascending: true })
          .range(a, b));
        for (const it of items) {
          const s = sessionMap.get(it.session_id);
          if (!s) continue;
          if (identifyItemSku(
            { sku_id: it.sku_id, sku_code_text: it.sku_code_text, actual: 0, started_at: null, finished_at: null },
            catalogue,
          )?.row?.id !== sku.id) continue;
          const target = plannedItemTarget(it);
          const actual = Number(it.actual_qty ?? 0);
          if (target <= 0 && actual <= 0) continue;
          const prev = perLine.get(s.line) ?? { actual: 0, target: 0, runs: 0 };
          prev.actual += actual;
          prev.target += target;
          prev.runs += 1;
          perLine.set(s.line, prev);
        }
      }

      // Decide which lines to forecast for
      const candidateLines = pickedLine === "any"
        ? Array.from(new Set([...allLines, ...perLine.keys(), ...speedByLine.keys()]))
        : [pickedLine];

      const rows: Estimate[] = [];
      for (const ln of candidateLines) {
        const hist = speedByLine.get(ln);
        const agg = perLine.get(ln);
        let upm = 0;
        let source: "actual" | "standard" = "standard";
        let runs = 0;

        if (hist && hist.uph > 0) {
          upm = hist.uph / 60;
          source = "actual";
          runs = hist.sessions;
        } else if (agg && agg.runs >= 2 && agg.actual > 0) {
          upm = agg.actual / (agg.runs * SHIFT_MIN);
          source = "actual";
          runs = agg.runs;
        } else {
          upm = stdUpm;
          source = "standard";
        }

        if (!upm || !isFinite(upm) || upm <= 0) continue;
        const minutes = qty / upm;
        const shifts = Math.ceil(minutes / SHIFT_MIN);
        const remainderMin = shifts * SHIFT_MIN - minutes;
        rows.push({ line: ln, upm, source, runs, minutes, shifts, remainderMin });
      }

      rows.sort((a, b) => a.minutes - b.minutes);
      return rows;
    },
  });

  const fastest = estimates && estimates.length ? estimates[0] : null;

  const onCalc = () => {
    const sku = skus.find((s) => s.id === skuId);
    const n = Number(qty.replace(/[,\s]/g, ""));
    if (!sku || !n || n <= 0) return;
    setCalculated({ sku, qty: n, line });
    setTimeout(() => refetch(), 0);
  };

  const lineOptions = allLines;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Production Forecast"
          description="Estimate how long a production run will take, from historical UPM and Time & Motion standards."
          icon={<Calculator className="h-5 w-5" />}
        />

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><Calculator className="h-4 w-4" /> Inputs</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-2 relative">
              <Label className="mb-1 block">Product</Label>
              <Input
                placeholder="Type product name or code…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setSkuId(""); }}
              />
              {!skuId && suggestions.length > 0 && (
                <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-md max-h-64 overflow-auto">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-muted text-sm"
                      onClick={() => { setSkuId(s.id); setSearch(`${s.code} — ${s.name}`); }}
                    >
                      <div className="font-medium">{s.code} — {s.name}</div>
                      <div className="text-xs text-muted-foreground">UPM std: {s.target_per_hour ?? "—"}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label className="mb-1 block">Quantity</Label>
              <Input
                inputMode="numeric"
                placeholder="e.g. 5000"
                value={qty}
                onChange={(e) => setQty(e.target.value.replace(/[^0-9,]/g, ""))}
              />
            </div>
            <div>
              <Label className="mb-1 block">Line (optional)</Label>
              <Select value={line} onValueChange={setLine}>
                <SelectTrigger><SelectValue placeholder="Any line" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any line</SelectItem>
                  {lineOptions.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-4">
              <Button onClick={onCalc} disabled={!skuId || !qty}>
                <Calculator className="h-4 w-4 mr-2" /> Calculate forecast
              </Button>
            </div>
          </CardContent>
        </Card>

        {calculated && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Estimate for {calculated.qty.toLocaleString()} × {calculated.sku.code} — {calculated.sku.name}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {isFetching && <p className="text-sm text-muted-foreground">Calculating…</p>}
              {!isFetching && (!estimates || estimates.length === 0) && (
                <p className="text-sm text-muted-foreground">
                  No historical runs and no UPM standard for this SKU. Set a standard in SKU Products to enable forecasting.
                </p>
              )}
              {!isFetching && estimates && estimates.map((e) => (
                <div key={e.line} className="rounded-md border p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium flex items-center gap-2">
                      {e.line}
                      {fastest && e.line === fastest.line && (
                        <Badge className="bg-success hover:bg-success/90 gap-1"><Zap className="h-3 w-3" /> Fastest</Badge>
                      )}
                      <Badge variant="outline" className="capitalize">{e.source}</Badge>
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <span className="text-muted-foreground">UPM: <span className="font-figure">{e.upm.toFixed(2)}</span></span>
                      <span className="text-muted-foreground">Runs: {e.runs}</span>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3 text-sm">
                    <div className="rounded bg-muted/40 p-2">
                      <div className="text-xs text-muted-foreground">Total time</div>
                      <div className="font-semibold flex items-center gap-1"><Clock className="h-3 w-3" /> {fmtDuration(e.minutes)}</div>
                    </div>
                    <div className="rounded bg-muted/40 p-2">
                      <div className="text-xs text-muted-foreground">Shifts needed</div>
                      <div className="font-semibold">{e.shifts} × {SHIFT_MIN}m</div>
                    </div>
                    <div className="rounded bg-muted/40 p-2">
                      <div className="text-xs text-muted-foreground">{e.shifts === 1 ? "Free time in shift" : "Last shift slack"}</div>
                      <div className="font-semibold">{fmtDuration(e.remainderMin)}</div>
                    </div>
                  </div>
                  {e.shifts > 1 && (
                    <div className="text-xs text-muted-foreground">
                      Plan:{" "}
                      {Array.from({ length: e.shifts }).map((_, i) => {
                        const isLast = i === e.shifts - 1;
                        const units = isLast
                          ? calculated.qty - Math.round(e.upm * SHIFT_MIN) * (e.shifts - 1)
                          : Math.round(e.upm * SHIFT_MIN);
                        return (
                          <span key={i} className="mr-2">
                            Shift {i + 1}: <span className="font-figure">{Math.max(0, units).toLocaleString()}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
