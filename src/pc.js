import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { AHK, ROOT } from './config.js';

const run = promisify(execFile);
const script = (name) => path.join(ROOT, 'pc', name);

export const pressKey = (key) => run(AHK, [script('press-key.ahk'), key], { windowsHide: true, timeout: 5000 });

const waiters = new Set();
let microphones; // 'on', 'muted' or 'none', once known

export function watchMicrophones(onChange) {
  const child = spawn(AHK, [script('watch-microphones.ahk'), String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (text) => {
    microphones = text.replace(/\uFEFF/g, '').trim().split(/\s+/).at(-1);
    onChange(microphones);
    for (const wake of waiters) wake();
  });
  child.on('error', () => onChange(undefined));
  child.on('exit', () => { microphones = undefined; onChange(undefined); });
}

// Uses the shortcut the keyboard already has, then waits until the microphones really changed.
export async function toggleMicrophones() {
  if (microphones === 'none') return 'No microphone found';
  const changed = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiters.delete(done); reject(new Error('the microphones did not change')); }, 3000);
    const done = () => { clearTimeout(timer); waiters.delete(done); resolve(); };
    waiters.add(done);
  });
  changed.catch(() => {});
  await pressKey('F16');
  await changed;
  return microphones === 'muted' ? 'All muted' : 'All on';
}
