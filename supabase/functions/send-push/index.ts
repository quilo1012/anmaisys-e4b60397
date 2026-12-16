import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3.23.8";

const PushPayloadSchema = z.object({
  user_id: z.string().uuid().optional(),
  user_ids: z.array(z.string().uuid()).max(1000).optional(),
  title: z.string().min(1).max(200),
  body: z.string().max(2000).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  tag: z.string().max(100).optional(),
  requireInteraction: z.boolean().optional(),
  action_url: z.string().max(2048).optional(),
  // Seconds the push service may hold the message for a phone that is off. A reminder
  // for a shift that starts in two hours is worthless after two hours; the default stays
  // a day, so every sender that does not pass it is unchanged (BLOCO 132).
  ttl: z.number().int().min(60).max(24 * 60 * 60).optional(),
  wo_id: z.string().uuid().optional(),
  // False when the bell row already exists: an overtime ask's rows are written by the
  // database when the ask is saved (BLOCO 100), so this call is for the phones only.
  in_app: z.boolean().optional(),
}).strict();
type PushPayload = z.infer<typeof PushPayloadSchema>;

interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_id: string;
  failure_count: number | null;
}

interface WebPushError extends Error {
  statusCode?: number;
  body?: string;
}

// A subscription the push service keeps refusing with 400 while the other phones
// on the same service accept the same message is that phone's row, not our keys.
// After this many refusals in a row it is removed; the phone re-subscribes the next
// time the app is opened.
const MAX_REFUSALS = 3;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // The database itself, for the bell rows it writes (BLOCO 117): the `notification_push`
    // trigger calls here through pg_net with the scheduler's secret, never a user's JWT.
    // Same three names as safetyculture-sync, so the vault's value matches whichever is set.
    const cronSecrets = ["CRON_SECRET", "CRON_TRIGGER_TOKEN", "CRON_POLL_KEY"]
      .map((n) => (Deno.env.get(n) ?? "").trim())
      .filter(Boolean);
    const presented = (req.headers.get("x-cron-secret") ?? "").trim();
    const isService = presented !== "" && cronSecrets.includes(presented);

    // Otherwise require an authenticated caller.
    let callerId: string | null = null;
    if (!isService) {
      const authHeader = req.headers.get("Authorization") ?? "";
      if (!authHeader.startsWith("Bearer ")) {
        return new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const authClient = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_ANON_KEY")!,
        { global: { headers: { Authorization: authHeader } } },
      );
      const { data: claimsData, error: claimsErr } = await authClient.auth.getClaims(authHeader.replace("Bearer ", ""));
      if (claimsErr || !claimsData?.claims?.sub) {
        return new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      callerId = claimsData.claims.sub as string;
    }

    const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC_KEY");
    const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE_KEY");
    const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:admin@example.com";

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: roles } = isService
      ? { data: [] }
      : await supabase.from("user_roles").select("role").eq("user_id", callerId);
    // production_office_admin added 06/10/2026: it posts overtime asks, and an ask
    // that cannot tell the floor it exists is a row nobody answers.
    const isStaff = isService || (roles ?? []).some((r: { role: string }) => ["admin", "manager", "production_office_admin"].includes(r.role));

    const rawBody = await req.json().catch(() => null);
    const parsedBody = PushPayloadSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return new Response(
        // flatten() puts unknown keys (from .strict()) in formErrors, not fieldErrors —
        // returning only fieldErrors made that failure read as an empty {}.
        JSON.stringify({ error: "invalid payload", details: parsedBody.error.flatten() }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const body: PushPayload = parsedBody.data;
    const userIds: string[] = body.user_ids || (body.user_id ? [body.user_id] : []);
    if (!userIds.length) {
      return new Response(
        JSON.stringify({ error: "user_id or user_ids required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    // Non-staff callers may only target themselves.
    if (!isStaff && userIds.some((id) => id !== callerId)) {
      return new Response(JSON.stringify({ error: "forbidden" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Write the in-app notification (bell), even if push isn't configured — unless the
    // caller says the database has already written it.
    const { error: notifErr } = body.in_app === false ? { error: null } : await supabase.from("notifications").insert(
      userIds.map((uid) => ({
        user_id: uid,
        wo_id: body.wo_id ?? null,
        title: body.title,
        body: body.body ?? "",
        priority: body.priority || "medium",
        action_url: body.action_url ?? null,
      }))
    );
    if (notifErr) console.error("notifications insert error:", notifErr);

    // If VAPID isn't configured, skip web-push but report success for in-app delivery
    if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
      return new Response(
        JSON.stringify({ sent: 0, failed: 0, total: 0, in_app: body.in_app === false ? 0 : userIds.length, note: "VAPID not configured" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

    const { data: subs, error } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth, user_id, failure_count")
      .in("user_id", userIds);
    if (error) throw error;

    const payload = JSON.stringify({
      title: body.title,
      body: body.body,
      priority: body.priority || "medium",
      icon: "/android-chrome-192x192.png",
      badge: "/favicon-32x32.png",
      tag: body.tag,
      requireInteraction: !!body.requireInteraction,
      data: { url: body.action_url || "/", wo_id: body.wo_id },
    });

    // One phone is one endpoint. Two rows with the same endpoint would be two buzzes.
    const seen = new Set<string>();
    const targets = ((subs as PushSubscriptionRow[] | null) || []).filter((s) => {
      if (seen.has(s.endpoint)) return false;
      seen.add(s.endpoint);
      return true;
    });

    const results = await Promise.allSettled(
      targets.map((sub) =>
        webpush
          .sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            // "high" is what lets a locked Android phone in Doze show it now rather than at
            // its next maintenance window; a day is long enough for a phone that was off.
            { urgency: "high", TTL: body.ttl ?? 24 * 60 * 60 }
          )
          .then(async (res: unknown) => {
            // A phone that answers again starts its count over.
            if ((sub.failure_count ?? 0) > 0) {
              await supabase.from("push_subscriptions").update({ failure_count: 0 }).eq("id", sub.id);
            }
            return res;
          })
          .catch(async (err: WebPushError) => {
            const host = new URL(sub.endpoint).host;
            const reason = typeof err.body === "string" ? err.body.slice(0, 200) : "";
            // 404/410: the phone's push service says this subscription is gone (app removed,
            // notifications switched off in Settings). Keeping it only fails every later send.
            if (err.statusCode === 410 || err.statusCode === 404) {
              await supabase.from("push_subscriptions").delete().eq("id", sub.id);
            } else if (err.statusCode === 400) {
              // Refused for this subscription (Apple: BadDeviceToken, VapidPkHashMismatch…).
              // Counted; removed after MAX_REFUSALS in a row so it stops failing every send.
              const count = (sub.failure_count ?? 0) + 1;
              if (count >= MAX_REFUSALS) {
                await supabase.from("push_subscriptions").delete().eq("id", sub.id);
                console.warn("send-push: subscription removed after", count, "refusals", err.statusCode, host, reason);
              } else {
                await supabase.from("push_subscriptions").update({ failure_count: count }).eq("id", sub.id);
                console.warn("send-push: push service refused", err.statusCode, host, `(${count}/${MAX_REFUSALS})`, reason);
              }
            } else {
              // 401/403 is usually the VAPID keys (it would hit every phone, so never counted), and 413/429/5xx are the service's own trouble:
              // never the person's fault, never a reason to delete the row. Logged, no secret.
              console.error("send-push: push service answered", err.statusCode, host, reason);
            }
            throw err;
          })
      )
    );

    const ok = results.filter((r) => r.status === "fulfilled").length;
    const fail = results.length - ok;
    const failures = results.flatMap((r, i) => r.status === "rejected"
      ? [{ host: new URL(targets[i].endpoint).host, status: (r.reason as WebPushError)?.statusCode ?? null }]
      : []);
    // The placeholder subject is what an unconfigured project falls back to, and Apple's push
    // service can refuse a VAPID token whose subject is not a real contact.
    const subjectWarning = /example\.com/i.test(VAPID_SUBJECT) ? "VAPID_SUBJECT is still the placeholder; set it to a real mailto: or https: address" : undefined;

    return new Response(
      JSON.stringify({ sent: ok, failed: fail, total: results.length, failures, warning: subjectWarning, in_app: body.in_app === false ? 0 : userIds.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("send-push error:", err);
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
