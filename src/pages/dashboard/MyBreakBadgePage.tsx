import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ModuleHeader } from "@/components/ui/ModuleHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadFailed } from "@/components/portal/LoadFailed";
import { useMyEmployee } from "@/hooks/useOvertimeRequests";
import { isSharedTabletSession } from "@/lib/sharedTabletSession";
import { imageAsDataUrl } from "@/lib/brandedQr";
import { badgeSize, breakBadgePng, breakBadgeSvg, isBadgeCode, type BadgeLayout } from "@/lib/breakBadge";
import wordmarkUrl from "@/assets/applied-nutrition-white.png";

/**
 * My Break Badge (BLOCO 177): the employee's own Break Badge on their phone.
 *
 * The code is their existing one — `employee_fobs.fob_number` of their active FOB, the
 * number the break kiosk already knows. It is read under RLS: `employee_fobs_read_own`
 * lets a login read only the rows of its own employee record (`my_employee_id()`), so
 * the query below cannot return anybody else's even if it asked.
 *
 * The QR holds exactly the 10 digits. A code that is not 10 digits is not drawn: the
 * page says so and sends the person to their supervisor, instead of a badge that would
 * not match the rule.
 *
 * Wallet passes: there is no Apple Wallet pass certificate or Google Wallet issuer for
 * this project, so no wallet button is shown. Add one only together with that setup.
 */
export default function MyBreakBadgePage() {
  const sharedTablet = isSharedTabletSession();
  const me = useMyEmployee();
  const fob = useQuery({
    queryKey: ["my-break-badge-code", me.data?.id],
    enabled: !!me.data?.id && !sharedTablet,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employee_fobs")
        .select("fob_number, created_at")
        .eq("employee_id", me.data!.id)
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data?.fob_number ?? null;
    },
  });
  const art = useQuery({
    queryKey: ["break-badge-art"],
    staleTime: Infinity,
    queryFn: async () => {
      const [mark, wordmark] = await Promise.all([imageAsDataUrl("/android-chrome-512x512.png"), imageAsDataUrl(wordmarkUrl)]);
      return { mark, wordmark };
    },
  });

  // A phone held upright gets the upright card, and downloads it that way too; a wider
  // screen gets the landscape card of the printed badge.
  const narrow = "(max-width: 560px)";
  const [layout, setLayout] = useState<BadgeLayout>(() =>
    typeof window !== "undefined" && window.matchMedia?.(narrow).matches ? "portrait" : "landscape");
  useEffect(() => {
    const mq = window.matchMedia?.(narrow);
    if (!mq) return;
    const on = () => setLayout(mq.matches ? "portrait" : "landscape");
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  const holder = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [saving, setSaving] = useState(false);
  const code = fob.data ?? null;
  const name = me.data?.full_name ?? "";
  const ready = !!name && isBadgeCode(code) && art.isSuccess;

  useEffect(() => {
    const box = holder.current;
    if (!box || !ready) return;
    const svg = breakBadgeSvg(document, { name, code: code! }, art.data, { layout });
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.setAttribute("class", "h-auto w-full");
    box.replaceChildren(svg);
    svgRef.current = svg;
    return () => { box.replaceChildren(); svgRef.current = null; };
  }, [ready, name, code, art.data, layout]);

  const download = async () => {
    if (!svgRef.current || !code) return;
    setSaving(true);
    try {
      const copy = svgRef.current.cloneNode(true) as SVGSVGElement;
      const { w, h } = badgeSize(layout);
      copy.setAttribute("width", String(w));
      copy.setAttribute("height", String(h));
      const blob = await breakBadgePng(copy, 3);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `break-badge-${code}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error((e as Error).message || "Could not save the badge");
    } finally {
      setSaving(false);
    }
  };

  let body: React.ReactNode;
  if (sharedTablet) {
    body = <p className="text-sm text-muted-foreground">This is a shared tablet. Open My Break Badge on your own phone.</p>;
  } else if (me.isError || fob.isError) {
    body = <LoadFailed message="We couldn't load your badge just now." onRetry={() => { void me.refetch(); void fob.refetch(); }} />;
  } else if (me.isPending || (me.data && fob.isPending)) {
    body = <Skeleton className="aspect-[1050/640] w-full rounded-2xl" />;
  } else if (!me.data) {
    body = <p className="text-sm text-muted-foreground" data-testid="badge-no-record">Your login is not linked to your employee record yet. Link it on My Overtime first.</p>;
  } else if (!code) {
    body = <p className="text-sm text-muted-foreground" data-testid="badge-no-code">You don't have a break code yet. Ask your supervisor to give you one in Clock &amp; Breaks.</p>;
  } else if (!isBadgeCode(code)) {
    body = <p className="text-sm text-muted-foreground" data-testid="badge-bad-code">Your break code is not a 10-digit badge code. Ask your supervisor for a new code in Clock &amp; Breaks.</p>;
  } else {
    body = (
      <div className="space-y-4">
        <div ref={holder} className={layout === "portrait" ? "mx-auto w-full max-w-sm drop-shadow-sm" : "mx-auto w-full max-w-2xl drop-shadow-sm"} data-testid="my-break-badge">
          {!art.isSuccess && <Skeleton className={layout === "portrait" ? "aspect-[640/1000] w-full rounded-2xl" : "aspect-[1050/640] w-full rounded-2xl"} />}
        </div>
        <div className="flex justify-center">
          <Button type="button" size="lg" onClick={() => void download()} disabled={!ready || saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Download Badge
          </Button>
        </div>
      </div>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-4">
        <ModuleHeader module="Breaks" title="My Break Badge" description="Show this at the break kiosk, or save it to your phone." brand />
        <Card>
          <CardContent className="p-4 sm:p-6">{body}</CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
