import { describe, expect, it } from "vitest";
import { matchPastedIds, nameKey, parsePastedIds } from "./timemotoIds";

describe("pasting the TimeMoto user list", () => {
  it("reads the ID first or last, with tabs, commas, semicolons or spaces", () => {
    const { rows, unreadable } = parsePastedIds("ID\tName\n12\tRosana Cardozo\n13,Gustavo Braz\nAbner Alex Silva;14\n15 Maria José\n\nnot a line");
    expect(rows.map((r) => [r.id, r.name])).toEqual([["12", "Rosana Cardozo"], ["13", "Gustavo Braz"], ["14", "Abner Alex Silva"], ["15", "Maria José"]]);
    expect(unreadable).toEqual([7]);
  });

  it("matches by name without accents or case, and never guesses", () => {
    const people = [
      { id: "a", full_name: "Rosana Cardozo" }, { id: "b", full_name: "Maria Jose" },
      { id: "c", full_name: "John Smith" }, { id: "d", full_name: "John  Smith" },
    ];
    const { rows } = parsePastedIds("12 ROSANA CARDOZO\n15 Maria José\n16 John Smith\n17 Nobody Here");
    const out = matchPastedIds(rows, people);
    expect(out.matched).toEqual([{ employee_id: "a", full_name: "Rosana Cardozo", id: "12" }, { employee_id: "b", full_name: "Maria Jose", id: "15" }]);
    expect(out.ambiguous.map((r) => r.id)).toEqual(["16"]);
    expect(out.unmatched.map((r) => r.id)).toEqual(["17"]);
  });

  it("a name key ignores accents, dots and spacing", () => {
    expect(nameKey("  José  da Silva. ")).toBe("jose da silva");
  });
});
