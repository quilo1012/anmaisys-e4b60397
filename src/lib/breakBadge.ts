import { brandedQrSvg } from "@/lib/brandedQr";

/**
 * The Applied Nutrition Break Badge (BLOCO 177): one card, drawn the same everywhere —
 * on the employee's phone (My Break Badge), in the PNG they download, and on the sheet
 * the office prints.
 *
 * Dark navy band with the AN | APPLIED NUTRITION mark and "BREAK BADGE"; white body
 * with the QR on the left and the name and 10-digit code on the right.
 *
 * The QR holds exactly the 10 digits and nothing else: that is what the FOB reader and
 * the keypad give the kiosk, and the kiosk (`codeFromScan`) reads it the same way.
 * Square modules, error correction H, the AN mark in the middle.
 *
 * Drawn as one SVG in system fonts, so the PNG made from it in the browser looks like
 * the screen and the print looks like both.
 */

const NS = "http://www.w3.org/2000/svg";
export const BADGE_W = 1050;
export const BADGE_H = 640;
/** The upright card for a phone held in portrait (My Break Badge on a narrow screen). */
export const PORTRAIT_W = 640;
export const PORTRAIT_H = 1000;
export type BadgeLayout = "landscape" | "portrait";
export const badgeSize = (layout: BadgeLayout) => (layout === "portrait" ? { w: PORTRAIT_W, h: PORTRAIT_H } : { w: BADGE_W, h: BADGE_H });
const HEADER_H = 140;
const BAND = "#162636"; // Applied Nutrition navy, the sidebar and the printed badge
const INK = "#111827";
const GREY = "#6B7280";
export const BADGE_HINT = "Scan at the break kiosk, pass your FOB, or type the code.";

/** A badge code: exactly ten digits. */
export function isBadgeCode(code: string | null | undefined): code is string {
  return typeof code === "string" && /^\d{10}$/.test(code);
}

/** A name that fits the column: one line, or two split at a space, smaller when long. */
export function nameLines(name: string): { lines: string[]; size: number } {
  const n = name.trim().replace(/\s+/g, " ");
  if (n.length <= 18) return { lines: [n], size: 56 };
  if (n.length <= 22) return { lines: [n], size: 46 };
  const mid = Math.floor(n.length / 2);
  let cut = -1;
  for (let i = 0; i <= mid; i++) {
    if (n[mid - i] === " ") { cut = mid - i; break; }
    if (n[mid + i] === " ") { cut = mid + i; break; }
  }
  if (cut < 0) return { lines: [n.length > 30 ? `${n.slice(0, 29)}…` : n], size: 36 };
  const a = n.slice(0, cut), b = n.slice(cut + 1);
  const long = Math.max(a.length, b.length);
  return { lines: [a, b.length > 24 ? `${b.slice(0, 23)}…` : b], size: long <= 20 ? 44 : 38 };
}

export interface BadgeArt {
  /** The AN mark for the middle of the QR (a data: URL for print and PNG). */
  mark?: string | null;
  /** The white AN | APPLIED NUTRITION wordmark for the band. */
  wordmark?: string | null;
}

/**
 * `strict` (the default, and always for My Break Badge) refuses anything but ten digits.
 * The office's printed sheet passes `strict: false`, because a FOB registered from its
 * own printed number can be shorter, and that number is still what the kiosk knows.
 */
