import type { Database } from "@/integrations/supabase/types";

export type Role = Database["public"]["Enums"]["app_role"];

/**
 * All gated actions in the app. Add new keys as features grow.
 * Keep names verb-led and resource-suffixed: `verb.resource`.
 */
export type Action =
  // Maintenance Orders
  | "wo.view"
  | "wo.create"
  | "wo.update"
  | "wo.delete"
  | "wo.close"
  | "wo.force"
  | "wo.print"
  // Downtime
  | "downtime.view"
  | "downtime.manage"
  | "stopanalysis.view"
  // Machines / Problems
  | "machines.view"
  | "machines.manage"
  | "problems.view"
  | "problems.manage"
  // Stock
  | "stock.view"
  | "stock.manage"
  | "stock.pricing"
  // Users / Audit
  | "users.view"
  | "users.manage"
  | "employees.link_login"
  | "audit.view"
  // Reports
  | "reports.analytics"
  // System
  | "system.clear"
  | "system.settings"
  | "system.hub"
  | "system.diagnostics"
  | "system.shiftpasswords"
  // Production
  | "production.view"
  | "production.manage"
  | "production.target.view"
  | "production.target.manage"
  | "production.performance.view"
  // Planner / Scheduling
  | "planner.view"
  | "sku.view"
  | "sku.manage"
  // RAG Weekly
  | "rag.view"
  | "rag.manage"
  | "rag.comment"
  // Leader Scorecard
  | "scorecard.fill"
  | "scorecard.approve"
  // Smart Target
  | "smarttarget.view"
  | "smarttarget.line_target"
  // Quality
  | "quality.view"
  | "quality.manage"
  | "workforce.view"
  | "workforce.manage"
  | "employees.view"
  | "employees.manage"
  | "quality.validate"
  | "quality.close"
  // Production Headcount
  | "headcount.view"
  | "headcount.manage"
  | "attendance.manage"
  | "attendance.view_own"
  // Overtime asks: the supervisor's side and the floor's side.
  | "overtime.manage"
  | "overtime.respond"
  | "downtime.adjust"
  | "downtime.correct"
  | "reports.export"

  // Preventive Maintenance
  | "pm.view"
  | "pm.manage"
  // Engineers / Leaders
  | "engineers.view"
  | "engineers.manage"
  | "leaders.view"
  | "leaders.manage"
  // Chat / DM
  | "chat.line"
  | "chat.dm"
  | "chat.groups.manage"
  | "chat.settings"
  // Meetings (BLOCO 159)
  | "meetings.view"
  | "meetings.manage"
  // Employee Announcements (BLOCO 164)
  | "announcements.view"
  | "announcements.publish"
  // Clock in, breaks and clock out at the FOB kiosk (BLOCO 174)
  | "breaks.kiosk"
  | "breaks.view"
  | "breaks.manage"
  // Break compliance: decide on occurrences, correct registrations (BLOCO 190)
  | "breaks.review"
  // Notifications
  | "notifications.view"
  | "notifications.manage"
  // iTouching Sync
  | "intouch.view"
  | "intouch.manage"
  // Control Center / Assets
  | "controlcenter.view"
  | "assets.manage"
  // Dashboards
  | "dashboard.executive"
  | "dashboard.manager"
  | "dashboard.engineer"
  | "dashboard.operator"
  | "dashboard.warehouse"
  | "dashboard.production"
  | "dashboard.maintenance"
  // Reliability / Suppliers (dedicated view actions)
  | "reliability.view"
  | "suppliers.view"
  // Permissions matrix
  | "permissions.manage";

/**
 * The roles a person is given TODAY. Four values of the `app_role` enum — `supervisor`,
 * `planner`, `viewer` and `co_engineer` — were retired on 10/09/2026: nobody held them,
 * and everything they could do is covered by the eight below. The enum in the database
 * is untouched, and so are the `Record<Role, …>` maps further down: an old record
 * carrying a retired value must go on rendering, it simply holds no action any more.
 *
 * Order = authority. This is the list the Permissions page, the Role rules page and the
 * role picker in ManageUsers walk — NOT `ALL_ROLES`.
 */
export const ACTIVE_ROLES: Role[] = [
  "admin",
  "manager",
  "production_office_admin",
  "maintenance_manager",
  "engineer",
  "quality_supervisor",
  "warehouse",
  "operator",
  "employee",
  "kiosk",
];

/**
 * The shorthand several matrix rows spread with `...ALL`: the active roles minus the
 * three that are granted case by case (warehouse, quality_supervisor,
 * production_office_admin). It used to also carry the four retired values.
 */
const ALL: Role[] = ["admin", "manager", "maintenance_manager", "engineer", "operator"];

