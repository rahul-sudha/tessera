import { tileRect, type Layout } from './layout.ts';

/** Draws the image rotated into the box (x, y, w, h), where w/h are the rotated dimensions. */
export function drawRotated(
  ctx: CanvasRenderingContext2D, img: CanvasImageSource, rot: number,
  x: number, y: number, w: number, h: number,
) {
  if (!rot) { ctx.drawImage(img, x, y, w, h); return; }
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((rot * Math.PI) / 180);
  if (rot === 90 || rot === 270) ctx.drawImage(img, -h / 2, -w / 2, h, w);
  else ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/**
 * Paints the poster region (x0, y0, w × w·aspect mm) into a canvas context that is pxW pixels wide.
 * Everything outside the poster stays white paper.
 */
export function paintRegion(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  L: Layout,
  x0: number, y0: number, w: number,
  pxW: number,
) {
  const k = pxW / w;
  ctx.save();
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x0, y0, w, (ctx.canvas.height / k));
  ctx.beginPath();
  ctx.rect(0, 0, L.W, L.H);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  drawRotated(ctx, img, L.rot, L.img.x, L.img.y, L.img.w, L.img.h);
  ctx.restore();
}

/** Largest pixel count we render per tile; keeps memory sane on phones and huge sheets. */
const MAX_PIXELS = 40e6;

export function renderTile(img: CanvasImageSource, L: Layout, r: number, c: number, dpi: number): HTMLCanvasElement {
  let pxW = Math.round((L.tw / 25.4) * dpi);
  let pxH = Math.round((L.th / 25.4) * dpi);
  const scale = Math.sqrt(MAX_PIXELS / (pxW * pxH));
  if (scale < 1) { pxW = Math.floor(pxW * scale); pxH = Math.floor(pxH * scale); }
  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pxW, pxH);
  const t = tileRect(L, r, c);
  paintRegion(ctx, img, L, t.x, t.y, t.w, pxW);
  return canvas;
}
