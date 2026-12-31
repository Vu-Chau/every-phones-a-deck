// One button, as the phone and the app on the PC both show it.
const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);
const { makeLine } = await import(`/line.js${new URL(import.meta.url).search}`);

const ANSWER_MS = 2500;
const READ_MS = 90; // for each letter of a long answer

// Where a logo is: one of our examples, or a picture on this PC.
export const addressOf = (picture) => (picture.startsWith('logo-') ? `/logos/${picture.slice('logo-'.length)}.svg` : `/pictures/${picture}.png`);

// The chosen logo or the program's own icon, or our drawing when this PC doesn't have it.
export function iconOf({ picture, icon }) {
  if (!picture) return drawIcon(icon);
  const image = Object.assign(new Image(), { src: addressOf(picture), alt: '', draggable: false, decoding: 'sync' });
  image.onerror = () => image.replaceWith(drawIcon(icon));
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

export function makeTile() {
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

  const showIcon = makeIcon(icon);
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
