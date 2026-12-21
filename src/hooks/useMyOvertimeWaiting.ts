import { useMemo } from "react";
import {
  useMyEmployee, useMyOvertimeClashes, useMyUpcomingOvertime, useOvertimeResponses,
} from "@/hooks/useOvertimeRequests";
import { asksWaitingForMe, upcomingForMe } from "@/lib/overtimeRequests";

const NO_CLASHES: ReadonlyMap<string, string> = new Map();

/**
 * The overtime asks still waiting for the signed-in person's answer: the same rule as
 * My Overtime (`upcomingForMe` then `asksWaitingForMe`), read from the same queries,
 * so the Home card, the app icon's badge and the screen they open never disagree.
 *
 * `enabled` false reads nothing, for the logins that never answer overtime. Without a
 * linked badge there is nobody to wait for, and the list is empty.
 */
export function useMyOvertimeWaiting(now: Date, enabled = true) {
  const me = useMyEmployee();
  const linked = enabled && !!me.data;
  const requests = useMyUpcomingOvertime(linked);
  const responses = useOvertimeResponses(undefined, linked);
  const clashes = useMyOvertimeClashes(linked);
  const ids = useMemo(() => {
    const emp = me.data;
    if (!linked || !emp) return [] as string[];
    const mine = new Map((responses.data ?? []).filter((r) => r.employee_id === emp.id).map((r) => [r.request_id, r]));
    const c = clashes.data ?? NO_CLASHES;
    return asksWaitingForMe(upcomingForMe(requests.data ?? [], emp, mine, now, c), mine, now, c).map((r) => r.id);
  }, [linked, me.data, requests.data, responses.data, clashes.data, now]);
  return { ids, isPending: linked && requests.isPending, loaded: linked && !requests.isPending && !responses.isPending };
}
