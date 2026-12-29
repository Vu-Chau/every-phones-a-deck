import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { AHK, localSettings, MICROPHONES, ROOT } from './config.js';

const run = promisify(execFile);
const script = (name) => path.join(ROOT, 'pc', name);

const now = new Map(); // 'mics', 'default' or 'screen' -> its state, once known
const followers = new Map(); // the same names -> functions to call on each change
const waiters = new Set();
let watching = false;

function changed(what, state) {
  now.set(what, state);
  followers.get(what)?.(state);
  for (const waiter of [...waiters]) waiter(what);
}

// One small watcher on the PC reports them all, as lines like "mics muted" or "screen off".
function startWatching() {
  if (watching) return;
  watching = true;
  const child = spawn(AHK, [script('watch-pc.ahk'), String(process.pid), ...MICROPHONES.map(({ match }) => match)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let rest = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (text) => {
    const lines = (rest + text.replace(/\uFEFF/g, '')).split('\n');
    rest = lines.pop();
    for (const line of lines) changed(...line.trim().split(' '));
  });
  const lost = () => { for (const what of now.keys()) changed(what, undefined); };
  child.on('error', lost);
  child.on('exit', lost);
}

export function watch(what, onChange) {
  followers.set(what, onChange);
  startWatching();
}

const act = (name, ...args) => run(AHK, [script(name), ...args], { windowsHide: true, timeout: 10000 });

// Runs one of the scripts, then waits until the PC really changed.
async function actAndWait(what, name, ...args) {
  let waiter;
  let timer;
  const done = new Promise((resolve, reject) => {
    waiter = (changedName) => { if (changedName === what) resolve(); };
    waiters.add(waiter);
    timer = setTimeout(() => reject(new Error(`${name} changed nothing`)), 5000);
  });
  done.catch(() => {});
  try {
    await act(name, ...args);
    await done;
  } finally {
    clearTimeout(timer);
    waiters.delete(waiter);
  }
  return now.get(what);
}

export async function toggleMicrophones() {
  if (now.get('mics') === 'none') return 'No microphone found';
  return (await actAndWait('mics', 'press-key.ahk', 'F16')) === 'muted' ? 'All muted' : 'All on';
}

export async function toggleScreen() {
  return (await actAndWait('screen', 'press-key.ahk', 'F15')) === 'off' ? 'Turned off' : 'Turned on';
}

const NOT_THERE = 3; // exit code of the scripts when what they need isn't there

export async function switchMicrophone() {
  try {
    const number = await actAndWait('default', 'switch-microphone.ahk', ...MICROPHONES.map(({ match }) => match));
    const using = `Now using: ${MICROPHONES[number - 1]?.name.toLowerCase()}`;
    return localSettings().moveClaudeCall ? await moveClaudeCall(Number(number), using) : using;
  } catch (error) {
    if (error.code === NOT_THERE) return "The other one isn't connected";
    throw error;
  }
}

const CALL_MESSAGES = {
  idle: '',
  moved: 'Your call moved too',
  stayed: 'Your call kept the old mic',
  shared: 'Another program uses the old mic',
  ended: 'Your call lost its mic',
};

// A Claude call keeps the microphone it started with, so this tries to move a running one.
async function moveClaudeCall(number, using) {
  const matches = MICROPHONES.map(({ match }) => match);
  const target = matches.splice(number - 1, 1);
  try {
    const { stdout } = await act('move-claude.ahk', ...target, ...matches);
    const result = stdout.replace(/\uFEFF/g, '').trim();
    console.log(`Claude call: ${result}`);
    if (result !== 'idle') setTimeout(() => logWhoRecords().catch(() => {}), 8000).unref();
    if (!(result in CALL_MESSAGES)) throw new Error(`the old microphone is ${result}`);
    return CALL_MESSAGES[result] || using;
  } finally {
    await showMicrophoneAgain();
  }
}

// Brings back a microphone that was left hidden. Also runs each time the deck starts.
export async function showMicrophoneAgain() {
  await act('show-microphone.ahk').catch(() => console.error('A microphone is still hidden. Turn it on in the Windows sound settings.'));
}

async function logWhoRecords() {
  const { stdout } = await act('who-records.ahk', ...MICROPHONES.map(({ match }) => match));
  const lines = stdout.replace(/\uFEFF/g, '').split('\n').map((line) => line.trim().split(' ')).filter(([, program]) => program);
  console.log(`Recording 8 s later: ${lines.map(([n, program]) => `${program} from ${MICROPHONES[n - 1].name}`).join(', ') || 'nobody'}`);
}

export async function goToDota() {
  try {
    await act('go-to-dota.ahk');
    return 'In front now';
  } catch (error) {
    if (error.code === NOT_THERE) return "Dota 2 isn't open";
    throw error;
  }
}

export async function newClaudeChat() {
  await act('new-claude-chat.ahk');
  return 'Opened on the PC';
}
