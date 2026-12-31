import { execFile } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';

// The tool keeps running in the folder it was started from, and locks it. So that is its own folder, not the
// one of this version of the deck, which gets deleted some day.
const runFile = promisify(execFile);
const run = (adb, args, options) => runFile(adb, args, { cwd: path.dirname(adb), windowsHide: true, ...options });
const ADB_PORT = 5037;
const RETRY_MS = 5000;

// The phone tool lists the same phone twice when it's on the cable and on Wi-Fi.
// The cable comes first. Otherwise stay with the current connection while it lasts.
export const onWifi = (serial) => /:\d+$|\._adb[.-]/.test(serial); // an address, or a name on the network
const readyIn = (list) => list.split(/\r?\n/).map((line) => line.split('\t'))
  .filter(([serial, state]) => state === 'device' && !serial.startsWith('emulator-'))
  .map(([serial]) => serial);
const pick = (ready, current) => (ready.includes(current) ? current : ready[0]);
export function pickPhone(list, current) {
  const ready = readyIn(list);
  return pick(ready.filter((serial) => !onWifi(serial)), current) || pick(ready, current);
}
export const cableOf = (list) => readyIn(list).find((serial) => !onWifi(serial));

// Follows whether the phone is there, on the cable or on Wi-Fi. Google's tool reports changes
// itself, so nothing is polled. Only phones that have allowed this PC ever count as ready.
export function watchPhones({ adb, onReady, log }) {
  let current;
  let lastNote = '';
  const note = (text) => {
    if (text !== lastNote) log(text);
    lastNote = text;
  };

  function update(list) {
    const next = pickPhone(list, current);
    if (!next && /\tunauthorized$/m.test(list)) note('The phone is asking whether to allow this PC');
    if (next === current) return;
    if (next) {
      note(`The phone is connected ${onWifi(next) ? 'over Wi-Fi' : 'over the cable'}`);
      onReady(next).catch((error) => log(`Could not reach the page on the phone: ${error.message}`));
    } else {
      note('The phone is disconnected');
    }
    current = next;
  }

  async function follow() {
    try {
      await run(adb, ['start-server']);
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

// One tap on the phone, always at the same place and only while Chrome is in front.
const TAP = [
  'dumpsys window | grep mCurrentFocus | grep -q com.android.chrome || exit 0',
  's=$(wm size | tail -n 1); s=${s##* }; a=${s%x*}; b=${s#*x}',
  '[ $a -lt $b ] && m=$((a / 2)) || m=$((b / 2))', // on the page, upright and sideways
  'input tap $m $m',
].join('; ');
export const tapPhone = ({ adb, serial }) => run(adb, ['-s', serial, 'shell', TAP], { timeout: 3000 });

// Turns the phone's screen off, and on again. It only goes on when the deck is what the phone showed
// last. A phone with a PIN then asks for it.
const APP = 'local.phonedeck';
export const WAKE = [
  `dumpsys window | grep mFocusedApp | grep -qE '${APP}|com.android.chrome' || exit 0`,
  'input keyevent KEYCODE_WAKEUP',
  'wm dismiss-keyguard',
].join('; ');
const onScreen = (command) => ({ adb, serial }) => run(adb, ['-s', serial, 'shell', command], { timeout: 5000 });
export const sleepPhone = onScreen('input keyevent KEYCODE_SLEEP');
export const wakePhone = onScreen(WAKE);

// Starts Wireless debugging again if it is on. The phone then says anew where it is. It answers "again" when it did.
export const RESTART_WIRELESS = [
  '[ "$(settings get global adb_wifi_enabled)" = 1 ] || exit 0',
  'settings put global adb_wifi_enabled 0',
  'sleep 2',
  'settings put global adb_wifi_enabled 1',
  'echo again',
].join('; ');
export const restartWireless = ({ adb, serial }) => run(adb, ['-s', serial, 'shell', RESTART_WIRELESS], { timeout: 12000 }).then(({ stdout }) => stdout.includes('again'));

export const works = ({ adb, serial }) => run(adb, ['-s', serial, 'shell', 'true'], { timeout: 4000 }).then(() => true, () => false);

const PAGE_RETURNS_MS = 8000; // an open page tries again every few seconds

// Lets the phone reach this PC's page through that connection. If the page is already open there,
// it comes back by itself. Otherwise this opens it: in our own app, or in Chrome without the app.
// With our app on the phone, a page that is still open in Chrome doesn't count.
// Over Wi-Fi this never sends a code that pairs, because anyone there could pretend to be the phone.
// Such a device gets a page that can do nothing. On the cable, someone has plugged it in.
export async function openOnPhone({ adb, serial, port, newCode, pageIsOpen }) {
  const onPhone = (...args) => run(adb, ['-s', serial, ...args], { timeout: 15000 });
  await onPhone('reverse', `tcp:${port}`, `tcp:${port}`);
  const hasApp = await onPhone('shell', `pm path ${APP}`).then(({ stdout }) => stdout.includes('package:'), () => false);
  const until = Date.now() + PAGE_RETURNS_MS;
  while (Date.now() < until) {
    if (pageIsOpen(hasApp)) return;
    await new Promise((resolve) => { setTimeout(resolve, 250); });
  }
  await onPhone('shell', openCommand(port, onWifi(serial) ? '' : newCode(), hasApp));
}

export const openCommand = (port, code, hasApp) => (hasApp
  ? `am start -n ${APP}/.MainActivity${code && ` --es code ${code}`}`
  // The last part makes the browser use one tab again instead of opening a new one each time.
  : `am start -a android.intent.action.VIEW -d 'http://localhost:${port}/${code && `pair?code=${code}`}' --es com.android.browser.application_id phone-deck`);
