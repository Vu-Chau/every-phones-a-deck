const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);

const SILENCE_MS = 12000; // the PC says it's there every 5 seconds
const ANSWER_MS = 2500;
const RETRY_MS = 3000;
const DARK_AFTER_MS = 5 * 60 * 1000; // without a touch
const SECOND_TAP_MS = 400;

const deck = document.querySelector('#deck');
const notice = document.querySelector('#notice');

function showNotice(title, text) {
  notice.querySelector('h1').textContent = title;
  notice.querySelector('p').textContent = text;
  notice.hidden = false;
}
const showWaiting = () => showNotice('Waiting for the PC', 'The deck comes back by itself when the PC is on.');
const showUnpaired = () => showNotice('Not paired yet', 'Connect the phone to the PC with the cable. The PC then pairs it by itself.');

// A browser only allows full screen after a tap, and turning the page only in full screen.
// So the first tap on any button does both. Opened from the home screen, neither is needed.
async function fillScreen() {
  if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
  if (matchMedia('(display-mode: fullscreen)').matches) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch { /* the deck also works upright and with the browser bar */ }
}

async function keepAwake() {
  try {
    await navigator.wakeLock?.request('screen');
  } catch { /* battery saver can refuse this; the deck still works */ }
}

// The program's own icon, or our drawing when this PC doesn't have it.
function picture({ picture: name, icon }) {
  const image = Object.assign(new Image(), { src: `/pictures/${name}.png`, alt: '' });
  image.onerror = () => image.replaceWith(drawIcon(icon));
  return image;
}

function makeButton(id) {
  const element = document.createElement('button');
  element.className = 'button';
  element.dataset.id = id;
  const icon = Object.assign(document.createElement('span'), { className: 'icon' });
  const label = Object.assign(document.createElement('span'), { className: 'label' });
  label.setAttribute('aria-live', 'polite');
  element.append(icon, label);

  let usual = '';
  let answering;
  return {
    element,
    look(now) {
      element.dataset.state = now.state || '';
      icon.replaceChildren(now.picture ? picture(now) : drawIcon(now.icon));
      usual = now.label;
      if (!answering) label.textContent = usual;
    },
    answer(message) {
      if (!message) return;
      label.textContent = message;
      clearTimeout(answering);
      answering = setTimeout(() => { answering = undefined; label.textContent = usual; }, ANSWER_MS);
    },
  };
}

// The phone itself only wakes with a double tap or its power button. So it stays on, and the page
// goes black instead, which on this kind of screen (AMOLED) means the pixels are off. One tap brings
// the buttons back without pressing one, and neither does the second tap of a double tap.
function goDarkWhenIdle() {
  const dark = Object.assign(document.createElement('div'), { id: 'dark', hidden: true });
  document.body.append(dark);
  let idle;
  let clear;

  function touched() {
    clearTimeout(clear);
    dark.classList.add('lifted');
    clearTimeout(idle);
    idle = setTimeout(() => {
      dark.classList.remove('lifted');
      dark.hidden = false;
    }, DARK_AFTER_MS);
  }
  function released() {
    fillScreen();
    clear = setTimeout(() => { dark.hidden = true; }, SECOND_TAP_MS);
  }
  document.addEventListener('pointerdown', touched, true);
  dark.addEventListener('pointerup', released);
  dark.addEventListener('pointercancel', released);
  touched();

  return () => {
    document.removeEventListener('pointerdown', touched, true);
    clearTimeout(idle);
    clearTimeout(clear);
    dark.remove();
  };
}

export function start({ version, update }) {
  const buttons = new Map();
  let events;
  let silence;
  let again;
  let stopped = false;
  const stopDarkening = goDarkWhenIdle();

  async function press(id) {
    navigator.vibrate?.(15);
    fillScreen();
    let message;
    try {
      const response = await fetch('/api/press', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
        signal: AbortSignal.timeout(8000),
      });
      ({ message } = await response.json());
    } catch {
      message = 'The PC did not answer';
    }
    buttons.get(id)?.answer(message);
  }

  function heard() {
    notice.hidden = true;
    clearTimeout(silence);
    silence = setTimeout(showWaiting, SILENCE_MS);
  }
  function loadSoon() {
    clearTimeout(again);
    again = setTimeout(load, RETRY_MS);
  }

  // Returns whether the page can go on listening.
  async function draw() {
    const response = await fetch('/api/deck');
    if (stopped) return false;
    if (response.status === 401) {
      showUnpaired();
      return false;
    }
    const { buttons: list, version: newest } = await response.json();
    if (newest !== version && !version.startsWith(`${newest}-`)) {
      update(newest);
      return false;
    }
    buttons.clear();
    for (const now of list) {
      const button = makeButton(now.id);
      button.element.addEventListener('click', () => press(now.id));
      button.look(now);
      buttons.set(now.id, button);
    }
    deck.replaceChildren(...[...buttons.values()].map(({ element }) => element));
    return true;
  }

  function listen() {
    events?.close();
    events = new EventSource('/api/events');
    let lost = false;
    events.onopen = () => {
      heard();
      if (lost) draw().catch(() => {}); // the PC may have changed in the meantime
      lost = false;
    };
    events.addEventListener('alive', heard);
    events.addEventListener('look', (event) => {
      const now = JSON.parse(event.data);
      buttons.get(now.id)?.look(now);
    });
    events.addEventListener('reload', () => update(`dev-${Date.now()}`)); // only while working on the page
    events.onerror = () => {
      lost = true;
      showWaiting();
      if (events.readyState === EventSource.CLOSED) loadSoon();
    };
  }

  async function load() {
    try {
      if (await draw()) listen();
    } catch {
      if (stopped) return;
      showWaiting();
      loadSoon();
    }
  }

  function rest() {
    clearTimeout(silence);
    clearTimeout(again);
    events?.close();
  }

  // While the page is out of sight it lets go of the PC, so the PC knows when to open it again.
  function seen() {
    rest();
    if (document.visibilityState !== 'visible') return;
    keepAwake();
    load();
  }
  document.addEventListener('visibilitychange', seen);
  seen();

  return {
    stop() {
      stopped = true;
      stopDarkening();
      document.removeEventListener('visibilitychange', seen);
      rest();
    },
  };
}
