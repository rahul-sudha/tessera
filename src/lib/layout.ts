import { oriented, SIZES, type Orient } from './paper.ts';
import type { Margins, State } from './state.ts';

/** Everything needed to draw the preview and export the tiles. All lengths in mm. */
export interface Layout {
  /** Final poster size. */
  W: number; H: number;
  /** Where the poster's top-left corner sits in the sheet grid (grid starts at 0,0). */
  offX: number; offY: number;
  /** Sheet size and orientation. */
  pw: number; ph: number; orient: Orient;
  margin: Margins;
  /** Printable tile size and the step between tiles (tile minus overlap). */
  tw: number; th: number; sx: number; sy: number;
  ov: number;
  cols: number; rows: number; n: number;
  /** Area covered by the sheet grid (can exceed the poster). */
  GW: number; GH: number;
  /** Where the (rotated) image is drawn in poster coordinates. */
  img: { x: number; y: number; w: number; h: number };
  /** Image rotation in degrees, clockwise. img.w/h are already the rotated box. */
  rot: 0 | 90 | 180 | 270;
  /** Pixels per inch of the source image at this size. */
  dpi: number;
}

export type LayoutResult = { ok: true; layout: Layout } | { ok: false; error: string };

const EPS = 1e-6;

interface Sheet { pw: number; ph: number; orient: Orient; tw: number; th: number; sx: number; sy: number }

function sheet(paper: string, orient: Orient, m: Margins, ov: number): Sheet | null {
  const [pw, ph] = oriented(paper, orient);
  const tw = pw - m.l - m.r, th = ph - m.t - m.b;
  if (tw <= 10 || th <= 10 || ov * 2 >= Math.min(tw, th)) return null;
  return { pw, ph, orient, tw, th, sx: tw - ov, sy: th - ov };
}

/** Tiles needed along one axis to cover `len` with tiles of `tile` that overlap by `ov`. */
export function tilesFor(len: number, tile: number, ov: number): number {
  if (len <= tile + EPS) return 1;
  return Math.ceil((len - ov) / (tile - ov) - EPS);
}

/** Length covered by `n` tiles of `tile` overlapping by `ov`. */
export function coverFor(n: number, tile: number, ov: number): number {
  return (n - 1) * (tile - ov) + tile;
}

function posterSize(s: State, iw: number, ih: number): [number, number] {
  if (s.poster === 'custom') return [Math.max(20, s.customW || 0), Math.max(20, s.customH || 0)];
  const land = s.posterDir === 'l' || (s.posterDir === 'auto' && iw > ih);
  return oriented(SIZES[s.poster] ? s.poster : 'A3', land ? 'l' : 'p');
}

function cleanMargins(s: State): Margins {
  const c = (v: number) => Math.max(0, Math.min(50, Number(v) || 0));
  const m = s.marginLinked ? { t: s.margin.t, r: s.margin.t, b: s.margin.t, l: s.margin.t } : s.margin;
  return { t: c(m.t), r: c(m.r), b: c(m.b), l: c(m.l) };
}

