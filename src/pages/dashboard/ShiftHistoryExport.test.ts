import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { productionControlExportLine } from "./ShiftHistoryPage";

describe("Production Control exported Work Centre", () => {
  it("exports Gel Packing as Gel", () => {
    expect(productionControlExportLine("Gel Packing")).toBe("Gel");
    expect(productionControlExportLine(" gel packing ")).toBe("Gel");
  });

  it("exports Tablet Line as Tablet", () => {
    expect(productionControlExportLine("Tablet Line")).toBe("Tablet");
    expect(productionControlExportLine(" tablet line ")).toBe("Tablet");
  });

  it("preserves other Work Centre names", () => {
    expect(productionControlExportLine("Line 6")).toBe("Line 6");
    expect(productionControlExportLine("Gel Machine")).toBe("Gel Machine");
    expect(productionControlExportLine("Capsules Machine 1")).toBe("Capsules Machine 1");
  });
});