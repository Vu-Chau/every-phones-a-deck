import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { checkLayout, createLayout, shown } from '../src/layout.js';
import { createPairing } from '../src/pairing.js';
import { createDeckServer } from '../src/server.js';
import { createSetupServer } from '../src/setup-server.js';

const DECK = 8496;
const SETUP = 8498;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-'));
const file = path.join(folder, 'layout.json');
const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const on = (...names) => names.map((id) => id && { id, on: true });
const size = { columns: 3, rows: 2 };
const standard = { ...size, buttons: on('a', 'b', 'c', 'd', 'e', 'f') };
const ran = [];
const actions = ids.map((id) => ({ id, label: id, about: `does ${id}`, icon: 'mic', colour: 'moss', run: async () => { ran.push(id); } }));
const notes = [];
const open = () => createLayout({ file, ids, standard, log: (text) => notes.push(text) });
const layout = open();
const pairing = createPairing(path.join(folder, 'paired.json'));
let changes = 0;
const deck = createDeckServer({ port: DECK, pairing, actions, layout, publicDir: folder, log() {} }).server;
const setup = createSetupServer({ port: SETUP, actions, layout, setupDir: folder, publicDir: folder, onChange: () => { changes += 1; } });

function ask(port, method, url, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: `localhost:${port}`, Origin: `http://localhost:${port}`, ...headers } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    req.end(body && JSON.stringify(body));
  });
}
const listen = (server, port) => new Promise((resolve) => { server.listen(port, '127.0.0.1', resolve); });
before(() => Promise.all([listen(deck, DECK), listen(setup, SETUP)]));
after(() => { deck.close(); setup.close(); fs.rmSync(folder, { recursive: true }); });

test('only a layout that is possible is accepted', () => {
  assert.ok(checkLayout(standard, ids));
  assert.ok(checkLayout({ ...size, buttons: [null, ...on('g')] }, ids));
  for (const wrong of [
    null, {}, { ...size }, { columns: 9, rows: 9, buttons: [] }, { ...size, buttons: on('calc.exe') },
    { ...size, buttons: on('a', 'a') }, { ...size, buttons: [{ id: 'a' }] }, { ...size, buttons: Array(25).fill(null) },
  ]) assert.equal(checkLayout(wrong, ids), undefined, JSON.stringify(wrong));
});

test('a change in the app reaches the phone, and only what is on the phone works', async () => {
  const Cookie = (await ask(DECK, 'GET', `/pair?code=${pairing.newCode()}`)).headers['set-cookie'][0].split(';')[0];
  const press = async (id) => (await ask(DECK, 'POST', '/api/press', { headers: { Cookie }, body: { id } })).status;
  const next = { ...size, buttons: [{ id: 'g', on: true }, { id: 'a', on: false }, null, ...on('b', null, null, 'c')] };
  assert.equal((await ask(SETUP, 'POST', '/api/layout', { body: next })).status, 200);
  assert.equal(changes, 1);
  const phone = JSON.parse((await ask(DECK, 'GET', '/api/deck', { headers: { Cookie } })).text);
  assert.deepEqual([phone.columns, phone.rows, phone.buttons.map((button) => button?.id ?? null)], [3, 2, ['g', null, null, 'b', null, null]]);
  assert.equal(await press('g'), 200);
  assert.equal(await press('a'), 404, 'switched off');
  assert.equal(await press('c'), 404, 'outside this size');
  assert.equal(await press('d'), 404, 'not placed');
  assert.deepEqual(ran, ['g']);
});

test('the layout is still there after a restart, without functions that no longer exist', () => {
  assert.deepEqual(shown(open().get()), ['g', null, null, 'b', null, null]);
  const fewer = createLayout({ file, ids: ids.filter((id) => id !== 'g'), standard: { ...size, buttons: [] }, log() {} });
  assert.deepEqual(shown(fewer.get()), [null, null, null, 'b', null, null]);
});

test('a broken file gives the standard layout', () => {
  const saved = fs.readFileSync(file);
  fs.writeFileSync(file, '{ broken');
  assert.deepEqual(shown(open().get()), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.match(notes.at(-1), /can't be read/);
  fs.writeFileSync(file, saved);
});

test('other websites and wrong layouts change nothing, and the phone has no way in', async () => {
  const before = JSON.stringify(layout.get());
  const post = (extra) => ask(SETUP, 'POST', '/api/layout', { body: standard, ...extra });
  assert.equal((await post({ headers: { Origin: 'https://example.com' } })).status, 403);
  assert.equal((await post({ headers: { Host: `example.com:${SETUP}` } })).status, 403);
  assert.equal((await post({ body: { ...size, buttons: on('calc.exe') } })).status, 400);
  const Cookie = (await ask(DECK, 'GET', `/pair?code=${pairing.newCode()}`)).headers['set-cookie'][0].split(';')[0];
  assert.equal((await ask(DECK, 'POST', '/api/layout', { headers: { Cookie }, body: standard })).status, 404);
  assert.equal((await ask(DECK, 'GET', '/api/setup', { headers: { Cookie } })).status, 404);
  assert.equal(JSON.stringify(layout.get()), before);
});
