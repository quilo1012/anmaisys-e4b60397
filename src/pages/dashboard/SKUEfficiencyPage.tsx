import { useMemo, useState } from "react";
import { skuStandardRate, formatStandardRate } from "@/lib/skuStandardRate";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Trophy, AlertTriangle, Download, Search, Gauge } from "lucide-react";
import { useSkuProducts } from "@/hooks/useProductionPlanner";
import { buildSkuCatalogue, identifyItemSku } from "@/lib/lineSku";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { fetchRowsByIds } from "@/lib/fetchRowsByIds";
import { plannedItemTarget } from "@/lib/productionPlanItems";

type Row = {
  /** The grouping key from `identifyItemSku` — a catalogue id or the typed text. */
  sku_key: string;
  sku_code: string;
  sku_name: string;
  category: string | null;
  /**
   * null when no rate was ever recorded — which is 208 of the active SKUs, because
   * `target_per_hour` defaults to 0 and the default was never filled in. Never 0:
   * see src/lib/skuStandardRate.ts.
   */
  upm_standard: number | null;
  line: string;
  target: number;
  actual: number;
  runs: number;
  /** Not in `sku_products`: the code is what somebody typed, unreconciled. */
  uncatalogued: boolean;
};

const RANGE_DAYS = [7, 30, 60, 90] as const;

function badgeForEff(eff: number) {
  if (eff >= 100) return <Badge className="bg-success hover:bg-success/90">{eff.toFixed(1)}%</Badge>;
  if (eff >= 85) return <Badge className="bg-warning hover:bg-warning/90">{eff.toFixed(1)}%</Badge>;
  return <Badge className="bg-destructive hover:bg-destructive/90">{eff.toFixed(1)}%</Badge>;
}

