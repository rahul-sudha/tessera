import type { Margins, State, Store } from '../lib/state.ts';
import { fromUnit, toUnit, UNITS } from '../lib/units.ts';

type El = HTMLInputElement | HTMLSelectElement;

/** Two-way binding between controls (sidebar, toolbar, settings) and the store. */
export function bindControls(root: ParentNode, store: Store) {
  addSpinners(root); // first, so [data-when] lookups below see the wrappers
  addScrubbing(root);
  const bound = [...root.querySelectorAll<El>('[data-bind]')];
  const marginInputs = [...root.querySelectorAll<HTMLInputElement>('[data-margin]')];
  const segs = [...root.querySelectorAll<HTMLElement>('[data-seg]')];
  const toggles = [...root.querySelectorAll<HTMLButtonElement>('[data-toggle]')];
  const conditional = [...root.querySelectorAll<HTMLElement>('[data-when]')];
  const unitLabels = [...root.querySelectorAll<HTMLElement>('[data-unit]')];
  const alignBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-px]')];
  const lengthInputs = [...bound.filter((el) => 'len' in el.dataset), ...marginInputs] as HTMLInputElement[];

  /** Reads a number typed in the display unit and returns mm, or null while the field is mid-edit. */
  const readLen = (el: HTMLInputElement) => {
    if (el.value === '') return null;
    const v = Number(el.value);
    return Number.isFinite(v) && v >= 0 ? fromUnit(v, store.get().units) : null;
  };

  for (const el of bound) {
    const key = el.dataset.bind as keyof State;
    const isCheck = el instanceof HTMLInputElement && el.type === 'checkbox';
    const ev = isCheck || el instanceof HTMLSelectElement ? 'change' : 'input';
    el.addEventListener(ev, () => {
      if (isCheck) return store.set({ [key]: (el as HTMLInputElement).checked } as Partial<State>);
      if ('len' in el.dataset) {
        const mm = readLen(el as HTMLInputElement);
        if (mm !== null) store.set({ [key]: mm } as Partial<State>);
        return;
      }
      if ('num' in el.dataset) {
        if (el.value === '') return;
        const v = Number(el.value);
        if (Number.isFinite(v)) store.set({ [key]: v } as Partial<State>);
        return;
      }
      store.set({ [key]: el.value } as Partial<State>);
    });
  }

  for (const el of marginInputs) {
    el.addEventListener('input', () => {
      const mm = readLen(el);
      if (mm === null) return;
      const s = store.get();
      const side = el.dataset.margin as keyof Margins;
      store.set({ margin: s.marginLinked ? { t: mm, r: mm, b: mm, l: mm } : { ...s.margin, [side]: mm } });
    });
  }
  // On blur, show the stored value again (e.g. after clearing a field).
  for (const el of lengthInputs) el.addEventListener('blur', () => sync(store.get()));

  for (const seg of segs) {
    seg.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
      if (b) store.set({ [seg.dataset.seg as string]: b.dataset.v } as Partial<State>);
    });
  }

  for (const t of toggles) {
    t.addEventListener('click', () => {
      const key = t.dataset.toggle as keyof State;
      const next = !store.get()[key];
      const patch = { [key]: next } as Partial<State>;
      // Re-linking the border copies the top value to every side.
      if (key === 'marginLinked' && next) {
        const v = store.get().margin.t;
        patch.margin = { t: v, r: v, b: v, l: v };
      }
      store.set(patch);
    });
  }

  for (const b of alignBtns) {
    b.addEventListener('click', () => store.set({ posterX: Number(b.dataset.px), posterY: Number(b.dataset.py) }));
  }

  function sync(s: State) {
    const active = document.activeElement;
    const u = s.units;
    for (const el of bound) {
      if (el === active) continue;
      const v = s[el.dataset.bind as keyof State];
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(v);
      else if ('len' in el.dataset) el.value = String(toUnit(Number(v), u));
      else el.value = String(v);
    }
    for (const el of marginInputs) {
      if (el !== active) el.value = String(toUnit(s.margin[el.dataset.margin as keyof Margins], u));
    }
    for (const el of lengthInputs) el.step = String(UNITS[u].step * ('bigstep' in el.dataset ? 10 : 1));
    for (const el of unitLabels) el.textContent = `(${UNITS[u].label})`;
    for (const seg of segs) {
      const v = String(s[seg.dataset.seg as keyof State]);
      seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    }
    for (const t of toggles) t.setAttribute('aria-pressed', String(Boolean(s[t.dataset.toggle as keyof State])));
    for (const b of alignBtns) {
      const on = Math.abs(Number(b.dataset.px) - s.posterX) < 0.001 && Math.abs(Number(b.dataset.py) - s.posterY) < 0.001;
      b.setAttribute('aria-pressed', String(on));
    }
    for (const el of conditional) {
      const m = /^(\w+)(!?=)(.+)$/.exec(el.dataset.when || '');
      if (!m) continue;
      const cur = String(s[m[1] as keyof State]);
      el.hidden = m[2] === '=' ? cur !== m[3] : cur === m[3];
    }
    root.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => {
      const pct = ((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100;
      r.style.setProperty('--fill', `${pct}%`);
    });
  }
  return sync;
}

