import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { worksOn } from "@/hooks/useWorkforce";

const migration = readFileSync(
  resolve(process.cwd(), "drizzle/migrations/0008_karoline_three_day_weekend_rota.sql"),
  "utf8",
);

const karolineDays = [5, 6, 7];
const on = (iso: string) => worksOn(karolineDays, new Date(`${iso}T12:00:00`));

describe("Karoline's three-day Weekend rota", () => {
  it("treats Friday 4 December, Saturday and Sunday 6 December as rostered days", () => {
    expect(on("2026-12-04")).toBe(true);
    expect(on("2026-12-05")).toBe(true);
    expect(on("2026-12-06")).toBe(true);
  });

  it("does not silently give her the four-day crew's Monday", () => {
    expect(on("2026-12-07")).toBe(false);
  });

  it("applies her exact employee reference and rota from 4 December", () => {
    expect(migration).toContain("employee_ref = 'E081'");
    expect(migration).toContain("ARRAY[5,6,7]::smallint[]");
    expect(migration).toContain("DATE '2026-12-04'");
    expect(migration).toContain("'Three-day Weekend rota: Friday, Saturday and Sunday'");
  });

  it("reclassifies Sunday's Day row as assigned, without touching booked overtime", () => {
    expect(migration).toContain("a.shift = 'Day'");
    expect(migration).toContain("THEN 'assigned'");
    expect(migration).toContain("a.overtime_request_id IS NULL");
  });
});
