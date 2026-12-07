/**
 * Production Control's table carried two things the factory does not use.
 *
 * The padlock in the ACTIONS column: it sat on every row — including the empty
 * placeholder row a session with no SKU still gets — and nothing on this screen
 * needs to lock a shift.
 *
 * The "Team / on the line" column: an editable headcount cell, written once per
 * shift, that nobody fills in here.
 *
 * Both were taken out of the UI on 07/12/2026. The `locked` and `staff_actual`
 * columns are still in the database, still read by the screens that use them, and
 * the lock is still set from the production planner — only this screen stopped
 * showing them.
 *
 * The page cannot be rendered here without a live session, so this reads the
 * screen's source. It is a regression guard, not a behaviour test: it fails the
 * moment either control comes back.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(
  resolve(__dirname, "../../src/pages/dashboard/ShiftHistoryPage.tsx"),
  "utf8",
);

describe("Production Control screen — no padlock, no Team column", () => {
  it("renders no lock or unlock control", () => {
    expect(src).not.toMatch(/<Lock\b|<Unlock\b/);
    expect(src).not.toMatch(/lockMut/);
    expect(src).not.toMatch(/from "lucide-react"[^\n]*\bLock\b/);
  });

  it("keeps the delete button it still needs", () => {
    // The red trash button was asked for by name — it must not go the same way.
    expect(src).toMatch(/<Trash2\b/);
    expect(src).toMatch(/Delete this SKU row/);
  });

  it("has no Team column in any view of the table", () => {
    expect(src).not.toMatch(/Team/);
    // the headcount input the column carried
    expect(src).not.toMatch(/field="staff_actual"/);
    // the print sheet's column ruler
    expect(src).not.toMatch(/key: "team"/);
  });

  it("still holds the session's lock state for the fields that depend on it", () => {
    // Removing the button must not silently open a locked shift for editing.
    expect(src).toMatch(/disabled=\{s\.locked && !isAdmin\}/);
    expect(src).toMatch(/\.select\("[^"]*\blocked\b/);
  });
});
