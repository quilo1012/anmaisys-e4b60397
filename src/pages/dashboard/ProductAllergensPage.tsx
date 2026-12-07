import { useDeferredValue, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, Boxes, ChevronLeft, ChevronRight, Pencil, Search, ShieldCheck } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { AllergenBadge } from "@/components/AllergenBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { UK_ALLERGENS } from "@/lib/ukAllergens";
import {
  filterAllergenProducts,
  productAllergenCounts,
  productAllergenStatus,
  type AllergenProduct,
  type ProductAllergenFilter,
} from "@/lib/productAllergens";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

function StatusBadge({ allergens }: { allergens?: string[] | null }) {
  const status = productAllergenStatus(allergens);
  if (status === "contains") {
    return <Badge className="gap-1 border-warning/30 bg-warning/10 text-warning-strong hover:bg-warning/10"><AlertTriangle className="h-3 w-3" />Allergen alert</Badge>;
  }
  if (status === "not_confirmed") return <Badge variant="outline" className="border-warning/40 text-warning-strong">Not confirmed</Badge>;
  return <Badge variant="secondary">None confirmed</Badge>;
}

function AllergenValues({ product }: { product: AllergenProduct }) {
  if (product.allergens == null) return <span className="text-sm text-muted-foreground">No allergen decision recorded</span>;
  if (product.allergens.length === 0) return <span className="text-sm text-muted-foreground">No allergens recorded</span>;
  return <div className="flex flex-wrap gap-1.5">{product.allergens.map((raw, index) => <AllergenBadge key={`${raw}-${index}`} raw={raw} />)}</div>;
}