const MATRIX: Record<Action, Role[]> = {
  "wo.view": [...ALL, "warehouse", "production_office_admin"],
  "wo.create": ["admin", "manager", "maintenance_manager", "operator", "warehouse", "production_office_admin"],
  "wo.update": ["admin", "manager", "maintenance_manager", "engineer", "production_office_admin"],
  "wo.delete": ["admin"],
  "wo.close": ["admin", "manager", "engineer", "production_office_admin"],
  // Forcing an order shut is maintenance work, not only an admin's: the maintenance
  // manager signs off the stoppage record and did it 16 times in a month while the
  // matrix said he could not. The screen asks `can(role, "wo.force")` now, so the
  // rule and the button say the same thing.
  "wo.force": ["admin", "maintenance_manager"],
  "wo.print": ["admin", "manager", "maintenance_manager", "production_office_admin"],

  "downtime.view": [...ALL, "production_office_admin"],
  "downtime.manage": ["admin", "manager", "engineer", "production_office_admin"],
  // Mais largo do que `downtime.view` no escritório e na qualidade: isto não é o
  // registo de avarias, é para onde vão as horas da linha — e 96% dessas horas são
  // preparação, limpeza e espera, que pertencem a quem corre a produção e à
  // qualidade, não à manutenção.
  //
  // O OPERADOR ESTÁ FORA, por decisão de 03/10/2026. Antes estava dentro, por o
  // argumento acima valer também para quem está na linha; foi revertido a pedido.
  //
  // Não escrever `...ALL` aqui. O ALL inclui `operator`, e usá-lo devolve o ecrã ao
  // operador sem ninguém dar por isso — foi assim que esta linha e o menu passaram a
  // dizer o contrário do que a fábrica tinha decidido. A lista vai por extenso
  // exactamente por essa razão.
  // Sem `engineer` desde 19/10/2026: o menu do engenheiro é só manutenção.
  "stopanalysis.view": ["admin", "manager", "production_office_admin", "quality_supervisor"],

  "machines.view": [...ALL, "warehouse", "production_office_admin"],
  "machines.manage": ["admin", "manager", "production_office_admin"],

  "problems.view": [...ALL, "production_office_admin"],
  "problems.manage": ["admin", "manager", "production_office_admin"],

  "stock.view": ["admin", "manager", "maintenance_manager", "engineer", "warehouse", "production_office_admin"],
  "stock.manage": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "stock.pricing": ["admin"],

  "users.view": ["admin", "manager"],
  "users.manage": ["admin", "manager"],
  // Setting which person a login is (`employees.user_id`). The same people who manage
  // accounts: it decides whose overtime and attendance a login sees. The database
  // checks the same list (20261012170000_a_supervisor_links_a_login_to_its_person.sql).
  "employees.link_login": ["admin", "manager"],
  // Admin Premium only (18/12/2026): see PREMIUM_ONLY_ACTIONS.
  "audit.view": [],

  "reports.analytics": ["admin", "manager", "production_office_admin"],

  "system.clear": [],
  "system.settings": [],
  // The System hub gathers the audit trail, the integration settings and the
  // diagnostics behind one door. Admin only, by decision: a manager keeps the Users
  // screen (users.manage) and nothing else that lives in there.
  "system.hub": ["admin"],
  "system.diagnostics": [],
  "system.shiftpasswords": ["admin"],

  "production.view": [...ALL, "production_office_admin"],
  // engineer intentionally excluded: they never edit production (no RLS write path
  // for them either). They keep production.view (read-only).
  "production.manage": ["admin", "manager", "maintenance_manager", "operator", "production_office_admin"],
  "production.target.view": ["admin", "manager", "maintenance_manager", "operator", "production_office_admin"],
  "production.target.manage": ["admin", "manager", "production_office_admin"],
  // quality_supervisor added 08/09/2026. The two accounts holding it fill in and
  // approve the leader scorecard (scorecard.fill / scorecard.approve), and a
  // leader's card is opened from Production Performance — scorecardPath() is built
  // there and nowhere else.
  "production.performance.view": ["admin", "manager", "quality_supervisor", "maintenance_manager", "operator", "production_office_admin"],

  "planner.view": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "sku.view": ["admin", "production_office_admin"],
  "sku.manage": ["admin", "manager", "production_office_admin"],

  "rag.view": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "rag.manage": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "rag.comment": ["admin", "manager", "production_office_admin"],

  "scorecard.fill": ["admin", "manager", "quality_supervisor", "production_office_admin"],
  // Mais restrita do que preencher, de proposito: aprovar uma semana com Fail e o
  // controlo que impede uma investigacao de ser dispensada por quem a devia fazer.
  "scorecard.approve": ["admin", "manager", "quality_supervisor"],

  "smarttarget.view": ["admin", "production_office_admin"],
  // The shift's target on the line tablet, made before the shift (Q39a). Mirrored in
  // smart_target_line_targets() (BLOCO 149).
  "smarttarget.line_target": ["admin", "manager", "maintenance_manager", "operator", "production_office_admin"],

  // No `engineer` (19/10/2026): the engineer's sidebar is maintenance only.
  "quality.view": ["admin", "manager", "quality_supervisor", "production_office_admin"],
  "quality.manage": ["admin", "manager", "quality_supervisor", "production_office_admin"],
  // Headcount, attendance and overtime. Admin only, viewing included: the module is
  // still paused and off the menu, and the route stays live, so anyone holding this
  // reaches the board by URL.
  "workforce.view": ["admin"],
  // Moving someone between lines and marking who turned up. Separate from viewing,
  // so a read-only account can be given later without also handing over the board.
  "workforce.manage": ["admin"],
  // Employee corrections do not grant access to the Headcount or payroll screens.
  "employees.view": ["admin", "manager"],
  "employees.manage": ["admin", "manager"],
  // The verdict and the closure are two different jobs, held by two different
  // people, and the database enforces exactly this split (enforce_quality_validation).
  "quality.validate": ["admin", "quality_supervisor"],
  "quality.close": ["admin", "manager", "maintenance_manager"],

  // Production Headcount (Day/Night allocation board). Admin only, viewing included,
  // and deliberately narrower than the board deserves: the allocation is still being
  // built and the day opens mostly empty.
  "headcount.view": ["admin"],
  "headcount.manage": ["admin"],
  "attendance.manage": ["admin", "manager"],
  // Overtime asks. `manage` must agree with `can_manage_overtime()` in the database
  // (docs/apply/10-…overtime_is_offered_before_it_is_worked.sql) or the screen offers
  // buttons the RLS refuses. `respond` is everyone with a login: the page itself
  // shows nothing until the login is linked to an employee row.
  // The `supervisor` enum value is retired (10/09/2026) and holds nothing; the people
  // who run the floor today sign in as manager or production_office_admin.
  "overtime.manage": ["admin", "manager", "production_office_admin"],
  // `employee` holds this and `attendance.view_own` and nothing else: the login the
  // invite link and the badge hand out. See EMPLOYEE_CEILING.
  "overtime.respond": ["admin", "manager", "production_office_admin", "maintenance_manager", "warehouse", "quality_supervisor", "employee"],
  // My Attendance: the signed-in person's own clock, marks, leave and balance — never
  // anybody else's, whoever holds it. The database answers it through `my_attendance()`,
  // which is keyed on `my_employee_id()`, so the same people as `overtime.respond`.
  // No `engineer` (19/10/2026): taken off the engineer's sidebar on request, with
  // `overtime.respond` above, so the route guard agrees with the menu.
  "attendance.view_own": ["admin", "manager", "production_office_admin", "maintenance_manager", "warehouse", "quality_supervisor", "employee"],
  "downtime.adjust": ["admin", "manager", "maintenance_manager", "engineer"],
  // Rewriting a stoppage number that is already on the record is deliberately
  // narrower than `downtime.adjust`: it changes how a line and an engineer are
  // measured, so only the admin and the maintenance manager may do it.
  "downtime.correct": ["admin", "maintenance_manager"],
  // production_office_admin builds the boards — the weekly RAG and the targets — so
  // taking the CSV/Excel/PDF export off them would be a regression the day the six
  // accounts move across from admin.
  "reports.export": ["admin", "manager", "production_office_admin"],

  "pm.view": ["admin", "manager", "maintenance_manager", "engineer", "production_office_admin"],
  // O engineer cria e corrige o proprio plano de preventiva.
  "pm.manage": ["admin", "manager", "maintenance_manager", "engineer", "production_office_admin"],

  "engineers.view": ["admin", "manager", "maintenance_manager"],
  "engineers.manage": ["admin", "manager", "maintenance_manager"],
  "leaders.view": ["admin", "manager", "production_office_admin"],
  "leaders.manage": ["admin", "manager", "production_office_admin"],

  "chat.line": [...ALL, "warehouse", "quality_supervisor", "production_office_admin"],
  // Messages: private conversations and the groups a person is in. What each person
  // reads is decided by the database (only their own conversations, only the groups
  // they are in), so the employee holds it inside the ceiling.
  "chat.dm": ["admin", "manager", "operator", "supervisor", "production_office_admin", "employee"],
  // Create department/team groups and manage their members — within the departments
  // the person runs; the database checks it again (`chat_can_manage_groups`, BLOCO 108).
  "chat.groups.manage": ["admin", "supervisor", "production_office_admin"],
  // Who may name the chat administrators the operators write to.
  "chat.settings": ["admin", "manager"],
  // Meetings: everybody opens the calendar, and the database shows each person only the
  // meetings they are invited to (RLS on `meetings`/`meeting_participants`), so the
  // employee holds it inside the ceiling. Scheduling is the admin's alone; SQL asks
  // `has_action(uid, 'meetings.manage', '{admin}')`, so a grant here reaches both sides.
  //
  // THE OPERATOR IS OUT, by the owner's decision of 23/11/2026: the operator login is the
  // line tablet the leaders sign in to, and Meetings has no place on it. The list is
  // written out rather than `...ALL`, because ALL carries `operator` and would quietly
  // hand the calendar back to the line.
  "meetings.view": ["admin", "manager", "maintenance_manager", "engineer", "warehouse", "quality_supervisor", "production_office_admin", "supervisor", "employee"],
  "meetings.manage": ["admin"],
  // Employee Announcements: everybody opens the list, and the database shows each person
  // only what is addressed to their department and shift (`announcement_is_for`), so the
  // employee holds it inside the ceiling. The line tablet is out, as for Meetings: it is a
  // shared screen, not a person, and no announcement is ever addressed to it.
  // Publishing is the admin's by default; SQL asks
  // `has_action(uid, 'announcements.publish', '{admin}')`, so a tick on the Permissions
  // screen gives it to a manager role on both sides — and the database then lets that
  // manager publish only to departments they belong to or manage.
  "announcements.view": ["admin", "manager", "maintenance_manager", "engineer", "warehouse", "quality_supervisor", "production_office_admin", "supervisor", "employee"],
  "announcements.publish": ["admin"],
  // The FOB kiosk (BLOCO 174). Mirrored in can_punch_kiosk / can_view_breaks /
  // can_manage_breaks. `kiosk` is the tablet's login: it looks a FOB up and punches for
  // it, nothing more, so the break-room tablet can run on a line-tablet (operator) login.
  // The punches are a record of their own: they never touch the board or the clock.
  // `kiosk` (BLOCO 179) is the tablet login that holds this and nothing else: KIOSK_CEILING.
  "breaks.kiosk": ["admin", "manager", "production_office_admin", "operator", "kiosk"],
  "breaks.view": ["admin", "manager", "production_office_admin"],
  "breaks.manage": ["admin", "manager", "production_office_admin"],
  // Break compliance (BLOCO 190), mirrored in can_review_breaks: an authorised
  // supervisor decides on occurrences and corrects registrations, always with a
  // justification. Give it to a supervisor role on the Permissions screen.
  "breaks.review": ["admin", "manager", "production_office_admin"],


  "notifications.view": [...ALL, "quality_supervisor", "production_office_admin"],
  "notifications.manage": ["admin", "manager"],

  "intouch.view": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "intouch.manage": ["admin", "maintenance_manager"],

  "controlcenter.view": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "assets.manage": ["admin", "manager", "maintenance_manager", "production_office_admin"],

  "dashboard.executive": ["admin", "manager"],
  "dashboard.manager": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "dashboard.engineer": ["admin", "manager", "maintenance_manager", "engineer"],
  "dashboard.operator": ["admin", "manager", "maintenance_manager", "engineer", "operator"],
  "dashboard.warehouse": ["admin", "warehouse"],
  // The department dashboards. Opening one shows only the sections whose own action
  // the role holds — staffing needs headcount.view, overtime needs overtime.manage —
  // so these say who gets the page, never what is on it.
  "dashboard.production": ["admin", "manager", "production_office_admin"],
  "dashboard.maintenance": ["admin", "manager", "maintenance_manager", "production_office_admin"],

  "reliability.view": ["admin", "manager", "maintenance_manager", "production_office_admin"],
  "suppliers.view": ["admin", "manager", "maintenance_manager", "production_office_admin"],

  // Admin Premium only (18/12/2026): see PREMIUM_ONLY_ACTIONS.
  "permissions.manage": [],
};


