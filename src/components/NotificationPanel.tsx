import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, AlertTriangle, Wrench, Package, Activity, UserCheck, Hand, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { useLocation, useNavigate } from "react-router-dom";
import { can, dashboardPathFor, type Role } from "@/lib/permissions";
import { useMyOvertimeWaiting } from "@/hooks/useMyOvertimeWaiting";
import { appBadgeCount } from "@/lib/appBadge";
import { plainText } from "@/lib/announcements";
import { cn } from "@/lib/utils";
import { PushNotificationSetup } from "@/components/PushNotificationSetup";
import { railEdge } from "@/components/ui/StatusRail";
import { useMyNotifications } from "@/hooks/useMyNotifications";
import { askAvailability, inviteAnswerable, notificationTarget, type InviteState, type StoredNotification } from "@/lib/notificationFeed";

type NotifType = "new_wo" | "assigned" | "status_change" | "overdue" | "low_stock" | "system_error";
type Priority = "critical" | "high" | "medium" | "low";

interface Notification {
  id: string;
  title: string;
  message: string;
  timestamp: Date;
  read: boolean;
  type: NotifType;
  priority: Priority;
  woId?: string;
  /** Where clicking it should go, when it is not about a work order. */
  href?: string;
}

const PRIORITY_FROM_WO: Record<string, Priority> = {
  critical: "critical",
  high: "high",
  medium: "medium",
  low: "low",
};

// Industrial audio cues — Web Audio API (no asset needed)
function playAlertSound(priority: Priority) {
  try {
    const AudioCtx = (window.AudioContext || (window as any).webkitAudioContext);
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const config = {
      critical: { freq: [880, 660, 880, 660], dur: 0.18, gain: 0.25 },
      high:     { freq: [784, 523], dur: 0.16, gain: 0.2 },
      medium:   { freq: [659], dur: 0.18, gain: 0.15 },
      low:      { freq: [523], dur: 0.12, gain: 0.1 },
    }[priority];

    config.freq.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, now + i * config.dur);
      gain.gain.linearRampToValueAtTime(config.gain, now + i * config.dur + 0.01);
      gain.gain.linearRampToValueAtTime(0, now + (i + 1) * config.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * config.dur);
      osc.stop(now + (i + 1) * config.dur);
    });

    // Haptic feedback on supported devices
    if ("vibrate" in navigator) {
      const patterns: Record<Priority, number[]> = {
        critical: [200, 100, 200, 100, 200],
        high: [150, 80, 150],
        medium: [120],
        low: [60],
      };
      navigator.vibrate(patterns[priority]);
    }
  } catch {
    // ignore audio failures (autoplay restrictions)
  }
}

const typeIcon: Record<NotifType, React.ComponentType<{ className?: string }>> = {
  new_wo: Wrench,
  assigned: UserCheck,
  status_change: Activity,
  overdue: AlertTriangle,
  low_stock: Package,
  system_error: AlertTriangle,
};

const priorityStyles: Record<Priority, { ring: string; dot: string; label: string; badge: string }> = {
  critical: { ring: railEdge("stop"), dot: "bg-destructive", label: "CRITICAL", badge: "bg-destructive text-destructive-foreground" },
  high:     { ring: railEdge("hold"), dot: "bg-warning", label: "HIGH", badge: "bg-warning text-warning-foreground" },
  medium:   { ring: railEdge("hold"), dot: "bg-warning", label: "MEDIUM", badge: "bg-warning text-warning-foreground" },
  low:      { ring: railEdge("idle"), dot: "bg-muted-foreground", label: "LOW", badge: "bg-muted text-muted-foreground" },
};

