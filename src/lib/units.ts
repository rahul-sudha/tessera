/** Display units. Everything is stored in millimetres; units only change what people see and type. */
export type Unit = 'mm' | 'cm' | 'in';

export const UNITS: Record<Unit, { perMM: number; decimals: number; step: number; label: string }> = {
  mm: { perMM: 1, decimals: 1, step: 0.5, label: 'mm' },
  cm: { perMM: 0.1, decimals: 2, step: 0.05, label: 'cm' },
  in: { perMM: 1 / 25.4, decimals: 2, step: 0.01, label: 'in' },
};

/** mm → number in the display unit, rounded for display. */
export function toUnit(mm: number, u: Unit): number {
  const { perMM, decimals } = UNITS[u];
  const f = 10 ** decimals;
  return Math.round(mm * perMM * f) / f;
}

/** Number typed in the display unit → mm. */
export function fromUnit(v: number, u: Unit): number {
  return v / UNITS[u].perMM;
}

/** "40 × 28.3 cm" style size. Large values drop decimals. */
export function fmtSize(wMM: number, hMM: number, u: Unit): string {
  const f = (mm: number) => {
    const v = mm * UNITS[u].perMM;
    const d = u === 'mm' ? 0 : v >= 100 ? 0 : 1;
    return v.toFixed(d);
  };
  return `${f(wMM)} × ${f(hMM)}`;
}
