// The front page promises that the deck collects nothing and hides nothing from people or for an AI.
// These tests fail when a change breaks that, so that nobody does it by accident.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE = ['android', 'pc', 'public', 'setup', 'src', 'tools'];
const TEXT = /\.(ahk|cmd|css|html|java|js|json|md|ps1|svg|xml)$/;
const textsIn = (folder) => fs.readdirSync(path.join(ROOT, folder), { recursive: true })
  .map((name) => path.join(folder, name)).filter((name) => TEXT.test(name) && fs.statSync(path.join(ROOT, name)).isFile());
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

test('the code knows no other addresses than these', () => {
  const known = [
    'localhost', '127.0.0.1', // this PC
    'api.open-meteo.com', 'geocoding-api.open-meteo.com', 'ftp.bom.gov.au', // the weather
    'dl.google.com', // the setup gets Google's tools there, after a yes
    'open-meteo.com', 'www.bom.gov.au', 'developer.android.com', 'nodejs.org', 'www.autohotkey.com', 'adoptium.net', // only links to click or read
    'schemas.android.com', 'www.w3.org', // names in a file format, never opened
    'android.app', 'android.net', // parts of Android, not addresses
    'music.youtube.com', // how the setup recognises that app on this PC, to take its icon
  ];
  const found = CODE.flatMap(textsIn).flatMap((name) => [
    ...[...read(name).matchAll(/\b(?:https?|wss?|ftp):\/\/([a-z0-9.-]+)/gi)].map(([, host]) => host),
    ...[...read(name).matchAll(/\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|au|dev|app|ai|co|me)\b(?!\()/g)].map(([host]) => host),
  ].filter((host) => !known.includes(host)).map((host) => `${name}: ${host}`));
  assert.deepEqual(found, []);
});

test('no file has characters that people cannot see', () => {
  const names = [...CODE, 'docs', 'test'].flatMap(textsIn).concat(fs.readdirSync(ROOT).filter((name) => TEXT.test(name)));
  assert.ok(names.includes('CLAUDE.md') && names.length > 50);
  const hidden = names.filter((name) => /[^\P{C}\t\r\n]|[\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/u.test(read(name).replace(/^\uFEFF/, '')));
  assert.deepEqual(hidden, []);
});

test('the documents have no hidden comments', () => {
  const documents = [...textsIn('docs'), ...fs.readdirSync(ROOT)].filter((name) => name.endsWith('.md'));
  assert.deepEqual(documents.filter((name) => read(name).includes('<!--')), []);
});
