import fs from 'node:fs';
import { ACTIONS, COLOURS, FITS, NAMES, REST, showVolume, STANDARD, weather } from './actions.js';
import { ADB, LAYOUT_FILE, LOG_FILE, PAIRED_FILE, PICTURES_DIR, PORT, PUBLIC_DIR, SETUP_DIR, VERSION, WIFI_FILE } from './config.js';
import { createLayout } from './layout.js';
import { networkCards } from './network-cards.js';
import { createPairing } from './pairing.js';
import { watch } from './pc.js';
import { createPictures } from './pictures.js';
import { openOnPhone, restartWireless, sleepPhone, tapPhone, wakePhone, watchPhones, works } from './phone.js';
import { createDeckServer } from './server.js';
import { createSetupServer } from './setup-server.js';
import { followWifi } from './wifi.js';

// A preview is only for looking at the page on this PC, next to a deck that is already running.
const preview = process.argv.includes('--preview');
const port = preview ? 8485 : PORT;
const setupPort = port + 2; // the startup app opens this one

if (LOG_FILE && fs.statSync(LOG_FILE, { throwIfNoEntry: false })?.size > 200_000) fs.rmSync(LOG_FILE);
function log(text) {
  console.log(text);
  if (LOG_FILE) fs.appendFileSync(LOG_FILE, `${new Date().toLocaleString('sv')} ${text}\n`);
}
function stop(error) {
  log(error.code === 'EADDRINUSE' ? 'Another deck is already running.' : `Stopped: ${error.stack}`);
  process.exit(1);
}
process.on('uncaughtException', stop);

let phone; // the connected phone, as Google's tool calls it
async function goToSleep() {
  if (!phone) throw new Error('no phone is connected');
  await sleepPhone({ adb: ADB, serial: phone });
  log("The phone's screen went off, like the PC's");
}
// The phone's screen follows the PC's. When the phone isn't connected yet, it wakes as soon as it is.
let wakes = false;
async function wake() {
  if (!wakes || !phone) return;
  wakes = false;
  await wakePhone({ adb: ADB, serial: phone }).catch(() => { wakes = true; });
}
const pairing = createPairing(PAIRED_FILE);
const layout = createLayout({ file: LAYOUT_FILE, ids: ACTIONS.map(({ id }) => id), standard: STANDARD, log });
if (layout.restored) createPictures(PICTURES_DIR).tidy(layout.all().profiles);
const shared = { version: VERSION, actions: ACTIONS, layout, publicDir: PUBLIC_DIR, picturesDir: PICTURES_DIR };
const deck = createDeckServer({ ...shared, port, pairing, tapPhone: async () => phone && tapPhone({ adb: ADB, serial: phone }), sleepPhone: goToSleep, networkCards, log });
deck.server.on('error', stop);
const openPage = () => openOnPhone({ adb: ADB, serial: phone, port, newCode: pairing.newCode, pageIsOpen: deck.phoneIsWatching });
const setup = createSetupServer({
  ...shared,
  colours: COLOURS,
  fits: FITS,
  names: NAMES,
  rest: REST,
  weather,
  port: setupPort,
  setupDir: SETUP_DIR,
  phoneIsWatching: deck.phoneIsWatching,
  openPhone() {
    if (phone) openPage().catch((error) => log(`Could not open the page on the phone: ${error.message}`));
    return Boolean(phone);
  },
});
setup.on('error', (error) => log(`The app to change the buttons did not start: ${error.message}`));
setup.listen(setupPort, '127.0.0.1');

// 127.0.0.1 means: only this PC, and a phone connected through the phone tool, over the cable or over
// Wi-Fi. Nothing else on the network can reach it.
deck.server.listen(port, '127.0.0.1', () => {
  log(`The deck (${VERSION}) is running on http://localhost:${port}`);
  for (const { id, watch } of ACTIONS) watch?.((look) => deck.show(id, look), { layout, log });
  layout.follow(deck.layoutChanged);
  // Another colour for the volume bar shows on the PC's screen right away.
  let bar = layout.get();
  layout.follow(() => {
    const now = layout.get();
    if (now.id === bar.id && now.barColour !== bar.barColour) showVolume(layout);
    bar = now;
  });
  watch('screen', (now) => {
    deck.pcScreen(now !== 'off');
    wakes = now === 'on';
    wake();
  });
  if (preview) return log(`Open this once to look at the page: http://localhost:${port}/pair?code=${pairing.newCode()}\nChange the buttons: http://localhost:${setupPort}`);
  followWifi({
    file: WIFI_FILE,
    pageIsOpen: deck.phoneIsWatching,
    works: (serial) => works({ adb: ADB, serial }),
    onCable: (serial) => phone === serial, // over Wi-Fi, it has another name
    restart: (serial) => restartWireless({ adb: ADB, serial }),
    log,
  });
  return watchPhones({
    adb: ADB,
    log,
    onReady: (serial) => {
      phone = serial;
      wake();
      return openPage();
    },
  });
});

// Only the preview follows changes while someone works on the page. The phone gets finished versions.
let pending;
if (preview) {
  fs.watch(PUBLIC_DIR, () => {
    clearTimeout(pending);
    pending = setTimeout(deck.reloadPages, 150);
  });
}