/**
 * Default landing route per role. Single source of truth used by
 * SessionRedirect (App.tsx) and ProtectedRoute access-denied fallback.
 */
export const roleDashMap: Record<Role, string> = {
  // Management lands on the Dashboard: the welcome, the live status strip, the KPIs
  // and every shortcut, on one screen. It used to be two — a welcome page and a
  // dashboard — and they drifted apart with every change.
  admin: "/dashboard/manager",
  manager: "/dashboard/manager",
  maintenance_manager: "/dashboard/manager",
  planner: "/dashboard/manager",
  supervisor: "/dashboard/production-performance",
  engineer: "/dashboard/engineer",
  co_engineer: "/dashboard/engineer",
  operator: "/dashboard/operator/my-production",
  viewer: "/dashboard/manager",
  warehouse: "/dashboard/warehouse",
  quality_supervisor: "/dashboard/quality",
  production_office_admin: "/dashboard/production-performance",
  // The employee portal's home screen (20/12/2026), not straight into My Overtime.
  employee: "/dashboard/my-home",
  // The tablet at the reception or on the floor: straight to the kiosk, and kept there.
  kiosk: "/kiosk/breaks",
};

/** Returns the dashboard path for a role, falling back to /login when unknown. */
export function dashboardPathFor(role: Role | null | undefined): string {
  if (!role) return "/login";
  return roleDashMap[role] ?? "/login";
}

