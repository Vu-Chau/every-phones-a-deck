import fs from 'node:fs';
import net from 'node:net';

// Keeps the phone connected over Wi-Fi, next to the cable or instead of it. It uses Android's own
// Wireless debugging: the phone only accepts a PC that it has allowed over the cable before, and the
// connection is encrypted. This PC opens no port for it; it goes to the phone.
const TOOL_PORT = 5037;
const LOOK_MS = 5000;
const PATIENCE_MS = 12000;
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
export const connect = async (address) => /^(already )?connected/.test(await askTool(`host:connect:${address}`));

export function phoneOnWifi(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).serial;
  } catch {
    return undefined; // Wi-Fi isn't used
  }
}

// `file` says which phone; tools/wifi.js writes it. `works` tries a connection when the page isn't open.
export function followWifi({ file, pageIsOpen, works, log }) {
  let mine; // the last address that worked
  let said = false;
  const place = (address) => address?.split(':')[0];

  async function look() {
    const serial = phoneOnWifi(file);
    if (!serial) return;
    const address = await findPhone(serial);
    let connected = false;
    for (const line of (await askTool('host:devices')).split('\n')) {
      const [name, state] = line.split('\t');
      if (!ADDRESS.test(name) || (name !== mine && place(name) !== place(address))) continue; // not this phone
      if (state === 'device' && name === (address || mine) && (pageIsOpen() || await works(name))) connected = true;
      else await askTool(`host:disconnect:${name}`).catch(() => {}); // an old one that leads nowhere
    }
    if (connected || !address) return;
    if (await connect(address)) {
      mine = address;
      said = false;
    } else if (!said) {
      said = true;
      log("The phone is on the Wi-Fi but doesn't accept this PC. Connect the cable once.");
    }
  }

  const again = () => setTimeout(() => look().catch(() => {}).finally(again), LOOK_MS);
  look().catch(() => {}).finally(again);
}
