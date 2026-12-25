import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";

/**
 * The overtime screen, split by the shift the overtime is for.
 *
 * Two asks on the same day: a day ask and a night ask. A day-crew packer has said yes
 * to the night one — cross-shift overtime, which must sit under Night. A second person
 * is already rostered on the night board, so accepting them would put the same shift
 * on them twice.
 */

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, role: "manager" }) }));
vi.mock("@/components/workforce/OvertimeRulesDialog", () => ({ OvertimeRulesDialog: () => null }));

const tomorrow = (() => {
  const d = new Date(Date.now() + 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();

const requests = [
  { id: "day", on_date: tomorrow, starts_at: "06:00:00", ends_at: "18:00:00", headcount: 2, department: null,
    shift_group: null, note: null, status: "open", created_by: "u", created_at: "", closed_at: null },
  { id: "night", on_date: tomorrow, starts_at: "18:00:00", ends_at: "06:00:00", headcount: 2, department: null,
    shift_group: null, note: null, status: "open", created_by: "u", created_at: "", closed_at: null },
];
const responses = [
  { id: "r1", request_id: "night", employee_id: "e-day", answer: "yes", decision: "accepted", answered_at: "2026-10-12T10:00:00Z", decided_at: null },
  { id: "r2", request_id: "night", employee_id: "e-night", answer: "yes", decision: null, answered_at: "2026-10-12T10:05:00Z", decided_at: null },
  { id: "r3", request_id: "day", employee_id: "e-other", answer: "yes", decision: null, answered_at: "2026-10-12T10:06:00Z", decided_at: null },
];
const roster = [
  { id: "e-day", full_name: "Ana Day", department: "Packing", shift_group: "Day" },
  { id: "e-night", full_name: "Bruno Night", department: "Packing", shift_group: "Night" },
  { id: "e-other", full_name: "Carla", department: "Blending", shift_group: "Day" },
];
const board = [{ on_date: tomorrow, shift: "Night", employee_id: "e-night", status: "assigned" }];

const createAsync = vi.hoisted(() => vi.fn(async (_input?: Record<string, unknown>) => ({ request: { id: "new" }, push: { notified: 0, pushed: null, note: null, error: null, pushError: null } })));
const mutation = () => ({ mutate: vi.fn(), isPending: false });
const editMutate = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useOvertimeRequests", () => ({
  useOvertimeRequests: () => ({ data: requests, isLoading: false, isError: false }),
  useOvertimeRequestsBetween: () => ({ data: requests, isLoading: false, isError: false }),
  asksOnDates: vi.fn(async () => []),
  useOvertimeResponsesFor: () => ({ data: responses, isLoading: false }),
  useOvertimeOutcomesFor: () => ({ data: [] }),
  useOvertimeReliability: () => ({ data: new Map() }),
  useOvertimeRoster: () => ({ data: roster }),
  useOvertimeBoardRows: () => ({ data: board }),
  useOvertimeScheduleClashes: () => ({ data: undefined }),
  useOvertimeMutations: () => ({
    createRequest: { mutate: vi.fn(), mutateAsync: createAsync, isPending: false }, editRequest: { mutate: editMutate, isPending: false }, setRequestStatus: mutation(),
    decide: mutation(), recordOutcome: mutation(), answerFor: mutation(), removeAnswer: mutation(),
  }),
}));

import { OvertimeRequestsPanel } from "./OvertimeRequestsPanel";

// These read the list. The calendar has its own tests below.
beforeEach(() => window.localStorage.setItem("overtime.mode", "list"));

