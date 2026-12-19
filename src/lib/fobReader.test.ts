import { describe, expect, it } from "vitest";
import { createFobReader, GAP_MS, QUIET_MS } from "./fobReader";

const typeFast = (r: ReturnType<typeof createFobReader>, s: string, t0: number) => {
  [...s].forEach((ch, i) => r.key(ch, t0 + i * 8));
  return t0 + (s.length - 1) * 8;
};

describe("the FOB reader, however it ends a number", () => {
  it("Enter ends it", () => {
    const r = createFobReader();
    const t = typeFast(r, "0003870125", 1000);
    expect(r.key("Enter", t + 5)).toBe("0003870125");
  });

  it("Tab ends it", () => {
    const r = createFobReader();
    const t = typeFast(r, "2905548547", 1000);
    expect(r.key("Tab", t + 5)).toBe("2905548547");
  });

  it("no end key: the silence after the burst ends it, once", () => {
    const r = createFobReader();
    const t = typeFast(r, "2905548547", 1000);
    expect(r.due(t + QUIET_MS - 1)).toBeNull();
    expect(r.due(t + QUIET_MS)).toBe("2905548547");
    expect(r.due(t + QUIET_MS + 100)).toBeNull();
    // An Enter arriving late finds nothing left to send again.
    expect(r.key("Enter", t + QUIET_MS + 120)).toBeNull();
  });

  it("slow keys are a person, not the reader: no code on silence", () => {
    const r = createFobReader();
    "12345".split("").forEach((ch, i) => r.key(ch, 1000 + i * 300));
    expect(r.due(1000 + 4 * 300 + QUIET_MS)).toBeNull();
  });

  it("a long pause starts a new number", () => {
    const r = createFobReader();
    r.key("9", 1000);
    const t = typeFast(r, "3870125", 1000 + GAP_MS + 1);
    expect(r.key("Enter", t + 5)).toBe("3870125");
  });

  it("text from an input box (Android) works the same, Enter as a newline", () => {
    const r = createFobReader();
    expect(r.text("3870125", 1000)).toBeNull();
    expect(r.text("\n", 1005)).toBe("3870125");
  });

  it("too short to be a FOB is dropped", () => {
    const r = createFobReader();
    const t = typeFast(r, "12", 1000);
    expect(r.key("Enter", t + 5)).toBeNull();
  });
});