/**
 * Runtime overrides loaded from `public.role_permission_overrides`.
 * Key format: `${role}:${action}` → boolean (true=allow, false=deny).
 */
let OVERRIDES: Record<string, boolean> = {};
const overrideListeners = new Set<() => void>();

export function setPermissionOverrides(map: Record<string, boolean>) {
  OVERRIDES = map ?? {};
  overrideListeners.forEach((l) => l());
}
export function subscribePermissionOverrides(fn: () => void) {
  overrideListeners.add(fn);
  return () => {
    overrideListeners.delete(fn);
  };
}
export function isPermissionOverridden(role: Role, action: Action): boolean {
  return `${role}:${action}` in OVERRIDES;
}
export function defaultCan(role: Role, action: Action): boolean {
  return MATRIX[action]?.includes(role) ?? false;
}

/**
 * A conta owner — a válvula de segurança, e a única coisa que passa sempre.
 *
 * O `admin` deixou de ter passe livre: é resolvido pela MATRIX e pelos overrides como
 * qualquer outro perfil, para que a página de permissões diga a verdade sobre o que um
 * admin alcança. O que substitui esse bypass é uma conta, não um papel: quem estiver em
 * `public.app_owner` passa em tudo, e é por isso que nenhuma edição de permissões
 * consegue trancar toda a gente para fora.
 *
 * Vive num sinalizador de módulo em vez de num argumento porque `can(role, action)` é
 * chamado em ~74 ficheiros; o AuthContext liga-o uma vez, à entrada.
 */
let IS_OWNER = false;
const ownerListeners = new Set<() => void>();

