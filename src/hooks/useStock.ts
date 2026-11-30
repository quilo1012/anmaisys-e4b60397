import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { productWritePayload } from "@/lib/productPricing";
import { supabase } from "@/integrations/supabase/client";
import type { StockRow } from "@/lib/stockList";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect } from "react";
import { fetchRowsByIds } from "@/lib/fetchRowsByIds";

/**
 * A part as this app holds it: the warehouse row plus when it was written.
 *
 * The row itself is `StockRow` in `stockList`, where the counting and the filtering
 * live — one shape, so the screen, the four exports and the reorder banner cannot
 * drift into three different ideas of what a part is.
 */
export interface Product extends StockRow {
  created_at: string;
  updated_at: string;
}

export interface PartUsed {
  id: string;
  work_order_id: string;
  product_id: string;
  quantity: number;
  engineer_id: string;
  created_at: string;
  product?: { name: string; code: string };
  engineer?: { name: string };
}

export function useProducts() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Product[];
    },
    staleTime: 2 * 60_000,
  });

  useEffect(() => {
    const channel = supabase
      .channel("products_changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () => {
        queryClient.invalidateQueries({ queryKey: ["products"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  return query;
}

export function useAddProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (product: { name: string; line?: string; code: string; quantity: number; min_stock: number; category: string; price?: number; description?: string | null; machine?: string | null; location?: string | null; photo_url?: string | null }) => {
      const { data, error } = await supabase.from("products").insert(product).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
}

export function useUpdateProductStock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quantity }: { id: string; quantity: number }) => {
      const { error } = await supabase.from("products").update({ quantity }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
}

export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name, line, code, quantity, min_stock, category, price, description, machine, location, photo_url }: { id: string; name: string; line?: string; code: string; quantity: number; min_stock: number; category: string; price?: number; description?: string | null; machine?: string | null; location?: string | null; photo_url?: string | null }) => {
      // `price` is omitted, not zeroed, when the caller did not send one — see
      // `productWritePayload`. NULL → 0 is a change, and 20260831090000 refuses a
      // price that moved without `stock.pricing`.
      const payload = productWritePayload(
        { name, line: line ?? '', code, quantity, min_stock, category, description, machine, location, photo_url }, price, true,
      );
      const { error } = await supabase.from("products").update(payload).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
}

export function useRegisterPartsUsed() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (parts: { work_order_id: string; product_id: string; quantity: number; engineer_name?: string }) => {
      const { engineer_name, ...rest } = parts;
      const { data, error } = await supabase
        .from("parts_used")
        .insert({ ...rest, engineer_id: user!.id, engineer_name: engineer_name || "" } as any)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["parts_used"] });
    },
  });
}

export function usePartsUsedByWO(workOrderId: string) {
  return useQuery({
    queryKey: ["parts_used", workOrderId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("parts_used")
        .select("*, product:products(name, code), engineer:profiles!parts_used_engineer_id_fkey(name)")
        .eq("work_order_id", workOrderId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as PartUsed[];
    },
    enabled: !!workOrderId,
  });
}

export function useTotalPartsUsedByEngineer(engineerId?: string) {
  return useQuery({
    queryKey: ["parts_used_total", engineerId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("parts_used")
        .select("quantity")
        .eq("engineer_id", engineerId!);
      if (error) throw error;
      return data.reduce((sum, r) => sum + r.quantity, 0);
    },
    enabled: !!engineerId,
  });
}

export function usePartsCountByWOs(woIds: string[]) {
  return useQuery({
    queryKey: ["parts_count_by_wo", woIds],
    queryFn: async () => {
      if (!woIds.length) return {} as Record<string, number>;
      // Hundreds of UUIDs in one `.in()` make a query string the backend refuses
      // with 400. Read 80 orders at a time and page each chunk to the end; the same
      // totals reach the work-order, engineer and operator screens.
      const data = await fetchRowsByIds<{ id: string; work_order_id: string; quantity: number }>(
        woIds,
        (chunk, from, to) => supabase
          .from("parts_used")
          .select("id, work_order_id, quantity")
          .in("work_order_id", chunk)
          .order("id")
          .range(from, to),
      );
      const counts: Record<string, number> = {};
      data.forEach((r) => {
        counts[r.work_order_id] = (counts[r.work_order_id] || 0) + r.quantity;
      });
      return counts;
    },
    enabled: woIds.length > 0,
  });
}

export function useTotalPartsUsedToday() {
  return useQuery({
    queryKey: ["parts_used_today"],
    queryFn: async () => {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from("parts_used")
        .select("quantity")
        .gte("created_at", todayStart.toISOString());
      if (error) throw error;
      return data.reduce((sum, r) => sum + r.quantity, 0);
    },
  });
}
