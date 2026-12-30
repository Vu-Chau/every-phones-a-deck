// Makes a release and hands it to the startup app, which restarts the deck. With Git it holds what
// is committed; in a folder that was only downloaded, it holds the files as they are.
// Run it with: node tools/release.js
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS } from '../src/actions.js';
import { picturesOf } from '../src/web.js';
import { ADB, AHK, HOME, PORT, ROOT } from '../src/config.js';

const KEEP = 3;
const withGit = fs.existsSync(path.join(ROOT, '.git'));
const OWN = ['.git', 'node_modules', 'build', 'downloads', 'installed', 'layout.json', 'MY-CHANGES.md', 'pictures', 'places.json', 'recent.json', 'secrets', 'settings.local.json', 'speakers.json', 'timer.json', 'weather.json']; // never in a release
const at = (...parts) => path.join(HOME, ...parts);
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const stop = (text) => { console.error(text); process.exit(1); };

if (withGit && git('status', '--porcelain')) stop('Commit your changes first. A release holds only what is committed.');
try {
  execFileSync(process.execPath, [path.join('tools', 'test.js')], { cwd: ROOT, stdio: 'pipe' });
} catch (error) {
  stop(`The tests fail, so there is no release.\n${error.stdout}`);
}

const version = withGit
  ? `r${git('rev-list', '--count', 'HEAD')}-${git('rev-parse', '--short', 'HEAD')}`
  : `r${Math.floor(Date.now() / 1000)}-copy`;
const folder = at('releases', version);
if (!fs.existsSync(folder)) {
  fs.mkdirSync(`${folder}.new`, { recursive: true });
  if (withGit) {
    const packed = at(`${version}.tar`);
    git('archive', '--format=tar', `--output=${packed}`, 'HEAD');
    execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', packed, '-C', `${folder}.new`]);
    fs.rmSync(packed);
  } else {
    for (const name of fs.readdirSync(ROOT)) if (!OWN.includes(name)) fs.cpSync(path.join(ROOT, name), path.join(`${folder}.new`, name), { recursive: true });
  }
  fs.renameSync(`${folder}.new`, folder);
}

// What belongs to this PC only. The settings are written by hand here, so they always go along. Who
// is paired is copied once and then left alone.
fs.mkdirSync(at('data', 'secrets'), { recursive: true });
for (const [name, always] of [['settings.local.json', true], ['secrets/paired.json', false]]) {
  if (fs.existsSync(path.join(ROOT, name)) && (always || !fs.existsSync(at('data', name)))) fs.copyFileSync(path.join(ROOT, name), at('data', name));
}
fs.writeFileSync(at('data', 'places.json'), JSON.stringify({ adb: ADB, ahk: AHK }, null, 2)); // for the deck
fs.writeFileSync(at('data', 'node.txt'), process.execPath); // for the startup app
if (picturesOf(ACTIONS).some((name) => !fs.existsSync(at('data', 'pictures', `${name}.png`)))) {
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'tools', 'program-icons.ps1'), '-Folder', at('data', 'pictures')], { stdio: 'pipe' });
}

// The startup app and its icon change only when they really differ, because it restarts itself then.
for (const name of ['phone-deck.ahk', 'deck.ico']) {
  const fresh = fs.readFileSync(path.join(folder, 'tools', name));
  if (!fs.existsSync(at(name)) || !fs.readFileSync(at(name)).equals(fresh)) fs.writeFileSync(at(name), fresh);
}

const ask = () => fetch(`http://127.0.0.1:${PORT}/version`).then((res) => res.text(), () => '');
const fromSetup = process.argv.includes('--from-setup'); // tools/setup.ps1 starts it itself
const toStart = !fs.existsSync(at('current.txt')) || (fromSetup && !(await ask()));
fs.writeFileSync(at('current.new'), version);
fs.renameSync(at('current.new'), at('current.txt'));
console.log(`Released ${version}`);
if (toStart) {
  if (!fromSetup) console.log('To start it, run tools/startup.ps1 once.');
  process.exit();
}

const until = Date.now() + 20000;
let answer = '';
while (Date.now() < until && answer !== version) {
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  answer = await ask();
}
if (answer !== version) stop('The startup app has not taken it yet. Is it running? If the new version fails, it keeps the last good one.');
console.log('The deck is running it now.');

// Keep the newest few. The names start with a number that only grows.
const number = (name) => Number(/^r(\d+)-/.exec(name)?.[1]);
const old = fs.readdirSync(at('releases')).filter((name) => number(name) && name !== version).sort((a, b) => number(b) - number(a)).slice(KEEP - 1);
for (const name of old) {
  try {
    fs.rmSync(at('releases', name), { recursive: true });
  } catch (error) {
    console.log(`The old version ${name} is still in use (${error.code}). The next release tries again.`);
  }
}
