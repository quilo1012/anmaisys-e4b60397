import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

// BLOCO 194's functions are newer than the generated types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface MyLeaveRequest {
  id: string;
  kind: "holiday" | "unpaid" | "sick";
  start_date: string;
  end_date: string;
  working_days: number | null;
  note: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  created_at: string;
  decided_at: string | null;
}

/**
 * The signed-in person's own leave requests (BLOCO 194). Whose they are is decided by
 * the database from the session, never by anything sent from here. Until BLOCO 194 is
 * pasted the function does not exist, and the list is simply "not set up".
 */
export function useMyLeaveRequests() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my_leave_requests", user?.id],
    enabled: !!user,
    meta: { schemaOptional: true },
    refetchInterval: 120_000,
    queryFn: async (): Promise<{ setUp: boolean; rows: MyLeaveRequest[] }> => {
      const { data, error } = await db.rpc("my_leave_requests");
      if (error) {
        if ((error as { code?: string }).code === "PGRST202") return { setUp: false, rows: [] };
        throw error;
      }
      return { setUp: true, rows: (data ?? []) as MyLeaveRequest[] };
    },
  });
}

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["my_leave_requests"] });
    qc.invalidateQueries({ queryKey: ["my_attendance"] });
  };
}

export function useRequestMyLeave() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (v: { kind: "holiday" | "unpaid"; start: string; end: string; workingDays: number | null; note: string }) => {
      const { error } = await db.rpc("request_my_leave", {
        p_kind: v.kind, p_start: v.start, p_end: v.end, p_working_days: v.workingDays, p_note: v.note.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: refresh,
  });
}

export function useCancelMyLeave() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.rpc("cancel_my_leave", { p_id: id });
      if (error) throw new Error(error.message);
    },
    onSuccess: refresh,
  });
}
