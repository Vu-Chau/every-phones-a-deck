import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createPairing } from '../src/pairing.js';
import { createDeckServer } from '../src/server.js';

const PORT = 8499;
const HOME = `http://localhost:${PORT}`;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'));
const pairedFile = path.join(folder, 'paired.json');
const pairing = createPairing(pairedFile);
let presses = 0;
let slowRuns = 0;
let quickRuns = 0;
let taps = 0;
let finishSlow;
let visits = 0;
let starts = 0;
let cover;
const actions = [
  { id: 'real', label: 'Real', icon: 'mic', run: async () => { presses += 1; } },
  { id: 'broken', label: 'Broken', run: async () => { throw new Error('secret detail'); } },
  { id: 'quick', label: 'Quick', quick: true, run: () => new Promise((resolve) => { quickRuns += 1; setTimeout(resolve, 100); }) },
  { id: 'slow', label: 'Slow', run: () => new Promise((resolve) => { slowRuns += 1; finishSlow = resolve; }) },
  { id: 'program', label: 'Program', run: async () => { visits += 1; return "Program isn't open"; }, start: async () => { starts += 1; return ''; } },
  { id: 'later', label: 'Later', would: 'Would do it' },
  { id: 'player', label: 'Player', colour: 'youtube', logo: 'program', long: 'Names', run() {}, cover: () => cover },
];
const chosen = { columns: actions.length, rows: 1, buttons: actions.map(({ id }) => ({ id, on: true })) };
let sleeps = 0;
let cards = [];
const { server, show, pcScreen } = createDeckServer({ port: PORT, pairing, actions, layout: { get: () => chosen }, publicDir: folder, tapPhone: async () => { taps += 1; }, sleepPhone: async () => { sleeps += 1; }, networkCards: () => cards, log() {} });

function ask(method, url, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers: { Host: `localhost:${PORT}`, ...headers } }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const pair = async () => {
  const res = await ask('GET', `/pair?code=${pairing.newCode()}`);
  return res.headers['set-cookie'][0].split(';')[0];
};
const press = (id, headers) => ask('POST', '/api/press', { headers: { Origin: HOME, ...headers }, body: JSON.stringify({ id }) });

before(() => new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve)));
after(() => { server.close(); fs.rmSync(folder, { recursive: true }); });

test('an unpaired device can do nothing', async () => {
  assert.equal((await ask('GET', '/api/deck')).status, 401);
  assert.equal((await press('real')).status, 401);
  assert.equal((await press('real', { Cookie: `deck=${'0'.repeat(64)}` })).status, 401);
  assert.equal(presses, 0);
});

test('a pairing code works once, and a wrong one never', async () => {
  const code = pairing.newCode();
  assert.ok((await ask('GET', `/pair?code=${code}`)).headers['set-cookie']);
  assert.equal((await ask('GET', `/pair?code=${code}`)).headers['set-cookie'], undefined);
  assert.equal((await ask('GET', '/pair?code=wrong')).headers['set-cookie'], undefined);
});

test('a paired device can press a button on the list, and only those', async () => {
  const Cookie = await pair();
  assert.equal((await press('real', { Cookie })).status, 200);
  assert.equal(presses, 1);
  for (const id of ['calc.exe', '__proto__', '', null, 5]) assert.equal((await press(id, { Cookie })).status, 404);
  assert.deepEqual(JSON.parse((await press('later', { Cookie })).text), { test: true, message: 'Would do it' });
});

test('a tap never starts a program, only Start does', async () => {
  const Cookie = await pair();
  const send = (body) => ask('POST', '/api/press', { headers: { Origin: HOME, Cookie }, body: JSON.stringify(body) });
  assert.deepEqual(JSON.parse((await press('program', { Cookie })).text).message, "Program isn't open");
  for (const start of [false, 1, 'calc.exe', null, {}]) assert.equal((await send({ id: 'program', start })).status, 404);
  assert.deepEqual([visits, starts], [1, 0]);
  assert.equal((await send({ id: 'program', start: true })).status, 200);
  assert.deepEqual([visits, starts], [1, 1]);
  const before = presses;
  assert.equal((await send({ id: 'real', start: true })).status, 404);
  assert.equal(presses, before);
});

