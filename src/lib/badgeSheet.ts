import { qrPath } from "@/lib/signupLabel";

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

/** Applied Nutrition navy, the sidebar's colour (`--sidebar-background`, 210 42% 15%). */
const NAVY = "#162636";

const CSS = `
@page { size: A4; margin: 10mm; }
html, body { margin: 0; background: #fff; color: #0f172a; font-family: Arial, Helvetica, sans-serif; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.grid { display: grid; grid-template-columns: repeat(2, 85.6mm); gap: 6mm 8mm; justify-content: center; }
.badge { width: 85.6mm; height: 54mm; border: 0.3mm solid #cbd5e1; border-radius: 3mm; overflow: hidden;
  display: flex; flex-direction: column; break-inside: avoid; page-break-inside: avoid; }
.head { background: ${NAVY}; height: 11mm; display: flex; align-items: center; justify-content: space-between; padding: 0 4mm; }
.head img { height: 8mm; width: auto; display: block; }
.head span { color: #fff; font-size: 2.6mm; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
.body { flex: 1; display: grid; grid-template-columns: 36mm 1fr; gap: 3mm; padding: 2.5mm 4mm 3mm; align-items: center; }
.body svg { width: 36mm; height: 36mm; display: block; }
.name { font-size: 4.6mm; font-weight: 800; line-height: 1.1; }
.dept { font-size: 3mm; color: #475569; margin-top: 1mm; }
.label { font-size: 2.3mm; color: #64748b; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 3mm; }
.code { font-family: "Courier New", Courier, monospace; font-size: 4.4mm; font-weight: 700; letter-spacing: 0.06em; }
.hint { font-size: 2.3mm; color: #64748b; margin-top: 2mm; line-height: 1.25; }
`;

/**
 * Writes the sheet into `d`, a blank print window: ID-card size badges (85.6 × 54 mm),
 * two across an A4, the brand's navy band with the logo, a large QR at high error
 * correction (Q) so a worn or glossy card still reads, and the code in digits.
 *
 * Built node by node: names are people's typing, and `textContent` keeps them text.
 * Returns the logo images so the caller can wait for them before printing.
 */
export function writeBadgeSheet(
  d: Document,
  people: { name: string; dept?: string | null; code: string }[],
  opts: { logoUrl?: string } = {},
): HTMLImageElement[] {
  d.title = "Break badges";
  const style = d.createElement("style");
  style.textContent = CSS;
  d.head.appendChild(style);
  const grid = d.createElement("main");
  grid.className = "grid";
  const NS = "http://www.w3.org/2000/svg";
  const images: HTMLImageElement[] = [];
  const text = (cls: string, value: string) => { const el = d.createElement("div"); el.className = cls; el.textContent = value; return el; };
  for (const p of people) {
    const card = d.createElement("section");
    card.className = "badge";

    const head = d.createElement("div");
    head.className = "head";
    if (opts.logoUrl) {
      const img = d.createElement("img");
      img.src = opts.logoUrl;
      img.alt = "Applied Nutrition";
      images.push(img);
      head.appendChild(img);
    }
    const tag = d.createElement("span"); tag.textContent = "Break badge";
    head.appendChild(tag);

    const body = d.createElement("div");
    body.className = "body";
    const { size, d: path } = qrPath(badgePayload(p.code), "Q");
    const svg = d.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `-2 -2 ${size + 4} ${size + 4}`);
    svg.setAttribute("shape-rendering", "crispEdges");
    const bg = d.createElementNS(NS, "rect");
    bg.setAttribute("x", "-2"); bg.setAttribute("y", "-2");
    bg.setAttribute("width", String(size + 4)); bg.setAttribute("height", String(size + 4));
    bg.setAttribute("fill", "#fff");
    const dark = d.createElementNS(NS, "path");
    dark.setAttribute("d", path);
    dark.setAttribute("fill", "#000");
    svg.append(bg, dark);

    const info = d.createElement("div");
    info.append(text("name", p.name));
    if (p.dept) info.append(text("dept", p.dept));
    info.append(text("label", "Code"), text("code", p.code), text("hint", "Scan at the break kiosk, pass your FOB, or type the code."));
    body.append(svg, info);
    card.append(head, body);
    grid.appendChild(card);
  }
  d.body.appendChild(grid);
  return images;
}
