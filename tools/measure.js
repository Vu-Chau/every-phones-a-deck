// Measures how fast and how light a version of the deck is, for the list in docs/performance.md. It starts a
// preview with data of its own, next to the deck that runs, and stops it again. Nothing is heard, because it
// only changes the volume of speakers that nobody uses. The small volume bar shows for a moment.
//   node tools/measure.js <phone-deck.exe>        this version
//   node tools/measure.js <folder>                1.3.2 or older, in JavaScript and AutoHotkey: a folder with its files
// The second word is measure-helper.exe, built from rust/src/bin/measure-helper.rs. With a third one, it also saves
// every single number there, and on what PC that was.
// Takes about two and a half minutes.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , which, helperFile, saveAs] = process.argv;
const PORT = 8485;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const now = () => performance.now();
if (!which || !helperFile) throw new Error('What should be measured? See the top of this file.');
const js = fs.statSync(which).isDirectory();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-measure-'));
const agent = new http.Agent({ keepAlive: true });
const results = {};
const say = (name, value, every) => { results[name] = { result: value, every: every?.map((one) => Number(one.toFixed(2))) }; console.log(name.padEnd(46), value); };
const spread = (all, digits = 0) => {
  const list = all.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return 'nothing came';
  const at = (share) => list[Math.min(list.length - 1, Math.floor(list.length * share))].toFixed(digits);
  return `${at(0.5)} ms in the middle, ${at(0.9)} slow, ${list.at(-1).toFixed(digits)} at worst (${list.length} of ${all.length})`;
};

// The helper: one line in, one line out.
const helper = spawn(helperFile, { stdio: ['pipe', 'pipe', 'inherit'] });
const answers = readline.createInterface({ input: helper.stdout })[Symbol.asyncIterator]();
const ask = async (line) => { helper.stdin.write(`${line}\n`); return (await answers.next()).value; };
const speakers = await ask('speakers');
if (!speakers) throw new Error('There are no speakers that nobody uses');
const levelBefore = Number(await ask('level'));

const data = path.join(work, 'data');
fs.mkdirSync(data);
const ids = ['volume', null, 'remote', 'mute', 'sound', 'music', null, null, 'weather', 'timer', 'screen', 'speakers', 'dota', 'edge', 'files'];
fs.writeFileSync(path.join(data, 'layout.json'), JSON.stringify({ columns: 5, rows: 3, buttons: ids.map((id) => id && { id, on: true }) }));
if (process.env.DECK_SETTINGS) fs.copyFileSync(process.env.DECK_SETTINGS, path.join(data, 'settings.local.json'));
const env = { ...process.env, DECK_DATA: data, DECK_TEST_SPEAKERS: speakers };

// The old scripts can only use the normal speakers. So this is a copy in which they look at the unused ones.
function oldCopy() {
  const folder = path.join(work, 'js');
  for (const name of ['src', 'pc', 'public', 'setup', 'package.json']) fs.cpSync(path.join(which, name), path.join(folder, name), { recursive: true });
  const change = (name, edit) => { const file = path.join(folder, 'pc', name); fs.writeFileSync(file, edit(fs.readFileSync(file, 'utf8'))); };
  const swap = (text) => text.replaceAll('SoundGetVolume()', 'TestLevel()').replaceAll('SoundGetMute()', 'IsMuted(TestSpeakers())')
    .replace('SoundSetVolume level', 'TestSet(level)').replace('SoundSetMute muted', 'SetMuted(TestSpeakers(), muted)').replace('SoundSetMute -1', 'SetMuted(TestSpeakers(), !IsMuted(TestSpeakers()))');
  for (const name of ['watch-pc.ahk', 'volume.ahk', 'volume-bar.ahk']) change(name, swap);
  change('volume-bar.ahk', (text) => text.replace('#SingleInstance Off', '#SingleInstance Off\n#Include audio.ahk'));
  change('audio.ahk', (text) => `${text}
TestSpeakers() {
    static found := 0
    if !found
        ComCall(5, AudioDevices(), "WStr", EnvGet("DECK_TEST_SPEAKERS"), "Ptr*", &d := 0), found := ComValue(13, d)
    return found
}
TestLevel() {
    ComCall(9, VolumeOf(TestSpeakers()), "Float*", &level := 0)
    return level * 100
}
TestSet(level) => ComCall(7, VolumeOf(TestSpeakers()), "Float", level / 100, "Ptr", 0)
`);
  return folder;
}
const [file, args, cwd] = js ? [process.execPath, ['src/start.js', '--preview'], oldCopy()] : [path.resolve(which), ['deck', '--preview'], ROOT];

