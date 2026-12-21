import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Coffee, LogIn, LogOut, Play, Nfc, Loader2, CheckCircle2, XCircle, ArrowLeft, QrCode, Keyboard, Lock, LockOpen, LogOut as SignOutIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { codeFromScan } from "@/lib/badgeSheet";
import { createFobReader } from "@/lib/fobReader";
import { breakStanding, toleranceMin } from "@/lib/breakRule";
import { isRepeatPass, kioskBeep, kioskErrorText } from "@/lib/kioskFeedback";
import brandLogo from "@/assets/applied-nutrition-white.png";
import { KioskKeypad } from "@/components/kiosk/KioskKeypad";
import { KioskQrScanner } from "@/components/kiosk/KioskQrScanner";
import { kioskPunches, breaksStationPass, londonTime, MIN_BREAK_BEFORE_END_MIN, minutesLabel, PUNCH_LABEL, STATION_LABEL, stationOf, type PunchKind, type PunchState, type Station } from "@/lib/punches";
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

type Who = { employee_id: string; full_name: string; state: PunchState; since: string | null; allowance_min: number; used_min: number; breaks?: number };
type Screen =
  | { kind: "idle" }
  | { kind: "keypad" }
  | { kind: "camera" }
  | { kind: "busy"; fob: string }
  | { kind: "who"; fob: string; who: Who }
  | { kind: "done"; name: string; punch: PunchKind; at: string; allowance: number; used: number; breaks: number }
  | { kind: "error"; message: string }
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
const MESSAGE_TIMEOUT_MS = 4_000;

const ICON: Record<PunchKind, React.ComponentType<{ className?: string }>> = {
  clock_in: LogIn,
  break_start: Coffee,
  break_end: Play,
  clock_out: LogOut,
};

const TONE: Record<PunchKind, string> = {
  clock_in: "bg-emerald-600 hover:bg-emerald-700 text-white",
  break_start: "bg-amber-500 hover:bg-amber-600 text-black",
  break_end: "bg-sky-600 hover:bg-sky-700 text-white",
  clock_out: "bg-slate-700 hover:bg-slate-800 text-white",
};

const DONE_TEXT: Record<PunchKind, string> = {
  clock_in: "Clocked in",
  break_start: "Break started",
  break_end: "Break ended",
  clock_out: "Clocked out",
};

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

