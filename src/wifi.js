import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

// Keeps the phone connected over Wi-Fi, next to the cable or instead of it. It uses Android's own
// Wireless debugging: the phone only accepts a PC that it has allowed over the cable before, and the
// connection is encrypted. This PC opens no port for it; it goes to the phone.
const TOOL_PORT = 5037;
const LOOK_MS = 5000;
const PATIENCE_MS = 12000;
const OLD_PLACE_EVERY = 6; // looks: twice a minute, because a phone that is away takes a while to not answer
const REPAIR_AFTER = 6; // looks: half a minute
const REPAIR_MS = 10 * 60_000; // until the next try
const REPAIRS = 3; // then it isn't that, such as on a Wi-Fi that keeps devices apart
const ADDRESS = /^\d+(\.\d+){3}:\d+$/;

// One question to Google's phone tool, which runs on this PC as long as the deck does.
export function askTool(question) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(TOOL_PORT, '127.0.0.1');
    let answer = '';
    socket.setEncoding('latin1');
    socket.setTimeout(PATIENCE_MS, () => socket.destroy());
    socket.on('connect', () => socket.write(question.length.toString(16).padStart(4, '0') + question));
    socket.on('data', (chunk) => { answer += chunk; });
    socket.on('error', () => {});
    // The answer is OKAY or FAIL, four digits with the length, then the text.
    socket.on('close', () => (answer.startsWith('OKAY') ? resolve(answer.slice(8)) : reject(new Error(answer.slice(8) || 'the phone tool did not answer'))));
  });
}

// Where the phone is right now. Android gives it another port each time.
export function addressOf(services, serial) {
  for (const line of services.split('\n')) {
    const [name, type = '', address = ''] = line.trim().split(/\s+/);
    if (name.startsWith(`adb-${serial}-`) && type.startsWith('_adb-tls-connect.') && ADDRESS.test(address)) return address;
  }
  return undefined;
}
export const findPhone = async (serial) => addressOf(await askTool('host:mdns:services'), serial);
export const connect = async (address, ask = askTool) => /^(already )?connected/.test(await ask(`host:connect:${address}`));

// Which phone uses the Wi-Fi, and where it was the last time. Empty when Wi-Fi isn't used.
export function phoneOnWifi(file) {
  try {
    const { serial, address } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { serial, address: ADDRESS.test(address) ? address : undefined };
  } catch {
    return {};
  }
}
export function rememberPhone(file, phone) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(phone));
}

// Looks for the phone once and connects to it, unless it is connected already. A phone can stop saying
// where it is while its Wireless debugging still runs. So the place where it was the last time counts too, and
// when the phone is on the cable, its Wireless debugging starts again.
// `file` says which phone; tools/wifi.js writes it. `works` tries a connection when the page isn't open.
// `restart` returns whether it was on, and has started again.
export function createSearch({ file, pageIsOpen, works, onCable, restart, log, ask = askTool, now = Date.now }) {
  let said = false;
  let misses = 0; // how often it wasn't there, one after another
  let repairs = 0;
  let repairAt = 0;
  const place = (address) => address?.split(':')[0];
  const isThere = (serial, address, last) => {
    if (address !== last) rememberPhone(file, { serial, address });
    said = false;
    misses = repairs = repairAt = 0;
  };

  return async function look() {
    const { serial, address: last } = phoneOnWifi(file);
    if (!serial) return;
    const found = addressOf(await ask('host:mdns:services'), serial);
    const address = found || last;
    let connected = false;
    for (const line of (await ask('host:devices')).split('\n')) {
      const [name, state] = line.split('\t');
      if (!ADDRESS.test(name) || (name !== last && place(name) !== place(found))) continue; // not this phone
      if (state === 'device' && name === address && (pageIsOpen() || await works(name))) connected = true;
      else await ask(`host:disconnect:${name}`).catch(() => {}); // an old one that leads nowhere
    }
    const mayTry = found || (last && misses % OLD_PLACE_EVERY === 0);
    if (connected || (mayTry && await connect(address, ask).catch(() => false))) return isThere(serial, address, last);
    if (found && !said) {
      said = true;
      log("The phone is on the Wi-Fi but doesn't accept this PC. Connect the cable once.");
    }
    misses += 1;
    if (found || misses < REPAIR_AFTER || repairs >= REPAIRS || now() < repairAt || !onCable(serial)) return;
    repairs += 1;
    repairAt = now() + REPAIR_MS;
    if (await restart(serial)) log("Started the phone's Wireless debugging again, because the PC didn't find it on the Wi-Fi");
  };
}

export function followWifi(options) {
  const look = createSearch(options);
  const again = () => setTimeout(() => look().catch(() => {}).finally(again), LOOK_MS);
  look().catch(() => {}).finally(again);
}