test('other websites are refused, even in a paired browser', async () => {
  const Cookie = await pair();
  const before = presses;
  assert.equal((await press('real', { Cookie, Origin: 'https://example.com' })).status, 403);
  assert.equal((await press('real', { Cookie, Origin: '' })).status, 403);
  assert.equal((await press('real', { Cookie, Host: `example.com:${PORT}` })).status, 403);
  assert.equal(presses, before);
});

test("another website can't look for files here, but the page itself opens", async () => {
  const get = async (from, as) => (await ask('GET', '/version', { headers: { 'Sec-Fetch-Site': from, 'Sec-Fetch-Dest': as } })).status;
  for (const as of ['image', 'script', 'iframe', 'object', 'empty']) assert.equal(await get('cross-site', as), 403, as);
  assert.equal(await get('same-site', 'image'), 403, 'another port on this PC');
  assert.equal(await get('same-origin', 'image'), 200);
  assert.equal(await get('none', 'document'), 200);
  assert.equal(await get('cross-site', 'document'), 200, 'the PC opens it in Chrome like this');
});

test('a failure stays vague on the phone', async () => {
  const res = await press('broken', { Cookie: await pair() });
  assert.equal(res.status, 500);
  assert.doesNotMatch(res.text, /secret detail/);
});

test('only the listed files are served', async () => {
  for (const url of ['/../package.json', '/%2e%2e/secrets/paired.json', '/secrets/paired.json']) {
    assert.equal((await ask('GET', url)).status, 404);
  }
});

test('pairing survives a restart, and the token itself is not stored', async () => {
  const token = (await pair()).split('=')[1];
  assert.ok(createPairing(pairedFile).isPaired(token));
  assert.ok(!fs.readFileSync(pairedFile, 'utf8').includes(token));
});

test('a button shows how things are on the PC', async () => {
  const Cookie = await pair();
  const real = async () => JSON.parse((await ask('GET', '/api/deck', { headers: { Cookie } })).text).buttons[0];
  assert.deepEqual(await real(), { id: 'real', label: 'Real', icon: 'mic', span: 1 });
  show('real', { state: 'off', label: 'Muted', icon: 'mic-off' });
  assert.deepEqual(await real(), { id: 'real', state: 'off', label: 'Muted', icon: 'mic-off', span: 1 });
  show('real', {});
  assert.deepEqual(await real(), { id: 'real', label: 'Real', icon: 'mic', span: 1 });
});

test('a button gets the looks that were chosen for it, also when it changes', async () => {
  const Cookie = await pair();
  const player = async () => JSON.parse((await ask('GET', '/api/deck', { headers: { Cookie } })).text).buttons.at(-1);
  const usual = { id: 'player', label: 'Player', colour: 'youtube', logo: 'program', names: 'shrink', rest: 'wrap', span: 1 };
  assert.deepEqual(await player(), usual);
  Object.assign(chosen.buttons.at(-1), { colour: 'moss', otherColour: 'wine', fit: 'blur', rest: 'run', logo: false, songSize: 120 });
  show('player', { label: 'Song' });
  assert.deepEqual(await player(), { id: 'player', label: 'Song', colour: 'moss', otherColour: 'wine', fit: 'blur', names: 'shrink', rest: 'run', songSize: 120, span: 1 });
  chosen.buttons[chosen.buttons.length - 1] = { id: 'player', on: true };
  show('player', {});
  assert.deepEqual(await player(), usual);
  chosen.iconSize = 130;
  assert.equal((await player()).iconSize, 130);
  chosen.buttons.at(-1).iconSize = 80; // its own goes first
  assert.equal((await player()).iconSize, 80);
  delete chosen.buttons.at(-1).iconSize;
  delete chosen.iconSize;
});

test('one tap starts a closed program only when someone chose that, and only a program', async () => {
  const Cookie = await pair();
  const looks = async () => JSON.parse((await ask('GET', '/api/deck', { headers: { Cookie } })).text).buttons;
  const starting = async () => (await looks()).filter((look) => look.starts).map(({ id }) => id);
  assert.deepEqual(await starting(), []);
  const [real, program] = ['real', 'program'].map((id) => chosen.buttons.find((button) => button.id === id));
  Object.assign(real, { starts: true });
  Object.assign(program, { starts: true });
  assert.deepEqual(await starting(), ['program']);
  delete real.starts;
  delete program.starts;
});

