// Shows what is ready on this PC and what is still missing. It changes nothing.
// Run it with: node tools/check.js   docs/setup.md has the steps behind each line.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ADB, AHK, HOME, PORT, ROOT, SDK } from '../src/config.js';
import { onWifi, pickPhone } from '../src/phone.js';

const STARTUP = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
const run = (program, ...args) => {
  try {
    return execFileSync(program, args, { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return '';
  }
};
const exists = (...parts) => fs.existsSync(path.join(...parts));
const read = (...parts) => (exists(...parts) ? fs.readFileSync(path.join(...parts), 'utf8').trim() : '');
let missing = 0;
const show = (word, name, note = '') => console.log(`  ${word.padEnd(8)} ${name}${note && `: ${note}`}`);
function need(name, found, otherwise) {
  if (!found) missing += 1;
  show(found ? 'ready' : 'missing', name, typeof found === 'string' && found ? found : found ? '' : otherwise);
}
const may = (name, found, otherwise) => show(found ? 'ready' : 'optional', name, typeof found === 'string' && found ? found : found ? '' : otherwise);

console.log('Programs');
need('Node.js 20 or newer', Number(process.versions.node.split('.')[0]) >= 20 && process.versions.node, 'too old');
need('AutoHotkey 2', exists(AHK), AHK);
need("Google's phone tool", exists(ADB) && /^Version (\S+)/m.exec(run(ADB, 'version'))?.[1], ADB);
may('Git', run('git', '--version').replace('git version ', ''), 'only to keep versions of your changes');

console.log('To build the Android app (without it, the deck uses Chrome)');
const java = run('where.exe', 'javac').split(/\r?\n/)[0];
may('Java JDK 11 or newer', java && Number(/\d+/.exec(run(java, '-version'))?.[0]) >= 11 && run(java, '-version').replace('javac ', ''), 'no javac on the PATH');
may('Android build tools', exists(SDK, 'build-tools', '37.0.0', 'aapt2.exe'), path.join(SDK, 'build-tools', '37.0.0'));
may('Android 11 platform', exists(SDK, 'platforms', 'android-30', 'android.jar'), path.join(SDK, 'platforms', 'android-30'));
may('Key that signs the app', exists(ROOT, 'secrets', 'app-key.p12'), 'tools/app.js makes one the first time');

console.log('This PC');
need('A release', read(HOME, 'current.txt'), 'run node tools/release.js');
may('Starts with Windows', exists(STARTUP, 'Phone deck.lnk'), 'run tools/startup.ps1');
const version = await fetch(`http://127.0.0.1:${PORT}/version`, { signal: AbortSignal.timeout(2000) }).then((res) => res.text(), () => '');
need('The deck is running', version, `open ${path.join(HOME, 'phone-deck.ahk')}`);
may('Names of the microphones', exists(ROOT, 'settings.local.json'), 'only for the Switch microphone button');

console.log('The phone');
const phones = exists(ADB) ? run(ADB, 'devices') : '';
const connected = pickPhone(phones);
need('Connected', connected && (onWifi(connected) ? 'over Wi-Fi' : 'over the cable'), /unauthorized/.test(phones) ? 'accept the question on the phone' : 'check the cable and USB debugging');
if (connected) may('The Android app is on it', /versionName=(\S+)/.exec(run(ADB, '-s', connected, 'shell', 'dumpsys package local.phonedeck'))?.[1], 'the deck opens in Chrome');
may('Works without the cable', exists(HOME, 'data', 'secrets', 'wifi.json'), 'double-click "Use Wi-Fi.cmd"');

console.log(missing ? `\n${missing} missing. docs/setup.md says how to get there.` : '\nEverything is ready.');
process.exitCode = missing ? 1 : 0;
