import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createScreen } from '../src/screen.js';

// A screen that only exists here. `keeps` says whether the keeper really gets it off.
function makeOne({ keeps = true } = {}) {
  const world = { done: [], seen: [] };
  world.screen = createScreen({
    waits: 20,
    changed: (state) => world.seen.push(state),
    act: async (what) => { world.done.push(what); world.screen.reports(what.slice('screen-'.length)); },
    keepOff(onEnd) {
      world.done.push('keep');
      world.ends = onEnd;
      if (keeps) setTimeout(() => world.screen.reports('off'), 1);
      return () => { world.done.push('stop'); onEnd(); };
    },
  });
  world.screen.reports('on');
  return world;
}

test('without the choice, the screen goes off and on as Windows does it', async () => {
  const world = makeOne();
  await world.screen.toggle(false);
  world.screen.reports('on'); // someone moved the mouse
  await world.screen.toggle(false);
  await world.screen.toggle(false);
  assert.deepEqual(world.done, ['screen-off', 'screen-off', 'screen-on']);
  assert.deepEqual(world.seen, ['on', 'off', 'on', 'off', 'on']);
});

test('a screen that stays off only comes on with the phone', async () => {
  const world = makeOne();
  await world.screen.toggle(true);
  world.screen.reports('on');
  world.screen.reports('off');
  assert.deepEqual(world.seen, ['on', 'off'], 'the phone hears nothing of a moment of light');
  await world.screen.toggle(true);
  assert.deepEqual([world.done, world.seen], [['keep', 'stop', 'screen-on'], ['on', 'off', 'on']]);
});

test('Esc turns it on too, whatever comes first: the light or the end of the script', async () => {
  for (const order of [['light', 'end'], ['end', 'light']]) {
    const world = makeOne();
    await world.screen.toggle(true);
    for (const what of order) what === 'light' ? world.screen.reports('on') : world.ends();
    assert.deepEqual(world.seen, ['on', 'off', 'on'], order.join());
    await world.screen.toggle(true);
    assert.deepEqual(world.done, ['keep', 'keep'], 'and the next tap turns it off again');
  }
});

test('when the screen does not go off, the mouse and the keyboard work again', async () => {
  const world = makeOne({ keeps: false });
  await assert.rejects(world.screen.toggle(true), /didn't go off/);
  assert.deepEqual(world.done, ['keep', 'stop']);
  await world.screen.toggle(false);
  assert.equal(world.seen.at(-1), 'off');
});

test('a tap in a moment of light still turns it on', async () => {
  const world = makeOne();
  await world.screen.toggle(true);
  world.screen.reports('on');
  await world.screen.toggle(true);
  assert.deepEqual([world.done.at(-1), world.seen.at(-1)], ['screen-on', 'on']);
});

test('the script keeps nothing that someone types, and knows the ways out', () => {
  const script = fs.readFileSync(new URL('../pc/keep-off.ahk', import.meta.url), 'utf8').replace(/(?:^| );.*/gm, '');
  assert.ok(!/File|Run|Send |InputHook|OutputDebug|Http/i.test(script.replace('#SingleInstance', '')), 'it writes and sends nothing');
  for (const needed of ['0x1B', 'ProcessExist(deckPid)', 'IsLocked()', '> 3000']) assert.ok(script.includes(needed), needed);
});