export function setIsOwner(v: boolean) {
  if (IS_OWNER === v) return;
  IS_OWNER = v;
  ownerListeners.forEach((l) => l());
}
export function subscribeIsOwner(fn: () => void) {
  ownerListeners.add(fn);
  return () => { ownerListeners.delete(fn); };
}
export function isOwnerSession(): boolean {
  return IS_OWNER;
}

/**
 * What a ROLE holds — the matrix plus any override, and deliberately NOT the owner
 * bypass in `can()`. `can()` answers "may this session do this", which for the app
 * owner is always yes; that is the right answer for a button and the wrong one for a
 * page describing what a role is allowed to do. Read this from anything that
 * DESCRIBES permissions rather than enforcing them.
 */
export function roleHolds(role: Role, action: Action): boolean {
  if (!roleMayHold(role, action)) return false;
  const key = `${role}:${action}`;
  if (key in OVERRIDES) return OVERRIDES[key];
  return MATRIX[action]?.includes(role) ?? false;
}

/**
 * Everything an `employee` login may ever hold, whatever the Permissions screen says.
 *
 * The employee is the login a badge or the invite link hands out — the whole floor, on
 * their own phones. Every action outside this list reads somebody else's records or the
 * factory's, and one tick on the Permissions screen used to be enough to open it: the
 * grant brought the menu row back (`navItemShows`) and `has_action` honoured it in the
 * database. A ceiling rather than a default, so a grant beyond it does nothing on
 * either side. `has_action` carries the same list in SQL
 * (20261012160000_an_employee_sees_only_their_own.sql) — except `chat.dm`, which no
 * database check asks `has_action` about: Messages is guarded by participation (RLS on
 * `direct_messages` and the group tables), so the employee reads their own
 * conversations and nothing else whatever the screen allows (BLOCO 108). `meetings.view`
 * is the same: RLS shows only the meetings the person is invited to (BLOCO 159), and so is
 * `announcements.view`: the database shows only what is addressed to them (BLOCO 164).
 */
export const EMPLOYEE_CEILING: readonly Action[] = ["overtime.respond", "attendance.view_own", "chat.dm", "meetings.view", "announcements.view"];

/**
 * Everything a `kiosk` login may ever hold (BLOCO 179): the kiosk. The tablets at the
 * reception and on the floor sign in with it, so nobody walking past can open the rest
 * of the system from them. `has_action` carries the same ceiling on the server
 * (20261219090100), so a grant on the Permissions screen does nothing here either.
 */
export const KIOSK_CEILING: readonly Action[] = ["breaks.kiosk"];

/**
 * Admin Premium (owner's decision, 18/12/2026).
 *
 * Admin Premium is an `admin` account that is also in `public.app_owner` (the owner
 * session in `can()`), not a role of its own: the database asks for 'admin' in ~320
 * places, and a new enum value would have locked the account out of all of them.
 *
 * These actions belong to Admin Premium and to no role, whatever the Permissions screen
 * says: a grant does nothing, as with the employee ceiling. `has_action` carries the same
 * list in SQL (20261218220000_admin_premium_is_the_owner.sql), and only Admin Premium may
 * create, change or delete another admin (supabase/functions/_shared/premiumAdmin.ts).
 */
export const PREMIUM_ONLY_ACTIONS: readonly Action[] = [
  "permissions.manage",
  "audit.view",
  "system.clear",
  "system.settings",
  "system.diagnostics",
];

/** What the owner account is called on screen. */
export const PREMIUM_ADMIN_TITLE = "Admin Premium";

/** Whether a grant of this action to this role could take effect at all. */
export function roleMayHold(role: Role, action: Action): boolean {
  if (PREMIUM_ONLY_ACTIONS.includes(action)) return false;
  if (role === "kiosk") return KIOSK_CEILING.includes(action);
  return role !== "employee" || EMPLOYEE_CEILING.includes(action);
}

/** Returns true if the given role can perform the action. Null role → false. */
export function can(role: Role | null | undefined, action: Action): boolean {
  // A válvula de segurança, e o único passe livre que resta. Vem antes do teste de
  // papel de propósito: o owner passa mesmo que o papel ainda não tenha resolvido.
  if (IS_OWNER) return true;
  if (!role) return false;
  if (!roleMayHold(role, action)) return false;

  const key = `${role}:${action}`;
  if (key in OVERRIDES) return OVERRIDES[key];
  return MATRIX[action]?.includes(role) ?? false;
}

/**
 * Per-device visibility. Keys `${role}:${action}:${device}` present in this set are
 * HIDDEN on that device for that role (loaded from `public.role_mobile_hidden`, which
 * carries a `device` column: 'tablet' | 'mobile'). Desktop is never hidden. Default = shown.
 */
export type DeviceType = "desktop" | "tablet" | "mobile";
let DEVICE_HIDDEN: Set<string> = new Set();
const deviceListeners = new Set<() => void>();

export function setDeviceHidden(keys: string[]) {
  DEVICE_HIDDEN = new Set(keys ?? []);
  deviceListeners.forEach((l) => l());
}
export function subscribeDeviceHidden(fn: () => void) {
  deviceListeners.add(fn);
  return () => { deviceListeners.delete(fn); };
}
export function isDeviceHidden(role: Role, action: Action, device: DeviceType): boolean {
  if (device === "desktop") return false;
  return DEVICE_HIDDEN.has(`${role}:${action}:${device}`);
}
/** Access on a given device: full `can` on desktop; tablet/mobile also require visibility. */
export function canForDevice(role: Role | null | undefined, action: Action, device: DeviceType): boolean {
  if (!role) return false;
  return can(role, action) && !isDeviceHidden(role, action, device);
}

