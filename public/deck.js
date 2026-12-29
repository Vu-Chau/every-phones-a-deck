const deck = document.querySelector('#deck');
const notice = document.querySelector('#notice');
const SILENCE_MS = 12000; // the PC says it's there every 5 seconds
const ANSWER_MS = 2500;

function showNotice(title, text) {
  notice.querySelector('h1').textContent = title;
  notice.querySelector('p').textContent = text;
  notice.hidden = false;
}

function makeButton({ id, label, hint }) {
  const button = document.createElement('button');
  button.className = 'button';
  button.dataset.id = id;
  const labelText = Object.assign(document.createElement('span'), { className: 'label', textContent: label });
  const hintText = Object.assign(document.createElement('span'), { className: 'hint', textContent: hint });
  hintText.setAttribute('aria-live', 'polite');
  button.append(labelText, hintText);

  let restore;
  button.addEventListener('click', async () => {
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
    hintText.textContent = message;
    clearTimeout(restore);
    restore = setTimeout(() => { hintText.textContent = hint; }, ANSWER_MS);
  });
  return button;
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
  events.onopen = heard;
  events.addEventListener('alive', heard);
  events.addEventListener('reload', () => location.reload());
  events.onerror = () => {
    waiting();
    if (events.readyState === EventSource.CLOSED) setTimeout(load, 3000);
  };
}

async function load() {
  try {
    const response = await fetch('/api/deck');
    if (response.status === 401) {
      return showNotice('Not paired yet', 'Unplug the phone and plug it in again. The PC pairs it over the cable.');
    }
    const { buttons, test } = await response.json();
    deck.replaceChildren(...buttons.map(makeButton));
    document.querySelector('#test').hidden = !test;
    listen();
  } catch {
    waiting();
    setTimeout(load, 3000);
  }
}

document.addEventListener('visibilitychange', keepAwake);
keepAwake();
load();
