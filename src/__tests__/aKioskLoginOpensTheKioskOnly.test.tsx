import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ACTIVE_ROLES, ALL_ACTIONS, KIOSK_CEILING, can, dashboardPathFor, roleMayHold, roleTitle, setPermissionOverrides } from "@/lib/permissions";

/**
 * The break-kiosk tablets (BLOCO 179–180) sign in with a `kiosk` login of their own, so
 * nobody walking past the reception or the floor can open the rest of the system from
 * them. It holds the kiosk and nothing else — in the app, on the server, and whatever
 * the Permissions screen says — and every other address sends it back to the kiosk.
 */
describe("a kiosk login", () => {
  afterEach(() => setPermissionOverrides({}));

  it("holds the kiosk and nothing else", () => {
    expect(ALL_ACTIONS.filter((a) => can("kiosk", a))).toEqual(["breaks.kiosk"]);
    expect(KIOSK_CEILING).toEqual(["breaks.kiosk"]);
  });

  it("gets nothing more from a grant on the Permissions screen", () => {
    setPermissionOverrides({ "kiosk:breaks.view": true, "kiosk:users.manage": true, "kiosk:production.view": true });
    expect(can("kiosk", "breaks.view")).toBe(false);
    expect(can("kiosk", "users.manage")).toBe(false);
    expect(can("kiosk", "production.view")).toBe(false);
    expect(roleMayHold("kiosk", "breaks.view")).toBe(false);
  });

  it("lands on the kiosk, and is a role an admin can give", () => {
    expect(dashboardPathFor("kiosk")).toBe("/kiosk/breaks");
    expect(ACTIVE_ROLES).toContain("kiosk");
    expect(roleTitle.kiosk).toBe("Kiosk tablet");
  });
});

describe("the server holds the same line", () => {
  const root = resolve(__dirname, "../..");
  const read = (p: string) => readFileSync(resolve(root, p), "utf8");
  const code = (sql: string) => sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join("\n");
  const addValue = code(read("supabase/migrations/20261219090000_a_kiosk_login.sql"));
  const ceiling = code(read("supabase/migrations/20261219090100_a_kiosk_login_holds_the_kiosk_only.sql"));

  it("adds the role alone, because a new enum value cannot be used in the same run", () => {
    expect(addValue).toBe("alter type public.app_role add value if not exists 'kiosk';");
  });

  it("caps has_action at breaks.kiosk for a kiosk login, before any override is read", () => {
    expect(ceiling).toMatch(/when ur\.role = 'kiosk'::app_role and _action <> 'breaks\.kiosk'\s+then false\s+else coalesce\(o\.allowed/);
  });

  it("keeps the employee ceiling and the owner's reserved actions as they were", () => {
    expect(ceiling).toMatch(/when ur\.role = 'employee'::app_role\s+and _action <> all \(array\['overtime\.respond', 'attendance\.view_own'\]\)/);
    expect(ceiling).toMatch(/'permissions\.manage', 'audit\.view',\s+'system\.clear', 'system\.settings', 'system\.diagnostics'/);
  });

  it("lets a kiosk login punch at the kiosk", () => {
    expect(ceiling).toMatch(/can_punch_kiosk[\s\S]*array\['admin','manager','production_office_admin','operator','kiosk'\]/);
  });

  it("only an admin may create or assign a kiosk login", () => {
    for (const f of ["supabase/functions/create-user/index.ts", "supabase/functions/update-user/index.ts"]) {
      const src = read(f);
      expect(src).toMatch(/role: z\.enum\(\[[^\]]*"kiosk"\]/);
      expect(src).toMatch(/role === "kiosk"\) && !isAdmin\)/);
    }
  });
});

const authState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => authState.current }));
const { ProtectedRoute } = await import("@/components/ProtectedRoute");

describe("the route guard", () => {
  const signedIn = (role: string) => ({
    session: { user: { id: "u1" } }, role, isOwner: false, profile: { id: "u1", active: true },
    loading: false, authError: null, silentReLoginInFlight: false, reconnecting: false, retryAuth: vi.fn(), signOut: vi.fn(),
  });
  const renderAt = (path: string, role: string) => {
    authState.current = signedIn(role);
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/kiosk/breaks" element={<ProtectedRoute requiredAction="breaks.kiosk"><div>THE KIOSK</div></ProtectedRoute>} />
          <Route path="/dashboard/*" element={<ProtectedRoute requiredAction="users.manage"><div>USERS</div></ProtectedRoute>} />
          <Route path="/dashboard/my-overtime" element={<ProtectedRoute requiredAction="overtime.respond"><div>MY OVERTIME</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>,
    );
  };

  it("sends a kiosk login back to the kiosk from any other address", () => {
    renderAt("/dashboard/users", "kiosk");
    expect(screen.getByText("THE KIOSK")).toBeInTheDocument();
    expect(screen.queryByText("USERS")).toBeNull();
    expect(screen.queryByText(/Access Denied/i)).toBeNull();
  });

  it("opens the kiosk for a kiosk login", () => {
    renderAt("/kiosk/breaks", "kiosk");
    expect(screen.getByText("THE KIOSK")).toBeInTheDocument();
  });

  it("leaves every other role where it was", () => {
    renderAt("/dashboard/my-overtime", "employee");
    expect(screen.getByText("MY OVERTIME")).toBeInTheDocument();
  });
});