// Backward-compatible mobile (phone) helpers.
export const subscribeMobileHidden = subscribeDeviceHidden;
export function isMobileHidden(role: Role, action: Action): boolean { return isDeviceHidden(role, action, "mobile"); }
export function canMobile(role: Role | null | undefined, action: Action): boolean { return canForDevice(role, action, "mobile"); }
export function canOnDevice(role: Role | null | undefined, action: Action, isMobile: boolean): boolean {
  return canForDevice(role, action, isMobile ? "mobile" : "desktop");
}

/** All known actions (for admin UIs). */
export const ALL_ACTIONS: Action[] = Object.keys(MATRIX) as Action[];
/**
 * Every value the `app_role` enum has ever carried — including the four retired on
 * 10/09/2026. Kept whole so an account or an override saved against a retired role can
 * still be counted and shown. Use `ACTIVE_ROLES` for anything a person picks today.
 */
export const ALL_ROLES: Role[] = [
  "admin", "manager", "supervisor", "maintenance_manager", "planner", "engineer",
  "co_engineer", "operator", "viewer", "warehouse", "quality_supervisor",
  "production_office_admin", "employee", "kiosk",
];

/**
 * The display name of each role, in one place.
 *
 * It used to live inside DashboardLayout, which meant any other screen naming a role
 * either imported a layout component or wrote the twelve names out again.
 */
export const roleTitle: Record<Role, string> = {
  admin: "Admin",
  manager: "Manager",
  supervisor: "Supervisor",
  maintenance_manager: "Maintenance Manager",
  planner: "Planner",
  engineer: "Engineer",
  co_engineer: "Co-Engineer",
  operator: "Operator",
  viewer: "Viewer",
  warehouse: "Warehouse Admin",
  quality_supervisor: "Quality Supervisor",
  production_office_admin: "Production Office",
  employee: "Employee",
  kiosk: "Kiosk tablet",
};

/**
 * One plain sentence per role, for a person on the factory floor. This is the only
 * hand-written text about a role anywhere: everything else on the Role rules page is
 * derived from the live matrix, so it cannot fall out of date.
 */
export const ROLE_SUMMARY: Record<Role, string> = {
  admin: "Runs the system: every screen, every setting, and the things nobody else may touch.",
  manager: "Runs the factory day: sees every board, approves work, and manages the people and their accounts.",
  supervisor: "Retired profile. What it did is now split between Manager and Production Office.",
  maintenance_manager: "Runs maintenance: the engineers, the preventive plan, the parts and the stoppage record.",
  planner: "Retired profile. Planning the SKUs, the targets and the reports is now Production Office work.",
  engineer: "Fixes machines: takes maintenance orders, records what was done and keeps the preventive plan.",
  co_engineer: "Retired profile. An account still carrying it works as an Engineer — the inheritance is kept on purpose.",
  operator: "Runs a line: logs production, raises maintenance calls, sees their own targets.",
  viewer: "Retired profile. Read-only access is no longer given as a profile of its own; Manager covers it.",
  warehouse: "Runs the store: parts in and out, and the service requests that come from the floor.",
  quality_supervisor: "Owns quality: raises and rules on quality actions, and signs off the leader scorecards.",
  production_office_admin: "The production office: keeps the boards, the plan and the paperwork behind the lines up to date.",
  employee: "Sees the overtime on offer and answers it (My Overtime), and their own attendance (My Attendance). Nothing about anybody else.",
  kiosk: "The login of a break-kiosk tablet: opens the FOB kiosk and nothing else in the system.",
};


/** Returns true if the role can perform ANY of the listed actions. */
export function canAny(role: Role | null | undefined, actions: Action[]): boolean {
  return actions.some((a) => can(role, a));
}

/** Returns true if the role can perform ALL of the listed actions. */
export function canAll(role: Role | null | undefined, actions: Action[]): boolean {
  return actions.every((a) => can(role, a));
}

/** Line chat visibility (floating line-level chat). */
export function canUseLineChat(role: Role | null | undefined): boolean {
  return can(role, "chat.line");
}

/** Direct Messages visibility (Contact supervisor/manager). */
export function canUseDirectMessages(role: Role | null | undefined): boolean {
  return can(role, "chat.dm");
}

/**
 * Printing or exporting a report — Analytics, Reports, and anything else that puts a
 * period on paper.
 *
 * It exists because the Analytics page had the rule written out by hand:
 * `role !== "admin" && (role !== "manager" && role !== "maintenance_manager")`. That is
 * a fourth authorization model living beside the matrix, and it disagreed with it in
 * both directions — a supervisor holds `reports.export` and was refused, a
 * maintenance_manager holds neither `reports.export` nor `reports.analytics` and was
 * waved through by a branch he could never reach.
 *
 * Named rather than inlined, like canUseLineChat above: a screen asks "may this person
 * print?", not "is this person one of these four strings", and only the second of those
 * questions can drift away from the matrix without anybody noticing.
 */
