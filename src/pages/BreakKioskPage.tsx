import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, X, Coffee, LogIn, LogOut, Play, Nfc, WifiOff, Loader2, ArrowLeft, QrCode, Keyboard, Lock, LockOpen, LogOut as SignOutIcon, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { codeFromScan } from "@/lib/badgeSheet";
import { createFobReader } from "@/lib/fobReader";
import { breakStanding, toleranceMin } from "@/lib/breakRule";
import { boardNoteOf, endedShiftOf, isRefusal, isRepeatPass, KIOSK_CALL_MS, kioskBeep, kioskErrorText, savedAfterAll, type BoardCheck, type BoardNote, type ShiftCheck } from "@/lib/kioskFeedback";
import brandLogo from "@/assets/applied-nutrition-white.png";
import { KioskKeypad } from "@/components/kiosk/KioskKeypad";
import { KioskQrScanner } from "@/components/kiosk/KioskQrScanner";
import { kioskPunches, breaksStationPass, londonTime, MIN_BREAK_BEFORE_END_MIN, minutesLabel, PUNCH_LABEL, STATION_LABEL, stationOf, type PunchKind, type PunchState, type Station } from "@/lib/punches";
import { useServerUp } from "@/lib/serverUp";
import { useKioskAutoUpdate } from "@/hooks/useKioskAutoUpdate";
import { useAuth } from "@/contexts/AuthContext";
import { clearKioskLock, effectiveStation, lockKiosk, lockKioskCentral, MAX_PIN, MIN_PIN, readKioskLock, unlockKiosk, type KioskLock } from "@/lib/kioskLock";

/**
 * The break-room tablet (BLOCO 174).
 *
 * A USB reader for the 125 kHz evacuation FOB types the FOB's number and presses Enter,
 * like a keyboard. The page listens to the whole window rather than to an input box, so
 * the tablet's on-screen keyboard never opens and nothing has to keep focus.
 *
 * Pass the FOB → the person's name and only the punches the database will accept →
 * tap one → a big confirmation → back to "Pass your FOB". Anything left on screen goes
 * back to the start by itself, so the next person never punches as the last one.
 *
 * A fixed station (`?station=break_start` at the reception, `?station=break_end` on the
 * production floor) has no buttons: the pass of the FOB is the punch. The end of a
 * break is then only ever recorded on the floor, not from the kitchen.
 *
 * BLOCO 176: each tablet can be locked to its station (`kioskLock`) — the reception's
 * to Break start, the floor's to Break end. Locked, the address no longer chooses the
 * station, "Exit kiosk" is gone and Back stays on the page; holding the clock for three
 * seconds asks for the PIN that was set when it was locked.
 */

type Who = { employee_id: string; full_name: string; state: PunchState; since: string | null; allowance_min: number; used_min: number; breaks?: number;
  /** BLOCO 203: may this person clock in / out here (Production, or the TimeMoto backup on). Absent before the block. */
  clock_here?: boolean };

/** Clock buttons for this person: what the server said about them, else the kiosk-wide switch. */
function clocksHere(who: Who, kioskWide: boolean | null): boolean | null {
  return typeof who.clock_here === "boolean" ? who.clock_here : kioskWide;
}
/**
 * A kiosk call with its own time limit (audit 26/12/2026, M1): after `KIOSK_CALL_MS`
 * it is cancelled and answers like a dropped connection, so the screen says so in
 * seconds instead of spinning for the app's 120 s.
 */
function timed<T>(make: (signal: AbortSignal) => PromiseLike<T>, ms = KIOSK_CALL_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return Promise.resolve(make(controller.signal)).finally(() => clearTimeout(timer));
}

type Screen =
  | { kind: "idle" }
  | { kind: "keypad" }
  | { kind: "camera" }
  | { kind: "busy"; fob: string; label: string }
  | { kind: "who"; fob: string; who: Who }
  | { kind: "ended"; fob: string; who: Who; endedAt: string }
  | { kind: "done"; name: string; punch: PunchKind; at: string; allowance: number; used: number; breaks: number }
  | { kind: "error"; message: string; title?: string }
  | { kind: "lock"; step: "station" | "pin" | "confirm"; station: KioskLock["station"]; pin?: string; error?: string }
  | { kind: "unlock"; error?: string };

/** One FOB however it was read: leading zeros dropped, as the database's `fob_norm` does. */
const passKey = (code: string) => code.trim().toUpperCase().replace(/^0+(?=\d)/, "");

/** The screens where a pass of the FOB means something. */
const listening = (k: Screen["kind"]) => k !== "busy" && k !== "keypad" && k !== "lock" && k !== "unlock" && k !== "camera";

const UNLOCK_HOLD_MS = 3000;
const MAX_WRONG_PINS = 5;
const WRONG_PIN_PAUSE_MS = 60_000;

const PERSON_TIMEOUT_MS = 15_000;
// Long enough to read. Nobody waits for them: the next FOB is taken while they show.
const DONE_TIMEOUT_MS = 8_000;
const SHIFT_CHECK_MS = 3_000; // nobody waits longer than this to start a break
const READ_TIMEOUT_MS = 12_000; // a refusal, or "tell your supervisor"

const ICON: Record<PunchKind, React.ComponentType<{ className?: string }>> = {
  clock_in: LogIn,
  break_start: Coffee,
  break_end: Play,
  clock_out: LogOut,
};

// Applied Nutrition kiosk (21/12/2026): one colour per action, the same on the button
// and on the confirmation, so a glance from across the floor says what just happened.
// Arriving is green, a break is amber, back to work is AN blue, going home is AN navy.
const TONE: Record<PunchKind, string> = {
  clock_in: "bg-an-green hover:bg-an-green-hover text-white",
  break_start: "bg-an-amber hover:bg-an-amber-hover text-an-navy",
  break_end: "bg-an-blue hover:bg-an-blue-hover text-white",
  clock_out: "bg-an-navy hover:bg-an-navy-hover text-white",
};

