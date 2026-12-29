import { execFile } from 'node:child_process';
import net from 'node:net';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ADB_PORT = 5037;
const RETRY_MS = 5000;

// Follows which phones are on the cable. Google's tool reports changes itself, so nothing is polled.
export function watchPhones({ adb, onReady, log }) {
  let ready = new Set();
  let lastNote = '';
  const note = (text) => {
    if (text !== lastNote) log(text);
    lastNote = text;
  };

  function update(list) {
    const now = new Set();
    for (const line of list.split('\n').filter(Boolean)) {
      const [serial, state] = line.split('\t');
      if (serial.includes(':') || serial.startsWith('emulator-')) continue; // cable only
      if (state === 'unauthorized') note('The phone is asking whether to allow this PC');
      if (state !== 'device') continue;
      now.add(serial);
      if (!ready.has(serial)) {
        note('The phone is connected');
        onReady(serial).catch((error) => log(`Could not open the page on the phone: ${error.message}`));
      }
    }
    if (ready.size && !now.size) note('The phone is disconnected');
    ready = now;
  }

  async function follow() {
    try {
      await run(adb, ['start-server'], { windowsHide: true });
    } catch (error) {
      note(`Google's phone tool did not start: ${error.message}`);
      return setTimeout(follow, RETRY_MS);
    }
    const socket = net.connect(ADB_PORT, '127.0.0.1');
    let data = '';
    let accepted = false;
    socket.setEncoding('latin1');
    socket.on('connect', () => socket.write('0012host:track-devices'));
    socket.on('data', (chunk) => {
      data += chunk;
      if (!accepted) {
        if (data.length < 4) return;
        if (!data.startsWith('OKAY')) return socket.destroy();
        accepted = true;
        data = data.slice(4);
      }
      // Each report is four hex digits with the length, then one line per phone.
      while (data.length >= 4) {
        const length = parseInt(data.slice(0, 4), 16);
        if (data.length < 4 + length) return;
        update(data.slice(4, 4 + length));
        data = data.slice(4 + length);
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      update('');
      setTimeout(follow, RETRY_MS);
    });
    return undefined;
  }
  follow();
}

// Lets the phone reach this PC's page through the cable, then opens it in the phone's browser.
export async function openOnPhone({ adb, serial, port, code }) {
  const onPhone = (...args) => run(adb, ['-s', serial, ...args], { windowsHide: true, timeout: 15000 });
  await onPhone('reverse', `tcp:${port}`, `tcp:${port}`);
  const address = `http://localhost:${port}/pair?code=${code}`;
  // The last part makes the browser use one tab again instead of opening a new one each time.
  await onPhone('shell', `am start -a android.intent.action.VIEW -d '${address}' --es com.android.browser.application_id phone-deck`);
}
