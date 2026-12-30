import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptySpot, place, spansOf } from '../public/spans.js';
import { tilesOf } from '../src/layout.js';

// Written as words: "." is an empty spot, W likes three spots, and the others one.
const widthOf = (id) => (id === 'W' ? 3 : 1);
const read = (text, columns = 5) => {
  const buttons = text.split(/\s+/).map((id) => (id === '.' ? null : { id, on: true }));
  return { columns, rows: buttons.length / columns, buttons };
};
const write = ({ buttons }) => buttons.map((button) => button?.id || '.').join(' ');
const after = (text, id, spot, columns) => {
  const layout = read(text, columns);
  const { spot: now, off } = place(layout, id, spot, widthOf);
  assert.equal(layout.buttons[now].id, id);
  return [write(layout), ...off];
};

test('a wide button takes the empty spots next to it, but never leaves its row', () => {
  assert.deepEqual(spansOf(read('W . . . a'), widthOf), [3, 0, 0, 1, 1]);
  assert.deepEqual(spansOf(read('W . a . b'), widthOf), [2, 0, 1, 1, 1]);
  assert.deepEqual(spansOf(read('W a . . b'), widthOf), [1, 1, 1, 1, 1]);
  assert.deepEqual(spansOf(read('a b c . W . . . . .'), widthOf), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
});

test('from the list, it takes the place of what was there', () => {
  assert.deepEqual(after('a b c d e', 'W', 0), ['W . . d e', 'a', 'b', 'c']);
  assert.deepEqual(after('a b c d e', 'W', 4), ['a b W . .', 'c', 'd', 'e']);
  assert.deepEqual(after('a b c d e', 'n', 1), ['a n c d e', 'b']);
  assert.deepEqual(after('W . . d e', 'n', 0), ['n . . d e', 'W']);
});

test('on the phone already, buttons trade places and none gets lost', () => {
  assert.deepEqual(after('a b c d e', 'a', 3), ['d b c a e']);
  assert.deepEqual(after('a b c d e W . . f g', 'W', 0), ['W . . d e a b c f g']);
  assert.deepEqual(after('a b c d e W . . f g', 'b', 5), ['a W . . e b c d f g']); // onto the wide one
  assert.deepEqual(after('W . . f g', 'W', 1), ['f W . . g']);
  assert.deepEqual(after('W . . f g', 'g', 0), ['f g W . .']);
  assert.deepEqual(after('W b c d e . . . f g', 'W', 5), ['. b c d e W . . f g']);
});

test('a function goes where it fits, without taking anything off', () => {
  assert.equal(emptySpot(read('a . . b . . . . c d'), 'W', widthOf), 5);
  assert.equal(emptySpot(read('a . . b . . c . . d'), 'W', widthOf), -1);
  assert.equal(emptySpot(read('W . . b .'), 'n', widthOf), 4);
});

test('with two columns, a wide button gets two spots and nothing falls outside', () => {
  assert.deepEqual(after('a b', 'W', 1, 2), ['W .', 'a', 'b']);
  assert.deepEqual(after('a b c d', 'W', 3, 2), ['a b W .', 'c', 'd']);
  assert.deepEqual(after('W . c d', 'W', 2, 2), ['c d W .']);
  assert.equal(emptySpot(read('a b . .', 2), 'W', widthOf), 2);
  assert.equal(emptySpot(read('a . . b', 2), 'W', widthOf), -1);
});

test('the phone gets a wide button once, and only empty spots when it is off', () => {
  const layout = read('a W . . b');
  assert.deepEqual(tilesOf(layout, widthOf), [{ id: 'a', span: 1 }, { id: 'W', span: 3 }, { id: 'b', span: 1 }]);
  layout.buttons[1].on = false;
  assert.deepEqual(tilesOf(layout, widthOf), [{ id: 'a', span: 1 }, null, null, null, { id: 'b', span: 1 }]);
});