function request(method, url, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: url, agent, headers: { Host: `localhost:${PORT}`, ...(body && { Origin: `http://localhost:${PORT}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }), ...headers } }, (res) => {
      const parts = [];
      res.on('data', (part) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(parts).toString() }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function begin() {
  const from = now();
  const child = spawn(file, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
  let code;
  let text = '';
  child.stdout.on('data', (chunk) => { text += chunk; code ||= /code=([0-9a-f]+)/.exec(text)?.[1]; });
  while (!(await request('GET', '/version').then(({ status }) => status === 200, () => false))) {
    if (child.exitCode !== null || now() - from > 15000) throw new Error(`It didn't start:\n${text}`);
    await wait(3);
  }
  const took = now() - from;
  while (!code) await wait(5);
  return { child, code, took };
}
const end = ({ child }) => new Promise((resolve) => { child.on('exit', () => setTimeout(resolve, 700)); child.kill(); });

const family = (pid) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `
  $all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name; $ids = @(${pid})
  do { $more = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId -and $_.Name -ne 'conhost.exe' }); foreach ($one in $more) { $ids += $one.ProcessId } } while ($more.Count)
  foreach ($i in $ids) { $p = Get-Process -Id $i -ErrorAction SilentlyContinue; if ($p) { "$i $($p.Name) $($p.PrivateMemorySize64) $($p.WorkingSet64) $($p.TotalProcessorTime.TotalMilliseconds)" } }`], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/)
  .map((line) => line.split(' ')).map(([id, name, memory, inUse, cpu]) => ({ id, name, memory: Number(memory), inUse: Number(inUse), cpu: Number(cpu.replace(',', '.')) }));

