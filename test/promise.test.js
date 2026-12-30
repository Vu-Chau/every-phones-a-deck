// The front page promises that the deck collects nothing and hides nothing from people or for an AI.
// These tests fail when a change breaks that, so that nobody does it by accident. They are about what
// gets published, so they only run in a Git checkout. In a download, people and their AI may add what
// they like, and an old CLAUDE.md may still be there: neither may stop the setup.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ours = { skip: !fs.existsSync(path.join(ROOT, '.git')) && 'only for what gets published' };
const CODE = ['android', 'pc', 'public', 'setup', 'src', 'tools'];
const TEXT = /\.(ahk|cmd|css|html|java|js|json|md|ps1|svg|xml)$/;
const textsIn = (folder) => fs.readdirSync(path.join(ROOT, folder), { recursive: true })
  .map((name) => path.join(folder, name)).filter((name) => TEXT.test(name) && fs.statSync(path.join(ROOT, name)).isFile());
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

test('the code knows no other addresses than these', ours, () => {
  const known = [
    'localhost', '127.0.0.1', // this PC
    'api.open-meteo.com', 'geocoding-api.open-meteo.com', 'ftp.bom.gov.au', // the weather
    'dl.google.com', // the setup gets Google's tools there, after a yes
    'open-meteo.com', 'www.bom.gov.au', 'developer.android.com', 'nodejs.org', 'www.autohotkey.com', 'adoptium.net', // only links to click or read
    'schemas.android.com', 'www.w3.org', // names in a file format, never opened
    'android.app', 'android.net', 'java.net', 'java.io', // parts of Android and Java, not addresses
    'music.youtube.com', // the app on this PC opens a song there, when someone chooses one
    'www.facebook.com', // how the setup recognises that app on this PC, to take its icon
  ];
  const found = CODE.flatMap(textsIn).flatMap((name) => [
    ...[...read(name).matchAll(/\b(?:https?|wss?|ftp):\/\/([a-z0-9.-]+)/gi)].map(([, host]) => host),
    ...[...read(name).matchAll(/\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|au|dev|app|ai|co|me)\b(?!\()/g)].map(([host]) => host),
  ].filter((host) => !known.includes(host)).map((host) => `${name}: ${host}`));
  assert.deepEqual(found, []);
});

test('no file has characters that people cannot see', ours, () => {
  const names = [...CODE, 'docs', 'test'].flatMap(textsIn).concat(fs.readdirSync(ROOT).filter((name) => TEXT.test(name)));
  assert.ok(names.includes('README.md') && names.length > 50);
  const hidden = names.filter((name) => /[^\P{C}\t\r\n]|[\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/u.test(read(name).replace(/^\uFEFF/, '')));
  assert.deepEqual(hidden, []);
});

test('the documents have no hidden comments', ours, () => {
  const documents = [...textsIn('docs'), ...fs.readdirSync(ROOT)].filter((name) => name.endsWith('.md'));
  assert.deepEqual(documents.filter((name) => read(name).includes('<!--')), []);
});

// Someone may have such files for themselves, so only what is in Git counts.
test('nothing in the project steers an AI by itself', ours, () => {
  const names = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
  assert.ok(names.includes('README.md'));
  assert.deepEqual(names.filter((name) => /(^|\/)(claude[^/]*\.md|agents[^/]*\.md|gemini\.md|copilot-instructions\.md|\.(claude|cursor|windsurf|clinerules|aider|mcp|vscode)[^/]*)(\/|$)/i.test(name)), []);
});
