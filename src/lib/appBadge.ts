/**
 * The number on the app's Home Screen icon (Badging API: installed app on iPhone since
 * iOS 16.4, Chrome and Edge installed apps).
 *
 * Unread notifications, as the bell counts them, plus every overtime ask still waiting
 * for this person's answer. An ask stays on the icon until it is answered, even after
 * its notification was read: that is the one thing on the phone that needs them, and
 * the icon is the closest the web app gets to a widget. An ask whose own
 * `overtime_new` notification is still unread is counted once, not twice.
 */
export function appBadgeCount(
  unread: ReadonlyArray<{ kind?: string | null; overtime_request_id?: string | null }>,
  waitingAskIds: readonly string[],
): number {
  const alreadyCounted = new Set(
    unread.filter((n) => n.kind === "overtime_new" && n.overtime_request_id).map((n) => n.overtime_request_id as string),
  );
  return unread.length + waitingAskIds.filter((id) => !alreadyCounted.has(id)).length;
}
