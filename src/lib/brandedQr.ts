import QRCode from "qrcode";

/**
 * A QR with the Applied Nutrition mark in the middle (BLOCO 175).
 *
 * Square modules (the default, as on the printed badge) or round dots, and the AN
 * mark on a white tile in the centre. The code is made at error-correction level H —
 * about 30 % of it can be lost and it still reads — and the tile covers well under
 * that (a fifth of the width, so about 4 % of the area), so the mark never costs a scan.
 * The kiosk camera and any phone read it the same as the plain square one.
 *
 * Vector throughout: it prints sharp on the office printer at any size.
 */

const NS = "http://www.w3.org/2000/svg";
export const QR_INK = "#0B1B3F";
export const BRAND_NAVY = "#0E338B";
const QUIET = 2;
/** The logo tile, as a share of the code's width. */
export const LOGO_SHARE = 0.22;

export interface BrandedQrModel {
  size: number;
  /** Data modules to draw as dots: [x, y] in module units. */
  dots: [number, number][];
  /** Top-left corners of the three finder patterns. */
  finders: [number, number][];
  /** The square left clear for the logo, in module units. */
  logo: { x: number; y: number; w: number };
}

function inFinder(x: number, y: number, size: number): boolean {
  const near = (v: number, at: number) => v >= at && v < at + 7;
  return (near(x, 0) && near(y, 0)) || (near(x, size - 7) && near(y, 0)) || (near(x, 0) && near(y, size - 7));
}

export function brandedQrModel(payload: string): BrandedQrModel {
  const qr = QRCode.create(payload, { errorCorrectionLevel: "H" });
  const { size, data } = qr.modules;
  // An odd number of modules keeps the tile centred on a module.
  let w = Math.ceil(size * LOGO_SHARE);
  if (w % 2 !== size % 2) w += 1;
  const lo = (size - w) / 2;
  const logo = { x: lo, y: lo, w };
  const dots: [number, number][] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y * size + x]) continue;
      if (inFinder(x, y, size)) continue;
      if (x >= lo - 0.5 && x < lo + w + 0.5 && y >= lo - 0.5 && y < lo + w + 0.5) continue;
      dots.push([x, y]);
    }
  }
  return { size, dots, finders: [[0, 0], [size - 7, 0], [0, size - 7]], logo };
}

/** The QR as an `<svg>` element of `d`, with `logoHref` (a data: URL) in the middle. */
export type QrStyle = "square" | "dots";

export function brandedQrSvg(d: Document, payload: string, logoHref?: string | null, style: QrStyle = "square"): SVGSVGElement {
  const m = brandedQrModel(payload);
  const total = m.size + QUIET * 2;
  const svg = d.createElementNS(NS, "svg") as SVGSVGElement;
  svg.setAttribute("viewBox", `${-QUIET} ${-QUIET} ${total} ${total}`);
  svg.setAttribute("role", "img");
  const el = (tag: string, attrs: Record<string, string | number>) => {
    const n = d.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  svg.appendChild(el("rect", { x: -QUIET, y: -QUIET, width: total, height: total, fill: "#fff" }));

  let path = "";
  if (style === "dots") {
    for (const [x, y] of m.dots) {
      // A circle of radius 0.45 centred in the module, as two arcs.
      const cx = x + 0.5, cy = y + 0.5, r = 0.45;
      path += `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
    }
  } else {
    // Classic square modules, a run per row: the plain look of a printed QR.
    const dark = new Set(m.dots.map(([x, y]) => y * m.size + x));
    for (let y = 0; y < m.size; y++) {
      let x = 0;
      while (x < m.size) {
        if (!dark.has(y * m.size + x)) { x++; continue; }
        const start = x;
        while (x < m.size && dark.has(y * m.size + x)) x++;
        path += `M${start} ${y}h${x - start}v1h${start - x}z`;
      }
    }
    svg.setAttribute("shape-rendering", "crispEdges");
  }
  svg.appendChild(el("path", { d: path, fill: style === "dots" ? QR_INK : "#000" }));

  for (const [fx, fy] of m.finders) {
    if (style === "dots") {
      svg.appendChild(el("rect", { x: fx + 0.5, y: fy + 0.5, width: 6, height: 6, rx: 1.8, fill: "none", stroke: QR_INK, "stroke-width": 1 }));
      svg.appendChild(el("rect", { x: fx + 2, y: fy + 2, width: 3, height: 3, rx: 0.9, fill: BRAND_NAVY }));
    } else {
      svg.appendChild(el("path", { d: `M${fx} ${fy}h7v7h-7zM${fx + 1} ${fy + 1}v5h5v-5z`, fill: "#000", "fill-rule": "evenodd" }));
      svg.appendChild(el("rect", { x: fx + 2, y: fy + 2, width: 3, height: 3, fill: "#000" }));
    }
  }

  const { x, y, w } = m.logo;
  svg.appendChild(el("rect", { x, y, width: w, height: w, rx: style === "dots" ? w * 0.2 : 0, fill: "#fff" }));
  const pad = w * 0.08;
  if (logoHref) {
    const img = el("image", { x: x + pad, y: y + pad, width: w - pad * 2, height: w - pad * 2, preserveAspectRatio: "xMidYMid meet" });
    img.setAttribute("href", logoHref);
    svg.appendChild(img);
  } else {
    svg.appendChild(el("rect", { x: x + pad, y: y + pad, width: w - pad * 2, height: w - pad * 2, rx: w * 0.16, fill: BRAND_NAVY }));
    const t = el("text", { x: x + w / 2, y: y + w / 2 + w * 0.12, "text-anchor": "middle", "font-family": "Arial, Helvetica, sans-serif", "font-weight": 800, "font-size": w * 0.36, fill: "#fff" });
    t.textContent = "AN";
    svg.appendChild(t);
  }
  return svg;
}

/** A same-origin image as a data: URL, so a print window can show it before it prints. */
export async function imageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
