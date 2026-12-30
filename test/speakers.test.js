import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createSpeakers, namesOf } from '../src/speakers.js';

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'phone-deck-')), 'speakers.json');
const HEADSET = ['{id-headset}', 'Speakers (Quiet Headset)'];
const DESK = ['{id-desk}', 'Speakers (2- Desk Boxes)'];
const TV = ['{id-tv}', 'TV 55 (NVIDIA High Definition Audio)'];
const line = (now, ...connected) => [now[0], ...connected.flat()].join('\t');
const start = () => {
  const used = [];
  return { used, speakers: createSpeakers({ file, use: async (id) => { used.push(id); return ''; } }) };
};

test('names are short, and never the same for two', () => {
  assert.deepEqual(namesOf(['Speakers (Desk Boxes)', 'TV 55 (NVIDIA High Definition Audio)', 'Speakers (Realtek(R) Audio)', 'Something else']),
    ['Desk Boxes', 'TV 55', 'Speakers', 'Something else']);
  assert.deepEqual(namesOf(['TV 55 (NVIDIA High Definition Audio)', 'TV 55 (AMD High Definition Audio Device)']),
    ['TV 55 (NVIDIA High Definition Audio)', 'TV 55 (AMD High Definition Audio Device)']);
});

test('a tap goes to the speakers used before, also after a restart', async () => {
  const { used, speakers } = start();
  assert.deepEqual(speakers.read(undefined), {}, 'nothing known yet');
  speakers.read(line(HEADSET, HEADSET, DESK, TV));
  assert.equal(await speakers.back(), 'Tap the triangle to choose', 'three, and none used before');
  speakers.read(line(TV, HEADSET, DESK, TV));
  speakers.read(line(DESK, HEADSET, DESK, TV));
  assert.equal(await speakers.back(), '');
  assert.deepEqual(used, [TV[0]]);

  const later = start();
  later.speakers.read(line(DESK, HEADSET, DESK, TV));
  await later.speakers.back();
  later.speakers.read(line(DESK, HEADSET, DESK)); // the TV is off now
  await later.speakers.back();
  assert.deepEqual(later.used, [TV[0], HEADSET[0]]);
});

test('with two there is no need to choose first, and with one there is nothing to change', async () => {
  fs.rmSync(file);
  const { used, speakers } = start();
  speakers.read(line(DESK, DESK, TV));
  assert.equal(await speakers.back(), '');
  assert.deepEqual(used, [TV[0]]);
  speakers.read(line(DESK, DESK));
  assert.equal(await speakers.back(), 'No other speakers');
  assert.deepEqual(speakers.read(''), { state: 'off', label: 'No speakers' });
});

test('the phone gets names and short keys, and only a key from the list works', async () => {
  const { used, speakers } = start();
  const { label, choices } = speakers.read(line(DESK, HEADSET, DESK, TV));
  assert.equal(label, 'Desk Boxes');
  assert.deepEqual(choices.list.map((one) => one.label), ['Quiet Headset', 'Desk Boxes', 'TV 55']);
  assert.equal(choices.list.find(({ id }) => id === choices.now).label, 'Desk Boxes');
  assert.ok(!JSON.stringify(choices).includes('{id-'), "Windows' own ids stay on the PC");
  assert.equal(await speakers.choose(choices.list[2].id), '');
  assert.equal(await speakers.choose(choices.now), '', 'the ones in use: nothing to do');
  assert.equal(await speakers.choose(TV[0]), "They aren't connected");
  assert.equal(await speakers.choose('anything'), "They aren't connected");
  assert.deepEqual(used, [TV[0]]);
});
