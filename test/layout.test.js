import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { checkLayout, checkProfiles, createLayout, shown } from '../src/layout.js';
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
actions[0].choose = async (choice, tools) => { ran.push([choice, tools.layout.set({ active: choice })]); };
const notes = [];
const open = () => createLayout({ file, ids, standard, log: (text) => notes.push(text) });
const layout = open();
const pairing = createPairing(path.join(folder, 'paired.json'));
let changes = -1; // it is called once right away
layout.follow(() => { changes += 1; });
const main = (next) => ({ profiles: [{ id: 'p1', name: 'Main', ...next }] });
let opened = 0;
const deckServer = createDeckServer({ port: DECK, pairing, actions, layout, publicDir: folder, log() {} });
const deck = deckServer.server;
const setup = createSetupServer({ port: SETUP, actions, layout, setupDir: folder, publicDir: folder, openPhone: () => { opened += 1; return true; } });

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

test('a button can have looks of its own, and nothing else', () => {
  const [mine, odd, plain] = checkLayout({ ...size, buttons: [{ id: 'a', on: true, colour: 'moss', otherColour: 'wine', fit: 'blur', names: 'keep', rest: 'run', logo: false, iconSize: 150, songSize: 130, artistSize: 80, liked: false, recent: false, wide: 2, high: 4, starts: true, stays: true }, { id: 'b', on: true, wide: 7, high: 0, starts: 1, stays: 'yes', iconSize: 900, songSize: 20, artistSize: '1', liked: 0, recent: true, colour: 'red;}', otherColour: 'a b', fit: 7, names: '', rest: 'A', logo: 1, more: 'x' }, { id: 'c', on: false, iconSize: '80' }] }, ids).buttons;
  assert.deepEqual(mine, { id: 'a', on: true, wide: 2, high: 4, starts: true, stays: true, colour: 'moss', otherColour: 'wine', fit: 'blur', names: 'keep', rest: 'run', iconSize: 150, songSize: 130, artistSize: 80, logo: false, liked: false, recent: false });
  assert.deepEqual(odd, { id: 'b', on: true });
  assert.deepEqual(plain, { id: 'c', on: false });
});

test('all icons of a profile can have another size, within the limits', () => {
  const sizeOf = (iconSize) => checkLayout({ ...size, buttons: on('a'), iconSize }, ids).iconSize;
  assert.deepEqual([50, 120, 175].map(sizeOf), [50, 120, 175]);
  assert.deepEqual([49, 176, 100.5, '120', null, undefined].map(sizeOf), Array(6).fill(undefined));
});

test('a profile can have a colour for the volume bar on the PC', () => {
  const barOf = (barColour) => checkLayout({ ...size, buttons: on('a'), barColour }, ids).barColour;
  assert.equal(barOf('wine'), 'wine');
  assert.deepEqual(['a b', 'red;}', 7, null, undefined].map(barOf), Array(5).fill(undefined));
});

