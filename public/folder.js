// An open folder: a button that holds other buttons. tile.js has the button itself.
const { unfold } = await import(`/grow.js${new URL(import.meta.url).search}`);

const COLUMNS = [1, 1, 2, 3, 2, 3, 3, 4, 4, 5, 5, 4, 4]; // for 0 to 12 spots, so that no row is almost empty
const LARGEST = { width: 205, height: 150 }; // of a button in an open folder
const ROOM = { side: 24, top: 64 }; // around the buttons: the name, and some space to tap outside
const SECOND_TAP_MS = 300; // after this, a tap is no longer the second one of a double tap
const CLOSES_AFTER_MS = 15000; // without a touch
const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });

// How the buttons in an open folder are arranged. Most take one spot, and some more, side by side.
export function arrange(inside) {
  const spots = inside.reduce((sum, { span }) => sum + span, 0);
  const columns = Math.max(COLUMNS[spots] || 5, ...inside.map(({ span }) => span));
  return { columns, rows: Math.ceil(spots / columns) };
}

// Opens it over the button `over`. `elements` are its buttons. Returns what closes it, now or after a while.
// `busy` says whether something lies over the folder, so that it has to wait.
export function openFolder(over, { look, elements, busy, onClose }) {
  const layer = make('div', 'grown');
  const panel = make('div', 'open-folder');
  panel.dataset.colour = look.colour;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', look.label);
  const grid = make('div', 'inside');
  const { columns, rows } = arrange(look.inside);
  grid.style.setProperty('--columns', columns);
  grid.append(...elements);
  panel.append(make('h2', '', look.label), grid);
  layer.append(panel);
  document.body.append(layer);
  const { offsetWidth: width, offsetHeight: height } = document.body;
  unfold(panel, over, {
    width: Math.min(width - ROOM.side, Math.max(340, columns * LARGEST.width)),
    height: Math.min(height - ROOM.side, rows * LARGEST.height + ROOM.top - ROOM.side),
  });

  let closing;
  const opened = performance.now();
  function close() {
    clearTimeout(closing);
    layer.remove();
    onClose();
  }
  function closeIn(time) {
    clearTimeout(closing);
    closing = setTimeout(() => (busy() ? closeIn(CLOSES_AFTER_MS) : close()), time);
  }
  closeIn(CLOSES_AFTER_MS);

  // The second tap of a double tap does nothing, and never reaches a button in the folder.
  let began = false;
  layer.addEventListener('pointerdown', (event) => {
    began = performance.now() - opened > SECOND_TAP_MS;
    closeIn(CLOSES_AFTER_MS);
    if (!began) event.stopPropagation();
  }, true);
  layer.addEventListener('click', (event) => {
    if (event.detail && !began) event.stopPropagation(); // detail is 0 when a key did it
    else if (event.target === layer) close();
  }, true);
  return { close, closeIn };
}
