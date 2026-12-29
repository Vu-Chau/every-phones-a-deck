// Builds the Android app in android/ and puts it on the connected phone.
// Run it with: node tools/app.js   (or with --build to only build it)
// It uses Google's build tools directly, so there is no big build system to download.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADB } from '../src/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SDK = process.env.ANDROID_HOME || 'E:\\Tools\\android-sdk';
const TOOLS = path.join(SDK, 'build-tools', '37.0.0');
const ANDROID = path.join(SDK, 'platforms', 'android-30', 'android.jar'); // Android 11, as on the phone
const SOURCE = path.join(ROOT, 'android');
const OUT = path.join(ROOT, 'build', 'app');
const KEY = path.join(ROOT, 'secrets', 'app-key.p12'); // Android only updates an app that has the same key
const KEY_WORD = path.join(ROOT, 'secrets', 'app-key.txt');

const run = (program, ...args) => execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const git = (...args) => run('git', '-C', ROOT, ...args).trim();
const out = (...parts) => path.join(OUT, ...parts);
const filesIn = (folder, ending) => fs.readdirSync(folder, { recursive: true }).filter((name) => name.endsWith(ending)).map((name) => path.join(folder, name));

// The newest Java here; an old one may come first on the PATH.
const javac = run('where.exe', 'javac').split(/\r?\n/)[0];
const java = (name) => path.join(path.dirname(javac), name);

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const folder of ['gen', 'classes', 'dex']) fs.mkdirSync(out(folder), { recursive: true });

  const count = git('rev-list', '--count', 'HEAD', '--', 'android');
  run(path.join(TOOLS, 'aapt2.exe'), 'compile', '--dir', path.join(SOURCE, 'res'), '-o', out('res.zip'));
  run(path.join(TOOLS, 'aapt2.exe'), 'link', '-I', ANDROID, '--manifest', path.join(SOURCE, 'AndroidManifest.xml'),
    '--min-sdk-version', '30', '--target-sdk-version', '30', '--version-code', String(Number(count) + 1), '--version-name', `1.${count}`,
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
  console.log(`Built version 1.${count}: ${out('phone-deck.apk')} (${Math.ceil(fs.statSync(out('phone-deck.apk')).size / 1024)} KB)`);
}

try {
  build();
  if (!process.argv.includes('--build')) console.log(`On the phone: ${run(ADB, 'install', '-r', out('phone-deck.apk')).trim().split(/\r?\n/).at(-1)}`);
} catch (error) {
  console.error(error.stderr || error.stdout || error.message);
  process.exit(1);
}
