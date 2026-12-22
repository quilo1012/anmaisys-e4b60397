import { Suspense, useEffect, type ReactNode } from "react";
import { employeeFeatureOn, type EmployeeFeature } from "@/lib/employeeFeatures";
import { installTelemetryHandlers, setTelemetryContext } from "@/lib/telemetry";
import { lazyWithReload } from "@/lib/lazyWithReload";
import { useAppUpdater } from "@/hooks/useAppUpdater";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider, QueryCache, MutationCache, focusManager } from "@tanstack/react-query";
import { shouldRetry, retryDelay, noteBackendError, isBackendDegraded, onDegradedChange } from "@/lib/backendHealth";
import { reportQueryError, type QueryErrorMeta } from "@/lib/queryErrors";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { CriticalAlertProvider } from "@/contexts/CriticalAlertContext";
import { WOAlertsListener } from "@/components/WOAlertsListener";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { Skeleton } from "@/components/ui/skeleton";
import Login from "./pages/Login";
import SignUp from "./pages/SignUp";
import Privacy from "./pages/Privacy";
import OAuthConsent from "./pages/OAuthConsent";
import ResetPassword from "./pages/ResetPassword";
import AccountDisabled from "./pages/AccountDisabled";
import { announceAccountDisabled, ACCOUNT_DISABLED_PATH } from "@/lib/accountDisabled";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppBanners } from "@/components/AppBanners";
import { PresenceHeartbeat } from "@/components/chat/PresenceHeartbeat";
import { Button } from "@/components/ui/button";
import { RefreshCw, WifiOff } from "lucide-react";
import { roleDashMap } from "@/lib/permissions";
import { usePermissionOverridesSync } from "@/hooks/usePermissionOverrides";
import { useSeverityPointsSync } from "@/hooks/useSeverityPoints";
import { useLabelPointsSync, useDepartmentAttributionSync, useRootCauseAttributionSync } from "@/hooks/useQualityOptions";
import { useLabelPointsCapSync } from "@/hooks/useLabelPointsCap";
import { useForgetPreviousUser } from "@/hooks/useForgetPreviousUser";
import { applyLineTabletDensity, wasLineTablet } from "@/lib/lineTabletDevice";

function PermissionOverridesSync() {
  usePermissionOverridesSync();
  return null;
}

/** One person's cached answers are never drawn for the next person on the same tablet. */
function ForgetPreviousUser() {
  const { user } = useAuth();
  useForgetPreviousUser(user?.id);
  return null;
}

/** Loads the configured quality severity weights so scores match what Quality set. */
function SeverityPointsSync() {
  useSeverityPointsSync();
  return null;
}

/** The other half of the same answer: what each label charges, when it is priced. */
function LabelPointsSync() {
  useLabelPointsSync();
  return null;
}

/** And who is charged at all: the departments that answer for their own problems. */
function DepartmentAttributionSync() {
  useDepartmentAttributionSync();
  return null;
}

/** The same question asked of one action rather than a department: whose failure was
 *  this. It overrides every other attribution rule, so it has to be loaded everywhere
 *  a score is drawn. */
function RootCauseAttributionSync() {
  useRootCauseAttributionSync();
  return null;
}

/**
 * The ceiling on what an action's labels may charge between them.
 *
 * `action_points_at()` in SQL has always applied CAP_LabelPoints; the TypeScript twin
 * had the machinery and no caller, so `maxLabelPoints()` returned Infinity in
 * production while the database was prepared to cap. Absent row, no ceiling, both
 * sides agree — but the row is documented as the way to turn the ceiling on, and
 * without this the day it lands is the day the form and the database disagree.
 */
function LabelPointsCapSync() {
  useLabelPointsCapSync();
  return null;
}

/** The line tablets get a denser type scale than the office. See lib/lineTabletDevice. */
function LineTabletDensity() {
  const { role } = useAuth();
  const { pathname } = useLocation();
  // `pathname` is only here to re-read the device flag after the login writes it.
  useEffect(() => {
    applyLineTabletDensity(role === "operator" || wasLineTablet());
  }, [role, pathname]);
  return null;
}

