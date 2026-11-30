/**
 * Small anchored popovers. A button with data-pop="id" toggles the element with that id.
 * Closes on outside click, Escape, resize or when the anchor scrolls away.
 */
export function bindPopovers() {
  let open: { pop: HTMLElement; btn: HTMLElement } | null = null;

  function place(pop: HTMLElement, btn: HTMLElement) {
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight, gap = 8, pad = 12;
    // Help for a sidebar control opens beside the sidebar, over the canvas, so the control stays visible.
    const side = btn.closest('.island')?.getBoundingClientRect();
    if (side && side.left - gap - w > pad && window.innerWidth > 860) {
      pop.style.left = `${side.left - gap - w}px`;
      pop.style.top = `${Math.min(Math.max(pad, r.top - 16), window.innerHeight - h - pad)}px`;
      return;
    }
    // Right-align to the anchor (controls live on the right), keep on screen, flip up if needed.
    let left = Math.min(r.right - w, window.innerWidth - w - pad);
    left = Math.max(pad, left);
    let top = r.bottom + gap;
    if (top + h > window.innerHeight - pad && r.top - gap - h > pad) top = r.top - gap - h;
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(pad, top)}px`;
  }

  function close() {
    if (!open) return;
    open.pop.hidden = true;
    open.btn.setAttribute('aria-expanded', 'false');
    open = null;
  }

  function show(pop: HTMLElement, btn: HTMLElement) {
    close();
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    open = { pop, btn };
    place(pop, btn);
  }

  document.querySelectorAll<HTMLElement>('[data-pop]').forEach((btn) => {
    const pop = document.getElementById(btn.dataset.pop!);
    if (!pop) return;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', pop.id);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (open?.pop === pop) close(); else show(pop, btn);
    });
  });

  document.addEventListener('pointerdown', (e) => {
    if (open && !open.pop.contains(e.target as Node) && !open.btn.contains(e.target as Node)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) { const b = open.btn; close(); b.focus(); }
  });
  window.addEventListener('resize', close);
  document.addEventListener('scroll', () => { if (open) place(open.pop, open.btn); }, true);

  return { close };
}
