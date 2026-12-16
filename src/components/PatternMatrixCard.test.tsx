import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PatternMatrixCard } from "./PatternMatrixCard";
import { computeHeatmap, type HeatmapRecord } from "@/lib/downtimeHeatmap";

afterEach(cleanup);

// The week of Monday 07/12/2026, Europe/London (GMT).
const FROM = Date.parse("2026-12-07T00:00:00.000Z");
const TO = Date.parse("2026-12-13T23:59:59.000Z");
const records: HeatmapRecord[] = [
  { id: "a", line: "Line 6", reason: "Capper jam", machine: "Capper", notes: "WO #812", started_at: "2026-12-07T06:10:00.000Z", ended_at: "2026-12-07T09:40:00.000Z", resumed_by: "u1" },
  { id: "b", line: "Line 6", reason: "Capper jam", started_at: "2026-12-07T10:00:00.000Z", ended_at: "2026-12-07T10:47:00.000Z", resumed_by: "u1" },
  { id: "c", line: "Line 6", reason: "Label roll change", started_at: "2026-12-07T12:00:00.000Z", ended_at: "2026-12-07T13:00:00.000Z", resumed_by: "u1" },
];

function renderMatrix() {
  render(
    <PatternMatrixCard title="Pattern Matrix" description="" heatmap={computeHeatmap(records, FROM, TO, "all", "all")}
      fromMs={FROM} toMs={TO} shiftFilter="all" />,
  );
}

describe("PatternMatrixCard cell detail", () => {
  it("shows why a cell is down: reasons and the longest stops, with times", () => {
    renderMatrix();
    fireEvent.click(screen.getByRole("button", { name: /Line 6 • Mon Day: 5h 17m/ }));
    const card = screen.getByRole("dialog");
    expect(card).toHaveTextContent("Line 6, Mon 07/12, day shift");
    expect(card).toHaveTextContent("5h 17m down across 3 events");
    const byReason = within(card).getByRole("region", { name: "By reason" });
    expect(byReason).toHaveTextContent("Capper jam4h 17m (2×)");
    expect(byReason).toHaveTextContent("Label roll change1h 0m");
    const longest = within(card).getByRole("region", { name: "Longest" });
    expect(longest).toHaveTextContent("Mon 07/12 06:10–09:40, Capper, WO #812");
  });

  it("keeps empty cells as plain cells", () => {
    renderMatrix();
    expect(screen.queryByRole("button", { name: /Line 6 • Tue Day/ })).not.toBeInTheDocument();
  });
});
