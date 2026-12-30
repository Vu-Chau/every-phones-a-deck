import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { COLOURS } from '../src/actions.js';
import { BAR_COLOURS, createVolumeBar } from '../src/volume-bar.js';

const read = (lines) => lines.splice(0).map((line) => line.trimEnd().split(' ').map((part, i) => (i && part !== '-' && !line.startsWith('colour') ? Buffer.from(part, 'base64').toString() : part)));

test('the volume bar on the PC gets the song, and each cover only once', () => {
  const lines = [];
  let started = 0;
  let stop;
  const bar = createVolumeBar({ start: (onEnd) => { started += 1; stop = onEnd; return (line) => lines.push(line); } });
  const song = { state: 'playing', label: 'Đường về\tnhà\n& more', artist: '' };
  const cover = { data: Buffer.from('first') };

  bar.show(song, cover);
  assert.ok(lines.every((line) => line.indexOf('\n') === line.length - 1)); // a name can't add lines of its own
  assert.deepEqual(read(lines), [['colour', '1d2a33', 'f1e7d0'], ['song', song.label, '-'], ['show'], ['cover', 'first']]);
  bar.show(song, cover);
  assert.deepEqual(read(lines), [['song', song.label, '-'], ['show']]);
  bar.show({ state: 'playing', label: 'Next' }, undefined); // its cover comes later
  assert.deepEqual(read(lines), [['song', 'Next', '-'], ['cover', '-'], ['show']]);
  bar.show({}, cover); // nothing plays
  assert.deepEqual(read(lines), [['song', '-', '-'], ['show']]);
  bar.show({}, undefined, 'amber');
  bar.show({}, undefined, 'amber');
  bar.show({}, undefined, 'gone'); // a colour that no longer exists
  assert.deepEqual(read(lines).filter(([what]) => what === 'colour'), [['colour', 'f0b53c', '1f1a10'], ['colour', '1d2a33', 'f1e7d0']]);
  assert.equal(started, 1);

  stop();
  bar.show(song, cover);
  assert.deepEqual([started, read(lines).at(-1)], [2, ['cover', 'first']]); // a new window has no picture yet
});

test('the volume bar has the colours of the buttons', () => {
  const css = fs.readFileSync(new URL('../public/tiles.css', import.meta.url), 'utf8');
  const { dark, ...others } = BAR_COLOURS;
  assert.deepEqual(Object.keys(others).sort(), COLOURS.map(({ id }) => id).sort());
  for (const [id, colour] of [['slate', dark], ...Object.entries(others)]) assert.ok(css.includes(`--${id}: #${colour};`), id);
});
