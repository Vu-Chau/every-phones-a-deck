import { spawn } from 'node:child_process';
import path from 'node:path';
import { AHK, ROOT } from './config.js';

const KINDS = [ // how a picture file of each kind begins
  ['image/jpeg', 'ffd8ff'], ['image/png', '89504e470d0a1a0a'], ['image/gif', '474946383'], ['image/webp', '52494646'], ['image/bmp', '424d'],
];

// Turns the lines of pc/watch-music.ahk into how the player on the phone looks.
// While nothing plays, `program` is the player it offers: to start it, or to choose a song in it.
export function createMusic({ show, program, start = startWatcher, clock = Date.now }) {
  let song = {};
  let picture;
  let time; // { position, length, rate, at }, where it was at a moment of this PC's clock
  let number = 0; // a new one for each picture, so that the phone asks for it
  let watcher;
  let programIs; // 'open', 'closed' or 'missing', once known

  const isClosed = () => !song.state && programIs === 'closed';
  const needsSong = () => !song.state && programIs === 'open';
  function tell() {
    if (isClosed()) return show({ state: 'closed', program });
    if (needsSong()) return show({ program });
    const look = { ...song, cover: picture && number };
    const { position, length, rate, at } = time || {};
    // The position is worked out anew each time someone reads it, because a phone can ask for it later.
    if (time) Object.defineProperty(look, 'position', { enumerable: true, get: () => Math.min(length, position + (song.state === 'playing' ? ((clock() - at) / 1000) * rate : 0)) });
    return show(time ? Object.assign(look, { length, rate }) : look);
  }
  function read(line) {
    const [what, ...rest] = line.replace(/\r$/, '').split('\t');
    if (what === 'now') {
      const [state, title, artist] = rest;
      if (title !== song.label || artist !== song.artist) time = undefined;
      song = state === 'none' ? {} : { state, label: title, artist };
      if (state === 'none') picture = undefined;
      tell();
    }
    if (what === 'time') {
      const [position, length, rate] = rest.map(Number);
      time = length > 0 ? { position, length, rate, at: clock() } : undefined;
      tell();
    }
    if (what === 'cover') {
      const data = Buffer.from(rest[0] || '', 'base64');
      const type = KINDS.find(([, begin]) => data.toString('hex', 0, 8).startsWith(begin))?.[0];
      picture = type && { type, data };
      number += 1;
      tell();
    }
  }
  function forget() {
    song = {};
    picture = undefined;
    time = undefined;
    tell();
  }

  return {
    read,
    picture: () => picture,
    isClosed,
    needsSong,
    follows(state) {
      programIs = state;
      tell();
    },
    // Only looks while the player is on the phone.
    follow(wanted) {
      if (Boolean(watcher) === wanted) return;
      const old = watcher;
      watcher = wanted ? start(read, () => { watcher = undefined; forget(); }) : undefined;
      if (wanted) return;
      old();
      forget();
    },
  };
}

// Starts the small watcher. Returns a function that stops it.
function startWatcher(onLine, onEnd) {
  const child = spawn(AHK, [path.join(ROOT, 'pc', 'watch-music.ahk'), String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let stopped = false;
  let rest = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (text) => {
    if (stopped) return;
    const lines = (rest + text.replace(/\uFEFF/g, '')).split('\n');
    rest = lines.pop();
    for (const line of lines) onLine(line);
  });
  const ended = () => { if (!stopped) onEnd(); stopped = true; };
  child.on('error', ended);
  child.on('exit', ended);
  return () => {
    stopped = true;
    child.kill();
  };
}
