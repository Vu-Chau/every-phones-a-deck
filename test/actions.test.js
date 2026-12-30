import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { ACTIONS, COLOURS, FITS, NAMES, REST, STANDARD } from '../src/actions.js';
import { checkLayout, tilesOf } from '../src/layout.js';

const icons = fs.readFileSync(new URL('../public/icons.js', import.meta.url), 'utf8');
const tiles = fs.readFileSync(new URL('../public/tiles.css', import.meta.url), 'utf8');

test('every function is complete, with an icon and a colour that exist', () => {
  assert.equal(new Set(ACTIONS.map(({ id }) => id)).size, ACTIONS.length);
  for (const { id, label, about, icon, colour, run } of ACTIONS) {
    assert.ok(label && about, id);
    assert.match(icons, new RegExp(`^  '?${icon}'?: `, 'm'), `the icon of ${id}`);
    assert.ok(COLOURS.some((one) => one.id === colour), `the colour of ${id}`);
    assert.equal(typeof run, 'function', id);
  }
});

test('every colour to choose from exists, for a button and for the music player', () => {
  const deck = fs.readFileSync(new URL('../public/deck.css', import.meta.url), 'utf8');
  for (const { id, name } of COLOURS) {
    assert.ok(name && tiles.includes(`\n[data-colour="${id}"] {`), id);
    assert.ok(deck.includes(`.player[data-colour="${id}"] {`), id);
  }
});

test('every way to show the cover exists, and the first one needs nothing', () => {
  const deck = fs.readFileSync(new URL('../public/deck.css', import.meta.url), 'utf8');
  for (const { id, name } of FITS) assert.equal(Boolean(name) && deck.includes(`[data-fit="${id}"]`), id !== FITS[0].id, id);
});

test('the page knows every choice for a long name', () => {
  const line = fs.readFileSync(new URL('../public/line.js', import.meta.url), 'utf8');
  for (const { id } of [NAMES[1], ...REST.slice(0, 2)]) assert.ok(line.includes(`=== '${id}'`), id);
  assert.deepEqual([NAMES[0].id, REST[0].id], ['shrink', 'wrap'], 'the usual ways, also in src/server.js');
});

test('the programs on the list are the ones the scripts know', () => {
  const script = fs.readFileSync(new URL('../pc/programs.ahk', import.meta.url), 'utf8');
  const known = [...script.matchAll(/^ +"([\w-]+)", \{(?:window|website): /gm)].map(([, name]) => name);
  assert.ok(known.length);
  const started = ACTIONS.filter(({ start }) => start).map(({ id }) => id);
  const others = { music: 'youtube-music', unikey: undefined }; // the player opens that one, and UniKey has no window to go to
  assert.deepEqual(started.map((id) => (id in others ? others[id] : id)).filter(Boolean).sort(), known.sort());
  assert.ok(fs.readFileSync(new URL('../pc/do.ahk', import.meta.url), 'utf8').includes('case "start-unikey":'));
});

test('the power button only offers, and never does anything by itself', async () => {
  const power = ACTIONS.find(({ id }) => id === 'power');
  let look;
  power.watch((now) => { look = now; }, { log() {} });
  const ids = look.choices.list.map(({ id }) => id);
  assert.deepEqual([ids, look.choices.opens], [['shut-down', 'restart', 'sleep'], true]);
  assert.equal(await power.run(), 'Choose one');
  for (const wrong of ['', 'sleep-now', 'shut-down /f', 'toString']) assert.equal(await power.choose(wrong), 'Nothing to choose');
  const script = fs.readFileSync(new URL('../pc/do.ahk', import.meta.url), 'utf8');
  for (const id of ids) assert.ok(script.includes(`case "${id}":`), id);
  assert.ok(!/shutdown.*\/f\b/i.test(script.replace(/;.*/g, '')), 'unsaved work can hold it up');
});

test('the volume button only sets a level from 0 to 100', async () => {
  const volume = ACTIONS.find(({ id }) => id === 'volume');
  for (const wrong of ['', '101', '-5', '+5', '4.5', '050', '40 muted', 'shut-down', 'toString']) assert.equal(await volume.choose(wrong, {}), 'Nothing to choose', wrong);
  assert.ok(fs.readFileSync(new URL('../pc/do.ahk', import.meta.url), 'utf8').includes('case "volume":'));
});

test('the standard layout fills fifteen spots', () => {
  const layout = checkLayout(STANDARD, ACTIONS.map(({ id }) => id));
  const tiles = tilesOf(layout, (id) => ACTIONS.find((action) => action.id === id));
  assert.ok(tiles.every(Boolean));
  assert.equal(tiles.reduce((sum, { span }) => sum + span, 0), 15);
});
