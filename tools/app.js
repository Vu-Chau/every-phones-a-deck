// Builds the Android app in android/ and puts it on the connected phone.
// Run it with: node tools/app.js   (or with --build to only build it)
// It uses Google's build tools directly, so there is no big build system to download.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ADB, PORT, ROOT, SDK } from '../src/config.js';
import { pickPhone } from '../src/phone.js';

const TOOLS = path.join(SDK, 'build-tools', '37.0.0');
const ANDROID = path.join(SDK, 'platforms', 'android-30', 'android.jar'); // Android 11, as on the phone
const SOURCE = path.join(ROOT, 'android');
const OUT = path.join(ROOT, 'build', 'app');
const KEY = path.join(ROOT, 'secrets', 'app-key.p12'); // Android only updates an app that has the same key
const KEY_WORD = path.join(ROOT, 'secrets', 'app-key.txt');

const run = (program, ...args) => execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const out = (...parts) => path.join(OUT, ...parts);
const filesIn = (folder, ending) => fs.readdirSync(folder, { recursive: true }).filter((name) => name.endsWith(ending)).map((name) => path.join(folder, name));

const stop = (text) => { console.error(text); process.exit(1); };

let javac;
try {
  javac = run('where.exe', 'javac').split(/\r?\n/)[0]; // next to it is the right java, even when an old one comes first
} catch {
  stop('There is no Java JDK yet. Install it from https://adoptium.net, then open a new window and try again.');
}
if (!fs.existsSync(ANDROID) || !fs.existsSync(TOOLS)) stop('The Android build tools are not here yet. Get them with: powershell -ExecutionPolicy Bypass -File tools\\download.ps1 app-tools');
const java = (name) => path.join(path.dirname(javac), name);

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const folder of ['gen', 'classes', 'dex']) fs.mkdirSync(out(folder), { recursive: true });

  run(path.join(TOOLS, 'aapt2.exe'), 'compile', '--dir', path.join(SOURCE, 'res'), '-o', out('res.zip'));
  run(path.join(TOOLS, 'aapt2.exe'), 'link', '-I', ANDROID, '--manifest', path.join(SOURCE, 'AndroidManifest.xml'),
    '--min-sdk-version', '30', '--target-sdk-version', '30', '--version-code', String(Math.floor(Date.now() / 60000)), '--version-name', new Date().toISOString().slice(0, 10),
    '--java', out('gen'), '-o', out('plain.apk'), out('res.zip'));
  run(java('javac.exe'), '--release', '11', '-Xlint:-options', '-encoding', 'UTF-8', '-classpath', ANDROID, '-d', out('classes'),
    ...filesIn(path.join(SOURCE, 'src'), '.java'), ...filesIn(out('gen'), '.java'));
  run(java('java.exe'), '-cp', path.join(TOOLS, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--lib', ANDROID, '--min-api', '30',
    '--output', out('dex'), ...filesIn(out('classes'), '.class'));
  execFileSync(path.join(TOOLS, 'aapt.exe'), ['add', out('plain.apk'), 'classes.dex'], { cwd: out('dex'), stdio: 'pipe' });
  run(path.join(TOOLS, 'zipalign.exe'), '-p', '4', out('plain.apk'), out('phone-deck.apk'));

  if (!fs.existsSync(KEY)) {
    fs.mkdirSync(path.dirname(KEY), { recursive: true });
    fs.writeFileSync(KEY_WORD, crypto.randomBytes(24).toString('hex'));
    run(java('keytool.exe'), '-genkeypair', '-keystore', KEY, '-storetype', 'PKCS12', '-storepass:file', KEY_WORD, '-alias', 'deck',
      '-keyalg', 'RSA', '-keysize', '3072', '-validity', '20000', '-dname', 'CN=Phone deck');
  }
  const signer = path.join(TOOLS, 'lib', 'apksigner.jar');
  run(java('java.exe'), '-jar', signer, 'sign', '--ks', KEY, '--ks-pass', `file:${KEY_WORD}`, out('phone-deck.apk'));
  run(java('java.exe'), '-jar', signer, 'verify', out('phone-deck.apk'));
  console.log(`Built the app: ${out('phone-deck.apk')} (${Math.ceil(fs.statSync(out('phone-deck.apk')).size / 1024)} KB)`);
}

try {
  build();
  if (!process.argv.includes('--build')) {
    const serial = pickPhone(run(ADB, 'devices')); // it is listed twice when it's on the cable and on Wi-Fi
    if (!serial) stop('The app is built, but no phone is connected.');
    run(ADB, '-s', serial, 'install', '-r', out('phone-deck.apk'));
    console.log('It is on the phone.');
    // Let the running deck open it, because only the deck can pair it.
    const deck = `http://127.0.0.1:${PORT + 2}`;
    const opened = await fetch(`${deck}/api/open`, { method: 'POST', headers: { Origin: deck } }).then((res) => res.json(), () => ({}));
    console.log(opened.connected ? 'The deck opens it within about ten seconds.' : 'It opens by itself when the deck runs and the phone is connected.');
  }
} catch (error) {
  const text = error.stderr || error.stdout || error.message;
  console.error(/UPDATE_INCOMPATIBLE/.test(text)
    ? 'The app on the phone was signed with another key. Remove "Phone deck" from the phone, then try again.'
    : text);
  process.exit(1);
}
