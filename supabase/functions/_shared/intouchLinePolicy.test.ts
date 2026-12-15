import { describe, expect, it } from "vitest";
import { intouchMappingsForLines, isManualOnlyIntouchLine } from "./intouchLinePolicy";
import { queueRowsFromSections } from "./smartTarget/queue";
import { canonicalQueue, familyWithQueue, unknownQueueCodes } from "./smartTarget/history";
import { buildSkuCatalogue } from "./production/lineSku";

describe("Gel Packing never consumes iTouch", () => {
  it.each(["Gel Packing", " GEL PACKING ", "gel   packing", "gel_packing", "Gel-Packing"])("blocks the manual-only line %s", name => {
    expect(isManualOnlyIntouchLine(name)).toBe(true);
  });
  it.each(["GEL Line", "Gel Machine", "Line 4", "Tablet Line", null])("leaves the existing eligibility of %s unchanged", name => {
    expect(isManualOnlyIntouchLine(name)).toBe(false);
  });
  it("removes both accidentally active gel machines before forming iTouch API IDs, but keeps other lines", () => {
    const mappings = [
      { line_id: "packing", intouch_machine_id: "Gel Packing", active: true },
      { line_id: "packing", intouch_machine_id: "GEL Line", active: true },
      { line_id: "four", intouch_machine_id: "Line 4", active: true },
      { line_id: "gel-line", intouch_machine_id: "Other gel machine", active: true },
    ];
    const lines = [{ id: "packing", name: "Gel Packing" }, { id: "four", name: "Line 4" }, { id: "gel-line", name: "GEL Line" }];
    expect(intouchMappingsForLines(mappings, lines).map(m => m.intouch_machine_id)).toEqual(["Line 4", "Other gel machine"]);
    expect(mappings).toHaveLength(4);
  });
  it("does not turn BERBERINE from Gel Packing into a Smart Target queue or unknown-code alert", () => {
    const items = [{ sku_code: "BERBERINE", qty: 5000 }];
    expect(queueRowsFromSections([{ line: "Gel Packing", items }, { line: "Line 4", items }]).map(r => r.line)).toEqual(["Line 4"]);
    const catalogue = buildSkuCatalogue([]);
    const raw = [{ line: "Gel Packing", sku: "BERBERINE" }, { line: "Line 4", sku: "CRE250" }];
    expect(canonicalQueue(raw, catalogue)).toEqual([raw[1]]);
    expect(unknownQueueCodes(raw, catalogue, () => false)).toEqual([{ line: "Line 4", code: "CRE250", description: null }]);
    expect(familyWithQueue(catalogue, [{ line: "Gel Packing", sku: "BERBERINE", description: "BERBERINE 500G VANILLA" }])("BERBERINE")).toBeNull();
  });
});