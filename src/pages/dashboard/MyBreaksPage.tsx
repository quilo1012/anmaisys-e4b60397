import { Card, CardContent } from "@/components/ui/card";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ModuleHeader } from "@/components/ui/ModuleHeader";
import { MyBreaksCard } from "@/components/workforce/MyBreaksCard";
import { isSharedTabletSession } from "@/lib/sharedTabletSession";

/**
 * My Breaks (20/12/2026): the employee's own break, on a page of its own.
 *
 * It used to sit at the top of My Overtime, which mixed two questions on one screen.
 * The card and its rules are unchanged — `my_break_status()` answers only for the
 * signed-in person's record, the same figures the kiosk uses, refreshed every 30 s.
 */
export default function MyBreaksPage() {
  const sharedTablet = isSharedTabletSession();
  return (
    <DashboardLayout>
      <div className="mx-auto max-w-xl space-y-4">
        <ModuleHeader
          module="Production"
          title="My Breaks"
          description="Your break this shift: used, left, and whether you are on one now."
          brand
        />
        {sharedTablet ? (
          <Card><CardContent className="p-4 text-sm">
            This tablet is signed in for the line, not for one person, so it cannot show anybody's
            breaks. Open this page on your own phone, signed in with your badge.
          </CardContent></Card>
        ) : (
          <>
            <MyBreaksCard />
            <p className="px-1 text-xs text-muted-foreground" data-testid="my-breaks-empty-note">
              Nothing above? Your breaks show here once you have clocked a break at the kiosk this shift
              and your badge is linked to your account.
            </p>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
