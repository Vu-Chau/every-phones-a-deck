const { search } = new URL(import.meta.url);
const { canGrow, lookAgain, makeFolder, makeTile, startsNow } = await import(`/tile.js${search}`);
const { grow, listenToTile } = await import(`/grow.js${search}`);
const { openFolder } = await import(`/folder.js${search}`);
const { makePlayer } = await import(`/player.js${search}`);
const { makeSlider } = await import(`/slider.js${search}`);
const { aheadOf, makeTimer } = await import(`/timer.js${search}`);
const { makeWaiting } = await import(`/waiting.js${search}`);

const SILENCE_MS = 12000; // the PC says it's there every 5 seconds
const RETRY_MS = 3000;
const REST_AFTER_MS = 5 * 60 * 1000; // without a touch
const SLEEP_AFTER_MS = 15 * 1000; // the same, while the PC's screen is off
const SECOND_TAP_MS = 400;
const TIMER_CLOSES_AFTER_MS = 30 * 1000; // setting a time takes longer than choosing
const READ_MS = 2500; // what a button in a folder answers, before the folder closes

const deck = document.querySelector('#deck');

// A browser only allows full screen after a tap, and turning the page only in full screen.
// So any tap does both when needed. Our own app is full screen already, so there it isn't.
const inOurApp = navigator.userAgent.includes('PhoneDeckApp');
const canFill = () => !inOurApp && matchMedia('(pointer: coarse)').matches && !document.fullscreenElement
  && !matchMedia('(display-mode: fullscreen)').matches;
