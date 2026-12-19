import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Coffee, LogIn, LogOut, Play, Nfc, Loader2, CheckCircle2, XCircle, ArrowLeft, QrCode, Keyboard, Lock, LockOpen } from "lucide-react";
import brandMark from "@/assets/applied-nutrition-white.png";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { codeFromScan } from "@/lib/badgeSheet";
import { KioskKeypad } from "@/components/kiosk/KioskKeypad";
import { KioskQrScanner } from "@/components/kiosk/KioskQrScanner";
import { allowedPunches, londonTime, minutesLabel, PUNCH_LABEL, STATION_LABEL, stationOf, type PunchKind, type PunchState, type Station } from "@/lib/punches";
import { effectiveStation, lockKiosk, MAX_PIN, MIN_PIN, readKioskLock, unlockKiosk, type KioskLock } from "@/lib/kioskLock";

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
 * BLOCO 176: the tablet can be locked to its station (`kioskLock`). Locked, the address
 * no longer chooses the station and "Exit kiosk" is gone; holding the clock for three
 * seconds asks for the PIN that was set when it was locked. The screen wears the
 * Applied Nutrition navy and mark, in light colours whatever theme the login uses, so
 * every tablet in the building looks the same.
 */

type Who = { employee_id: string; full_name: string; state: PunchState; since: string | null; allowance_min: number; used_min: number };
type Screen =
  | { kind: "idle" }
  | { kind: "keypad" }
  | { kind: "camera" }
  | { kind: "busy"; fob: string }
  | { kind: "who"; fob: string; who: Who }
  | { kind: "done"; name: string; punch: PunchKind; at: string; allowance: number; used: number }
  | { kind: "error"; message: string }
  | { kind: "lock"; step: "station" | "pin" | "confirm"; station: KioskLock["station"]; pin?: string; error?: string }
  | { kind: "unlock"; error?: string };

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

function stateLine(who: Who, now: Date): string {
  if (who.state === "off") return "Not clocked in";
  const since = who.since ? Math.max(0, Math.floor((now.getTime() - new Date(who.since).getTime()) / 60000)) : 0;
  if (who.state === "break") return `On a break since ${londonTime(who.since)} · ${minutesLabel(since)} · ${minutesLabel(Math.max(0, who.allowance_min - who.used_min))} of break left`;
  return `Clocked in · last punch ${londonTime(who.since)}`;
}


/** The app's light palette, pinned on the kiosk so a dark-theme login does not darken it. */
const KIOSK_VARS = {
  "--background": "0 0% 100%",
  "--foreground": "222 47% 11%",
  "--card": "0 0% 100%",
  "--card-foreground": "222 47% 11%",
  "--muted": "220 33% 96%",
  "--muted-foreground": "220 9% 42%",
  "--accent": "222 60% 95%",
  "--accent-foreground": "222 47% 11%",
  "--border": "220 20% 87%",
  "--input": "220 20% 87%",
  "--primary": "222 82% 30%",
  "--primary-foreground": "0 0% 100%",
  "--ring": "222 82% 30%",
} as CSSProperties;

const STATION_TONE: Record<Station, { ring: string; icon: string; chip: string }> = {
  break_start: { ring: "bg-amber-100", icon: "text-amber-600", chip: "bg-amber-400 text-amber-950" },
  break_end: { ring: "bg-sky-100", icon: "text-sky-700", chip: "bg-sky-400 text-sky-950" },
  full: { ring: "bg-blue-100", icon: "text-[#0E338B]", chip: "bg-white text-[#0E338B]" },
};

const LONDON_DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" });
const UNLOCK_HOLD_MS = 3000;
const MAX_WRONG_PINS = 5;
const WRONG_PIN_PAUSE_MS = 60_000;

