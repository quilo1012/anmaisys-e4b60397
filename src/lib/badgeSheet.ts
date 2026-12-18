import { brandedQrSvg } from "@/lib/brandedQr";

/**
 * The QR badges for the break kiosk (BLOCO 174): one card per employee with their name,
 * a QR of their code and the code in digits, to print and cut out.
 *
 * The QR carries `ANFOB:<code>`. The prefix keeps a stray QR — a parcel, a poster — from
 * being read as somebody's code; the kiosk also accepts the bare digits, which is what
 * the FOB itself and the keypad give it.
 */
export const BADGE_PREFIX = "ANFOB:";

export function badgePayload(code: string): string {
  return `${BADGE_PREFIX}${code}`;
}

/** What the kiosk should look up for anything a reader, camera or keypad hands it. */
export function codeFromScan(raw: string): string {
  const s = raw.trim();
  return s.toUpperCase().startsWith(BADGE_PREFIX) ? s.slice(BADGE_PREFIX.length).trim() : s;
}

/** A new 10-digit code that does not start with 0 and is not already in `taken`. */
export function newBadgeCode(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  for (let i = 0; i < 1000; i++) {
    const code = String(1_000_000_000 + Math.floor(random() * 9_000_000_000));
    if (!taken.has(code)) return code;
  }
  throw new Error("Could not find a free code");
}

const CSS = `
@page { margin: 10mm; }
html, body { margin: 0; background: #fff; color: #0B1B3F; font-family: "Inter", Arial, Helvetica, sans-serif; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
.badge { border: 0.3mm solid #cfd6e6; border-radius: 4mm; overflow: hidden; text-align: center; break-inside: avoid; background: #fff; }
.band { background: #0E338B; color: #fff; height: 13mm; display: flex; align-items: center; justify-content: center; gap: 2mm; }
.band img { height: 10mm; width: auto; }
.band .word { font-weight: 800; font-size: 3.4mm; letter-spacing: 0.08em; }
.body { padding: 3.5mm 4mm 4mm; }
.badge svg { width: 40mm; height: 40mm; display: block; margin: 0 auto 2mm; }
.name { font-size: 4.2mm; font-weight: 800; line-height: 1.15; }
.dept { font-size: 3mm; margin-top: 0.8mm; color: #4a5875; text-transform: uppercase; letter-spacing: 0.06em; }
.code { font-family: "Courier New", Courier, monospace; font-size: 4mm; font-weight: 700; margin-top: 1.8mm; letter-spacing: 0.08em; background: #eef2fa; border-radius: 1.5mm; padding: 0.8mm 0; }
.hint { font-size: 2.5mm; margin-top: 1.2mm; color: #4a5875; }
`;

/** The Applied Nutrition images for the sheet, as data: URLs (a print window has no app). */
export interface BadgeBrand {
  /** The AN mark for the middle of the QR. */
  mark?: string | null;
  /** The white "AN | APPLIED NUTRITION" wordmark for the navy band. */
  wordmark?: string | null;
}

/**
 * Writes the sheet into `d`, a blank print window. Built node by node: names are
 * people's typing, and `textContent` keeps them text.
 *
 * BLOCO 175: each badge carries the Applied Nutrition band and a QR with the AN mark in
 * the middle (`brandedQr`), made at error-correction level H so the mark never stops a
 * scan.
 */
export function writeBadgeSheet(d: Document, people: { name: string; dept?: string | null; code: string }[], brand: BadgeBrand = {}) {
  d.title = "Break badges";
  const style = d.createElement("style");
  style.textContent = CSS;
  d.head.appendChild(style);
  const grid = d.createElement("main");
  grid.className = "grid";
  for (const p of people) {
    const card = d.createElement("section");
    card.className = "badge";
    const band = d.createElement("div");
    band.className = "band";
    if (brand.wordmark) {
      const img = d.createElement("img");
      img.src = brand.wordmark;
      img.alt = "Applied Nutrition";
      band.appendChild(img);
    } else {
      const word = d.createElement("span"); word.className = "word"; word.textContent = "APPLIED NUTRITION";
      band.appendChild(word);
    }
    const body = d.createElement("div");
    body.className = "body";
    const svg = brandedQrSvg(d, badgePayload(p.code), brand.mark);
    const name = d.createElement("div"); name.className = "name"; name.textContent = p.name;
    body.append(svg, name);
    if (p.dept) { const dept = d.createElement("div"); dept.className = "dept"; dept.textContent = p.dept; body.append(dept); }
    const code = d.createElement("div"); code.className = "code"; code.textContent = p.code;
    const hint = d.createElement("div"); hint.className = "hint"; hint.textContent = "Break kiosk: scan this, or type the number";
    body.append(code, hint);
    card.append(band, body);
    grid.appendChild(card);
  }
  d.body.appendChild(grid);
}
