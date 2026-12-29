import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { AHK, ROOT } from '../src/config.js';

// Runs the real startup app in a folder of its own, with tiny stand-ins for the deck.
const GOOD = `import http from 'node:http';
http.createServer((req, res) => {
  if (req.url === '/crash') process.exit(1);
  res.end(req.url === '/pid' ? String(process.pid) : process.env.DECK_VERSION);
}).listen(Number(process.env.DECK_PORT), '127.0.0.1');`;
const BROKEN = 'process.exit(1);';

function setUp(port, versions) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-app-'));
  for (const [name, code] of Object.entries(versions)) {
    fs.mkdirSync(path.join(home, 'releases', name, 'src'), { recursive: true });
    fs.writeFileSync(path.join(home, 'releases', name, 'package.json'), '{"type":"module"}');
    fs.writeFileSync(path.join(home, 'releases', name, 'src', 'start.js'), code);
  }
  fs.copyFileSync(path.join(ROOT, 'tools', 'phone-deck.ahk'), path.join(home, 'phone-deck.ahk'));
  fs.mkdirSync(path.join(home, 'data'));
  fs.writeFileSync(path.join(home, 'data', 'node.txt'), process.execPath);
  const release = (name) => fs.writeFileSync(path.join(home, 'current.txt'), name);
  const read = (name) => { try { return fs.readFileSync(path.join(home, name), 'utf8'); } catch { return ''; } };
  const ask = (url) => fetch(`http://127.0.0.1:${port}${url}`).then((res) => res.text(), () => '');
  const until = async (check, limit = 15000) => {
    const end = Date.now() + limit;
    while (Date.now() < end) {
      if (await check()) return true;
      await sleep(150);
    }
    return false;
  };
  const start = () => {
    const app = spawn(AHK, ['/ErrorStdOut', path.join(home, 'phone-deck.ahk')], { env: { ...process.env, DECK_PORT: String(port), DECK_QUIET: '1' }, stdio: 'ignore' });
    return async () => {
      const deck = Number(await ask('/pid'));
      app.kill();
      if (deck) try { process.kill(deck); } catch { /* already gone */ }
      await sleep(300);
      fs.rmSync(home, { recursive: true, force: true });
    };
  };
  return { release, read, ask, until, start };
}

describe('the startup app', { concurrency: true, skip: !fs.existsSync(AHK) }, () => {
  test('starts the deck, takes a new release, and starts it again after a crash', async () => {
    const app = setUp(8491, { one: GOOD, two: GOOD });
    app.release('one');
    const end = app.start();
    try {
      assert.ok(await app.until(async () => (await app.ask('/version')) === 'one'), 'the first version runs');
      assert.ok(await app.until(() => app.read('good.txt') === 'one'), 'it is remembered as good');
      app.release('two');
      assert.ok(await app.until(async () => (await app.ask('/version')) === 'two'), 'the new release runs');
      const before = await app.ask('/pid');
      await app.ask('/crash');
      assert.ok(await app.until(async () => { const now = await app.ask('/pid'); return now && now !== before; }), 'it is back after a crash');
      assert.equal(await app.ask('/version'), 'two');
    } finally { await end(); }
  });

  test('goes back to the last good version when a release does not start', async () => {
    const app = setUp(8492, { one: GOOD, broken: BROKEN, three: GOOD });
    app.release('one');
    const end = app.start();
    try {
      assert.ok(await app.until(() => app.read('good.txt') === 'one'));
      app.release('broken');
      assert.ok(await app.until(async () => app.read('current.txt') === 'one' && (await app.ask('/version')) === 'one'), 'the old version is back');
      app.release('three');
      assert.ok(await app.until(async () => (await app.ask('/version')) === 'three'), 'the next good release still arrives');
    } finally { await end(); }
  });

  test('waits for a release when the very first version is broken', async () => {
    const app = setUp(8493, { broken: BROKEN, two: GOOD });
    app.release('broken');
    const end = app.start();
    try {
      await sleep(6000);
      app.release('two');
      assert.ok(await app.until(async () => (await app.ask('/version')) === 'two'));
    } finally { await end(); }
  });
});