async function fillScreen() {
  if (!canFill()) return;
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

// A layer over the buttons, for these things:
// - The phone never sleeps, because it only wakes with a double tap or its power button. Without a
//   touch for a while, the page rests instead. While the PC is there, the buttons stay visible and
//   only dim, which is easier on the screen, and a tap still presses. Without the PC there is nothing
//   to press, so the page goes black: on this kind of screen (AMOLED) that means the pixels are off.
//   A tap brings it back, and so does the PC.
// - While the PC's screen is off, the phone's screen can really go off: nobody sits there, and it comes
//   on again together with the PC's. The page can't do that, so it asks the PC.
// - When the page comes into view, the PC taps the phone once, so it goes full screen by itself.
// The layer catches those taps, and the second tap of a double tap, so none of them press a button.
function makeLayer() {
  const layer = Object.assign(document.createElement('div'), { id: 'dark', hidden: true });
  document.body.append(layer);
  let idle;
  let clear;
  let expectingTap = false;
  let withPc = false;
  let screenOn = true; // the PC's

  async function rest() {
    const inFront = document.visibilityState === 'visible'; // and not another app on the phone
    if (!screenOn && inFront && /Android/.test(navigator.userAgent)) {
      const asleep = await fetch('/api/sleep', { method: 'POST', signal: AbortSignal.timeout(8000) }).then(({ ok }) => ok, () => false);
      if (asleep) return;
    }
    layer.classList.remove('lifted');
    layer.classList.toggle('dim', withPc);
    layer.hidden = false;
  }
  function restLater() {
    clearTimeout(idle);
    idle = setTimeout(rest, screenOn ? REST_AFTER_MS : SLEEP_AFTER_MS);
  }

  function light() {
    clearTimeout(clear);
    if (layer.classList.contains('dim')) layer.hidden = true; // so that this tap reaches the button
    layer.classList.remove('dim');
    layer.classList.add('lifted');
    restLater();
  }
  function hideSoon() {
    clearTimeout(clear);
    clear = setTimeout(() => { layer.hidden = !expectingTap; }, SECOND_TAP_MS);
  }
  function released() {
    fillScreen();
    hideSoon();
  }
  document.addEventListener('pointerdown', light, true);
  layer.addEventListener('pointerup', released);
  layer.addEventListener('pointercancel', hideSoon);

  function wake() {
    light();
    hideSoon();
  }

  return {
    wake,
    pcIsThere(now) {
      if (withPc === now) return;
      withPc = now;
      wake();
    },
    pcScreen(on) {
      if (screenOn === on) return;
      screenOn = on;
      if (on) wake();
      else restLater();
    },
    async fill() {
      if (!canFill() || expectingTap) return;
      expectingTap = true;
      layer.hidden = false;
      try {
        await fetch('/api/tap', { method: 'POST', signal: AbortSignal.timeout(5000) });
      } catch { /* then the first real tap does it */ }
      expectingTap = false;
      hideSoon();
    },
    remove() {
      document.removeEventListener('pointerdown', light, true);
      clearTimeout(idle);
      clearTimeout(clear);
      layer.remove();
    },
  };
}

export function start({ version, update }) {
  const buttons = new Map();
  const looks = new Map(); // id -> how the button looks right now
  let grown; // { id, close } while a button has grown
  let folder; // { id, close, closeIn } while one is open
  let events;
  let silence;
  let again;
  let stopped = false;
  let justSeen = false;
  const layer = makeLayer();
  const waiting = makeWaiting(document.querySelector('#notice'));

  // `more` says what was chosen in a grown button: { start: true } or { choice: an id }.
  // `slides` is while a finger still moves.
  async function press(id, more = {}, slides = false) {
    if (!slides) navigator.vibrate?.(15);
    fillScreen();
    if (more.start) buttons.get(id)?.answer('Starting');
    if (more.choice) buttons.get(id)?.opening?.(more.choice);
    let answer;
    try {
      const response = await fetch('/api/press', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...more }),
        signal: AbortSignal.timeout(more.choice ? 28000 : 8000), // a song has to open a program first
      });
      answer = await response.json();
    } catch {
      answer = { message: 'The PC did not answer' };
    }
    buttons.get(id)?.answer(answer.message);
    // A folder closes after a tap. It stays for buttons that people tap several times, such as Louder.
    if (folder?.holds(id) && !looks.get(id).quick) folder.closeIn(answer.message ? READ_MS : 0);
    return answer;
  }

  function growTile(id) {
    navigator.vibrate?.(25);
    fillScreen();
    grown?.close();
    const look = looks.get(id);
    if (look.timer) return growTimer(look);
    const { question, now, list } = look.choices || {};
    const close = grow(buttons.get(id).element, {
      look,
      text: question || `${look.label} isn't open`,
      options: list
        ? list.map((one) => ({ label: one.label, strong: one.id === now, onChoose: () => one.id !== now && press(id, { choice: one.id }) }))
        : [{ label: 'Cancel' }, { label: 'Start', strong: true, onChoose: () => press(id, { start: true }) }],
      onClose: () => { grown = undefined; },
    });
    grown = { id, close };
    return undefined;
  }

  function growTimer({ id, ...look }) {
    const timer = makeTimer(look.timer, look.ahead);
    const close = grow(buttons.get(id).element, {
      look,
      text: 'When should the PC shut down?',
      body: timer.element,
      closesAfter: TIMER_CLOSES_AFTER_MS,
      options: [
        look.timer.set ? { label: "Don't shut down", onChoose: () => press(id, { choice: 'cancel' }) } : { label: 'Cancel' },
        { element: timer.main, onChoose: () => press(id, { choice: timer.choice() }) },
      ],
      onClose: () => {
        timer.stop();
        grown = undefined;
      },
    });
    grown = { id, close };
  }

  function open(id) {
    const look = looks.get(id);
    navigator.vibrate?.(15);
    fillScreen();
    grown?.close();
    folder?.close();
    if (!look.inside.length) return buttons.get(id).answer('Fill it in the app on the PC');
    const inside = look.inside.map(({ id: one, span }) => ({ ...looks.get(one), span }));
    const { close, closeIn } = openFolder(buttons.get(id).element, {
      look,
      elements: inside.map(makeButton),
      busy: () => Boolean(grown),
      onClose: () => {
        for (const one of inside) buttons.delete(one.id);
        folder = undefined;
      },
    });
    folder = { id, close, closeIn, holds: (one) => inside.some((button) => button.id === one) };
    for (const one of inside) buttons.get(one.id).look(looks.get(one.id)); // now that they have their size
    return undefined;
  }

  function show(now) {
    if (now.timer) now.ahead = aheadOf(now.timer);
    looks.set(now.id, now);
    buttons.get(now.id)?.look(now);
    for (const { id, inside } of looks.values()) if (inside?.some((one) => one.id === now.id)) buttons.get(id)?.inner(now);
    if (grown?.id === now.id && !canGrow(now)) grown.close(); // it was opened in the meantime
  }

  function lose() {
    folder?.close();
    waiting.show();
    layer.pcIsThere(false);
  }
  function heard() {
    waiting.hide();
    layer.pcIsThere(true);
    clearTimeout(silence);
    silence = setTimeout(lose, SILENCE_MS);
  }
  function loadSoon() {
    clearTimeout(again);
    again = setTimeout(load, RETRY_MS);
  }

  // `now` is how it looks, with its size: { span, high }.
  function makeButton(now) {
    const onPress = (choice, slides) => press(now.id, { choice }, slides);
    const inParts = now.player || now.slider; // it has buttons of its own
    const button = (now.player && makePlayer({ id: now.id, span: now.span, high: now.high, onPress }))
      || (now.slider && makeSlider({ onPress }))
      || (now.inside && makeFolder())
      || makeTile();
    listenToTile(button.element, now.inside ? { canGrow: () => true, opens: () => true, onGrow: () => open(now.id) } : {
      canGrow: () => (inParts ? button.canHold() : canGrow(looks.get(now.id))),
      opens: () => looks.get(now.id).choices?.opens || looks.get(now.id).timer,
      onTap: (event) => (inParts ? button.tap(event) : press(now.id, startsNow(looks.get(now.id)) ? { start: true } : {})),
      onGrow: () => (now.player ? button.hold() : growTile(now.id)),
    });
    button.element.style.gridArea = `span ${now.high || 1} / span ${now.span}`; // the grid fills its rows in this order
    buttons.set(now.id, button);
    return button.element;
  }

  // Returns whether the page can go on listening.
  async function draw() {
    const response = await fetch('/api/deck');
    if (stopped) return false;
    if (response.status === 401) {
      waiting.showUnpaired();
      return false;
    }
    const { buttons: list, columns, rows, screenOn, canWake, version: newest } = await response.json();
    if (newest !== version && !version.startsWith(`${newest}-`)) {
      update(newest);
      return false;
    }
    waiting.pcCanWake(canWake);
    layer.pcScreen(screenOn);
    grown?.close();
    folder?.close();
    buttons.clear();
    looks.clear();
    deck.style.setProperty('--columns', columns);
    deck.style.setProperty('--rows', rows);
    deck.replaceChildren(...list.map((now) => {
      if (!now) return document.createElement('span'); // an empty spot
      for (const one of now.inside || []) looks.set(one.id, one.timer ? { ...one, ahead: aheadOf(one.timer) } : one);
      const element = makeButton(now);
      show(now);
      return element;
    }));
    return true;
  }

  function listen() {
    events?.close();
    events = new EventSource('/api/events');
    let lost = false;
    events.onopen = () => {
      heard();
      if (lost) {
        lookAgain();
        draw().catch(() => {}); // the PC may have changed in the meantime
      }
      lost = false;
    };
    events.addEventListener('alive', heard);
    events.addEventListener('look', (event) => {
      show(JSON.parse(event.data));
    });
    events.addEventListener('screen', (event) => layer.pcScreen(JSON.parse(event.data).on));
    events.addEventListener('layout', () => draw().catch(() => {})); // changed in the app on the PC
    events.addEventListener('reload', () => update(`dev-${Date.now()}`)); // only while working on the page
    events.onerror = () => {
      lost = true;
      lose();
      if (events.readyState === EventSource.CLOSED) loadSoon();
    };
  }

  async function load() {
    lookAgain();
    try {
      if (!await draw()) return;
      listen();
      if (justSeen) layer.fill();
      justSeen = false;
    } catch {
      if (stopped) return;
      lose();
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
    layer.wake();
    justSeen = true;
    load();
  }
  document.addEventListener('visibilitychange', seen);
  seen();

  return {
    stop() {
      stopped = true;
      grown?.close();
      folder?.close();
      waiting.remove();
      layer.remove();
      document.removeEventListener('visibilitychange', seen);
      rest();
    },
  };
}