try {
  const starts = [];
  for (let i = 0; i < 5; i += 1) { const one = await begin(); starts.push(one.took); await end(one); }
  say('8 start until the page answers', spread(starts), starts);

  const deck = await begin();
  const cookie = (await request('GET', `/pair?code=${deck.code}`)).headers['set-cookie'][0].split(';')[0];
  const headers = { Cookie: cookie };
  const looks = []; // { at, look }
  http.get({ host: '127.0.0.1', port: PORT, path: '/api/events', headers: { Host: `localhost:${PORT}`, ...headers } }, (res) => {
    let rest = '';
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n\n');
      rest = lines.pop();
      for (const one of lines) if (one.startsWith('event: look')) looks.push({ at: now(), look: JSON.parse(one.slice(one.indexOf('data: ') + 6)) });
    });
    res.on('error', () => {});
  }).on('error', () => {});
  const press = (body) => request('POST', '/api/press', { headers, body: JSON.stringify(body) });
  const seen = async (from, right, most = 1500) => {
    while (now() - from < most) {
      const found = looks.find(({ at, look }) => at >= from && right(look));
      if (found) return found.at - from;
      await wait(1);
    }
    return NaN;
  };
  await wait(3000);

  const pages = [];
  const files = ['/', '/deck.css', '/tiles.css', '/shell.js', '/deck.js', '/tile.js', '/player.js', '/line.js', '/grow.js', '/timer.js', '/slider.js', '/waiting.js', '/icons.js'];
  for (let i = 0; i < 20; i += 1) {
    const from = now();
    for (const name of files) if ((await request('GET', name, { headers })).status !== 200) throw new Error(`${name} is missing`);
    await request('GET', '/api/deck', { headers });
    pages.push(now() - from);
  }
  say('9 all page files and the buttons', spread(pages, 1), pages);

  const plain = [];
  for (let i = 0; i < 50; i += 1) { const from = now(); await press({ id: 'weather' }); plain.push(now() - from); }
  say('3 tap to answer, nothing to do', spread(plain, 1), plain);

  const [answered, looked, outside] = [[], [], []];
  const level = (i) => Math.max(5, Math.min(90, levelBefore)) + (i % 2 ? 1 : 3);
  for (let i = 0; i < 24; i += 1) {
    await wait(300 + Math.random() * 400); // at any moment between two looks
    const from = now();
    const look = seen(from, (one) => one.id === 'volume' && one.level === level(i));
    await press({ id: 'volume', choice: String(level(i)) });
    answered.push(now() - from);
    looked.push(await look);
  }
  say('4 tap to a changed volume', spread(answered), answered);
  say('5 tap to the new look', spread(looked), looked);
  for (let i = 0; i < 24; i += 1) {
    await wait(300 + Math.random() * 400);
    const from = now();
    const look = seen(from, (one) => one.id === 'volume' && one.level === level(i) + 5);
    await ask(`volume ${level(i) + 5}`);
    outside.push(await look);
  }
  say('6 change on the PC to the new look', spread(outside), outside);

  // A small window with the name of Remote Desktop's program. Not while the real one is open.
  const isOpen = () => request('GET', '/api/deck', { headers }).then(({ text }) => JSON.parse(text).buttons.find((one) => one?.id === 'remote').state !== 'closed');
  if (await isOpen()) say('7 a program opens or closes', 'not measured, Remote Desktop is open');
  else {
    const fake = path.join(work, 'mstsc.exe');
    fs.copyFileSync(helperFile, fake);
    const other = spawn(fake, { stdio: ['pipe', 'pipe', 'ignore'] });
    other.stdout.resume();
    const programs = [];
    for (let i = 0; i < 12; i += 1) {
      await wait(400 + Math.random() * 700);
      const from = now();
      const look = seen(from, (one) => one.id === 'remote' && (i % 2 ? one.state === 'closed' : one.state !== 'closed'), 3000);
      other.stdin.write(i % 2 ? 'close\n' : 'open\n');
      programs.push(await look);
    }
    other.kill();
    say('7 a program opens or closes', spread(programs), programs);
  }

  await wait(4000);
  const first = family(deck.child.pid);
  const from = now();
  await wait(40000);
  const last = family(deck.child.pid);
  const seconds = (now() - from) / 1000;
  const sum = (list, key) => list.reduce((total, one) => total + one[key], 0);
  say('1 memory', `${(sum(last, 'memory') / 1048576).toFixed(1)} MB private, ${(sum(last, 'inUse') / 1048576).toFixed(1)} MB in use, ${last.length} programs`);
  say('2 processor while nothing happens', `${((sum(last, 'cpu') - sum(first, 'cpu')) / seconds / 10).toFixed(2)}% of one core`);
  await end(deck);
  if (saveAs) {
    const windows = execFileSync('powershell.exe', ['-NoProfile', '-Command', "$w = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'; \"$($w.DisplayVersion), build $($w.CurrentBuild).$($w.UBR)\""], { encoding: 'utf8', windowsHide: true }).trim();
    const about = { measured: new Date().toISOString().slice(0, 16), version: process.env.DECK_MEASURES || path.basename(which), processor: os.cpus()[0].model.trim(), memory: `${Math.round(os.totalmem() / 2 ** 30)} GB`, windows, node: process.version, unit: 'milliseconds', results };
    fs.writeFileSync(saveAs, `${JSON.stringify(about, null, 1).replace(/\[[^[\]{}]*\]/g, (list) => list.replace(/\s+/g, ' '))}\n`);
  }
} finally {
  await ask(`volume ${levelBefore}`);
  say('volume of the unused speakers put back', Number(await ask('level')) === levelBefore);
  helper.kill();
  await wait(500);
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
process.exit(0);
