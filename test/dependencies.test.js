// docs/dependencies.md says what each button leans on. These tests fail when something is missing there, so
// that the list stays complete.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { ACTIONS } from '../src/actions.js';

const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const page = read('docs/dependencies.md');
const part = (title) => page.split(/^## /m).find((text) => text.startsWith(`${title}\n`)) || '';

test('every button has a line with what it needs', () => {
  const named = [...part('What each button needs').matchAll(/^\| (\*\*.+?\*\*) \|/gm)].flatMap(([, names]) => [...names.matchAll(/\*\*(.+?)\*\*/g)].map(([, name]) => name));
  assert.deepEqual(named.sort(), ACTIONS.map(({ label }) => label).sort());
});

test('every script that acts on the PC is there, and every one named exists', () => {
  const scripts = fs.readdirSync(new URL('../pc', import.meta.url)).map((name) => `pc/${name}`);
  assert.deepEqual([...new Set(page.match(/\bpc\/[\w-]+\.ahk/g))].sort(), scripts.sort());
  for (const [, name] of page.matchAll(/`((?:src|test|tools|public|setup|android|docs)\/[\w./-]*)`/g)) assert.ok(fs.existsSync(new URL(`../${name}`, import.meta.url)), name);
});

test('every name from the page of YouTube Music is there, and none that is no longer used', () => {
  const inText = (text) => [...new Set(text.match(/\bytmusic-[a-z-]+[a-z]|\b(?:toggle-player-page|guide)-button\b|\btab-header\b/g))].sort();
  const used = inText(read('pc/youtube-music.ahk').replace(/^;.*| ; .*/gm, ''));
  assert.ok(used.length > 5);
  assert.deepEqual(inText(part('YouTube Music')), used);
});

test('every address that the deck or its setup uses is there', () => {
  const used = ['src/bom.js', 'src/open-meteo.js', 'pc/programs.ahk', 'tools/download.ps1'].flatMap((name) => read(name).match(/\b(?:ftp\.bom\.gov\.au|[a-z-]+\.open-meteo\.com|music\.youtube\.com|dl\.google\.com)\b/g));
  assert.equal(new Set(used).size, 5);
  for (const host of used) assert.ok(part('The internet').includes(`\`${host}\``), host);
});

test('the links inside the documents lead somewhere', () => {
  const places = (text) => [...text.matchAll(/^#+ (.+)$/gm)].map(([, title]) => title.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-'));
  const names = ['README.md', 'NOTICE.md', 'CHANGELOG.md', 'docs/setup.md', 'docs/architecture.md', 'docs/dependencies.md'];
  const wrong = names.flatMap((name) => [...read(name).replace(/```[\s\S]*?```/g, '').matchAll(/\]\((?!https?:)([^)#\s]*)(?:#([^)\s]*))?\)/g)].filter(([, file, place]) => {
    const target = file ? new URL(file, new URL(`../${name}`, import.meta.url)) : new URL(`../${name}`, import.meta.url);
    return !fs.existsSync(target) || (place && !places(fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n')).includes(place));
  }).map(([link]) => `${name}: ${link}`));
  assert.deepEqual(wrong, []);
});
