import type { Layout } from '../lib/layout.ts';
import type { State } from '../lib/state.ts';
import { drawRotated } from '../lib/render.ts';
import { UNITS } from '../lib/units.ts';

/** Ruler thickness in CSS px (top and left edges of the canvas). */
export const RULER = 20;

interface Handlers {
  /** Dragged by (dx, dy) mm; the store decides whether that moves the image or the poster. */
  onPan(dx: number, dy: number): void;
  /** Wheel/pinch zoom by a factor. */
  onZoom(factor: number): void;
}



/** Draws the sheet grid over the poster and turns pointer input into pan/zoom. */
export class Preview {
  private ctx: CanvasRenderingContext2D;
  private view: { k: number; gx: number; gy: number } | null = null;
  private last: { L: Layout; img: CanvasImageSource; s: State } | null = null;
  private hover: { r: number; c: number } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private canvas: HTMLCanvasElement;
  private stage: HTMLElement;
  private tip: HTMLElement;
  private h: Handlers;
  private probe: HTMLSpanElement;

  constructor(canvas: HTMLCanvasElement, stage: HTMLElement, tip: HTMLElement, h: Handlers) {
    this.canvas = canvas;
    this.stage = stage;
    this.tip = tip;
    this.h = h;
    this.ctx = canvas.getContext('2d')!;
    this.probe = document.createElement('span');
    this.probe.style.display = 'none';
    stage.append(this.probe);
    const ro = new ResizeObserver(() => this.redraw());
    ro.observe(stage);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.redraw());
    document.fonts?.ready.then(() => this.redraw());
    this.bind();
  }

  draw(L: Layout, img: CanvasImageSource, s: State) {
    this.last = { L, img, s };
    this.redraw();
  }

  clear() {
    this.last = null;
    this.redraw();
  }

  private redraw() {
    const { canvas, ctx, stage } = this;
    const dpr = window.devicePixelRatio || 1;
    const cw = stage.clientWidth, ch = stage.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (!this.last) { this.view = null; return; }

    const { L, img, s } = this.last;
    const R = RULER, padTop = R + 36, pad = 36, padBottom = 72; // bottom: room for the tool dock
    // The settings panel floats over the right side; centre the poster in what's left.
    const isl = document.querySelector<HTMLElement>('.island');
    const inset = isl && getComputedStyle(isl).position === 'absolute' ? isl.offsetWidth + 12 : 0;
    const aw = cw - inset;
    const k = Math.min((aw - R - pad * 2) / L.GW, (ch - padTop - padBottom) / L.GH);
    const gx = R + (aw - R - L.GW * k) / 2, gy = padTop + (ch - padTop - padBottom - L.GH * k) / 2;
    this.view = { k, gx, gy };

    ctx.save();
    ctx.translate(gx, gy);

    // Sheets of paper under everything, with a soft shadow.
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.22)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fbfbf8';
    ctx.fillRect(0, 0, L.GW * k, L.GH * k);
    ctx.restore();

    const px = L.offX * k, py = L.offY * k;

    // Poster image, clipped to the poster.
    ctx.save();
    ctx.scale(k, k);
    ctx.translate(L.offX, L.offY);
    ctx.beginPath();
    ctx.rect(0, 0, L.W, L.H);
    ctx.clip();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, L.W, L.H);
    ctx.imageSmoothingQuality = 'high';
    drawRotated(ctx, img, L.rot, L.img.x, L.img.y, L.img.w, L.img.h);
    ctx.restore();

    // Paper that the poster does not reach.
    if (L.GW > L.W + 0.1 || L.GH > L.H + 0.1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, L.GW * k, L.GH * k);
      ctx.rect(px, py, L.W * k, L.H * k);
      ctx.clip('evenodd');
      ctx.strokeStyle = 'rgba(0,0,0,.06)';
      ctx.lineWidth = 1;
      for (let d = -L.GH * k; d < L.GW * k; d += 9) {
        ctx.beginPath(); ctx.moveTo(d, L.GH * k); ctx.lineTo(d + L.GH * k, 0); ctx.stroke();
      }
      ctx.restore();
    }

    if (s.showGrid) {
      // Overlap strips.
      ctx.fillStyle = 'rgba(17,17,17,.16)';
      for (let c = 1; c < L.cols; c++) ctx.fillRect(c * L.sx * k, 0, L.ov * k, L.GH * k);
      for (let r = 1; r < L.rows; r++) ctx.fillRect(0, r * L.sy * k, L.GW * k, L.ov * k);

      // Hovered sheet.
      if (this.hover) {
        const { r, c } = this.hover;
        ctx.fillStyle = 'rgba(24,104,219,.12)';
        ctx.fillRect(c * L.sx * k, r * L.sy * k, L.tw * k, L.th * k);
      }

      // Sheet outlines: white over a dark hairline stays visible on both light and dark images.
      for (const [col, w] of [['rgba(0,0,0,.55)', 3], ['rgba(255,255,255,.95)', 1.25]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
          ctx.strokeRect(c * L.sx * k + 0.75, r * L.sy * k + 0.75, L.tw * k - 1.5, L.th * k - 1.5);
        }
      }
    }

    if (s.showNumbers) {
      ctx.font = "600 12px 'Inter Variable', Inter, system-ui, sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let n = 0;
      for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
        n++;
        const x = (c * L.sx + (c > 0 ? L.ov : 0)) * k + 17;
        const y = (r * L.sy + (r > 0 ? L.ov : 0)) * k + 17;
        ctx.fillStyle = '#111';
        ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.85)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.fillText(String(n), x, y + 0.5);
      }
    }

    // Poster edge: accent blue while the move-poster tool is active, like a selection.
    const moving = s.dragTarget === 'poster';
    ctx.strokeStyle = moving ? '#1868db' : 'rgba(0,0,0,.6)';
    ctx.lineWidth = moving ? 2 : 1.5;
    ctx.strokeRect(px, py, L.W * k, L.H * k);
    ctx.restore();

    this.drawRulers(cw, ch, k, gx + L.offX * k, gy + L.offY * k, L, s);
  }

  /** Resolves a CSS custom property (incl. light-dark()) to a colour the canvas understands. */
  private color(name: string): string {
    this.probe.style.color = `var(${name})`;
    return getComputedStyle(this.probe).color;
  }

  /**
   * Figma-style rulers along the top and left. Zero sits at the poster's top-left corner,
   * numbers follow the chosen unit, and the poster's span is highlighted in blue.
   */
  private drawRulers(cw: number, ch: number, k: number, ox: number, oy: number, L: Layout, s: State) {
    const { ctx } = this;
    const R = RULER;
    const u = UNITS[s.units];
    const pxPerUnit = k / u.perMM;
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
    const step = steps.find((st) => st * pxPerUnit >= 56) ?? 5000;
    const lead = Number(String(step).replace(/[0.]/g, '').charAt(0));
    const minor = step / (lead === 2 ? 4 : 5);
    const showMinor = minor * pxPerUnit >= 6;
    const fmt = (v: number) => {
      const r = Math.round(v * 100) / 100;
      return Object.is(r, -0) ? '0' : String(r);
    };

    const bg = this.color('--panel'), line = this.color('--line'), tick = this.color('--faint'), text = this.color('--mut');
    const accSoft = this.color('--acc-soft'), accInk = this.color('--acc-ink');

    ctx.save();
    ctx.font = "500 10px 'Inter Variable', Inter, system-ui, sans-serif";
    ctx.textBaseline = 'top';

    // Backgrounds and the poster span.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, R);
    ctx.fillRect(0, 0, R, ch);
    ctx.fillStyle = accSoft;
    ctx.fillRect(Math.max(R, ox), 0, Math.min(cw, ox + L.W * k) - Math.max(R, ox), R);
    ctx.fillRect(0, Math.max(R, oy), R, Math.min(ch, oy + L.H * k) - Math.max(R, oy));

    // Top ruler ticks and numbers.
    const v0 = Math.floor(((R - ox) / pxPerUnit) / minor) * minor;
    const v1 = (cw - ox) / pxPerUnit;
    for (let v = v0; v <= v1; v += minor) {
      const x = Math.round(ox + v * pxPerUnit) + 0.5;
      if (x < R) continue;
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      if (!major && !showMinor) continue;
      ctx.strokeStyle = tick;
      ctx.beginPath(); ctx.moveTo(x, major ? R - 8 : R - 4); ctx.lineTo(x, R); ctx.stroke();
      if (major) { ctx.fillStyle = text; ctx.fillText(fmt(v), x + 3, 3); }
    }
    // Left ruler ticks and numbers (rotated, reading bottom to top like Figma).
    const w0 = Math.floor(((R - oy) / pxPerUnit) / minor) * minor;
    const w1 = (ch - oy) / pxPerUnit;
    for (let v = w0; v <= w1; v += minor) {
      const y = Math.round(oy + v * pxPerUnit) + 0.5;
      if (y < R) continue;
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      if (!major && !showMinor) continue;
      ctx.strokeStyle = tick;
      ctx.beginPath(); ctx.moveTo(major ? R - 8 : R - 4, y); ctx.lineTo(R, y); ctx.stroke();
      if (major) {
        ctx.save(); ctx.translate(3, y - 3); ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = text; ctx.fillText(fmt(v), 0, 0); ctx.restore();
      }
    }

    // Poster edges in blue, with their values, like a selection's bounds in Figma.
    ctx.fillStyle = accInk;
    ctx.strokeStyle = accInk;
    for (const x of [ox, ox + L.W * k]) {
      if (x < R || x > cw) continue;
      const xx = Math.round(x) + 0.5;
      ctx.beginPath(); ctx.moveTo(xx, 0); ctx.lineTo(xx, R); ctx.stroke();
    }
    for (const y of [oy, oy + L.H * k]) {
      if (y < R || y > ch) continue;
      const yy = Math.round(y) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(R, yy); ctx.stroke();
    }

    // Edges and the corner square showing the unit.
    ctx.strokeStyle = line;
    ctx.beginPath(); ctx.moveTo(0, R - 0.5); ctx.lineTo(cw, R - 0.5); ctx.moveTo(R - 0.5, 0); ctx.lineTo(R - 0.5, ch); ctx.stroke();
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, R - 1, R - 1);
    ctx.fillStyle = text;
    ctx.font = "500 9px 'Inter Variable', Inter, system-ui, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(u.label, (R - 1) / 2, (R - 1) / 2);
    ctx.restore();
  }

  private toPoster(clientX: number, clientY: number) {
    if (!this.view) return null;
    const rect = this.canvas.getBoundingClientRect();
    return { x: (clientX - rect.left - this.view.gx) / this.view.k, y: (clientY - rect.top - this.view.gy) / this.view.k };
  }

  private updateHover(e: PointerEvent) {
    const p = this.toPoster(e.clientX, e.clientY);
    const L = this.last?.L;
    let next: { r: number; c: number } | null = null;
    if (p && L && p.x >= 0 && p.y >= 0 && p.x <= L.GW && p.y <= L.GH) {
      // Overlap strips belong to the later sheet, matching the numbers.
      const c = Math.min(L.cols - 1, Math.max(0, Math.floor(p.x / L.sx)));
      const r = Math.min(L.rows - 1, Math.max(0, Math.floor(p.y / L.sy)));
      next = { r, c };
    }
    const changed = next?.r !== this.hover?.r || next?.c !== this.hover?.c;
    this.hover = next;
    if (next && L) {
      const rect = this.stage.getBoundingClientRect();
      this.tip.hidden = false;
      this.tip.style.left = `${e.clientX - rect.left}px`;
      this.tip.style.top = `${e.clientY - rect.top}px`;
      this.tip.textContent = `Sheet ${next.r * L.cols + next.c + 1} of ${L.n} · row ${next.r + 1}, column ${next.c + 1}`;
    } else {
      this.tip.hidden = true;
    }
    if (changed) this.redraw();
  }

  private bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) this.pinch = this.pinchDist();
      c.classList.add('dragging');
      this.tip.hidden = true;
    });
    c.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) { if (e.pointerType === 'mouse') this.updateHover(e); return; }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!this.view) return;
      if (this.pointers.size === 2) {
        const d = this.pinchDist();
        if (this.pinch > 0) this.h.onZoom(d / this.pinch);
        this.pinch = d;
      } else {
        this.h.onPan((e.clientX - prev.x) / this.view.k, (e.clientY - prev.y) / this.view.k);
      }
    });
    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = 0;
      if (!this.pointers.size) c.classList.remove('dragging');
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => {
      if (this.hover) { this.hover = null; this.tip.hidden = true; this.redraw(); }
    });
    // Scroll zooms only over the poster itself; elsewhere on the canvas it does nothing.
    c.addEventListener('wheel', (e) => {
      const p = this.toPoster(e.clientX, e.clientY);
      const L = this.last?.L;
      if (!p || !L || p.x < L.offX || p.y < L.offY || p.x > L.offX + L.W || p.y > L.offY + L.H) return;
      e.preventDefault();
      // Trackpad pinch arrives as ctrl+wheel with small deltas.
      const step = e.ctrlKey ? Math.exp(-e.deltaY / 100) : (e.deltaY < 0 ? 1.06 : 1 / 1.06);
      this.h.onZoom(step);
    }, { passive: false });
  }

  private pinchDist() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
