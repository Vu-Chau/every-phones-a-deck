import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createTimer, momentOf, spell } from '../src/timer.js';

const MINUTE = 60_000;
const at = (hours, minutes, seconds = 0) => new Date(2030, 4, 17, hours, minutes, seconds).getTime();

// A timer with a clock that the test moves. Nothing in it can shut the PC down.
function makeOne({ name = 'one', begin = at(22, 0), startedAt = 0 } = {}) {
  const file = path.join(os.tmpdir(), `deck-timer-${process.pid}-${name}.json`);
  const world = { time: begin, looks: [], done: [], log: [], file };
  const make = () => createTimer({
    file,
    now: () => world.time,
    startedAt: () => startedAt,
    shutDown: async () => { world.done.push('shut down'); return ''; },
    announce: (when, onNo) => { world.said = when; world.no = onNo; return () => { world.said = ''; }; },
    warn: (seconds, onNo) => { world.done.push(`warned ${seconds}`); world.no = onNo; return () => world.done.push('warning away'); },
  });
  world.again = () => { world.timer = make(); world.timer.start({ show: (look) => world.looks.push(look), log: (text) => world.log.push(text) }); };
  world.goTo = async (time) => { world.time = time; await world.timer.tick(); };
  world.look = () => world.looks.at(-1);
  world.again();
  return world;
}

test('it only understands a number of minutes or a time of day', () => {
  const now = at(22, 0, 30);
  assert.equal(momentOf('in:90', now), now + 90 * MINUTE);
  assert.equal(momentOf('at:23:30', now), at(23, 30));
  assert.equal(momentOf('at:22:00', now), new Date(2030, 4, 18, 22, 0).getTime(), 'that is tomorrow');
  for (const wrong of ['', 'in:0', 'in:1441', 'in:99999', 'in:-5', 'at:24:00', 'at:7:30', 'at:12:60', 'at:23:30 /f', 'cancel']) assert.equal(momentOf(wrong, now), undefined, wrong);
  assert.deepEqual([90, 60, 5, 0.2].map((minutes) => spell(minutes * MINUTE)), ['1 h 30 min', '1 h', '5 min', '1 min']);
});

test('it counts down, warns ten seconds before, and then shuts down once', async () => {
  const world = makeOne();
  assert.deepEqual([world.look().state, world.look().timer.set, world.look().timer.choice], ['off', false, 'in:60']);
  assert.equal(world.timer.choose('in:90'), '');
  assert.deepEqual([world.look().state, world.look().detail, world.look().timer.choice], ['set', 'in 1 h 30 min', 'at:23:30']);
  assert.match(world.look().label, /^Off at (23:30|11:30\s?pm)$/i);
  assert.match(world.said, /^at (23:30|11:30\s?pm)$/i, 'the PC says so right away');
  await world.goTo(at(23, 28, 30));
  assert.deepEqual([world.look().detail, world.done], ['in 2 min', []]);
  await world.goTo(at(23, 29, 49));
  assert.deepEqual(world.done, [], 'not yet');
  await world.goTo(at(23, 29, 51));
  await world.goTo(at(23, 29, 56));
  assert.deepEqual([world.done, world.said], [['warned 9'], '']);
  await world.goTo(at(23, 30));
  assert.deepEqual(world.done, ['warned 9', 'warning away', 'shut down']);
  assert.deepEqual([world.look().state, world.look().timer.choice], ['off', 'in:90'], 'it begins with the last choice');
  fs.rmSync(world.file);
});

test('someone can change it or stop it, on the phone and at the PC', async () => {
  const world = makeOne({ name: 'two' });
  assert.equal(world.timer.choose('at:23:00'), '');
  assert.equal(world.timer.choose('nonsense'), 'Choose a time');
  assert.equal(world.look().timer.choice, 'at:23:00', 'and it still shuts down');
  world.timer.choose('at:22:10');
  assert.match(world.said, /10/);
  world.no();
  assert.equal(world.look().state, 'off', 'also right after it was set');
  world.timer.choose('at:07:45');
  assert.match(world.said, /^tomorrow at 0?7:45/);
  world.timer.choose('cancel');
  assert.equal(world.look().state, 'off');
  world.said = '';
  world.time = at(22, 0, 52);
  world.timer.choose('at:22:01');
  assert.equal(world.said, '', 'the warning comes at once');
  world.time = at(22, 0);
  world.timer.choose('in:5');
  await world.goTo(at(22, 4, 52));
  world.no();
  assert.deepEqual([world.look().state, world.done], ['off', ['warned 8', 'warning away']]);
  assert.match(world.log.at(-1), /someone at the PC said no/);
  fs.rmSync(world.file);
});

test('it never surprises anyone after the PC slept, was off, or started again', async () => {
  const world = makeOne({ name: 'three' });
  world.timer.choose('at:23:00');
  await world.goTo(at(23, 5));
  assert.deepEqual([world.look().state, world.done], ['off', []], 'asleep at that time');
  world.timer.choose('at:23:30');
  world.time += 20_000;
  world.again();
  assert.equal(world.look().timer.choice, 'at:23:30', 'a new version of the deck goes on');
  world.time += 4 * MINUTE;
  world.again();
  assert.equal(world.look().state, 'off', 'the PC was off');
  assert.deepEqual(world.done, []);
  fs.rmSync(world.file);
  const restarted = makeOne({ name: 'four', startedAt: at(22, 1) });
  restarted.timer.choose('at:23:00');
  restarted.time = at(22, 2);
  restarted.again();
  assert.equal(restarted.look().state, 'off', 'the PC started again');
  fs.rmSync(restarted.file);
});