function stateLine(who: Who, now: Date): string {
  if (who.state === "off") return "Not clocked in";
  const since = who.since ? Math.max(0, Math.floor((now.getTime() - new Date(who.since).getTime()) / 60000)) : 0;
  if (who.state === "break") return `On a break since ${londonTime(who.since)} · ${minutesLabel(since)} · ${minutesLabel(Math.max(0, who.allowance_min - who.used_min))} of break left`;
  return `Clocked in · last punch ${londonTime(who.since)}`;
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
  // Whatever goes wrong with this read, the kiosk carries on with breaks only. It is
  // read again on every pass, so the office turning the TimeMoto backup on or off
  // reaches the tablet at the next FOB, with nobody touching it.
  const readClockEnabled = useCallback(async (): Promise<boolean> => {
    try {
      const { data, error } = await supabase.from("punch_settings").select("clock_punches_enabled").eq("id", true).maybeSingle();
      const on = !error && !!data?.clock_punches_enabled;
      setClockEnabled(on);
      return on;
    } catch {
      setClockEnabled(false);
      return false;
    }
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

  // Whether the tablet is online, so "Reader ready" never shows when a pass cannot reach the server.
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  // Back to the start on its own: a name left on screen is somebody else's punch waiting.
  useEffect(() => {
    if (screen.kind === "idle" || screen.kind === "busy") return;
    // The keypad, the camera and the PIN pads wait longer: someone is typing or holding a badge up.
    if (screen.kind === "keypad" || screen.kind === "camera" || screen.kind === "lock" || screen.kind === "unlock") {
      const t = window.setTimeout(() => setScreen({ kind: "idle" }), 60_000);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setScreen({ kind: "idle" }), screen.kind === "who" ? PERSON_TIMEOUT_MS : MESSAGE_TIMEOUT_MS);
    return () => window.clearTimeout(t);
  }, [screen]);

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
    setScreen({ kind: "busy", fob });
    const { data, error } = await supabase.rpc("kiosk_punch", { p_fob: fob, p_kind: kind, p_device: `kiosk:${station}:${via.current}` });
    if (error) { fail(kioskErrorText(error.message)); return; }
    // `breaks` arrives from BLOCO 186; before it, no tolerance is counted.
    const r = data as unknown as { punched_at: string; allowance_min: number; used_min: number; breaks?: number };
    lastDone.current = { code: passKey(fob), at: Date.now() };
    kioskBeep("ok");
    setScreen({ kind: "done", name: who.full_name, punch: kind, at: r.punched_at, allowance: r.allowance_min, used: r.used_min, breaks: r.breaks ?? 0 });
  }, [station, fail]);

  const lookUp = useCallback(async (raw: string) => {
    const fob = codeFromScan(raw);
    if (isRepeatPass(passKey(fob), lastDone.current, Date.now())) return;
    setScreen({ kind: "busy", fob });
    const [{ data, error }, clockOn] = await Promise.all([supabase.rpc("kiosk_whois", { p_fob: fob }), readClockEnabled()]);
    if (error) { fail(kioskErrorText(error.message)); return; }
    if (!data) { fail(`${fob} is not a registered FOB or TimeMoto ID. Ask your supervisor to add it.`); return; }
    const who = data as unknown as Who;
    // A fixed station punches on the pass, or says why it cannot.
    if (station === "break_start") {
      if (who.state === "break") {
        fail(`${who.full_name}: already on a break since ${londonTime(who.since)}. End it on the production floor.`);
        return;
      }
      await punch(fob, who, "break_start");
      return;
    }
    if (station === "breaks") {
      // TimeMoto backup on: someone not on a break chooses (clock in, break, clock out).
      const does = breaksStationPass(who.state, who.since, new Date(), clockOn);
      if (does === "ask") {
        setScreen({ kind: "who", fob, who });
        return;
      }
      if (does === "too_soon") {
        fail(`${who.full_name}: your break started at ${londonTime(who.since)}. Pass again after ${MIN_BREAK_BEFORE_END_MIN} minutes to end it.`);
        return;
      }
      await punch(fob, who, does);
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
  }, [station, punch, fail, readClockEnabled]);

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

  const accent = station === "break_start" ? "bg-amber-500" : station === "break_end" || station === "breaks" ? "bg-sky-600" : "bg-emerald-600";
  return (
    <div className="flex min-h-svh flex-col bg-muted/40 text-foreground"
      // On an iPad, Safari lets a page take the focus only from a touch. One touch
      // anywhere off the buttons readies the catcher for a keyboard-mode reader.
      onPointerDown={(e) => {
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
      <header className="grid grid-cols-3 items-center bg-[#162636] px-6 py-4 text-white sm:px-10">
        <img src={brandLogo} alt="Applied Nutrition" className="h-11 w-auto sm:h-14" />
        <button
          type="button"
          className="mx-auto select-none text-center focus:outline-none"
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={lock ? "Clock. Hold for three seconds to unlock this tablet" : "Clock"}
        >
          <div className="font-figure text-4xl font-bold tabular-nums sm:text-5xl">{londonTime(now.toISOString())}</div>
          <div className="text-sm text-white/70">{londonDate(now)}</div>
        </button>
        <div className="flex flex-col items-end gap-1">
          <span className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", accent, station === "break_start" ? "text-black" : "text-white")}>
            {STATION_LABEL[station]}
          </span>
          {clockEnabled && (station === "breaks" || station === "full") && (
            <span className="rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold text-black" data-testid="kiosk-timemoto-backup">
              TimeMoto backup · clock in &amp; out here
            </span>
          )}
          {lock ? (
            <span className="flex items-center gap-1 text-xs text-white/60" title="This tablet is locked to its station">
              <Lock className="h-3 w-3" /> Locked to this station
            </span>
          ) : (
            <div className="flex items-center gap-3 text-xs">
              <button type="button" className="flex items-center gap-1 text-white/70 hover:text-white"
                onClick={() => { void checkCentralPin(); setScreen({ kind: "lock", step: "station", station: station === "full" ? "breaks" : station }); }}>
                <LockOpen className="h-3 w-3" /> Lock tablet
              </button>
              {tabletLogin ? (
                <button type="button" className="flex items-center gap-1 text-white/50 hover:text-white"
                  onClick={async () => { await signOut("kiosk sign-out"); window.location.replace("/login"); }}>
                  <SignOutIcon className="h-3 w-3" /> Sign out
                </button>
              ) : (
                <Link to="/dashboard/breaks" className="flex items-center gap-1 text-white/50 hover:text-white">
                  <ArrowLeft className="h-3 w-3" /> Exit kiosk
                </Link>
              )}
            </div>
          )}
        </div>
      </header>
      <div className={cn("h-1.5", accent)} />

      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="flex w-full max-w-4xl flex-col items-center rounded-3xl bg-card p-6 shadow-sm ring-1 ring-border sm:p-12">
        {screen.kind === "idle" && (
          <div className="flex w-full flex-col items-center gap-6 text-center">
            <div className={cn("rounded-full p-8",
              station === "break_start" ? "bg-amber-500/15" : station === "break_end" || station === "breaks" ? "bg-sky-600/15" : "bg-emerald-600/10")}>
              {station === "break_start" ? <Coffee className="h-20 w-20 text-amber-600" />
                : station === "break_end" ? <Play className="h-20 w-20 text-sky-700" />
                : station === "breaks" ? <Coffee className="h-20 w-20 text-sky-700" />
                : <Nfc className="h-20 w-20 text-emerald-700" />}
            </div>
            <div>
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                {station === "break_start" ? "Start your break" : station === "break_end" ? "Back from break" : station === "breaks" ? (clockEnabled ? "Clock in · Breaks · Clock out" : "Break out · Break in") : "Pass your FOB"}
              </h1>
              <p className="mx-auto mt-3 max-w-lg text-lg text-muted-foreground sm:text-xl">
                {station === "break_start" ? "Hold your FOB on the reader as you leave. Your break starts now."
                  : station === "break_end" ? "Hold your FOB on the reader as you come back in. Your break ends now."
                  : station === "breaks" ? (clockEnabled
                    ? "TimeMoto is not working: pass your FOB here to clock in when you arrive, for your breaks, and to clock out when you go home."
                    : "Pass your FOB as you leave the floor and again when you are back, ready to work. The system knows which.")
                  : "Hold your FOB on the reader to clock in, take a break or clock out."}
              </p>
            </div>
            {online ? (
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-600" />
                </span>
                Reader ready
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-full bg-destructive/10 px-4 py-1.5 text-sm font-semibold text-destructive" role="alert">
                <span className="inline-flex h-2.5 w-2.5 rounded-full bg-destructive" />
                No connection — check the tablet's wifi. Passes will not be recorded.
              </div>
            )}
            <div className="flex w-full max-w-xl items-center gap-4 text-sm uppercase tracking-widest text-muted-foreground">
              <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
            </div>
            <div className="grid w-full max-w-xl gap-4 sm:grid-cols-2">
              <Button type="button" className="h-24 rounded-2xl bg-[#162636] text-xl font-bold text-white hover:bg-[#22384d] [&_svg]:!size-8" onClick={() => setScreen({ kind: "camera" })}>
                <QrCode className="mr-3 h-8 w-8" /> Scan QR badge
              </Button>
              <Button type="button" variant="outline" className="h-24 rounded-2xl text-xl font-bold [&_svg]:!size-8" onClick={() => setScreen({ kind: "keypad" })}>
                <Keyboard className="mr-3 h-8 w-8" /> Type code
              </Button>
            </div>
          </div>
        )}

        {screen.kind === "keypad" && <KioskKeypad minLength={1} title="Type your code" placeholder="FOB number or TimeMoto ID"
          hint="No FOB yet? Type your TimeMoto user ID." onSubmit={(c) => { via.current = "keypad"; void lookUp(c); }} onCancel={() => setScreen({ kind: "idle" })} />}
        {screen.kind === "camera" && <KioskQrScanner onRead={(t) => { via.current = "qr"; void lookUp(t); }} onCancel={() => setScreen({ kind: "idle" })} />}

        {screen.kind === "busy" && <Loader2 className="h-20 w-20 animate-spin text-primary" aria-label="Working" />}

        {screen.kind === "who" && (
          <div className="flex w-full max-w-3xl flex-col items-center gap-8 text-center">
            <div>
              <h1 className="text-5xl font-extrabold tracking-tight">{screen.who.full_name}</h1>
              <p className={cn("mt-3 text-2xl", screen.who.state === "break" ? "text-amber-600" : "text-muted-foreground")}>
                {stateLine(screen.who, now)}
              </p>
            </div>
            <div className={cn("grid w-full gap-4", kioskPunches(screen.who.state, clockEnabled).length > 1 ? "sm:grid-cols-2" : "max-w-md")}>
              {kioskPunches(screen.who.state, clockEnabled).map((k) => {
                const Icon = ICON[k];
                return (
                  <Button key={k} type="button" onClick={() => punch(screen.fob, screen.who, k)}
                    className={cn("h-36 rounded-2xl text-3xl font-bold shadow-sm [&_svg]:!size-10", TONE[k])}>
                    <Icon className="mr-3 h-10 w-10" /> {PUNCH_LABEL[k]}
                  </Button>
                );
              })}
            </div>
            <Button type="button" variant="ghost" size="lg" onClick={() => setScreen({ kind: "idle" })}>Not me — cancel</Button>
          </div>
        )}

        {screen.kind === "done" && (
          <div className="flex flex-col items-center gap-5 text-center" role="status">
            <CheckCircle2 className="h-28 w-28 text-emerald-600" />
            <h1 className="text-5xl font-extrabold tracking-tight">{DONE_TEXT[screen.punch]}</h1>
            <p className="text-3xl">{screen.name} · {londonTime(screen.at)}</p>
            {(screen.punch === "break_start" || screen.punch === "break_end") && (
              <p className={cn("text-2xl font-semibold",
                screen.punch === "break_end" && breakStanding(screen.used, screen.allowance, screen.breaks) === "over" && "text-destructive",
                screen.punch === "break_end" && breakStanding(screen.used, screen.allowance, screen.breaks) === "tolerance" && "text-amber-600")}>
                {screen.punch === "break_start"
                  ? (screen.allowance - screen.used > 0
                      ? `You have ${minutesLabel(screen.allowance - screen.used)} of break left this shift`
                      : "You have no break time left this shift")
                  : doneBreakLine(screen.used, screen.allowance, screen.breaks)}
              </p>
            )}
            {screen.punch === "break_start" && (
              <p className="text-xl text-muted-foreground">
                {station === "break_start" ? "Pass your FOB on the production floor when you come back."
                  : station === "breaks" ? "Pass your FOB here again when you are back."
                  : "Pass your FOB again when you come back."}
              </p>
            )}
          </div>
        )}

        {screen.kind === "error" && (
          <div className="flex flex-col items-center gap-5 text-center" role="alert">
            <XCircle className="h-28 w-28 text-destructive" />
            <h1 className="text-4xl font-extrabold tracking-tight">{screen.message}</h1>
            <Button type="button" size="lg" variant="outline" onClick={() => setScreen({ kind: "idle" })}>OK</Button>
          </div>
        )}
        {screen.kind === "lock" && screen.step === "station" && (
          <div className="flex w-full max-w-2xl flex-col items-center gap-6 text-center">
            <Lock className="h-14 w-14 text-[#162636]" />
            <h1 className="text-4xl font-extrabold tracking-tight">Lock this tablet</h1>
            <p className="text-lg text-muted-foreground">
              This tablet starts and ends breaks. Locked, nobody can change it or leave the kiosk without the PIN.
              {centralPin ? " It unlocks with the office's kiosk PIN, set on Clock & breaks." : ""}
            </p>
            <div className="grid w-full gap-4">
              {(["breaks"] as const).map((s) => (
                <button key={s} type="button" onClick={() => setScreen({ ...screen, station: s })}
                  className={cn("flex h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 text-2xl font-bold transition",
                    screen.station === s ? "border-[#162636] bg-muted" : "border-border text-muted-foreground hover:border-foreground/40")}>
                  <Coffee className="h-9 w-9 text-sky-700" />
                  {STATION_LABEL[s]}
                </button>
              ))}
            </div>
            <div className="flex gap-3">
              {centralPin ? (
                <Button type="button" size="lg" className="bg-[#162636] text-white hover:bg-[#22384d]"
                  onClick={() => { setLock(lockKioskCentral(screen.station)); setScreen({ kind: "idle" }); }}>
                  <Lock className="mr-2 h-5 w-5" /> Lock with the office PIN
                </Button>
              ) : (
                <Button type="button" size="lg" className="bg-[#162636] text-white hover:bg-[#22384d]" onClick={() => setScreen({ kind: "lock", step: "pin", station: screen.station })}>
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
      <footer className="pb-4 text-center text-xs text-muted-foreground">
        Applied Nutrition · Clock &amp; breaks · Something wrong? Ask your supervisor.
      </footer>
    </div>
  );
}
