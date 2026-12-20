import { describe, it, expect, afterEach, vi } from "vitest";
import { quietInterruptedPlay } from "./videoPlayAbort";

/**
 * /kiosk/breaks, 20/12/2026 20:46: "The play() request was interrupted because the media
 * was removed from the document" filed as UNHANDLED_REJECTION. html5-qrcode calls
 * `video.play()` and drops the promise; closing the scanner early rejects it.
 */

const abort = () => Object.assign(new Error("The play() request was interrupted because the media was removed from the document."), { name: "AbortError" });
const denied = () => Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });

let base: HTMLMediaElement["play"];
function fakePlay(reject: () => Error) {
  base = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { return Promise.reject(reject()); };
}

function videoIn(id: string) {
  const box = document.createElement("div");
  box.id = id;
  const v = document.createElement("video");
  box.append(v);
  document.body.append(box);
  return v;
}

async function unhandledDuring(run: () => void): Promise<unknown[]> {
  const seen: unknown[] = [];
  const onUnhandled = (reason: unknown) => { seen.push(reason); };
  process.on("unhandledRejection", onUnhandled);
  const listeners = process.listeners("unhandledRejection").filter((l) => l !== onUnhandled);
  for (const l of listeners) process.off("unhandledRejection", l);
  try {
    run();
    await new Promise((r) => setTimeout(r, 20));
  } finally {
    process.off("unhandledRejection", onUnhandled);
    for (const l of listeners) process.on("unhandledRejection", l);
  }
  return seen;
}

afterEach(() => {
  if (base) HTMLMediaElement.prototype.play = base;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("quietInterruptedPlay", () => {
  it("drops the interrupted-play AbortError of a video inside the scanner", async () => {
    fakePlay(abort);
    const release = quietInterruptedPlay("break-kiosk-qr-reader");
    const v = videoIn("break-kiosk-qr-reader");
    const seen = await unhandledDuring(() => { void v.play(); });
    release();
    expect(seen).toEqual([]);
  });

  it("still lets any other refusal through", async () => {
    fakePlay(denied);
    const release = quietInterruptedPlay("break-kiosk-qr-reader");
    const v = videoIn("break-kiosk-qr-reader");
    const seen = await unhandledDuring(() => { void v.play(); });
    release();
    expect(seen.map((e) => (e as Error).name)).toEqual(["NotAllowedError"]);
  });

  it("leaves videos outside the scanner alone, and puts play back on release", async () => {
    fakePlay(abort);
    const patched = HTMLMediaElement.prototype.play;
    const release = quietInterruptedPlay("break-kiosk-qr-reader");
    expect(HTMLMediaElement.prototype.play).not.toBe(patched);
    const other = videoIn("somewhere-else");
    const seen = await unhandledDuring(() => { void other.play(); });
    expect(seen.map((e) => (e as Error).name)).toEqual(["AbortError"]);
    release();
    expect(HTMLMediaElement.prototype.play).toBe(patched);
  });

  it("two scanners share it; the last release restores play", () => {
    fakePlay(abort);
    const patched = HTMLMediaElement.prototype.play;
    const a = quietInterruptedPlay("a");
    const b = quietInterruptedPlay("b");
    a();
    expect(HTMLMediaElement.prototype.play).not.toBe(patched);
    b();
    expect(HTMLMediaElement.prototype.play).toBe(patched);
  });
});
