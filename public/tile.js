// One button, as the phone and the app on the PC both show it.
const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);
const { makeLine } = await import(`/line.js${new URL(import.meta.url).search}`);

const ANSWER_MS = 2500;
const READ_MS = 90; // for each letter of a long answer
const COLUMNS = [1, 1, 2, 3, 2, 3, 3, 4, 4, 5, 5, 4, 4]; // in a folder with 0 to 12 spots, so that no row is almost empty

// Where a logo is: one of our examples, or a picture on this PC.
export const addressOf = (picture) => (picture.startsWith('logo-') ? `/logos/${picture.slice('logo-'.length)}.svg` : `/pictures/${picture}.png`);

// The chosen logo or the program's own icon, or our drawing when this PC doesn't have it. What is missing isn't asked
// for again, so that an opening folder shows our drawing right away. Only a new connection looks again.
const missing = new Set();
export const lookAgain = () => missing.clear();
export function iconOf({ picture, icon }) {
  if (!picture || missing.has(picture)) return drawIcon(icon);
  const image = Object.assign(new Image(), { src: addressOf(picture), alt: '', draggable: false, decoding: 'sync' });
  image.onerror = () => {
    missing.add(picture);
    image.replaceWith(drawIcon(icon));
  };
  return image;
}
// The same for an element that shows one icon after another. A picture that stays isn't loaded again, so it doesn't
// flicker while a level or a name beside it changes.
export function makeIcon(element) {
  let shown;
  return ({ picture, icon }) => {
    const wanted = `${picture || ''} ${icon}`;
    if (wanted === shown) return;
    shown = wanted;
    element.replaceChildren(iconOf({ picture, icon }));
  };
}

// Whether one tap starts it: a closed program for which someone chose that in the app on the PC.
export const startsNow = ({ state, starts }) => state === 'closed' && Boolean(starts);
// Whether there is something to choose in it: Start for a closed program, one of several things, or a time.
export const canGrow = ({ state, choices, timer, starts }) => (state === 'closed' && !starts) || choices?.list.length > 1 || Boolean(timer);

// `drawsIcon` is for a button that has more than an icon there, see folder.js.
export function makeTile(drawsIcon = makeIcon) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'button';
  const icon = Object.assign(document.createElement('span'), { className: 'icon' });
  const label = Object.assign(document.createElement('span'), { className: 'label' });
  label.setAttribute('aria-live', 'polite');
  // Two smaller lines, for a look that has them
  const detail = Object.assign(document.createElement('span'), { className: 'detail' });
  const foot = Object.assign(document.createElement('span'), { className: 'foot' });
  element.append(icon, label);
  const more = Object.assign(document.createElement('span'), { className: 'more' }); // the triangle

  const showIcon = drawsIcon(icon);
  const [labelLine, footLine] = [label, foot].map((line) => makeLine(line, { space: element }));
  let words = {};
  let answering;
  function drawWords() {
    const { label: first, detail: second, foot: third } = words;
    detail.textContent = second || '';
    if (second) label.after(detail);
    else detail.remove();
    if (third) element.append(foot);
    else foot.remove();
    labelLine.show(first, third ? {} : words); // the last line is the one that can be long
    footLine.show(third || '', words);
  }
  return {
    element,
    look(now) {
      const other = now.state === 'off' && now.otherColour; // chosen for this state, so it isn't dark then
      element.dataset.colour = other || now.colour;
      element.dataset.state = other ? '' : now.state || '';
      element.style.setProperty('--icon', (now.iconSize || 100) / 100);
      if (canGrow(now)) element.append(more);
      else more.remove();
      showIcon(now);
      words = now;
      if (!answering) drawWords();
    },
    answer(message) {
      if (!message) return;
      detail.remove();
      foot.remove();
      labelLine.show(message);
      clearTimeout(answering);
      answering = setTimeout(() => { answering = undefined; drawWords(); }, Math.max(ANSWER_MS, message.length * READ_MS));
    },
  };
}

// How the buttons in a folder are arranged, the same when it is open and in the small pictures on it. Most take one spot,
// and some more, side by side. Each goes to the first row that has room for it, as `dense` in the style sheets does.
export function arrange(inside) {
  const spots = inside.reduce((sum, { span }) => sum + span, 0);
  const columns = Math.max(COLUMNS[spots] || 5, ...inside.map(({ span }) => span));
  const room = []; // what is left in each row
  for (const { span } of inside) {
    const row = room.findIndex((left) => left >= span);
    if (row < 0) room.push(columns - span);
    else room[row] -= span;
  }
  return { columns, rows: Math.max(1, room.length) };
}

// A folder, with small pictures of the buttons in it, as on a phone. Its look has `inside`: how each of them looks.
// `inner` changes one of those.
export function makeFolder() {
  let small = new Map(); // id -> { element, shown }
  function draw(one) {
    const { element, shown } = small.get(one.id) || {};
    if (!element) return;
    const picture = one.logo || one.picture;
    const colour = (one.state === 'off' && one.otherColour) || one.colour;
    const now = [picture, one.icon, colour, one.state].join(' ');
    if (now === shown) return;
    small.get(one.id).shown = now;
    element.dataset.colour = colour;
    element.dataset.state = one.otherColour ? '' : one.state || '';
    element.replaceChildren(iconOf({ picture, icon: one.icon }));
  }
  const tile = makeTile((icon) => {
    const usual = makeIcon(icon);
    return (now) => {
      small = new Map();
      if (now.picture || !now.inside?.length) return usual(now);
      const plate = Object.assign(document.createElement('span'), { className: 'small' });
      const { columns, rows } = arrange(now.inside);
      icon.style.setProperty('--columns', columns);
      icon.style.setProperty('--rows', rows);
      for (const one of now.inside) {
        const element = document.createElement('span');
        element.style.gridColumn = `span ${one.span}`;
        small.set(one.id, { element });
        draw(one);
      }
      plate.append(...[...small.values()].map(({ element }) => element));
      return icon.replaceChildren(plate);
    };
  });
  tile.element.classList.add('folder');
  return { ...tile, inner: draw };
}