const CHEVRON_UP = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
const CHEVRON_DOWN = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

/** Adds small up/down buttons to every compact number field. Holding a button repeats. */
function addSpinners(root: ParentNode) {
  for (const input of root.querySelectorAll<HTMLInputElement>('input.num')) {
    // Inside a filled field the buttons go in the field itself; elsewhere wrap the input.
    let wrap = input.parentElement as HTMLElement;
    if (!wrap.classList.contains('fld')) {
      wrap = document.createElement('span');
      wrap.className = 'numfield';
      // Keep conditional visibility on the wrapper so the buttons hide with the field.
      if (input.dataset.when) { wrap.dataset.when = input.dataset.when; delete input.dataset.when; }
      input.replaceWith(wrap);
      wrap.append(input);
    }
    const spin = document.createElement('span');
    spin.className = 'spin';
    for (const [dir, svg, label] of [[1, CHEVRON_UP, 'Increase'], [-1, CHEVRON_DOWN, 'Decrease']] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1; // arrow keys already step the focused field
      b.setAttribute('aria-label', `${label} ${input.getAttribute('aria-label') ?? ''}`.trim());
      b.innerHTML = svg;
      let timer = 0;
      const step = () => {
        if (input.value === '') input.value = input.min || '0';
        if (dir > 0) input.stepUp(); else input.stepDown();
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const stop = () => { clearTimeout(timer); clearInterval(timer); };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        step();
        timer = window.setTimeout(() => { timer = window.setInterval(step, 70); }, 380);
      });
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointerleave', stop);
      b.addEventListener('pointercancel', stop);
      spin.append(b);
    }
    wrap.append(spin);
  }
}

/**
 * Figma-style scrubbing: drag horizontally on a field's icon or letter to change its value.
 * Every 4 px of movement is one step; hold Shift for ten steps.
 */
function addScrubbing(root: ParentNode) {
  for (const handle of root.querySelectorAll<HTMLElement | SVGElement>('[data-scrub]')) {
    const input = handle.closest('.fld')?.querySelector<HTMLInputElement>('input[type=number]');
    if (!input) continue;
    let startX = 0, applied = 0;
    handle.addEventListener('pointerdown', (e) => {
      const ev = e as PointerEvent;
      ev.preventDefault();
      startX = ev.clientX;
      applied = 0;
      (handle as Element).setPointerCapture(ev.pointerId);
      document.body.style.cursor = 'ew-resize';
    });
    handle.addEventListener('pointermove', (e) => {
      const ev = e as PointerEvent;
      if (!(handle as Element).hasPointerCapture(ev.pointerId)) return;
      const steps = Math.trunc((ev.clientX - startX) / 4) * (ev.shiftKey ? 10 : 1);
      const delta = steps - applied;
      if (!delta) return;
      if (input.value === '') input.value = input.min || '0';
      if (delta > 0) input.stepUp(delta); else input.stepDown(-delta);
      applied = steps;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const end = (e: Event) => {
      const ev = e as PointerEvent;
      if ((handle as Element).hasPointerCapture(ev.pointerId)) (handle as Element).releasePointerCapture(ev.pointerId);
      document.body.style.cursor = '';
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }
}
