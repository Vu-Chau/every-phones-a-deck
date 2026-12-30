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
  assert.deepEqual([...started, 'youtube-music'].sort(), known.sort()); // that one belongs to the music player
});

test('the standard layout fills fifteen spots', () => {
  const layout = checkLayout(STANDARD, ACTIONS.map(({ id }) => id));
  const tiles = tilesOf(layout, (id) => ACTIONS.find((action) => action.id === id).wide || 1);
  assert.ok(tiles.every(Boolean));
  assert.equal(tiles.reduce((sum, { span }) => sum + span, 0), 15);
});
