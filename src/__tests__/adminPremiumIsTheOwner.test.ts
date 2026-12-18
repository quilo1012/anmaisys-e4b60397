import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { PREMIUM_ONLY_ACTIONS, can, roleHolds, setIsOwner, ACTIVE_ROLES } from "@/lib/permissions";
import { needsPremium } from "../../supabase/functions/_shared/premiumAdmin";

/**
 * Admin Premium (18/12/2026) is an admin account in app_owner. These guard the three
 * places that decide it: the matrix, has_action in SQL, and the user functions.
 */

describe("premium-only actions", () => {
  it("no role holds them, admin included, whatever the matrix says", () => {
    setIsOwner(false);
    for (const a of PREMIUM_ONLY_ACTIONS) {
      for (const r of ACTIVE_ROLES) {
        expect(roleHolds(r, a), `${r}:${a}`).toBe(false);
        expect(can(r, a), `${r}:${a}`).toBe(false);
      }
    }
  });

  it("the Admin Premium session holds them", () => {
    setIsOwner(true);
    for (const a of PREMIUM_ONLY_ACTIONS) expect(can("admin", a)).toBe(true);
    setIsOwner(false);
  });

  it("has_action in SQL names the same list", () => {
    const dir = resolve(__dirname, "../../supabase/migrations");
    const sql = readFileSync(resolve(dir, readdirSync(dir).find((f) => f.includes("admin_premium_is_the_owner"))!), "utf8");
    for (const a of PREMIUM_ONLY_ACTIONS) expect(sql).toContain(`'${a}'`);
  });
});

describe("who may touch an admin account", () => {
  const me = "me";
  it("making someone an admin needs premium", () => {
    expect(needsPremium({ callerId: me, targetId: null, targetRole: null, newRole: "admin" })).toBe(true);
    expect(needsPremium({ callerId: me, targetId: "x", targetRole: "manager", newRole: "admin" })).toBe(true);
  });
  it("changing or deleting another admin needs premium", () => {
    expect(needsPremium({ callerId: me, targetId: "x", targetRole: "admin" })).toBe(true);
    expect(needsPremium({ callerId: me, targetId: "x", targetRole: "admin", newRole: "manager" })).toBe(true);
  });
  it("an admin may still edit their own account and anyone below admin", () => {
    expect(needsPremium({ callerId: me, targetId: me, targetRole: "admin", newRole: "admin" })).toBe(false);
    expect(needsPremium({ callerId: me, targetId: "x", targetRole: "engineer", newRole: "manager" })).toBe(false);
  });
});
