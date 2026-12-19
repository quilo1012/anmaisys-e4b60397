import { brandedQrSvg } from "@/lib/brandedQr";

/**
 * The QR badges for the break kiosk (BLOCO 174): one card per employee with their name,
 * a QR of their code and the code in digits, to print and cut out.
 *
 * BLOCO 174 put `ANFOB:<code>` in the QR. Since BLOCO 177 the QR holds the bare code,
 * as the owner asked — exactly what the FOB reader and the keypad give the kiosk, and
 * what My Break Badge shows. Badges already printed with the prefix keep working:
 * `codeFromScan` still strips it, so nothing has to be reprinted.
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
 * two across an A4, the brand's navy band with the logo, a large QR with the AN mark in
 * the middle at error correction H, so a worn or glossy card still reads, and the code.
 *
 * Built node by node: names are people's typing, and `textContent` keeps them text.
 * Returns the logo images so the caller can wait for them before printing.
 */
export function writeBadgeSheet(
  d: Document,
  people: { name: string; dept?: string | null; code: string }[],
  opts: { logoUrl?: string; markUrl?: string } = {},
): HTMLImageElement[] {
  d.title = "Break badges";
  const style = d.createElement("style");
  style.textContent = CSS;
  d.head.appendChild(style);
  const grid = d.createElement("main");
  grid.className = "grid";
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
    // The QR with the AN mark in the middle (BLOCO 177): level H, so the mark never
    // costs a scan; the bare code, as on My Break Badge.
    const svg = brandedQrSvg(d, p.code, opts.markUrl ?? null, "square");

    const info = d.createElement("div");
    info.append(text("name", p.name));
    if (p.dept) info.append(text("dept", p.dept));
    info.append(text("label", "Code"), text("code", p.code), text("hint", "Scan at the break kiosk, pass your FOB, or type the code."));
    body.append(svg, info);
    card.append(head, body);
    grid.appendChild(card);
  }
  d.body.appendChild(grid);
  // The mark inside each QR is an SVG <image>, which the caller cannot wait for; a hidden
  // copy of it as an <img> is, and once it has loaded the QRs draw it from the cache.
  if (opts.markUrl && people.length) {
    const pre = d.createElement("img");
    pre.src = opts.markUrl;
    pre.alt = "";
    pre.style.display = "none";
    d.body.appendChild(pre);
    images.push(pre);
  }
  return images;
}
