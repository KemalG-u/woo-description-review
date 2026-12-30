/** A strip that walks a visitor through the real tool. Each step waits for the real result, not for "next". */
export function createGuide(root, total, home) {
  const find = (name) => root.querySelector(`[data-guide="${name}"]`);
  let target = () => null;
  let first = target;
  let opening = false;
  const point = () => {
    const now = target() || null;
    document.querySelectorAll('.guide-target').forEach((node) => node !== now && node.classList.remove('guide-target'));
    now?.classList.add('guide-target');
  };
  // The tools redraw their own markup, so the ring is put back whenever nodes change.
  new MutationObserver(point).observe(document.querySelector('main') || document.body, { childList: true, subtree: true });

  /** Two scrolls at once would fight, so the second waits for the first. */
  function open() {
    opening = true;
    goTo(home);
    setTimeout(() => { opening = false; reveal(first()); }, 900);
  }

  function show({ step = 0, label, title, text, target: next, look, actions = [], extra }) {
    const had = root.contains(document.activeElement);
    find('step').textContent = label || `Step ${step} of ${total}`;
    find('dots').replaceChildren(...Array.from({ length: total }, (_, i) => {
      const dot = document.createElement('i');
      if (i < step) dot.className = 'done';
      return dot;
    }));
    find('title').textContent = title;
    find('text').textContent = text;
    find('extra').replaceChildren(...(extra ? [extra] : []));
    find('actions').replaceChildren(...actions.map(({ name, main, run, href, narrow }) => {
      const node = document.createElement(href ? 'a' : 'button');
      if (href) Object.assign(node, { href, target: '_blank', rel: 'noopener' });
      else { node.type = 'button'; node.addEventListener('click', run); }
      node.className = (main ? 'solid' : 'quiet') + (narrow ? ' narrow' : '');
      node.textContent = name;
      return node;
    }));
    target = next || (() => null);
    first = look || target;
    point();
    if (root.getBoundingClientRect().top < innerHeight / 3) setTimeout(() => opening || reveal(first()), 80);
    if (had) find('title').focus({ preventScroll: true }); // The pressed button is gone; keep keyboard users in place.
  }
  return { show, open, reveal: () => reveal(target()) };
}

/** Moves the page only when the thing to look at is hidden below the fold or behind the strip. */
function reveal(node) {
  if (!node) return;
  const { top, bottom } = node.getBoundingClientRect();
  const strip = document.querySelector('.guide').offsetHeight; // It stays at the top of the window.
  if (top >= strip - 4 && bottom <= innerHeight) return;
  node.style.scrollMarginBlock = `${strip + 12}px 16px`;
  node.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

export function goTo(node) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  node.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}