test('a change in the app reaches the phone, and only what is on the phone works', async () => {
  const Cookie = (await ask(DECK, 'GET', `/pair?code=${pairing.newCode()}`)).headers['set-cookie'][0].split(';')[0];
  const press = async (id) => (await ask(DECK, 'POST', '/api/press', { headers: { Cookie }, body: { id } })).status;
  const next = { ...size, buttons: [{ id: 'g', on: true }, { id: 'a', on: false }, null, ...on('b', null, null, 'c')] };
  assert.equal((await ask(SETUP, 'POST', '/api/layout', { body: main(next) })).status, 200);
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

test('a file from before there were profiles becomes the first profile', () => {
  const old = path.join(folder, 'old.json');
  fs.writeFileSync(old, JSON.stringify({ ...size, buttons: on('c', null, 'a') }));
  const { active, profiles } = createLayout({ file: old, ids, standard, log() {} }).all();
  assert.deepEqual([active, profiles.map(({ id, name }) => [id, name])], ['p1', [['p1', 'Main']]]);
  assert.deepEqual(shown(profiles[0]), ['c', null, 'a', null, null, null]);
});

test('only possible profiles are accepted', () => {
  const profile = (id, name, extra) => ({ id, name, ...standard, ...extra });
  assert.equal(checkProfiles([profile('p1', ' Main '), profile('p2', 'Gaming')], ids)[0].name, 'Main');
  for (const wrong of [
    null, [], [profile('p1', '')], [profile('p1', 'x'.repeat(21))], [profile('../p', 'Main')], [profile('p1', 5)],
    [profile('p1', 'Main'), profile('p1', 'Again')], [profile('p1', 'Main', { columns: 9 })], Array.from({ length: 9 }, (_, i) => profile(`p${i}`, 'Many')),
  ]) assert.equal(checkProfiles(wrong, ids), undefined, JSON.stringify(wrong)?.slice(0, 80));
});

test('profiles change on the phone, one after the other or by choice', async () => {
  const own = createLayout({ file: path.join(folder, 'own.json'), ids, standard, log() {} });
  assert.equal(own.next(), false, 'there is only one');
  const [first] = own.all().profiles;
  assert.ok(own.set({ profiles: [first, { ...first, id: 'p2', name: 'Gaming' }, { ...first, id: 'p3', name: 'Work' }] }));
  const names = [own.get().name];
  for (let i = 0; i < 3; i += 1) { own.next(); names.push(own.get().name); }
  assert.deepEqual(names, ['Main', 'Gaming', 'Work', 'Main']);
  own.set({ active: 'p3' });
  assert.equal(createLayout({ file: path.join(folder, 'own.json'), ids, standard, log() {} }).get().name, 'Work', 'also after a restart');
  own.set({ profiles: own.all().profiles.slice(0, 2) });
  assert.equal(own.get().name, 'Main', 'the one on the phone was deleted');

  const Cookie = (await ask(DECK, 'GET', `/pair?code=${pairing.newCode()}`)).headers['set-cookie'][0].split(';')[0];
  const choose = async (id, choice) => (await ask(DECK, 'POST', '/api/press', { headers: { Cookie }, body: { id, choice } })).status;
  layout.set(main(standard));
  ran.length = 0;
  assert.equal(await choose('a', 'p1'), 200);
  assert.equal(await choose('a', 'p7'), 200);
  assert.equal(await choose('a', { id: 'p1' }), 404);
  assert.equal(await choose('b', 'p1'), 404, 'nothing to choose there');
  assert.deepEqual(ran, [['p1', true], ['p7', false]]);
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
  const post = (extra) => ask(SETUP, 'POST', '/api/layout', { body: main(standard), ...extra });
  assert.equal((await post({ headers: { Origin: 'https://example.com' } })).status, 403);
  assert.equal((await post({ headers: { Host: `example.com:${SETUP}` } })).status, 403);
  assert.equal((await post({ body: main({ ...size, buttons: on('calc.exe') }) })).status, 400);
  for (const body of [{ profiles: [] }, { active: 'p9' }, { profiles: 'p1' }]) assert.equal((await post({ body })).status, 400);
  const Cookie = (await ask(DECK, 'GET', `/pair?code=${pairing.newCode()}`)).headers['set-cookie'][0].split(';')[0];
  assert.equal((await ask(DECK, 'POST', '/api/layout', { headers: { Cookie }, body: standard })).status, 404);
  assert.equal((await ask(DECK, 'GET', '/api/setup', { headers: { Cookie } })).status, 404);
  assert.equal(JSON.stringify(layout.get()), before);
});

test('only the PC can ask to open the page on the phone, and a page in Chrome does not count as our app', async () => {
  assert.deepEqual(JSON.parse((await ask(SETUP, 'POST', '/api/open')).text), { connected: true });
  assert.equal((await ask(SETUP, 'POST', '/api/open', { headers: { Origin: 'https://example.com' } })).status, 403);
  const Cookie = (await ask(DECK, 'GET', `/pair?code=${pairing.newCode()}`)).headers['set-cookie'][0].split(';')[0];
  assert.equal((await ask(DECK, 'POST', '/api/open', { headers: { Cookie } })).status, 404);
  assert.equal(opened, 1);

  const watching = (name) => new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: DECK, path: '/api/events', headers: { Host: `localhost:${DECK}`, Cookie, 'User-Agent': name } }, () => resolve(req));
  });
  const chrome = await watching('Mozilla/5.0 (Linux; Android 11) Chrome');
  assert.deepEqual([deckServer.phoneIsWatching(), deckServer.phoneIsWatching(true)], [true, false]);
  const app = await watching('Mozilla/5.0 (Linux; Android 11) Chrome PhoneDeckApp');
  assert.equal(deckServer.phoneIsWatching(true), true);
  chrome.destroy();
  app.destroy();
});
