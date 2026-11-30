import { createStore, type State } from '../lib/state.ts';
import { computeLayout, fewerSheetsOption, movePosterBy, panBy, type Layout } from '../lib/layout.ts';
import { nearestStandard, paperLabel } from '../lib/paper.ts';
import { fmtSize, UNITS } from '../lib/units.ts';
import { fixFor, levelFor, scalePosition, TARGET_DPI } from '../lib/quality.ts';
import { buildCalibration, buildPdf, buildZip, download, zipHasFullSheets } from '../lib/export.ts';
import { Preview } from './preview.ts';
import { bindControls } from './sidebar.ts';
import { bindPopovers } from './popovers.ts';
import { makeSample } from './sample.ts';
import { overlayScrollbar } from './scrollbar.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function start() {
  const store = createStore();
  let img: HTMLImageElement | HTMLCanvasElement | null = null;
  let imgName = 'sample';
  // True while the built-in sample is shown (used for the leave-page warning).
  let isSample = true;
  let layout: Layout | null = null;
  let busy: AbortController | null = null;

  const stage = $('stage');
  const preview = new Preview($<HTMLCanvasElement>('preview'), stage, $('tip'), {
    onPan(dx, dy) {
      if (!layout) return;
      const s = store.get();
      if (s.dragTarget === 'poster') store.set(movePosterBy(layout, dx, dy, s.posterX, s.posterY));
      else store.set(panBy(layout, dx, dy, s.panX, s.panY));
    },
    onZoom(f) {
      const z = Math.min(4, Math.max(1, store.get().zoom * f));
      store.set({ zoom: z });
    },
  });
  const sync = bindControls(document, store);
  const pops = bindPopovers();

  function render(s: State) {
    sync(s);
    $('zoomVal').textContent = `${Math.round(s.zoom * 100)}%`;
    const rv = document.getElementById('rotVal');
    if (rv) rv.textContent = `${s.rotation}°`;
    document.querySelectorAll<HTMLElement>('[data-rotate]').forEach((b) => {
      b.title = `${b.dataset.rotate === '90' ? 'Rotate right' : 'Rotate left'} (now ${s.rotation}°)`;
    });
    stage.dataset.drag = s.dragTarget;
    const what = [s.marks && 'cut lines', s.labels && 'labels'].filter(Boolean).join(' and ');
    $('zipNote').textContent = zipHasFullSheets(s)
      ? `The ZIP holds one JPEG per sheet at full paper size, with ${what} in the border. Print at actual size.`
      : 'The ZIP holds one JPEG per sheet, image area only, without cut lines or labels.';
    $('hint').textContent = s.dragTarget === 'poster'
      ? 'Drag to move the poster on the sheets'
      : 'Drag to move the image · scroll over it to zoom';
    if (!img) { preview.clear(); return; }
    const res = computeLayout(s, img.width, img.height);
    const err = $('err');
    if (!res.ok) {
      layout = null;
      err.hidden = false;
      err.textContent = res.error;
      preview.clear();
      setStats(null, s);
      return;
    }
    err.hidden = true;
    layout = res.layout;
    preview.draw(layout, img, s);
    setStats(layout, s);
  }

  function setStats(L: Layout | null, s: State) {
    const exportBtns = [$<HTMLButtonElement>('pdfBtn'), $<HTMLButtonElement>('zipBtn'), $<HTMLButtonElement>('topPdf')];
    exportBtns.forEach((b) => (b.disabled = !L || !!busy));
    if (!L) {
      ['sSheets', 'sSize', 'sDpi'].forEach((id) => ($(id).textContent = '–'));
      ['sSheetsSub', 'sSizeSub', 'sSizeUnit'].forEach((id) => ($(id).textContent = ''));
      $('sDpiBadge').hidden = true;
      return;
    }
    $('sSheets').textContent = `${L.n}`;
    const unused = s.mode === 'sheets' && L.n < s.sheets ? `, ${s.sheets - L.n} not needed` : '';
    $('sSheetsSub').title = `${L.cols} × ${L.rows} sheets of ${paperLabel(s.paper)}, ${L.orient === 'l' ? 'landscape' : 'portrait'}`;
    $('sSheetsSub').textContent = `${L.cols}×${L.rows}, ${L.orient === 'l' ? 'landscape' : 'portrait'}${unused}`;
    $('sSize').textContent = fmtSize(L.W, L.H, s.units);
    const std = s.mode === 'sheets' ? nearestStandard(L.W, L.H) : null;
    $('sSizeUnit').textContent = UNITS[s.units].label;
    $('sSizeSub').textContent = std ? `About ${std}` : s.mode === 'size' ? (s.poster === 'custom' ? 'Custom size' : s.poster) : '';
    // Position only matters when the sheets cover more than the poster.
    const room = L.GW - L.W > 0.5 || L.GH - L.H > 0.5;
    const align = document.querySelector<HTMLElement>('.align');
    align?.classList.toggle('disabled', !room);
    if (align) align.title = room ? '' : 'The poster fills the sheets exactly, so there is nothing to move.';
    setQuality(L, s);
    setFitSuggestion(L, s);
  }

  /** "Fits on fewer sheets if slightly smaller": mostly for A4-on-A4 style cases where the printer border pushes the print onto extra sheets. */
  let fitOption: { sheets: number; W: number; H: number } | null = null;
  let fitDismissed = '';
  function setFitSuggestion(L: Layout, s: State) {
    fitOption = fewerSheetsOption(s, L);
    const box = $('fitSuggest');
    // Once dismissed, stay hidden until the suggestion itself changes.
    const key = fitOption ? `${fitOption.sheets}:${fitOption.W}x${fitOption.H}` : '';
    box.hidden = !fitOption || key === fitDismissed;
    if (!fitOption) return;
    const { sheets, W, H } = fitOption;
    const size = `${fmtSize(W, H, s.units)} ${UNITS[s.units].label}`;
    const smaller = Math.max(1, Math.round((1 - W / L.W) * 100));
    const m = L.margin, bordered = m.t + m.r + m.b + m.l > 0;
    $('fitTitle').textContent = `Fits on ${sheets} sheet${sheets > 1 ? 's' : ''} at ${size}`;
    $('fitWhy').textContent = `That's ${smaller}% smaller. The full size needs ${L.n} sheets${bordered ? ' because of the printer border' : ''}.`;
    $('fitApply').textContent = `Use ${size}`;
  }
  $('fitClose').addEventListener('click', () => {
    if (fitOption) fitDismissed = `${fitOption.sheets}:${fitOption.W}x${fitOption.H}`;
    $('fitSuggest').hidden = true;
  });
  $('fitApply').addEventListener('click', () => {
    if (fitOption) store.set({ poster: 'custom', customW: fitOption.W, customH: fitOption.H });
  });

  /** Neutral number, coloured one-word badge, and the explainer popover's contents. */
  function setQuality(L: Layout, s: State) {
    const dpi = Math.round(L.dpi);
    const lv = levelFor(dpi);
    $('sDpi').textContent = `${dpi} dpi`;
    const badge = $('sDpiBadge');
    badge.hidden = false;
    badge.textContent = lv.label;
    badge.className = `badge lv-${lv.id}`;

    $('qLevel').textContent = lv.label;
    $('qLevel').className = `lv-text lv-${lv.id}`;
    $('qMarker').style.left = `${scalePosition(dpi) * 100}%`;
    $('qMarkerMini').style.left = `${scalePosition(dpi) * 100}%`;
    $('qMarkerLabel').textContent = `${dpi} dpi`;
    $('qMeaning').textContent = lv.meaning;

    const fix = $('qFix');
    if (dpi >= TARGET_DPI) {
      fix.hidden = true;
    } else if (img) {
      const imgW = L.rot === 90 || L.rot === 270 ? img.height : img.width;
      const f = fixFor(dpi, imgW, L.W, L.H);
      const u = UNITS[s.units].label;
      fix.hidden = false;
      fix.innerHTML = '';
      const b = document.createElement('b');
      b.textContent = `To reach ${TARGET_DPI} dpi: `;
      fix.append(b, `use an image at least ${f.neededWidthPx.toLocaleString()} px wide, or print at most ${fmtSize(f.maxW, f.maxH, s.units)} ${u} with this image.`);
    }
  }

  // Quality: a three-stop slider over 150 / 200 / 300 dpi.
  const DPI_STOPS = [150, 200, 300];
  const dpiRange = $<HTMLInputElement>('dpiRange');
  const setDpi = (dpi: number) => store.set({ dpi });
  dpiRange.addEventListener('input', () => setDpi(DPI_STOPS[Number(dpiRange.value)] ?? 300));
  document.querySelectorAll<HTMLButtonElement>('[data-dpi]').forEach((b) => b.addEventListener('click', () => setDpi(Number(b.dataset.dpi))));
  store.subscribe((s) => {
    const i = Math.max(0, DPI_STOPS.indexOf(s.dpi));
    dpiRange.value = String(i);
    dpiRange.setAttribute('aria-valuetext', `${DPI_STOPS[i]} dpi`);
    const slider = dpiRange.closest<HTMLElement>('.slider');
    slider?.style.setProperty('--f', String(i / (DPI_STOPS.length - 1)));
    slider?.querySelectorAll<HTMLElement>('[data-mark]').forEach((m) => { m.classList.toggle('on', Number(m.dataset.mark) <= i); m.classList.toggle('at', Number(m.dataset.mark) === i); });
    document.querySelectorAll<HTMLButtonElement>('[data-dpi]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.dpi) === DPI_STOPS[i])));
  });

  // Light / dark: explicit choice wins, otherwise follow the OS.
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');
  const resolvedTheme = (t: State['theme']) => (t === 'system' ? (darkMQ.matches ? 'dark' : 'light') : t);
  function applyTheme(t: State['theme']) {
    const root = document.documentElement;
    if (t === 'system') delete root.dataset.theme; else root.dataset.theme = t;
    root.dataset.resolved = resolvedTheme(t);
  }
  darkMQ.addEventListener('change', () => { applyTheme(store.get().theme); render(store.get()); });
  $('themeBtn').addEventListener('click', () => {
    store.set({ theme: resolvedTheme(store.get().theme) === 'dark' ? 'light' : 'dark' });
  });
  store.subscribe((s) => applyTheme(s.theme));

  store.subscribe(render);

  // Image loading: picker, drag and drop, paste.
  function load(file: File | undefined | null) {
    if (!file || !file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => {
      img = i;
      isSample = false;
      imgName = file.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'image';
      $('imgMeta').textContent = `${file.name} · ${i.naturalWidth} × ${i.naturalHeight} px`;
      store.set({ zoom: 1, panX: 0.5, panY: 0.5, rotation: 0 });
    };
    i.onerror = () => {
      URL.revokeObjectURL(url);
      const err = $('err');
      err.hidden = false;
      err.textContent = `Couldn't read ${file.name}. Try a JPG or PNG.`;
    };
    i.src = url;
  }
  const input = $<HTMLInputElement>('fileInput');
  $('openBtn').addEventListener('click', () => input.click());
  input.addEventListener('change', () => { load(input.files?.[0]); input.value = ''; });
  let depth = 0;
  stage.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; stage.classList.add('over'); });
  stage.addEventListener('dragover', (e) => e.preventDefault());
  stage.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; stage.classList.remove('over'); } });
  stage.addEventListener('drop', (e) => {
    e.preventDefault(); depth = 0; stage.classList.remove('over');
    load(e.dataTransfer?.files[0]);
  });
  window.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
    if (f) load(f);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => b.addEventListener('click', () => {
    const n = Math.min(40, Math.max(1, store.get().sheets + Number(b.dataset.step)));
    store.set({ sheets: n });
  }));

  $('swapWH').addEventListener('click', () => {
    const { customW, customH } = store.get();
    store.set({ customW: customH, customH: customW, panX: 0.5, panY: 0.5 });
  });
  $('recentre').addEventListener('click', () => store.set({ zoom: 1, panX: 0.5, panY: 0.5 }));
  document.querySelectorAll<HTMLButtonElement>('[data-rotate]').forEach((b) => b.addEventListener('click', () => {
    const r = (((store.get().rotation + Number(b.dataset.rotate)) % 360) + 360) % 360;
    store.set({ rotation: r as 0 | 90 | 180 | 270, panX: 0.5, panY: 0.5 });
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    const f = Number(b.dataset.zoom) > 0 ? 1.1 : 1 / 1.1;
    store.set({ zoom: Math.min(4, Math.max(1, store.get().zoom * f)) });
  }));

  // Figma-style tool shortcuts.
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input, select, textarea')) return;
    if (e.key === 'h' || e.key === 'H') store.set({ dragTarget: 'image' });
    if (e.key === 'v' || e.key === 'V') store.set({ dragTarget: 'poster' });
  });

  // Exports.
  const fileBase = (L: Layout) => `${imgName}-${Math.round(L.W)}x${Math.round(L.H)}mm-${L.n}-sheets-${store.get().paper}`;
  async function run(kind: 'pdf' | 'zip') {
    if (!img || !layout || busy) return;
    const L = layout, s = store.get();
    busy = new AbortController();
    setStats(L, s);
    const prog = $('progress');
    prog.hidden = false;
    $('cancelBtn').hidden = false;
    const onProgress = (done: number, total: number) => {
      $('progBar').style.width = `${(done / total) * 100}%`;
      $('progText').textContent = done < total ? `Rendering sheet ${done + 1} of ${total}…` : 'Finishing file…';
    };
    try {
      const opts = { dpi: s.dpi, marks: s.marks, labels: s.labels, onProgress, signal: busy.signal };
      const blob = kind === 'pdf' ? await buildPdf(img, L, opts) : await buildZip(img, L, opts);
      download(blob, `${fileBase(L)}${kind === 'pdf' ? '.pdf' : zipHasFullSheets(s) ? '-jpeg.zip' : '-jpeg-image-area.zip'}`);
      $('progText').textContent = 'Downloaded.';
    } catch (e) {
      $('progText').textContent = (e as Error).name === 'AbortError' ? 'Cancelled.' : 'Export failed. Try a lower quality setting.';
      console.error(e);
    } finally {
      $('cancelBtn').hidden = true;
      busy = null;
      setStats(layout, store.get());
      setTimeout(() => { if (!busy) prog.hidden = true; }, 2500);
    }
  }
  $('pdfBtn').addEventListener('click', () => run('pdf'));
  $('topPdf').addEventListener('click', () => run('pdf'));
  $('zipBtn').addEventListener('click', () => run('zip'));
  $('cancelBtn').addEventListener('click', () => busy?.abort());
  const calibrate = async () => {
    const paper = store.get().paper;
    download(await buildCalibration(paper), `tessera-border-test-${paper}.pdf`);
  };
  $('calBtn').addEventListener('click', () => { pops.close(); calibrate(); });
  document.querySelectorAll('[data-cal]').forEach((b) => b.addEventListener('click', () => { pops.close(); calibrate(); }));
  $('resetBtn').addEventListener('click', () => { store.reset(); pops.close(); });

  // Start with a sample so the tool is usable immediately; fall back to a drawn one if it can't load.
  const sample = new Image();
  sample.onload = () => {
    if (img) return; // the user already opened their own image
    img = sample;
    $('imgMeta').textContent = `Sample · magnolia.jpg · ${sample.naturalWidth} × ${sample.naturalHeight} px`;
    imgName = 'magnolia';
    render(store.get());
  };
  sample.onerror = () => { if (!img) { img = makeSample(); render(store.get()); } };
  sample.src = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}sample.jpg`;
  render(store.get());

  // Fetch the About background early, so its zoom is already moving the moment the window opens
  const warmAboutHero = () => {
    const url = document.querySelector<HTMLElement>('.about-hero-img')?.style.backgroundImage.match(/url\(["']?([^"')]+)/)?.[1];
    if (url) new Image().src = url;
  };
  ('requestIdleCallback' in window ? requestIdleCallback : setTimeout)(warmAboutHero as () => void);

  // Warn before leaving or refreshing once the user has opened their own image: settings are saved,
  // but the image itself isn't (it never leaves the browser), so a refresh would lose it.
  // Browsers show their own standard wording here; custom text is no longer allowed.
  window.addEventListener('beforeunload', (e) => {
    if (isSample) return;
    e.preventDefault();
    e.returnValue = '';
  });
}

const islandEl = document.querySelector<HTMLElement>('.island');
if (islandEl) overlayScrollbar(islandEl);

// Info windows (About, How it works, Privacy): opened by any [data-dialog="id"] button.
// About also opens once on a visitor's first visit.
const dialogs = new Map<string, HTMLDialogElement>();
['about', 'howto', 'privacy'].forEach((id) => {
  const d = document.getElementById(id) as HTMLDialogElement | null;
  if (!d) return;
  dialogs.set(id, d);
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); // click on the dimmed backdrop
});
function openDialog(id: string) {
  const d = dialogs.get(id);
  if (!d || d.open) return;
  dialogs.forEach((o) => { if (o.open) o.close(); });
  d.showModal();
  d.scrollTop = 0;
  d.focus();
}
document.querySelectorAll<HTMLElement>('[data-dialog]').forEach((b) => b.addEventListener('click', () => {
  b.closest<HTMLElement>('.pop')?.setAttribute('hidden', '');
  openDialog(b.dataset.dialog!);
}));
try {
  if (!localStorage.getItem('tessera:about-seen')) {
    localStorage.setItem('tessera:about-seen', '1');
    openDialog('about');
  }
} catch { /* storage blocked: just don't auto-open */ }