export function canPrintReport(role: Role | null | undefined): boolean {
  return can(role, "reports.export");
}

/**
 * Presentation registry — shared between Permissions Matrix and any UI
 * that needs to describe actions to end-users. Single source of truth.
 */
export const ACTION_GROUPS: { key: string; label: string; actions: Action[] }[] = [
  { key: "wo", label: "Maintenance Orders", actions: ["wo.view", "wo.create", "wo.update", "wo.close", "wo.delete", "wo.force", "wo.print"] },
  { key: "downtime", label: "Downtime", actions: ["downtime.view", "downtime.manage", "downtime.adjust", "downtime.correct", "stopanalysis.view"] },
  { key: "machines", label: "Machines & Problems", actions: ["machines.view", "machines.manage", "problems.view", "problems.manage"] },
  { key: "stock", label: "Stock", actions: ["stock.view", "stock.manage", "stock.pricing"] },
  { key: "production", label: "Production", actions: ["production.view", "production.manage", "production.target.view", "production.target.manage", "production.performance.view"] },
  { key: "planner", label: "Planner & SKU", actions: ["planner.view", "sku.view", "sku.manage"] },
  { key: "rag", label: "RAG Weekly", actions: ["rag.view", "rag.manage", "rag.comment"] },
  { key: "scorecard", label: "Leader Scorecard", actions: ["scorecard.fill", "scorecard.approve"] },
  { key: "smart", label: "Smart Target", actions: ["smarttarget.view", "smarttarget.line_target"] },
  { key: "workforce", label: "Workforce & Overtime", actions: ["employees.view", "employees.manage", "workforce.view", "workforce.manage", "attendance.manage", "attendance.view_own", "overtime.manage", "overtime.respond"] },
  { key: "headcount", label: "Production Headcount", actions: ["headcount.view", "headcount.manage"] },
  { key: "quality", label: "Quality", actions: ["quality.view", "quality.manage", "quality.validate", "quality.close"] },
  { key: "pm", label: "Preventive Maint.", actions: ["pm.view", "pm.manage"] },
  { key: "eng", label: "Engineers & Leaders", actions: ["engineers.view", "engineers.manage", "leaders.view", "leaders.manage"] },
  { key: "chat", label: "Chat & Messages", actions: ["chat.line", "chat.dm", "chat.groups.manage", "chat.settings"] },
  { key: "meetings", label: "Meetings", actions: ["meetings.view", "meetings.manage"] },
  { key: "announcements", label: "Announcements", actions: ["announcements.view", "announcements.publish"] },
  { key: "breaks", label: "Clock & Breaks", actions: ["breaks.kiosk", "breaks.view", "breaks.manage", "breaks.review"] },
  { key: "notif", label: "Notifications", actions: ["notifications.view", "notifications.manage"] },
  { key: "intouch", label: "iTouching", actions: ["intouch.view", "intouch.manage"] },
  { key: "cc", label: "Control Center", actions: ["controlcenter.view", "assets.manage"] },
  { key: "dash", label: "Dashboards", actions: ["dashboard.executive", "dashboard.manager", "dashboard.engineer", "dashboard.operator", "dashboard.warehouse", "dashboard.production", "dashboard.maintenance"] },
  { key: "users", label: "Users & Audit", actions: ["users.view", "users.manage", "employees.link_login", "audit.view"] },
  { key: "reports", label: "Reports", actions: ["reports.analytics", "reports.export", "reliability.view", "suppliers.view"] },
  { key: "system", label: "System", actions: ["system.hub", "system.clear", "system.settings", "system.shiftpasswords", "system.diagnostics", "permissions.manage"] },
];

export const ACTION_LABELS: Partial<Record<Action, string>> = {
  "chat.line": "Line Chat",
  "chat.dm": "Messages",
  "meetings.view": "Meetings",
  "meetings.manage": "Schedule meetings",
  "announcements.view": "Announcements",
  "announcements.publish": "Publish announcements",
  "breaks.kiosk": "Run the FOB kiosk",
  "breaks.view": "See clock & breaks",
  "breaks.manage": "Manage FOBs & break limit",
  "breaks.review": "Review break compliance",
  "chat.groups.manage": "Create & manage groups",
};

