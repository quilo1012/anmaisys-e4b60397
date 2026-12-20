import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EMPLOYEE_FEATURES } from "./employeeFeatures";
import { navItems, navItemShows } from "@/components/DashboardLayout";

/** My Break Badge is hidden on the employee login, not removed (20/12/2026). */
describe("My Break Badge on the employee login", () => {
  it("is switched off", () => {
    expect(EMPLOYEE_FEATURES.breakBadge).toBe(false);
  });
  it("has no menu row for the employee", () => {
    const rows = navItems.filter((i) => navItemShows(i, "employee", "mobile")).map((i) => i.url);
    expect(rows).not.toContain("/dashboard/my-break-badge");
    expect(rows).toContain("/dashboard/my-overtime");
  });
  it("keeps its route and page, behind a gate that only turns the employee away", () => {
    const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
    expect(app).toContain('path="/dashboard/my-break-badge"');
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
