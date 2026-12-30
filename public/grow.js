// A button that grows over its neighbours, with something to choose in it: Start for a program that is
// closed, one of several profiles, or what the PC should do.
const { iconOf } = await import(`/tile.js${new URL(import.meta.url).search}`);

const HOLD_MS = 450; // how long to hold a button
const SECOND_TAP_MS = 400; // the second tap of a double tap comes within this time
const CLOSES_AFTER_MS = 8000; // without a touch
const SMALLEST = { width: 340, height: 220 };
const FULL_WIDTH = 760;

const between = (low, value, high) => Math.max(low, Math.min(value, high));
const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

// Tells a normal tap from a tap on the triangle or a hold. Both of those only count when `canGrow`. With
// `opens`, a normal tap does the same.
export function listenToTile(element, { canGrow, opens, onTap, onGrow }) {
  let holding;
  let held = false;
  const letGo = () => clearTimeout(holding);
  element.addEventListener('pointerdown', () => {
    held = false;
    letGo();
    holding = setTimeout(() => {
      if (!canGrow()) return;
      held = true;
      onGrow();
    }, HOLD_MS);
  });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) element.addEventListener(name, letGo);
  element.addEventListener('contextmenu', (event) => event.preventDefault()); // Chrome's menu after a hold
  element.addEventListener('click', (event) => {
    if (held) held = false; // the finger that held the button lets go
    else if (canGrow() && (opens() || event.target.closest('.more'))) onGrow();
    else onTap(event);
  });
}

// `over` is the button that grows. Each option is { label, strong, onChoose }; without onChoose it only
// closes, and with `element` that is the button. `body` is something to set first, and then it gets all the
// height. Returns a function that makes it small again.
export function grow(over, { look, text, body, options, closesAfter = CLOSES_AFTER_MS, onClose }) {
  const deck = over.parentElement;
  const layer = make('div', 'grown');
  const panel = make('div', 'panel');
  panel.dataset.colour = look.colour;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', text);
  const icon = make('span', 'icon');
  icon.append(iconOf(look));
  const choices = make('div', 'choices');
  const chosen = new Map(options.map(({ element, label, strong, onChoose }) => [element || make('button', strong ? 'strong' : '', label), onChoose]));
  choices.append(...chosen.keys());
  panel.classList.toggle('many', options.length > 2 || Boolean(look.choices)); // then the icon makes room
  panel.classList.toggle('full', Boolean(body));
  panel.append(...(body ? [make('p', '', text), body, choices] : [icon, make('p', '', text), choices]));
  layer.append(panel);

  // Twice the button, in the same place, but always inside the screen. A wide button has the width already.
  const width = body ? Math.min(FULL_WIDTH, deck.offsetWidth) : between(SMALLEST.width, over.offsetWidth * (over.dataset.span > 1 ? 1 : 2), deck.offsetWidth);
  Object.assign(panel.style, { width: `${width}px`, minHeight: `${body ? deck.offsetHeight : between(SMALLEST.height, over.offsetHeight * 2, deck.offsetHeight)}px` });
  document.body.append(layer);
  const height = Math.min(panel.offsetHeight, deck.offsetHeight); // more to choose from makes it taller
  const left = between(0, over.offsetLeft + (over.offsetWidth - width) / 2, deck.offsetWidth - width);
  const top = between(0, over.offsetTop + (over.offsetHeight - height) / 2, deck.offsetHeight - height);
  Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, height: `${height}px`, minHeight: '' });
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const x = over.offsetLeft - left;
    const y = over.offsetTop - top;
    panel.animate([
      { transformOrigin: '0 0', transform: `translate(${x}px, ${y}px) scale(${over.offsetWidth / width}, ${over.offsetHeight / height})` },
      { transformOrigin: '0 0', transform: 'none' },
    ], { duration: 160, easing: 'cubic-bezier(.2, .8, .3, 1)' });
  }

  let closing;
  const opened = performance.now();
  function close() {
    clearTimeout(closing);
    layer.remove();
    onClose();
  }
  const closeLater = () => {
    clearTimeout(closing);
    closing = setTimeout(close, closesAfter);
  };
  closeLater();

  // Only a touch that began here counts, so neither the finger that held the button nor the second tap
  // of a double tap can start anything.
  let began = false;
  layer.addEventListener('pointerdown', () => {
    began = performance.now() - opened > SECOND_TAP_MS;
    closeLater();
  });
  layer.addEventListener('click', (event) => {
    if (event.detail && !began) return; // detail is 0 when a key did it
    chosen.get(event.target)?.();
    if (event.target === layer || chosen.has(event.target)) close();
  });
  return close;
}