// Installs global error capture, keeps the telemetry context (user+role) fresh,
// and opens the admin-only Root Diagnostics console on Ctrl/Cmd+Shift+D.
function TelemetryInit() {
  const { user, role } = useAuth();
  const navigate = useNavigate();
  useEffect(() => { installTelemetryHandlers(); }, []);
  useEffect(() => { setTelemetryContext(user?.id ?? null, role ?? null); }, [user?.id, role]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "D" || e.key === "d") && role === "admin") {
        e.preventDefault();
        navigate("/dashboard/root-diagnostics");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [role, navigate]);
  return null;
}

const OperatorDashboard = lazyWithReload(() => import("./pages/dashboard/OperatorDashboard"));
const EngineerDashboard = lazyWithReload(() => import("./pages/dashboard/EngineerDashboard"));
const ManagerDashboard = lazyWithReload(() => import("./pages/dashboard/ManagerDashboard"));
const ProductionDashboardPage = lazyWithReload(() => import("./pages/dashboard/ProductionDashboardPage"));
const MaintenanceDashboardPage = lazyWithReload(() => import("./pages/dashboard/MaintenanceDashboardPage"));

const MachineHistoryPage = lazyWithReload(() => import("./pages/dashboard/MachineHistoryPage"));
const TechnicalInfoPage = lazyWithReload(() => import("./pages/dashboard/TechnicalInfoPage"));
const ControlCenterPage = lazyWithReload(() => import("./pages/dashboard/ControlCenterPage"));
const AnalyticsPage = lazyWithReload(() => import("./pages/dashboard/AnalyticsPage"));
const WorkOrdersPage = lazyWithReload(() => import("./pages/dashboard/WorkOrdersPage"));
const MachinesPage = lazyWithReload(() => import("./pages/dashboard/MachinesPage"));
const ProblemsPage = lazyWithReload(() => import("./pages/dashboard/ProblemsPage"));
const WorkOrderDetail = lazyWithReload(() => import("./pages/dashboard/WorkOrderDetail"));
const StockPage = lazyWithReload(() => import("./pages/dashboard/StockPage"));
const AuditLogsPage = lazyWithReload(() => import("./pages/dashboard/AuditLogsPage"));
const SystemHubPage = lazyWithReload(() => import("./pages/dashboard/SystemHubPage"));
const RoleRulesPage = lazyWithReload(() => import("./pages/dashboard/RoleRulesPage"));
const ReportsPage = lazyWithReload(() => import("./pages/dashboard/ReportsPage"));
const AttendancePage = lazyWithReload(() => import("./pages/dashboard/AttendancePage"));
const OvertimeRequestsPage = lazyWithReload(() => import("./pages/dashboard/OvertimeRequestsPage"));
const MyOvertimePage = lazyWithReload(() => import("./pages/dashboard/MyOvertimePage"));
const FinanceClosePage = lazyWithReload(() => import("./pages/dashboard/FinanceClosePage"));
const LeavePage = lazyWithReload(() => import("./pages/dashboard/LeavePage"));
const MyAttendancePage = lazyWithReload(() => import("./pages/dashboard/MyAttendancePage"));
const MyBreakBadgePage = lazyWithReload(() => import("./pages/dashboard/MyBreakBadgePage"));
const EmployeeHomePage = lazyWithReload(() => import("./pages/dashboard/EmployeeHomePage"));
const MyBreaksPage = lazyWithReload(() => import("./pages/dashboard/MyBreaksPage"));
const BreaksPage = lazyWithReload(() => import("./pages/dashboard/BreaksPage"));
const BreakKioskPage = lazyWithReload(() => import("./pages/BreakKioskPage"));
const MyWorkAreaPage = lazyWithReload(() => import("./pages/dashboard/MyWorkAreaPage"));
const LinkAccountsPage = lazyWithReload(() => import("./pages/dashboard/LinkAccountsPage"));
const PeoplePage = lazyWithReload(() => import("./pages/dashboard/PeoplePage"));
const ProductionHeadcountPage = lazyWithReload(() => import("./pages/dashboard/ProductionHeadcountPage"));

