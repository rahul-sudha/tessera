/** Paper and poster sizes in millimetres, always stored portrait (width < height). */
export const SIZES: Record<string, readonly [number, number]> = {
  A0: [841, 1189],
  A1: [594, 841],
  A2: [420, 594],
  A3: [297, 420],
  A4: [210, 297],
  A5: [148, 210],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
  Tabloid: [279.4, 431.8],
  // Photo paper, in inches
  '4x6': [101.6, 152.4],
  '5x7': [127, 177.8],
  '8x10': [203.2, 254],
};

export const POSTER_SIZES = ['A0', 'A1', 'A2', 'A3', 'A4', 'Tabloid'] as const;
export const PAPER_SIZES = ['A4', 'A3', 'A5', 'Letter', 'Legal', 'Tabloid', '4x6', '5x7', '8x10'] as const;

/** Display name, e.g. "4x6" -> "4×6 in". */
export function paperLabel(name: string): string {
  const m = /^(\d+)x(\d+)$/.exec(name);
  return m ? `${m[1]}×${m[2]} in` : name;
}

export type Orient = 'p' | 'l';

export function oriented(name: string, o: Orient): [number, number] {
  const [a, b] = SIZES[name] ?? SIZES.A4;
  return o === 'l' ? [b, a] : [a, b];
}

/** Readable size, e.g. "297 × 420 mm". Rounds to whole mm. */
export function fmtMM(w: number, h: number): string {
  return `${Math.round(w)} × ${Math.round(h)} mm`;
}

/** Name the nearest standard size if within 1.5%, e.g. "A3" or "98% of A3". */
export function nearestStandard(w: number, h: number): string | null {
  const lo = Math.min(w, h), hi = Math.max(w, h);
  let best: { name: string; ratio: number } | null = null;
  for (const name of POSTER_SIZES) {
    const [a, b] = SIZES[name];
    const ratio = Math.min(lo / a, hi / b);
    const aspectOff = Math.abs(lo / hi - a / b);
    if (aspectOff < 0.03 && ratio > 0.9 && ratio <= 1.02) {
      if (!best || Math.abs(1 - ratio) < Math.abs(1 - best.ratio)) best = { name, ratio };
    }
  }
  if (!best) return null;
  return best.ratio >= 0.995 ? best.name : `${Math.round(best.ratio * 100)}% of ${best.name}`;
}
