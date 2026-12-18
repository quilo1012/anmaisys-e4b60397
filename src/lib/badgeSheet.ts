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

const CSS = `
@page { margin: 10mm; }
html, body { margin: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
.badge { border: 0.4mm dashed #000; padding: 4mm; text-align: center; break-inside: avoid; }
.badge svg { width: 38mm; height: 38mm; display: block; margin: 0 auto 2mm; }
.name { font-size: 4.2mm; font-weight: 700; line-height: 1.15; }
.dept { font-size: 3mm; margin-top: 0.8mm; }
.code { font-family: "Courier New", Courier, monospace; font-size: 4mm; font-weight: 700; margin-top: 1.5mm; letter-spacing: 0.05em; }
.hint { font-size: 2.6mm; margin-top: 1mm; }
`;

/**
 * Writes the sheet into `d`, a blank print window. Built node by node: names are
 * people's typing, and `textContent` keeps them text.
 */
export function writeBadgeSheet(d: Document, people: { name: string; dept?: string | null; code: string }[]) {
  d.title = "Break badges";
  const style = d.createElement("style");
  style.textContent = CSS;
  d.head.appendChild(style);
  const grid = d.createElement("main");
  grid.className = "grid";
  const NS = "http://www.w3.org/2000/svg";
  for (const p of people) {
    const card = d.createElement("section");
    card.className = "badge";
    const { size, d: path } = qrPath(badgePayload(p.code));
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
    const name = d.createElement("div"); name.className = "name"; name.textContent = p.name;
    card.append(svg, name);
    if (p.dept) { const dept = d.createElement("div"); dept.className = "dept"; dept.textContent = p.dept; card.append(dept); }
    const code = d.createElement("div"); code.className = "code"; code.textContent = p.code;
    const hint = d.createElement("div"); hint.className = "hint"; hint.textContent = "Break kiosk: scan this, or type the number";
    card.append(code, hint);
    grid.appendChild(card);
  }
  d.body.appendChild(grid);
}