/** The icon tile inside each action: a quiet step off the action's colour. */
const TILE: Record<PunchKind, string> = {
  clock_in: "bg-white/15",
  break_start: "bg-an-navy/10",
  break_end: "bg-white/15",
  clock_out: "bg-white/10",
};

/** What the action means, in the words of the person standing at the kiosk. */
const MEANS: Record<PunchKind, string> = {
  clock_in: "I'm starting my shift",
  break_start: "I'm going on break",
  break_end: "I'm back, ready to work",
  clock_out: "I'm going home",
};

/**
 * The whole screen takes the colour of what just happened, so it reads from across the
 * floor: navy waiting, amber on break, blue back, green arriving, red not recorded.
 */
const FLOOD: Record<PunchKind, string> = {
  clock_in: "bg-an-green text-white",
  break_start: "bg-an-amber text-an-navy",
  break_end: "bg-an-blue text-white",
  clock_out: "bg-an-navy text-white",
};
const floodOf = (s: Screen): string | null =>
  s.kind === "idle" || s.kind === "busy" ? "bg-an-navy text-white"
    : s.kind === "done" ? FLOOD[s.punch]
    : s.kind === "error" ? "bg-an-red text-white"
    : null;

const GHOST = "h-14 coarse:h-14 flex-1 rounded-xl border-white/50 bg-transparent px-3 text-lg sm:flex-none sm:px-6 font-semibold text-white hover:bg-white/10 hover:text-white [&_svg]:!size-5";
const BIG = "font-display text-5xl font-extrabold leading-none tracking-tight sm:text-7xl lg:text-8xl";

const DONE_TEXT: Record<PunchKind, string> = {
  clock_in: "Clocked in",
  break_start: "Break started",
  break_end: "Break ended",
  clock_out: "Clocked out",
};

const DONE_NOTE: Partial<Record<PunchKind, string>> = {
  // "Shift", not "day": the night crew reads it too.
  clock_in: "Welcome to Applied Nutrition. Have a great shift!",
  break_end: "Welcome back!",
  clock_out: "See you next time.",
};

/**
 * An office login can open this page, but the server ends a break only for a kiosk login
 * (BLOCO 184). It did take the start, so the break stayed open with no way to end it
 * here (22/12/2026). Any other login therefore records nothing on this page.
 */
const WRONG_LOGIN = "This device is not signed in as a kiosk";

const LONDON_DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" });
const londonDate = (d: Date) => LONDON_DATE.format(d);

/** After a break ends: what was used, against the allowance and the tolerance (`breakRule`). */
function doneBreakLine(used: number, allowance: number, breaks: number): string {
  const head = `Break used: ${minutesLabel(used)} of ${minutesLabel(allowance)}`;
  const tol = toleranceMin(breaks);
  switch (breakStanding(used, allowance, breaks)) {
    case "within": return `${head} · ${minutesLabel(allowance - used)} left`;
    case "tolerance": return `${head} — within the ${tol} min tolerance`;
    default: return `${head} — ${minutesLabel(used - allowance - tol)} over the limit (${tol} min tolerance counted)`;
  }
}

/** Where the person stands, as a coloured tag and a line of detail under it. */
function stateTag(who: Who, now: Date): { tag: string; tone: string; detail: string | null } {
  if (who.state === "off") return { tag: "Not clocked in", tone: "bg-an-paper text-an-navy ring-an-line", detail: null };
  if (who.state === "break") {
    const so = who.since ? Math.max(0, Math.floor((now.getTime() - new Date(who.since).getTime()) / 60000)) : 0;
    const left = Math.max(0, who.allowance_min - who.used_min);
    return {
      tag: `On break since ${londonTime(who.since)}`,
      tone: "bg-an-amber/20 text-an-amber-ink ring-an-amber/60",
      detail: `${minutesLabel(so)} so far. ${left > 0 ? `${minutesLabel(left)} of break left this shift.` : "No break time left this shift."}`,
    };
  }
  return { tag: "At work", tone: "bg-an-green/10 text-an-green-ink ring-an-green/30", detail: who.since ? `Last pass at ${londonTime(who.since)}` : null };
}