export default function SKUEfficiencyPage() {
  const [days, setDays] = useState<number>(30);
  const [line, setLine] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"eff_asc" | "eff_desc" | "gap_desc" | "runs_desc">("eff_asc");
  const [search, setSearch] = useState("");

  // Every SKU, active or not: a product deactivated last month still ran last
  // month, and this table is history.
  const { data: skus = [] } = useSkuProducts(false);
  const catalogue = useMemo(() => buildSkuCatalogue(skus), [skus]);

  const { data, isLoading } = useQuery({
    // The catalogue is part of the answer, so a ranking cannot be served from a
    // cache built before the SKUs arrived.
    queryKey: ["sku-efficiency", days, skus.length],
    queryFn: async () => {
      const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
      // Paged, because 90 days is 956 sessions against a cap of 1000 and the headroom
      // is forty rows. Unpaged, the sessions that fell off took their items with them.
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
      if (ids.length === 0) return [] as Row[];

      // The ranking's numerator. One `.in(...)` over these ids asked for 1367 rows and
      // was answered with 1000, oldest first — so September and October, 949.759 units,
      // were not in any figure on this page, and the 35kB of UUIDs in the query string
      // was a 414 waiting for the next few sessions to arrive.
      const items = await fetchRowsByIds<{
        session_id: string; sku_id: string | null; sku_code_text: string | null;
        target_qty: number | null; planned_qty: number | null; actual_qty: number | null; notes: string | null;
      }>(ids, (chunk, a, b) => supabase
        .from("production_items")
        .select("session_id, sku_id, sku_code_text, target_qty, planned_qty, actual_qty, notes")
        .in("session_id", chunk)
        .order("id", { ascending: true })
        .range(a, b));

      const agg = new Map<string, Row>();
      for (const it of items) {
        const s = sessionMap.get(it.session_id);
        if (!s) continue;
        // The product came from the embedded `sku_products` join, so anything the
        // import left unlinked was dropped by `if (!sku) continue` — 22 rows and
        // 29.325 units in the last 90 days, gone from the ranking without a word.
        // Now it resolves by code too, and what still does not resolve is a row
        // of its own under the code somebody typed.
        const id = identifyItemSku(
          { sku_id: it.sku_id, sku_code_text: it.sku_code_text, actual: 0, started_at: null, finished_at: null },
          catalogue,
        );
        if (!id) continue; // no product named in either column: nothing to rank
        const key = `${id.key}|${s.line}`;
        const target = plannedItemTarget(it);
        const actual = Number(it.actual_qty ?? 0);
        const prev = agg.get(key);
        if (prev) {
          prev.target += target;
          prev.actual += actual;
          prev.runs += 1;
        } else {
          agg.set(key, {
            sku_key: id.key,
            sku_code: id.code,
            sku_name: id.name,
            category: id.row?.category ?? null,
            // 0 is the column default, not a measured rate. See src/lib/skuStandardRate.ts.
            upm_standard: skuStandardRate(id.row?.target_per_hour),
            line: s.line,
            target,
            actual,
            runs: 1,
            uncatalogued: id.uncatalogued,
          });
        }
      }
      return Array.from(agg.values());
    },
  });

  const lines = useMemo(() => {
    const set = new Set<string>();
    (data ?? []).forEach((r) => set.add(r.line));
    return Array.from(set).sort();
  }, [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = (data ?? [])
      .filter((r) => (line === "all" ? true : r.line === line))
      .filter((r) => r.target > 0)
      .filter((r) =>
        q ? r.sku_code.toLowerCase().includes(q) || r.sku_name.toLowerCase().includes(q) : true,
      )
      .map((r) => ({
        ...r,
        eff: (r.actual / r.target) * 100,
        gap: r.actual - r.target,
      }));
    rows.sort((a, b) => {
      switch (sortBy) {
        case "eff_asc": return a.eff - b.eff;
        case "eff_desc": return b.eff - a.eff;
        case "gap_desc": return a.gap - b.gap;
        case "runs_desc": return b.runs - a.runs;
      }
    });
    return rows;
  }, [data, line, search, sortBy]);

  const worst = useMemo(
    () => [...filtered].filter((r) => r.eff < 85).sort((a, b) => a.eff - b.eff).slice(0, 5),
    [filtered],
  );
  const best = useMemo(
    () => [...filtered].filter((r) => r.eff >= 100).sort((a, b) => b.eff - a.eff).slice(0, 5),
    [filtered],
  );

  const exportXlsx = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("SKU Efficiency");
    ws.columns = [
      { header: "SKU", key: "sku_code", width: 16 },
      { header: "Product", key: "sku_name", width: 36 },
      { header: "Category", key: "category", width: 14 },
      { header: "Line", key: "line", width: 12 },
      { header: "Target", key: "target", width: 12 },
      { header: "Actual", key: "actual", width: 12 },
      { header: "Gap", key: "gap", width: 12 },
      { header: "Efficiency %", key: "eff", width: 14 },
      { header: "Runs", key: "runs", width: 8 },
      { header: "UPM Standard", key: "upm_standard", width: 14 },
      // Travels into the workbook too. A spreadsheet that drops the caveat is the
      // version that gets forwarded.
      { header: "In SKU Products", key: "reconciled", width: 16 },
    ];
    ws.getRow(1).font = { bold: true };
    filtered.forEach((r) =>
      ws.addRow({
        sku_code: r.sku_code,
        sku_name: r.sku_name,
        category: r.category ?? "",
        line: r.line,
        target: r.target,
        actual: r.actual,
        gap: r.gap,
        eff: Number(r.eff.toFixed(1)),
        runs: r.runs,
        upm_standard: r.upm_standard,
        reconciled: r.uncatalogued ? "NO — typed by hand" : "yes",
      }),
    );
    ws.getColumn("eff").numFmt = '0.0"%"';
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sku-efficiency-${days}d.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };


  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="SKU Efficiency Ranking"
          description="Actual against target by SKU and line, over the selected window."
          icon={<Gauge className="h-5 w-5" />}
        />
        <div className="flex flex-wrap items-end justify-end gap-3">
          <div className="flex flex-wrap gap-2">
            <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                {RANGE_DAYS.map((d) => <SelectItem key={d} value={String(d)}>{d} days</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={line} onValueChange={setLine}>
              <SelectTrigger className="w-40"><SelectValue placeholder="Line" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All lines</SelectItem>
                {lines.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={sortBy} onValueChange={(v: typeof sortBy) => setSortBy(v)}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="eff_asc">Efficiency ↑</SelectItem>
                <SelectItem value="eff_desc">Efficiency ↓</SelectItem>
                <SelectItem value="gap_desc">Biggest gap</SelectItem>
                <SelectItem value="runs_desc">Most runs</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={exportXlsx} disabled={!filtered.length}>
              <Download className="h-4 w-4 mr-2" /> Export XLSX
            </Button>

          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-destructive-strong">
                <AlertTriangle className="h-4 w-4" /> Bottom 5 — below 85%
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {worst.length === 0 && <p className="text-sm text-muted-foreground">No SKUs below target.</p>}
              {worst.map((r) => (
                <div key={`${r.sku_key}-${r.line}`} className="flex items-center justify-between gap-2 border-b last:border-b-0 pb-2 last:pb-0">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{r.sku_code} — {r.sku_name}</div>
                    <div className="text-xs text-muted-foreground">{r.line} • {r.runs} run{r.runs > 1 ? "s" : ""}</div>
                  </div>
                  {badgeForEff(r.eff)}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-success-strong">
                <Trophy className="h-4 w-4" /> Top 5 — at or above target
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {best.length === 0 && <p className="text-sm text-muted-foreground">No SKUs hitting 100%+ yet.</p>}
              {best.map((r) => (
                <div key={`${r.sku_key}-${r.line}`} className="flex items-center justify-between gap-2 border-b last:border-b-0 pb-2 last:pb-0">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{r.sku_code} — {r.sku_name}</div>
                    <div className="text-xs text-muted-foreground">{r.line} • {r.runs} run{r.runs > 1 ? "s" : ""}</div>
                  </div>
                  {badgeForEff(r.eff)}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base">All SKUs ({filtered.length})</CardTitle>
            <div className="relative w-64">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search SKU or product..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8"
              />
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Loading…</p>
            ) : filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No data in this range.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Line</TableHead>
                    <TableHead className="text-right">Target</TableHead>
                    <TableHead className="text-right">Actual</TableHead>
                    <TableHead className="text-right">Gap</TableHead>
                    <TableHead className="text-right">Eff.</TableHead>
                    <TableHead className="text-right">Runs</TableHead>
                    <TableHead className="text-right">UPM std</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={`${r.sku_key}-${r.line}`}>
                      <TableCell className="font-mono text-xs">
                        {/* Ranked, and marked. A code that is not in SKU Products
                            has no standard behind its UPM column and nothing links
                            it to the same product's other runs — the row is real,
                            and how much it can be trusted has to travel with it. */}
                        <span className={r.uncatalogued ? "italic text-warning-strong" : undefined}
                          title={r.uncatalogued ? "Not in SKU Products — typed by hand on the line. Reconcile the SKU in Production Control." : undefined}>
                          {r.sku_code}{r.uncatalogued ? " *" : ""}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[280px] truncate">{r.sku_name}</TableCell>
                      <TableCell>{r.line}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.target.toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.actual.toLocaleString()}</TableCell>
                      <TableCell className={`text-right tabular-nums ${r.gap < 0 ? "text-destructive-strong" : "text-success-strong"}`}>
                        {r.gap > 0 ? "+" : ""}{r.gap.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">{badgeForEff(r.eff)}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.runs}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatStandardRate(r.upm_standard)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