export function breakBadgeSvg(
  d: Document,
  person: { name: string; code: string },
  art: BadgeArt = {},
  { strict = true, layout = "landscape" }: { strict?: boolean; layout?: BadgeLayout } = {},
): SVGSVGElement {
  const { w: W, h: H } = badgeSize(layout);
  const portrait = layout === "portrait";
  if (strict ? !isBadgeCode(person.code) : !/^[0-9A-Z]{1,16}$/.test(person.code)) throw new Error("A break badge code is exactly 10 digits");
  const el = <K extends string>(tag: K, attrs: Record<string, string | number>, text?: string) => {
    const n = d.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const svg = el("svg", {
    xmlns: NS, viewBox: `0 0 ${W} ${H}`, width: W, height: H,
    role: "img", "aria-label": `Break badge for ${person.name}, code ${person.code}`,
  }) as SVGSVGElement;
  const r = 30;
  const sans = "Arial, Helvetica, sans-serif";
  svg.appendChild(el("rect", { x: 1.5, y: 1.5, width: W - 3, height: H - 3, rx: r, fill: "#fff", stroke: "#CBD2DD", "stroke-width": 3 }));
  // The band: top corners rounded with the card, bottom edge straight.
  svg.appendChild(el("path", {
    d: `M1.5 ${HEADER_H}V${1.5 + r}a${r} ${r} 0 0 1 ${r} ${-r}H${W - 1.5 - r}a${r} ${r} 0 0 1 ${r} ${r}V${HEADER_H}z`,
    fill: BAND,
  }));
  if (art.wordmark) {
    // The wordmark file has a wide transparent margin; this box shows the mark ~70 px tall.
    const img = el("image", { x: portrait ? 26 : 34, y: 8, width: 310, height: 124, preserveAspectRatio: "xMinYMid meet" });
    img.setAttribute("href", art.wordmark);
    svg.appendChild(img);
  } else {
    svg.appendChild(el("text", { x: 60, y: 84, fill: "#fff", "font-family": sans, "font-weight": 800, "font-size": portrait ? 26 : 34, "letter-spacing": 2 }, "APPLIED NUTRITION"));
  }
  svg.appendChild(el("text", {
    x: W - (portrait ? 44 : 58), y: 82, "text-anchor": "end", fill: "#fff",
    "font-family": sans, "font-weight": 700, "font-size": portrait ? 24 : 30, "letter-spacing": portrait ? 4 : 6,
  }, "BREAK BADGE"));

  const qr = brandedQrSvg(d, person.code, art.mark, "square");
  const qrSize = portrait ? 440 : 410;
  qr.setAttribute("x", String(portrait ? (W - qrSize) / 2 : 70));
  qr.setAttribute("y", String(portrait ? 180 : 178));
  qr.setAttribute("width", String(qrSize));
  qr.setAttribute("height", String(qrSize));
  svg.appendChild(qr);

  const { lines, size } = nameLines(person.name);
  const x = portrait ? W / 2 : 540;
  const anchor = portrait ? "middle" : "start";
  const nameTop = portrait ? (lines.length === 1 ? 700 : 680) : (lines.length === 1 ? 300 : 268);
  const shift = portrait && lines.length === 2 ? size + 8 - 20 : 0;
  lines.forEach((line, i) => {
    svg.appendChild(el("text", {
      x, y: nameTop + i * (size + 8), "text-anchor": anchor, fill: INK,
      "font-family": sans, "font-weight": 700, "font-size": size,
    }, line));
  });
  const y0 = portrait ? 776 + shift : 386;
  svg.appendChild(el("text", { x, y: y0, "text-anchor": anchor, fill: GREY, "font-family": sans, "font-size": 26, "letter-spacing": 2 }, "CODE"));
  svg.appendChild(el("text", {
    x, y: y0 + 60, "text-anchor": anchor, fill: INK, "font-family": "'Courier New', Courier, monospace", "font-weight": 700, "font-size": 50, "letter-spacing": 7,
  }, person.code));
  svg.appendChild(el("text", { x, y: y0 + 126, "text-anchor": anchor, fill: GREY, "font-family": sans, "font-size": 26 }, "Scan at the break kiosk, pass your"));
  svg.appendChild(el("text", { x, y: y0 + 160, "text-anchor": anchor, fill: GREY, "font-family": sans, "font-size": 26 }, "FOB, or type the code."));
  return svg;
}

/** Size of the QR-only picture (My Break Badge → Download QR code). */
export const QR_CARD_W = 760;
export const QR_CARD_H = 860;

/**
 * Just the QR, for an employee who wants it on its own (photos, lock screen): the same QR
 * as the badge (10 digits, square modules, error correction H, the AN mark), on white with
 * the code printed under it, so it can still be typed at the keypad.
 */
export function breakBadgeQrSvg(d: Document, code: string, mark?: string | null): SVGSVGElement {
  if (!isBadgeCode(code)) throw new Error("A break badge code is exactly 10 digits");
  const svg = d.createElementNS(NS, "svg") as SVGSVGElement;
  for (const [k, v] of Object.entries({
    xmlns: NS, viewBox: `0 0 ${QR_CARD_W} ${QR_CARD_H}`, width: QR_CARD_W, height: QR_CARD_H,
    role: "img", "aria-label": `Break badge QR code ${code}`,
  })) svg.setAttribute(k, String(v));
  const bg = d.createElementNS(NS, "rect");
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: QR_CARD_W, height: QR_CARD_H, fill: "#fff" })) bg.setAttribute(k, String(v));
  svg.appendChild(bg);
  const qr = brandedQrSvg(d, code, mark, "square");
  for (const [k, v] of Object.entries({ x: 30, y: 30, width: 700, height: 700 })) qr.setAttribute(k, String(v));
  svg.appendChild(qr);
  const t = d.createElementNS(NS, "text");
  for (const [k, v] of Object.entries({
    x: QR_CARD_W / 2, y: 800, "text-anchor": "middle", fill: INK,
    "font-family": "'Courier New', Courier, monospace", "font-weight": 700, "font-size": 56, "letter-spacing": 8,
  })) t.setAttribute(k, String(v));
  t.textContent = code;
  svg.appendChild(t);
  return svg;
}

/**
 * Saves a picture the way the phone expects: where the browser can share files (iPhone,
 * Android), it opens the share sheet, so "Save Image" puts it in Photos; elsewhere it
 * downloads the file. Resolves false when the person closed the share sheet.
 */
export async function saveBadgeImage(blob: Blob, fileName: string, nav: Navigator = navigator): Promise<boolean> {
  const file = typeof File !== "undefined" ? new File([blob], fileName, { type: blob.type || "image/png" }) : null;
  if (file && typeof nav.share === "function" && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "Break Badge" });
      return true;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return false;
      // Share refused for another reason (permissions, desktop quirks): fall back to a download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** The badge as a PNG at `scale` × its size (3 → 3150 × 1920 px), for a phone's photos. */
export async function breakBadgePng(svg: SVGSVGElement, scale = 3): Promise<Blob> {
  const box = svg.viewBox.baseVal;
  const w = box && box.width ? box.width : BADGE_W;
  const h = box && box.height ? box.height : BADGE_H;
  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error("Could not draw the badge")); img.src = url; });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser cannot make the picture");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Could not make the picture"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
