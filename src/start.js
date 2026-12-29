import fs from 'node:fs';
import { ACTIONS } from './actions.js';
import { ADB, LOG_FILE, PAIRED_FILE, PICTURES_DIR, PORT, PUBLIC_DIR, VERSION } from './config.js';
import { createPairing } from './pairing.js';
import { openOnPhone, tapPhone, watchPhones } from './phone.js';
import { createDeckServer } from './server.js';

// A preview is only for looking at the page on this PC, next to a deck that is already running.
const preview = process.argv.includes('--preview');
const port = preview ? 8485 : PORT;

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
const pairing = createPairing(PAIRED_FILE);
const deck = createDeckServer({ port, version: VERSION, pairing, actions: ACTIONS, publicDir: PUBLIC_DIR, picturesDir: PICTURES_DIR, tapPhone: async () => phone && tapPhone({ adb: ADB, serial: phone }), log });
deck.server.on('error', stop);

// 127.0.0.1 means: only this PC, and a phone connected through the phone tool. Nothing else on the
// network can reach it.
deck.server.listen(port, '127.0.0.1', () => {
  log(`The deck (${VERSION}) is running on http://localhost:${port}`);
  for (const { id, watch } of ACTIONS) watch?.((look) => deck.show(id, look));
  if (preview) return log(`Open this once to look at the page: http://localhost:${port}/pair?code=${pairing.newCode()}`);
  return watchPhones({
    adb: ADB,
    log,
    onReady: (serial) => {
      phone = serial;
      return openOnPhone({ adb: ADB, serial, port, newCode: pairing.newCode, pageIsOpen: deck.phoneIsWatching });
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
