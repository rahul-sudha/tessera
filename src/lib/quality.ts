/** Print-quality verdict for an effective resolution (image pixels per printed inch). */

export type Level = 'low' | 'fair' | 'good' | 'great';

export const LEVELS: { id: Level; label: string; from: number; to: number; meaning: string }[] = [
  { id: 'low', label: 'Low', from: 0, to: 100, meaning: 'Pixels will be visible at normal viewing distance. Expect blocky or blurry detail.' },
  { id: 'fair', label: 'Fair', from: 100, to: 150, meaning: 'Fine on a wall from a step or two back, but soft when you look closely.' },
  { id: 'good', label: 'Good', from: 150, to: 200, meaning: 'Looks sharp at normal viewing distance. Only very close inspection shows softness.' },
  { id: 'great', label: 'Great', from: 200, to: 300, meaning: 'Sharp even up close. More pixels than this make little visible difference.' },
];

/** The dpi we treat as "sharp enough" when suggesting a fix. */
export const TARGET_DPI = 150;

export function levelFor(dpi: number) {
  return LEVELS.find((l) => dpi < l.to) ?? LEVELS[LEVELS.length - 1];
}

/** Marker position on a four-band scale, 0..1. Each band gets an equal quarter. */
export function scalePosition(dpi: number): number {
  const i = LEVELS.findIndex((l) => dpi < l.to);
  const band = i === -1 ? LEVELS.length - 1 : i;
  const l = LEVELS[band];
  const within = Math.min(1, Math.max(0, (dpi - l.from) / (l.to - l.from)));
  return (band + within) / LEVELS.length;
}

/**
 * What it would take to reach the target: the image width needed for this exact print and
 * crop, or the largest print (same proportions and crop) the current image supports.
 */
export function fixFor(dpi: number, imageWidthPx: number, posterW: number, posterH: number) {
  const f = TARGET_DPI / Math.max(1, dpi);
  return {
    neededWidthPx: Math.ceil(imageWidthPx * f / 100) * 100,
    maxW: posterW / f,
    maxH: posterH / f,
  };
}
