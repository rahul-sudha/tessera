import type { Layout } from './layout.ts';
import { renderTile } from './render.ts';
import { oriented, paperLabel } from './paper.ts';

export interface ExportOptions {
  dpi: number;
  marks: boolean;
  labels: boolean;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

function* tiles(L: Layout) {
  let n = 0;
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) yield { r, c, n: ++n };
}

export async function buildPdf(img: CanvasImageSource, L: Layout, o: ExportOptions): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: [L.pw, L.ph], orientation: L.orient, compress: true });
  const x0 = L.margin.l, y0 = L.margin.t;

  for (const { r, c, n } of tiles(L)) {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    o.onProgress?.(n - 1, L.n);
    await tick();
    if (n > 1) doc.addPage([L.pw, L.ph], L.orient);
    const canvas = renderTile(img, L, r, c, o.dpi);
    doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', x0, y0, L.tw, L.th, undefined, 'FAST');
    canvas.width = canvas.height = 0;

    drawSheetMarks(L, r, c, n, o, pdfPainter(doc));
  }
  o.onProgress?.(L.n, L.n);
  await tick();
  return doc.output('blob');
}

/** Minimal drawing surface in millimetres, so the PDF and the JPEG export draw identical marks. */
interface Painter {
  line(x1: number, y1: number, x2: number, y2: number, opts: { width: number; gray: number; dash?: [number, number] }): void;
  text(str: string, x: number, y: number, opts: { sizePt: number; gray: number }): void;
}

function pdfPainter(doc: import('jspdf').jsPDF): Painter {
  return {
    line(x1, y1, x2, y2, { width, gray, dash }) {
      doc.setDrawColor(gray);
      doc.setLineWidth(width);
      doc.setLineDashPattern(dash ? [...dash] : [], 0);
      doc.line(x1, y1, x2, y2);
      doc.setLineDashPattern([], 0);
    },
    text(str, x, y, { sizePt, gray }) {
      doc.setFontSize(sizePt);
      doc.setTextColor(gray);
      doc.text(str, x, y);
    },
  };
}

function canvasPainter(ctx: CanvasRenderingContext2D, pxPerMM: number): Painter {
  const k = pxPerMM;
  return {
    line(x1, y1, x2, y2, { width, gray, dash }) {
      ctx.save();
      ctx.strokeStyle = `rgb(${gray},${gray},${gray})`;
      ctx.lineWidth = Math.max(1, width * k);
      ctx.setLineDash(dash ? dash.map((d) => d * k) : []);
      ctx.beginPath();
      ctx.moveTo(x1 * k, y1 * k);
      ctx.lineTo(x2 * k, y2 * k);
      ctx.stroke();
      ctx.restore();
    },
    text(str, x, y, { sizePt, gray }) {
      ctx.save();
      ctx.fillStyle = `rgb(${gray},${gray},${gray})`;
      ctx.font = `${(sizePt / 72) * 25.4 * k}px Helvetica, Arial, sans-serif`;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(str, x * k, y * k);
      ctx.restore();
    },
  };
}

/**
 * Trim marks and sheet labels in the unprintable border, and the dashed cut line on the overlap.
 * Coordinates are on the whole sheet, in mm.
 */
function drawSheetMarks(L: Layout, r: number, c: number, n: number, o: ExportOptions, p: Painter) {
  const { t, l } = L.margin;
  const x0 = l, y0 = t, x1 = l + L.tw, y1 = t + L.th;
  if (o.marks) {
    // Corner trim marks, pointing away from the image.
    const corner = (x: number, y: number, sx: number, sy: number, room: { x: number; y: number }) => {
      const lx = Math.min(room.x - 0.5, 5), ly = Math.min(room.y - 0.5, 5);
      if (lx >= 1) p.line(x + sx * 0.6, y, x + sx * (lx + 0.5), y, { width: 0.15, gray: 0 });
      if (ly >= 1) p.line(x, y + sy * 0.6, x, y + sy * (ly + 0.5), { width: 0.15, gray: 0 });
    };
    corner(x0, y0, -1, -1, { x: L.margin.l, y: L.margin.t });
    corner(x1, y0, 1, -1, { x: L.margin.r, y: L.margin.t });
    corner(x0, y1, -1, 1, { x: L.margin.l, y: L.margin.b });
    corner(x1, y1, 1, 1, { x: L.margin.r, y: L.margin.b });
    // Cut lines: this sheet's overlap strip is trimmed off and the sheet laid over its neighbour.
    const cut = { width: 0.2, gray: 90, dash: [1.5, 1] as [number, number] };
    if (c > 0) p.line(x0 + L.ov, y0, x0 + L.ov, y1, cut);
    if (r > 0) p.line(x0, y0 + L.ov, x1, y0 + L.ov, cut);
  }
  if (o.labels) {
    const room = Math.max(L.margin.b, L.margin.t);
    if (room >= 2.5) {
      const atBottom = L.margin.b >= L.margin.t;
      const y = atBottom ? L.ph - L.margin.b / 2 + 0.9 : L.margin.t / 2 + 0.9;
      const extra = c > 0 || r > 0 ? '   Cut the dashed line, lay this edge over its neighbour' : '';
      p.text(
        `Sheet ${n} of ${L.n}   Row ${r + 1}, column ${c + 1}   Poster ${Math.round(L.W)} x ${Math.round(L.H)} mm${extra}`,
        x0, y, { sizePt: Math.min(7, room * 1.6), gray: 110 },
      );
    }
  }
}

