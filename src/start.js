import fs from 'node:fs';
import { ACTIONS } from './actions.js';
import { ADB, PAIRED_FILE, PORT, PUBLIC_DIR } from './config.js';
import { createPairing } from './pairing.js';
import { showMicrophoneAgain } from './pc.js';
import { openOnPhone, watchPhones } from './phone.js';
import { createDeckServer } from './server.js';

const pairing = createPairing(PAIRED_FILE);
const deck = createDeckServer({ port: PORT, pairing, actions: ACTIONS, publicDir: PUBLIC_DIR });

showMicrophoneAgain();

deck.server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? 'The deck is already running.' : error.message);
  process.exit(1);
});

// 127.0.0.1 means: only this PC, and a phone on the cable. Nothing on the network can reach it.
deck.server.listen(PORT, '127.0.0.1', () => {
  console.log(`The deck is running on http://localhost:${PORT}`);
  if (process.argv.includes('--preview')) {
    console.log(`Preview on this PC (works once): http://localhost:${PORT}/pair?code=${pairing.newCode()}`);
  }
  for (const { id, watch } of ACTIONS) watch?.((look) => deck.show(id, look));
  watchPhones({
    adb: ADB,
    log: console.log,
    onReady: (serial) => openOnPhone({ adb: ADB, serial, port: PORT, newCode: pairing.newCode, pageIsOpen: deck.phoneIsWatching }),
  });
});

let pending;
fs.watch(PUBLIC_DIR, () => {
  clearTimeout(pending);
  pending = setTimeout(deck.reloadPages, 150);
});