export function computeLayout(s: State, naturalW: number, naturalH: number): LayoutResult {
  const rot = ([0, 90, 180, 270] as const).includes(s.rotation) ? s.rotation : 0;
  const [iw, ih] = rot === 90 || rot === 270 ? [naturalH, naturalW] : [naturalW, naturalH];
  const m = cleanMargins(s);
  const ov = Math.max(0, Math.min(60, Number(s.overlap) || 0));
  const candidates = (s.sheetDir === 'auto' ? (['p', 'l'] as Orient[]) : [s.sheetDir as Orient])
    .map((o) => sheet(s.paper, o, m, ov))
    .filter((x): x is Sheet => !!x);
  if (!candidates.length) {
    return { ok: false, error: 'The margins and overlap leave no printable area on this paper.' };
  }

  let pick: { sh: Sheet; W: number; H: number; cols: number; rows: number } | null = null;

  if (s.mode === 'size') {
    const [W, H] = posterSize(s, iw, ih);
    for (const sh of candidates) {
      const cols = tilesFor(W, sh.tw, ov), rows = tilesFor(H, sh.th, ov);
      // Fewest sheets wins; on a tie, the one that wastes less paper.
      const waste = coverFor(cols, sh.tw, ov) * coverFor(rows, sh.th, ov) - W * H;
      if (!pick || cols * rows < pick.cols * pick.rows ||
          (cols * rows === pick.cols * pick.rows &&
            waste < coverFor(pick.cols, pick.sh.tw, ov) * coverFor(pick.rows, pick.sh.th, ov) - W * H)) {
        pick = { sh, W, H, cols, rows };
      }
    }
  } else {
    // Try every grid that fits in the sheet budget, both sheet directions, and keep the best.
    const budget = clampInt(s.sheets, 1, 40);
    const ia = iw / ih;
    let best = -Infinity;
    for (const sh of candidates) {
      for (let cols = 1; cols <= budget; cols++) {
        const c = cols, r = Math.floor(budget / cols);
        {
          const GW = coverFor(c, sh.tw, ov), GH = coverFor(r, sh.th, ov);
          let W = GW, H = GH;
          if (s.matchRatio) { if (GW / GH > ia) W = GH * ia; else H = GW / ia; }
          // Bigger poster first; then fewer sheets; then a grid shaped like the image.
          const shapeOff = Math.abs(Math.log((GW / GH) / ia));
          const score = s.matchRatio
            ? W * H - c * r * 1e-3
            : -shapeOff * 1e6 + W * H * 1e-3 - c * r;
          if (score > best + EPS) { best = score; pick = { sh, W, H, cols: c, rows: r }; }
        }
      }
    }
    // With ratio matching, drop trailing rows/columns the poster never reaches.
    if (pick && s.matchRatio) {
      pick.cols = tilesFor(pick.W, pick.sh.tw, ov);
      pick.rows = tilesFor(pick.H, pick.sh.th, ov);
    }
  }

  const { sh, W, H, cols, rows } = pick!;
  const GW = coverFor(cols, sh.tw, ov), GH = coverFor(rows, sh.th, ov);
  const base = s.fit === 'fill' ? Math.max(W / iw, H / ih) : Math.min(W / iw, H / ih);
  const k = base * Math.max(1, s.zoom);
  const w = iw * k, h = ih * k;
  const img = { x: (W - w) * clamp01(s.panX), y: (H - h) * clamp01(s.panY), w, h };

  return {
    ok: true,
    layout: {
      W, H, offX: (GW - W) * clamp01(s.posterX), offY: (GH - H) * clamp01(s.posterY),
      pw: sh.pw, ph: sh.ph, orient: sh.orient, margin: m,
      tw: sh.tw, th: sh.th, sx: sh.sx, sy: sh.sy, ov,
      cols, rows, n: cols * rows,
      GW, GH,
      img, rot, dpi: iw / (w / 25.4),
    },
  };
}

/** Poster-space rectangle printed on the sheet at row r, column c. */
export function tileRect(L: Layout, r: number, c: number) {
  return { x: c * L.sx - L.offX, y: r * L.sy - L.offY, w: L.tw, h: L.th };
}

/** Moves the poster inside the sheet grid by (dx, dy) mm and returns the new position fractions. */
export function movePosterBy(L: Layout, dx: number, dy: number, posterX: number, posterY: number) {
  const fx = L.GW - L.W, fy = L.GH - L.H;
  return {
    posterX: fx > 0.01 ? clamp01((L.offX + dx) / fx) : posterX,
    posterY: fy > 0.01 ? clamp01((L.offY + dy) / fy) : posterY,
  };
}

/** Moves the image by (dx, dy) mm and returns the new pan fractions. */
export function panBy(L: Layout, dx: number, dy: number, panX: number, panY: number) {
  const fx = L.W - L.img.w, fy = L.H - L.img.h;
  return {
    panX: Math.abs(fx) > 0.01 ? clamp01((L.img.x + dx) / fx) : panX,
    panY: Math.abs(fy) > 0.01 ? clamp01((L.img.y + dy) / fy) : panY,
  };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0.5));
const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));

/**
 * Size mode only: if the chosen print size is just a little too big for its sheet count
 * (typically because of the printer border, e.g. A4 on A4), the same proportions scaled down
 * slightly fit on fewer sheets. Returns the fewest-sheet option that keeps at least
 * `minScale` of the size, or null. Sizes are rounded down to whole millimetres.
 */
export function fewerSheetsOption(s: State, L: Layout, minScale = 0.9): { sheets: number; W: number; H: number } | null {
  if (s.mode !== 'size' || L.n < 2) return null;
  const m = L.margin, ov = L.ov;
  const sheets = (s.sheetDir === 'auto' ? (['p', 'l'] as Orient[]) : [s.sheetDir as Orient])
    .map((o) => sheet(s.paper, o, m, ov))
    .filter((x): x is Sheet => !!x);
  for (let k = 1; k < L.n; k++) {
    let f = 0;
    for (const sh of sheets) {
      for (let c = 1; c <= k; c++) {
        const r = Math.floor(k / c);
        f = Math.max(f, Math.min(coverFor(c, sh.tw, ov) / L.W, coverFor(r, sh.th, ov) / L.H));
      }
    }
    f = Math.min(f, 1);
    if (f >= minScale && f < 1) {
      const W = Math.floor(L.W * f), H = Math.floor(L.H * f);
      return { sheets: k, W, H };
    }
  }
  return null;
}
