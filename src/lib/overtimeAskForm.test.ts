import { describe, expect, it } from "vitest";
import { MAX_OVERTIME_HEADCOUNT, headcountHint, parseHeadcount, plannedHoursCeiling } from "@/lib/overtimeAskForm";

describe("parseHeadcount", () => {
  it("vazio é sem limite", () => {
    expect(parseHeadcount("")).toEqual({ value: null, error: null });
    expect(parseHeadcount("   ")).toEqual({ value: null, error: null });
  });
  it("aceita de 1 até ao teto", () => {
    expect(parseHeadcount("1").value).toBe(1);
    expect(parseHeadcount(` ${MAX_OVERTIME_HEADCOUNT} `).value).toBe(MAX_OVERTIME_HEADCOUNT);
  });
  it.each(["-5", "0", "2.5", "abc", "1e3", "51", "99999"])("recusa %s", (raw) => {
    const r = parseHeadcount(raw);
    expect(r.value).toBeNull();
    expect(r.error).toBeTruthy();
  });
});

describe("headcountHint", () => {
  it("nunca repete um número inválido", () => {
    expect(headcountHint("-5")).not.toContain("-5");
    expect(headcountHint("99999")).not.toContain("99999");
  });
  it("fala do número quando é válido, no singular e no plural", () => {
    expect(headcountHint("1")).toBe("The first 1 to say yes is booked; anyone after goes on the reserve list.");
    expect(headcountHint("4")).toContain("The first 4 to say yes are booked");
  });
});

describe("plannedHoursCeiling", () => {
  it("pedidos × pessoas × janela", () => {
    expect(plannedHoursCeiling(2, 4, "06:00", "18:00")).toBe(96);
    expect(plannedHoursCeiling(1, 3, "18:00", "02:00")).toBe(24); // atravessa a meia-noite
  });
  it("sem número de pessoas não há teto", () => {
    expect(plannedHoursCeiling(3, null, "06:00", "18:00")).toBeNull();
  });
});
