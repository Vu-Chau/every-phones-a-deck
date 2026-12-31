import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import zlib from 'node:zlib';
import { createLayout } from '../src/layout.js';
import { createPictures, isPicture, LOGOS } from '../src/pictures.js';
import { createDeckServer } from '../src/server.js';
import { createSetupServer } from '../src/setup-server.js';

const [DECK, SETUP] = [8489, 8490];
const publicDir = new URL('../public', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pictures-'));
const picturesDir = path.join(folder, 'pictures');

// A real picture of one colour
function png(width, height, colour = 0) {
  const part = (kind, data) => {
    const body = Buffer.concat([Buffer.from(kind), data]);
    const [size, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    check.writeUInt32BE(zlib.crc32 ? zlib.crc32(body) : 0);
    return Buffer.concat([size, body, check]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  const rows = Buffer.alloc((width + 1) * height, colour).map((value, at) => (at % (width + 1) ? value : 0));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', zlib.deflateSync(rows)), part('IEND', Buffer.alloc(0))]).toString('base64');
}

const actions = [
  { id: 'edge', label: 'Edge', icon: 'globe', picture: 'edge', colour: 'paper' },
  { id: 'music', label: 'Music', icon: 'music', logo: 'youtube-music', colour: 'youtube' },
  { id: 'mute', label: 'Mute', icon: 'mic', colour: 'amber' },
];
const layout = createLayout({ file: path.join(folder, 'layout.json'), ids: actions.map(({ id }) => id), standard: { columns: 3, rows: 1, buttons: actions.map(({ id }) => ({ id, on: true })) }, log() {} });
const shared = { actions, layout, publicDir, picturesDir };
const deck = createDeckServer({ ...shared, port: DECK, pairing: { isPaired: () => true }, log() {} }).server;
const setup = createSetupServer({ ...shared, port: SETUP, setupDir: publicDir });
const listen = (server, port) => new Promise((resolve) => { server.listen(port, '127.0.0.1', resolve); });
before(() => Promise.all([listen(deck, DECK), listen(setup, SETUP)]));
after(() => { deck.close(); setup.close(); fs.rmSync(folder, { recursive: true }); });
const get = (port, name) => fetch(`http://127.0.0.1:${port}${name}`);
const send = (name, body, from = `http://127.0.0.1:${SETUP}`) => fetch(`http://127.0.0.1:${SETUP}${name}`, { method: 'POST', headers: { Origin: from }, body: JSON.stringify(body) });

test('every example logo is there, and gets nothing from anywhere else', async () => {
  const files = fs.readdirSync(path.join(publicDir, 'logos')).sort();
  assert.deepEqual(files, LOGOS.map(({ id }) => `${id.slice(5)}.svg`).sort());
  for (const file of files) {
    const text = fs.readFileSync(path.join(publicDir, 'logos', file), 'utf8');
    assert.doesNotMatch(text.replace('http://www.w3.org/2000/svg', ''), /https?:|href|<script|<image|\bon\w+=/, file);
    for (const port of [DECK, SETUP]) {
      const answer = await get(port, `/logos/${file}`);
      assert.deepEqual([answer.status, answer.headers.get('content-type')], [200, 'image/svg+xml'], file);
    }
  }
});

test('a chosen logo takes the place of the usual one, only where there is one', async () => {
  const buttons = async (picture) => {
    layout.set({ profiles: [{ id: 'p1', name: 'Main', columns: 3, rows: 1, buttons: actions.map(({ id }) => ({ id, on: true, picture })) }] });
    return (await (await get(DECK, '/api/deck')).json()).buttons.map(({ picture: shown, logo }) => shown || logo);
  };
  assert.deepEqual(await buttons(undefined), ['edge', 'youtube-music', undefined]);
  assert.deepEqual(await buttons('logo-boat'), ['logo-boat', 'logo-boat', undefined]);
  assert.deepEqual(await buttons('drawn'), [undefined, 'youtube-music', undefined]);
  assert.deepEqual(await buttons('../secrets/paired'), ['edge', 'youtube-music', undefined]);
});

test('only a small picture can be added, and only by the app on the PC', async () => {
  assert.equal((await send('/api/picture', { png: png(8, 8) }, 'https://example.com')).status, 403);
  assert.equal((await fetch(`http://127.0.0.1:${DECK}/api/picture`, { method: 'POST', headers: { Origin: `http://127.0.0.1:${DECK}` }, body: '{}' })).status, 404);
  const wrong = [undefined, 7, '', 'hello', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>').toString('base64'), Buffer.from('MZ'.padEnd(60)).toString('base64'), png(257, 8), png(8, 0), 'A'.repeat(500_000)];
  for (const one of wrong) assert.equal((await send('/api/picture', { png: one })).status, 400, String(one).slice(0, 20));
  assert.equal(fs.existsSync(picturesDir), false);

  const { id } = await (await send('/api/picture', { png: png(256, 256) })).json();
  assert.ok(isPicture(id));
  assert.deepEqual(await (await send('/api/picture', { png: png(256, 256) })).json(), { id }); // the same one again
  assert.deepEqual((await (await get(SETUP, '/api/setup')).json()).own, [id]);
  for (const port of [DECK, SETUP]) assert.equal((await get(port, `/pictures/${id}.png`)).headers.get('content-type'), 'image/png');
  assert.equal((await get(DECK, '/pictures/own-0000000000000000.png')).status, 404);
});

test('pictures that no button has any more are forgotten at the next start, and nothing else', () => {
  const pictures = createPictures(picturesDir);
  const [used] = pictures.list();
  const unused = pictures.add(png(16, 16, 200));
  fs.writeFileSync(path.join(picturesDir, 'edge.png'), 'the icon of a program');
  assert.deepEqual(pictures.list().sort(), [used, unused].sort());
  pictures.tidy([{ buttons: [null, { id: 'edge', on: true, picture: used }] }, { buttons: [] }]);
  assert.deepEqual(fs.readdirSync(picturesDir).sort(), ['edge.png', `${used}.png`].sort());
});

test('a layout that could not be read says so, so that no picture is lost because of it', () => {
  const file = path.join(folder, 'broken.json');
  const open = () => createLayout({ file, ids: ['edge'], standard: { columns: 2, rows: 1, buttons: [{ id: 'edge', on: true }] }, log() {} });
  assert.equal(open().restored, false);
  fs.writeFileSync(file, '{ "profiles": [');
  assert.equal(open().restored, false);
  fs.writeFileSync(file, JSON.stringify({ active: 'p1', profiles: [{ id: 'p1', name: 'Main', columns: 2, rows: 1, buttons: [{ id: 'edge', on: true, picture: 'logo-cat' }] }] }));
  assert.equal(open().restored, true);
  assert.equal(open().get().buttons[0].picture, 'logo-cat');
});