export default function ProductAllergensPage() {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState<ProductAllergenFilter>("all");
  const [allergenKey, setAllergenKey] = useState("all");
  const [page, setPage] = useState(0);

  const { data: products = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["sku_products_all"],
    queryFn: async (): Promise<AllergenProduct[]> => {
      const rows: AllergenProduct[] = [];
      // PostgREST returns at most about 1,000 rows per response; read the whole catalogue.
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from("sku_products").select("*").order("code").range(offset, offset + 999);
        if (error) throw error;
        const batch = (data ?? []) as AllergenProduct[];
        rows.push(...batch);
        if (batch.length < 1000) break;
      }
      return rows;
    },
  });

  const counts = useMemo(() => productAllergenCounts(products), [products]);
  const filtered = useMemo(() => filterAllergenProducts(products, {
    search: deferredSearch, status, allergenKey,
  }), [products, deferredSearch, status, allergenKey]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const chooseStatus = (next: ProductAllergenFilter) => { setStatus(next); setPage(0); };
  const filters: { key: ProductAllergenFilter; label: string; count: number; alert?: boolean }[] = [
    { key: "all", label: "All products", count: counts.all },
    { key: "contains", label: "Allergen alert", count: counts.contains, alert: true },
    { key: "not_confirmed", label: "Not confirmed", count: counts.not_confirmed },
    { key: "none", label: "None confirmed", count: counts.none },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          module="Production"
          title="Product allergens"
          description="Every SKU and its recorded UK allergens. Open Allergen alert to see products containing one or more allergens."
          icon={<ShieldCheck className="h-5 w-5" />}
          actions={<Button asChild variant="outline"><Link to="/dashboard/sku-products"><Pencil className="mr-2 h-4 w-4" />Edit in SKU Products</Link></Button>}
        />

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Allergen status filters">
          {filters.map((filter) => (
            <Button
              key={filter.key}
              type="button"
              variant={status === filter.key ? "default" : "outline"}
              aria-pressed={status === filter.key}
              onClick={() => chooseStatus(filter.key)}
              className={cn("h-auto min-h-16 justify-between gap-2 px-3 py-2 text-left", filter.alert && status !== filter.key && "border-warning/40 text-warning-strong")}
            >
              <span className="flex items-center gap-1.5 text-xs sm:text-sm">
                {filter.alert && <AlertTriangle className="h-4 w-4 shrink-0" />}{filter.label}
              </span>
              <span className="text-xl font-bold tabular-nums">{filter.count}</span>
            </Button>
          ))}
        </div>

        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_280px_auto] md:items-center">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  value={search}
                  onChange={(event) => { setSearch(event.target.value); setPage(0); }}
                  placeholder="Search SKU, product or allergen"
                  aria-label="Search products by SKU, product or allergen"
                />
              </div>
              <Select value={allergenKey} onValueChange={(value) => { setAllergenKey(value); setPage(0); }}>
                <SelectTrigger aria-label="Filter by UK allergen"><SelectValue placeholder="All UK allergens" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All UK allergens</SelectItem>
                  {UK_ALLERGENS.map((allergen) => <SelectItem key={allergen.key} value={allergen.key}>{allergen.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Badge variant="outline" className="h-9 justify-center px-3 tabular-nums" aria-label={`${filtered.length} products shown`}>
                {filtered.length} shown
              </Badge>
            </div>

            <details className="rounded-md border bg-muted/20 px-3 py-2">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">UK allergen colour key</summary>
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label="UK allergen colour legend">
                {UK_ALLERGENS.map((allergen) => (
                  <Badge key={allergen.key} className="border-transparent text-[11px]" style={{ backgroundColor: allergen.color, color: allergen.text }}>{allergen.label}</Badge>
                ))}
              </div>
            </details>

            {isError ? (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm">
                <p className="font-medium text-destructive-strong">Could not load product allergens — this is not an empty list.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>Try again</Button>
              </div>
            ) : isLoading ? (
              <p role="status" className="py-10 text-center text-sm text-muted-foreground">Loading every product…</p>
            ) : visible.length === 0 ? (
              <div className="py-10 text-center">
                <Boxes className="mx-auto mb-3 h-7 w-7 text-muted-foreground" />
                <p className="text-sm font-medium">No products match these filters</p>
                <Button variant="link" onClick={() => { setSearch(""); setStatus("all"); setAllergenKey("all"); setPage(0); }}>Clear filters</Button>
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader><TableRow><TableHead>SKU</TableHead><TableHead>Product</TableHead><TableHead>Allergens</TableHead><TableHead>Status</TableHead><TableHead>Active</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {visible.map((product) => (
                        <TableRow key={product.id}>
                          <TableCell className="align-top font-figure font-medium">{product.code}</TableCell>
                          <TableCell className="max-w-md align-top"><div className="font-medium">{product.name}</div>{product.category && <div className="mt-0.5 text-xs text-muted-foreground">{product.category}</div>}</TableCell>
                          <TableCell className="max-w-lg align-top"><AllergenValues product={product} /></TableCell>
                          <TableCell className="align-top"><StatusBadge allergens={product.allergens} /></TableCell>
                          <TableCell className="align-top">{product.active ? <Badge variant="outline">Active</Badge> : <Badge variant="secondary">Inactive</Badge>}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="space-y-3 md:hidden">
                  {visible.map((product) => (
                    <article key={product.id} className="rounded-lg border bg-card p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0"><div className="font-figure text-sm font-semibold">{product.code}</div><h2 className="mt-1 text-sm font-medium">{product.name}</h2></div>
                        <StatusBadge allergens={product.allergens} />
                      </div>
                      <div className="mt-3"><AllergenValues product={product} /></div>
                      {!product.active && <Badge variant="secondary" className="mt-3">Inactive</Badge>}
                    </article>
                  ))}
                </div>
              </>
            )}

            {pages > 1 && !isLoading && !isError && (
              <div className="flex items-center justify-between gap-3 border-t pt-3">
                <Button variant="outline" size="sm" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page === 0}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
                <span className="text-sm text-muted-foreground">Page {page + 1} / {pages}</span>
                <Button variant="outline" size="sm" onClick={() => setPage((value) => Math.min(pages - 1, value + 1))} disabled={page >= pages - 1}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
