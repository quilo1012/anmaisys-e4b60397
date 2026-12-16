import { useState } from "react";
import { format, parseISO } from "date-fns";
import { Gauge, FileBarChart, History, Factory, RefreshCw, TrendingUp, Target, Timer, Package } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { ControlPlate, ControlField } from "@/components/ui/ControlPlate";
import { Button } from "@/components/ui/button";
import { DateRangeFilter, getPresetRange, type DateRange, type DateRangePreset } from "@/components/DateRangeFilter";
import { ShiftFilter, type ShiftValue } from "@/components/ShiftFilter";
import { Panel, QuickActions, NotYours, type Shortcut } from "@/components/dashboards/DashboardParts";
import { OutputHero, LossFacts, LineBoard, DayByDay } from "@/components/production/ProductionOverview";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { useReportSummary } from "@/hooks/useReportSummary";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Production's own dashboard: what the lines made against plan, and where time was lost.
 *
 * Production only (owner's decision, 16/12/2026): staffing and overtime live on the
 * Headcount board and the overtime screen, not here. Plan and made come from RAG Weekly
 * (`rag.view`), downtime from the work orders and quality from the actions recorded —
 * all through `useReportSummary`, so this page and Reports cannot disagree.
 */

const iso = (d: Date) => format(d, "yyyy-MM-dd");

const SHORTCUTS: Shortcut[] = [
  { label: "RAG Weekly", to: "/dashboard/rag-weekly", icon: Gauge, action: "rag.view" },
  { label: "Performance", to: "/dashboard/production-performance", icon: TrendingUp, action: "production.performance.view" },
  { label: "Smart Target", to: "/dashboard/smart-target", icon: Target, action: "smarttarget.view" },
  { label: "Fill speed matrix", to: "/dashboard/fill-speed-matrix", icon: Timer, action: "smarttarget.view" },
  { label: "SKU Products", to: "/dashboard/sku-products", icon: Package, action: "production.view" },
  { label: "Production Control", to: "/dashboard/shift-history", icon: History, action: "production.manage" },
  { label: "Reports", to: "/dashboard/reports", icon: FileBarChart, action: "reports.analytics" },
];

export default function ProductionDashboardPage() {
  const { role } = useAuth();
  const qc = useQueryClient();
  const [range, setRange] = useState<DateRange>(() => getPresetRange("7d"));
  const [preset, setPreset] = useState<DateRangePreset>("7d");
  const [shift, setShift] = useState<ShiftValue>("ALL");

  const today = iso(new Date());
  const from = iso(range.from ?? parseISO(today));
  const to = iso(range.to ?? parseISO(today));
  const mayOutput = can(role, "rag.view");

  return (
    <DashboardLayout>
      <PageHeader
        module="Production"
        title="Production Dashboard"
        description={`What the lines made against plan, and where time was lost · ${fmtRange(from, to)}`}
        icon={<Factory />}
      />

      <ControlPlate className="mb-5 grid grid-cols-2 gap-x-3 gap-y-3 sm:flex">
        <ControlField label="Period" className="min-w-0">
          <DateRangeFilter value={range} preset={preset} onChange={(r, p) => { setRange(r); setPreset(p); }} className="h-10 w-full sm:w-auto" />
        </ControlField>
        <ControlField label="Shift" className="min-w-0">
          <ShiftFilter value={shift} onChange={setShift} fill className="sm:w-auto" />
        </ControlField>
        <Button
          variant="outline"
          className="col-span-2 h-10 gap-1.5 self-end sm:col-span-1 sm:ml-auto"
          onClick={() => void qc.invalidateQueries({ queryKey: ["report-summary"] })}
          aria-label="Refresh all figures"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </ControlPlate>

      {mayOutput ? <Overview from={from} to={to} shift={shift} /> : <NotYours what="Output against plan" />}

      <section className="mt-8 space-y-3" aria-label="Go to">
        <h2 className="text-sm font-semibold text-muted-foreground">Go to</h2>
        <QuickActions items={SHORTCUTS} />
      </section>
    </DashboardLayout>
  );
}

function Overview({ from, to, shift }: { from: string; to: string; shift: ShiftValue }) {
  const { data, isLoading, error, refetch } = useReportSummary(from, to, shift);
  if (error) return <Panel title="Output" error={error} onRetry={() => void refetch()}>{null}</Panel>;
  const p = data?.production;
  return (
    <div className="space-y-4">
      <OutputHero p={p} loading={isLoading} />
      <LossFacts s={data} loading={isLoading} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <LineBoard lines={p?.byLine} loading={isLoading} />
        <DayByDay days={p?.byDay} loading={isLoading} />
      </div>
    </div>
  );
}

function fmtRange(from: string, to: string) {
  const f = format(parseISO(from), "dd/MM");
  const t = format(parseISO(to), "dd/MM");
  return f === t ? f : `${f} – ${t}`;
}
