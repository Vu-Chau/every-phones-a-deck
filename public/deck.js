const deck = document.querySelector('#deck');
const notice = document.querySelector('#notice');
const SILENCE_MS = 12000; // the PC says it's there every 5 seconds
const ANSWER_MS = 2500;

function showNotice(title, text) {
  notice.querySelector('h1').textContent = title;
  notice.querySelector('p').textContent = text;
  notice.hidden = false;
}

const buttons = new Map(); // id -> { look(state of the button), answer(short message) }

function makeButton({ id }) {
  const element = document.createElement('button');
  element.className = 'button';
  element.dataset.id = id;
  const label = Object.assign(document.createElement('span'), { className: 'label' });
  const hint = Object.assign(document.createElement('span'), { className: 'hint' });
  hint.setAttribute('aria-live', 'polite');
  element.append(label, hint);

  let usualHint = '';
  let answering;
  buttons.set(id, {
    look(now) {
      element.dataset.state = now.state || '';
      label.textContent = now.label;
      usualHint = now.hint;
      if (!answering) hint.textContent = usualHint;
    },
    answer(message) {
      hint.textContent = message;
      clearTimeout(answering);
      answering = setTimeout(() => { answering = undefined; hint.textContent = usualHint; }, ANSWER_MS);
    },
  });
  element.addEventListener('click', () => press(id));
  return element;
}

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

// A browser only allows full screen after a tap, and turning the page only in full screen.
// So the first tap on any button does both.
async function fillScreen() {
  if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch { /* the deck also works upright and with the browser bar */ }
}

async function keepAwake() {
  if (document.visibilityState !== 'visible') return;
  try {
    await navigator.wakeLock?.request('screen');
  } catch { /* battery saver can refuse this; the deck still works */ }
}

let silence;
function heard() {
  notice.hidden = true;
  clearTimeout(silence);
  silence = setTimeout(waiting, SILENCE_MS);
}
function waiting() {
  showNotice('Waiting for the PC', 'The deck comes back by itself when the PC is on and the cable is in.');
}

function listen() {
  const events = new EventSource('/api/events');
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
  events.addEventListener('reload', () => location.reload());
  events.onerror = () => {
    lost = true;
    waiting();
    if (events.readyState === EventSource.CLOSED) setTimeout(load, 3000);
  };
}

async function draw() {
  const response = await fetch('/api/deck');
  if (response.status === 401) {
    showNotice('Not paired yet', 'Unplug the phone and plug it in again. The PC pairs it over the cable.');
    return false;
  }
  const { buttons: list, test } = await response.json();
  buttons.clear();
  deck.replaceChildren(...list.map(makeButton));
  for (const now of list) buttons.get(now.id).look(now);
  document.querySelector('#test').hidden = !test;
  return true;
}

async function load() {
  try {
    if (await draw()) listen();
  } catch {
    waiting();
    setTimeout(load, 3000);
  }
}

document.addEventListener('visibilitychange', keepAwake);
keepAwake();
load();
