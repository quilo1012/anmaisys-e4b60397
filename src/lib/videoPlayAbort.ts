/**
 * html5-qrcode starts its camera with `video.play()` and never looks at the promise
 * (`camera/core-impl.js`, `setupSurface` and `resume`). When the scanner is closed
 * before the video has started — the badge read in the first frame, Cancel pressed,
 * the camera switched, the kiosk screen changed — the browser removes the video and
 * rejects that promise with an AbortError: "The play() request was interrupted because
 * the media was removed from the document". Nobody is listening, so it lands in
 * `unhandledrejection` and Root Diagnostics files an UNHANDLED_REJECTION
 * (/kiosk/breaks, 20/12/2026 20:46). Nothing is broken: the video was meant to go.
 *
 * While a scanner is mounted, `play()` on a video inside its container gets a handler
 * that drops exactly that AbortError. Any other refusal (NotAllowedError, a missing
 * camera) is re-thrown, so it is still reported. Videos anywhere else are untouched.
 * Counted, so two scanners can hold it at once; the original `play` is back when the
 * last one lets go.
 */

const containers = new Map<string, number>();
let original: HTMLMediaElement["play"] | null = null;

function isOurs(el: Element): boolean {
  for (const id of containers.keys()) {
    if (el.closest(`#${CSS.escape(id)}`)) return true;
  }
  return false;
}

export function isPlayInterrupted(e: unknown): boolean {
  return !!e && typeof e === "object" && (e as { name?: unknown }).name === "AbortError";
}

/** Quiet the interrupted-play rejection for videos inside `#containerId`. Returns the release. */
export function quietInterruptedPlay(containerId: string): () => void {
  if (typeof HTMLMediaElement === "undefined") return () => {};
  if (!original) {
    const base = HTMLMediaElement.prototype.play;
    original = base;
    HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
      const p = base.call(this);
      if (p && typeof p.catch === "function" && isOurs(this)) {
        p.catch((e: unknown) => { if (!isPlayInterrupted(e)) throw e; });
      }
      return p;
    };
  }
  containers.set(containerId, (containers.get(containerId) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const n = (containers.get(containerId) ?? 1) - 1;
    if (n > 0) containers.set(containerId, n); else containers.delete(containerId);
    if (containers.size === 0 && original) {
      HTMLMediaElement.prototype.play = original;
      original = null;
    }
  };
}
