import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { AHK, ROOT } from './config.js';

const run = promisify(execFile);
const script = (name) => path.join(ROOT, 'pc', name);

const now = new Map(); // 'mics' or 'screen' -> its state, once known
const followers = new Map(); // the same names -> functions to call on each change
const waiters = new Set();
let watching = false;

function changed(what, state) {
  now.set(what, state);
  followers.get(what)?.(state);
  for (const waiter of [...waiters]) waiter(what);
}

// One small watcher on the PC reports both, as lines like "mics muted" or "screen off".
function startWatching() {
  if (watching) return;
  watching = true;
  const child = spawn(AHK, [script('watch-pc.ahk'), String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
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

// Presses a shortcut the keyboard already has, then waits until the PC really changed.
async function pressAndWait(key, what) {
  let waiter;
  let timer;
  const done = new Promise((resolve, reject) => {
    waiter = (name) => { if (name === what) resolve(); };
    waiters.add(waiter);
    timer = setTimeout(() => reject(new Error(`${key} changed nothing`)), 5000);
  });
  done.catch(() => {});
  try {
    await run(AHK, [script('press-key.ahk'), key], { windowsHide: true, timeout: 5000 });
    await done;
  } finally {
    clearTimeout(timer);
    waiters.delete(waiter);
  }
  return now.get(what);
}

export async function toggleMicrophones() {
  if (now.get('mics') === 'none') return 'No microphone found';
  return (await pressAndWait('F16', 'mics')) === 'muted' ? 'All muted' : 'All on';
}

export async function toggleScreen() {
  return (await pressAndWait('F15', 'screen')) === 'off' ? 'Turned off' : 'Turned on';
}
