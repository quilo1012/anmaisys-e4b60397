import { breakBadgeSvg, type BadgeArt } from "@/lib/breakBadge";

/**
 * The QR badges for the break kiosk (BLOCO 174): one card per employee with their name,
 * a QR of their code and the code in digits, to print and cut out.
 *
 * BLOCO 174 printed `ANFOB:<code>` in the QR. Since BLOCO 176 (the Break Badge) the QR
 * holds the bare code, as the owner asked: exactly what the FOB reader and the keypad
 * give the kiosk. Badges already printed with the prefix keep working — `codeFromScan`
 * still strips it — so nothing has to be reprinted.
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
html, body { margin: 0; background: #fff; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
.grid { display: grid; grid-template-columns: repeat(2, 90mm); gap: 6mm; justify-content: center; }
.badge { break-inside: avoid; }
.badge svg { width: 90mm; height: auto; display: block; }
`;

/** The Applied Nutrition images for the sheet, as data: URLs (a print window has no app). */
export type BadgeBrand = BadgeArt;

/**
 * Writes the sheet into `d`, a blank print window: two Break Badges across (BLOCO 176,
 * `breakBadge`), the same card the employee sees on My Break Badge. Built node by node:
 * names are people's typing, and SVG `textContent` keeps them text.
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
    card.appendChild(breakBadgeSvg(d, { name: p.name, code: p.code }, brand, { strict: false }));
    grid.appendChild(card);
  }
  d.body.appendChild(grid);
}
