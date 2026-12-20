import { ReactNode, useState, useEffect, useRef } from "react";
import { EMPLOYEE_FEATURES } from "@/lib/employeeFeatures";
import { awaitingResumeSummary } from "@/lib/awaitingResume";
import { useAuth } from "@/contexts/AuthContext";
import { NavLink } from "@/components/NavLink";
import { getCurrentFactoryShift, SHIFT_LABEL } from "@/lib/shifts";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Timer, ClipboardList, Users, UsersRound, Package, LogOut, LayoutDashboard, BarChart3, Cog, AlertCircle, Shield, ShieldCheck, Monitor, DollarSign, Sun, Moon, Clock, PowerOff, Settings as SettingsIcon, Factory, Boxes, History, Gauge, FileBarChart, AlertTriangle, Trophy, Calculator, Brain, Radar, Radio, MessageCircle, CalendarDays, Megaphone, TrendingUp, PanelLeft, PanelLeftClose, PanelLeftOpen, Target, Warehouse, HandCoins, Hand, CalendarCheck, Link2, Search, X, KeyRound, ListChecks, Activity, QrCode, Home, Coffee } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Link, useLocation, useNavigate } from "react-router-dom";
import appliedLogo from "@/assets/appliedlogo.jpeg";
import { Button } from "@/components/ui/button";
import { OnlineEngineersPanel } from "@/components/OnlineEngineersPanel";
import { NotificationPanel } from "@/components/NotificationPanel";
import { dashboardPathFor, type Role, can, canForDevice, subscribePermissionOverrides, subscribeMobileHidden, ALL_ROLES, ALL_ACTIONS, isPermissionOverridden, roleHolds, roleTitle, PREMIUM_ADMIN_TITLE, type DeviceType, type Action } from "@/lib/permissions";
import { useIsMobile } from "@/hooks/use-mobile";
import { useHideOnScroll } from "@/hooks/use-hide-on-scroll";
import { useDeviceType } from "@/hooks/use-device-type";
import { MobileTabBar } from "@/components/MobileTabBar";
import { MobileAppHeader } from "@/components/shell/MobileAppHeader";
import { InShellContentContext, ShellTitleContext } from "@/components/shell/shellTitle";
import { cn } from "@/lib/utils";
import { PushOnboarding } from "@/components/PushOnboarding";
import { PushPromptBanner } from "@/components/PushPromptBanner";
import { AudioStatusButton } from "@/components/AudioStatusButton";
import { useCriticalAlert } from "@/contexts/CriticalAlertContext";
import { useHeartbeat } from "@/hooks/useHeartbeat";
import { useStoppedLinesCount } from "@/hooks/useStoppedLinesCount";
import { BackButton } from "@/components/BackButton";
import { useDMUnreadCount, unlockDMAudio } from "@/hooks/useDirectMessages";
import { useGroupAlerts } from "@/hooks/useChat";
import { MyAvatar } from "@/components/chat/ChatAvatar";
import { ProfilePhotoDialog } from "@/components/chat/ProfilePhotoDialog";
import { AvailabilityMenu } from "@/components/chat/AvailabilityMenu";
import { endMyPresence } from "@/components/chat/PresenceHeartbeat";
import { useTelemetryCrashCount } from "@/hooks/useTelemetryBadge";
import { UpcomingMeetingsWidget } from "@/components/meetings/UpcomingMeetingsWidget";
import { UnreadAnnouncementsWidget } from "@/components/announcements/UnreadAnnouncementsWidget";
import type { Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];

export interface NavItem {
  title: string;
  description?: string;
  /**
   * What the row is called on the phone's bottom bar, where the sidebar's width is
   * not available: each label is capped at 68px and truncated, which holds about
   * eleven characters. Without it a row renders as "My Produc…" or "Control Cent…" —
   * an ellipsis where the distinguishing word was. Omit it when the title already fits.
   */
  shortTitle?: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: AppRole[];
  group: string;
  action?: Action;
  /**
   * Sub-pages that hang off this row. In the full menu they are indented under it;
   * in the icon rail they are the contents of the icon's flyout, so nothing that is
   * reachable with the labels on becomes unreachable with them off.
   */
  children?: { title: string; url: string }[];
}


/**
 * A ordem por que a barra lateral desenha os grupos, e a lista completa deles.
 *
 * Um item cujo grupo não esteja aqui não é desenhado — some do menu sem erro
 * nenhum. Era por isso que `navigation.test.ts` guardava uma cópia desta lista, e
 * uma cópia é uma coisa que se esquece de actualizar: agora o teste lê esta.
 *
 * Planning, Reports e Communication já não têm itens. Ficam na lista para que um
 * item que ainda carregue o grupo antigo apareça em vez de desaparecer.
 */
export const SIDEBAR_GROUPS = [
  "Overview", "Maintenance", "Production", "Warehouse", "Quality",
  "Planning", "Reports", "Communication", "Administration", "System",
] as const;

/**
 * Sections taken off a role's menu while the role keeps the access (owner's decision,
 * 18/12/2026). The Production Office Admin works on Production, so the other sections
 * are not drawn for it; every page in them still opens from a link or a typed address,
 * and the Permissions page still decides what the role may do there.
 */
export const HIDDEN_GROUPS_BY_ROLE: Partial<Record<AppRole, readonly (typeof SIDEBAR_GROUPS)[number][]>> = {
  production_office_admin: ["Overview", "Maintenance", "Warehouse", "Quality", "Communication"],
};

/**
 * Whether a row is drawn for a role.
 *
 * `roles` says which rows a role gets OUT OF THE BOX — it is what keeps an operator on
 * "My Production" and a manager on "Targets" when both hold the same action. It was
 * also the whole answer, and that made the Permissions page half a switch: taking an
 * action away removed the row (`canForDevice` below), but GRANTING one did nothing.
 * Headcount names `["admin"]`; an admin ticked `headcount.view` for the office admin,
 * the route opened, the database agreed — and the menu stayed exactly as it was, so the
 * change looked as though it had not saved.
 *
 * A grant made on the Permissions page now brings the row with it. Only an override
 * counts, never the matrix default: a default the row does not name is a decision
 * somebody made in this file, and the navigation tests hold it to account.
 */
export function navItemShows(item: NavItem, role: AppRole, device: DeviceType): boolean {
  if (HIDDEN_GROUPS_BY_ROLE[role]?.includes(item.group as (typeof SIDEBAR_GROUPS)[number])) return false;
  // These logins keep only conversations in Communication, even with a view grant.
  // Menu visibility does not change the underlying page permissions.
  if ((role === "employee" || role === "operator")
    && item.group === "Communication" && item.url !== "/dashboard/communication") return false;
  const granted = !!item.action
    && isPermissionOverridden(role as Role, item.action)
    && roleHolds(role as Role, item.action);
  if (!item.roles.includes(role) && !granted) return false;
  // Respect per-role, per-device visibility (Desktop / Tablet / Mobile).
  return !item.action || canForDevice(role as Role, item.action, device);
}

