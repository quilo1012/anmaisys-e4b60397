import { describe, expect, it } from "vitest";
import { codesForEveryone, peopleWithoutACode } from "./bulkBadgeCodes";
import { isBadgeCode } from "./breakBadge";

const people = [
  { id: "a", full_name: "Zoe Lima" },
  { id: "b", full_name: "Ana Silva" },
  { id: "c", full_name: "Joao Roberto" },
  { id: "d", full_name: "Operator Demo" },
];
const fobs = [
  { employee_id: "d", fob_number: "2905548547", active: true },
  { employee_id: "c", fob_number: "1111111111", active: false },
];

describe("a code for everybody who has none", () => {
  it("leaves out whoever holds a live code, and keeps a person whose only code was switched off", () => {
    expect(peopleWithoutACode(people, fobs).map((p) => p.id)).toEqual(["b", "c", "a"]);
  });

  it("gives each a different 10-digit code, never one already registered", () => {
    // A generator that keeps landing on numbers already taken must step past them.
    const seq = [0.1, 0.1, 0.2, 0.2, 0.3];
    let i = 0;
    const random = () => seq[Math.min(i++, seq.length - 1)];
    const taken = [{ employee_id: "x", fob_number: String(1_000_000_000 + Math.floor(0.1 * 9_000_000_000)), active: false }];
    const rows = codesForEveryone([{ id: "b", full_name: "Ana" }, { id: "c", full_name: "Joao" }], taken, random);
    expect(rows.map((r) => r.employee_id)).toEqual(["b", "c"]);
    expect(rows.every((r) => isBadgeCode(r.fob_number))).toBe(true);
    expect(new Set(rows.map((r) => r.fob_number)).size).toBe(2);
    expect(rows.some((r) => r.fob_number === taken[0].fob_number)).toBe(false);
  });

  it("makes 300 codes without a repeat", () => {
    const many = Array.from({ length: 300 }, (_, k) => ({ id: `p${k}`, full_name: `P ${k}` }));
    const rows = codesForEveryone(many, []);
    expect(new Set(rows.map((r) => r.fob_number)).size).toBe(300);
  });
});
