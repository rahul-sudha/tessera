import type { Unit } from './units.ts';

export type Mode = 'size' | 'sheets';
export type Dir = 'auto' | 'p' | 'l';

export interface Margins { t: number; r: number; b: number; l: number }

export interface State {
  /** 'size': pick the final print size, sheets are worked out. 'sheets': pick the grid, size is worked out. */
  mode: Mode;
  poster: string;            // preset name or 'custom'
  posterDir: Dir;            // auto = match image
  customW: number;
  customH: number;
  sheets: number;            // sheets mode: how many sheets you're willing to use
  matchRatio: boolean;       // sheets mode: trim the poster to the image's proportions
  paper: string;
  sheetDir: Dir;             // auto = fewest sheets (size mode) / best fit (sheets mode)
  marginLinked: boolean;
  margin: Margins;
  overlap: number;
  fit: 'fill' | 'fit';
  zoom: number;
  panX: number;              // 0..1
  panY: number;              // 0..1
  /** Where the poster sits inside the sheet grid when the grid is bigger: 0 = left/top, 1 = right/bottom. */
  /** Image rotation in degrees, clockwise. */
  rotation: 0 | 90 | 180 | 270;
  posterX: number;
  posterY: number;
  /** What dragging on the canvas moves. */
  dragTarget: 'image' | 'poster';
  units: Unit;
  /** 'system' follows the OS; 'light'/'dark' override it. */
  theme: 'system' | 'light' | 'dark';
  marks: boolean;
  labels: boolean;
  dpi: number;
  showGrid: boolean;
  showNumbers: boolean;
}

export const DEFAULTS: State = {
  mode: 'size',
  poster: 'custom',
  posterDir: 'auto',
  customW: 500,
  customH: 400,
  sheets: 2,
  matchRatio: true,
  paper: 'A4',
  sheetDir: 'auto',
  marginLinked: true,
  margin: { t: 3, r: 3, b: 3, l: 3 },
  overlap: 8,
  fit: 'fill',
  zoom: 1,
  panX: 0.5,
  panY: 0.5,
  rotation: 0,
  posterX: 0.5,
  posterY: 0.5,
  dragTarget: 'image',
  units: 'mm',
  theme: 'system',
  marks: true,
  labels: true,
  dpi: 300,
  showGrid: true,
  showNumbers: true,
};

/** Per-image values that should not survive a reload. */
const TRANSIENT: (keyof State)[] = ['zoom', 'panX', 'panY', 'rotation'];
const KEY = 'tessera:v1';
const OLD_KEY = 'tileprint:v1';

type Listener = (s: State) => void;

export function createStore() {
  let state: State = structuredClone(DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY) || '{}');
    state = { ...state, ...saved, margin: { ...state.margin, ...(saved.margin || {}) } };
    for (const k of TRANSIENT) (state as any)[k] = (DEFAULTS as any)[k];
  } catch { /* storage unavailable: run with defaults */ }

  const listeners = new Set<Listener>();
  let queued = false;

  function persist() {
    try {
      const copy: Partial<State> = { ...state };
      for (const k of TRANSIENT) delete copy[k];
      localStorage.setItem(KEY, JSON.stringify(copy));
    } catch { /* ignore */ }
  }

  return {
    get: () => state,
    set(patch: Partial<State>) {
      state = { ...state, ...patch };
      persist();
      if (!queued) {
        queued = true;
        requestAnimationFrame(() => { queued = false; listeners.forEach((l) => l(state)); });
      }
    },
    reset() { this.set(structuredClone(DEFAULTS)); },
    subscribe(l: Listener) { listeners.add(l); l(state); return () => listeners.delete(l); },
  };
}

export type Store = ReturnType<typeof createStore>;
