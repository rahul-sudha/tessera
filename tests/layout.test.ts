import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout, tilesFor, coverFor } from '../src/lib/layout.ts';
import { DEFAULTS, type State } from '../src/lib/state.ts';
import { nearestStandard } from '../src/lib/paper.ts';

// Tests use a fixed baseline (A3 print, A4 paper, 5 mm border) so changing the app's defaults doesn't change them.
const BASE: State = { ...structuredClone(DEFAULTS), poster: 'A3', customW: 500, customH: 700, sheetDir: 'auto', marginLinked: true, margin: { t: 5, r: 5, b: 5, l: 5 }, overlap: 8 };
const st = (p: Partial<State>): State => ({ ...structuredClone(BASE), ...p });
const lay = (p: Partial<State>, iw = 3000, ih = 4000) => {
  const r = computeLayout(st(p), iw, ih);
  if (!r.ok) throw new Error(r.error);
  return r.layout;
};

test('tile counting', () => {
  assert.equal(tilesFor(200, 200, 0), 1);
  assert.equal(tilesFor(400, 200, 0), 2);
  assert.equal(tilesFor(401, 200, 0), 3);
  assert.equal(tilesFor(392, 200, 8), 2); // 2 tiles overlapping 8 cover 392
  assert.equal(coverFor(2, 200, 8), 392);
});

test('A3 on A4 with borderless printing is 2 sheets', () => {
  const L = lay({ poster: 'A3', margin: { t: 0, r: 0, b: 0, l: 0 }, overlap: 0 });
  assert.equal(L.n, 2);
  assert.equal(L.orient, 'l');
});

test('A3 on A4 with a 5 mm printer border needs 4 sheets', () => {
  const L = lay({ poster: 'A3', overlap: 8 });
  assert.equal(L.n, 4);
});

test('2 sheets, portrait image, no ratio lock: near-A3 portrait from 2 landscape sheets', () => {
  const L = lay({ mode: 'sheets', sheets: 2, matchRatio: false, margin: { t: 3, r: 3, b: 3, l: 3 }, overlap: 6 }, 2970, 4200);
  assert.equal(L.n, 2);
  assert.equal(L.orient, 'l');
  assert.equal(L.cols, 1);
  assert.equal(Math.round(L.W), 291);
  assert.equal(Math.round(L.H), 402);
  assert.match(nearestStandard(L.W, L.H) ?? '', /% of A3/);
});

test('2 sheets, landscape image: arranges side by side instead of leaving a sheet blank', () => {
  const L = lay({ mode: 'sheets', sheets: 2, matchRatio: true, margin: { t: 3, r: 3, b: 3, l: 3 }, overlap: 6 }, 2400, 1700);
  assert.equal(L.cols, 2);
  assert.equal(L.rows, 1);
  assert.equal(L.orient, 'p');
  assert.ok(L.W > 390, `width ${L.W}`);
});

test('a sheet budget the poster cannot use is not printed', () => {
  // 3 sheets for a very wide image: the best arrangement is 3 across; nothing blank is added.
  const L = lay({ mode: 'sheets', sheets: 3, matchRatio: true, overlap: 6 }, 6000, 1000);
  assert.ok(L.n <= 3);
  assert.ok(L.GW - L.W < L.sx, 'no full blank column');
  assert.ok(L.GH - L.H < L.sy, 'no full blank row');
});

test('unequal margins shrink the printable area per side', () => {
  const L = lay({ marginLinked: false, margin: { t: 3, r: 3, b: 12, l: 3 }, poster: 'A4', overlap: 0, sheetDir: 'p' });
  assert.equal(L.tw, 204);
  assert.equal(L.th, 282);
});

test('fill crop covers the poster; fit keeps the whole image inside', () => {
  const fill = lay({ fit: 'fill' }, 4000, 3000);
  assert.ok(fill.img.w >= fill.W - 1e-6 && fill.img.h >= fill.H - 1e-6);
  const fit = lay({ fit: 'fit' }, 4000, 1000);
  assert.ok(fit.img.w <= fit.W + 1e-6 && fit.img.h <= fit.H + 1e-6);
});

test('impossible margins report an error instead of throwing', () => {
  const r = computeLayout(st({ margin: { t: 50, r: 50, b: 50, l: 50 }, paper: 'A5', overlap: 30 }), 100, 100);
  assert.equal(r.ok, false);
});

test('poster position inside a bigger grid', () => {
  const base = { poster: 'A3', overlap: 8 } as const;
  const tl = lay({ ...base, posterX: 0, posterY: 0 });
  assert.equal(tl.offX, 0);
  assert.equal(tl.offY, 0);
  const mid = lay({ ...base, posterX: 0.5, posterY: 0.5 });
  assert.ok(Math.abs(mid.offX - (mid.GW - mid.W) / 2) < 1e-9);
  const br = lay({ ...base, posterX: 1, posterY: 1 });
  assert.ok(Math.abs(br.offX + br.W - br.GW) < 1e-9, 'poster ends at the grid edge');
});

