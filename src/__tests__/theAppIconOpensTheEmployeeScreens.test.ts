import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Long-press on the installed app's icon (Android, desktop) offers the employee's three
 * screens straight away: the closest a web app gets to widgets without an app store.
 * Each shortcut must open a route the app really has, inside the manifest's scope.
 */
const root = resolve(__dirname, "../..");
const manifest = JSON.parse(readFileSync(resolve(root, "public/site.webmanifest"), "utf8"));
const app = readFileSync(resolve(root, "src/App.tsx"), "utf8");

describe("app icon shortcuts", () => {
  it("offers My Overtime, My Badge and My Attendance", () => {
    expect(manifest.shortcuts.map((s: { name: string }) => s.name)).toEqual(["My Overtime", "My Badge", "My Attendance"]);
  });
  it("every shortcut opens a route the app has, inside the scope, with an icon that exists", () => {
    for (const s of manifest.shortcuts as { url: string; icons: { src: string }[] }[]) {
      expect(s.url.startsWith(manifest.scope)).toBe(true);
      expect(app).toContain(`path="${s.url}"`);
      for (const i of s.icons) expect(() => readFileSync(resolve(root, "public", i.src.slice(1)))).not.toThrow();
    }
  });
});
