import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { ACTIONS, STANDARD } from '../src/actions.js';
import { checkLayout, shown } from '../src/layout.js';

const icons = fs.readFileSync(new URL('../public/icons.js', import.meta.url), 'utf8');
const tiles = fs.readFileSync(new URL('../public/tiles.css', import.meta.url), 'utf8');

test('every function is complete, with an icon and a colour that exist', () => {
  assert.equal(new Set(ACTIONS.map(({ id }) => id)).size, ACTIONS.length);
  for (const { id, label, about, icon, colour, run } of ACTIONS) {
    assert.ok(label && about, id);
    assert.match(icons, new RegExp(`^  '?${icon}'?: `, 'm'), `the icon of ${id}`);
    assert.ok(tiles.includes(`[data-colour="${colour}"] {`), `the colour of ${id}`);
    assert.equal(typeof run, 'function', id);
  }
});

test('the programs on the list are the ones the scripts know', () => {
  const script = fs.readFileSync(new URL('../pc/programs.ahk', import.meta.url), 'utf8');
  const known = [...script.matchAll(/^ +"(\w+)", \{window: /gm)].map(([, name]) => name);
  assert.ok(known.length);
  assert.deepEqual(ACTIONS.filter(({ start }) => start).map(({ id }) => id).sort(), known.sort());
});

test('the standard layout fills fifteen buttons', () => {
  const layout = checkLayout(STANDARD, ACTIONS.map(({ id }) => id));
  assert.equal(shown(layout).filter(Boolean).length, 15);
});
