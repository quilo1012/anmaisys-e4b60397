import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import IntouchMachineMapPage from "./IntouchMachineMapPage";

const state = vi.hoisted(() => ({
  rows: [] as any[],
  update: vi.fn(),
  upsert: vi.fn(),
  invoke: vi.fn(),
  failSave: false,
}));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: state.invoke },
    from: (table: string) => ({
      select: () => ({ order: async () => ({ error: null, data: table === "intouch_machine_map" ? state.rows.map(r => ({ ...r }))
        : table === "lines" ? [{ id: "line-4", name: "Line 4" }, { id: "gel", name: "Gel Packing" }] : [{ name: "Gel Machine", line_id: "line-4" }] }) }),
      update: (patch: any) => {
        state.update(patch);
        return { eq: async (_key: string, id: string) => {
          if (state.failSave) return { error: new Error("Save failed") };
          Object.assign(state.rows.find(r => r.intouch_machine_id === id), patch);
          return { error: null };
        } };
      },
      upsert: state.upsert,
    }),
  },
}));

const gelId = "0CD3B4CB-AF0A-4890-B4C1-1E0BE028554F";
const row = (id: string, name: string, extra = {}) => ({
  intouch_machine_id: id, intouch_machine_name: name, machine_name: null,
  line_id: null, active: false, last_seen_at: null, last_status: null,
  last_downtime_code: null, ...extra,
});
async function openPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><IntouchMachineMapPage /></QueryClientProvider>);
  await screen.findByRole("switch", { name: "Active for Gel Packing" });
}
beforeEach(() => {
  state.rows = [row(gelId, "Gel Packing")];
  state.failSave = false;
  state.update.mockReset();
  state.upsert.mockReset().mockImplementation(async (rows, options) => {
    for (const candidate of rows) {
      const existing = state.rows.find(r => r.intouch_machine_id === candidate.intouch_machine_id);
      if (!existing) state.rows.push({ ...candidate });
      else if (!options.ignoreDuplicates) Object.assign(existing, candidate);
    }
    return { error: null };
  });
  state.invoke.mockReset().mockResolvedValue({ data: [], error: null });
});

describe("never-reported iTouch machines", () => {
  it("saves activation only after confirmation, and cancellation writes nothing", async () => {
    await openPage();
    const toggle = screen.getByRole("switch", { name: "Active for Gel Packing" });
    fireEvent.click(toggle);
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Esta máquina iTouch nunca reportou estado. Ativá-la faz o sync juntar a fila dela à da linha. Tem a certeza?");
    expect(state.update).not.toHaveBeenCalled();
    expect(toggle).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(state.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("switch", { name: "Active for Gel Packing" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.rows[0].active).toBe(true);
  });
  it("confirms a line assignment and preserves the old selection on cancel", async () => {
    await openPage();
    const line = screen.getByRole("combobox", { name: "Line for Gel Packing" });
    fireEvent.change(line, { target: { value: "line-4" } });
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(state.update).not.toHaveBeenCalled();
    expect(line).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(state.rows[0].line_id).toBeNull();
    fireEvent.change(line, { target: { value: "line-4" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(state.rows[0].line_id).toBe("line-4"));
    expect(state.update).toHaveBeenCalledTimes(1);
  });
  it("keeps confirmation open when saving fails", async () => {
    state.failSave = true;
    await openPage();
    fireEvent.click(screen.getByRole("switch", { name: "Active for Gel Packing" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(state.rows[0].active).toBe(false);
  });
  it("does not require confirmation to disable or remove a line", async () => {
    state.rows[0].active = true;
    state.rows[0].line_id = "gel";
    await openPage();
    fireEvent.click(screen.getByRole("switch", { name: "Active for Gel Packing" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Active for Gel Packing" })).not.toBeChecked());
    fireEvent.change(screen.getByRole("combobox", { name: "Line for Gel Packing" }), { target: { value: "" } });
    await waitFor(() => expect(state.rows[0].line_id).toBeNull());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
  it("does not require confirmation for a machine that has reported", async () => {
    state.rows[0].last_seen_at = "2026-12-15T11:00:00Z";
    await openPage();
    fireEvent.click(screen.getByRole("switch", { name: "Active for Gel Packing" }));
    await waitFor(() => expect(state.rows[0].active).toBe(true));
    fireEvent.change(screen.getByRole("combobox", { name: "Line for Gel Packing" }), { target: { value: "line-4" } });
    await waitFor(() => expect(state.rows[0].line_id).toBe("line-4"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

it("disables Gel Packing and refuses even a programmatic assignment or activation of a bad mapping", async () => {
  state.rows[0].last_seen_at = "2026-12-15T11:00:00Z";
  state.rows[0].line_id = "gel";
  await openPage();
  expect(screen.getByRole("option", { name: "Gel Packing · sem iTouch — só WOs manuais e produção do tablet" })).toBeDisabled();
  expect(screen.getByRole("option", { name: "Line 4" })).toBeEnabled();
  fireEvent.click(screen.getByRole("switch", { name: "Active for Gel Packing" }));
  expect(state.update).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("combobox", { name: "Line for Gel Packing" }), { target: { value: "gel" } });
  expect(state.update).not.toHaveBeenCalled();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

it("import inserts new machines but never reactivates or changes existing mappings, including concurrent inserts", async () => {
  state.rows.push(row("real", "GEL Line", { line_id: "gel", machine_name: "Gel Machine", active: true }));
  await openPage();
  // Exists in the database but not in this tab's earlier query result.
  state.rows.push(row("concurrent", "Another machine", { line_id: "other", machine_name: "Other machine" }));
  const before = structuredClone(state.rows);
  state.invoke.mockResolvedValue({ data: { machines: [
    { MachineID: gelId, MachineName: "Gel Packing", Active: true },
    { MachineID: "real", MachineName: "Renamed upstream", Active: true },
    { MachineID: "concurrent", MachineName: "Another machine", Active: true },
    { MachineID: "new", MachineName: "New machine", Active: true },
  ] }, error: null });
  fireEvent.click(screen.getByRole("button", { name: "Import from iTouching" }));
  await waitFor(() => expect(state.upsert).toHaveBeenCalledTimes(1));
  expect(state.upsert.mock.calls[0][1]).toEqual({ onConflict: "intouch_machine_id", ignoreDuplicates: true });
  expect(state.rows.slice(0, 3)).toEqual(before);
  expect(state.rows[3]).toEqual({ intouch_machine_id: "new", intouch_machine_name: "New machine", active: true });
  expect(state.update).not.toHaveBeenCalled();
});