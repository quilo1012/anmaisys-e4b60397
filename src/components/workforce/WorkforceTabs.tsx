import { useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useRole } from "@/hooks/useRole";
import { Users, Contact, CalendarDays, Clock, Calculator, HandCoins, UserCog } from "lucide-react";

/**
 * The screens that are all about the same people, joined at the top.
 *
 * They were separate sidebar rows — Headcount, Leave, Attendance, Finance Close —
 * which put four entries in a menu for what is one job seen from four angles: who is
 * in today, who is off, who clocked on, and what that costs. The board is where
 * somebody starts, so the others hang off it. Employee joined them when the Workforce
 * screen was retired, since the records it held feed all of the others. It is reachable
 * only from here — it was on the System Hub too, which put the same screen in two
 * places and made the hub look like the way in when the board is.
 *
 * Routes are unchanged, so a bookmark or a link from another screen still lands where
 * it did. Only the way in moved.
 */
const TABS = [
  { to: "/dashboard/headcount", label: "Board", description: "Workforce Planning & Headcount", icon: Users },
  { to: "/dashboard/people", label: "Employee", description: "Employee Records & Information", icon: Contact },
  { to: "/dashboard/leave", label: "Annual Leave", description: "Holidays & Unpaid Leave", icon: CalendarDays },
  { to: "/dashboard/attendance", label: "Attendance", description: "Time & Attendance Management", icon: Clock },
  { to: "/dashboard/overtime", label: "Overtime", description: "Overtime Shifts & Bookings", icon: HandCoins },
  { to: "/dashboard/finance-close", label: "Finance Close", description: "Overtime Verification & Payroll", icon: Calculator },
  { to: "/users/manage", label: "User Management", description: "Users, Roles & Permissions", icon: UserCog },
];

export function WorkforceTabs() {
  const { can } = useRole();
  const visibleTabs = TABS.filter((t) => can(
    t.to === "/dashboard/people" ? "employees.view" :
    t.to === "/dashboard/headcount" ? "headcount.view" :
    t.to === "/dashboard/overtime" ? "overtime.manage" :
    t.to === "/users/manage" ? "users.manage" : "workforce.view",
  ));
  // On a phone the seven tabs wrapped into three rows — a fifth of the first screen
  // spent on the question "which tab?". Below 640px they are one row that scrolls
  // sideways, with the current one scrolled into view; from 640px they wrap as before.
  const strip = useRef<HTMLElement | null>(null);
  const { pathname, search } = useLocation();
  useEffect(() => {
    const active = strip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active || !strip.current || strip.current.scrollWidth <= strip.current.clientWidth) return;
    strip.current.scrollLeft = active.offsetLeft - 8;
  }, [pathname]);
  return (
    // A module bar rather than a row of pills: the sections sit on one rule, the one
    // you are on is underlined in the primary colour and set in the darker ink, and the
    // rest stay quiet until pointed at. Left-aligned with the page, as tabs read.
    <nav
      ref={strip}
      aria-label="Workforce sections"
      className="-mx-3 flex items-stretch gap-0.5 overflow-x-auto border-b px-3 [scrollbar-width:none] sm:mx-0 sm:px-0 print:hidden [&::-webkit-scrollbar]:hidden"
    >
      {visibleTabs.map((t) => (
        <NavLink
          key={t.to}
          title={t.description}
          // The Board keeps its date and shift (?date=&shift=) when pressed while already
          // on it. Other tabs go to their plain route, as before.
          to={t.to === "/dashboard/headcount" && pathname === t.to ? { pathname: t.to, search } : t.to}
          end
          className={({ isActive }) =>
            cn(
              // 44px on a tablet-sized target; the underline sits on the bar's own rule.
              "group relative -mb-px inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isActive
                ? "border-primary font-semibold text-foreground"
                : "border-transparent font-medium text-muted-foreground hover:border-border hover:text-foreground",
            )
          }
        >
          {({ isActive }) => (
            <>
              <t.icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} aria-hidden />
              {t.label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
