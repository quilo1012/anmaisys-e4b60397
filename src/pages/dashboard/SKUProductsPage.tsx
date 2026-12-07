import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { useConfirm } from "@/hooks/useConfirm";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, Pencil, Upload, Search, Download, Eraser, Undo2, Boxes, MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import ExcelJS from "exceljs";
import { skuProductsWorkbook } from "@/lib/skuProductsWorkbook";
import { assertSkuRowsChanged, editedAllergens, skuDeleteError, skuUpdatePayload } from "@/lib/skuCatalog";
import { Switch } from "@/components/ui/switch";
import { UK_ALLERGENS, allergenMatches, ukAllergenOf } from "@/lib/ukAllergens";

function AllergenBadge({ raw }: { raw: string }) {
  const m = ukAllergenOf(raw);
  if (!m) return <Badge variant="outline" title={raw}>{raw}</Badge>;
  return <Badge className="border-transparent" style={{ backgroundColor: m.color, color: m.text }} title={raw}>{m.subLabel ? m.display : m.label}</Badge>;
}

interface Sku { id: string; code: string; name: string; category: string | null; target_per_hour: number | null; weight: number | null; active: boolean; allergens?: string[] | null }

type SkuImportRow = {
  code: string;
  name: string;
  category: string | null;
  target_per_hour: number;
  active: boolean;
};

const PAGE_SIZE = 50;

function parseCSV(text: string): Partial<Sku>[] {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .filter((l, index) => index !== 0 || !/^sep\s*=\s*[;,\t]/i.test(l.trim()));
  if (lines.length === 0) return [];
  // Auto-detect delimiter from the first rows: ; \t , (whichever appears most)
  const sample = lines.slice(0, 20).join("\n");
  const counts = { ";": (sample.match(/;/g) || []).length, "\t": (sample.match(/\t/g) || []).length, ",": (sample.match(/,/g) || []).length };
  const delim = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]) as string;
  const parseLine = (l: string): string[] => {
    const out: string[] = []; let cur = ""; let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === delim && !q) { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur); return out.map((s) => s.trim().replace(/^"|"$/g, ""));
  };
  const normalize = (value: string) => value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  const CODE_KEYS = ["sku", "code", "codigo", "cod", "item", "productcode", "itemcode", "artigo", "ref", "referencia", "uipartnumber", "partnumber", "partno"];
  const NAME_KEYS = ["name", "produto", "product", "nome", "descricao", "description", "designacao", "productdescription", "itemname", "itemdescription"];
  // Find header row within the first 15 lines (skips title/banner rows).
  let headerRow = 0;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const h = parseLine(lines[i]).map(normalize);
    if (h.some((c) => CODE_KEYS.includes(c)) || h.some((c) => NAME_KEYS.includes(c))) {
      headerRow = i; headers = h; break;
    }
  }
  if (!headers.length) headers = parseLine(lines[0]).map(normalize);
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));
  const iCode = idx(CODE_KEYS);
  const iName = idx(NAME_KEYS);
  const iCat = idx(["category", "categoria", "familia", "family", "machine", "maquina"]);
  const iTph = idx(["targetperhour", "target", "tph", "objetivo"]);
  const iWeight = idx(["weight", "peso", "partweight"]);
  const iCycle = idx(["standardcycletime", "cycletime", "cycle", "tempociclo"]);
  const iCav = idx(["cavities", "cavidades", "cav"]);
  const hasHeader = iCode >= 0 || iName >= 0;
  const byCode = new Map<string, Partial<Sku>>();
  const start = hasHeader ? headerRow + 1 : 0;


  for (let r = start; r < lines.length; r++) {
    const cols = parseLine(lines[r]);
    let code = hasHeader && iCode >= 0 ? cols[iCode] : cols[0];
    let name = hasHeader && iName >= 0 ? cols[iName] : cols[1];

    // ANPlaner exports can contain duplicate code columns: SKU;SKU;Description.
    if (code && name && normalize(code) === normalize(name) && cols[2]) name = cols[2];

    code = (code ?? "").trim();
    name = (name ?? "").trim();
    if (!code) continue;

    const num = (i: number) => (i >= 0 && cols[i] ? Number(String(cols[i]).replace(",", ".")) : NaN);
    const targetDirect = num(iTph);
    const cycle = num(iCycle); // seconds per cycle
    const cav = num(iCav);
    let tph: number = Number.isFinite(targetDirect) ? targetDirect : 0;
    if (!tph && Number.isFinite(cycle) && cycle > 0) {
      const cavities = Number.isFinite(cav) && cav > 0 ? cav : 1;
      tph = Math.round((3600 / cycle) * cavities);
    }
    const weight = num(iWeight);
    const row: Partial<Sku> = {
      code,
      name,
      category: iCat >= 0 ? cols[iCat] || null : null,
      target_per_hour: tph,
      weight: Number.isFinite(weight) ? weight : null,
      active: true,
    };

    const key = normalize(code);
    const previous = byCode.get(key);
    if (!previous || (!previous.name && row.name)) byCode.set(key, row);
  }
  return Array.from(byCode.values()).filter((row) => row.code && row.name);
}


function cellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v).trim();
  if (typeof v === "object") {
    const obj = v as { text?: string; result?: unknown; richText?: Array<{ text: string }>; hyperlink?: string };
    if (Array.isArray(obj.richText)) return obj.richText.map((r) => r.text ?? "").join("").trim();
    if (typeof obj.text === "string") return obj.text.trim();
    if (obj.result != null) return cellText(obj.result);
  }
  return String(v).trim();
}

async function parseXLSX(file: File): Promise<Partial<Sku>[]> {
  const buf = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const arr: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => { arr[col - 1] = cellText(cell.value); });
    if (arr.some((c) => c && c.length)) rows.push(arr.map((c) => c ?? ""));
  });
  if (!rows.length) return [];
  // Reuse the CSV parser by serialising back as a tab-delimited string.
  const tsv = rows.map((r) => r.map((c) => c.replace(/\t/g, " ")).join("\t")).join("\n");
  return parseCSV(tsv);
}

export default function SKUProductsPage() {
  const { confirm, confirmDialog } = useConfirm();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [editing, setEditingRaw] = useState<Partial<Sku> | null>(null);
  // What is typed in the allergens box; null until touched, so opening and saving a product
  // nobody has confirmed leaves it unconfirmed.
  const [allergenText, setAllergenText] = useState<string | null>(null);
  const [allergenConfirmed, setAllergenConfirmed] = useState<boolean | null>(null);
  const setEditing = (sku: Partial<Sku> | null) => {
    if (sku?.id !== editing?.id || !sku) {
      setAllergenText(null);
      setAllergenConfirmed(null);
    }
    setEditingRaw(sku);
  };
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInput = useRef<HTMLInputElement | null>(null);
  const [cleaning, setCleaning] = useState(false);

  const cleanupBatchSkus = async () => {
    if (!window.confirm("Remove all batch SKUs (e.g. 'CRE1KG - B9') and keep only the base (CRE1KG)?\n\nTheir production is moved to the base SKU with the batch kept in the Batch field. This cannot be undone (a backup exists).")) return;
    setCleaning(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rpc not in generated types
      const { data, error } = await (supabase as any).rpc("cleanup_batch_skus");
      if (error) throw error;
      const r = Array.isArray(data) ? data[0] : data;
      toast.success(`Done — ${r?.deleted ?? 0} batch SKUs removed, ${r?.repointed ?? 0} entries moved to base.`);
      qc.invalidateQueries({ queryKey: ["sku_products_all"] });
    } catch (e) {
      toast.error(`Failed: ${(e as Error)?.message ?? "unknown error"}`);
    } finally {
      setCleaning(false);
    }
  };

  const { data: all = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["sku_products_all"],
    queryFn: async () => {
      // Paginate: PostgREST caps each response at ~1000 rows, so fetch pages
      // until a short page is returned — otherwise SKUs beyond 1000 are hidden
      // (search finds nothing / list looks empty for later codes).
      const pageSize = 1000;
      const rows: Sku[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.from("sku_products").select("*").order("code").range(offset, offset + pageSize - 1);
        if (error) throw error;
        const page = (data ?? []) as Sku[];
        rows.push(...page);
        if (page.length < pageSize) break;
      }
      return rows;
    },
  });

  const filtered = useMemo(() => {
    const s = search.toLowerCase();
    return all.filter((p) => !s || p.code.toLowerCase().includes(s) || p.name.toLowerCase().includes(s) || p.allergens?.some((a) => allergenMatches(a, s)));
  }, [all, search]);
  const pageRows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  // BLOCO 158 adds the column; until then the rows have no `allergens` key and the field is hidden.
  const hasAllergens = all.some((p) => "allergens" in p);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  // The SKU already on the list under the code being typed, if there is one.
  //
  // The database refuses a repeated code and always has; what it cannot do is say
  // which product already holds it. Somebody typing CRE1KG got "already on the list,
  // search for it and edit it instead" and then had to go and find it — so the answer
  // to their real question ("then where is it?") is put next to the field instead.
  // Compared exactly, minus surrounding spaces, because that is what the unique
  // constraint compares: flagging ABC against abc would refuse a row Postgres accepts.
  const clash = useMemo(() => {
    const code = (editing?.code ?? "").trim();
    if (!code) return null;
    return all.find((p) => p.code === code && p.id !== editing?.id) ?? null;
  }, [all, editing?.code, editing?.id]);

  const save = useMutation({
    mutationFn: async (sku: Partial<Sku>) => {
      const payload = skuUpdatePayload(sku);
      if (!payload.code || !payload.name) throw new Error("Code and Name required");
      if (sku.id) {
        // `allergens` is not in the generated types until BLOCO 158 is pasted and types.ts regenerated.
        const { data, error } = await supabase.from("sku_products").update(payload as Omit<typeof payload, "allergens">).eq("id", sku.id).select("id");
        if (error) throw error;
        assertSkuRowsChanged(data, "saved");
      } else {
        const { data, error } = await supabase.from("sku_products").insert(payload as Omit<typeof payload, "allergens">).select("id");
        if (error) throw error;
        assertSkuRowsChanged(data, "saved");
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sku_products_all"] }); setOpen(false); toast.success("Saved"); },
    // A code that already exists is the commonest mistake here and it arrived as
    // `duplicate key value violates unique constraint "sku_products_code_key"` —
    // which tells somebody that something is broken rather than that the SKU is
    // already on the list. Three of those in four minutes on 07/08.
    onError: (e: Error) => toast.error(
      /sku_products_code_key|duplicate key/i.test(e.message)
        ? "That SKU code is already on the list. Search for it and edit it instead."
        : e.message,
    ),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("sku_products").delete().eq("id", id).select("id");
      if (error) throw Object.assign(error, { skuId: id });
      assertSkuRowsChanged(data, "deleted");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sku_products_all"] }); toast.success("Deleted"); },
    onError: (e: Error & { code?: string; skuId?: string }) => {
      const inUse = e.code === "23503" || /foreign key|production records|production targets/i.test(e.message);
      toast.error(skuDeleteError(e), inUse && e.skuId
        ? { action: { label: "Deactivate", onClick: () => deactivate.mutate(e.skuId!) } }
        : undefined);
    },
  });

  const deactivate = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("sku_products").update({ active: false }).eq("id", id).select("id");
      if (error) throw error;
      assertSkuRowsChanged(data, "deactivated");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sku_products_all"] }); toast.success("Deactivated — history kept"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleImport = async (file: File) => {
    if (!window.confirm("Import will ADD new SKUs and UPDATE matching ones from the file. Existing SKUs are kept — nothing is deleted. Continue?")) return;
    setImporting(true);
    try {
      const isXlsx = /\.xlsx$/i.test(file.name);
      const rows = isXlsx ? await parseXLSX(file) : parseCSV(await file.text());
      if (!rows.length) { toast.error("No valid rows. Use a file with SKU and Name/Description columns."); return; }
      const valid = rows
        .filter((r): r is SkuImportRow => !!r.code && !!r.name)
        .map((r) => ({ ...r, target_per_hour: r.target_per_hour ?? 0 }));
      if (!valid.length) { toast.error("No rows with SKU and Name found"); return; }

      // Snapshot the current catalog first so this import can be undone
      // ("Restore previous import"). Non-fatal if it can't snapshot.
      try { await (supabase.rpc as any)("snapshot_sku_products"); } catch { /* ignore */ }

      // Merge by code (upsert) — never deletes existing SKUs.
      const BATCH = 500;
      let ok = 0;
      const importSkuProducts = supabase.rpc.bind(supabase) as unknown as (
        fn: "import_sku_products",
        args: { _rows: SkuImportRow[] },
      ) => Promise<{ data: { count?: number } | null; error: { message: string } | null }>;
      for (let i = 0; i < valid.length; i += BATCH) {
        const slice = valid.slice(i, i + BATCH);
        const { data, error } = await importSkuProducts("import_sku_products", { _rows: slice });
        if (error) throw error;
        ok += data?.count ?? slice.length;
      }
      qc.invalidateQueries({ queryKey: ["sku_products_all"] });
      toast.success(`Imported ${ok} from ${valid.length} rows — existing SKUs kept. Use "Restore previous import" to undo.`);
    } catch (e) {
      const message = (e as Error).message || "Import failed";
      toast.error(message.includes("Forbidden") ? "Only Admin, Manager, Supervisor or Planner can import SKUs" : message);
    } finally { setImporting(false); }
  };

  const restorePrevious = async () => {
    if (!window.confirm("Restore the SKU catalog to the state BEFORE the last import? This replaces the current SKUs with the previous snapshot.")) return;
    setImporting(true);
    try {
      const { data, error } = await (supabase.rpc as any)("restore_sku_products_from_backup");
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["sku_products_all"] });
      toast.success(`Restored ${(data as any)?.count ?? ""} SKUs from before the last import`);
    } catch (e) {
      const message = (e as Error).message || "Restore failed";
      toast.error(message.includes("No previous import") ? "No previous import to restore yet" : message);
    } finally { setImporting(false); }
  };

  // The whole catalogue, including stored allergens for spreadsheet completion.
  // Allergen spreadsheet import is not supported by the existing importer. `all` is the
  // paginated query above, i.e. every SKU, not just the page on screen.
  const exportAll = async () => {
    if (!all.length) { toast.error("Nothing to export yet"); return; }
    const wb = skuProductsWorkbook(all);
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sku_products_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Exported ${all.length} SKUs`);
  };

  const downloadTemplate = async () => {
    const wb = skuProductsWorkbook([
      { code: "END500BRBC", name: "ENDURANCE BREATHE ENERGY & ELECTROLYTE POWDER 500G - BLACKCURRANT", category: "VELOCITY AND ENDURANCE", weight: 500 },
      { code: "END500BROB", name: "ENDURANCE BREATHE ENERGY & ELECTROLYTE POWDER 500G - ORANGE BURST", category: "VELOCITY AND ENDURANCE", weight: 500 },
    ], true);
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "sku_products_template.xlsx";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          module="Production"
          title="SKU Products"
          description="Upload Excel (.xlsx) with SKU (or product_code) and Description (or name); Category, TargetPerHour and Weight are optional. Legacy .csv is still accepted."
          icon={<Boxes className="h-5 w-5" />}
          actions={
          /* flex-wrap: five buttons in a row that could not break. The header they sit
             in wraps, but this group did not, so it stayed one 1052px line and the tail
             of it — New SKU among them, the screen's primary action — was clipped by the
             overflow-x guard in index.css. Cut on a 390px phone AND on an 820px line
             tablet. Same shape as the header on LineProductionScreen. */
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {/* On a phone the five file chores go behind one "More" button and New SKU
                takes the row: as six labelled buttons they wrapped into three rows, a
                third of the first screen, before the list started. Same handlers. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="h-10 gap-1.5 sm:hidden" aria-label="More SKU actions">
                  <MoreHorizontal className="h-4 w-4" /> More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={() => importInput.current?.click()} disabled={importing}>
                  <Upload className="h-4 w-4" />{importing ? "Importing..." : "Import XLSX"}
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={exportAll} disabled={isLoading || !all.length}>
                  <Download className="h-4 w-4" />{isLoading ? "Loading..." : `Export all (${all.length})`}
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={downloadTemplate}>
                  <Download className="h-4 w-4" />Template XLSX
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={restorePrevious} disabled={importing}>
                  <Undo2 className="h-4 w-4" />Restore previous import
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 gap-2" onSelect={cleanupBatchSkus} disabled={cleaning}>
                  <Eraser className="h-4 w-4" />{cleaning ? "Cleaning..." : "Remove batch SKUs"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" onClick={cleanupBatchSkus} disabled={cleaning} className="hidden sm:inline-flex">
              <Eraser className="h-4 w-4 mr-1" />{cleaning ? "Cleaning..." : "Remove batch SKUs"}
            </Button>
            <Button variant="outline" onClick={exportAll} disabled={isLoading || !all.length} title="Download every SKU in the system as Excel" className="hidden sm:inline-flex">
              <Download className="h-4 w-4 mr-1" />{isLoading ? "Loading..." : `Export all (${all.length})`}
            </Button>
            <Button variant="outline" onClick={downloadTemplate} className="hidden sm:inline-flex">
              <Download className="h-4 w-4 mr-1" />Template XLSX
            </Button>
            {/* Outside the label and not display:none, so the phone's "More → Import"
                can click it too — iOS Safari ignores .click() on a hidden file input. */}
            <input
              id="sku-import-input"
              ref={importInput}
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={async (e) => {
                // Held now: React nulls e.currentTarget as soon as this handler yields.
                const input = e.currentTarget;
                const file = input.files?.[0];
                if (file) await handleImport(file);
                input.value = "";
              }}
            />
            <label htmlFor="sku-import-input" className="hidden sm:block">
              <Button variant="outline" disabled={importing} asChild><span><Upload className="h-4 w-4 mr-1" />{importing ? "Importing..." : "Import XLSX"}</span></Button>
            </label>
            <Button variant="outline" onClick={restorePrevious} disabled={importing} title="Undo the last import — restore the SKUs to how they were before it" className="hidden sm:inline-flex">
              <Undo2 className="h-4 w-4 mr-1" />Restore previous import
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button onClick={() => setEditing({ active: true })} className="h-10 flex-1 sm:h-10 sm:flex-none"><Plus className="h-4 w-4 mr-1" />New SKU</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{editing?.id ? "Edit SKU" : "New SKU"}</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div>
                    <Label htmlFor="sku-code">SKU</Label>
                    <Input id="sku-code" value={editing?.code ?? ""} onChange={(e) => setEditing({ ...editing, code: e.target.value })} />
                    {clash && (
                      <p className="mt-1 text-xs font-medium text-destructive-strong">
                        Already on the list — {clash.name}. Close this and search for {clash.code} to edit it.
                      </p>
                    )}
                  </div>
                  <div><Label htmlFor="sku-name">Product</Label><Input id="sku-name" value={editing?.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
                  <div><Label htmlFor="sku-weight">Weight (g)</Label><Input id="sku-weight" type="number" inputMode="decimal" step="0.001" value={editing?.weight ?? ""} onChange={(e) => setEditing({ ...editing, weight: e.target.value ? +e.target.value : null })} /></div>
                  {hasAllergens && (
                    <div>
                      <Label htmlFor="sku-allergens">Allergens</Label>
                      <Input
                        id="sku-allergens"
                        placeholder="e.g. Milk, Gluten, Soya"
                        value={allergenText ?? (editing?.allergens ?? []).join(", ")}
                        onChange={(e) => { setAllergenText(e.target.value); setAllergenConfirmed(true); }}
                      />
                      {(() => {
                        const typed = (allergenText ?? (editing?.allergens ?? []).join(", ")).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
                        return typed.length ? <div className="mt-2 flex flex-wrap gap-1" aria-label="Allergen preview">{typed.map((a, i) => <AllergenBadge key={`${a}-${i}`} raw={a} />)}</div> : null;
                      })()}
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <Label htmlFor="sku-allergens-confirmed">Allergens confirmed</Label>
                        <Switch id="sku-allergens-confirmed" checked={allergenConfirmed ?? editing?.allergens != null} onCheckedChange={setAllergenConfirmed} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{(allergenConfirmed ?? editing?.allergens != null) ? ((allergenText ?? (editing?.allergens ?? []).join(", ")).trim() ? "Confirmed allergens" : "Confirmed: no allergens") : "Not confirmed"}</p>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="sku-active">Active</Label>
                    <Switch id="sku-active" checked={editing?.active ?? true} onCheckedChange={(active) => setEditing({ ...editing, active })} />
                  </div>
                </div>
                <DialogFooter><Button onClick={() => editing && save.mutate({ ...editing, allergens: hasAllergens ? editedAllergens(allergenText, allergenConfirmed, editing.allergens) : undefined })} disabled={save.isPending || !editing?.code?.trim() || !editing?.name || !!clash}>{save.isPending ? "Saving…" : "Save"}</Button></DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          }
        />

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2"><Search className="h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search by code, product or allergen" aria-label="Search SKUs by code, product or allergen" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
              <Badge variant="outline" className="tabular-nums" aria-label={`${filtered.length} SKUs shown`}>{filtered.length}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {hasAllergens && (
              <div className="mb-3 flex flex-wrap gap-1" aria-label="UK allergen colour legend">
                {UK_ALLERGENS.map((a) => <Badge key={a.key} className="border-transparent text-[11px]" style={{ backgroundColor: a.color, color: a.text }}>{a.label}</Badge>)}
              </div>
            )}
            <Table>
              <TableHeader><TableRow><TableHead>SKU</TableHead><TableHead>Product</TableHead><TableHead className="text-right">Weight (g)</TableHead>{hasAllergens && <TableHead>Allergens</TableHead>}<TableHead>Active</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={hasAllergens ? 6 : 5} className="text-center">Loading...</TableCell></TableRow>}
                {isError && <TableRow><TableCell colSpan={hasAllergens ? 6 : 5} className="text-center text-destructive-strong" role="alert">Could not load SKUs — this is not an empty list. <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Try again</Button></TableCell></TableRow>}
                {!isLoading && !isError && pageRows.length === 0 && <TableRow><TableCell colSpan={hasAllergens ? 6 : 5} className="text-center text-muted-foreground">{search ? `No SKU matches “${search}”` : "No SKUs"}</TableCell></TableRow>}
                {pageRows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-figure">{p.code}</TableCell>
                    <TableCell>{p.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.weight == null ? "—" : p.weight.toLocaleString("en-GB", { maximumFractionDigits: 3 })}</TableCell>
                    {hasAllergens && (
                      <TableCell>
                        {p.allergens == null ? (
                          <Badge variant="outline" className="text-muted-foreground">Not confirmed</Badge>
                        ) : p.allergens.length ? <div className="flex flex-wrap gap-1">{p.allergens.map((a) => <AllergenBadge key={a} raw={a} />)}</div> : <Badge variant="outline">None · confirmed</Badge>}
                      </TableCell>
                    )}
                    <TableCell>{p.active ? <Badge className="bg-success hover:bg-success/90 text-success-foreground border-transparent">Active</Badge> : <Badge variant="secondary">Off</Badge>}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" aria-label="Edit this SKU" title="Edit" onClick={() => { setEditing(p); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" aria-label="Delete this SKU" title="Delete" className="ml-2" disabled={del.isPending} onClick={() => { void confirm({ title: `Delete ${p.code}?`, description: p.name, destructive: true, confirmText: "Delete" }).then((ok) => { if (ok) del.mutate(p.id); }); }}><Trash2 className="h-4 w-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {pages > 1 && (
              <div className="flex items-center justify-between mt-3">
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>Previous</Button>
                <span className="text-sm text-muted-foreground">Page {page + 1} / {pages}</span>
                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>Next</Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      {confirmDialog}
    </DashboardLayout>
  );
}
