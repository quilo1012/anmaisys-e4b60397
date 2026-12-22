import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EMPLOYEE_FEATURES } from "./employeeFeatures";
import { navItems, navItemShows } from "@/components/DashboardLayout";

/** My Badge is back on the employee login, with no mention of breaks (20/12/2026). */
describe("My Badge on the employee login", () => {
  it("is switched on", () => {
    expect(EMPLOYEE_FEATURES.breakBadge).toBe(true);
  });
  it("has a menu row called My Badge, with no break in its name", () => {
    const rows = navItems.filter((i) => navItemShows(i, "employee", "mobile"));
    const row = rows.find((i) => i.url === "/dashboard/my-break-badge");
    expect(row?.title).toBe("My Badge");
    expect(row?.title).not.toMatch(/break/i);
  });
  it("keeps its route behind the gate, so false hides it again", () => {
    const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
    expect(app).toContain('<EmployeeFeatureGate feature="breakBadge"><MyBreakBadgePage /></EmployeeFeatureGate>');
    expect(app).toMatch(/if \(role === "employee" && !employeeFeatureOn\(feature\)\) return <Navigate/);
  });
});

/** My Breaks is hidden on the employee login while the break system is tested (20/12/2026). */
describe("My Breaks on the employee login", () => {
  it("is switched off", () => {
    expect(EMPLOYEE_FEATURES.myBreaks).toBe(false);
  });
  it("has no menu row for the employee on any device", () => {
    for (const device of ["desktop", "tablet", "mobile"] as const) {
      const rows = navItems.filter((i) => navItemShows(i, "employee", device)).map((i) => i.url);
      expect(rows, device).not.toContain("/dashboard/my-breaks");
    }
  });
  it("keeps its route and page, behind the same gate", () => {
    const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
    expect(app).toContain('path="/dashboard/my-breaks"');
    expect(app).toContain('<EmployeeFeatureGate feature="myBreaks"><MyBreaksPage /></EmployeeFeatureGate>');
  });
});

/** Ask for leave is built but hidden on the employee login (owner, 22/12/2026). */
describe("Ask for leave on the employee login", () => {
  it("is switched off", () => {
    expect(EMPLOYEE_FEATURES.askForLeave).toBe(false);
  });
  it("keeps the card on the home screen behind the switch, so true brings it back", () => {
    const home = readFileSync(resolve(__dirname, "../pages/dashboard/EmployeeHomePage.tsx"), "utf8");
    expect(home).toContain('{linked && employeeFeatureOn("askForLeave") && <MyLeaveSection />}');
    expect(home.match(/<MyLeaveSection \/>/g)).toHaveLength(1);
  });
});
