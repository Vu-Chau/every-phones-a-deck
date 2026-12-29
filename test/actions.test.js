import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { ACTIONS } from '../src/actions.js';

const icons = fs.readFileSync(new URL('../public/icons.js', import.meta.url), 'utf8');

test('fifteen different buttons fill the screen, and each has an icon that exists', () => {
  assert.equal(ACTIONS.length, 15);
  assert.equal(new Set(ACTIONS.map(({ id }) => id)).size, 15);
  for (const { id, icon, run } of ACTIONS) {
    assert.match(icons, new RegExp(`^  '?${icon}'?: `, 'm'), `the icon of ${id}`);
    assert.equal(typeof run, 'function', id);
  }
});
