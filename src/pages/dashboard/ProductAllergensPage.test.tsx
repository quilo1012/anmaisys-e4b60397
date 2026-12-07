import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import ProductAllergensPage from "./ProductAllergensPage";

const env = vi.hoisted(() => ({ range: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: vi.fn(() => ({ select: vi.fn(() => ({ order: vi.fn(() => ({ range: env.range })) })) })) },
}));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

const rows = [
  { id: "1", code: "MILK1", name: "Milk powder", category: "Powders", active: true, allergens: ["Milk"] },
  { id: "2", code: "OAT2", name: "Oat blend", category: "Powders", active: true, allergens: ["Oats", "Soya"] },
  { id: "3", code: "FREE3", name: "Free from blend", category: null, active: true, allergens: [] },
  { id: "4", code: "WAIT4", name: "Awaiting label", category: null, active: true, allergens: null },
  { id: "5", code: "OTHER5", name: "Other powder", category: null, active: false, allergens: ["Banana"] },
];

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><ProductAllergensPage /></MemoryRouter></QueryClientProvider>);
}

describe("Product allergens page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    env.range.mockResolvedValue({ data: rows, error: null });
  });

  it("lists every product and isolates the allergen-alert products", async () => {
    setup();
    expect((await screen.findAllByText("MILK1")).length).toBeGreaterThan(0);
    for (const code of ["OAT2", "FREE3", "WAIT4", "OTHER5"]) expect(screen.getAllByText(code).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Allergen alert 3" })).toBeInTheDocument();
    expect(screen.getAllByText("Banana").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Allergen alert 3" }));
    await waitFor(() => expect(screen.queryByText("WAIT4")).toBeNull());
    expect(screen.queryByText("FREE3")).toBeNull();
    expect(screen.getAllByText("MILK1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("OTHER5").length).toBeGreaterThan(0);
  });

  it("searches by the UK allergen label behind a stored cereal", async () => {
    setup();
    await screen.findAllByText("OAT2");
    fireEvent.change(screen.getByRole("textbox", { name: "Search products by SKU, product or allergen" }), { target: { value: "cereals containing gluten" } });
    await waitFor(() => expect(screen.queryByText("MILK1")).toBeNull());
    expect(screen.getAllByText("OAT2").length).toBeGreaterThan(0);
  });
});
