import assert from 'node:assert/strict';
import { test } from 'node:test';
import { areasOf, emptySpot, place, resize } from '../public/spans.js';
import { tilesOf } from '../src/layout.js';

// Written as words: "." is an empty spot, W likes three spots and needs two, and the others one.
const usualOf = (id) => (id === 'W' ? { wide: 3, least: 2 } : {});
// How wide the button on each spot is, and 0 for a spot that belongs to another button.
const spansOf = (layout) => areasOf(layout, usualOf).map(({ spot, wide }, i) => (spot === i ? wide : 0));
const read = (text, columns = 5) => {
  const buttons = text.split(/\s+/).map((id) => (id === '.' ? null : { id, on: true }));
  return { columns, rows: buttons.length / columns, buttons };
};
const write = ({ buttons }) => buttons.map((button) => button?.id || '.').join(' ');
const after = (text, id, spot, columns) => {
  const layout = read(text, columns);
  const { spot: now, off } = place(layout, id, spot, usualOf);
  assert.equal(layout.buttons[now].id, id);
  return [write(layout), ...off];
};

test('a wide button takes the empty spots next to it, but never leaves its row', () => {
  assert.deepEqual(spansOf(read('W . . . a')), [3, 0, 0, 1, 1]);
  assert.deepEqual(spansOf(read('W . a . b')), [2, 0, 1, 1, 1]);
  assert.deepEqual(spansOf(read('W a . . b')), [1, 1, 1, 1, 1]);
  assert.deepEqual(spansOf(read('a b c . W . . . . .')), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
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
  assert.equal(emptySpot(read('a . . b . . . . c d'), 'W', usualOf), 5);
  assert.equal(emptySpot(read('a . . b . . c . . d'), 'W', usualOf), -1);
  assert.equal(emptySpot(read('W . . b .'), 'n', usualOf), 4);
});

test('with two columns, a wide button gets two spots and nothing falls outside', () => {
  assert.deepEqual(after('a b', 'W', 1, 2), ['W .', 'a', 'b']);
  assert.deepEqual(after('a b c d', 'W', 3, 2), ['a b W .', 'c', 'd']);
  assert.deepEqual(after('W . c d', 'W', 2, 2), ['c d W .']);
  assert.equal(emptySpot(read('a b . .', 2), 'W', usualOf), 2);
  assert.equal(emptySpot(read('a . . b', 2), 'W', usualOf), -1);
});

test('the phone gets a wide button once, and only empty spots when it is off', () => {
  const layout = read('a W . . b');
  assert.deepEqual(tilesOf(layout, usualOf), [{ id: 'a', span: 1 }, { id: 'W', span: 3 }, { id: 'b', span: 1 }]);
  layout.buttons[1].on = false;
  assert.deepEqual(tilesOf(layout, usualOf), [{ id: 'a', span: 1 }, null, null, null, { id: 'b', span: 1 }]);
});

// The same for other sizes: "a2x2" is two wide and two high. Returns the picture that the phone shows, with
// the name of each button on every spot that it covers.
const grid = (text, columns) => {
  const layout = read(text, columns);
  for (const button of layout.buttons.filter(Boolean)) {
    const [, id, wide, high] = /^(\w)(?:(\d)x(\d))?$/.exec(button.id);
    Object.assign(button, { id, ...(wide && { wide: Number(wide), high: Number(high) }) });
  }
  return layout;
};
const picture = (layout) => areasOf(layout, usualOf).map(({ spot }) => layout.buttons[spot]?.id || '.').join('').match(new RegExp(`.{${layout.columns}}`, 'g')).join(' ');
const resized = (text, columns, id, wide, high) => {
  const layout = grid(text, columns);
  const { spot, off } = resize(layout, layout.buttons.findIndex((button) => button?.id === id), { wide, high }, usualOf);
  assert.equal(layout.buttons[spot].id, id);
  return [picture(layout), ...off];
};

test('a button can be made larger, and the ones in its way go to empty spots or off the phone', () => {
  assert.deepEqual(resized('a . . b . . . . .', 3, 'a', 2, 2), ['aab aa. ...']);
  assert.deepEqual(resized('a b c d e f', 3, 'a', 2, 1), ['aac def', 'b']);
  assert.deepEqual(resized('a b c d e .', 3, 'a', 1, 2), ['abc aed']);
  assert.deepEqual(resized('a b c d', 2, 'd', 2, 2), ['dd dd', 'a', 'b', 'c']);
  assert.deepEqual(resized('a b c d', 2, 'b', 9, 9), ['bb bb', 'a', 'c', 'd'], 'never larger than the phone');
});

test('at the edge it grows to the left and up', () => {
  assert.deepEqual(resized('a . b . . .', 3, 'b', 2, 1), ['abb ...']);
  assert.deepEqual(resized('a . . . . b', 3, 'b', 1, 2), ['a.b ..b']);
});

test('it can be made smaller again, but never less than it needs', () => {
  assert.deepEqual(resized('a2x2 . b . . c', 3, 'a', 1, 1), ['a.b ..c']);
  assert.deepEqual(resized('W . . a b c', 3, 'W', 2, 1), ['WW. abc']);
  assert.deepEqual(resized('W . . a b c', 3, 'W', 1, 1), ['WW. abc'], 'this one needs two');
  const layout = grid('W . . a2x1 . c', 3);
  resize(layout, 0, { wide: 3, high: 1 }, usualOf);
  resize(layout, 3, { wide: 1, high: 1 }, usualOf);
  assert.deepEqual([layout.buttons[0], layout.buttons[3]], [{ id: 'W', on: true }, { id: 'a', on: true }], 'the usual size is not written down');
});

test('a large neighbour gives way, or moves when it would get too small', () => {
  assert.deepEqual(resized('. a1x2 b .', 2, 'b', 2, 1), ['.a bb']);
  assert.deepEqual(resized('a2x2 . . . . b', 3, 'b', 1, 2), ['aab aab']);
  assert.deepEqual(resized('a2x2 . . . . b', 3, 'b', 2, 1), ['aa. .bb'], 'the row above stays');
  assert.deepEqual(resized('W . . . b .', 3, 'b', 2, 2), ['.bb .bb', 'W'], 'one spot would be too small for it');
  assert.deepEqual(resized('W . . a . . . . .', 3, 'a', 1, 1), ['WWW a.. ...']);
});

test('large buttons trade places, and nothing gets lost', () => {
  const swap = (text, columns, id, spot) => {
    const layout = grid(text, columns);
    const { off } = place(layout, id, spot, usualOf);
    return [picture(layout), ...off];
  };
  assert.deepEqual(swap('a2x2 . b2x2 . . . . .', 4, 'a', 2), ['bbaa bbaa']);
  assert.deepEqual(swap('a2x2 . b c . . d e', 4, 'a', 2), ['bcaa deaa']);
  assert.deepEqual(swap('a2x2 . b c . . d e', 4, 'e', 0), ['bcaa deaa'], 'a small one onto a large one: the large one moves');
});

test('no change ever loses a button, covers another one, or leaves one too small', () => {
  let seed = 7;
  const pick = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  for (const [columns, rows] of [[2, 1], [2, 2], [5, 1], [4, 3], [6, 4]]) {
    const layout = { columns, rows, buttons: Array(24).fill(null) };
    'Wabcdef'.split('').forEach((id, i) => { if (columns * rows > i * 2 + 2) place(layout, id, i, usualOf); });
    for (let turn = 0; turn < 400; turn += 1) {
      const before = layout.buttons.filter(Boolean).map(({ id }) => id).sort();
      const visible = [...Array(columns * rows).keys()].filter((i) => layout.buttons[i]);
      if (!visible.length) break;
      const spot = visible[pick(visible.length)];
      const { id } = layout.buttons[spot];
      const change = pick(2) ? { wide: 1 + pick(columns), high: 1 + pick(rows) } : undefined;
      const { spot: now, off } = change ? resize(layout, spot, change, usualOf) : place(layout, id, pick(columns * rows), usualOf);
      const text = `${columns}x${rows}, turn ${turn}, ${id} ${JSON.stringify(change)}: ${picture(layout)}`;
      assert.deepEqual([...layout.buttons.filter(Boolean).map((button) => button.id), ...off].sort(), before, text);
      if (change) {
        const area = areasOf(layout, usualOf)[now];
        assert.deepEqual([area.wide, area.high], [Math.max(change.wide, id === 'W' ? 2 : 1), change.high], text);
      }
      const wide = areasOf(layout, usualOf).find((area) => layout.buttons[area.spot]?.id === 'W')?.wide;
      assert.ok(wide === undefined || wide >= 2, text);
      if (off.length) place(layout, off[0], pick(columns * rows), usualOf);
    }
  }
});

test('the phone gets a large button once, and its rows in order', () => {
  const layout = grid('a2x2 . b . . c', 3);
  assert.deepEqual(tilesOf(layout, usualOf), [{ id: 'a', span: 2, high: 2 }, { id: 'b', span: 1 }, { id: 'c', span: 1 }]);
  layout.buttons[0].on = false;
  assert.deepEqual(tilesOf(layout, usualOf), [null, null, { id: 'b', span: 1 }, null, null, { id: 'c', span: 1 }]);
});