test('units convert both ways', async () => {
  const { toUnit, fromUnit, fmtSize } = await import('../src/lib/units.ts');
  assert.equal(toUnit(297, 'cm'), 29.7);
  assert.equal(toUnit(25.4, 'in'), 1);
  assert.equal(Math.round(fromUnit(11.69, 'in')), 297);
  assert.equal(fmtSize(400, 283, 'cm'), '40.0 × 28.3');
});

test('rotating 90 degrees swaps the image proportions', () => {
  const a = lay({ poster: 'A3', posterDir: 'auto' }, 4000, 3000);
  assert.ok(a.W > a.H, 'landscape image -> landscape poster');
  const b = lay({ poster: 'A3', posterDir: 'auto', rotation: 90 }, 4000, 3000);
  assert.ok(b.H > b.W, 'rotated -> portrait poster');
  assert.equal(b.rot, 90);
});

test('JPEG DPI is written into the JFIF header', async () => {
  const { setJpegDpi } = await import('../src/lib/export.ts');
  const jfif = new Uint8Array([0xff,0xd8, 0xff,0xe0,0,16, 0x4a,0x46,0x49,0x46,0, 1,1, 0, 0,1,0,1, 0,0, 0xff,0xd9]);
  const out = setJpegDpi(jfif, 300);
  assert.equal(out[13], 1);
  assert.equal((out[14] << 8) | out[15], 300);
  const bare = new Uint8Array([0xff,0xd8, 0xff,0xdb,0,2, 0xff,0xd9]);
  const added = setJpegDpi(bare, 200);
  assert.equal(added.length, bare.length + 18);
  assert.equal((added[14] << 8) | added[15], 200);
});

test('quality levels and fix suggestion', async () => {
  const { levelFor, scalePosition, fixFor } = await import('../src/lib/quality.ts');
  assert.equal(levelFor(76).label, 'Low');
  assert.equal(levelFor(120).label, 'Fair');
  assert.equal(levelFor(150).label, 'Good');
  assert.equal(levelFor(450).label, 'Great');
  assert.ok(scalePosition(76) > 0 && scalePosition(76) < 0.25);
  assert.equal(scalePosition(150), 0.5);
  assert.equal(scalePosition(900), 1);
  // 900 px across 300 mm is ~76 dpi; 150 dpi needs ~1800 px, or a print about half the size.
  const f = fixFor(76.2, 900, 300, 400);
  assert.equal(f.neededWidthPx, 1800);
  assert.equal(Math.round(f.maxW), 152);
});

test('photo paper sizes', async () => {
  const { SIZES, paperLabel } = await import('../src/lib/paper.ts');
  assert.deepEqual(SIZES['4x6'], [101.6, 152.4]);
  assert.equal(paperLabel('5x7'), '5×7 in');
  assert.equal(paperLabel('A4'), 'A4');
  // A4 from 4x6 photo paper, 3 mm border, 6 mm overlap: landscape sheets, 2 across x 4 down
  // (portrait sheets would need 3 x 3).
  const L = lay({ poster: 'A4', paper: '4x6', margin: { t: 3, r: 3, b: 3, l: 3 }, overlap: 6 });
  assert.equal(L.n, 8);
  assert.equal(L.orient, 'l');
});

import { fewerSheetsOption } from '../src/lib/layout.ts';

test('A4 print on A4 paper with a 5 mm border suggests one sheet at 283 × 200', () => {
  const s = { ...BASE, mode: 'size' as const, poster: 'A4', posterDir: 'l' as const, paper: 'A4', sheetDir: 'auto' as const,
    marginLinked: true, margin: { t: 5, r: 5, b: 5, l: 5 }, overlap: 0 };
  const r = computeLayout(s, 2000, 1333);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.layout.n, 2);
  const opt = fewerSheetsOption(s, r.layout);
  assert.deepEqual(opt, { sheets: 1, W: 282, H: 200 });
  const r2 = computeLayout({ ...s, poster: 'custom', customW: opt!.W, customH: opt!.H }, 2000, 1333);
  assert.ok(r2.ok && r2.layout.n === 1);
});

test('A2 on A4 with a 5 mm border: 6 sheets, or 4 sheets at 565 × 400', () => {
  const s = { ...BASE, mode: 'size' as const, poster: 'A2', paper: 'A4', marginLinked: true, margin: { t: 5, r: 5, b: 5, l: 5 }, overlap: 0 };
  const r = computeLayout(s, 2000, 1333);
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.layout.n, 6); assert.deepEqual(fewerSheetsOption(s, r.layout), { sheets: 4, W: 565, H: 400 }); }
});

test('no suggestion when fewer sheets would shrink the print by more than 10%', () => {
  const s = { ...BASE, mode: 'size' as const, poster: 'A3', paper: 'A4', marginLinked: true, margin: { t: 0, r: 0, b: 0, l: 0 }, overlap: 0 };
  const r = computeLayout(s, 2000, 1333);
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.layout.n, 2); assert.equal(fewerSheetsOption(s, r.layout), null); }
});