/** True when the ZIP should hold whole sheets (marks and labels live in the border). */
export const zipHasFullSheets = (o: { marks: boolean; labels: boolean }) => o.marks || o.labels;

/** The whole sheet as an image: white paper, the tile in the printable area, and the marks. */
function renderSheet(img: CanvasImageSource, L: Layout, r: number, c: number, n: number, o: ExportOptions): HTMLCanvasElement {
  const tile = renderTile(img, L, r, c, o.dpi);
  const k = tile.width / L.tw; // px per mm actually rendered
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(L.pw * k);
  canvas.height = Math.round(L.ph * k);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(tile, Math.round(L.margin.l * k), Math.round(L.margin.t * k));
  tile.width = tile.height = 0;
  drawSheetMarks(L, r, c, n, o, canvasPainter(ctx, k));
  return canvas;
}

export async function buildZip(img: CanvasImageSource, L: Layout, o: ExportOptions): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const { r, c, n } of tiles(L)) {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    o.onProgress?.(n - 1, L.n);
    await tick();
    const full = zipHasFullSheets(o);
    const canvas = full ? renderSheet(img, L, r, c, n, o) : renderTile(img, L, r, c, o.dpi);
    // Pixels per inch actually rendered (renderTile may cap very large tiles).
    const dpi = Math.round(canvas.width / ((full ? L.pw : L.tw) / 25.4));
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('JPEG encode failed'))), 'image/jpeg', 0.92));
    canvas.width = canvas.height = 0;
    zip.file(`${String(n).padStart(2, '0')}-row${r + 1}-col${c + 1}.jpg`, setJpegDpi(new Uint8Array(await blob.arrayBuffer()), dpi));
  }
  o.onProgress?.(L.n, L.n);
  return zip.generateAsync({ type: 'blob' });
}

/**
 * Writes the print resolution into a JPEG's JFIF header, so apps that respect it
 * print each tile at its real physical size. Adds a JFIF header if the encoder left it out.
 */
export function setJpegDpi(jpg: Uint8Array, dpi: number): Uint8Array {
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  const isJfif = jpg[2] === 0xff && jpg[3] === 0xe0 &&
    jpg[6] === 0x4a && jpg[7] === 0x46 && jpg[8] === 0x49 && jpg[9] === 0x46 && jpg[10] === 0;
  if (isJfif) {
    const out = jpg.slice();
    out[13] = 1; // density unit: dots per inch
    out[14] = d >> 8; out[15] = d & 255;
    out[16] = d >> 8; out[17] = d & 255;
    return out;
  }
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01,
    d >> 8, d & 255, d >> 8, d & 255, 0x00, 0x00,
  ]);
  const out = new Uint8Array(jpg.length + app0.length);
  out.set(jpg.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(jpg.subarray(2), 2 + app0.length);
  return out;
}

/**
 * One page with millimetre rulers running in from each edge. The printer clips whatever it
 * cannot reach, so the first visible number on each side is that side's border.
 */
export async function buildCalibration(paper: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const [pw, ph] = oriented(paper, 'p');
  const doc = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: 'p' });
  doc.setDrawColor(0);
  doc.setTextColor(0);
  doc.setLineWidth(0.2);
  const MAX = 15;

  const ruler = (edge: 't' | 'r' | 'b' | 'l') => {
    for (let d = 0; d <= MAX; d++) {
      const len = d % 5 === 0 ? 7 : 4;
      const label = String(d);
      doc.setFontSize(d % 5 === 0 ? 6 : 4.5);
      const side = d % 2 === 0 ? 1 : -1;
      if (edge === 't' || edge === 'b') {
        const y = edge === 't' ? d : ph - d, cx = pw / 2;
        doc.line(cx - len / 2, y, cx + len / 2, y);
        doc.text(label, cx + side * (len / 2 + 0.8), y + 0.6, { align: side > 0 ? 'left' : 'right' });
      } else {
        const x = edge === 'l' ? d : pw - d, cy = ph / 2;
        doc.line(x, cy - len / 2, x, cy + len / 2);
        doc.text(label, x, cy + side * (len / 2 + 0.8) + (side > 0 ? 1.6 : 0), { align: 'center' });
      }
    }
  };
  (['t', 'r', 'b', 'l'] as const).forEach(ruler);

  // 100 mm reference bar to confirm the page printed at actual size.
  const bx = (pw - 100) / 2, by = ph / 2 + 30;
  doc.setLineWidth(0.4);
  doc.line(bx, by, bx + 100, by);
  doc.line(bx, by - 3, bx, by + 3);
  doc.line(bx + 100, by - 3, bx + 100, by + 3);
  doc.setFontSize(9);
  doc.text('This bar must measure exactly 100 mm', pw / 2, by + 7, { align: 'center' });

  doc.setFontSize(16);
  doc.text('Tessera printer border test', pw / 2, ph / 2 - 40, { align: 'center' });
  doc.setFontSize(10);
  const lines = [
    `Print this on ${paperLabel(paper)} paper at 100% / "Actual size", not "Fit to page".`,
    'Each edge has a ruler that starts at the paper edge (0) and counts mm inward.',
    'Your printer clips what it cannot reach. The first number you can see',
    'on each edge is that side\'s border. Enter those four numbers in Tessera.',
    'If a tick is cut in half, round up to the next whole number.',
  ];
  lines.forEach((t, i) => doc.text(t, pw / 2, ph / 2 - 28 + i * 6, { align: 'center' }));
  return doc.output('blob');
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
