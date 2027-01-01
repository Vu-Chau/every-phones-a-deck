import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { AHK, MICROPHONES, ROOT } from './config.js';
import { createScreen } from './screen.js';

const run = promisify(execFile);
const script = (name) => path.join(ROOT, 'pc', name);

const now = new Map(); // 'mics', 'default', 'sound', 'volume', 'speakers', 'screen', 'unikey' or a program -> its state, once known
const followers = new Map(); // the same names -> lists of functions to call on each change
const waiters = new Set();
let watching = false;

function changed(what, state) {
  now.set(what, state);
  for (const follower of followers.get(what) || []) follower(state);
  for (const waiter of [...waiters]) waiter(what);
}

const heard = (what, state) => (what === 'screen' ? screen.reports(state) : changed(what, state));

// One small watcher on the PC reports them all, as lines like "mics muted" or "screen off": a name, a
// space, and how it is now.
function startWatching() {
  if (watching) return;
  watching = true;
  const child = spawn(AHK, [script('watch-pc.ahk'), String(process.pid), ...MICROPHONES.map(({ match }) => match)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let rest = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (text) => {
    const lines = (rest + text.replace(/\uFEFF/g, '')).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      const [, what, state] = /^(\S+) (.*?)\r?$/.exec(line) || [];
      if (what) heard(what, state);
    }
  });
  const lost = () => { for (const what of now.keys()) heard(what, undefined); };
  child.on('error', lost);
  child.on('exit', lost);
}

export function watch(what, onChange) {
  followers.set(what, [...(followers.get(what) || []), onChange]);
  startWatching();
}

const actWithin = (timeout, name, ...args) => run(AHK, [script(name), ...args], { windowsHide: true, timeout });
const act = (...what) => actWithin(10000, ...what);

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
  await actAndWait('mics', 'do.ahk', 'mics');
  return '';
}

// Keeps the PC's screen off. Returns a function that stops that, and calls `onEnd` when it has ended.
function keepScreenOff(onEnd) {
  const child = spawn(AHK, [script('keep-off.ahk'), String(process.pid)], { windowsHide: true, stdio: 'ignore' });
  child.on('error', onEnd);
  child.on('exit', onEnd);
  return () => child.kill();
}
const screen = createScreen({ changed: (state) => changed('screen', state), act: (what) => act('do.ahk', what), keepOff: keepScreenOff });
// `stays` is for a screen that only the deck and Esc may turn on again.
export async function toggleScreen(stays) {
  await screen.toggle(stays);
  return '';
}

// Some exit codes of the scripts aren't mistakes but something to say on the button. `says` holds the
// words: 3 = what it needs isn't there, 4 = it is starting, or for the small actions: Windows doesn't allow it.
async function orSay(work, says) {
  try {
    await work;
    return '';
  } catch (error) {
    if (says[error.code]) return says[error.code];
    throw error;
  }
}

const SONG_IS_GONE = 'This song is gone';
export const goTo = (program, says) => orSay(act('open.ahk', program), says);
export const start = (program, says) => orSay(act('open.ahk', program, 'start'), says);
// Plays a song in the app of YouTube Music, or a list when there is no song. It takes a while, because it also
// looks whether the right song plays.
export const playSong = (program, { id, list, title }, says) => orSay(actWithin(25000, 'open.ahk', program, 'play', id || '-', list || '-', title || '-'), { 4: SONG_IS_GONE, ...says });
export const NO_SPEAKERS = 'No speakers';
export const setVolume = (level) => orSay(act('do.ahk', 'volume', String(level)), { 3: NO_SPEAKERS });
export const simple = (name, whenNotThere, whenNotAllowed) => orSay(act('do.ahk', name), { 3: whenNotThere, 4: whenNotAllowed });

const PAGE_TAKES_MS = 20000; // the script itself gives up after about 11 seconds
// What the window of YouTube Music says, as lines of words, or undefined when it doesn't have that.
async function readApp(...what) {
  try {
    const { stdout } = await actWithin(PAGE_TAKES_MS, 'queue.ahk', ...what);
    return stdout.replace(/\uFEFF/g, '').split('\n').map((line) => line.replace(/\r$/, '').split('\t'));
  } catch (error) {
    if (error.code === 3) return undefined;
    throw error;
  }
}
// What it plays next, as { from, songs }, or undefined when `title` doesn't play there.
const songsIn = (lines) => lines.filter(([what]) => what === 'song').map(([, title, artist]) => ({ title, artist }));
export async function readQueue(title) {
  const lines = await readApp('list', title);
  return lines && { from: lines[0][1], songs: songsIn(lines) };
}
// The names of the playlists in its menu.
export const readPlaylists = async () => ((await readApp('playlists')) || []).filter(([what]) => what === 'list').map(([, name]) => name);
export const playInQueue = (title, number, wanted) => orSay(act('queue.ahk', 'play', title, String(number), wanted), { 3: 'The list is gone', 4: SONG_IS_GONE });
// The songs of one of them. For that, the app opens its page.
export const readPlaylist = async (number, name) => songsIn((await readApp('songs', String(number), name)) || []);
export const playInPlaylist = (number, name, song, title) => orSay(actWithin(PAGE_TAKES_MS, 'queue.ahk', 'start', String(number), name, String(song), title), { 3: 'This playlist is gone', 4: SONG_IS_GONE });

const POWER = { 'shut-down': 'Shutting down', restart: 'Restarting', sleep: 'Going to sleep' };
export async function power(what) {
  return (await simple(what, "This PC can't sleep", "Windows doesn't allow it")) || POWER[what];
}

// Says something on the PC's screen: that it goes in so many seconds, or `when` it shuts down later.
// `onNo` is called when someone there stops it. Returns a function that takes the notice away.
function notice(what, seconds, onNo, ...when) {
  const child = spawn(AHK, [script('notice.ahk'), what, String(seconds), ...when], { stdio: 'ignore' });
  child.on('error', () => {});
  child.on('exit', (code) => { if (code === 5) onNo(); });
  return () => child.kill();
}
export const warn = (what, seconds, onNo) => notice(what, seconds, onNo);
export const announce = (when, onNo) => notice('later', 10, onNo, when);

export const useSpeakers = (id) => orSay(actAndWait('speakers', 'switch-speakers.ahk', id), { 3: "They aren't connected" });

export async function switchMicrophone() {
  if (MICROPHONES.length < 2) return 'Not set up, see the guide';
  return orSay(actAndWait('default', 'switch-microphone.ahk', ...MICROPHONES.map(({ match }) => match)), { 3: "The other one isn't connected" });
}
