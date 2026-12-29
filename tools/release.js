// Makes a release of what is committed and hands it to the startup app, which restarts the deck.
// Run it with: node tools/release.js
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS } from '../src/actions.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = process.env.DECK_HOME || 'E:\\Tools\\phone-deck';
const PORT = process.env.DECK_PORT || '8484';
const KEEP = 3;
const at = (...parts) => path.join(HOME, ...parts);
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const stop = (text) => { console.error(text); process.exit(1); };

if (git('status', '--porcelain')) stop('Commit your changes first. A release holds only what is committed.');
try {
  execFileSync(process.execPath, ['--test', 'test/'], { cwd: ROOT, stdio: 'pipe' });
} catch (error) {
  stop(`The tests fail, so there is no release.\n${error.stdout}`);
}

const version = `r${git('rev-list', '--count', 'HEAD')}-${git('rev-parse', '--short', 'HEAD')}`;
const folder = at('releases', version);
if (!fs.existsSync(folder)) {
  const packed = at(`${version}.tar`);
  fs.mkdirSync(`${folder}.new`, { recursive: true });
  git('archive', '--format=tar', `--output=${packed}`, 'HEAD');
  execFileSync('C:\\Windows\\System32\\tar.exe', ['-xf', packed, '-C', `${folder}.new`]);
  fs.rmSync(packed);
  fs.renameSync(`${folder}.new`, folder);
}

// What belongs to this PC only is copied once and then left alone.
fs.mkdirSync(at('data', 'secrets'), { recursive: true });
for (const [from, to] of [['settings.local.json', 'settings.local.json'], ['secrets/paired.json', 'secrets/paired.json']]) {
  if (fs.existsSync(path.join(ROOT, from)) && !fs.existsSync(at('data', to))) fs.copyFileSync(path.join(ROOT, from), at('data', to));
}
if (ACTIONS.some(({ picture }) => picture && !fs.existsSync(at('data', 'pictures', `${picture}.png`)))) {
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'tools', 'program-icons.ps1'), '-Folder', at('data', 'pictures')], { stdio: 'pipe' });
}

// The startup app and its icon change only when they really differ, because it restarts itself then.
for (const name of ['phone-deck.ahk', 'deck.ico']) {
  const fresh = fs.readFileSync(path.join(folder, 'tools', name));
  if (!fs.existsSync(at(name)) || !fs.readFileSync(at(name)).equals(fresh)) fs.writeFileSync(at(name), fresh);
}

const first = !fs.existsSync(at('current.txt'));
fs.writeFileSync(at('current.new'), version);
fs.renameSync(at('current.new'), at('current.txt'));
console.log(`Released ${version}`);
if (first) {
  console.log('Now run tools/startup.ps1 once.');
  process.exit();
}

const until = Date.now() + 20000;
let answer = '';
while (Date.now() < until && answer !== version) {
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  answer = await fetch(`http://localhost:${PORT}/version`).then((res) => res.text(), () => '');
}
if (answer !== version) stop('The startup app has not taken it yet. Is it running? If the new version fails, it keeps the last good one.');
console.log('The deck is running it now.');

// Keep the newest few. The names start with a number that only grows.
const number = (name) => Number(/^r(\d+)-/.exec(name)?.[1]);
const old = fs.readdirSync(at('releases')).filter(number).sort((a, b) => number(b) - number(a)).slice(KEEP);
for (const name of old) fs.rmSync(at('releases', name), { recursive: true });