const ReliabilityDashboard = lazyWithReload(() => import("./pages/dashboard/ReliabilityDashboard"));
const ManageUsers = lazyWithReload(() => import("./pages/users/ManageUsers"));
const DowntimePage = lazyWithReload(() => import("./pages/dashboard/DowntimePage"));
const StopAnalysisPage = lazyWithReload(() => import("./pages/dashboard/StopAnalysisPage"));
const SmartTargetPage = lazyWithReload(() => import("./pages/dashboard/SmartTargetPage"));
const FillSpeedMatrixPage = lazyWithReload(() => import("./pages/dashboard/FillSpeedMatrixPage"));
const LineDeviationPage = lazyWithReload(() => import("./pages/dashboard/LineDeviationPage"));
const ShiftHoursPage = lazyWithReload(() => import("./pages/dashboard/ShiftHoursPage"));
const LineFillPerformancePage = lazyWithReload(() => import("./pages/dashboard/LineFillPerformancePage"));
const SkuFillTimesAdminPage = lazyWithReload(() => import("./pages/dashboard/SkuFillTimesAdminPage"));

const PreventiveMaintenancePage = lazyWithReload(() => import("./pages/dashboard/PreventiveMaintenancePage"));
const SettingsPage = lazyWithReload(() => import("./pages/dashboard/SettingsPage"));
const OperatorChatSettingsPage = lazyWithReload(() => import("./pages/dashboard/OperatorChatSettingsPage"));
const ShiftPasswordSettingsPage = lazyWithReload(() => import("./pages/dashboard/ShiftPasswordSettingsPage"));
const SuppliersPage = lazyWithReload(() => import("./pages/dashboard/SuppliersPage"));

const SKUProductsPage = lazyWithReload(() => import("./pages/dashboard/SKUProductsPage"));
const ProductAllergensPage = lazyWithReload(() => import("./pages/dashboard/ProductAllergensPage"));
const ProductionPerformancePage = lazyWithReload(() => import("./pages/dashboard/ProductionPerformancePage"));



const WarehouseDashboard = lazyWithReload(() => import("./pages/dashboard/WarehouseDashboard"));

const QualityPage = lazyWithReload(() => import("./pages/dashboard/QualityPage"));
const ShiftHistoryPage = lazyWithReload(() => import("./pages/dashboard/ShiftHistoryPage"));


const RAGWeeklyPage = lazyWithReload(() => import("./pages/dashboard/RAGWeeklyPage"));
const LeaderScorecardWeekPage = lazyWithReload(() => import("./pages/dashboard/LeaderScorecardWeekPage"));
const LeaderScorecardDetailPage = lazyWithReload(() => import("./pages/dashboard/LeaderScorecardDetailPage"));
const IntouchSettingsPage = lazyWithReload(() => import("./pages/dashboard/IntouchSettingsPage"));
const SafetyCultureSettingsPage = lazyWithReload(() => import("./pages/dashboard/SafetyCultureSettingsPage"));
const LineProductionScreen = lazyWithReload(() => import("./pages/dashboard/LineProductionScreen"));
const LineDisplayScreen = lazyWithReload(() => import("./pages/dashboard/LineDisplayScreen"));
const LineHubScreen = lazyWithReload(() => import("./pages/dashboard/LineHubScreen"));
const OperatorTeamPage = lazyWithReload(() => import("./pages/dashboard/OperatorTeamPage"));
const IntouchMachineMapPage = lazyWithReload(() => import("./pages/dashboard/IntouchMachineMapPage"));
const IntouchStopCodesPage = lazyWithReload(() => import("./pages/dashboard/IntouchStopCodesPage"));
// DowntimeHeatmapPage consolidated into DowntimePage as the "Heatmap" tab.
const PMIntelligencePage = lazyWithReload(() => import("./pages/dashboard/PMIntelligencePage"));
const MaintenanceProblemAnalysisPage = lazyWithReload(() => import("./pages/dashboard/MaintenanceProblemAnalysisPage"));



