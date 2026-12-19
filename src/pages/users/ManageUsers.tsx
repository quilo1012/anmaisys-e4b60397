import { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/invokeFunction";
import { roleRejectedByDatabase, roleRejectedMessage } from "@/lib/roleNotInDatabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { ToastAction } from "@/components/ui/toast";
// Tabs replaced by simple button group + conditional render for reliability
import { useToast } from "@/hooks/use-toast";
import { activateLogin } from "@/lib/activateLogin";
import { useAuth } from "@/contexts/AuthContext";
import { SignupSettingsCard } from "@/components/SignupSettingsCard";
import { LeaderLinePicker } from "@/components/LeaderLinePicker";
import { UserPlus, Shield, Wrench as WrenchIcon, HardHat, Pencil, Trash2, Loader2, KeyRound, RefreshCw, Users as UsersIcon, Check, Package, Hand, BadgeCheck, Tablet } from "lucide-react";
import { badgeRefFromEmail, isEmployeeAccount } from "@/lib/employeeAccounts";
import { LinkEmployeeRecord } from "@/components/workforce/LinkEmployeeRecord";
import { EmployeeLoginsWithRecords } from "@/components/workforce/EmployeeLoginsWithRecords";
import { EmployeeLoginsTable, type EmployeeLogin } from "@/components/users/EmployeeLoginsTable";
import { useQueryClient } from "@tanstack/react-query";
import { logAuditEvent } from "@/hooks/useAuditLogs";
import { checkPasswordSecurity, checkPasswordStrength, describePasswordError, generateStrongPassword } from "@/lib/passwordPolicy";
import type { Database } from "@/integrations/supabase/types";
import { can, isPermissionOverridden, ALL_ACTIONS, ACTIVE_ROLES, PREMIUM_ADMIN_TITLE } from "@/lib/permissions";
import { Link } from "react-router-dom";



type AppRole = Database["public"]["Enums"]["app_role"];
type Profile = Database["public"]["Tables"]["profiles"]["Row"] & { role?: AppRole };

interface Engineer {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  labor_rate?: number | null;
}

const roleLabels: Record<AppRole, string> = { admin: "Admin", manager: "Manager", supervisor: "Supervisor", quality_supervisor: "Supervisor QC", maintenance_manager: "Maintenance Manager", planner: "Planner", engineer: "Engineer", co_engineer: "Co-Engineer", operator: "Operator", viewer: "Viewer", warehouse: "Warehouse Admin", production_office_admin: "Production Office Admin", employee: "Employee", kiosk: "Kiosk tablet" };
const roleIcons: Record<AppRole, React.ComponentType<{ className?: string }>> = {
  admin: Shield,
  manager: Shield,
  supervisor: Shield,
  quality_supervisor: Shield,
  maintenance_manager: WrenchIcon,
  planner: WrenchIcon,
  engineer: WrenchIcon,
  co_engineer: WrenchIcon,
  operator: HardHat,
  viewer: Shield,
  warehouse: Package,
  production_office_admin: Shield,
  employee: Hand,
  kiosk: Tablet,
};

// The nine profiles a person is given today, in authority order. `supervisor`,
// `planner`, `viewer` and `co_engineer` were retired and are no longer offered here —
// an account still carrying one goes on rendering, it is simply not assignable again.
const adminRoleOptions: AppRole[] = [...ACTIVE_ROLES];
const managerCreateRoleOptions: AppRole[] = ["engineer"];
const managerEditRoleOptions: AppRole[] = ["engineer", "operator", "employee"];
const protectedStaffRoles: AppRole[] = ["admin", "manager", "supervisor", "quality_supervisor", "maintenance_manager", "planner", "production_office_admin"];

function roleBadgeClass(role?: AppRole) {
  if (role === "admin") return "border-destructive/30 bg-destructive/10 text-destructive-strong";
  if (role === "manager") return "border-primary/30 bg-primary/10 text-primary";
  if (role === "supervisor") return "border-warning/30 bg-warning/10 text-warning-strong";
  if (role === "maintenance_manager" || role === "planner") return "border-primary/30 bg-primary/10 text-primary";
  if (role === "engineer" || role === "co_engineer") return "border-primary/30 bg-primary/10 text-primary";
  return "border-muted-foreground/30 bg-muted text-muted-foreground";
}

function RolePermissionPreview({ selectedRole }: { selectedRole: AppRole }) {
  return (
    <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Permissions for {roleLabels[selectedRole]}</p>
        <Badge variant="outline" className={roleBadgeClass(selectedRole)}>{roleLabels[selectedRole]}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        This role inherits the standard permissions.{" "}
        <Link to="/dashboard/permissions" className="font-medium text-primary underline underline-offset-2">
          View full list
        </Link>
      </p>
    </div>
  );
}

function RolePermissionsSummary() {
  const total = ALL_ACTIONS.length;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Shield className="h-4 w-4" /> Role permissions
        </CardTitle>
        <Button asChild size="sm" variant="outline">
          <Link to="/dashboard/permissions">Open Permissions Matrix</Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {ACTIVE_ROLES.map((roleOption) => {
          const allowedCount = ALL_ACTIONS.filter((a) => can(roleOption, a)).length;
          const overrideCount = ALL_ACTIONS.filter((a) => isPermissionOverridden(roleOption, a)).length;
          return (
            <div
              key={roleOption}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3"
            >
              <Badge variant="outline" className={roleBadgeClass(roleOption)}>
                {roleLabels[roleOption]}
              </Badge>
              <div className="flex items-center gap-3 text-xs">
                <span className="text-muted-foreground">
                  <span className="font-medium text-foreground">{allowedCount}</span> / {total} allowed
                </span>
                {overrideCount > 0 && (
                  <Badge variant="secondary" className="text-2xs">
                    {overrideCount} override{overrideCount === 1 ? "" : "s"}
                  </Badge>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}


interface Leader {
  id: string;
  name: string;
  is_active: boolean;
  line: string | null;
  lines: string[] | null;
  created_at: string;
}


function InlineLaborRateCell({ engineer, onSaved }: { engineer: Engineer; onSaved: () => void }) {
  const [value, setValue] = useState(String(engineer.labor_rate ?? 0));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  const commit = async () => {
    const parsed = Number(value);
    if (Number.isNaN(parsed) || parsed < 0) {
      setValue(String(engineer.labor_rate ?? 0));
      return;
    }
    if (parsed === Number(engineer.labor_rate ?? 0)) return;
    setSaving(true);
    try {
      const res = await invokeFunction<{ success: boolean }>("update-engineer", {
        engineerId: engineer.id,
        laborRate: parsed,
      });
      if (res.error) throw new Error(res.error.message);
      if (!res.data?.success) throw new Error("Failed to save");
      qc.invalidateQueries({ queryKey: ["engineer_labor_rates"] });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      onSaved();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
      setValue(String(engineer.labor_rate ?? 0));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-1">
      <span className="text-muted-foreground text-xs">£</span>
      <Input
        type="number" inputMode="decimal"
        min="0"
        step="0.01"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setValue(String(engineer.labor_rate ?? 0));
        }}
        disabled={saving}
        className="h-8 w-24 text-right"
      />
      <span className="text-muted-foreground text-xs">/h</span>
      {saving && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
      {saved && <Check className="h-4 w-4 text-success-strong" />}
    </div>
  );
}


/**
 * `only="engineers"` is the Maintenance Manager's way in: /dashboard/engineers is gated
 * by `engineers.manage`, not `users.manage`, so it shows the Engineers (PIN) tab alone
 * and never asks for staff, employees or leaders it would not be allowed to read.
 */
export default function ManageUsers({ only }: { only?: "engineers" } = {}) {
  const engineersOnly = only === "engineers";
  const [users, setUsers] = useState<Profile[]>([]);
  const [activeTab, setActiveTab] = useState<"staff" | "employees" | "engineers" | "leaders">(engineersOnly ? "engineers" : "staff");
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState<AppRole>("operator");
  /**
   * Papéis que a base recusou nesta sessão.
   *
   * A lista oferecida é uma constante; o enum vive na base. Quando as duas discordam,
   * quem sabe é a base — e, sabido uma vez, não se volta a oferecer o que não guarda.
   */
  const [rolesRejectedByDb, setRolesRejectedByDb] = useState<AppRole[]>([]);
  const [shift, setShift] = useState<string>("none");
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const { user: currentUser, role: currentRole, isOwner } = useAuth();
  // Admin Premium = an admin account listed in app_owner (20261218220000). Everybody
  // signed in may read app_owner, so the list can label the premium accounts.
  const [premiumIds, setPremiumIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    supabase.from("app_owner").select("user_id").then(({ data }) => {
      setPremiumIds(new Set((data ?? []).map((r: { user_id: string }) => r.user_id)));
    });
  }, []);
  /** Only Admin Premium may change or delete ANOTHER admin (supabase/functions/_shared/premiumAdmin.ts). */
  const premiumBlockedTarget = (u: Profile) => !isOwner && u.role === "admin" && u.id !== currentUser?.id;
  /** Only Admin Premium may make someone an admin, so the option is not offered to anyone else. */
  const premiumRoleFilter = (options: AppRole[], keepAdmin = false) =>
    isOwner || keepAdmin ? options : options.filter((r) => r !== "admin");
  const offerable = (list: AppRole[]) => list.filter((r) => !rolesRejectedByDb.includes(r));
  const createRoleOptions = premiumRoleFilter(offerable(currentRole === "admin" ? adminRoleOptions : managerCreateRoleOptions));

  // Edit user state
  const [editUser, setEditUser] = useState<Profile | null>(null);
  // An admin editing their own account keeps "admin" in the list, so saving does not demote them.
  const editRoleOptions = premiumRoleFilter(offerable(currentRole === "admin" ? adminRoleOptions : managerEditRoleOptions), editUser?.role === "admin");
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<AppRole>("operator");
  const [editActive, setEditActive] = useState(true);
  const [editShift, setEditShift] = useState<string>("none");
  const [editEmail, setEditEmail] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editPasswordError, setEditPasswordError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const [editLoading, setEditLoading] = useState(false);

  // Delete state
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);

  // Engineers state
  const [engineers, setEngineers] = useState<Engineer[]>([]);
  const [engOpen, setEngOpen] = useState(false);
  const [engName, setEngName] = useState("");
  const [engPin, setEngPin] = useState("");
  const [engLoading, setEngLoading] = useState(false);
  const [editEng, setEditEng] = useState<Engineer | null>(null);
  const [editEngName, setEditEngName] = useState("");
  const [editEngPin, setEditEngPin] = useState("");
  const [editEngActive, setEditEngActive] = useState(true);
  const [editEngLoading, setEditEngLoading] = useState(false);
  const [deleteEngLoading, setDeleteEngLoading] = useState<string | null>(null);

  // Leaders state
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [ldOpen, setLdOpen] = useState(false);
  const [ldName, setLdName] = useState("");
  const [ldPin, setLdPin] = useState("");
  const [ldLines, setLdLines] = useState<string[]>([]);
  const [ldLoading, setLdLoading] = useState(false);
  const [editLd, setEditLd] = useState<Leader | null>(null);
  const [editLdName, setEditLdName] = useState("");
  const [editLdPin, setEditLdPin] = useState("");
  const [editLdActive, setEditLdActive] = useState(true);
  const [editLdLines, setEditLdLines] = useState<string[]>([]);
  const [editLdLoading, setEditLdLoading] = useState(false);
  const [deleteLdLoading, setDeleteLdLoading] = useState<string | null>(null);

  useEffect(() => {
    if (!createRoleOptions.includes(role)) {
      setRole(createRoleOptions[0] ?? "engineer");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRole]);

  /**
   * Leaders the factory records but this screen has never shown.
   *
   * `list_leaders` reads leader_pins, so somebody who leads sessions and has no PIN is
   * not missing from the list — they were never on it. Five of them have led real
   * shifts, and `leader_self_scorecard()` identifies a leader BY the PIN, so all any of
   * them ever sees at /dashboard/leader/scorecard is the keypad.
   */
  const [semPin, setSemPin] = useState<{ id: string; name: string; shift: string | null; sessions: number; last_session: string | null }[]>([]);

  const fetchLeadersWithoutPin = async () => {
    const { data, error } = await supabase.rpc("leaders_without_pin" as any);
    if (error) {
      // Not a toast: this panel is a courtesy, and a database that has not had
      // 20260914090000 applied yet should not put an error over the leader list.
      console.warn("[ManageUsers] leaders_without_pin unavailable", error.message);
      setSemPin([]);
      return;
    }
    setSemPin((data ?? []) as typeof semPin);
  };

  const fetchLeaders = async () => {
    if (!currentUser?.id || !currentRole) return;
    const { data, error } = await supabase.rpc("list_leaders" as any);
    if (error) {
      console.error("[ManageUsers] list_leaders failed", error);
      return;
    }
    setLeaders((data as Leader[]) ?? []);
  };

  /**
   * Lines come from the picker now, so they are already catalogue names. This is
   * only the last tidy: collapse whitespace and drop a repeat, case-insensitively,
   * keeping the casing that was picked first.
   *
   * What used to be here — normalizeLine/parseLines over a comma-separated text
   * field — was the bug. "Gel Packing" is a line name nobody can spell correctly
   * by guessing, because the catalogue calls that line "GEL Line", and the only
   * feedback was a P0001 toast after the save. A value that must match a
   * catalogue is picked, not typed.
   */
  const cleanLines = (raw: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const part of raw) {
      const norm = part.replace(/\s+/g, " ").trim();
      if (!norm) continue;
      const key = norm.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(norm);
    }
    return out;
  };

  const handleCreateLeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ldName.trim() || ldPin.length !== 4) return;
    const lines = cleanLines(ldLines);
    if (lines.length === 0) {
      toast({ title: "Lines required", description: "Pick at least one line from the list.", variant: "destructive" });
      return;
    }
    setLdLoading(true);
    try {
      const { error } = await supabase.rpc("create_leader" as any, { _name: ldName.trim(), _pin: ldPin, _lines: lines });
      if (error) throw error;
      toast({ title: "Leader created", description: `${ldName} · ${lines.join(", ")}` });
      setLdOpen(false);
      setLdName(""); setLdPin(""); setLdLines([]);
      fetchLeaders();
      fetchLeadersWithoutPin();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLdLoading(false);
    }
  };

  const openEditLeader = (l: Leader) => {
    setEditLd(l);
    setEditLdName(l.name);
    setEditLdPin("");
    setEditLdActive(l.is_active);
    setEditLdLines(l.lines && l.lines.length > 0 ? l.lines : (l.line ? [l.line] : []));
  };

  const handleEditLeader = async () => {
    if (!editLd) return;
    const lines = cleanLines(editLdLines);
    if (lines.length === 0) {
      toast({ title: "Lines required", description: "Pick at least one line from the list.", variant: "destructive" });
      return;
    }
    setEditLdLoading(true);
    try {
      const { error } = await supabase.rpc("update_leader" as any, {
        _id: editLd.id,
        _name: editLdName.trim() || null,
        _active: editLdActive,
        _pin: editLdPin.length === 4 ? editLdPin : null,
        _lines: lines,
      });
      if (error) throw error;
      toast({ title: "Leader updated", description: lines.join(", ") });
      setEditLd(null);
      fetchLeaders();
      fetchLeadersWithoutPin();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setEditLdLoading(false);
    }
  };


  const handleDeleteLeader = async (id: string) => {
    setDeleteLdLoading(id);
    try {
      const { error } = await supabase.rpc("delete_leader" as any, { _id: id });
      if (error) throw error;
      toast({ title: "Leader deleted" });
      fetchLeaders();
      fetchLeadersWithoutPin();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setDeleteLdLoading(null);
    }
  };

  const fetchUsers = async () => {
    // Select explicit columns — labor_rate is admin-only and fetched via RPC below

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, email, shift, active, last_seen_at, ui_preferences, created_at, updated_at");
    if (!profiles) return;
    const { data: roles } = await supabase.from("user_roles").select("*");
    const roleMap = new Map(roles?.map((r) => [r.user_id, r.role]));

    // Fetch labor_rate via admin-only SECURITY DEFINER RPC (admins only)
    let rateMap = new Map<string, number>();
    if (currentRole === "admin") {
      const { data: rates } = await supabase.rpc("list_profile_labor_rates");
      rateMap = new Map((rates ?? []).map((r: any) => [r.id, Number(r.labor_rate) || 0]));
    }

    // Managers should not see admin accounts in the list
    const filtered = currentRole === "manager"
      ? profiles.filter((p: any) => roleMap.get(p.id) !== "admin")
      : profiles;

    setUsers(
      filtered.map((p: any) => ({
        ...p,
        labor_rate: rateMap.get(p.id) ?? 0,
        role: roleMap.get(p.id),
      })) as Profile[]
    );
  };

  const fetchEngineers = async () => {
    if (!currentUser?.id || !currentRole) {
      return;
    }

    // Retry transient edge runtime errors (cold starts return 503 intermittently)

    let res = await invokeFunction<Engineer[]>("list-engineers");
    let attempts = 1;
    while (
      res.error &&
      attempts < 3 &&
      ((res.error as any)?.context?.code === "SUPABASE_EDGE_RUNTIME_ERROR" ||
        /temporarily unavailable|503/i.test((res.error as any)?.message ?? ""))
    ) {
      await new Promise((r) => setTimeout(r, 600 * attempts));
      res = await invokeFunction<Engineer[]>("list-engineers");
      attempts++;
    }

    if (res.error) {
      console.error("[ManageUsers] list-engineers failed:", res.error);
      toast({
        title: "Failed to load engineers",
        description: (res.error as any)?.message ?? "Try refreshing the page.",
        variant: "destructive",
        action: <ToastAction altText="Retry" onClick={fetchEngineers}>Retry</ToastAction>,
      });
      return;
    }
    setEngineers((res.data as Engineer[]) ?? []);
  };

  useEffect(() => {
    // Wait for both the session user AND the role to be resolved before
    // making any authenticated calls (avoids race where session is restoring
    // but role hasn't been fetched yet).
    if (!currentUser?.id || !currentRole) return;
    fetchEngineers();
    if (engineersOnly) return;
    fetchUsers();
    fetchLeaders();
    fetchLeadersWithoutPin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentRole]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const strength = await checkPasswordSecurity(password);
    if (!strength.ok) {
      setPasswordError(strength.reason ?? "Use a stronger password.");
      toast({ title: "Invalid password", description: strength.reason, variant: "destructive" });
      return;
    }
    setPasswordError(null);
    setLoading(true);
    try {
      const res = await Promise.race([
        invokeFunction("create-user", { email: email.trim().toLowerCase(), password, name: name.trim(), role, ...(shift !== "none" ? { shift } : {}) }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Request timed out after 15s. The server did not respond — check Edge Function logs for create-user.")), 15000)
        ),
      ]) as { error?: { message: string } | null; data?: { error?: string } | null };
      if (res.error) throw new Error(res.error.message);
      if (res.data?.error) throw new Error(res.data.error);
      toast({ title: "User created", description: `${name} has been added as ${roleLabels[role]}` });
      logAuditEvent("user_created", "user", undefined, { name: name.trim(), email: email.trim().toLowerCase(), role });
      setOpen(false);
      setEmail(""); setPassword(""); setPasswordError(null); setName(""); setRole(createRoleOptions[0] ?? "engineer"); setShift("none");
      await Promise.all([fetchUsers(), fetchEngineers()]);
    } catch (error: any) {
      // A base recusou o papel: dizer o que se passa e parar de o oferecer, em vez de
      // repetir a frase do Postgres numa caixa vermelha.
      const rejected = roleRejectedByDatabase(error);
      if (rejected) {
        setRolesRejectedByDb((prev) => (prev.includes(rejected as AppRole) ? prev : [...prev, rejected as AppRole]));
        const message = roleRejectedMessage(rejected);
        setPasswordError(message);
        toast({ title: "Role not available", description: message, variant: "destructive" });
        return;
      }
      const message = describePasswordError(error.message);
      setPasswordError(message);
      toast({ title: "Error", description: message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const openEditUser = (u: Profile) => {
    setEditUser(u);
    setEditName(u.name);
    setEditRole(u.role || "operator");
    // A pending user (no role yet) opens ready to approve: default the login to Active.
    setEditActive(u.role ? u.active : true);
    setEditEmail(u.email);
    setEditShift(u.shift ?? "none");
    setEditPassword("");
    setEditPasswordError(null);
  };

  const validatePassword = async (pwd: string): Promise<string | null> => {
    if (pwd.length > 128) return "Password must be at most 128 characters long.";
    const strength = await checkPasswordSecurity(pwd);
    return strength.ok ? null : strength.reason ?? "Use a stronger password.";
  };

  /**
   * Deixar entrar uma conta que nunca confirmou o endereço.
   *
   * Separado do Save de propósito: o Save pode estar a MUDAR o endereço, e confirmar
   * um endereço que o admin acabou de escrever sem o verificar é outra coisa. Isto usa
   * o endereço que a conta já tem. Ver `activateLogin` para porque é uma RPC e não a
   * edge function — esta funciona sem republicar nada.
   */
  const handleActivateLogin = async () => {
    if (!editUser) return;
    setActivating(true);
    const problem = await activateLogin(
      (fn, args) => (supabase.rpc as any)(fn, args),
      { id: editUser.id, email: editUser.email },
    );
    setActivating(false);
    if (problem) {
      toast({ title: "Could not activate", description: problem, variant: "destructive" });
      return;
    }
    logAuditEvent("user_login_activated", "user", editUser.id, { email: editUser.email });
    toast({ title: "Sign-in activated", description: `${editUser.name || editUser.email} can sign in now.` });
  };

  const handleEditUser = async () => {
    if (!editUser) return;

    const trimmedPassword = editPassword.trim();
    if (trimmedPassword) {
      const pwdError = await validatePassword(trimmedPassword);
      if (pwdError) {
        setEditPasswordError(pwdError);
        toast({ title: "Invalid password", description: pwdError, variant: "destructive" });
        return;
      }
    }
    setEditPasswordError(null);

    setEditLoading(true);
    try {
      // NOTE: role is assigned directly against user_roles (admin RLS) instead of
      // through the edge function — that keeps role changes working regardless of
      // the function's deployed role enum (fixes "Invalid enum value: quality_supervisor").
      const body: Record<string, unknown> = {
        userId: editUser.id,
        name: editName.trim(),
        active: editActive,
        shift: editShift === "none" ? null : editShift,
      };
      if (editEmail.trim() !== editUser.email) {
        body.email = editEmail.trim().toLowerCase();
      }
      if (trimmedPassword) {
        body.password = trimmedPassword;
      }
      const res = await invokeFunction("update-user", body);
      if (res.error) throw new Error(res.error.message);
      if (res.data?.error) throw new Error(res.data.error);
      if (editUser.role !== editRole) {
        await supabase.from("user_roles").delete().eq("user_id", editUser.id);
        const { error: roleErr } = await supabase.from("user_roles").insert({ user_id: editUser.id, role: editRole } as any);
        if (roleErr) throw roleErr;
        logAuditEvent("user_role_changed", "user", editUser.id, { name: editName.trim(), email: editEmail.trim(), old_role: editUser.role, new_role: editRole });
      }
      toast({ title: "User updated" });
      setEditUser(null);
      await Promise.all([fetchUsers(), fetchEngineers()]);
    } catch (error: any) {
      const message = describePasswordError(error.message);
      setEditPasswordError(message);
      toast({ title: "Error", description: message, variant: "destructive" });
    } finally {
      setEditLoading(false);
    }
  };

  const fillGeneratedUserPassword = async (target: "create" | "edit") => {
    const next = generateStrongPassword();
    if (target === "create") {
      setPassword(next);
      setPasswordError(null);
    } else {
      setEditPassword(next);
      setEditPasswordError(null);
    }
    try {
      await navigator.clipboard.writeText(next);
      toast({ title: "Strong password generated", description: "Copied to clipboard." });
    } catch {
      toast({ title: "Strong password generated", description: "Copy it before closing this dialog." });
    }
  };

  const handleDeleteUser = async (userId: string) => {
    setDeleteLoading(userId);
    const targetUser = users.find(u => u.id === userId);
    try {
      const res = await invokeFunction("delete-user", { userId });
      if (res.error) throw new Error(res.error.message);
      if (res.data?.error) throw new Error(res.data.error);
      logAuditEvent("user_deleted", "user", userId, { name: targetUser?.name, email: targetUser?.email });
      toast({ title: "User deleted" });
      await Promise.all([fetchUsers(), fetchEngineers()]);
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setDeleteLoading(null);
    }
  };

  // Engineer CRUD
  const handleCreateEngineer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!engName.trim() || engPin.length < 4) return;
    setEngLoading(true);
    try {
      const res = await invokeFunction<{ success: boolean; engineerId: string }>("create-engineer", {
        name: engName.trim(),
        pin: engPin,
      });
      if (res.error) throw new Error(res.error.message);
      if (!res.data?.success) throw new Error("Failed to create engineer");
      toast({ title: "Engineer created", description: `${engName} has been added` });
      setEngOpen(false);
      setEngName(""); setEngPin("");
      fetchEngineers();
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setEngLoading(false);
    }
  };

  const openEditEngineer = (eng: Engineer) => {
    setEditEng(eng);
    setEditEngName(eng.name);
    setEditEngPin("");
    setEditEngActive(eng.is_active);
  };

  const handleEditEngineer = async () => {
    if (!editEng) return;
    setEditEngLoading(true);
    try {
      const res = await invokeFunction<{ success: boolean }>("update-engineer", {
        engineerId: editEng.id,
        name: editEngName.trim(),
        active: editEngActive,
        pin: editEngPin.length >= 4 ? editEngPin : undefined,
      });
      if (res.error) throw new Error(res.error.message);
      if (!res.data?.success) throw new Error("Failed to update engineer");
      if (editEngPin.length >= 4) {
        logAuditEvent("pin_changed", "engineer", editEng.id, { engineer_name: editEngName.trim() });
        toast({ title: "PIN updated", description: `PIN updated for ${editEngName.trim()}` });
      } else {
        toast({ title: "Engineer updated" });
      }
      setEditEng(null);
      fetchEngineers();
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setEditEngLoading(false);
    }
  };

  const handleDeleteEngineer = async (engId: string) => {
    setDeleteEngLoading(engId);
    try {
      const res = await invokeFunction<{ success: boolean }>("delete-engineer", { engineerId: engId });
      if (res.error) throw new Error(res.error.message);
      if (!res.data?.success) throw new Error("Failed to delete engineer");
      toast({ title: "Engineer deleted" });
      fetchEngineers();
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setDeleteEngLoading(null);
    }
  };

  // Floor logins (the `employee` role, and anything made through the badge) have their
  // own tab, so the office list is not two hundred overtime accounts long.
  const staffUsers = users.filter((u) => !isEmployeeAccount(u));
  const employeeUsers = users.filter((u) => isEmployeeAccount(u));

  /** The delete control for one login, or nothing where this person may not delete it. */
  const renderDeleteButton = (user: Profile) => {
    const isCurrentUser = user.id === currentUser?.id;
    const managerBlockedTarget = (currentRole !== "admin" && !!user.role && protectedStaffRoles.includes(user.role)) || premiumBlockedTarget(user);
    if (isCurrentUser || managerBlockedTarget) return null;
    return (
      <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button size="icon" variant="ghost" aria-label="Delete this record" title="Delete" className="text-destructive-strong hover:text-destructive-strong">
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Delete user?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    This will permanently delete <strong>{user.name}</strong> ({user.email}). This action cannot be undone.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleDeleteUser(user.id)}
                                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  >
                                    {deleteLoading === user.id ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                                    Delete
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
    );
  };

  // Linking a login to its employee record writes `employees`, which only
  // workforce.manage may do; everybody else sees no column rather than a dead button.
  const canLinkRecords = !!currentRole && can(currentRole, "workforce.manage");
  // Reading `employees` is closed to everyone but workforce.view; the record columns, the
  // unified form and the "no record" wording only exist for a role that can see the table.
  const canSeeRecords = !engineersOnly && !!currentRole && can(currentRole, "workforce.view");
  const canEditRecords = !!currentRole && (can(currentRole, "workforce.manage") || can(currentRole, "employees.manage"));
  const renderUserTable = (title: string, list: Profile[], emptyText: string, withRecord = false) => (
        <Card>
          <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Login</TableHead>
                  {withRecord && <TableHead>Employee record</TableHead>}
                  <TableHead>Role</TableHead>
                  <TableHead>Shift</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((user) => {
                  const RoleIcon = user.role ? roleIcons[user.role] : Shield;
                  const badgeRef = badgeRefFromEmail(user.email);
                  const isCurrentUser = user.id === currentUser?.id;
                  const managerBlockedTarget = (currentRole !== "admin" && !!user.role && protectedStaffRoles.includes(user.role)) || premiumBlockedTarget(user);
                  const isPremium = premiumIds.has(user.id);
                  return (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">{user.name}</TableCell>
                      <TableCell>
                        {badgeRef
                          ? <span className="inline-flex items-center gap-1.5"><BadgeCheck className="h-4 w-4 text-muted-foreground" />Badge <span className="font-mono">{badgeRef}</span></span>
                          : user.email}
                      </TableCell>
                      {withRecord && (
                        <TableCell>
                          <LinkEmployeeRecord login={{ id: user.id, email: user.email, name: user.name }} />
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <RoleIcon className="h-4 w-4" />
                          <Badge variant="outline" className={isPremium ? "border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300" : roleBadgeClass(user.role)}>
                            {isPremium ? PREMIUM_ADMIN_TITLE : user.role ? roleLabels[user.role] : "No role"}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>{user.shift ?? "—"}</TableCell>
                      <TableCell>
                        <Badge variant={user.active ? "default" : "secondary"}>
                          {user.active ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {!user.role && !managerBlockedTarget && (
                            <Button size="sm" className="h-8 gap-1 bg-success text-success-foreground hover:bg-success/90" onClick={() => openEditUser(user)}>
                              <Check className="h-4 w-4" /> Approve
                            </Button>
                          )}
                          {!managerBlockedTarget && (
                            <Button size="icon" variant="ghost" onClick={() => openEditUser(user)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          )}
                          {renderDeleteButton(user)}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {list.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={withRecord ? 7 : 6} className="text-center text-muted-foreground py-8">{emptyText}</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
  );

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title={engineersOnly ? "Engineers (PIN)" : "User Management"}
          description={engineersOnly ? "Engineer identities for PIN-based actions" : "Users, Roles & Permissions"}
          icon={engineersOnly ? <KeyRound className="h-5 w-5" /> : <UsersIcon className="h-5 w-5" />}
        />

        <div className={engineersOnly ? "hidden" : "flex flex-wrap gap-2 border-b border-border pb-2"}>
          <Button
            type="button"
            variant={activeTab === "staff" ? "default" : "ghost"}
            onClick={() => setActiveTab("staff")}
            className="gap-2"
          >
            <UsersIcon className="h-4 w-4" /> Staff
          </Button>
          <Button
            type="button"
            variant={activeTab === "employees" ? "default" : "ghost"}
            onClick={() => setActiveTab("employees")}
            className="gap-2"
          >
            <Hand className="h-4 w-4" /> Employees
            <Badge variant="secondary" className="ml-0.5 h-5 px-1.5 text-xs">{employeeUsers.length}</Badge>
          </Button>
          <Button
            type="button"
            variant={activeTab === "engineers" ? "default" : "ghost"}
            onClick={() => setActiveTab("engineers")}
            className="gap-2"
          >
            <KeyRound className="h-4 w-4" /> Engineers (PIN)
          </Button>
          <Button
            type="button"
            variant={activeTab === "leaders" ? "default" : "ghost"}
            onClick={() => setActiveTab("leaders")}
            className="gap-2"
          >
            <KeyRound className="h-4 w-4" /> Leaders (PIN)
          </Button>
        </div>

        <div className={activeTab === "employees" ? "space-y-4" : "hidden"}>
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold">Employees</h2>
              <p className="text-muted-foreground">People on the floor who sign in with their badge or the invite link to see and answer overtime</p>
            </div>
            <Button onClick={() => { setRole("employee"); setOpen(true); }} disabled={!createRoleOptions.includes("employee")}>
              <UserPlus className="h-4 w-4 mr-2" />New Employee
            </Button>
          </div>
          {currentRole === "admin" && <SignupSettingsCard />}
          {(() => {
            const logins: EmployeeLogin[] = employeeUsers.map((u) => ({ id: u.id, name: u.name, email: u.email, active: u.active }));
            const emptyText = "No employee logins yet. Share the invite link above, or add one with New Employee.";
            const openLogin = (login: EmployeeLogin) => { const u = users.find((x) => x.id === login.id); if (u) openEditUser(u); };
            const rowExtras = (login: EmployeeLogin) => {
              const u = users.find((x) => x.id === login.id);
              if (!u) return null;
              const blocked = (currentRole !== "admin" && !!u.role && protectedStaffRoles.includes(u.role)) || premiumBlockedTarget(u);
              return (
                <>
                  {!u.role && !blocked && (
                    <Button size="sm" className="h-8 gap-1 bg-success text-success-foreground hover:bg-success/90" onClick={() => openEditUser(u)}>
                      <Check className="h-4 w-4" /> Approve
                    </Button>
                  )}
                  {renderDeleteButton(u)}
                </>
              );
            };
            return canSeeRecords ? (
              <EmployeeLoginsWithRecords
                logins={logins}
                canLinkRecords={canLinkRecords}
                canEditRecords={canEditRecords}
                emptyText={emptyText}
                rowExtras={rowExtras}
                onEditLogin={openLogin}
                accountSection={(userId, leave) => {
                  const recordLogin = userId ? users.find((x) => x.id === userId) ?? null : null;
                  if (!recordLogin) return <p className="text-xs text-muted-foreground">No app sign-in is linked to this record.</p>;
                  const mayManage = (currentRole === "admin" || !(recordLogin.role && protectedStaffRoles.includes(recordLogin.role))) && !premiumBlockedTarget(recordLogin);
                  const badge = badgeRefFromEmail(recordLogin.email);
                  return (
                    <div className="space-y-2">
                      <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-xs">
                        <dt className="text-muted-foreground">Sign-in</dt>
                        <dd>{badge ? `Badge ${badge}` : recordLogin.email}</dd>
                        <dt className="text-muted-foreground">Role</dt>
                        <dd>{recordLogin.role ? roleLabels[recordLogin.role] : "No role"}</dd>
                        <dt className="text-muted-foreground">Status</dt>
                        <dd>{recordLogin.active ? "Active" : "Inactive"}</dd>
                      </dl>
                      {mayManage ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => leave(() => openEditUser(recordLogin))}>
                          Manage sign-in…
                        </Button>
                      ) : (
                        <p className="text-2xs text-muted-foreground">You do not have permission to change this sign-in.</p>
                      )}
                      <p className="text-2xs text-muted-foreground">Passwords are never shown. Resetting one is done in Manage sign-in.</p>
                    </div>
                  );
                }}
              />
            ) : (
              <EmployeeLoginsTable
                logins={logins}
                employees={null}
                canLinkRecords={false}
                canOpenRecords={false}
                emptyText={emptyText}
                rowExtras={rowExtras}
                onEdit={(login) => openLogin(login)}
              />
            );
          })()}
        </div>

        <div className={activeTab === "staff" ? "space-y-4" : "hidden"}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold">Staff Members</h2>
            <p className="text-muted-foreground">Admins, managers, engineers and operators — the office and line logins. Employees have their own tab.</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><UserPlus className="h-4 w-4 mr-2" />New User</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create New User</DialogTitle></DialogHeader>
              <form onSubmit={handleCreateUser} className="space-y-4" autoComplete="off">
                <div className="space-y-2"><Label>Full Name <span className="text-destructive-strong">*</span></Label><Input value={name} onChange={(e) => setName(e.target.value)} required /></div>
                <div className="space-y-2"><Label>Email <span className="text-destructive-strong">*</span></Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
                <div className="space-y-2">
                  <Label>Password <span className="text-destructive-strong">*</span></Label>
                  <Button type="button" variant="outline" size="sm" className="w-full justify-start" onClick={() => fillGeneratedUserPassword("create")}>
                    <KeyRound className="h-4 w-4 mr-2" />Generate strong password
                  </Button>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setPasswordError(null);
                    }}
                    minLength={8}
                    required
                    aria-invalid={!!passwordError}
                  />
                  {passwordError && <p className="text-xs text-destructive-strong">{passwordError}</p>}
                </div>
                <div className="space-y-2">
                  <Label>Role <span className="text-destructive-strong">*</span></Label>
                   <Select value={role} onValueChange={(v) => setRole(v as AppRole)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {createRoleOptions.map((roleOption) => (
                        <SelectItem key={roleOption} value={roleOption}>{roleLabels[roleOption]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                   <RolePermissionPreview selectedRole={role} />
                 </div>
                 <div className="space-y-2">
                   <Label>Shift</Label>
                   <Select value={shift} onValueChange={setShift}>
                     <SelectTrigger><SelectValue /></SelectTrigger>
                     <SelectContent>
                       <SelectItem value="none">No fixed shift</SelectItem>
                       <SelectItem value="Day">Day</SelectItem>
                       <SelectItem value="Night">Night</SelectItem>
                     </SelectContent>
                   </Select>
                 </div>
                 <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Creating..." : "Create User"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {currentRole === "admin" && <RolePermissionsSummary />}

        {renderUserTable("Staff Members", staffUsers, "No users found")}
          </div>

        <div className={activeTab === "engineers" ? "space-y-4" : "hidden"}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold">Engineers (PIN Identity)</h2>
            <p className="text-muted-foreground">Manage engineer identities for PIN-based actions</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={fetchEngineers} aria-label="Refresh engineers">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Dialog open={engOpen} onOpenChange={setEngOpen}>
              <DialogTrigger asChild>
                <Button><KeyRound className="h-4 w-4 mr-2" />New Engineer</Button>
              </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create Engineer Identity</DialogTitle></DialogHeader>
              <form onSubmit={handleCreateEngineer} className="space-y-4" autoComplete="off">
                <div className="space-y-2"><Label>Engineer Name <span className="text-destructive-strong">*</span></Label><Input value={engName} onChange={(e) => setEngName(e.target.value)} required /></div>
                <div className="space-y-2">
                  <Label>PIN (4 digits) <span className="text-destructive-strong">*</span></Label>
                  <Input type="password" value={engPin} onChange={(e) => setEngPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="e.g. 1234" minLength={4} maxLength={4} required />
                </div>
                <Button type="submit" className="w-full" disabled={engLoading || engPin.length < 4}>
                  {engLoading ? "Creating..." : "Create Engineer"}
                </Button>
              </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Card>
          <CardHeader><CardTitle>All Engineers</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                  
                  <TableHead>Created</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {engineers.map((eng) => (
                  <TableRow key={eng.id}>
                    <TableCell className="font-medium">{eng.name}</TableCell>
                    <TableCell>
                      <Badge variant={eng.is_active ? "default" : "secondary"}>
                        {eng.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    
                    <TableCell className="text-muted-foreground">{new Date(eng.created_at).toLocaleDateString()}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button size="icon" variant="ghost" onClick={() => openEditEngineer(eng)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label="Delete this record" title="Delete" className="text-destructive-strong hover:text-destructive-strong">
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete engineer?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will permanently delete <strong>{eng.name}</strong>. This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => handleDeleteEngineer(eng.id)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                {deleteEngLoading === eng.id ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {engineers.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground py-8">No engineers configured. Add engineers to enable PIN-based actions.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
          </div>

        <div className={activeTab === "leaders" ? "space-y-4" : "hidden"}>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold">Leaders (PIN Identity)</h2>
              <p className="text-muted-foreground">Line Leaders authorized to unlock target displays via PIN</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => { fetchLeaders(); fetchLeadersWithoutPin(); }} aria-label="Refresh leaders">
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Dialog open={ldOpen} onOpenChange={setLdOpen}>
                <DialogTrigger asChild>
                  <Button><KeyRound className="h-4 w-4 mr-2" />New Leader</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Create Leader Identity</DialogTitle></DialogHeader>
                  <form onSubmit={handleCreateLeader} className="space-y-4" autoComplete="off">
                    <div className="space-y-2"><Label>Leader Name <span className="text-destructive-strong">*</span></Label><Input value={ldName} onChange={(e) => setLdName(e.target.value)} required /></div>
                    <div className="space-y-2">
                      <Label htmlFor="ld-lines">Lines <span className="text-destructive-strong">*</span></Label>
                      <LeaderLinePicker id="ld-lines" value={ldLines} onChange={setLdLines} />
                      <p className="text-xs text-muted-foreground">Leader will unlock Target for any of these lines. Only lines in the catalogue can be picked — if the area you want is not here, add it under Lines first.</p>
                    </div>

                    <div className="space-y-2">
                      <Label>PIN (4 digits) <span className="text-destructive-strong">*</span></Label>
                      <Input type="password" value={ldPin} onChange={(e) => setLdPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="e.g. 1234" minLength={4} maxLength={4} required />
                    </div>
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={ldLoading || ldPin.length < 4 || ldLines.length === 0}
                      /* Says why it is disabled. A dead button with no reason is the
                         same dead end as the toast this change removed. */
                      title={ldLines.length === 0 ? "Pick at least one line" : ldPin.length < 4 ? "Enter the 4-digit PIN" : undefined}
                    >
                      {ldLoading ? "Creating..." : "Create Leader"}
                    </Button>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          {semPin.length > 0 && (
            <Card className="border-warning/50 bg-warning/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <KeyRound className="h-4 w-4" />
                  {semPin.length} leader{semPin.length === 1 ? "" : "s"} without a PIN
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  The factory records these people as line leaders, but they have no PIN — so
                  the leader scorecard only ever shows them the keypad. Create an identity for
                  anyone here who should be able to see their own card.
                </p>
              </CardHeader>
              <CardContent className="pt-0">
                <ul className="divide-y">
                  {semPin.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-medium">{l.name}</span>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {l.shift ?? "—"} ·{" "}
                        {l.sessions > 0
                          ? `${l.sessions} session${l.sessions === 1 ? "" : "s"}, last ${l.last_session}`
                          : "no sessions recorded"}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>All Leaders</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Lines</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leaders.map((ld) => (
                    <TableRow key={ld.id}>
                      <TableCell className="font-medium">{ld.name}</TableCell>
                      <TableCell className="text-muted-foreground">{(ld.lines && ld.lines.length > 0 ? ld.lines.join(", ") : (ld.line || "—"))}</TableCell>

                      <TableCell>
                        <Badge variant={ld.is_active ? "default" : "secondary"}>
                          {ld.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{new Date(ld.created_at).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button size="icon" variant="ghost" onClick={() => openEditLeader(ld)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="icon" variant="ghost" aria-label="Delete this record" title="Delete" className="text-destructive-strong hover:text-destructive-strong">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete leader?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will permanently delete <strong>{ld.name}</strong>. This action cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteLeader(ld.id)}
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                >
                                  {deleteLdLoading === ld.id ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                                  Delete
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {leaders.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground py-8">No leaders configured.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        {/* Edit Leader Dialog */}
        <Dialog open={!!editLd} onOpenChange={(open) => !open && setEditLd(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Edit Leader</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>Leader Name</Label><Input value={editLdName} onChange={(e) => setEditLdName(e.target.value)} /></div>
              <div className="space-y-2">
                <Label htmlFor="edit-ld-lines">Lines <span className="text-destructive-strong">*</span></Label>
                <LeaderLinePicker id="edit-ld-lines" value={editLdLines} onChange={setEditLdLines} />
                <p className="text-xs text-muted-foreground">Leader will unlock Target for any of these lines. Only lines in the catalogue can be picked — if the area you want is not here, add it under Lines first.</p>
              </div>

              <div className="space-y-2">
                <Label>New PIN (4 digits)</Label>
                <Input type="password" value={editLdPin} onChange={(e) => setEditLdPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Leave blank to keep current" minLength={4} maxLength={4} />
              </div>
              <div className="flex items-center justify-between">
                <Label>Active</Label>
                <Switch checked={editLdActive} onCheckedChange={setEditLdActive} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditLd(null)}>Cancel</Button>
              <Button
                onClick={handleEditLeader}
                disabled={editLdLoading || editLdLines.length === 0}
                title={editLdLines.length === 0 ? "Pick at least one line" : undefined}
              >
                {editLdLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>


        {/* Edit User Dialog */}
        <Dialog open={!!editUser} onOpenChange={(open) => !open && setEditUser(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Edit User</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>Full Name</Label><Input value={editName} onChange={(e) => setEditName(e.target.value)} /></div>
              <div className="space-y-2"><Label>Email</Label><Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} /></div>
              <div className="space-y-2">
                <Label>New Password</Label>
                <Button type="button" variant="outline" size="sm" className="w-full justify-start" onClick={() => fillGeneratedUserPassword("edit")}>
                  <KeyRound className="h-4 w-4 mr-2" />Generate strong password
                </Button>
                <Input
                  type="password"
                  value={editPassword}
                  onChange={(e) => {
                    setEditPassword(e.target.value);
                    setEditPasswordError(null);
                  }}
                  placeholder="Leave blank to keep current"
                  minLength={8}
                  maxLength={128}
                  aria-invalid={!!editPasswordError}
                />
                {editPasswordError && <p className="text-xs text-destructive-strong">{editPasswordError}</p>}
              </div>
              <div className="space-y-2">
                <Label>Role</Label>
                <Select value={editRole} onValueChange={(v) => setEditRole(v as AppRole)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {editRoleOptions.map((roleOption) => (
                      <SelectItem key={roleOption} value={roleOption}>{roleLabels[roleOption]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <RolePermissionPreview selectedRole={editRole} />
              </div>
              <div className="space-y-2">
                <Label>Shift</Label>
                <Select value={editShift} onValueChange={setEditShift}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No fixed shift</SelectItem>
                    <SelectItem value="Day">Day</SelectItem>
                    <SelectItem value="Night">Night</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between">
                <Label>Active</Label>
                <Switch checked={editActive} onCheckedChange={setEditActive} />
              </div>
              {/* "Active" é o nosso interruptor, na tabela profiles. Uma conta pode
                  estar Active e na mesma ser recusada à entrada, porque quem recusa é
                  o GoTrue, por causa do endereço nunca confirmado. São dois estados
                  diferentes e estavam a ser confundidos, por isso este está à parte e
                  diz o que faz. */}
              <div className="space-y-2 rounded-lg border border-dashed p-3">
                <Label className="text-sm">Sign-in blocked by email confirmation?</Label>
                <p className="text-xs text-muted-foreground">
                  If this person is told <b>“This account is not active yet”</b> at sign-in, their
                  address was never confirmed — no confirmation email reaches a badge account. This
                  confirms it for them. Their password does not change.
                </p>
                <Button type="button" variant="outline" size="sm" disabled={activating || !editUser?.email}
                  onClick={handleActivateLogin}>
                  {activating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Activate sign-in
                </Button>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditUser(null)}>Cancel</Button>
              <Button onClick={handleEditUser} disabled={editLoading}>
                {editLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit Engineer Dialog */}
        <Dialog open={!!editEng} onOpenChange={(open) => !open && setEditEng(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Edit Engineer</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>Engineer Name</Label><Input value={editEngName} onChange={(e) => setEditEngName(e.target.value)} /></div>
              <div className="space-y-2">
                <Label>New PIN (4 digits)</Label>
                <Input type="password" value={editEngPin} onChange={(e) => setEditEngPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Leave blank to keep current" minLength={4} maxLength={4} />
              </div>
              <div className="flex items-center justify-between">
                <Label>Active</Label>
                <Switch checked={editEngActive} onCheckedChange={setEditEngActive} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditEng(null)}>Cancel</Button>
              <Button onClick={handleEditEngineer} disabled={editEngLoading}>
                {editEngLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