export const ACTION_DESCRIPTIONS: Partial<Record<Action, string>> = {
  "wo.view": "See the Maintenance Orders list and details.",
  "wo.create": "Open new Maintenance Orders / maintenance requests.",
  "wo.update": "Edit fields, assign engineers, change status.",
  "wo.close": "Mark Maintenance Orders as completed.",
  "wo.delete": "Permanently remove Maintenance Orders.",
  "wo.force": "Force-close a WO bypassing normal flow (admin action).",
  "wo.print": "Print or export Maintenance Orders to PDF.",
  "downtime.view": "See downtime events and history.",
  "stopanalysis.view": "See where the hours go when a line is not running, by reason and line.",
  "downtime.manage": "Create, edit and close downtime events.",
  "downtime.adjust": "Adjust downtime records (exclusions, corrections).",
  "downtime.correct": "Correct a recorded stoppage's start, end or duration (logged with the corrector's name).",
  "headcount.view": "See the daily Production Headcount board (Day / Night).",
  "headcount.manage": "Allocate people to areas and record absence, holidays and overtime.",
  "attendance.manage": "Record attendance for the shift.",
  "employees.link_login": "Link a login to the employee it belongs to, so it sees that person's overtime and attendance.",
  "attendance.view_own": "See your own clock record, days off and hour balance (My Attendance). Never anybody else's.",
  "overtime.manage": "Ask for overtime, pick who works it, and record who turned up.",
  "overtime.respond": "See overtime on offer and answer yes or no (My Overtime).",
  "reports.export": "Export reports to CSV / Excel / PDF.",
  "machines.view": "Browse the machines registry.",
  "machines.manage": "Add, edit or archive machines.",
  "problems.view": "See the catalogue of standard problems.",
  "problems.manage": "Add, edit or archive problem descriptions.",
  "stock.view": "See parts inventory and balances.",
  "stock.manage": "Add, adjust or consume parts and suppliers.",
  "stock.pricing": "See and edit part unit prices and financial values.",
  "production.view": "See production sessions and current runs.",
  "production.manage": "Start, edit or close production sessions.",
  "production.target.view": "See production targets per line/shift.",
  "production.target.manage": "Create and edit production targets.",
  "production.performance.view": "Access the Production Performance dashboard.",
  "planner.view": "Open the Planner and see the plan.",
  "sku.view": "Browse SKU catalogue and line speeds.",
  "sku.manage": "Create, edit or import SKUs and speeds.",
  "rag.view": "Open the RAG Weekly board.",
  "rag.manage": "Edit RAG entries and status.",
  "rag.comment": "Add comments on RAG weekly entries.",
  "scorecard.fill": "Fill in and submit a leader's weekly scorecard.",
  "scorecard.approve": "Approve a submitted week, including one carrying a CAPA.",
  "smarttarget.view": "Access the Smart Target analytics page.",
  "smarttarget.line_target": "See the Smart Target for the shift on the line tablet.",
  "quality.view": "See quality actions and issues.",
  "quality.manage": "Create and edit quality actions.",
  "workforce.view": "See the Workforce / Overtime dashboard (headcount, overtime, attendance).",
  "workforce.manage": "Edit attendance, overtime and employee records.",
  "quality.validate": "Validate or reject a quality action — the audit verdict, evidence required.",
  "quality.close": "Approve the closure of a quality action once Quality has ruled on it.",
  "pm.view": "See preventive maintenance schedules.",
  "pm.manage": "Create schedules and register executions.",
  "engineers.view": "See the engineers list.",
  "engineers.manage": "Add, edit or deactivate engineers.",
  "leaders.view": "See line leaders and their PINs.",
  "leaders.manage": "Add, edit or deactivate line leaders.",
  "chat.line": "Use the per-line chat button and screen.",
  "chat.dm": "Open Messages: private conversations and the groups the person is in.",
  "chat.groups.manage": "Create department or team groups and change who is in them, for the departments the person runs.",
  "chat.settings": "Choose who the operators reach when they write from a line.",
  "meetings.view": "Open the meetings calendar and answer invitations. Each person sees only the meetings they are invited to.",
  "meetings.manage": "Create, change and cancel meetings and choose who is invited.",
  "announcements.view": "Read the announcements addressed to your department and shift, and confirm you have read them.",
  "announcements.publish": "Publish, schedule, edit and withdraw announcements, and see who has read them. Outside admin, only to departments the person belongs to or manages.",
  "breaks.kiosk": "Open the full-screen kiosk where people pass their FOB to clock in, start and end a break, and clock out.",
  "breaks.view": "See who is clocked in and who is on a break now, and the day's punches.",
  "breaks.manage": "Give FOBs to employees, set the break limit and remove a wrong punch.",
  "breaks.review": "Decide on break compliance occurrences (approve an exception, record a registration error, reject) and correct break times, always with a justification.",
  "notifications.view": "See the notifications center.",
  "notifications.manage": "Configure and clear notifications.",
  "intouch.view": "Open the iTouching monitoring pages.",
  "intouch.manage": "Configure iTouching mappings and imports.",
  "controlcenter.view": "Access the live factory Control Center.",
  "assets.manage": "Manage mobile assets and machine locations.",
  "dashboard.executive": "Access the Executive dashboard.",
  "dashboard.manager": "Access the Manager dashboard.",
  "dashboard.engineer": "Access the Engineer dashboard.",
  "dashboard.operator": "Access the Operator dashboard.",
  "dashboard.warehouse": "Access the Warehouse dashboard and its service requests.",
  "users.view": "See the Staff Members list.",
  "users.manage": "Create, edit or deactivate users and roles.",
  "audit.view": "See the audit log of security-sensitive events.",
  "reports.analytics": "Open the Analytics reports.",
  "reliability.view": "Access the Reliability dashboard (MTTR/MTBF, risk).",
  "suppliers.view": "Open the Suppliers directory.",
  "system.clear": "Bulk-clear operational data (dangerous, admin only).",
  "system.settings": "Change system-wide settings.",
  "system.hub": "Open the System hub — setup, integrations and the audit trail behind one door.",
  "system.diagnostics": "Open Root Diagnostics (raw system state, for troubleshooting).",
  "system.shiftpasswords": "Set the shift passwords the line tablets are unlocked with.",
  "permissions.manage": "Edit this Permissions Matrix.",
};