const MyProductionPage = lazyWithReload(() => import("./pages/dashboard/MyProductionPage"));
const OperatorPerformancePage = lazyWithReload(() => import("./pages/dashboard/OperatorPerformancePage"));
const LeaderMyScorecardPage = lazyWithReload(() => import("./pages/dashboard/LeaderMyScorecardPage"));
const DirectMessagesPage = lazyWithReload(() => import("./pages/dashboard/DirectMessagesPage"));
const MeetingsPage = lazyWithReload(() => import("./pages/dashboard/MeetingsPage"));
const AnnouncementsPage = lazyWithReload(() => import("./pages/dashboard/AnnouncementsPage"));
const PermissionsMatrixPage = lazyWithReload(() => import("./pages/dashboard/PermissionsMatrixPage"));
const RootDiagnosticsPage = lazyWithReload(() => import("./pages/dashboard/RootDiagnosticsPage"));
const PhoneNotificationsPage = lazyWithReload(() => import("./pages/dashboard/PhoneNotificationsPage"));

const queryClient = new QueryClient({
  // Until now a denied or failed request died quietly: the fetch wrapper logged it,
  // React Query put the screen into an error state, and most screens render nothing
  // for that state. A policy that says no, a dropped connection and an empty table
  // all looked identical.
  // A query that declares `schemaOptional` is asking whether a migration has landed,
  // and reads the "no" itself — see QueryErrorMeta. Same courtesy the mutation cache
  // below extends to a mutation with its own onError.
  queryCache: new QueryCache({
    onError: (error, query) => {
      // A revoked login (BLOCO 200) is not a backend fault: AuthContext signs it out.
      if (announceAccountDisabled(error)) return;
      noteBackendError(error);
      reportQueryError(error, undefined, query.meta as QueryErrorMeta | undefined);
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      if (announceAccountDisabled(error)) return;
      noteBackendError(error);
      // A mutation with its own onError is already telling the user in its own words.
      if (mutation.options.onError) return;
      reportQueryError(error);
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      gcTime: 5 * 60 * 1000,
      // Refetch when the tablet/app regains focus or reconnects, so screens
      // don't sit on stale data until a manual refresh.
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      // Decided by the PostgREST `code` (the thrown error has no `status`): refusals
      // and client errors never, a stall at most once with jitter — and not at all
      // while the backend is degraded. See backendHealth.ts (PERF-001 / API-017).
      retry: (failureCount, error: unknown) => !isBackendDegraded() && shouldRetry(failureCount, error),
      retryDelay,
    },
    mutations: {
      retry: 0,
    },
  },
});

// Degraded backend: stop polling for the hold window. An unfocused focusManager is the
// switch `refetchInterval` already obeys; mutations and queries a person opens still run.
// Handing focus back to the browser (undefined) refetches stale screens once.
onDegradedChange((degraded) => focusManager.setFocused(degraded ? false : undefined));

const PageLoader = () => (
  <div className="p-8 space-y-4">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-4 w-72" />
    <div className="grid gap-4 md:grid-cols-4 mt-6">
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
    </div>
    <Skeleton className="h-64 mt-4" />
  </div>
);



/** Sends /dashboard/work-orders/<id> to the order's real route, preserving history. */
const LegacyWoLinkRedirect = () => {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/dashboard/wo/${id}`} replace />;
};

const MessagesRedirect = () => {
  const { search } = useLocation();
  return <Navigate to={`/dashboard/communication${search}`} replace />;
};

/**
 * "Where I'm working" is not part of the employee login (owner's request, 24/11/2026):
 * no menu row, and an old bookmark or typed address lands on the employee's home screen
 * instead. Every other role that holds `attendance.view_own` still opens the page.
 */
const EmployeeLeavesWorkArea = ({ children }: { children: ReactNode }) => {
  const { role } = useAuth();
  if (role === "employee") return <Navigate to={roleDashMap.employee} replace />;
  return <>{children}</>;
};

/**
 * An employee-app feature switched off for the employee login (`EMPLOYEE_FEATURES`):
 * an employee lands on their home screen; every other role still opens the page.
 */
const EmployeeFeatureGate = ({ feature, children }: { feature: EmployeeFeature; children: ReactNode }) => {
  const { role } = useAuth();
  if (role === "employee" && !employeeFeatureOn(feature)) return <Navigate to={roleDashMap.employee} replace />;
  return <>{children}</>;
};

const SessionRedirect = () => {
  const { session, role, loading, authError, retryAuth, signOut } = useAuth();

  if (loading) {
    return <PageLoader />;
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (authError && !role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="w-full max-w-md rounded-lg border bg-card p-6 text-center shadow-sm">
          <WifiOff className="mx-auto h-10 w-10 text-warning-strong" />
          <h1 className="mt-4 text-xl font-semibold text-foreground">Backend connection is slow</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your session is active, but the system could not load your dashboard permissions yet.
          </p>
          <p className="mt-3 rounded-md bg-muted p-3 text-xs text-muted-foreground break-words">
            {authError}
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button onClick={() => void retryAuth()} className="gap-2">
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await signOut();
                window.location.replace("/login");
              }}
            >
              Back to login
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!role) {
    return <PageLoader />;
  }

  return <Navigate to={roleDashMap[role]} replace />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <LanguageProvider>
          <CriticalAlertProvider>
            <ErrorBoundary>
            <AppBanners />
            <PresenceHeartbeat />
            <WOAlertsListener />
            <ForgetPreviousUser />
            <PermissionOverridesSync />
            <SeverityPointsSync />
            <LabelPointsSync />
            <DepartmentAttributionSync />
      <RootCauseAttributionSync />
            <LabelPointsCapSync />
            <TelemetryInit />
            <LineTabletDensity />
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/signup" element={<SignUp />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path={ACCOUNT_DISABLED_PATH} element={<AccountDisabled />} />
                <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
                <Route
                  path="/dashboard/operator"
                  element={
                    <ProtectedRoute requiredAction="dashboard.operator">
                      <OperatorDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/operator/my-production"
                  element={
                    <ProtectedRoute requiredAction="production.target.view">
                      <MyProductionPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/operator/team"
                  element={
                    <ProtectedRoute requiredAction="dashboard.operator">
                      <OperatorTeamPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/operator/performance"
                  element={
                    <ProtectedRoute requiredAction="production.performance.view">
                      <OperatorPerformancePage />
                    </ProtectedRoute>
                  }
                />
                {/* A line leader's own scorecard.
                    Deliberately gated by neither role nor action: leaders have no
                    account in this system, and the tablet they reach it from is signed
                    in as its line rather than as a person. The PIN is the gate, and it
                    is checked in the database — a session that cannot produce a
                    leader's PIN sees nothing here but the keypad. */}
                <Route
                  path="/dashboard/leader/scorecard"
                  element={
                    <ProtectedRoute>
                      <LeaderMyScorecardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/warehouse"
                  element={
                    <ProtectedRoute requiredAction="dashboard.warehouse">
                      <WarehouseDashboard />
                    </ProtectedRoute>
                  }
                />






                <Route
                  path="/dashboard/engineer"
                  element={
                    <ProtectedRoute requiredAction="dashboard.engineer">
                      <EngineerDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/technical-info"
                  element={
                    <ProtectedRoute requiredAction="dashboard.engineer">
                      <TechnicalInfoPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/technical-info/:id"
                  element={
                    <ProtectedRoute requiredAction="dashboard.engineer">
                      <TechnicalInfoPage />
                    </ProtectedRoute>
                  }
                />
                {/* The first address these dashboards had, kept so a link to it still opens them. */}
                <Route path="/dashboard/production-dashboard" element={<Navigate to="/dashboard/departments/production" replace />} />
                <Route path="/dashboard/maintenance-dashboard" element={<Navigate to="/dashboard/departments/maintenance" replace />} />
                <Route
                  path="/dashboard/manager"
                  element={
                    <ProtectedRoute requiredAction="dashboard.manager">
                      <ManagerDashboard />
                    </ProtectedRoute>
                  }
                />
                {/* One dashboard per department. Each section inside asks for the action of
                    the screen it summarises, so these actions only open the page. */}
                <Route
                  path="/dashboard/departments/production"
                  element={
                    <ProtectedRoute requiredAction="dashboard.production">
                      <ProductionDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/departments/maintenance"
                  element={
                    <ProtectedRoute requiredAction="dashboard.maintenance">
                      <MaintenanceDashboardPage />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/dashboard/analytics"
                  element={
                    <ProtectedRoute requiredAction="reports.analytics">
                      <AnalyticsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/work-orders"
                  element={
                    <ProtectedRoute requiredAction="wo.view">
                      <WorkOrdersPage />
                    </ProtectedRoute>
                  }
                />
                {/* Old deep link shape. The iTouching functions wrote
                    action_url: /dashboard/work-orders/<id> into every notification —
                    190 of them — and that path matches no route, so the push a phone
                    already holds lands on the catch-all instead of the order. The
                    functions now write /dashboard/wo/<id>; this keeps every link
                    already sent working. */}
                <Route path="/dashboard/work-orders/:id" element={<LegacyWoLinkRedirect />} />
                <Route
                  path="/dashboard/machines"
                  element={
                    <ProtectedRoute requiredAction="machines.view">
                      <MachinesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/problems"
                  element={
                    <ProtectedRoute requiredAction="problems.view">
                      <ProblemsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/control-center"
                  element={
                    <ProtectedRoute requiredAction="controlcenter.view">
                      <ControlCenterPage />
                    </ProtectedRoute>
                  }
                />
                {/* There is one landing screen per role now. The separate welcome page
                    it used to serve was merged into the Dashboard; this keeps every
                    link, bookmark and the mobile Home tab working. */}
                <Route path="/dashboard/home" element={<SessionRedirect />} />
                <Route
                  path="/dashboard/machines/:name/history"
                  element={
                    <ProtectedRoute requiredAction="machines.view">
                      <MachineHistoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/people"
                  element={
                    <ProtectedRoute requiredAction="employees.view">
                      <PeoplePage />
                    </ProtectedRoute>
                  }
                />
                {/* The Workforce screen was retired; its employee records live on
                    /dashboard/people now. Old links and bookmarks land there. */}
                <Route path="/dashboard/workforce" element={<Navigate to="/dashboard/people" replace />} />
                <Route
                  path="/dashboard/headcount"
                  element={
                    <ProtectedRoute requiredAction="headcount.view">
                      <ProductionHeadcountPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/leave"
                  element={
                    <ProtectedRoute requiredAction="workforce.view">
                      <LeavePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/finance-close"
                  element={
                    <ProtectedRoute requiredAction="workforce.view">
                      <FinanceClosePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/attendance"
                  element={
                    <ProtectedRoute requiredAction="workforce.view">
                      <AttendancePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/overtime"
                  element={
                    <ProtectedRoute requiredAction="overtime.manage">
                      <OvertimeRequestsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/link-accounts"
                  element={
                    <ProtectedRoute requiredAction="employees.link_login">
                      <LinkAccountsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/breaks"
                  element={
                    <ProtectedRoute requiredAction="breaks.view">
                      <BreaksPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/kiosk/breaks"
                  element={
                    <ProtectedRoute requiredAction="breaks.kiosk">
                      <BreakKioskPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/my-attendance"
                  element={
                    <ProtectedRoute requiredAction="attendance.view_own">
                      <MyAttendancePage />
                    </ProtectedRoute>
                  }
                />
                {/* The employee's home screen and their own breaks (20/12/2026). Same
                    action as My Attendance: both read only the session's own record. */}
                <Route
                  path="/dashboard/my-home"
                  element={
                    <ProtectedRoute requiredAction="attendance.view_own">
                      <EmployeeHomePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/my-breaks"
                  element={
                    <ProtectedRoute requiredAction="attendance.view_own">
                      <EmployeeFeatureGate feature="myBreaks"><MyBreaksPage /></EmployeeFeatureGate>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/my-break-badge"
                  element={
                    <ProtectedRoute requiredAction="attendance.view_own">
                      <EmployeeFeatureGate feature="breakBadge"><MyBreakBadgePage /></EmployeeFeatureGate>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/my-work-area"
                  element={
                    <ProtectedRoute requiredAction="attendance.view_own">
                      <EmployeeLeavesWorkArea><MyWorkAreaPage /></EmployeeLeavesWorkArea>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/my-overtime"
                  element={
                    <ProtectedRoute requiredAction="overtime.respond">
                      <MyOvertimePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/reports"
                  element={
                    <ProtectedRoute requiredAction="reports.analytics">
                      <ReportsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/system"
                  element={
                    <ProtectedRoute requiredAction="system.hub">
                      <SystemHubPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/audit-logs"
                  element={
                    <ProtectedRoute requiredAction="audit.view">
                      <AuditLogsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/downtime"
                  element={
                    <ProtectedRoute requiredAction="downtime.view">
                      <DowntimePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/stop-analysis"
                  element={
                    <ProtectedRoute requiredAction="stopanalysis.view">
                      <StopAnalysisPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/smart-target"
                  element={
                    <ProtectedRoute requiredAction="smarttarget.view">
                      <SmartTargetPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/fill-speed-matrix"
                  element={
                    <ProtectedRoute requiredAction="smarttarget.view">
                      <FillSpeedMatrixPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/shift-hours"
                  element={
                    <ProtectedRoute requiredAction="smarttarget.view">
                      <ShiftHoursPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/line-deviation"
                  element={
                    <ProtectedRoute requiredAction="smarttarget.view">
                      <LineDeviationPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/line-fill-performance"
                  element={
                    <ProtectedRoute requiredAction="smarttarget.view">
                      <LineFillPerformancePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/sku-fill-times"
                  element={
                    <ProtectedRoute requiredAction="smarttarget.view">
                      <SkuFillTimesAdminPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/preventive"
                  element={
                    <ProtectedRoute requiredAction="pm.view">
                      <PreventiveMaintenancePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/reliability"
                  element={
                    <ProtectedRoute requiredAction="reliability.view">
                      <ReliabilityDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/wo/:id"
                  element={
                    <ProtectedRoute requiredAction="wo.view">
                      <WorkOrderDetail />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/stock"
                  element={
                    <ProtectedRoute requiredAction="stock.view">
                      <StockPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/users/manage"
                  element={
                    <ProtectedRoute requiredAction="users.manage">
                      <ManageUsers />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/engineers"
                  element={
                    <ProtectedRoute requiredAction="engineers.manage">
                      <ManageUsers only="engineers" />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/users"
                  element={
                    <ProtectedRoute requiredAction="users.manage">
                      <ManageUsers />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/roles"
                  element={
                    <ProtectedRoute requiredAction="users.view">
                      <RoleRulesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/permissions"
                  element={
                    <ProtectedRoute requiredAction="permissions.manage">
                      <PermissionsMatrixPage />
                    </ProtectedRoute>
                  }
                />


                <Route
                  path="/dashboard/settings"
                  element={
                    <ProtectedRoute requiredAction="system.settings">
                      <SettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/operator-chat-settings"
                  element={
                    <ProtectedRoute requiredAction="chat.settings">
                      <OperatorChatSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/shift-password-settings"
                  element={
                    <ProtectedRoute requiredAction="system.shiftpasswords">
                      <ShiftPasswordSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/root-diagnostics"
                  element={
                    <ProtectedRoute requiredAction="system.diagnostics">
                      <RootDiagnosticsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/phone-notifications"
                  element={
                    <ProtectedRoute requiredAction="system.diagnostics">
                      <PhoneNotificationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/suppliers"
                  element={
                    <ProtectedRoute requiredAction="suppliers.view">
                      <SuppliersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/sku-products"
                  element={
                    <ProtectedRoute requiredAction="sku.manage">
                      <SKUProductsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/product-allergens"
                  element={
                    <ProtectedRoute requiredAction="sku.manage">
                      <ProductAllergensPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/production-performance"
                  element={
                    <ProtectedRoute requiredAction="production.performance.view">
                      <ProductionPerformancePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/quality"
                  element={
                    <ProtectedRoute requiredAction="quality.view">
                      <QualityPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/quality-report"
                  element={
                    <ProtectedRoute requiredAction="quality.view">
                      <Navigate to="/dashboard/quality" replace />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/shift-history"
                  element={
                    <ProtectedRoute requiredAction="production.manage">
                      <ShiftHistoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/rag-weekly"
                  element={
                    <ProtectedRoute requiredAction="rag.view">
                      <RAGWeeklyPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/leader-scorecard"
                  element={
                    <ProtectedRoute requiredAction="scorecard.fill">
                      <LeaderScorecardWeekPage />
                    </ProtectedRoute>
                  }
                />
                {/* One leader's card, under the same path as the week's board so the
                    two live in one place instead of a page here and a modal there.

                    Guarded like Production Performance, which is where it is opened
                    from — NOT like the board above. Reading a leader's scorecard is
                    not the same right as filling in or approving their week, and
                    copying the neighbour's guard would take this screen away from
                    the supervisors who use it today. */}
                <Route
                  path="/dashboard/leader-scorecard/:leader"
                  element={
                    <ProtectedRoute requiredAction="production.performance.view">
                      <LeaderScorecardDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/line-production"
                  element={
                    /* engineer and co_engineer were listed here and could never get in:
                       ProtectedRoute needs BOTH the role and the action, and the matrix
                       does not grant them production.manage. Nor would it have helped —
                       the RLS on production_sessions and production_items does not name
                       them either, so the screen would have loaded and refused to save.
                       Removed rather than granted: three places already agree that
                       writing production is not an engineer's job. */
                    <ProtectedRoute requiredAction="production.manage">
                      <LineProductionScreen />
                    </ProtectedRoute>
                  }
                />
                <Route path="/dashboard/line-hub" element={<Navigate to="/dashboard/operator" replace />} />

                <Route
                  path="/dashboard/line-display"
                  element={
                    <ProtectedRoute requiredAction="production.view">
                      <LineDisplayScreen />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/dashboard/intouch-settings"
                  element={
                    <ProtectedRoute requiredAction="intouch.manage">
                      <IntouchSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/safetyculture-settings"
                  element={
                    <ProtectedRoute requiredAction="system.settings">
                      <SafetyCultureSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/intouch-machines"
                  element={
                    <ProtectedRoute requiredAction="intouch.manage">
                      <IntouchMachineMapPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/intouch-stop-codes"
                  element={
                    <ProtectedRoute requiredAction="intouch.manage">
                      <IntouchStopCodesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/downtime-map"
                  element={<Navigate to="/dashboard/downtime" replace />}
                />

                <Route
                  path="/dashboard/maintenance-analysis"
                  element={
                    <ProtectedRoute requiredAction="reliability.view">
                      <MaintenanceProblemAnalysisPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/pm-intelligence"
                  element={
                    <ProtectedRoute requiredAction="pm.view">
                      <PMIntelligencePage />
                    </ProtectedRoute>
                  }
                />
                {/* The Communication Hub: private conversations and department/team groups
                    (BLOCO 108). Its old address stays: the bell rows in the database link to
                    /dashboard/messages(?group=…), so it forwards with the query intact. */}
                <Route path="/dashboard/messages" element={<MessagesRedirect />} />
                <Route
                  path="/dashboard/communication"
                  element={
                    <ProtectedRoute requiredAction="chat.dm">
                      <DirectMessagesPage />
                    </ProtectedRoute>
                  }
                />
                {/* Meetings (BLOCO 159). Its own action, not chat.dm: engineers, warehouse
                    and quality are invited to meetings without holding Messages. */}
                <Route
                  path="/dashboard/communication/meetings"
                  element={
                    <ProtectedRoute requiredAction="meetings.view">
                      <MeetingsPage />
                    </ProtectedRoute>
                  }
                />
                {/* Employee Announcements (BLOCO 164). /dashboard/updates is the address the
                    bell rows written by the database already carry. */}
                <Route
                  path="/dashboard/updates"
                  element={
                    <ProtectedRoute requiredAction="announcements.view">
                      <AnnouncementsPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="/" element={<SessionRedirect />} />
                <Route path="*" element={<SessionRedirect />} />
              </Routes>
            </Suspense>
            </ErrorBoundary>
          </CriticalAlertProvider>
          </LanguageProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