describe("OvertimeRequestsPanel", () => {
  it("files each ask under the shift it is for, not the person's crew", () => {
    render(<OvertimeRequestsPanel />);
    expect(screen.getByRole("heading", { name: "Overtime" })).toBeInTheDocument();

    const day = screen.getByRole("region", { name: /Day shift/ });
    const night = screen.getByRole("region", { name: /Night shift/ });
    expect(within(night).getByText("Ana Day")).toBeInTheDocument();   // day crew, night overtime
    expect(within(day).queryByText("Ana Day")).not.toBeInTheDocument();
    expect(within(day).getByText("Carla")).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole("tab", { name: /Day shift/ }), { button: 0 });
    expect(screen.queryByRole("region", { name: /Night shift/ })).not.toBeInTheDocument();
    expect(screen.getByText("Carla")).toBeInTheDocument();
    expect(screen.queryByText("Ana Day")).not.toBeInTheDocument();
  });

  it("counts match the rows: two awaiting, one confirmed, 12h scheduled", () => {
    render(<OvertimeRequestsPanel />);
    // The figure is the first of each label on the page; the rows reuse "Awaiting decision" as a badge.
    const fig = (label: string) => screen.getAllByText(label)[0].parentElement!;
    expect(fig("Awaiting decision")).toHaveTextContent("2");
    expect(fig("Confirmed")).toHaveTextContent("1");
    expect(fig("Scheduled overtime")).toHaveTextContent("12h");
  });

  it("will not accept somebody already rostered on that shift", () => {
    render(<OvertimeRequestsPanel />);
    const night = screen.getByRole("region", { name: /Night shift/ });
    expect(within(night).getByText(/Already rostered on the night shift/)).toBeInTheDocument();
    expect(within(night).getByRole("button", { name: "Accept Bruno Night" })).toBeDisabled();
    expect(within(night).getByRole("button", { name: "Reserve Bruno Night" })).toBeEnabled();
  });

  // The database refuses an accept past the headcount (BLOCO 101); the button says so first.
  it("will not accept past the headcount, but still takes a reserve", () => {
    const day = requests[0];
    day.headcount = 1;
    responses.push({ id: "r4", request_id: "day", employee_id: "e-day", answer: "yes", decision: "accepted",
      answered_at: "2026-10-12T10:07:00Z", decided_at: null });
    try {
      render(<OvertimeRequestsPanel />);
      const region = screen.getByRole("region", { name: /Day shift/ });
      const accept = within(region).getByRole("button", { name: "Accept Carla" });
      expect(accept).toBeDisabled();
      expect(accept).toHaveAttribute("title", expect.stringMatching(/the only place is filled/));
      expect(within(region).getByRole("button", { name: "Reserve Carla" })).toBeEnabled();
    } finally {
      day.headcount = 2;
      responses.pop();
    }
  });
});