export function NotificationPanel() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Where an announcement is already drawn in full, with its button: the person's
  // Overview and the Announcements page. A toast there only covers the card it repeats.
  const showsAnnouncements = pathname === "/dashboard/updates" || pathname === dashboardPathFor(role as Role | null);
  const mountedAt = useRef<number>(Date.now());

  const addNotification = useCallback((n: Omit<Notification, "id" | "read" | "timestamp">) => {
    const notif: Notification = {
      ...n,
      id: crypto.randomUUID(),
      read: false,
      timestamp: new Date(),
    };
    setNotifications((prev) => [notif, ...prev.slice(0, 49)]);

    // Audio + haptic alert
    playAlertSound(n.priority);

    // Professional toast with priority styling and click-to-navigate
    const Icon = typeIcon[n.type];
    const toastFn =
      n.priority === "critical" || n.priority === "high" ? toast.error
      : n.priority === "medium" ? toast.warning
      : toast.info;

    toastFn(n.title, {
      description: n.message,
      duration: n.priority === "critical" ? 15000 : n.priority === "high" ? 10000 : 6000,
      icon: <Icon className="h-5 w-5" />,
      action: n.woId ? {
        label: "Open",
        onClick: () => navigate(`/dashboard/wo/${n.woId}`),
      } : undefined,
    });

    // Browser notification (when tab is hidden)
    if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(`[${priorityStyles[n.priority].label}] ${n.title}`, {
          body: n.message,
          tag: notif.id,
          requireInteraction: n.priority === "critical",
        });
      } catch { /* ignore */ }
    }
  }, [navigate]);


  useEffect(() => {
    if (!user) return;
    // Only the roles the handlers below act for subscribe. Everyone else used to hold
    // this channel open and drop every event — and Supabase checks RLS once per
    // subscriber per changed row, so each operator tablet and employee phone added a
    // read to every work-order insert and every stock movement for nothing.
    const isManager = role === "manager" || role === "maintenance_manager";
    if (!isManager && role !== "admin") return;

    let channel = supabase.channel(`notifications_panel_${user.id}`);
    if (isManager) channel = channel
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "work_orders", filter: "status=eq.open" },
        (payload) => {
          const wo = payload.new as any;
          // Ignore our own backfill on first second
          if (Date.now() - mountedAt.current < 1500) return;
          // Skip if already acknowledged on the server (prevents replay on reconnect/backfill).
          if (wo.engineer_notified_acknowledged_at) return;
          // Engineers/admins receive the critical full-screen modal via useWOAlerts —
          // skip duplicate panel entries for them. Only managers see new-WO panel toasts.
          if ((role === "manager" || role === "maintenance_manager")) {
            const priority = PRIORITY_FROM_WO[wo.priority] || "medium";
            addNotification({
              type: "new_wo",
              title: priority === "critical" ? "🚨 Critical Maintenance Order" : "New Maintenance Order",
              message: `WO #${wo.wo_number} • ${wo.machine} — ${wo.description}`,
              priority,
              woId: wo.id,
            });
          }
        }
      );
    // NOTE: UPDATE listener intentionally removed — it caused the alert to re-fire
    // immediately after Accept (status open→received is an UPDATE event).
    // Status/assignment/line-stopped notifications are no longer surfaced via the panel.
    channel = channel
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "products" }, (payload) => {
        const product = payload.new as any;
        if ((role === "admin" || (role === "manager" || role === "maintenance_manager")) && product.quantity <= product.min_stock) {
          addNotification({
            type: "low_stock",
            title: "Low Stock Alert",
            message: `${product.name} (${product.code}) at ${product.quantity} units (min: ${product.min_stock})`,
            priority: product.quantity === 0 ? "high" : "medium",
          });
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user, role, addNotification]);

  /**
   * Root Diagnostics, in the header.
   *
   * Until now a crash or a refused request landed in system_telemetry_logs and stayed
   * there until somebody thought to open the page. The people who can act on it are
   * the ones who never look. So it rings the same bell as everything else.
   *
   * Admin only, because Root Diagnostics is admin only — and realtime honours the same
   * row-level security, so nobody else would receive these rows anyway.
   */
  useEffect(() => {
    if (!user || role !== "admin") return;

    const channel = supabase
      .channel(`telemetry_panel_${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "system_telemetry_logs" },
        (payload) => {
          const row = payload.new as { error_type?: string; message?: string; route_path?: string };
          // The backfill guard the work-order listener uses, for the same reason: a
          // reconnect must not replay this morning's crashes as if they just happened.
          if (Date.now() - mountedAt.current < 1500) return;
          // A phone reporting its push state (pushDiagnostics) is a reading, not a fault:
          // one per phone per day would ring the admin's bell dozens of times a morning.
          if (row.error_type === "PUSH_STATE") return;
          // Nor is a request that went out before the token was there: the grant is
          // fine and the next request carries it (see `requestAuth`).
          if (row.error_type === "NO_SESSION") return;
          const type = row.error_type ?? "ERROR";
          addNotification({
            type: "system_error",
            // A crash and a refused permission are different jobs for the reader, so
            // they are not flattened into one word.
            title: type === "REACT_CRASH" ? "A screen crashed"
              : type === "RLS_ERROR" ? "A request was refused"
              : "System error",
            message: `${row.message ?? "No message"}${row.route_path ? ` · ${row.route_path}` : ""}`,
            priority: type === "REACT_CRASH" ? "high" : "medium",
            href: "/dashboard/root-diagnostics",
          });
        },
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user, role, addNotification]);

  // The rows the server wrote — overtime asks among them — kept across reloads. The
  // list above is only what happened while this tab was open.
  const stored = useMyNotifications();
  const storedUnread = stored.notifications.filter((n) => !n.read_at);

  // A row that lands while the app is open gets one toast. Rows already there when the
  // feed first loads — a refresh, a reopened tab — do not: they are in the list.
  const seenStored = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!stored.loaded) return;
    if (seenStored.current === null) {
      seenStored.current = new Set(stored.notifications.map((n) => n.id));
      return;
    }
    for (const n of stored.notifications) {
      if (seenStored.current.has(n.id)) continue;
      seenStored.current.add(n.id);
      if (n.read_at) continue;
      const isAnnouncement = n.kind === "announcement";
      if (isAnnouncement && showsAnnouncements) continue;
      const target = notificationTarget(n);
      toast.info(n.title, {
        description: isAnnouncement ? "New announcement. Open it to read and confirm." : n.body,
        duration: 10000,
        icon: n.kind === "overtime_new" ? <Hand className="h-5 w-5" /> : <Bell className="h-5 w-5" />,
        action: target ? { label: n.kind === "overtime_new" ? "View" : "Open", onClick: () => navigate(target) } : undefined,
      });
    }
  }, [stored.notifications, stored.loaded, navigate, showsAnnouncements]);

  const unreadCount = notifications.filter((n) => !n.read).length + storedUnread.length;
  const criticalCount =
    notifications.filter((n) => !n.read && (n.priority === "critical" || n.priority === "high")).length
    + storedUnread.filter((n) => n.priority === "critical" || n.priority === "high").length;

  // The Home Screen icon (iOS 16.4+ installed app, Chrome/Edge installed) carries the
  // bell's stored unread rows plus the overtime asks still waiting for this person's
  // answer (`appBadgeCount`). Only stored rows count: the live ones vanish on reload, and a
  // badge that outlives what it counted is a badge nobody believes. An unanswered ask is
  // not like that: it is still there until it is answered or closed.
  const [badgeNow, setBadgeNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setBadgeNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const answersOvertime = can(role as Role | null, "overtime.respond");
  const waiting = useMyOvertimeWaiting(badgeNow, answersOvertime);
  const badgeCount = stored.loaded && (!answersOvertime || waiting.loaded || !waiting.isPending)
    ? appBadgeCount(storedUnread, waiting.ids)
    : null;
  useEffect(() => {
    if (badgeCount === null) return;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (typeof nav.setAppBadge !== "function") return;
    const done = badgeCount > 0 ? nav.setAppBadge(badgeCount) : nav.clearAppBadge?.();
    void done?.catch(() => { /* not permitted here: the bell still shows it */ });
  }, [badgeCount]);

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (storedUnread.length > 0) stored.markRead.mutate("all");
  };
  const handleClick = (n: Notification) => {
    setNotifications((prev) => prev.map((x) => x.id === n.id ? { ...x, read: true } : x));
    if (n.woId) { setOpen(false); navigate(`/dashboard/wo/${n.woId}`); return; }
    if (n.href) { setOpen(false); navigate(n.href); }
  };
  const handleStoredClick = (n: StoredNotification) => {
    if (!n.read_at) stored.markRead.mutate([n.id]);
    const target = notificationTarget(n);
    if (target) { setOpen(false); navigate(target); }
  };

  type Row = { at: number; stored?: StoredNotification; live?: Notification };
  const rows: Row[] = [
    ...stored.notifications.map((n) => ({ at: new Date(n.created_at).getTime(), stored: n })),
    ...notifications.map((n) => ({ at: n.timestamp.getTime(), live: n })),
  ].sort((a, b) => b.at - a.at);

  const [showPhone, setShowPhone] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-10 w-10" aria-label={`${unreadCount} unread notifications`}>
          <Bell className={cn("h-5 w-5", criticalCount > 0 && "animate-pulse text-destructive-strong")} />
          {unreadCount > 0 && (
            <span className={cn(
              "absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full text-2xs flex items-center justify-center font-bold",
              criticalCount > 0 ? "bg-destructive text-destructive-foreground animate-pulse" : "bg-primary text-primary-foreground"
            )}>
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(24rem,calc(100vw-1rem))] p-0" align="end" collisionPadding={8}>
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div>
            <h4 className="font-semibold text-sm">Notifications</h4>
            {criticalCount > 0 && (
              <p className="text-2xs text-destructive-strong font-medium">{criticalCount} urgent</p>
            )}
          </div>
          {unreadCount > 0 && (
            <Button variant="ghost" size="sm" className="text-xs h-7" onClick={markAllRead}>
              Mark all read
            </Button>
          )}
        </div>
        <ScrollArea className="h-[360px]">
          {rows.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-8">No notifications yet</p>
          ) : (
            <div className="divide-y">
              {rows.map(({ stored: sn, live }) => {
                if (sn) {
                  const invite = sn.kind === "meeting_invite" && sn.meeting_id ? stored.invites.get(sn.meeting_id) : undefined;
                  return (
                    <StoredRow
                      key={`s-${sn.id}`}
                      n={sn}
                      available={sn.overtime_request_id ? askAvailability(stored.asks.get(sn.overtime_request_id)) : null}
                      onClick={() => handleStoredClick(sn)}
                      invite={invite}
                      answering={stored.respondToInvite.isPending}
                      onAnswer={(response) => {
                        if (!sn.meeting_id) return;
                        if (!sn.read_at) stored.markRead.mutate([sn.id]);
                        stored.respondToInvite.mutate({ meetingId: sn.meeting_id, response }, {
                          onSuccess: () => toast.success(response === "accepted" ? "Meeting accepted" : "Meeting declined"),
                          onError: (e) => toast.error((e as { message?: string })?.message ?? "Could not answer"),
                        });
                      }}
                    />
                  );
                }
                const n = live!;
                const Icon = typeIcon[n.type];
                const styles = priorityStyles[n.priority];
                return (
                  <button
                    key={n.id}
                    onClick={() => handleClick(n)}
                    className={cn(
                      "w-full text-left px-4 py-3 text-sm transition hover:bg-accent/50",
                      styles.ring,
                      n.read && "opacity-60"
                    )}
                  >
                    <div className="flex items-start gap-2 mb-1">
                      <Icon className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium truncate">{n.title}</span>
                          <span className={cn("text-2xs px-1.5 py-0.5 rounded font-bold tracking-wider shrink-0", styles.badge)}>
                            {styles.label}
                          </span>
                        </div>
                        <p className="text-muted-foreground text-xs mt-1 break-words">{n.message}</p>
                        <p className="text-muted-foreground text-2xs mt-1">
                          {formatDistanceToNow(n.timestamp, { addSuffix: true })}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </ScrollArea>
        <div className="border-t">
          <button
            type="button"
            className="w-full px-4 py-2 text-left text-xs font-medium text-muted-foreground hover:bg-accent/50"
            onClick={() => setShowPhone((v) => !v)}
            aria-expanded={showPhone}
          >
            Phone notifications {showPhone ? "▴" : "▾"}
          </button>
          {showPhone && <div className="p-3 pt-0"><PushNotificationSetup /></div>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** One row the server wrote. An overtime ask says whether it can still be taken. */
function StoredRow({ n, available, onClick, invite, answering, onAnswer }: {
  n: StoredNotification;
  available: "open" | "unavailable" | null;
  onClick: () => void;
  /** A meeting invite: my current answer, and whether it can still be given. */
  invite?: InviteState;
  answering?: boolean;
  onAnswer?: (response: "accepted" | "declined") => void;
}) {
  const isOvertime = n.kind === "overtime_new";
  const isMeeting = !!n.kind?.startsWith("meeting_");
  const Icon = isOvertime ? Hand : isMeeting ? CalendarDays : Bell;
  const answerable = n.kind === "meeting_invite" && inviteAnswerable(invite);
  return (
    <div>
    <button
      onClick={onClick}
      className={cn(
        "w-full text-left px-4 py-3 text-sm transition hover:bg-accent/50",
        !n.read_at && "bg-primary/5",
        n.read_at && "opacity-60",
      )}
    >
      <div className="flex items-start gap-2">
        <Icon className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
            <span className="font-medium truncate">{n.title}</span>
            {available === "open" && (
              <span className="text-2xs px-1.5 py-0.5 rounded font-bold shrink-0 bg-success/15 text-success">Open</span>
            )}
            {available === "unavailable" && (
              <span className="text-2xs px-1.5 py-0.5 rounded font-bold shrink-0 bg-muted text-muted-foreground">No longer available</span>
            )}
          </div>
          {n.body && <p className="text-muted-foreground text-xs mt-1 break-words line-clamp-3">{n.kind === "announcement" ? plainText(n.body) : n.body}</p>}
          <p className="text-muted-foreground text-2xs mt-1">
            {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
            {isOvertime && <span className="ml-2 font-medium text-primary">View overtime →</span>}
            {n.kind === "meeting_invite" && invite && invite.response !== "pending" && (
              <span className="ml-2 font-medium">{invite.response === "accepted" ? "You accepted" : "You declined"}</span>
            )}
            {n.kind === "meeting_invite" && invite?.cancelled && <span className="ml-2 font-medium">Cancelled</span>}
          </p>
        </div>
      </div>
    </button>
    {answerable && onAnswer && (
      <div className="flex gap-2 px-4 pb-3 pl-10">
        <Button size="sm" className="h-7 text-xs" disabled={answering || invite?.response === "accepted"} onClick={() => onAnswer("accepted")}>Accept</Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" disabled={answering || invite?.response === "declined"} onClick={() => onAnswer("declined")}>Decline</Button>
      </div>
    )}
    </div>
  );
}