export default function BreakKioskPage() {
  const [params] = useSearchParams();
  const [lock, setLock] = useState<KioskLock | null>(() => readKioskLock());
  const station = effectiveStation(lock, stationOf(params.get("station")));
  const [screen, setScreen] = useState<Screen>({ kind: "idle" });
  const [now, setNow] = useState(() => new Date());
  const buffer = useRef("");
  const lastKey = useRef(0);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const wrongPins = useRef(0);
  const pausedUntil = useRef(0);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Back to the start on its own: a name left on screen is somebody else's punch waiting.
  useEffect(() => {
    if (screen.kind === "idle" || screen.kind === "busy") return;
    // The keypad, the camera and the lock pads wait longer: someone is typing or holding a badge up.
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

  // How the code arrived — the FOB reader, the camera or the keypad — goes on the punch,
  // so a supervisor can see when somebody keeps typing a number instead of passing a FOB.
  const via = useRef<"fob" | "qr" | "keypad">("fob");
  const punch = useCallback(async (fob: string, who: Who, kind: PunchKind) => {
    setScreen({ kind: "busy", fob });
    const { data, error } = await supabase.rpc("kiosk_punch", { p_fob: fob, p_kind: kind, p_device: `kiosk:${station}:${via.current}` });
    if (error) { setScreen({ kind: "error", message: error.message }); return; }
    const r = data as unknown as { punched_at: string; allowance_min: number; used_min: number };
    setScreen({ kind: "done", name: who.full_name, punch: kind, at: r.punched_at, allowance: r.allowance_min, used: r.used_min });
  }, [station]);

  const lookUp = useCallback(async (raw: string) => {
    const fob = codeFromScan(raw);
    setScreen({ kind: "busy", fob });
    const { data, error } = await supabase.rpc("kiosk_whois", { p_fob: fob });
    if (error) { setScreen({ kind: "error", message: error.message }); return; }
    if (!data) { setScreen({ kind: "error", message: `FOB ${fob} is not registered. Ask your supervisor to add it.` }); return; }
    const who = data as unknown as Who;
    // A fixed station punches on the pass, or says why it cannot.
    if (station === "break_start") {
      if (who.state === "break") {
        setScreen({ kind: "error", message: `${who.full_name}: already on a break since ${londonTime(who.since)}. End it on the production floor.` });
        return;
      }
      await punch(fob, who, "break_start");
      return;
    }
    if (station === "break_end") {
      if (who.state !== "break") {
        setScreen({ kind: "error", message: `${who.full_name}: not on a break. Start it at the reception.` });
        return;
      }
      await punch(fob, who, "break_end");
      return;
    }
    setScreen({ kind: "who", fob, who });
  }, [station, punch]);

  // The reader is a keyboard: digits fast, then Enter. A pause of more than a second
  // between keys starts a new number, so a stray key never glues onto the next FOB.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = Date.now();
      if (t - lastKey.current > 1000) buffer.current = "";
      lastKey.current = t;
      if (e.key === "Enter") {
        const fob = buffer.current.trim();
        buffer.current = "";
        const k = screenRef.current.kind;
        if (fob.length >= 4 && k !== "busy" && k !== "keypad" && k !== "lock" && k !== "unlock") { e.preventDefault(); via.current = "fob"; void lookUp(fob); }
        return;
      }
      if (e.key.length === 1 && /[0-9A-Za-z:]/.test(e.key)) buffer.current += e.key;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lookUp]);

  // Holding the clock: the way into the PIN pad on a locked tablet. Nothing on screen
  // says so, so a passer-by has no button to try.
  const hold = useRef<number | null>(null);
  const startHold = () => {
    if (!lock) return;
    if (hold.current) window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => { hold.current = null; setScreen({ kind: "unlock" }); }, UNLOCK_HOLD_MS);
  };
  const endHold = () => { if (hold.current) { window.clearTimeout(hold.current); hold.current = null; } };

  const tryUnlock = async (pin: string) => {
    if (Date.now() < pausedUntil.current) {
      setScreen({ kind: "unlock", error: "Too many wrong PINs. Wait a minute and try again." });
      return;
    }
    if (await unlockKiosk(pin)) {
      wrongPins.current = 0;
      setLock(null);
      setScreen({ kind: "idle" });
      return;
    }
    wrongPins.current += 1;
    if (wrongPins.current >= MAX_WRONG_PINS) {
      wrongPins.current = 0;
      pausedUntil.current = Date.now() + WRONG_PIN_PAUSE_MS;
      setScreen({ kind: "unlock", error: "Too many wrong PINs. Wait a minute and try again." });
      return;
    }
    setScreen({ kind: "unlock", error: "Wrong PIN" });
  };

  const tone = STATION_TONE[station];

  return (
    <div className="flex min-h-svh flex-col bg-[#0E338B] bg-[radial-gradient(ellipse_at_top,_#1d4fc4_0%,_#0E338B_45%,_#08215e_100%)] text-white" style={KIOSK_VARS}>
      <header className="grid grid-cols-3 items-center px-6 py-4 sm:px-10">
        <div className="flex items-center gap-4">
          <img src={brandMark} alt="Applied Nutrition" className="h-12 w-auto sm:h-16" draggable={false} />
          {!lock && (
            <Link to="/dashboard/breaks" className="hidden items-center gap-1 rounded-full border border-white/25 px-3 py-1 text-sm text-white/80 hover:bg-white/10 hover:text-white md:flex">
              <ArrowLeft className="h-4 w-4" /> Exit kiosk
            </Link>
          )}
        </div>
        <button
          type="button"
          className="mx-auto flex select-none flex-col items-center rounded-2xl px-4 py-1 focus:outline-none"
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={lock ? "Clock. Hold for three seconds to unlock this tablet" : "Clock"}
        >
          <span className="font-figure text-4xl font-bold tabular-nums sm:text-5xl">{londonTime(now.toISOString())}</span>
          <span className="text-xs uppercase tracking-[0.2em] text-white/70 sm:text-sm">{LONDON_DATE.format(now)}</span>
        </button>
        <div className="flex items-center justify-end gap-3">
          <span className={cn("rounded-full px-4 py-1.5 text-sm font-bold shadow-sm", tone.chip)}>{STATION_LABEL[station]}</span>
          {lock ? (
            <span className="flex items-center gap-1 text-sm text-white/70" title="This tablet is locked to its station"><Lock className="h-4 w-4" /> Locked</span>
          ) : (
            <Button type="button" size="sm" variant="ghost" className="text-white/80 hover:bg-white/10 hover:text-white"
              onClick={() => setScreen({ kind: "lock", step: "station", station: station === "full" ? "break_start" : station })}>
              <LockOpen className="mr-1 h-4 w-4" /> Lock tablet
            </Button>
          )}
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-6 sm:px-10">
        <section className="flex min-h-[60vh] w-full max-w-4xl items-center justify-center rounded-[2rem] bg-white p-8 text-slate-900 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)] sm:p-12">
        {screen.kind === "idle" && (
          <div className="flex flex-col items-center gap-6 text-center">
            <div className={cn("rounded-full p-10 ring-8 ring-white shadow-inner", tone.ring)}>
              {station === "break_start" ? <Coffee className={cn("h-24 w-24", tone.icon)} />
                : station === "break_end" ? <Play className={cn("h-24 w-24", tone.icon)} />
                : <Nfc className={cn("h-24 w-24", tone.icon)} />}
            </div>
            <h1 className="text-5xl font-extrabold tracking-tight text-[#0E338B] sm:text-6xl">
              {station === "break_start" ? "Start your break" : station === "break_end" ? "Back from break" : "Pass your FOB"}
            </h1>
            <p className="max-w-lg text-xl text-slate-600">
              {station === "break_start" ? "Pass your FOB on the reader as you leave. Your break starts now."
                : station === "break_end" ? "Pass your FOB on the reader as you come back in. Your break ends now."
                : "Hold your evacuation FOB on the reader to clock in, take a break or clock out."}
            </p>
            <div className="mt-2 grid w-full max-w-xl gap-4 sm:grid-cols-2">
              <Button type="button" variant="outline" className="h-28 rounded-2xl border-2 border-slate-200 text-2xl font-bold text-[#0E338B] hover:border-[#0E338B] hover:bg-blue-50 [&_svg]:!size-9" onClick={() => setScreen({ kind: "camera" })}>
                <QrCode className="mr-3 h-9 w-9" /> Scan QR code
              </Button>
              <Button type="button" variant="outline" className="h-28 rounded-2xl border-2 border-slate-200 text-2xl font-bold text-[#0E338B] hover:border-[#0E338B] hover:bg-blue-50 [&_svg]:!size-9" onClick={() => setScreen({ kind: "keypad" })}>
                <Keyboard className="mr-3 h-9 w-9" /> Type code
              </Button>
            </div>
          </div>
        )}

        {screen.kind === "keypad" && <KioskKeypad onSubmit={(c) => { via.current = "keypad"; void lookUp(c); }} onCancel={() => setScreen({ kind: "idle" })} />}
        {screen.kind === "camera" && <KioskQrScanner onRead={(t) => { via.current = "qr"; void lookUp(t); }} onCancel={() => setScreen({ kind: "idle" })} />}

        {screen.kind === "busy" && <Loader2 className="h-20 w-20 animate-spin text-[#0E338B]" aria-label="Working" />}

        {screen.kind === "who" && (
          <div className="flex w-full max-w-3xl flex-col items-center gap-8 text-center">
            <div>
              <h1 className="text-5xl font-extrabold tracking-tight text-[#0E338B]">{screen.who.full_name}</h1>
              <p className={cn("mt-3 text-2xl", screen.who.state === "break" ? "text-amber-600" : "text-slate-600")}>
                {stateLine(screen.who, now)}
              </p>
            </div>
            <div className={cn("grid w-full gap-4", allowedPunches(screen.who.state).length > 1 ? "sm:grid-cols-2" : "max-w-md")}>
              {allowedPunches(screen.who.state).map((k) => {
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
            <h1 className="text-5xl font-extrabold tracking-tight text-[#0E338B]">{DONE_TEXT[screen.punch]}</h1>
            <p className="text-3xl">{screen.name} · {londonTime(screen.at)}</p>
            {(screen.punch === "break_start" || screen.punch === "break_end") && (
              <p className={cn("text-2xl font-semibold", screen.used > screen.allowance ? "text-destructive" : "")}>
                {screen.punch === "break_start"
                  ? (screen.allowance - screen.used > 0
                      ? `You have ${minutesLabel(screen.allowance - screen.used)} of break left this shift`
                      : "You have no break time left this shift")
                  : screen.used > screen.allowance
                    ? `Break used: ${minutesLabel(screen.used)} of ${minutesLabel(screen.allowance)} — over by ${minutesLabel(screen.used - screen.allowance)}`
                    : `Break used: ${minutesLabel(screen.used)} of ${minutesLabel(screen.allowance)} · ${minutesLabel(screen.allowance - screen.used)} left`}
              </p>
            )}
            {screen.punch === "break_start" && (
              <p className="text-xl text-slate-600">
                {station === "break_start" ? "Pass your FOB on the production floor when you come back." : "Pass your FOB again when you come back."}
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
            <Lock className="h-16 w-16 text-[#0E338B]" />
            <h1 className="text-4xl font-extrabold tracking-tight text-[#0E338B]">Lock this tablet</h1>
            <p className="text-lg text-slate-600">Pick the one job this tablet does. Locked, nobody can switch it or leave the kiosk without the PIN.</p>
            <div className="grid w-full gap-4 sm:grid-cols-2">
              {(["break_start", "break_end"] as const).map((s) => (
                <button key={s} type="button" onClick={() => setScreen({ ...screen, station: s })}
                  className={cn("flex h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 text-2xl font-bold transition",
                    screen.station === s ? "border-[#0E338B] bg-blue-50 text-[#0E338B]" : "border-slate-200 text-slate-700 hover:border-slate-400")}>
                  {s === "break_start" ? <Coffee className="h-9 w-9 text-amber-600" /> : <Play className="h-9 w-9 text-sky-700" />}
                  {STATION_LABEL[s]}
                </button>
              ))}
            </div>
            <div className="flex gap-3">
              <Button type="button" size="lg" className="bg-[#0E338B] text-white hover:bg-[#0b2a73]" onClick={() => setScreen({ kind: "lock", step: "pin", station: screen.station })}>
                Next: set a PIN
              </Button>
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
          <KioskKeypad key={`unlock-${screen.error ?? ""}`} masked minLength={MIN_PIN} maxLength={MAX_PIN} title="Unlock this tablet" placeholder="Supervisor PIN"
            submitLabel="Unlock" error={screen.error}
            onSubmit={(pin) => { void tryUnlock(pin); }}
            onCancel={() => setScreen({ kind: "idle" })} />
        )}
        </section>
      </main>

      <footer className="flex items-center justify-between px-6 pb-4 text-xs text-white/60 sm:px-10">
        <span>Applied Nutrition · Clock &amp; Breaks</span>
        <span>{lock ? "Locked to this station" : "Hold your FOB on the reader"}</span>
      </footer>
    </div>
  );
}
