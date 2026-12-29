import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { AHK, ROOT } from '../src/config.js';

// Everything here runs in practice mode: the scripts write down what they would change and
// never touch a real microphone.
const script = (name) => path.join(ROOT, 'pc', name);
function practice(situation) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-mic-'));
  return {
    marker: path.join(folder, 'hidden-microphone.txt'),
    log: () => { try { return fs.readFileSync(path.join(folder, 'log.txt'), 'utf8').trim().split(/\r?\n/); } catch { return []; } },
    env: { ...process.env, DECK_PRACTICE: folder, DECK_PRACTICE_CASE: situation },
  };
}
const run = (name, args, env) => new Promise((resolve) => {
  execFile(AHK, [script(name), ...args], { env, timeout: 15000 }, (error, stdout) => resolve({ code: error?.code ?? 0, word: stdout.trim() }));
});
async function until(check, limit) {
  const end = Date.now() + limit;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(50);
  }
  return false;
}

describe('moving a Claude call', { concurrency: true, skip: !fs.existsSync(AHK) }, () => {
  test('hides the old microphone, shows it again, then sets the default once more', async () => {
    const p = practice('moved');
    assert.equal((await run('move-claude.ahk', ['new', 'old'], p.env)).word, 'moved');
    const defaults = Array(3).fill('default practice-new');
    assert.deepEqual(p.log(), ['hide practice-old', 'show practice-old', ...defaults]);
    assert.ok(!fs.existsSync(p.marker));
  });

  test('shows the old microphone again when the call does not move', async () => {
    const p = practice('stayed');
    assert.equal((await run('move-claude.ahk', ['new', 'old'], p.env)).word, 'stayed');
    assert.deepEqual(p.log().slice(0, 2), ['hide practice-old', 'show practice-old']);
    assert.ok(!fs.existsSync(p.marker));
  });

  for (const situation of ['idle', 'shared']) {
    test(`hides nothing when the old microphone is ${situation}`, async () => {
      const p = practice(situation);
      assert.equal((await run('move-claude.ahk', ['new', 'old'], p.env)).word, situation);
      assert.deepEqual(p.log(), []);
    });
  }

  test('the old microphone comes back even when the script is killed halfway', async () => {
    const p = practice('stayed');
    const child = spawn(AHK, [script('move-claude.ahk'), 'new', 'old'], { env: p.env });
    assert.ok(await until(() => p.log().length === 1, 5000), 'it was hidden');
    child.kill('SIGKILL');
    await sleep(300);
    assert.deepEqual(p.log(), ['hide practice-old']);
    assert.ok(await until(() => !fs.existsSync(p.marker), 9000), 'it came back');
    assert.deepEqual(p.log(), ['hide practice-old', 'show practice-old']);
  });

  test('the start of the deck brings back one that was left hidden', async () => {
    const p = practice('idle');
    fs.writeFileSync(p.marker, 'practice-old');
    assert.equal((await run('show-microphone.ahk', [], p.env)).code, 0);
    assert.deepEqual(p.log(), ['show practice-old']);
    assert.ok(!fs.existsSync(p.marker));
  });
});
