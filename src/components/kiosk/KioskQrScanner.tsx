import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeScannerState, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Loader2, SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { qrboxFor } from "@/lib/scannerViewfinder";
import { quietInterruptedPlay } from "@/lib/videoPlayAbort";

/**
 * The break kiosk's camera (BLOCO 174). The tablet stands facing the person, so it opens
 * the FRONT camera and the badge is held up to the screen; the other camera is one tap
 * away. Reads one code and hands it back.
 *
 * Shut down the way the Stock scanner learnt to (StockScanOutDialog): handlers off the
 * video, then `stop()` gated on `getState()`, then `clear()`. Closing it before the video
 * has started is normal here (a badge read in the first frame, Cancel, Switch camera),
 * so the library's unwatched `play()` is kept from filing an UNHANDLED_REJECTION
 * (`quietInterruptedPlay`).
 */
async function closeScanner(s: Html5Qrcode, surface: HTMLVideoElement | null) {
  if (surface) { surface.onabort = null; surface.onerror = null; }
  try {
    if (s.getState() !== Html5QrcodeScannerState.NOT_STARTED) await s.stop();
  } catch { /* already down */ }
  try { s.clear(); } catch { /* ignore */ }
}

const READER_ID = "break-kiosk-qr-reader";

export function KioskQrScanner({ onRead, onCancel }: { onRead: (text: string) => void; onCancel: () => void }) {
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  const read = useRef(onRead);
  read.current = onRead;

  useEffect(() => {
    let cancelled = false;
    let scanner: Html5Qrcode | null = null;
    let surface: HTMLVideoElement | null = null;
    const release = quietInterruptedPlay(READER_ID);
    setStarting(true);
    setError(null);
    done.current = false;
    try {
      // QR only, and the browser's own detector where it has one (Chrome on Android):
      // faster and far better at a glossy or tilted card than the JavaScript decoder.
      scanner = new Html5Qrcode(READER_ID, {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
    } catch (e) {
      setStarting(false);
      setError((e as Error)?.message || "Could not open the camera");
      return release;
    }
    const s = scanner;
    s.start(
      { facingMode: facing },
      { fps: 15, qrbox: qrboxFor },
      (text) => {
        if (done.current) return;
        done.current = true;
        try { navigator.vibrate?.(80); } catch { /* not on every tablet */ }
        read.current(text);
      },
      () => { /* no code in frame */ },
    ).then(() => {
      surface = document.getElementById(READER_ID)?.querySelector("video") ?? null;
      if (cancelled) { void closeScanner(s, surface); return; }
      setStarting(false);
    }).catch((e: unknown) => {
      if (cancelled) return;
      setStarting(false);
      setError((e as Error)?.message || String(e) || "Camera unavailable");
    });
    return () => { cancelled = true; void closeScanner(s, surface); release(); };
  }, [facing]);

  return (
    <div className="flex w-full max-w-xl flex-col items-center gap-4">
      <h1 className="text-4xl font-extrabold tracking-tight">Show your QR badge</h1>
      <p className="text-xl text-muted-foreground">Hold the badge flat, about a hand's width from the camera.</p>
      <div className="relative w-full overflow-hidden rounded-2xl border bg-black" style={{ aspectRatio: "4 / 3" }}>
        <div id={READER_ID} className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
        {starting && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-white"><Loader2 className="h-12 w-12 animate-spin" /></div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-lg text-white">
            The camera did not open: {error}. Allow the camera for this site in the browser, or type your code.
          </div>
        )}
      </div>
      <div className="flex gap-3">
        <Button type="button" size="lg" variant="outline" className="[&_svg]:!size-5" onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>
          <SwitchCamera className="mr-2 h-5 w-5" /> Switch camera
        </Button>
        <Button type="button" size="lg" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