export default function BreakKioskPage() {
  const [params] = useSearchParams();
  const [lock, setLock] = useState<KioskLock | null>(() => readKioskLock());
  // A kiosk login (BLOCO 179) has nothing behind the kiosk to go back to: it signs out.
  const { role, signOut } = useAuth();
  const tabletLogin = role === "kiosk";
  // BLOCO 184: a kiosk login given a station on Clock & breaks is that station, whatever
  // the tablet's lock or address says — the server holds it to it (a break ends only at
  // the production kiosk).
  const [loginStation, setLoginStation] = useState<Station | null>(null);
  useEffect(() => {
    if (!tabletLogin) return;
    supabase.rpc("my_kiosk_station").then(({ data, error }) => {
      if (!error && (data === "break_start" || data === "break_end" || data === "breaks")) setLoginStation(data);
    });
  }, [tabletLogin]);
  // One screen for everybody (owner, 19/12/2026): a kiosk login with no station of its
  // own opens Breaks · Production, which starts and ends breaks.
  const station = loginStation ?? effectiveStation(lock, params.get("station") || !tabletLogin ? stationOf(params.get("station")) : "breaks");
  const wrongPins = useRef(0);
  const pausedUntil = useRef(0);
  const [screen, setScreen] = useState<Screen>({ kind: "idle" });
  // BLOCO 190: clock in / clock out stay off until the office turns them on. Off by
  // default, so a slow or failed read never shows the clock buttons.
  const [clockEnabled, setClockEnabled] = useState(false);
  // BLOCO 203: Production clocks in and out here whatever the backup switch says.
  const [productionClock, setProductionClock] = useState(false);
  // BLOCO 204: whose clock it is, for the words on the waiting screen ("Production Weekend").
  const [clockCrew, setClockCrew] = useState("Production");
  // Whatever goes wrong with this read, the kiosk carries on with breaks only. It is
  // read again on every pass, so the office turning the TimeMoto backup on or off
  // reaches the tablet at the next FOB, with nobody touching it.
  // Audit 26/12/2026, H4: a read that fails no longer means "off". It means the last
  // value this tablet read; and before any read has worked, null, which makes a pass ask
  // rather than guess (the database still refuses a clock punch while the switch is off).
  const lastClock = useRef<boolean | null>(null);
  const readClockEnabled = useCallback(async (): Promise<boolean | null> => {
    try {
      // `*`: production_clock_at_kiosk exists only once BLOCO 203 is applied.
      const { data, error } = await timed((sig) => supabase.from("punch_settings").select("*").eq("id", true).abortSignal(sig).maybeSingle());
      if (error) throw error;
      const row = data as { clock_punches_enabled?: boolean; production_clock_at_kiosk?: boolean; production_clock_shifts?: string[] | null } | null;
      lastClock.current = !!row?.clock_punches_enabled;
      setProductionClock(!!row?.production_clock_at_kiosk);
      setClockCrew(row?.production_clock_shifts?.length ? `Production ${row.production_clock_shifts.join(", ")}` : "Production");
    } catch {
      // keep the last value read
    }
    setClockEnabled(!!lastClock.current);
    return lastClock.current;
  }, []);
  useEffect(() => { void readClockEnabled(); }, [readClockEnabled]);
  const [now, setNow] = useState(() => new Date());
  const reader = useRef(createFobReader());
  // An invisible box that holds the focus, so the reader's typing always lands on this
  // page (never the address bar) and Android hands it over even as text, not keys.
  // inputMode "none": the tablet's on-screen keyboard never opens for it.
  const catcher = useRef<HTMLInputElement>(null);
  const screenRef = useRef(screen);
  screenRef.current = screen;

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // A wall tablet must not go dark: ask the browser to keep the screen on while the
  // kiosk is open, and again whenever it comes back to the front (the browser drops the
  // request when the page is hidden). Where it is not supported nothing changes.
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let held: Sentinel | null = null;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      nav.wakeLock!.request("screen").then((s) => { held = s; }).catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { document.removeEventListener("visibilitychange", ask); void held?.release().catch(() => {}); };
  }, []);

  // Whether the tablet is online, so "Online" never shows when a pass cannot reach the server.
  // Nothing here can tell whether the USB reader itself is plugged in, so nothing says so.
  const [linked, setLinked] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setLinked(true), down = () => setLinked(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  // BLOCO 196: what the board holds for the person today, asked after the punch. The
  // punch is never held back for it (a break is never blocked); the done screen only
  // tells them to see their supervisor. Before BLOCO 196 is applied the call fails and
  // nothing is shown.
  const [boardNote, setBoardNote] = useState<BoardNote | null>(null);
  const serverUp = useServerUp();
  const online = linked && serverUp;
  const { updateReady, reloadNow } = useKioskAutoUpdate(screen.kind === "idle" && online);

  // Back to the start on its own: a name left on screen is somebody else's punch waiting.
  useEffect(() => {
    if (screen.kind === "idle" || screen.kind === "busy") return;
    // The keypad, the camera and the PIN pads wait longer: someone is typing or holding a badge up.
    if (screen.kind === "keypad" || screen.kind === "camera" || screen.kind === "lock" || screen.kind === "unlock") {
      const t = window.setTimeout(() => setScreen({ kind: "idle" }), 60_000);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setScreen({ kind: "idle" }), screen.kind === "who" || screen.kind === "ended" ? PERSON_TIMEOUT_MS
      : screen.kind === "error" || boardNote ? READ_TIMEOUT_MS : DONE_TIMEOUT_MS);
    return () => window.clearTimeout(t);
  }, [screen, boardNote]);

  // A locked tablet stays on this page: the browser's Back button lands here again.
  useEffect(() => {
    if (!lock) return;
    window.history.pushState(null, "", window.location.href);
    const stay = () => window.history.pushState(null, "", window.location.href);
    window.addEventListener("popstate", stay);
    return () => window.removeEventListener("popstate", stay);
  }, [lock]);

  // Holding the clock: the way into the PIN pad on a locked tablet. Nothing on screen
  // says so, so a passer-by has no button to try.
  const hold = useRef<number | null>(null);
  const startHold = () => {
    if (!lock) return;
    if (hold.current) window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => { hold.current = null; setScreen({ kind: "unlock" }); }, UNLOCK_HOLD_MS);
  };
  const endHold = () => { if (hold.current) { window.clearTimeout(hold.current); hold.current = null; } };
  // BLOCO 181: whether the office has set one kiosk PIN for every tablet. Asked when the
  // page opens and again whenever the lock screen is opened, so a PIN set a minute ago
  // is used without reloading the tablet.
  const [centralPin, setCentralPin] = useState(false);
  const checkCentralPin = useCallback(async () => {
    const { data, error } = await supabase.rpc("kiosk_pin_is_set");
    if (!error) setCentralPin(data === true);
  }, []);
  useEffect(() => { void checkCentralPin(); }, [checkCentralPin]);

  const tryUnlock = async (pin: string) => {
    if (Date.now() < pausedUntil.current) { setScreen({ kind: "unlock", error: "Too many wrong PINs. Wait a minute and try again." }); return; }
    if (lock?.central) {
      // The office PIN is checked by the server; the tablet never holds it.
      const { data, error } = await supabase.rpc("kiosk_unlock", { p_pin: pin });
      if (error) { setScreen({ kind: "unlock", error: "Could not check the PIN. Check the tablet's connection and try again." }); return; }
      if (data === true) { wrongPins.current = 0; clearKioskLock(); setLock(null); setScreen({ kind: "idle" }); return; }
    } else if (await unlockKiosk(pin)) { wrongPins.current = 0; setLock(null); setScreen({ kind: "idle" }); return; }
    wrongPins.current += 1;
    if (wrongPins.current >= MAX_WRONG_PINS) {
      wrongPins.current = 0;
      pausedUntil.current = Date.now() + WRONG_PIN_PAUSE_MS;
      setScreen({ kind: "unlock", error: "Too many wrong PINs. Wait a minute and try again." });
      return;
    }
    setScreen({ kind: "unlock", error: "Wrong PIN" });
  };

  // How the code arrived — the FOB reader, the camera or the keypad — goes on the punch,
  // so a supervisor can see when somebody keeps typing a number instead of passing a FOB.
  const via = useRef<"fob" | "qr" | "keypad">("fob");
  // The last code that went through, so the same FOB passed again straight away is ignored.
  const lastDone = useRef<{ code: string; at: number } | null>(null);
  const fail = useCallback((message: string) => { kioskBeep("error"); setScreen({ kind: "error", message }); }, []);
  const punch = useCallback(async (fob: string, who: Who, kind: PunchKind) => {
    setScreen({ kind: "busy", fob, label: "Saving…" });
    setBoardNote(null);
    let data: unknown = null;
    let error: { code?: string; message?: string } | null = null;
    try {
      ({ data, error } = await timed((sig) => supabase.rpc("kiosk_punch", { p_fob: fob, p_kind: kind, p_device: `kiosk:${station}:${via.current}` }).abortSignal(sig)));
    } catch (e) {
      error = { message: e instanceof Error ? e.message : String(e) };
    }
    let r = data as { punched_at: string; allowance_min: number; used_min: number; breaks?: number } | null;
    if (error && isRefusal(error)) { fail(kioskErrorText(error.message)); return; }
    if (error || !r) {
      // Audit 26/12/2026, H3: no answer is not "not recorded". The punch may be saved
      // with the reply lost on the way back, and a second pass would then undo it (a
      // break started, then ended two minutes later). Ask the server what the person's
      // state is now, a few times, before saying anything.
      setScreen({ kind: "busy", fob, label: "Checking whether it was saved…" });
      let outcome: "saved" | "not_saved" | "unknown" = "unknown";
      let after: Who | null = null;
      // A call cut off by the time limit may still be finishing on the server, so the
      // first look waits a moment, and "not saved" is only believed on the last look:
      // a save landing after an early "pass again" would be undone by that second pass.
      for (let attempt = 0; attempt < 3 && outcome !== "saved"; attempt++) {
        await new Promise((done) => setTimeout(done, 2_000));
        try {
          const { data: w, error: e } = await timed((sig) => supabase.rpc("kiosk_whois", { p_fob: fob }).abortSignal(sig), 5_000);
          after = e ? null : (w as unknown as Who | null);
        } catch { after = null; }
        outcome = savedAfterAll(kind, who.state, after);
      }
      if (outcome === "not_saved") {
        fail("Not saved: the connection dropped before it reached the server. Pass your FOB again.");
        return;
      }
      if (outcome === "unknown" || !after) {
        kioskBeep("error");
        setScreen({ kind: "error", title: "Not confirmed",
          message: "The connection dropped and the kiosk could not check whether this was saved. Don't pass your FOB again: ask your supervisor to check Clock & breaks." });
        return;
      }
      r = { punched_at: after.since ?? new Date().toISOString(), allowance_min: after.allowance_min, used_min: after.used_min, breaks: after.breaks };
    }
    // `breaks` arrives from BLOCO 186; before it, no tolerance is counted.
    lastDone.current = { code: passKey(fob), at: Date.now() };
    kioskBeep("ok");
    setScreen({ kind: "done", name: who.full_name, punch: kind, at: r.punched_at, allowance: r.allowance_min, used: r.used_min, breaks: r.breaks ?? 0 });
    void supabase.rpc("kiosk_board_check" as never, { p_fob: fob } as never).then(({ data: b, error: e }) => {
      const note = e ? null : boardNoteOf(b as unknown as BoardCheck | null);
      if (note) setBoardNote(note);
    });
  }, [station, fail]);

  // BLOCO 202: somebody leaving after their shift passes the FOB out of habit, and with
  // the clock off a pass can only mean a break (Ivan, 22/12/2026, 18:36). So a pass after
  // the shift asks first. It never blocks: no answer, or a slow one, starts the break.
  const shiftEnded = useCallback(async (fob: string): Promise<string | null> => {
    try {
      const asked = Promise.resolve(supabase.rpc("kiosk_shift_check" as never, { p_fob: fob } as never))
        .then(({ data, error }) => (error ? null : endedShiftOf(data as unknown as ShiftCheck | null)));
      const late = new Promise<null>((done) => { window.setTimeout(() => done(null), SHIFT_CHECK_MS); });
      return await Promise.race([asked, late]);
    } catch {
      return null;
    }
  }, []);
  const startBreak = useCallback(async (fob: string, who: Who) => {
    const endedAt = await shiftEnded(fob);
    if (endedAt) { kioskBeep("error"); setScreen({ kind: "ended", fob, who, endedAt }); return; }
    await punch(fob, who, "break_start");
  }, [shiftEnded, punch]);

  const lookUp = useCallback(async (raw: string) => {
    if (!tabletLogin) { fail(`${WRONG_LOGIN}. Ask your supervisor.`); return; }
    const fob = codeFromScan(raw);
    if (isRepeatPass(passKey(fob), lastDone.current, Date.now())) return;
    setScreen({ kind: "busy", fob, label: "Checking your FOB…" });
    let data: unknown = null;
    let error: { code?: string; message?: string } | null = null;
    let clockOn: boolean | null = null;
    try {
      [{ data, error }, clockOn] = await Promise.all([timed((sig) => supabase.rpc("kiosk_whois", { p_fob: fob }).abortSignal(sig)), readClockEnabled()]);
    } catch (e) {
      error = { message: e instanceof Error ? e.message : String(e) };
    }
    if (error) {
      // Nothing is saved by looking somebody up, so any failure here is safe to retry.
      fail(kioskErrorText(error.message));
      return;
    }
    if (!data) { fail(`${fob} is not a registered FOB or TimeMoto ID. Ask your supervisor to add it.`); return; }
    const who = data as unknown as Who;
    // A fixed station punches on the pass, or says why it cannot.
    if (station === "break_start") {
      if (who.state === "break") {
        fail(`${who.full_name}: already on a break since ${londonTime(who.since)}. End it on the production floor.`);
        return;
      }
      await startBreak(fob, who);
      return;
    }
    if (station === "breaks") {
      // TimeMoto backup on: someone not on a break chooses (clock in, break, clock out).
      // BLOCO 203: Production chooses too, the backup switch off or not.
      const does = breaksStationPass(who.state, who.since, new Date(), clocksHere(who, clockOn) ?? true);
      if (does === "ask") {
        setScreen({ kind: "who", fob, who });
        return;
      }
      if (does === "too_soon") {
        fail(`${who.full_name}: your break started at ${londonTime(who.since)}. Pass again after ${MIN_BREAK_BEFORE_END_MIN} minutes to end it.`);
        return;
      }
      if (does === "break_start") await startBreak(fob, who);
      else await punch(fob, who, does);
      return;
    }
    if (station === "break_end") {
      if (who.state !== "break") {
        fail(`${who.full_name}: not on a break. Start it at the reception.`);
        return;
      }
      await punch(fob, who, "break_end");
      return;
    }
    setScreen({ kind: "who", fob, who });
  }, [tabletLogin, station, punch, startBreak, fail, readClockEnabled]);

  // The reader is a keyboard (`fobReader`): digits fast, then Enter, Tab or
  // nothing at all — the same FOB, tablet and reader work on the evacuation system, so
  // the kiosk takes every ending that one does.
  const send = useCallback((code: string | null) => {
    if (!code || !listening(screenRef.current.kind)) return;
    via.current = "fob";
    void lookUp(code);
  }, [lookUp]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!listening(screenRef.current.kind)) { reader.current.reset(); return; }
      // Typed into the catcher, the characters arrive through its input event instead.
      const intoCatcher = e.target === catcher.current;
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        if (intoCatcher && catcher.current?.value) {
          send(reader.current.text(catcher.current.value, Date.now()));
          catcher.current.value = "";
        }
        send(reader.current.key(e.key, Date.now()));
        return;
      }
      if (!intoCatcher) send(reader.current.key(e.key, Date.now()));
    };
    window.addEventListener("keydown", onKey);
    const quiet = window.setInterval(() => send(reader.current.due(Date.now())), 100);
    return () => { window.removeEventListener("keydown", onKey); window.clearInterval(quiet); };
  }, [send]);

  // Keep the catcher focused whenever the page is waiting for a FOB and nothing else
  // (a button, the keypad) has the focus.
  useEffect(() => {
    if (!listening(screen.kind)) return;
    const grab = () => {
      const a = document.activeElement;
      // A button tapped a moment ago keeps the focus too; only a box someone types in
      // (none on these screens) is left alone.
      const typing = a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || (a as HTMLElement | null)?.isContentEditable;
      if (catcher.current && a !== catcher.current && !typing) catcher.current.focus({ preventScroll: true });
    };
    grab();
    const t = window.setInterval(grab, 1000);
    return () => window.clearInterval(t);
  }, [screen.kind]);

  const flood = floodOf(screen);
  const accent = station === "break_start" ? "bg-an-amber" : station === "break_end" || station === "breaks" ? "bg-an-blue" : "bg-an-green";
  return (
    <div className="flex min-h-svh flex-col bg-muted/40 text-foreground"
      // On an iPad, Safari lets a page take the focus only from a touch. One tap
      // anywhere off the buttons readies the catcher for a keyboard-mode reader.
      // A tap (click), not pointerdown: pointerdown also starts every scroll, and
      // focusing the catcher mid-drag made iOS Safari jump the page back to the top
      // and raise the keyboard bar (22/12/2026, on a phone).
      onClick={(e) => {
        if (!listening(screenRef.current.kind)) return;
        if ((e.target as HTMLElement).closest("button, a, input, textarea")) return;
        catcher.current?.focus({ preventScroll: true });
      }}>
      <input
        ref={catcher}
        aria-hidden="true"
        tabIndex={-1}
        inputMode="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        data-testid="fob-catcher"
        className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px opacity-0"
        onInput={(e) => {
          const box = e.currentTarget;
          send(reader.current.text(box.value, Date.now()));
          box.value = "";
        }}
      />
      {/* A phone gets two rows (logo + clock, then station + controls); a tablet keeps
          the three columns. */}
      <header className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 bg-an-navy px-4 py-3 text-white sm:grid-cols-3 sm:px-10 sm:py-4">
        <img src={brandLogo} alt="Applied Nutrition" className="h-9 w-auto sm:h-14" />
        <button
          type="button"
          className="ml-auto select-none text-right focus:outline-none sm:mx-auto sm:text-center"
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={lock ? "Clock. Hold for three seconds to unlock this tablet" : "Clock"}
        >
          <div className="font-figure text-3xl font-bold leading-none tabular-nums sm:text-5xl">{londonTime(now.toISOString())}</div>
          <div className="mt-1 whitespace-nowrap text-xs text-white/70 sm:text-sm">{londonDate(now)}</div>
        </button>
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:flex-col sm:flex-nowrap sm:items-end sm:gap-1">
          {/* The usual kiosk needs no name (owner, 22/12/2026); a tablet fixed to one side does. */}
          {station !== "breaks" && (
            <span className={cn("whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold sm:px-4 sm:py-1.5 sm:text-sm", accent, station === "break_start" ? "text-an-navy" : "text-white")}>
              {STATION_LABEL[station]}
            </span>
          )}
          {clockEnabled && (station === "breaks" || station === "full") && (
            <span className="rounded-full bg-an-amber px-3 py-1 text-xs font-semibold text-an-navy" data-testid="kiosk-timemoto-backup">
              TimeMoto backup on
            </span>
          )}
          {updateReady && (
            <button type="button" onClick={reloadNow} className="flex min-h-11 items-center gap-1.5 whitespace-nowrap text-xs text-white/70 hover:text-white">
              <RefreshCw className="h-3 w-3" aria-hidden="true" /> Update
            </button>
          )}
          {lock ? (
            <span className="flex items-center gap-1 whitespace-nowrap text-xs text-white/60" title="This tablet is locked to its station">
              <Lock className="h-3 w-3" /> Locked to this station
            </span>
          ) : (
            <div className="flex items-center gap-4 whitespace-nowrap text-xs">
              <button type="button" className="flex min-h-11 items-center gap-1.5 px-1 text-white/70 hover:text-white"
                onClick={() => { void checkCentralPin(); setScreen({ kind: "lock", step: "station", station: station === "full" ? "breaks" : station }); }}>
                <LockOpen className="h-3 w-3" /> Lock tablet
              </button>
              {tabletLogin ? (
                <button type="button" className="flex min-h-11 items-center gap-1.5 px-1 text-white/50 hover:text-white"
                  onClick={async () => { await signOut("kiosk sign-out"); window.location.replace("/login"); }}>
                  <SignOutIcon className="h-3 w-3" /> Sign out
                </button>
              ) : (
                <Link to="/dashboard/breaks" className="flex min-h-11 items-center gap-1.5 px-1 text-white/50 hover:text-white">
                  <ArrowLeft className="h-3 w-3" /> Exit kiosk
                </Link>
              )}
            </div>
          )}
        </div>
      </header>
      <div className={cn("h-1.5", accent)} />

      <main className={cn("flex flex-1 items-start justify-center p-3 sm:items-center sm:p-8", flood)}>
        <div className={cn("flex w-full flex-col items-center", flood
          ? "max-w-6xl p-3 sm:p-6"
          : "max-w-4xl rounded-3xl bg-card p-4 shadow-sm ring-1 ring-border sm:p-12")}>
        {screen.kind === "idle" && (() => {
          const backup = (clockEnabled || productionClock) && (station === "breaks" || station === "full");
          const title = station === "break_start" ? "Start your break"
            : station === "break_end" ? "Back from break"
            : "Pass your FOB";
          const lead = station === "break_start" ? "Hold your FOB on the reader as you leave. Your break starts now."
            : station === "break_end" ? "Hold your FOB on the reader as you come back in. Your break ends now."
            : station === "breaks" && !clockEnabled && !productionClock ? "Once when you go on break. Again when you are back."
            : "Then tap what you are doing.";
          return (
            <div className="grid w-full items-center gap-8 lg:grid-cols-[1fr_auto] lg:gap-16">
              <div>
                <h1 className={BIG}>{title}</h1>
                <p className="mt-4 max-w-xl text-xl text-white/85 sm:mt-6 sm:text-3xl sm:leading-snug">{lead}</p>
                {backup && (
                  <dl className="mt-6 grid max-w-2xl gap-x-8 gap-y-3 sm:grid-cols-3" data-testid="kiosk-actions-legend">
                    {[["Arriving", clockEnabled ? "Clock in" : `${clockCrew}: clock in`], ["Break", "Start or end it"], ["Going home", clockEnabled ? "Clock out" : `${clockCrew}: clock out`]].map(([when, what]) => (
                      <div key={when}><dt className="text-lg font-bold">{when}</dt><dd className="text-base text-white/80">{what}</dd></div>
                    ))}
                  </dl>
                )}
              </div>
              {/* The mark of the reader, for whoever does not read the words. */}
              <span className="relative mx-auto flex h-32 w-32 items-center justify-center sm:h-56 sm:w-56" aria-hidden="true">
                {online && <span className="absolute inset-0 rounded-full bg-white/10 motion-safe:animate-ping" />}
                <span className="relative flex h-full w-full items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
                  <Nfc className="h-16 w-16 sm:h-28 sm:w-28" />
                </span>
              </span>
              <div className="flex flex-col gap-5 lg:col-span-2">
                {!tabletLogin ? (
                  <div className="max-w-3xl rounded-xl bg-white px-5 py-4 text-an-navy" role="alert" data-testid="kiosk-wrong-login">
                    <p className="text-xl font-bold">{WRONG_LOGIN}</p>
                    <p className="mt-1 text-lg">Nothing is recorded here. A supervisor needs to sign out and sign in with the kiosk login.</p>
                  </div>
                ) : online ? (
                  <p className="flex items-center gap-2 text-base font-medium text-an-online">
                    <span className="h-2.5 w-2.5 rounded-full bg-an-online" aria-hidden="true" /> Online
                  </p>
                ) : (
                  <div className="max-w-2xl rounded-xl bg-an-red px-5 py-4 text-white" role="alert">
                    <p className="flex items-center gap-2 text-xl font-bold"><WifiOff className="h-6 w-6" aria-hidden="true" /> No connection</p>
                    <p className="mt-1 text-lg">Passes are not recorded until the tablet is connected again. Tell your supervisor.</p>
                  </div>
                )}
                {tabletLogin && <div className="flex flex-wrap items-center gap-3">
                  <p className="w-full text-lg text-white/80 sm:mr-2 sm:w-auto">No FOB with you?</p>
                  <Button type="button" variant="outline" className={GHOST} onClick={() => setScreen({ kind: "keypad" })}>
                    <Keyboard className="mr-2" aria-hidden="true" /> Type code
                  </Button>
                  <Button type="button" variant="outline" className={GHOST} onClick={() => setScreen({ kind: "camera" })}>
                    <QrCode className="mr-2" aria-hidden="true" /> Scan QR
                  </Button>
                </div>}
              </div>
            </div>
          );
        })()}

        {screen.kind === "keypad" && <KioskKeypad minLength={1} title="Type your code" placeholder="FOB number or TimeMoto ID"
          hint="No FOB yet? Type your TimeMoto user ID." onSubmit={(c) => { via.current = "keypad"; void lookUp(c); }} onCancel={() => setScreen({ kind: "idle" })} />}
        {screen.kind === "camera" && <KioskQrScanner onRead={(t) => { via.current = "qr"; void lookUp(t); }} onCancel={() => setScreen({ kind: "idle" })} />}

        {screen.kind === "busy" && (
          <div className="flex w-full flex-col items-center gap-5 py-8 text-center" role="status" aria-live="polite">
            <Loader2 className="h-16 w-16 animate-spin text-white/80" aria-hidden="true" />
            <p className="text-2xl font-semibold text-white sm:text-3xl">{screen.label}</p>
          </div>
        )}

        {screen.kind === "who" && (() => {
          const st = stateTag(screen.who, now);
          const actions = kioskPunches(screen.who.state, clocksHere(screen.who, clockEnabled) ?? false);
          return (
            <div className="grid w-full items-center gap-8 lg:grid-cols-[1fr_1.25fr] lg:gap-x-10 lg:gap-y-6">
              <div className="text-center lg:col-start-1 lg:row-start-1 lg:self-end lg:text-left">
                <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-an-navy sm:text-5xl">Hi, {screen.who.full_name.trim().split(/\s+/)[0]}</h1>
                <p className="mt-2 text-lg text-muted-foreground sm:text-xl">{screen.who.full_name}</p>
                <p className={cn("mt-6 inline-flex rounded-full px-4 py-1.5 text-lg font-semibold ring-1", st.tone)} data-testid="kiosk-state">{st.tag}</p>
                {st.detail && <p className="mt-2 text-lg text-muted-foreground">{st.detail}</p>}
              </div>
              <div className="flex flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                {actions.map((k) => {
                  const Icon = ICON[k];
                  return (
                    // `coarse:h-auto`: the Button base sets `coarse:h-12` on touch screens, which
                    // squashed these two-line buttons on the kiosk tablets (22/12/2026).
                    <Button key={k} type="button" onClick={() => punch(screen.fob, screen.who, k)}
                      className={cn("h-auto coarse:h-auto min-h-24 justify-start gap-4 whitespace-normal rounded-xl px-4 py-4 text-left sm:min-h-28 sm:gap-5 sm:px-6 sm:py-5 [&_svg]:!size-8 sm:[&_svg]:!size-10", TONE[k])}>
                      <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-lg sm:h-16 sm:w-16", TILE[k])}><Icon aria-hidden="true" /></span>
                      <span className="flex flex-col">
                        <span className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{PUNCH_LABEL[k]}</span>
                        <span className="text-base font-medium opacity-90 sm:text-lg">{MEANS[k]}</span>
                      </span>
                    </Button>
                  );
                })}
              </div>
              <div className="border-t border-an-line pt-6 text-center lg:col-start-1 lg:row-start-2 lg:self-start lg:text-left">
                <Button type="button" variant="outline" size="lg" className="h-14 coarse:h-14 border-an-line px-10 text-lg" onClick={() => setScreen({ kind: "idle" })}>
                  Not me
                </Button>
              </div>
            </div>
          );
        })()}

        {screen.kind === "ended" && (
          <div className="flex w-full flex-col gap-6" role="alert" data-testid="kiosk-shift-ended">
            <div>
              <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-an-navy sm:text-5xl">
                Hi, {screen.who.full_name.trim().split(/\s+/)[0]}. Your shift ended at {londonTime(screen.endedAt)}
              </h1>
              {/* Audit 26/12/2026, N6: with the TimeMoto backup on, somebody clocked in here
                  clocks out here; TimeMoto is the one that is not working. */}
              <p className="mt-3 text-xl text-muted-foreground sm:text-2xl">
                {clocksHere(screen.who, clockEnabled) && screen.who.state === "in"
                  ? "Going home? Clock out here. Nothing has been recorded yet."
                  : "Going home? Clock out on TimeMoto. Nothing has been recorded here."}
              </p>
            </div>
            <div className="flex flex-col gap-4 sm:flex-row">
              {clocksHere(screen.who, clockEnabled) && screen.who.state === "in" ? (
                <Button type="button" className={cn("h-16 coarse:h-16 flex-1 rounded-xl text-xl font-bold", TONE.clock_out)}
                  onClick={() => punch(screen.fob, screen.who, "clock_out")}>
                  Clock out
                </Button>
              ) : (
                <Button type="button" className="h-16 coarse:h-16 flex-1 rounded-xl bg-an-navy text-xl font-bold text-white hover:bg-an-navy-hover"
                  onClick={() => setScreen({ kind: "idle" })}>
                  I'm going home
                </Button>
              )}
              <Button type="button" className={cn("h-16 coarse:h-16 flex-1 rounded-xl text-xl font-bold [&_svg]:!size-6", TONE.break_start)}
                onClick={() => punch(screen.fob, screen.who, "break_start")}>
                <Coffee className="mr-2" aria-hidden="true" /> Still working: start break
              </Button>
            </div>
          </div>
        )}

        {screen.kind === "done" && (() => {
          const isBreak = screen.punch === "break_start" || screen.punch === "break_end";
          const standing = screen.punch === "break_end" ? breakStanding(screen.used, screen.allowance, screen.breaks) : "within";
          return (
            <div className="flex w-full flex-col items-start gap-5 text-left" role="status">
              <div className="flex items-center gap-4 sm:gap-6">
                <Check className="h-14 w-14 shrink-0 sm:h-24 sm:w-24" strokeWidth={3} aria-hidden="true" />
                <p className="font-figure text-4xl font-bold tabular-nums sm:text-6xl">{londonTime(screen.at)}</p>
              </div>
              <h1 className={BIG}>{DONE_TEXT[screen.punch]}</h1>
              <p className="text-2xl font-semibold sm:text-4xl">{screen.name}</p>
              {DONE_NOTE[screen.punch] && <p className="text-2xl font-medium sm:text-4xl sm:leading-snug">{DONE_NOTE[screen.punch]}</p>}
              {isBreak && (
                <p className={cn("text-xl font-semibold sm:text-3xl",
                  standing !== "within" && "rounded-xl bg-white px-4 py-3",
                  standing === "over" && "text-an-red",
                  standing === "tolerance" && "text-an-amber-ink")}>
                  {screen.punch === "break_start"
                    ? (screen.allowance - screen.used > 0
                        ? `You have ${minutesLabel(screen.allowance - screen.used)} of break left this shift`
                        : "You have no break time left this shift")
                    : doneBreakLine(screen.used, screen.allowance, screen.breaks)}
                </p>
              )}
              {screen.punch === "break_start" && (
                <p className="text-xl sm:text-2xl">
                  {station === "break_start" ? "Pass your FOB on the production floor when you come back."
                    : station === "breaks" ? "Pass your FOB here again when you are back."
                    : "Pass your FOB again when you come back."}
                </p>
              )}
              {boardNote && (
                <div className="w-full max-w-3xl rounded-xl bg-white px-5 py-4 text-an-navy" role="alert" data-testid="kiosk-not-on-board">
                  <p className="text-xl font-bold">{boardNote.title}</p>
                  <p className="text-lg">Your {isBreak ? "break is" : "punch is"} recorded. Tell your supervisor so the board can be put right.</p>
                </div>
              )}
            </div>
          );
        })()}

        {screen.kind === "error" && (
          <div className="flex w-full flex-col items-start gap-6 text-left" role="alert">
            <X className="h-14 w-14 sm:h-24 sm:w-24" strokeWidth={3} aria-hidden="true" />
            <h1 className={BIG}>{screen.title ?? "Not recorded"}</h1>
            <p className="max-w-4xl text-2xl font-medium leading-snug sm:text-4xl sm:leading-snug">{screen.message}</p>
            {/* "Not confirmed" tells them not to pass again, so its button must not say Try again. */}
            <Button type="button" variant="outline" className={cn(GHOST, "flex-none px-10")} onClick={() => setScreen({ kind: "idle" })}>
              {screen.title === "Not confirmed" ? "Back to start" : "Try again"}
            </Button>
          </div>
        )}
        {screen.kind === "lock" && screen.step === "station" && (
          <div className="flex w-full max-w-2xl flex-col items-center gap-6 text-center">
            <Lock className="h-14 w-14 text-an-navy" />
            <h1 className="text-4xl font-extrabold tracking-tight">Lock this tablet</h1>
            <p className="text-lg text-muted-foreground">
              This tablet starts and ends breaks. Locked, nobody can change it or leave the kiosk without the PIN.
              {centralPin ? " It unlocks with the office's kiosk PIN, set on Clock & breaks." : ""}
            </p>
            <div className="grid w-full gap-4">
              {(["breaks"] as const).map((s) => (
                <button key={s} type="button" onClick={() => setScreen({ ...screen, station: s })}
                  className={cn("flex h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 text-2xl font-bold transition",
                    screen.station === s ? "border-an-navy bg-muted" : "border-border text-muted-foreground hover:border-foreground/40")}>
                  <Coffee className="h-9 w-9 text-an-blue" />
                  {STATION_LABEL[s]}
                </button>
              ))}
            </div>
            <div className="flex gap-3">
              {centralPin ? (
                <Button type="button" size="lg" className="bg-an-navy text-white hover:bg-an-navy-hover"
                  onClick={() => { setLock(lockKioskCentral(screen.station)); setScreen({ kind: "idle" }); }}>
                  <Lock className="mr-2 h-5 w-5" /> Lock with the office PIN
                </Button>
              ) : (
                <Button type="button" size="lg" className="bg-an-navy text-white hover:bg-an-navy-hover" onClick={() => setScreen({ kind: "lock", step: "pin", station: screen.station })}>
                  Next: set a PIN
                </Button>
              )}
              <Button type="button" size="lg" variant="ghost" onClick={() => setScreen({ kind: "idle" })}>Cancel</Button>
            </div>
          </div>
        )}

        {screen.kind === "lock" && screen.step === "pin" && (
          <KioskKeypad masked minLength={MIN_PIN} maxLength={MAX_PIN} title="Choose a PIN" placeholder={`${MIN_PIN}–${MAX_PIN} digits`}
            hint={`Locks this tablet to ${STATION_LABEL[screen.station]}. Keep the PIN with the supervisors.`} submitLabel="Next"
            error={screen.error}
            onSubmit={(pin) => setScreen({ kind: "lock", step: "confirm", station: screen.station, pin })}
            onCancel={() => setScreen({ kind: "idle" })} />
        )}

        {screen.kind === "lock" && screen.step === "confirm" && (
          <KioskKeypad key="confirm" masked minLength={MIN_PIN} maxLength={MAX_PIN} title="Type the PIN again" placeholder="Same PIN" submitLabel="Lock"
            onSubmit={async (pin) => {
              if (pin !== screen.pin) { setScreen({ kind: "lock", step: "pin", station: screen.station, error: "The two PINs were different. Start again." }); return; }
              setLock(await lockKiosk(screen.station, pin));
              setScreen({ kind: "idle" });
            }}
            onCancel={() => setScreen({ kind: "idle" })} />
        )}

        {screen.kind === "unlock" && (
          <KioskKeypad key={`unlock-${screen.error ?? ""}`} masked minLength={MIN_PIN} maxLength={MAX_PIN} title="Unlock this tablet" placeholder={lock?.central ? "Office kiosk PIN" : "Supervisor PIN"}
            submitLabel="Unlock" error={screen.error}
            onSubmit={(pin) => { void tryUnlock(pin); }}
            onCancel={() => setScreen({ kind: "idle" })} />
        )}
        </div>
      </main>
      <footer className={cn("pb-4 text-center text-sm", flood ?? "text-muted-foreground")}>
        Something wrong with a punch? Ask your supervisor.
      </footer>
    </div>
  );
}
