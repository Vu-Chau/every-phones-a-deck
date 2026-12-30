import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPower } from '../src/power.js';

// One whose clock only moves when the test says so. Nothing in it can switch the PC off.
function makeOne({ act = async (what) => `Did ${what}` } = {}) {
  const world = { looks: [], done: [], log: [], waits: new Set() };
  world.power = createPower({
    act: async (what) => { world.done.push(what); return act(what); },
    warn: (what, seconds, onNo) => { world.done.push(`notice ${what} ${seconds}`); world.no = onNo; return () => world.done.push('notice away'); },
    later: (run, ms) => { const wait = { run, ms }; world.waits.add(wait); return wait; },
    notLater: (wait) => world.waits.delete(wait),
  });
  world.pass = async () => { for (const wait of [...world.waits]) { world.waits.delete(wait); await wait.run(); } };
  world.look = () => world.looks.at(-1);
  world.power.start({ show: (look) => world.looks.push(look), log: (text) => world.log.push(text) });
  return world;
}

test('shut down and restart first say so on the PC, for ten seconds', async () => {
  for (const what of ['shut-down', 'restart']) {
    const world = makeOne();
    assert.ok(world.look().choices.opens);
    assert.equal(await world.power.choose(what), '');
    assert.deepEqual([world.done, [...world.waits][0].ms], [[`notice ${what} 10`], 10_000], 'nothing else yet');
    assert.deepEqual([world.look().state, world.look().detail, world.look().choices], ['set', 'Tap to stop', undefined]);
    assert.equal(await world.power.choose('restart'), 'It is already on its way');
    await world.pass();
    assert.deepEqual(world.done, [`notice ${what} 10`, 'notice away', what]);
    assert.equal(world.look().label, `Did ${what}`);
    await world.pass();
    assert.deepEqual([world.look().label, world.look().choices.opens], [undefined, true]);
  }
});

test('someone can stop it, on the phone and at the PC', async () => {
  const world = makeOne();
  assert.equal(await world.power.tap(), 'Choose one', 'a tap alone does nothing');
  await world.power.choose('shut-down');
  assert.equal(await world.power.tap(), 'The PC stays on');
  await world.power.choose('restart');
  world.no();
  await world.pass();
  assert.deepEqual(world.done, ['notice shut-down 10', 'notice away', 'notice restart 10', 'notice away']);
  assert.ok(world.look().choices.opens);
});

test('sleep goes at once, and anything else does nothing', async () => {
  const world = makeOne();
  assert.equal(await world.power.choose('sleep'), 'Did sleep');
  for (const wrong of ['', 'sleep-now', 'shut-down /f', 'toString']) assert.equal(await world.power.choose(wrong), 'Nothing to choose');
  assert.deepEqual(world.done, ['sleep']);
});

test('a problem is said, and the button works again', async () => {
  const world = makeOne({ act: async () => { throw new Error('Not today'); } });
  await world.power.choose('restart');
  await world.pass();
  assert.deepEqual([world.look().label, world.look().choices.opens], ['Not today', true]);
});