// Depois de publicado, o pedido passa de dia para noite com a mesma tecla do formulário.
describe("OvertimeRequestsPanel — edit", () => {
  it("moves a published day ask to the night shift, keeping its crew", () => {
    editMutate.mockClear();
    render(<OvertimeRequestsPanel />);
    const day = screen.getByRole("region", { name: /Day shift/ });
    fireEvent.click(within(day).getByRole("button", { name: /Edit/ }));

    const dialog = screen.getByRole("dialog", { name: "Edit this ask" });
    const shift = within(dialog).getByRole("group", { name: "Shift" });
    expect(within(shift).getByRole("button", { name: /DAY SHIFT/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(shift).getByRole("button", { name: /NIGHT SHIFT/ }));
    expect(within(shift).getByRole("button", { name: /NIGHT SHIFT/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByLabelText("Starts")).toHaveValue("18:00");
    expect(within(dialog).getByLabelText("Ends")).toHaveValue("06:00");
    expect(within(dialog).getByRole("combobox", { name: "Crew asked" })).toHaveTextContent("Every crew");

    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(editMutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "day", starts_at: "18:00", ends_at: "06:00", shift_group: null }),
      expect.anything(),
    );
  });
});

// Um pedido é uma janela só; o outro turno do mesmo dia nasce já preenchido.
describe("OvertimeRequestsPanel — edit keeps the length", () => {
  it("moves a 10-hour day ask to 18:00–04:00, not to a 12-hour night", () => {
    editMutate.mockClear();
    const day = requests[0];
    day.ends_at = "16:00:00";
    try {
      render(<OvertimeRequestsPanel />);
      const region = screen.getByRole("region", { name: /Day shift/ });
      fireEvent.click(within(region).getByRole("button", { name: /Edit/ }));
      const dialog = screen.getByRole("dialog", { name: "Edit this ask" });
      expect(within(dialog).getByText("Shift (10h)")).toBeInTheDocument();
      const shift = within(dialog).getByRole("group", { name: "Shift" });
      expect(within(shift).getByRole("button", { name: /DAY SHIFT/ })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(within(shift).getByRole("button", { name: /NIGHT SHIFT/ }));
      expect(within(dialog).getByLabelText("Starts")).toHaveValue("18:00");
      expect(within(dialog).getByLabelText("Ends")).toHaveValue("04:00");
    } finally {
      day.ends_at = "18:00:00";
    }
  });
});

describe("OvertimeRequestsPanel — add the other shift", () => {
  it("opens a night ask for the same day, with the day ask's people and count", async () => {
    createAsync.mockClear();
    const day = requests[0] as Record<string, unknown>;
    day.note = "Blender, bring boots";
    try {
      render(<OvertimeRequestsPanel />);
      const region = screen.getByRole("region", { name: /Day shift/ });
      fireEvent.click(within(region).getByRole("button", { name: "Add night shift" }));

      const dialog = await screen.findByRole("dialog", { name: "New overtime ask" });
      const shift = within(dialog).getByRole("group", { name: "Shift" });
      expect(within(shift).getByRole("button", { name: /Night shift/ })).toHaveAttribute("aria-pressed", "true");
      expect(within(dialog).getByLabelText(/People needed/)).toHaveValue(2);
      expect(within(dialog).getByLabelText(/Note/)).toHaveValue("Blender, bring boots");

      fireEvent.click(within(dialog).getByRole("button", { name: "Review the ask" }));
      fireEvent.click(await screen.findByRole("button", { name: /Publish 1 ask/i }));
      await vi.waitFor(() => expect(createAsync).toHaveBeenCalledTimes(1));
      expect(createAsync.mock.calls[0][0]).toMatchObject({
        on_date: tomorrow, starts_at: "18:00", ends_at: "06:00", headcount: 2,
        department: null, shift_group: null, note: "Blender, bring boots",
      });
    } finally {
      day.note = null;
    }
  });
});

describe("OvertimeRequestsPanel — calendar", () => {
  beforeEach(() => window.localStorage.removeItem("overtime.mode"));

  it("opens on the calendar, and an ask on it opens the same card the list shows", () => {
    render(<OvertimeRequestsPanel />);
    const cal = screen.getByRole("region", { name: "Overtime calendar" });
    // Tomorrow may sit in next month's first week; the week view always holds it.
    fireEvent.click(screen.getByRole("radio", { name: "Week" }));
    if (!within(cal).queryByRole("button", { name: /18:00–06:00, Night shift/ })) {
      fireEvent.click(within(cal).getByRole("button", { name: "Next week" }));
    }
    const night = within(cal).getByRole("button", { name: /18:00–06:00, Night shift, 1 of 2 filled, Partially filled/ });
    fireEvent.click(night);
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("Ana Day")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Accept Bruno Night" })).toBeDisabled();
  });

  it("the List toggle brings the shift sections back", () => {
    render(<OvertimeRequestsPanel />);
    fireEvent.click(screen.getByRole("radio", { name: /List/ }));
    expect(screen.getByRole("region", { name: /Night shift/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Overtime calendar" })).not.toBeInTheDocument();
  });
});

describe("publishing an ask", () => {
  beforeEach(() => { createAsync.mockClear(); });

  it("does not offer a do-not-send-to section; the crew selector above decides who is asked", async () => {
    render(<OvertimeRequestsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /New (overtime )?ask/i })[0]);
    await screen.findByLabelText("Crew asked");
    expect(screen.queryByTestId("skip-crews")).not.toBeInTheDocument();
    expect(screen.queryByText("Do not send to")).not.toBeInTheDocument();
  });

  it("never sends excluded_shift_groups", async () => {
    render(<OvertimeRequestsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /New (overtime )?ask/i })[0]);
    await screen.findByLabelText("Crew asked");
    fireEvent.click(screen.getByRole("button", { name: /^Publish ask|Review|Publish/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Publish 1 ask/i }));
    await vi.waitFor(() => expect(createAsync).toHaveBeenCalledTimes(1));
    expect("excluded_shift_groups" in createAsync.mock.calls[0][0]).toBe(false);
  });

  // "People needed" aceitava 99999, e o texto de ajuda repetia "-5" enquanto o erro era só um toast.
  it("diz o erro de People needed por baixo do campo e não deixa avançar", async () => {
    render(<OvertimeRequestsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /New (overtime )?ask/i })[0]);
    const field = await screen.findByLabelText(/People needed/);
    for (const bad of ["99999", "-5"]) {
      fireEvent.change(field, { target: { value: bad } });
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByRole("alert")).toHaveTextContent(bad === "99999" ? /At most 50/ : /at least 1|whole number/);
      expect(document.getElementById("ot-n-hint")!.textContent).not.toContain(bad);
      expect(screen.getByRole("button", { name: /Review/ })).toBeDisabled();
    }
    fireEvent.change(field, { target: { value: "4" } });
    expect(field).not.toHaveAttribute("aria-invalid");
    expect(screen.getByText(/The first 4 to say yes are booked/)).toBeInTheDocument();
  });

  it("mostra na revisão tudo o que vai sair: horas, pessoas, crew, nota e o teto de horas", async () => {
    render(<OvertimeRequestsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /New (overtime )?ask/i })[0]);
    fireEvent.change(await screen.findByLabelText(/People needed/), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Line 3, packing" } });
    fireEvent.click(screen.getByRole("button", { name: /Review/ }));
    const what = await screen.findByLabelText("What goes out");
    expect(what).toHaveTextContent("First 3 who say yes");
    expect(what).toHaveTextContent("every crew");
    expect(what).toHaveTextContent("“Line 3, packing”");
    expect(screen.getByTestId("ot-hours-ceiling")).toHaveTextContent("36h");
  });

  it("um duplo clique em Publish publica uma vez só", async () => {
    render(<OvertimeRequestsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /New (overtime )?ask/i })[0]);
    await screen.findByLabelText("Crew asked");
    fireEvent.click(screen.getByRole("button", { name: /Review/ }));
    const publish = await screen.findByRole("button", { name: /Publish 1 ask/i });
    fireEvent.click(publish); fireEvent.click(publish);
    await vi.waitFor(() => expect(createAsync).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(createAsync).toHaveBeenCalledTimes(1);
  });

  it("quando todas as datas já têm o pedido, diz que não há nada a publicar", async () => {
    // The dialog reads the dates twice: live for the summary, and fresh on Review.
    const hooks = await import("@/hooks/useOvertimeRequests");
    // Every day it looks at is taken, so it stays on tomorrow instead of moving to a free one.
    vi.mocked(hooks.asksOnDates).mockImplementation(async (ds) => ds.map((d) => ({ ...requests[0], id: d, on_date: d })) as never);
    try {
      render(<OvertimeRequestsPanel />);
      fireEvent.click(screen.getAllByRole("button", { name: /New (overtime )?ask/i })[0]);
      await screen.findByLabelText("Crew asked");
      // The summary already says so before Review.
      expect(await within(screen.getByRole("list", { name: "What happens to each date" })).findByText("Already published")).toBeInTheDocument();
      // Nothing will be sent, so no phone alert is previewed.
      expect(screen.queryByRole("figure", { name: "Phone alert preview" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Review/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/already has this ask/);
      expect(screen.getByRole("button", { name: "Nothing to publish" })).toBeDisabled();
    } finally {
      vi.mocked(hooks.asksOnDates).mockImplementation(async () => []);
    }
  });
});

