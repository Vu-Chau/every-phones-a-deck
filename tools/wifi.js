// Lets the phone work over Wi-Fi as well as over the cable. "Use Wi-Fi.cmd" runs it.
// Run it with: node tools/wifi.js   or: node tools/wifi.js off
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ADB, HOME } from '../src/config.js';
import { cableOf, restartWireless } from '../src/phone.js';
import { connect, findPhone, phoneOnWifi, rememberPhone } from '../src/wifi.js';

const FILE = path.join(HOME, 'data', 'secrets', 'wifi.json'); // the running deck reads it
const PERMISSION = ['local.phonedeck', 'android.permission.WRITE_SECURE_SETTINGS'];
const WAIT_MS = 90_000;
const SILENT_MS = 10_000; // a phone that is there says so sooner

const run = (...args) => execFileSync(ADB, args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const stop = (text) => { console.error(text); process.exit(1); };
const serial = cableOf(run('devices'));
if (!serial) stop('Connect the phone with its cable first. This only needs it once.');
const phone = (...args) => run('-s', serial, 'shell', ...args);
const may = (what) => { try { phone('pm', what, ...PERMISSION); return true; } catch { return false; } };

if (process.argv[2] === 'off') {
  fs.rmSync(FILE, { force: true });
  may('revoke'); // first, or the app turns it on again
  phone('settings', 'put', 'global', 'adb_wifi_enabled', '0');
  console.log('Wi-Fi is off. The deck works over the cable only.');
  process.exit(0);
}

if (Number(phone('getprop', 'ro.build.version.release').split('.')[0]) < 11) stop('This needs Android 11 or newer.');
let wasOn = phone('settings', 'get', 'global', 'adb_wifi_enabled') === '1';
if (!wasOn) {
  console.log('Look at the phone: tick "Always allow on this network", then tap Allow.');
  phone('settings', 'put', 'global', 'adb_wifi_enabled', '1');
}

let address;
for (const start = Date.now(); !address && Date.now() < start + WAIT_MS;) {
  address = await findPhone(serial).catch(() => undefined);
  if (!address && wasOn && Date.now() > start + SILENT_MS) {
    wasOn = false; // once is enough
    await restartWireless({ adb: ADB, serial }).catch(() => {});
  }
  if (!address) await new Promise((resolve) => { setTimeout(resolve, 1000); });
}
if (!address) stop('The PC does not find the phone on the Wi-Fi. Are both on the same network, and did you tap Allow? Then try again.');
if (!await connect(address)) stop('The phone does not accept this PC over Wi-Fi. Unplug the cable, connect it again, tick "Always allow from this computer" on the phone, then try again.');

const before = phoneOnWifi(FILE).serial;
rememberPhone(FILE, { serial, address });
if (before !== serial) console.log('The PC remembers this phone.');
console.log(may('grant')
  ? 'The app turns Wireless debugging on again by itself after a restart or when the Wi-Fi was gone.'
  : 'Without the newest Android app, Android turns this off when the phone restarts or loses the Wi-Fi. Then connect the cable and run this again.');
console.log('It works over Wi-Fi. You can unplug the cable.');
