// The volume: a bar to slide on top, and two buttons for a little less or more below it.
// The bar moves as far as the finger does, wherever the finger starts. So touching it by accident never
// makes the PC loud all at once. A tap on it mutes the PC, or lets it sound again.
const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);
const { makeIcon } = await import(`/tile.js${new URL(import.meta.url).search}`);

const SLIDES_AFTER = 8; // pixels. Less than that is a tap.
const SETTLES_MS = 1500; // how long the PC may take to say the new level
const ANSWER_MS = 2500;
const make = (tag, className) => Object.assign(document.createElement(tag), { className });
const turned = matchMedia('(orientation: portrait) and (pointer: coarse)'); // the page is drawn on its side then, see deck.css

// `onPress` gets 'quieter', 'louder', 'sound' to mute or not, or a level as text. While the finger slides, it
// gets `true` too. It returns a promise that is done when the PC has answered.
export function makeSlider({ onPress }) {
  const element = make('div', 'slider');
  element.setAttribute('role', 'group');
  const bar = make('div', 'bar');
  bar.setAttribute('role', 'slider');
  bar.setAttribute('aria-valuemin', 0);
  bar.setAttribute('aria-valuemax', 100);
  const [fill, icon, text] = ['fill', 'icon', 'level'].map((name) => make('span', name));
  bar.append(fill, icon, text);
  const showIcon = makeIcon(icon);
  const buttons = [['quieter', 'Quieter'], ['louder', 'Louder']].map(([what, label]) => {
    const button = Object.assign(make('button', what), { type: 'button' });
    button.dataset.what = what;
    button.setAttribute('aria-label', label);
    button.append(drawIcon(what));
    return button;
  });
  element.append(bar, ...buttons);

  let now = {};
  let level; // what the bar shows
  let finger; // { id, from, level, slides }, while one is on the bar
  let slid = false; // the click that comes after sliding isn't a tap
  let settling;
  let answering;
  let sending = false;
  let wanted; // the newest level that the PC doesn't have yet

  const muted = () => now.state === 'off' && !settling && !finger?.slides;
  function draw() {
    const off = muted();
    for (const part of [bar, ...buttons]) {
      part.dataset.colour = (off && now.otherColour) || now.colour;
      part.dataset.state = off && !now.otherColour ? 'off' : '';
    }
    bar.classList.toggle('silent', off);
    bar.style.setProperty('--level', (level ?? 0) / 100);
    showIcon({ picture: now.picture, icon: off ? 'sound-off' : 'sound' }); // a chosen logo stays, and the text says Muted
    if (!answering) text.textContent = off ? 'Muted' : level === undefined ? '' : `${level}%`;
    bar.setAttribute('aria-valuenow', level ?? 0);
    bar.setAttribute('aria-valuetext', text.textContent);
  }

  // One at a time, so that they can't overtake each other. Levels in between are skipped.
  async function send() {
    if (sending) return;
    sending = true;
    while (wanted !== undefined) {
      const next = wanted;
      wanted = undefined;
      await onPress(String(next), true);
    }
    sending = false;
    if (!finger?.slides) settle();
  }
  // Until then, an older level from the PC must not pull the bar back.
  function settle() {
    clearTimeout(settling);
    settling = setTimeout(() => {
      settling = undefined;
      level = now.level;
      draw();
    }, SETTLES_MS);
  }

  const along = ({ clientX, clientY }) => (turned.matches ? clientY : clientX);
  bar.addEventListener('pointerdown', (event) => {
    slid = false;
    if (finger || level === undefined) return;
    finger = { id: event.pointerId, from: along(event), level };
  });
  bar.addEventListener('pointermove', (event) => {
    if (event.pointerId !== finger?.id) return;
    const way = along(event) - finger.from;
    if (!finger.slides) {
      if (Math.abs(way) < SLIDES_AFTER) return;
      Object.assign(finger, { slides: true, from: along(event) }); // from here on, so that it doesn't jump
      slid = true;
      bar.setPointerCapture(event.pointerId);
      clearTimeout(settling);
      settling = undefined;
      draw();
      return;
    }
    const next = Math.round(Math.max(0, Math.min(finger.level + (way / bar.offsetWidth) * 100, 100)));
    if (next === level) return;
    level = wanted = next;
    draw();
    send();
  });
  for (const name of ['pointerup', 'pointercancel']) {
    bar.addEventListener(name, (event) => {
      if (event.pointerId !== finger?.id) return;
      const { slides } = finger;
      finger = undefined;
      if (slides) settle();
      draw();
    });
  }

  return {
    element,
    tap(event) {
      const what = event.target.closest('button')?.dataset.what || 'sound';
      if (what === 'sound' && slid) {
        slid = false;
        return undefined;
      }
      clearTimeout(settling); // the next level comes from the PC
      settling = undefined;
      return onPress(what);
    },
    canHold: () => false,
    look(look) {
      now = look;
      element.setAttribute('aria-label', now.label);
      bar.setAttribute('aria-label', now.label);
      element.style.setProperty('--icon', (now.iconSize || 100) / 100);
      if (settling && now.level === level && now.state !== 'off') { // it has arrived
        clearTimeout(settling);
        settling = undefined;
      }
      if (!settling && !finger?.slides) level = now.level;
      draw();
    },
    answer(message) {
      if (!message) return;
      text.textContent = message;
      clearTimeout(answering);
      answering = setTimeout(() => { answering = undefined; draw(); }, ANSWER_MS);
    },
  };
}