// O diálogo novo (22/12/2026): calendário com várias datas, resumo ao vivo, feriados.
describe("New overtime ask — one screen", () => {
  beforeEach(() => {
    createAsync.mockClear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 22, 9, 0)); // Tue 22/12/2026 09:00
  });
  afterEach(() => vi.useRealTimers());

  const openDialog = async () => {
    render(<OvertimeRequestsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /New (overtime )?ask/i })[0]);
    return screen.findByRole("dialog", { name: "New overtime ask" });
  };
  const day = (d: string) => document.querySelector<HTMLButtonElement>(`[data-day="${d}"]`)!;

  it("publishes one ask per picked date, says the bank holiday and adds up the hours", async () => {
    await openDialog();
    expect(day("2026-12-23")).toHaveAttribute("aria-pressed", "true");          // tomorrow, picked
    expect(day("2026-12-21")).toBeDisabled();                                    // the past
    fireEvent.click(day("2026-12-24")); fireEvent.click(day("2026-12-25"));
    fireEvent.change(screen.getByLabelText(/People needed/), { target: { value: "2" } });

    expect(await screen.findByTestId("ot-asks-count")).toHaveTextContent("3");
    expect(screen.getByTestId("ot-hours-ceiling")).toHaveTextContent("Up to 72h of overtime");
    expect(screen.getByText(/Christmas Day\. Check the holiday pay rate/)).toBeInTheDocument();
    // A picked day that is already published is amber on the calendar, not blue.
    expect(day("2026-12-24")).toHaveAccessibleName(/Thu 24 Dec/);

    fireEvent.click(screen.getByRole("button", { name: "Review 3 days" }));
    fireEvent.click(await screen.findByRole("button", { name: "Publish 3 asks" }));
    await vi.waitFor(() => expect(createAsync).toHaveBeenCalledTimes(3));
    expect(createAsync.mock.calls.map((c) => (c[0] as { on_date: string }).on_date)).toEqual(["2026-12-23", "2026-12-24", "2026-12-25"]);
    expect(createAsync.mock.calls.every((c) => (c[0] as { headcount: number }).headcount === 2)).toBe(true);
  });

  // The factory asks for most days: opening on a day already taken only made people change it.
  describe("opening on the first free day", () => {
    const taken = (...ds: string[]) => async (asked: string[]) =>
      ds.filter((d) => asked.includes(d)).map((d) => ({ ...requests[0], id: d, on_date: d })) as never;
    afterEach(async () => { vi.mocked((await import("@/hooks/useOvertimeRequests")).asksOnDates).mockImplementation(async () => []); });

    it("skips the days that already have the shift, and says so", async () => {
      const { asksOnDates } = await import("@/hooks/useOvertimeRequests");
      vi.mocked(asksOnDates).mockImplementation(taken("2026-12-23", "2026-12-24"));
      await openDialog();
      expect(await screen.findByTestId("ot-moved-day")).toHaveTextContent("Opened on Fri 25 Dec");
      expect(day("2026-12-25")).toHaveAttribute("aria-pressed", "true");
      expect(day("2026-12-25")).toHaveFocus();
      expect(day("2026-12-23")).toHaveAttribute("aria-pressed", "false");
      // Moving the day is not the supervisor's change: closing does not ask to discard.
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("does not move the day once something has been changed", async () => {
      const { asksOnDates } = await import("@/hooks/useOvertimeRequests");
      let release = () => {};
      const gate = new Promise<void>((r) => { release = r; });
      vi.mocked(asksOnDates).mockImplementation(async (asked) => { if (asked.length > 1) await gate; return taken("2026-12-23")(asked); });
      await openDialog();
      fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Line 3" } });
      release();
      await new Promise((r) => setTimeout(r, 30));
      expect(day("2026-12-23")).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByTestId("ot-moved-day")).not.toBeInTheDocument();
    });
  });

  it("previews the phone alert word for word, without the note", async () => {
    await openDialog();
    fireEvent.change(screen.getByLabelText(/People needed/), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Bring boots" } });
    const preview = await screen.findByRole("figure", { name: "Phone alert preview" });
    expect(preview).toHaveTextContent("New overtime available");
    expect(screen.getByTestId("ot-alert-body")).toHaveTextContent("Wed 23/12 · Day · 06:00–18:00 · need 3");
    expect(preview).not.toHaveTextContent("Bring boots");
  });

  it("adds the next five working days in one click", async () => {
    await openDialog();
    fireEvent.click(screen.getByRole("button", { name: "Next 5 working days" }));
    const picked = within(screen.getByRole("list", { name: "What happens to each date" })).getAllByRole("listitem");
    expect(picked).toHaveLength(5); // 23, 24, 25, 28, 29 — tomorrow was already one of them
    expect(screen.getByRole("button", { name: "Review 5 days" })).toBeEnabled();
  });

  it("keeps the night shift when the length changes", async () => {
    await openDialog();
    const shift = screen.getByRole("group", { name: "Shift" });
    fireEvent.click(within(shift).getByRole("button", { name: /Night shift/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "Overtime length" })).getByRole("button", { name: "8 hours" }));
    const night = within(shift).getByRole("button", { name: /Night shift/ });
    expect(night).toHaveAttribute("aria-pressed", "true");
    expect(night).toHaveTextContent("18:00–02:00");
  });

  // Publishing tells the whole factory, so only the Publish button does it (22/12/2026).
  it("never publishes from Ctrl+Enter: it only moves Details on to Confirm", async () => {
    const dialog = await openDialog();
    fireEvent.keyDown(dialog, { key: "Enter", ctrlKey: true });
    await screen.findByRole("button", { name: "Publish 1 ask" });
    const confirm = screen.getByRole("dialog");
    fireEvent.keyDown(confirm, { key: "Enter", ctrlKey: true, repeat: true });
    fireEvent.keyDown(confirm, { key: "Enter", ctrlKey: true });
    await new Promise((r) => setTimeout(r, 30));
    expect(createAsync).not.toHaveBeenCalled();
  });

  it("does not turn the focused Review button into Publish under a held Enter", async () => {
    await openDialog();
    const review = screen.getByRole("button", { name: "Review the ask" });
    fireEvent.click(review);
    const publish = await screen.findByRole("button", { name: "Publish 1 ask" });
    expect(publish).not.toBe(review);
    expect(publish).not.toHaveFocus();
  });

  it("says the shift has begun when that is why a day is skipped", async () => {
    await openDialog();
    fireEvent.click(day("2026-12-22")); fireEvent.click(day("2026-12-23")); // today 09:00, day shift began 06:00
    expect(await screen.findByTestId("ot-hours-ceiling")).toHaveTextContent(/already begun/);
  });

  it("asks before throwing away what was typed", async () => {
    await openDialog();
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Line 3" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("alertdialog", { name: "Discard this ask?" })).toBeInTheDocument();
    // A second Escape does not discard behind the supervisor's back: the buttons decide.
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("alertdialog", { name: "Discard this ask?" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Note/)).toHaveValue("Line 3");
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText(/Note/)).toHaveValue("Line 3");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "New overtime ask" })).not.toBeInTheDocument());
  });
});