export const navItems: NavItem[] = [
  // Overview
  { title: "Operator Panel", shortTitle: "Panel", url: "/dashboard/operator", icon: LayoutDashboard, roles: ["operator"], group: "Overview", action: "dashboard.operator" },
  { title: "My Production", shortTitle: "Production", url: "/dashboard/operator/my-production", icon: Factory, roles: ["operator"], group: "Overview", action: "production.target.view" },
  { title: "My Team", shortTitle: "Team", url: "/dashboard/operator/team", icon: UsersRound, roles: ["operator"], group: "Overview", action: "dashboard.operator" },
  // "My Scorecard" used to sit here, third so it landed in the phone's bottom bar.
  // The operator's screen no longer offers it at all — neither here nor as a tile on
  // the line hub. /dashboard/leader/scorecard still exists and still asks for the PIN;
  // it just has no link pointing at it from the tablet.
  { title: "Dashboard", url: "/dashboard/engineer", icon: LayoutDashboard, roles: ["engineer"], group: "Overview", action: "dashboard.engineer" },
  // "My Tasks" and "History" used to sit here as separate entries. Both opened the
  // same page as Dashboard and only scrolled to a section of it, so the menu offered
  // three doors into one room — and clicking Dashboard from either of them appeared to
  // do nothing, because the page was already open.
  { title: "Dashboard", url: "/dashboard/manager", icon: LayoutDashboard, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Overview", action: "dashboard.manager" },
  // The route asks for `dashboard.warehouse`; without the action here the row was the
  // one thing in the menu filtered by role name alone. Two models for the same door,
  // and the role list is the one that cannot be edited on the Permissions page.
  { title: "Dashboard", url: "/dashboard/warehouse", icon: LayoutDashboard, roles: ["warehouse"], group: "Overview", action: "dashboard.warehouse" },
  // Control Center is OFF the menu, and only off the menu. Nobody is using the wall
  // map today — it exists for a screen on the maintenance floor that is not up — so
  // it was costing a row in the Overview of five roles to be scrolled past.
  //
  // Nothing else was touched: /dashboard/control-center still opens, still asks for
  // `controlcenter.view`, and the Manager Dashboard still has the button that goes
  // there. Same treatment /dashboard/workforce already has. Putting it back is one
  // line here, which is the point of hiding it this way rather than deleting it.


  // Maintenance. Each department opens on its own dashboard: the rows under it are
  // the screens its cards link into.
  { title: "Maintenance Dashboard", shortTitle: "Overview", url: "/dashboard/departments/maintenance", icon: LayoutDashboard, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Maintenance", action: "dashboard.maintenance" },
  { title: "Maintenance Orders", shortTitle: "Orders", url: "/dashboard/work-orders", icon: ClipboardList, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Maintenance", action: "wo.view" },
    { title: "Downtime & Reliability", shortTitle: "Downtime", url: "/dashboard/downtime", icon: Clock, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Maintenance", action: "downtime.view" },
  { title: "Problem Analysis", shortTitle: "Analysis", url: "/dashboard/maintenance-analysis", icon: Search, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Maintenance", action: "reliability.view" },
  { title: "PM Intelligence", shortTitle: "PM Intel", url: "/dashboard/pm-intelligence", icon: Brain, roles: ["admin", "manager", "maintenance_manager", "engineer", "production_office_admin"], group: "Maintenance", action: "pm.view" },

  // Assets
  { title: "Machines", url: "/dashboard/machines", icon: Cog, roles: ["admin", "manager", "maintenance_manager", "warehouse", "production_office_admin"], group: "Maintenance", action: "machines.view" },
  { title: "Engineers (PIN)", shortTitle: "Engineers", url: "/dashboard/engineers", icon: KeyRound, roles: ["maintenance_manager"], group: "Maintenance", action: "engineers.manage" },
  { title: "Problems", url: "/dashboard/problems", icon: AlertCircle, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Maintenance", action: "problems.view" },
  // warehouse was the one role holding stock.view without a row for it — the
  // people who keep the parts could not open the parts screen from the menu.
  { title: "Stock", url: "/dashboard/stock", icon: Package, roles: ["admin", "manager", "maintenance_manager", "engineer", "warehouse", "production_office_admin"], group: "Maintenance", action: "stock.view" },

  // Production. The order is the group's argument, and the sidebar renders these in
  // array order, so it is written here rather than left to whoever appends next:
  // the reviews first (RAG Weekly, Performance — how the week and the lines went),
  // then what the lines run (SKU Products), then the shift's own record (Production
  // Control), and last the people behind it (Headcount, the only admin-only row
  // here). Reading down goes from the week to the shift to the people, which is the
  // order the questions are asked in.
  // It was previously Production Control, RAG Weekly, Performance, SKU Products,
  // Quality — with Headcount declared sixty lines below among the admin screens, so
  // it landed last with nothing near it to say why.
  { title: "Production Dashboard", shortTitle: "Overview", url: "/dashboard/departments/production", icon: LayoutDashboard, roles: ["admin", "manager", "production_office_admin"], group: "Production", action: "dashboard.production" },
  { title: "RAG Weekly", url: "/dashboard/rag-weekly", icon: Gauge, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Production", action: "rag.view" },
  // The leader scorecard has no row of its own: it is opened from Performance, on
  // the leader the page is already filtered to, so the week and the shift travel
  // with the link. A menu row would have opened it on nobody in particular.
  // Performance carried Gauge as well, so two adjacent rows opened with the same
  // icon and the icon column stopped telling the two apart. RAG Weekly keeps the
  // dial — it IS a red/amber/green reading; Performance is a trend against target.
  // maintenance_manager holds production.performance.view and production.manage
  // and had a row for neither: eight rows, none of them the week or the shift.
  //
  // quality_supervisor is here for the scorecard, not for the trend. This row is
  // the only way to a leader's card, and the two people who approve the week had
  // one row in the whole sidebar — Quality.
  { title: "Performance", url: "/dashboard/production-performance", icon: TrendingUp, roles: ["admin", "manager", "quality_supervisor", "maintenance_manager", "production_office_admin"], group: "Production", action: "production.performance.view" },
  // A diagnostic for now: per line and shift, what the forecast can say and what it
  // is still missing. Same roles as the MATRIX grants smarttarget.view, so the two
  // lists say the same thing.
  { title: "Smart Target", shortTitle: "Target", url: "/dashboard/smart-target", icon: Target, roles: ["admin", "production_office_admin"], group: "Production", action: "smarttarget.view" },
  { title: "Fill speed matrix", shortTitle: "Fill", url: "/dashboard/fill-speed-matrix", icon: Gauge, roles: ["admin", "production_office_admin"], group: "Production", action: "smarttarget.view" },
  { title: "SKU Products", url: "/dashboard/sku-products", icon: Boxes, roles: ["admin", "manager", "production_office_admin"], group: "Production", action: "sku.manage" },
  { title: "Production Control", url: "/dashboard/shift-history", icon: History, roles: ["admin", "manager", "maintenance_manager", "production_office_admin"], group: "Production", action: "production.manage" },
  // Headcount is the way in to all four workforce screens. Leave, Attendance and
  // Finance Close are reached from the tab bar on the board rather than from here:
  // they are one job seen from four angles, and four menu rows said they were four
  // jobs.
  //
  // The older Workforce board stays OFF the menu: seventeen people have no shift
  // pattern and fourteen no department, so it would be read as the rota when it is
  // still an import. The route, the screen, the hooks and the data all remain —
  // /dashboard/workforce still opens for an admin who types it.
  { title: "Board", description: "Workforce Planning & Headcount", url: "/dashboard/headcount", icon: UsersRound, roles: ["admin"], group: "Production", action: "headcount.view" },
  { title: "Employee", description: "Employee Records & Information", url: "/dashboard/people", icon: Users, roles: ["manager"], group: "Production", action: "employees.view" },
  // Clock in, breaks and clock out from the FOB kiosk (BLOCO 174): the same people,
  // seen from the door of the break room. Its own record, not the board or TimeMoto.
  { title: "Clock & Breaks", shortTitle: "Breaks", description: "FOB kiosk: clock in, breaks, clock out", url: "/dashboard/breaks", icon: Timer, roles: ["admin", "manager", "production_office_admin"], group: "Production", action: "breaks.view" },
  // Overtime is asked for before it is worked, and the ask is the manager's: it is
  // the one Workforce screen a manager reaches without the admin-only board, so it
  // gets a row of its own rather than living only on the board's tab bar.
  { title: "Overtime", description: "Overtime Shifts & Bookings", url: "/dashboard/overtime", icon: HandCoins, roles: ["manager", "production_office_admin"], group: "Production", action: "overtime.manage" },
  // The floor's side of the same thing: the asks that apply to you, and Yes / No.
  //
  // Sem `operator`: essas contas são de LINHA, não de pessoa — ver
  // `operator_line_accounts` e a migração 20261009090000, que já recusa ligá-las a um
  // funcionário. Um turno inteiro ao mesmo tablet respondia como a mesma pessoa.
  //
  // `employee` ONLY, 23/10, joining the two rows below it. An ask reaches a person
  // through `my_overtime_identity()`, which reads `employees.user_id = auth.uid()` — so
  // a login with no employee record can never be asked, and this screen can never have
  // anything on it. Counted in production before removing the row: of the five roles
  // that carried it, manager, production_office_admin, maintenance_manager, warehouse
  // and quality_supervisor hold SEVEN logins between them and ZERO linked employee
  // records, and `overtime_responses` has 281 answers from employees and not one from
  // any of them.
  //
  // Nothing was taken away but the row. The overtime ask no longer pops up as an
  // alert on the employee's app: asks are seen on the board, and My Overtime is still
  // reachable by URL.
  // That matters for the admin account that is linked to a record and has answered
  // five times — admin never had this row and reached it that way already.
  // The employee portal's home (20/12/2026): first row, so it is first on the phone too.
  { title: "Home", shortTitle: "Home", url: "/dashboard/my-home", icon: Home, roles: ["employee"], group: "Production", action: "attendance.view_own" },
  { title: "My Overtime", shortTitle: "Overtime", url: "/dashboard/my-overtime", icon: Hand, roles: ["employee"], group: "Production", action: "overtime.respond" },
  // The signed-in person's own record, and where they work the next two weeks. The
  // database answers both from the session alone (`my_attendance`), so they can only
  // ever show the reader's own.
  //
  // `employee` ONLY, asked for on 23/10. These two read the factory clock and the
  // headcount board, and both are records of the floor: TimeMoto writes a row when a
  // badge touches the door, and the board places people on lines. A manager, a
  // maintenance manager, the office admin, quality and warehouse are not placed on the
  // board and mostly are not clocked by that door, so the screens opened on an empty
  // fortnight and read as broken rather than as empty. Two menu rows apiece, for a
  // question those roles do not ask.
  //
  // Only the rows went. Both routes still open, still ask for `attendance.view_own`,
  // and the matrix still grants it — anybody who holds it reaches the screen by URL,
  // and the Permissions page can put the row back for a role without touching this
  // file. Same treatment /dashboard/workforce and Control Center already have.
  { title: "My Attendance", shortTitle: "Attendance", url: "/dashboard/my-attendance", icon: CalendarCheck, roles: ["employee"], group: "Production", action: "attendance.view_own" },
  // My Breaks: hidden on the employee login while the break system is tested before
  // going live (owner, 20/12/2026). Same treatment as My Break Badge below;
  // `EMPLOYEE_FEATURES.myBreaks = true` brings the row back.
  ...(EMPLOYEE_FEATURES.myBreaks
    ? [{ title: "My Breaks", shortTitle: "Breaks", url: "/dashboard/my-breaks", icon: Coffee, roles: ["employee"], group: "Production", action: "attendance.view_own" } as NavItem]
    : []),
  // My Break Badge (BLOCO 177): the employee's own kiosk code as a badge and QR.
  // Hidden on the employee login for now (owner, 20/12/2026): the row is left out while
  // `EMPLOYEE_FEATURES.breakBadge` is off rather than given `roles: []`, because it
  // shares `attendance.view_own` with My Attendance and an override of that action would
  // put it back. The page, its route and its data stay; `true` brings the row back.
  ...(EMPLOYEE_FEATURES.breakBadge
    ? [{ title: "My Break Badge", shortTitle: "Badge", url: "/dashboard/my-break-badge", icon: QrCode, roles: ["employee"], group: "Production", action: "attendance.view_own" } as NavItem]
    : []),
  // "Where I'm working" is OFF the employee login: owner's request, 24/11/2026. The row
  // is deleted rather than given `roles: []`, because it shared `attendance.view_own`
  // with My Attendance — a Permissions-page override of that action for `employee`
  // would have put it straight back in `navItemShows`. The route still exists for the
  // roles that are not employees, and sends an employee to their home screen
  // (`EmployeeLeavesWorkArea` in App.tsx). Bringing it back is a product decision.

  // ── Warehouse ────────────────────────────────────────────────────────────────
  // O armazém é um departamento, não um ecrã de manutenção, e estava debaixo do
  // cabeçalho MAINTENANCE a dizer o contrário. A própria página promete que uma
  // espera do armazém nunca conta como avaria de linha; ter a linha do menu a
  // afirmar o contrário é a estrutura a contradizer o conteúdo.
  //
  // Um cabeçalho por cima de uma linha custa-se a si próprio, e foi isso que
  // dissolveu Assets, Reports e Communication. Aqui paga-se, pela mesma razão que
  // Quality paga o seu: o que a linha precisa de dizer é de quem é o ecrã, e
  // dentro de Maintenance não havia maneira de o dizer. É também o que sobra
  // quando a barra colapsa para ícones e os cabeçalhos desaparecem — daí o ícone
  // de armazém e não um de calendário, por mais que a matriz seja uma grelha.
  //
  // Dois títulos para um URL, um por papel: quem trabalha no armazém abre a sua
  // lista de pedidos, e quem administra vem ler o padrão das esperas.
  { title: "Wait Pattern", shortTitle: "Waits", url: "/dashboard/warehouse", icon: Warehouse, roles: ["admin"], group: "Warehouse", action: "dashboard.warehouse" },
  { title: "Service Requests", shortTitle: "Requests", url: "/dashboard/warehouse", icon: Warehouse, roles: ["warehouse"], group: "Warehouse", action: "wo.view" },

  // Quality has a heading of its own, under Production and not inside it.
  //
  // It sat as the fifth row of Production, between the shift's record and Headcount,
  // and that placement made a claim that is not true here: that quality is one of
  // the things a production run reports. It is the opposite — it is what a run
  // raises when something did not go to plan, it is read by people who do not run
  // lines, and it is the landing screen of `quality_supervisor`, a role that has no
  // business in RAG Weekly or SKU Products at all. The verdicts also split in a way
  // nothing else under Production does: `quality.validate` is the auditor's and
  // `quality.close` is not, and the database enforces the split
  // (enforce_quality_validation) rather than trusting this menu.
  //
  // So it is one row under its own name. That is deliberately against the rule that
  // dissolved Assets, Reports and Communication — a heading over a single row — and
  // the exception is written into the sidebar test beside System and Administration,
  // not left for the next reader to discover as a failure.
  // No `engineer` (19/10/2026): the engineer's sidebar is maintenance only.
  { title: "Quality", url: "/dashboard/quality", icon: AlertTriangle, roles: ["admin", "manager", "quality_supervisor", "production_office_admin"], group: "Quality", action: "quality.view" },

  // Analytics and Messages sit in Overview rather than each holding a group of its
  // own. The argument that dissolved Assets applies harder to a group of one: a
  // heading over a single row costs a line of sidebar and a beat of reading, and
  // returns nothing. For an admin that is two fewer headings over the same 17 links.
  //
  // Reports is OFF the menu on the same pass as Control Center, and for the same
  // reason: it is not being opened. It answers "how did the day/week/month go" across
  // production, downtime, maintenance and quality on one period — worth keeping, not
  // worth a permanent row until somebody asks it. The route, the page and
  // `useReportSummary` are all untouched, and it reads nothing of its own: every
  // figure comes from the screen it links to, so nothing goes stale while it is
  // hidden. Analytics stays, for the question it actually answers — digging, not
  // reporting.
  { title: "Analytics", url: "/dashboard/analytics", icon: BarChart3, roles: ["admin", "manager", "production_office_admin"], group: "Overview", action: "reports.analytics" },

  { title: "Communication Hub", shortTitle: "Messages", url: "/dashboard/communication", icon: MessageCircle, roles: ["admin", "manager", "operator", "supervisor", "production_office_admin", "employee"], group: "Communication", action: "chat.dm" },
  // Employees and line tablets keep only Communication Hub in their menu.
  // Other roles retain these links; pages and audience permissions are unchanged.
  { title: "Meetings", url: "/dashboard/communication/meetings", icon: CalendarDays, roles: ["admin", "manager", "maintenance_manager", "engineer", "warehouse", "quality_supervisor", "production_office_admin", "supervisor"], group: "Communication", action: "meetings.view" },
  { title: "Announcements", shortTitle: "Notices", url: "/dashboard/updates", icon: Megaphone, roles: ["admin", "manager", "maintenance_manager", "engineer", "warehouse", "quality_supervisor", "production_office_admin", "supervisor"], group: "Communication", action: "announcements.view" },

  // Administration — who can do what. Everything that configures the system itself
  // (the audit trail, the iTouching integration) lives under System.
  //
  // Setup, integrations and the audit trail, behind one door.
  //
  // These eight were eight sidebar rows — a third of the menu — for screens somebody
  // opens when something needs configuring, not screens they work in. They pushed the
  // daily work down past the fold, which is backwards: a menu should be shortest for
  // what is used most.
  //
  // The hub also does what the sidebar could not, which is say what each one is for.
  // "iTouching Stop Codes" gives away nothing about deciding which alarms call out an
  // engineer, and that decision is exactly why WO-639 and WO-640 were ever raised.
  //
  // Every route still exists and is still reachable directly; only the way in moved.
  // Same as the Warehouse row above: the route asks for `system.hub`, so the menu asks
  // for it too.
  { title: "System", url: "/dashboard/system", icon: SettingsIcon, roles: ["admin"], group: "System", action: "system.hub" },

  // Users stays in the sidebar for managers, who can reach it but have no business
  // in the rest of the hub. Folding it in would have cost them the link or given
  // them the audit trail and the integration settings to go with it.
  { title: "User Management", description: "Users, Roles & Permissions", url: "/users/manage", icon: Users, roles: ["manager"], group: "Administration", action: "users.manage" },
  // Beside Users for the same reason: the manager is the "supervisor" the badge prompt
  // sends people to. The admin reaches it from the System hub.
  { title: "Link accounts", url: "/dashboard/link-accounts", icon: Link2, roles: ["manager"], group: "Administration", action: "employees.link_login" },
];


function useDarkMode() {
  const [dark, setDark] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("theme") === "dark";
  });
  useEffect(() => {
    const root = document.documentElement;
    if (dark) { root.classList.add("dark"); } else { root.classList.remove("dark"); }
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);
  return { dark, toggle: () => setDark((d) => !d) };
}

/**
 * `personal` is the employee's own phone or laptop (19/12/2026): the time to the minute and
 * nothing else. The factory-shift chip said "NIGHT SHIFT" to a day-crew person at 20:30 —
 * the factory's shift, not theirs, which read as if the app had them on nights — and a
 * seconds counter ticking in the corner is a control-room thing, not a payslip-and-overtime one.
 */
function LiveClock({ personal = false }: { personal?: boolean }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), personal ? 15_000 : 1000);
    return () => clearInterval(timer);
  }, [personal]);
  const timeShort = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const timeLong = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const date = now.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
  if (personal) {
    const day = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    return (
      <div className="hidden xs:flex sm:flex items-center gap-2 text-xs sm:text-sm font-figure text-muted-foreground" data-testid="personal-clock">
        <span className="hidden md:inline">{day}</span>
        <span className="font-semibold text-foreground">{timeShort}</span>
      </div>
    );
  }
  return (
    <div className="hidden xs:flex sm:flex text-xs sm:text-sm font-figure text-muted-foreground items-center">
      <span className="font-semibold text-foreground sm:hidden">{timeShort}</span>
      <span className="hidden sm:inline font-semibold text-foreground">{timeLong}</span>
      {/* The date only where there is room for it: with the sidebar open, a 1280px
          screen wrapped the whole top bar onto a second row for it. */}
      <span className="mx-2 hidden 2xl:inline">—</span>
      <span className="hidden 2xl:inline">{date}</span>
      {/* The shift used to live in the greeting banner on every landing screen. The
          banner is gone; this is the one fact in it that was not already here, and
          on a system where a night starting Monday is filed under Monday, knowing
          which shift you are looking at is not decoration. */}
      <span
        className="ml-2 hidden rounded bg-muted px-1.5 py-0.5 text-2xs font-semibold uppercase tracking-wider lg:inline"
        title={`${date} · ${SHIFT_LABEL[getCurrentFactoryShift().shiftCode]}`}
      >
        <span className="2xl:hidden">{SHIFT_LABEL[getCurrentFactoryShift().shiftCode].replace(/\s*\(.*\)\s*$/, "")}</span>
        <span className="hidden 2xl:inline">{SHIFT_LABEL[getCurrentFactoryShift().shiftCode]}</span>
      </span>
    </div>
  );
}

const SIDEBAR_STORAGE_KEY = "an_sidebar_open";
const SIDEBAR_STATE_KEY = "an_sidebar_state";

/** Expanded (full menu) -> Rail (icons only) -> Hidden (off-canvas). */
type SidebarUiState = "expanded" | "rail" | "hidden";

/**
 * A monitor and a factory tablet are two different places to work, and the state
 * that suits one does not suit the other: the same account wants the full menu on a
 * 1440px screen and the rail on a 1024px tablet. So the choice is remembered per
 * device class, under its own key, and the old single key is still read once so
 * nobody loses the state they already set.
 */
type SidebarScope = "desktop" | "tablet";
function sidebarScope(): SidebarScope {
  if (typeof window === "undefined") return "desktop";
  return window.innerWidth >= 1024 ? "desktop" : "tablet";
}

function readSavedSidebarState(scope: SidebarScope = sidebarScope()): SidebarUiState | null {
  if (typeof window === "undefined") return null;
  const valid = (v: string | null): SidebarUiState | null =>
    v === "expanded" || v === "rail" || v === "hidden" ? v : null;
  try {
    return (
      valid(window.localStorage.getItem(`${SIDEBAR_STATE_KEY}:${scope}`)) ??
      valid(window.localStorage.getItem(SIDEBAR_STATE_KEY))
    );
  } catch { /* ignore */ }
  return null;
}

function readSavedSidebarPreference(): boolean | null {
  if (typeof document === "undefined") return null;
  const saved = readSavedSidebarState();
  if (saved) return saved === "expanded";
  try {
    const ls = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (ls === "true") return true;
    if (ls === "false") return false;
  } catch { /* ignore */ }
  const m = document.cookie.match(/(?:^|;\s*)sidebar:state=(true|false)/);
  if (m) return m[1] === "true";
  return null;
}


/**
 * The flyout that makes the icon rail usable: hovering (or focusing, or clicking) a
 * group marker or an icon with sub-pages names every page behind it. Opens on hover
 * as well as click because the rail is scanned with the mouse, not clicked blind.
 */
function RailFlyout({
  label,
  items,
  children,
}: {
  label: string;
  items: { title: string; url: string }[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild onMouseEnter={() => setOpen(true)} onFocus={() => setOpen(true)}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="right"
        align="start"
        className="w-56"
        onMouseLeave={() => setOpen(false)}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuLabel className="text-2xs uppercase tracking-wider text-muted-foreground">
          {label}
        </DropdownMenuLabel>
        {items.map((i) => (
          <DropdownMenuItem key={i.title + i.url} asChild>
            <Link to={i.url}>{i.title}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// SidebarFooterToggle lived here. The sidebar still collapses — the rail on its edge
// and the panel button in the header both do it — so a third control spending a row
// of the menu to say so was one too many.

function SidebarNav({ filteredItems, permissionOverrideCount, dmUnread, crashCount }: { filteredItems: NavItem[]; permissionOverrideCount: number; dmUnread: number; crashCount: number }) {
  const location = useLocation();
  const { state, isMobile: inDrawer, setOpenMobile } = useSidebar();
  // `state` is the desktop rail's. A phone keeps it "collapsed" (the rail is its
  // default), and the drawer was drawing itself as a rail: "OVE", "MAI", "PRO"
  // stubs instead of the group names, and items pressed against the edge.
  const iconCollapsed = state === "collapsed" && !inDrawer;

  // Choosing a page closes the drawer. Nothing did: the page changed underneath and
  // the menu stayed over it, so every trip through the menu cost a second tap on the
  // dimmed edge to see where you had gone.
  //
  // Only on a CHANGE of route. This list mounts when the drawer opens (it lives inside
  // the sheet), so an effect that also ran on mount closed the drawer the instant it
  // opened — the first version of this did exactly that.
  const routeKey = `${location.pathname}${location.search}`;
  const openedAt = useRef(routeKey);
  useEffect(() => {
    if (openedAt.current === routeKey) return;
    openedAt.current = routeKey;
    if (inDrawer) setOpenMobile(false);
  }, [routeKey, inDrawer, setOpenMobile]);
  // Assets folded into Maintenance. Machines, Problems and Stock are what maintenance
  // works on — three items in a group of their own bought a heading and a click for
  // nothing, and on a laptop the sidebar ran past the fold.
  // Reports and Communication held one item each and are gone with them. The names
  // stay in the list so an item still carrying the old group is rendered rather than
  // silently dropped from the menu.
  const grouped = SIDEBAR_GROUPS.map((g) => ({
    label: g,
    items: filteredItems.filter((i) => i.group === g),
  })).filter((g) => g.items.length > 0);

  // An item with a query (`?tab=…`) is active only on that exact query. An item without
  // one is active on its page whatever the query says — an open conversation
  // (`/dashboard/communication?c=…`) or a bell link (`/dashboard/updates?a=…`) is still
  // that page — unless another item names this same page with the query on screen.
  const isItemActive = (url: string) => {
    const [path, query = ""] = url.split("?");
    if (location.pathname !== path) return false;
    const search = location.search || "";
    if (query) return search === `?${query}`;
    if (!search) return true;
    const all = filteredItems.flatMap((i) => [i, ...(i.children ?? [])]);
    return !all.some((i) => i.url === `${path}${search}`);
  };

  const groupHasActive = (items: NavItem[]) => items.some((i) => isItemActive(i.url));

  // Only one group is open at a time. Default to the group containing the active route,
  // or the first group if none. Operator/engineer with very few items: keep all open.
  const compact = filteredItems.length > 4;
  const activeGroup = grouped.find((g) => groupHasActive(g.items))?.label ?? grouped[0]?.label ?? null;
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup);

  useEffect(() => {
    const next = grouped.find((g) => groupHasActive(g.items))?.label;
    if (next) setOpenGroup(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  return (
    <>
      {grouped.map((group) => {
        const isOpen = !compact || iconCollapsed || openGroup === group.label;
        return (
          <SidebarGroup key={group.label} className={cn("px-2", iconCollapsed && "px-0")}>
            {/* In the rail the group headings disappear with the labels, which leaves
                ~17 undifferentiated icons in one column. These 3-letter markers keep
                the section structure legible at 3rem wide — and they open a flyout
                naming every page in the section, so the rail is a menu you can read
                rather than a wall of icons you have to remember. */}
            {iconCollapsed && (
              <RailFlyout label={group.label} items={group.items}>
                <button
                  type="button"
                  aria-label={`${group.label} — open section`}
                  className="mx-auto flex w-full flex-col items-center gap-0.5 pt-1.5 pb-0.5 text-sidebar-foreground/50 hover:text-sidebar-foreground"
                >
                  <span className="text-2xs font-bold uppercase tracking-[0.1em]">
                    {group.label.slice(0, 3)}
                  </span>
                  <div className="w-6 border-t border-sidebar-border/60" />
                </button>
              </RailFlyout>
            )}

            {compact && !iconCollapsed && (
              <button
                type="button"
                onClick={() => setOpenGroup((prev) => (prev === group.label ? null : group.label))}
                className="flex w-full items-center justify-between px-2 py-1.5 text-2xs font-semibold uppercase tracking-wider text-sidebar-foreground/50 hover:text-sidebar-foreground transition-colors [[data-mobile=true]_&]:min-h-11 [[data-mobile=true]_&]:text-xs"
                aria-expanded={isOpen}
              >
                <span>{group.label}</span>
                <span className={`transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
              </button>
            )}
            {isOpen && (
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {group.items.map((item) => {
                    const active = isItemActive(item.url) || (item.children ?? []).some((c) => isItemActive(c.url));
                    const kids = item.children ?? [];
                    const button = (
                        <SidebarMenuButton
                          asChild
                          tooltip={kids.length ? `${item.title} (${kids.length} pages)` : item.description ?? item.title}
                          className={cn(
                            "h-9 rounded-md transition-colors [[data-mobile=true]_&]:h-11",
                            "group-data-[collapsible=icon]:h-10 group-data-[collapsible=icon]:w-10",
                            "group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:!p-0",
                            "group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:rounded-lg",
                          )}
                        >
                          <NavLink
                            to={item.url}
                            title={item.description}
                            end
                            className={cn(
                              "relative transition-colors",
                              active
                                ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium ring-1 ring-sidebar-border/60 shadow-sm group-data-[collapsible=icon]:ring-2 group-data-[collapsible=icon]:ring-primary"
                                : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
                            )}
                          >
                            {active && (
                              <span
                                className="hidden group-data-[collapsible=icon]:block absolute left-0 top-1 bottom-1 w-1 rounded-full bg-primary"
                                aria-hidden="true"
                              />
                            )}
                            <item.icon className="h-4 w-4 shrink-0 group-data-[collapsible=icon]:h-[18px] group-data-[collapsible=icon]:w-[18px]" />
                            <span className="text-sm group-data-[collapsible=icon]:hidden">{item.title}</span>
                            {item.title === "Permissions" && permissionOverrideCount > 0 && (
                              <span className="ml-auto rounded-full bg-primary/10 px-1.5 py-0 text-2xs font-medium text-primary group-data-[collapsible=icon]:hidden">
                                {permissionOverrideCount} custom
                              </span>
                            )}
                            {item.url === "/dashboard/communication" && dmUnread > 0 && (
                              <>
                                <span className="ml-auto rounded-full bg-destructive px-1.5 py-0 text-2xs font-semibold text-destructive-foreground min-w-[18px] text-center group-data-[collapsible=icon]:hidden">
                                  {dmUnread > 9 ? "9+" : dmUnread}
                                </span>
                                <span
                                  className="hidden group-data-[collapsible=icon]:block absolute top-1 right-1 h-2 w-2 rounded-full bg-destructive ring-2 ring-sidebar"
                                  aria-hidden="true"
                                />
                              </>
                            )}
                            {item.title === "Root Diagnostics" && crashCount > 0 && (
                              <>
                                <span className="ml-auto rounded-full bg-destructive px-1.5 py-0 text-2xs font-semibold text-destructive-foreground min-w-[18px] text-center group-data-[collapsible=icon]:hidden">
                                  {crashCount > 9 ? "9+" : crashCount}
                                </span>
                                <span
                                  className="hidden group-data-[collapsible=icon]:block absolute top-1 right-1 h-2 w-2 rounded-full bg-destructive ring-2 ring-sidebar"
                                  aria-hidden="true"
                                />
                              </>
                            )}
                          </NavLink>
                        </SidebarMenuButton>
                    );
                    return (
                      <SidebarMenuItem key={item.title + item.url}>
                        {/* In the rail a row with sub-pages opens them in a flyout —
                            nothing reachable with the labels on may become
                            unreachable with them off. */}
                        {iconCollapsed && kids.length > 0 ? (
                          <RailFlyout label={item.title} items={[{ title: item.title, url: item.url }, ...kids]}>
                            {button}
                          </RailFlyout>
                        ) : (
                          button
                        )}
                        {!iconCollapsed && kids.length > 0 && (
                          <ul className="ml-6 border-l border-sidebar-border/60 pl-2">
                            {kids.map((c) => (
                              <li key={c.url}>
                                <NavLink
                                  to={c.url}
                                  end
                                  className={cn(
                                    "block rounded-md px-2 py-1 text-xs transition-colors",
                                    isItemActive(c.url)
                                      ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                                      : "text-sidebar-foreground/70 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
                                  )}
                                >
                                  {c.title}
                                </NavLink>
                              </li>
                            ))}
                          </ul>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            )}
          </SidebarGroup>
        );
      })}
    </>
  );
}




const roleBadgeClass: Record<string, string> = {
  admin: "bg-destructive/15 text-destructive-strong border-destructive/30",
  manager: "bg-purple-500/15 text-purple-600 border-purple-500/30",
  supervisor: "bg-warning/15 text-warning-strong border-warning/30",
  maintenance_manager: "bg-purple-500/15 text-purple-600 border-purple-500/30",
  planner: "bg-success/15 text-success-strong border-success/30",
  engineer: "bg-primary/15 text-primary border-primary/30",
  co_engineer: "bg-primary/15 text-primary border-primary/30",
  operator: "bg-success/15 text-success-strong border-success/30",
  viewer: "bg-muted text-muted-foreground border-border",
  warehouse: "bg-primary/15 text-primary border-primary/30",
  quality_supervisor: "bg-primary/15 text-primary border-primary/30",
  production_office_admin: "bg-primary/15 text-primary border-primary/30",
};

// Exported so other screens can name a route the way the header does, instead of
// writing the same list out again.
export const routeTitles: Record<string, string> = {
  "/dashboard/operator": "Operator Panel",
  "/dashboard/operator/my-production": "My Production",
  "/dashboard/operator/team": "My Team",
  "/dashboard/leader/scorecard": "My Scorecard",
  "/dashboard/engineer": "Engineer Console",
  "/dashboard/manager": "Dashboard",
  "/dashboard/work-orders": "Maintenance Orders",
  "/dashboard/downtime": "Downtime",
  "/dashboard/stop-analysis": "Stop Analysis",
  "/dashboard/downtime-map": "Downtime Heatmap",
  "/dashboard/pm-intelligence": "PM Intelligence",
  "/dashboard/maintenance-analysis": "Maintenance Problem Analysis",
  "/dashboard/control-center": "Control Center",
  "/dashboard/preventive": "Preventive Maintenance",
  "/dashboard/warehouse": "Warehouse",
  "/dashboard/machines": "Machines",
  "/dashboard/problems": "Problems",
  "/dashboard/stock": "Stock",
  "/dashboard/shift-history": "Production Control",
  "/dashboard/rag-weekly": "RAG Weekly",
  "/dashboard/production-performance": "Performance",
  
  "/dashboard/quality": "Quality",
  "/dashboard/sku-products": "SKU Products",
  "/dashboard/product-allergens": "Product allergens",
  "/dashboard/analytics": "Analytics",
  "/dashboard/reliability": "Reliability Dashboard",
  "/dashboard/suppliers": "Suppliers & Purchasing",
  "/dashboard/communication": "Communication Hub",
  "/dashboard/communication/meetings": "Meetings",
  "/dashboard/messages": "Communication Hub",
  "/users/manage": "User Management",
  "/dashboard/engineers": "Engineers (PIN)",
  "/dashboard/permissions": "Permissions",
  "/dashboard/roles": "Role rules",
  "/dashboard/people": "Employee",
  "/dashboard/headcount": "Board",
  "/dashboard/departments/production": "Production Dashboard",
  "/dashboard/departments/maintenance": "Maintenance Dashboard",
  "/dashboard/overtime": "Overtime",
  "/dashboard/attendance": "Attendance",
  "/dashboard/leave": "Annual Leave",
  "/dashboard/finance-close": "Finance Close",
  "/dashboard/my-overtime": "My Overtime",
  "/dashboard/my-attendance": "My Attendance",
  "/dashboard/my-break-badge": "My Break Badge",
  "/dashboard/my-home": "Home",
  "/dashboard/my-breaks": "My Breaks",
  "/dashboard/breaks": "Clock & Breaks",
  "/dashboard/my-work-area": "Where I'm working",
  "/dashboard/link-accounts": "Link accounts",
  "/dashboard/audit-logs": "Audit Logs",
  "/dashboard/settings": "Settings",
  "/dashboard/intouch-settings": "iTouching Sync",
  "/dashboard/safetyculture-settings": "SafetyCulture",
  "/dashboard/intouch-machines": "iTouching Machines",
  "/dashboard/intouch-stop-codes": "iTouching Stop Codes",
  "/dashboard/phone-notifications": "Phone Notifications",
};

// The header's menu control opens a menu where the three sidebar states are
// chosen directly, instead of cycling through them with one press at a time.
// The icon shows where the menu IS; the radio item's dot marks the current
// state. Ctrl/Cmd+B keeps cycling through the states on its own — it goes
// through the same applySidebarState this menu calls, and does not open it.
const SIDEBAR_STATE_OPTIONS: { value: SidebarUiState; label: string; short: string; icon: typeof PanelLeft }[] = [
  { value: "expanded", label: "Full menu", short: "full menu", icon: PanelLeft },
  { value: "rail", label: "Icons only", short: "icons only", icon: PanelLeftClose },
  { value: "hidden", label: "Hide menu", short: "hidden", icon: PanelLeftOpen },
];

/** The shortcut that cycles the three states, written the way this machine writes it. */
const SIDEBAR_SHORTCUT =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘B" : "Ctrl+B";

function SidebarStateControl({ uiState, onSelect }: { uiState: SidebarUiState; onSelect: (next: SidebarUiState) => void }) {
  const current = SIDEBAR_STATE_OPTIONS.find((o) => o.value === uiState) ?? SIDEBAR_STATE_OPTIONS[0];
  const Icon = current.icon;
  const label = `Menu layout: ${current.short}. Open menu options (${SIDEBAR_SHORTCUT})`;
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            {/* It used to be a bare icon nobody pressed. It now says "Menu" on any
                screen with the room for it, and the tooltip names the current state. */}
            <Button
              variant="outline"
              size="sm"
              title={label}
              aria-label={label}
              aria-haspopup="menu"
              className="shrink-0 h-11 gap-1.5 px-2.5"
            >
              <Icon className="h-5 w-5" />
              <span className="hidden text-xs font-medium lg:inline">Menu</span>
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuLabel className="flex items-center justify-between text-2xs uppercase tracking-wider text-muted-foreground">
          <span>Menu layout</span>
          <kbd className="rounded border px-1 font-mono text-2xs normal-case">{SIDEBAR_SHORTCUT}</kbd>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={uiState} onValueChange={(v) => onSelect(v as SidebarUiState)}>
          {SIDEBAR_STATE_OPTIONS.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              <o.icon className="mr-2 h-4 w-4" />
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}


/**
 * The top of the menu. On a desktop it is the Applied Nutrition lockup, full width,
 * as it has always been. In the phone's drawer it is one 56px row — the mark, the
 * system's name, and a close button — because the lockup was 90px of the drawer's
 * first screen and the drawer had no visible way to close at all (its sheet hides
 * the default ×; you had to know to tap the dimmed page).
 */
function SidebarBrand() {
  const { isMobile, setOpenMobile } = useSidebar();
  if (isMobile) {
    return (
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-sidebar-border pl-4 pr-1.5 pt-[env(safe-area-inset-top)]">
        <img src="/android-chrome-192x192.png" alt="" className="h-8 w-8 shrink-0 rounded-md" />
        <span className="flex-1 font-display text-base font-bold tracking-tight text-sidebar-foreground">PMSystem</span>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          onClick={() => setOpenMobile(false)}
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>
    );
  }
  return (
    <div className="border-b border-sidebar-border p-2 group-data-[collapsible=icon]:p-2 group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
      <img
        src={appliedLogo}
        alt="Applied Nutrition"
        className="block w-full h-auto rounded-md object-cover group-data-[collapsible=icon]:hidden"
      />
      <div className="hidden group-data-[collapsible=icon]:flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar-accent/40 ring-1 ring-sidebar-border/60 overflow-hidden">
        <img src={appliedLogo} alt="AN" className="h-full w-full object-cover" />
      </div>
    </div>
  );
}

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { role, profile, signOut, isOwner } = useAuth();
  // Admin Premium is an admin account in app_owner (20261218220000), so it is named here.
  const roleName = role ? (role === "admin" && isOwner ? PREMIUM_ADMIN_TITLE : roleTitle[role]) : "";
  const { dark, toggle: toggleDark } = useDarkMode();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: stoppedLinesCount = 0 } = useStoppedLinesCount();
  const { data: dmUnreadOnly = 0 } = useDMUnreadCount();
  // Group messages ring here too, and count toward the same badge (BLOCO 108).
  const groupUnread = useGroupAlerts(can(role, "chat.dm"));
  const dmUnread = dmUnreadOnly + groupUnread;
  const { data: crashCount = 0 } = useTelemetryCrashCount(role === "admin");
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [permissionVersion, setPermissionVersion] = useState(0);

  const performSignOut = async () => {
    try {
      await endMyPresence();   // this tab stops counting at once; other tabs and devices keep their own leases
      await signOut();
    } catch {
      // ignore — proceed to clear session client-side
    } finally {
      window.location.replace("/login");
    }
  };

  // An operator's tablet is shared and its password is the supervisor's, so leaving
  // it asks first. Everybody else signs out straight away.
  const requestSignOut = () => {
    if (role === "operator") setSignOutConfirmOpen(true);
    else void performSignOut();
  };

  useHeartbeat();

  useEffect(() => {
    const a = subscribePermissionOverrides(() => setPermissionVersion((v) => v + 1));
    const b = subscribeMobileHidden(() => setPermissionVersion((v) => v + 1));
    return () => { a(); b(); };
  }, []);

  useEffect(() => {
    const unlock = () => {
      unlockDMAudio();
      // Notification permission is not asked here: only the Turn on button asks, and it
      // subscribes in the same tap (onlyTurnOnAsksForNotificationPermission.test.ts).
    };
    const opts = { once: true } as AddEventListenerOptions;
    window.addEventListener("pointerdown", unlock, opts);
    window.addEventListener("touchstart", unlock, opts);
    window.addEventListener("keydown", unlock, opts);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Engineer/Admin: auto-prompt the "Enable Alerts" gesture on any dashboard
  // route, not only the engineer dashboard. Without this, an engineer who
  // navigates straight to /dashboard/work-orders never unlocks audio and
  // misses the critical-WO siren.
  const { audioEnabled, promptEnableAudio } = useCriticalAlert();
  // co_engineer inherits engineer's UI (nav items, audio unlock prompt, etc.)
  const effectiveRole = role === "co_engineer" ? "engineer" : role;
  useEffect(() => {
    if ((effectiveRole !== "engineer" && effectiveRole !== "admin") || audioEnabled) return;
    try {
      if (sessionStorage.getItem("an_audio_prompted") === "1") return;
      sessionStorage.setItem("an_audio_prompted", "1");
    } catch { /* sessionStorage unavailable — fall through and prompt */ }
    promptEnableAudio();
  }, [effectiveRole, audioEnabled, promptEnableAudio]);

  // Browser tab title
  useEffect(() => {
    const pageName = routeTitles[location.pathname] || "Dashboard";
    document.title = `PMSYSTEM | ${pageName}`;
  }, [location.pathname]);

  const isMobile = useIsMobile();
  const device = useDeviceType();
  const filteredItems = effectiveRole
    ? navItems.filter((item) => navItemShows(item, effectiveRole as AppRole, device))
    : [];
  const permissionOverrideCount = ALL_ROLES.reduce(
    (sum, role) => sum + ALL_ACTIONS.filter((action) => isPermissionOverridden(role, action)).length,
    0,
  );
  const showStoppedBadge = stoppedLinesCount > 0 && (effectiveRole === "engineer" || effectiveRole === "manager" || effectiveRole === "maintenance_manager" || effectiveRole === "admin");
  const stoppedTarget = effectiveRole === "engineer" ? "/dashboard/engineer" : "/dashboard/work-orders";

  // Sidebar honours the user's saved preference (cookie / localStorage) first,
  // then falls back to desktop width (≥1024). Tablet & phones stay collapsed
  // by default so content isn't clipped in narrow viewports.
  const savedSidebarPref = readSavedSidebarPreference();
  const defaultSidebarOpen =
    savedSidebarPref !== null
      ? savedSidebarPref
      : typeof window !== "undefined" && window.innerWidth >= 1024;
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(defaultSidebarOpen);
  // Read synchronously in the initialiser, never in an effect: an effect would paint
  // the default state first and then snap to the saved one.
  const [sidebarUiState, setSidebarUiState] = useState<SidebarUiState>(
    () => readSavedSidebarState() ?? (defaultSidebarOpen ? "expanded" : "rail"),
  );
  // A route missing from routeTitles used to leave the phone's bar saying "PMSystem"
  // (Attendance did). The sidebar row that opens the screen is the next best name.
  const currentPageTitle =
    routeTitles[location.pathname] ??
    navItems.find((i) => i.url.split("?")[0] === location.pathname)?.title ??
    "";

  // The window never scrolls — this div does. The mobile header collapses its own
  // height while scrolling down so the 44px goes back to the content.
  const contentRef = useRef<HTMLDivElement | null>(null);
  const headerHidden = useHideOnScroll(contentRef, { enabled: isMobile });

  // The bottom bar already has Home; rendering the role's dashboard row again next
  // to it wasted a tab and pushed a real screen out.
  const homePath = dashboardPathFor(role as Role | null);
  const mobileTabs = filteredItems.filter((i) => i.url.split("?")[0] !== homePath).slice(0, 3);

  // Every toggle request (header button, Ctrl/Cmd+B) advances the cycle
  // Expanded -> Rail -> Hidden -> Expanded, so there is a single source of truth.
  //
  // There is exactly ONE control for this, and it is the one in the header. A
  // second, floating "show menu" button used to appear over the top-left corner
  // while the menu was hidden — at `fixed left-3 top-3`, which is 12,12 40x40,
  // on top of the header's own button at 16,6 44x44. With `z-50` it won and the
  // header button, the only one that says "Show full menu", could not be pressed
  // at all: every press in that corner landed on the floating one, which restored
  // the *last visible* state — the rail, always, because the cycle passes through
  // it on the way to hidden. So the menu flipped icons <-> hidden for ever and the
  // full menu only came back from the keyboard. Measured in e2e/sidebar-states.spec.ts;
  // jsdom passes it either way, because it does no layout and cannot see two
  // buttons stacked in one corner.
  const applySidebarState = (next: SidebarUiState) => {
    setSidebarUiState(next);
    const open = next === "expanded";
    setSidebarOpen(open);
    try {
      // Per device class: a monitor and a tablet keep their own choice.
      window.localStorage.setItem(`${SIDEBAR_STATE_KEY}:${sidebarScope()}`, next);
      window.localStorage.setItem(SIDEBAR_STATE_KEY, next);
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(open));
    } catch { /* ignore */ }
  };

  const handleSidebarOpenChange = (open?: boolean) => {
    // An explicit "open me" — the tablet's Menu tab — means the full menu, not the
    // next step of the cycle, which from the rail would have hidden it instead.
    if (open === true) return applySidebarState("expanded");
    const order: SidebarUiState[] = ["expanded", "rail", "hidden"];
    const next = order[(order.indexOf(sidebarUiState) + 1) % order.length];
    applySidebarState(next);
  };

  return (
    <TooltipProvider delayDuration={0}>
      <SidebarProvider
        open={sidebarOpen}
        onOpenChange={handleSidebarOpenChange}
        style={{ "--sidebar-width": "13rem", "--sidebar-width-icon": "3rem" } as React.CSSProperties}
      >
        {/* `dvh`, not `vh`: on mobile Safari and Chrome `100vh` is the LARGE
            viewport, so the shell was taller than the visible area and the
            fixed bottom tab bar sat underneath the browser's own bar. The
            sidebar already used `h-svh` and the dialog already used `dvh`; this
            file, which is the shell for everything, had been left behind.
            `--app-banner-h` is the update banner's reserved space (index.css). */}
        <div className="flex h-[calc(100dvh-var(--app-banner-h))] w-full overflow-hidden">
          <Sidebar collapsible={sidebarUiState === "hidden" ? "offcanvas" : "icon"} className="border-r border-sidebar-border print:hidden">

            <SidebarBrand />

            <SidebarContent>
              <SidebarNav filteredItems={filteredItems} permissionOverrideCount={permissionOverrideCount} dmUnread={dmUnread} crashCount={crashCount} />
            </SidebarContent>
            <div className="mt-auto border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2">
              {/* Cartão do perfil: foto, nome e perfil numa linha só, como em qualquer
                  app profissional. O "Check for updates" saiu (20/12/2026): a deteção
                  automática já mostra o aviso de nova versão a toda a gente. */}
              <div className="mb-2 flex items-center gap-3 rounded-lg px-1.5 py-1.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
                <button
                  type="button"
                  onClick={() => setPhotoOpen(true)}
                  className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                  aria-label="Your photo"
                  title={profile?.name ? `${profile.name} — your photo` : "Your photo"}
                >
                  <MyAvatar size="sm" className="h-9 w-9" />
                </button>
                <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                  <div className="truncate text-sm font-semibold leading-tight text-sidebar-foreground">
                    {profile?.name}
                  </div>
                  {roleName && (
                    <span className="mt-1 inline-flex max-w-full items-center truncate rounded-md border border-sidebar-border bg-sidebar-accent/60 px-1.5 py-0.5 text-2xs font-medium leading-none text-sidebar-foreground/70">
                      {roleName}
                    </span>
                  )}
                </div>
              </div>
              {/* Your own availability, from the profile area on every screen (BLOCO 111). */}
              <div className="mb-1 group-data-[collapsible=icon]:hidden">
                <AvailabilityMenu variant="sidebar" />
              </div>
              <Button
                variant="ghost"
                size="sm"
                title="Sign Out"
                className="w-full justify-start text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
                onClick={requestSignOut}
              >
                <LogOut className="h-4 w-4 group-data-[collapsible=icon]:mr-0 mr-2" />
                <span className="group-data-[collapsible=icon]:hidden">Sign Out</span>
              </Button>
            </div>
          </Sidebar>

          {/* Roughly forty tab stops used to stand between the address bar and the
              first control on the page: the entire sidebar, then the header. */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[300] focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            Skip to content
          </a>

          <main className="flex-1 flex flex-col overflow-hidden min-w-0">
            {isMobile ? (
              <>
              <PushOnboarding />
              <MobileAppHeader
                leading={device !== "mobile" ? <SidebarStateControl uiState={sidebarUiState} onSelect={applySidebarState} /> : undefined}
                menuButton={device === "mobile"}
                extra={role === "admin" || role === "manager" || role === "maintenance_manager" ? <OnlineEngineersPanel /> : undefined}
                title={currentPageTitle}
                isHome={location.pathname === homePath}
                hidden={headerHidden}
                stoppedCount={showStoppedBadge ? stoppedLinesCount : 0}
                onStoppedClick={() => navigate(stoppedTarget)}
                stoppedLabel={awaitingResumeSummary(stoppedLinesCount).ariaLabel}
                showAudio={effectiveRole === "engineer" || effectiveRole === "admin"}
                profileName={profile?.name}
                onEditPhoto={() => setPhotoOpen(true)}
                roleLabel={roleName}
                dark={dark}
                onToggleDark={toggleDark}
                onSignOut={requestSignOut}
              />
              </>
            ) : (
            <header className="border-b bg-card flex items-center print:hidden min-h-14 flex-wrap lg:flex-nowrap px-2 sm:px-4 py-1.5 gap-2 sm:gap-3">
              {/* Shown on tablets too: below 1024px the sidebar has no drawer of its own,
                  so hiding this control left a hidden menu with no way back on the very
                  devices used on the floor. Only a phone (tab bar navigation) hides it. */}
              {device !== "mobile" && <SidebarStateControl uiState={sidebarUiState} onSelect={applySidebarState} />}
              {/* Back lives in the shell so every screen has it in the same place —
                  most screens had none at all, and a kiosk tablet has no browser
                  button to fall back on. */}
              <BackButton />
              {currentPageTitle && (
                <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-sm min-w-0">
                  <span className="text-muted-foreground">Home</span>
                  <span className="text-muted-foreground/60">/</span>
                  <span className="font-semibold text-foreground truncate" aria-current="page" aria-live="polite">
                    {currentPageTitle}
                  </span>
                </nav>
              )}
              {(role === "admin" || (role === "manager" || role === "maintenance_manager")) && (
                <div className="ml-1 sm:ml-2 hidden md:block">
                  <OnlineEngineersPanel />
                </div>
              )}
              <div className="ml-auto flex items-center gap-1 sm:gap-2 min-w-0">
                {showStoppedBadge && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate(stoppedTarget)}
                    className="bg-destructive hover:bg-destructive/90 text-destructive-foreground animate-pulse gap-1.5 h-9 px-2 sm:px-3"
                    aria-label={awaitingResumeSummary(stoppedLinesCount).ariaLabel}
                  >
                    <PowerOff className="h-4 w-4" />
                    <span className="font-bold">{stoppedLinesCount}</span>
                    <span className="hidden sm:inline text-xs">awaiting resume</span>
                  </Button>
                )}
                {(effectiveRole === "engineer" || effectiveRole === "admin") && <AudioStatusButton />}
                
                <NotificationPanel />
                <PushOnboarding />
                {/* Language toggle removed by request — app stays in English. */}
                <Button variant="ghost" size="icon" onClick={toggleDark} title={dark ? "Light mode" : "Dark mode"} className="shrink-0">
                  {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </Button>
                {/* Not for an employee: the sidebar footer already says EMPLOYEE under their
                    name, and on their own screen the role is not news. */}
                {role && role !== "employee" && (
                  <span
                    className={`hidden sm:inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold uppercase tracking-wide ${roleBadgeClass[role] ?? "bg-muted text-muted-foreground"}`}
                    aria-label={`Current role: ${roleName}`}
                  >
                    {roleName}
                  </span>
                )}
                <LiveClock personal={role === "employee"} />
              </div>
            </header>
            )}
            {/* The offline notice moved to AppBanners, mounted once at the top of
                the app: it lived here, and the two screens that need it most —
                line-production and the wall display — do not use this layout. */}
            <div
              ref={contentRef}
              id="main-content"
              tabIndex={-1}
              className={cn(
                "flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 min-w-0",
                "pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-6",
                "focus-visible:outline-none",
              )}
            >
              <div className="min-w-0 w-full">
                {/* The Communication Hub has its own notifications card, worded for
                    messages. Both at once were 464px of a phone saying the same thing,
                    and the conversation started under the tab bar (30/10/2026). */}
                {!location.pathname.startsWith("/dashboard/communication") && <PushPromptBanner role={role} />}
                {/* Each person's Overview is their landing page; the next three meetings sit
                    on top of it, and nothing is drawn when there are none — nor for a login
                    that cannot open the calendar the card links to (the line tablet). */}
                {/* Announcements not yet confirmed come first, in full and with the button:
                    opening the app is enough to see and acknowledge them. Nothing when all
                    are read. */}
                {location.pathname === homePath && can(role as Role, "announcements.view") && <UnreadAnnouncementsWidget className="mb-3" />}
                {location.pathname === homePath && can(role as Role, "meetings.view") && <UpcomingMeetingsWidget className="mb-3" />}
                <ShellTitleContext.Provider value={currentPageTitle}><InShellContentContext.Provider value={true}>{children}</InShellContentContext.Provider></ShellTitleContext.Provider>
              </div>
            </div>

            <MobileTabBar tabs={mobileTabs} />
          </main>
        </div>
        <ProfilePhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} />
        <AlertDialog open={signOutConfirmOpen} onOpenChange={setSignOutConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sign out?</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to sign out? You will need to ask your supervisor for the password to log in again.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void performSignOut()}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Yes, sign out
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SidebarProvider>
    </TooltipProvider>
  );
}