test('only a paired device gets the picture of what is playing', async () => {
  const Cookie = await pair();
  const get = (of, headers = { Cookie }) => ask('GET', `/api/cover?of=${of}&n=1`, { headers });
  assert.equal((await get('player')).status, 404); // nothing is playing
  cover = { type: 'image/png', data: Buffer.from('picture') };
  const answer = await get('player');
  assert.deepEqual([answer.status, answer.headers['content-type'], answer.text], [200, 'image/png', 'picture']);
  assert.equal((await get('player', {})).status, 401);
  assert.equal((await get('real')).status, 404);
  assert.equal((await get('unknown')).status, 404);
});

test('extra taps are ignored while an action is still running', async () => {
  const Cookie = await pair();
  const first = press('slow', { Cookie });
  while (!finishSlow) await new Promise((resolve) => { setTimeout(resolve, 5); });
  assert.equal((await press('slow', { Cookie })).status, 409);
  finishSlow('Finished');
  assert.equal((await first).status, 200);
  assert.equal(slowRuns, 1);
});

test('quick buttons count every tap', async () => {
  const Cookie = await pair();
  const answers = await Promise.all([press('quick', { Cookie }), press('quick', { Cookie }), press('quick', { Cookie })]);
  assert.deepEqual(answers.map(({ status }) => status), [200, 200, 200]);
  assert.equal(quickRuns, 3);
});

test('the version can be asked without pairing', async () => {
  assert.equal((await ask('GET', '/version')).text, 'dev');
});

test('only the paired page can ask for the tap that makes it full screen', async () => {
  const Cookie = await pair();
  assert.equal((await ask('POST', '/api/tap', { headers: { Origin: HOME } })).status, 401);
  assert.equal((await ask('POST', '/api/tap', { headers: { Origin: 'https://example.com', Cookie } })).status, 403);
  assert.equal(taps, 0);
  assert.equal((await ask('POST', '/api/tap', { headers: { Origin: HOME, Cookie } })).status, 200);
  assert.equal(taps, 1);
});

test("the phone's screen only goes off while the PC's screen is off", async () => {
  const Cookie = await pair();
  const sleep = (headers) => ask('POST', '/api/sleep', { headers: { Origin: HOME, ...headers } });
  const says = async () => JSON.parse((await ask('GET', '/api/deck', { headers: { Cookie } })).text).screenOn;
  assert.deepEqual([(await sleep({ Cookie })).status, await says()], [409, true]);
  pcScreen(false);
  assert.equal(await says(), false);
  assert.equal((await sleep({})).status, 401);
  assert.equal((await sleep({ Cookie, Origin: 'https://example.com' })).status, 403);
  assert.equal(sleeps, 0);
  assert.deepEqual([(await sleep({ Cookie })).status, sleeps], [200, 1]);
  pcScreen(true);
  assert.equal((await sleep({ Cookie })).status, 409);
});

test('only a paired phone hears how to turn the PC on, and the page itself cannot read it', async () => {
  cards = ['a1b2c3d4e5f6', '001122334455'];
  const stranger = await ask('GET', '/api/deck');
  assert.equal(stranger.status, 401);
  assert.equal(stranger.headers['set-cookie'], undefined);
  const Cookie = await pair();
  const known = await ask('GET', '/api/deck', { headers: { Cookie } });
  assert.match(known.headers['set-cookie'][0], /^wake=a1b2c3d4e5f6-001122334455; HttpOnly; /);
  assert.equal(JSON.parse(known.text).canWake, true);
  assert.ok(!known.text.includes(cards[0]));
  cards = [];
  const without = await ask('GET', '/api/deck', { headers: { Cookie: `wake=a1b2c3d4e5f6; ${Cookie}` } });
  assert.deepEqual([without.status, without.headers['set-cookie'], JSON.parse(without.text).canWake], [200, undefined, false]);
});
