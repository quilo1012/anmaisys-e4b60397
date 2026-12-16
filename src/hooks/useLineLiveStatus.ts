import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { NoLiveSessionError, hasLiveSession, useLiveSession } from "@/lib/liveSession";

/**
 * What iTouching says every line is doing, right now — for whoever is asking.
 *
 * ONE HOOK BECAUSE ONE ANSWER. The production board and the Control Centre both
 * paint a live state per line, and when they read separately they drift: on 13/08
 * the board named four stops that the Control Centre, reading work orders instead,
 * was printing as "Running". Both screens now pull the same rows through the same
 * query key, so react-query hands them the same object and they cannot disagree.
 *
 * Read from `v_line_live_status`, not from `intouch_machine_map`: that table is
 * readable by four roles and these screens by seven, so a supervisor would
 * otherwise get an empty pill on every card and no reason why.
 *
 * Deliberately independent of any period filter. This is about the minute you are
 * standing in, and a line can be behind for the shift and running perfectly now.
 */
export interface LineLiveRow {
  line: string;
  machine: string | null;
  status: number | null;
  reason: string | null;
  planned: boolean | null;
  seen_at: string | null;
  stop_since: string | null;
  job_code: string | null;
  job_name: string | null;
  job_state: string | null;
  job_seen_at: string | null;
}

export function useLineLiveStatus() {
  // The view is granted to `authenticated` only. Without a token this went out as `anon`
  // every 20 s and came back 401 "permission denied for view v_line_live_status"
  // (15/12/2026 05:33, right after a `refresh_token_already_used`). See `lib/liveSession`.
  const live = useLiveSession();
  return useQuery({
    queryKey: ["line-live-status"],
    enabled: live,
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
    queryFn: async (): Promise<LineLiveRow[]> => {
      if (!(await hasLiveSession())) throw new NoLiveSessionError();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the view is newer than the generated types
      const { data, error } = await (supabase as any)
        .from("v_line_live_status")
        .select("line, machine, status, reason, planned, seen_at, stop_since, job_code, job_name, job_state, job_seen_at");
      if (error) throw error;
      return (data ?? []) as LineLiveRow[];
    },
  });
}
