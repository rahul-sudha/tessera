// Overlay scrollbar: the native bar is hidden (see .island in global.css) and a thin thumb
// floats over the panel's right edge. It shows while scrolling (or hovering/dragging it)
// and fades out shortly after. It takes no layout space.
const PAD = 8;        // gap above and below the thumb's travel
const MIN = 28;       // shortest thumb
const HIDE_MS = 900;  // how long it stays after the last scroll

export function overlayScrollbar(el: HTMLElement) {
  const thumb = document.createElement('div');
  thumb.className = 'oscroll';
  thumb.setAttribute('aria-hidden', 'true');
  el.appendChild(thumb);

  let timer = 0;
  let dragging = false;
  let hovered = false;

  const geometry = () => {
    const ch = el.clientHeight, sh = el.scrollHeight;
    const track = ch - PAD * 2;
    const th = Math.max(MIN, (track * ch) / sh);
    return { ch, sh, track, th, max: sh - ch };
  };

  const place = () => {
    const { track, th, max } = geometry();
    if (max <= 1) { thumb.style.display = 'none'; return; }
    thumb.style.display = '';
    const top = el.scrollTop + PAD + (el.scrollTop / max) * (track - th);
    thumb.style.height = `${th}px`;
    thumb.style.transform = `translateY(${top}px)`;
  };

  const show = () => {
    place();
    thumb.classList.add('on');
    clearTimeout(timer);
    timer = window.setTimeout(() => { if (!dragging && !hovered) thumb.classList.remove('on'); }, HIDE_MS);
  };

  el.addEventListener('scroll', show, { passive: true });
  new ResizeObserver(place).observe(el);
  window.addEventListener('resize', place);

  thumb.addEventListener('pointerenter', () => { hovered = true; show(); });
  thumb.addEventListener('pointerleave', () => { hovered = false; show(); });

  // Drag the thumb to scroll
  thumb.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    thumb.classList.add('drag');
    thumb.setPointerCapture(e.pointerId);
    const startY = e.clientY, startTop = el.scrollTop;
    const { track, th, max } = geometry();
    const move = (ev: PointerEvent) => { el.scrollTop = startTop + ((ev.clientY - startY) / (track - th)) * max; };
    const up = () => {
      dragging = false;
      thumb.classList.remove('drag');
      thumb.removeEventListener('pointermove', move);
      thumb.removeEventListener('pointerup', up);
      thumb.removeEventListener('pointercancel', up);
      show();
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', up);
    thumb.addEventListener('pointercancel', up);
  });

  place();
}
