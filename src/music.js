import { spawn } from 'node:child_process';
import path from 'node:path';
import { AHK, ROOT } from './config.js';

const KINDS = [ // how a picture file of each kind begins
  ['image/jpeg', 'ffd8ff'], ['image/png', '89504e470d0a1a0a'], ['image/gif', '474946383'], ['image/webp', '52494646'], ['image/bmp', '424d'],
];

// Turns the lines of pc/watch-music.ahk into how the player on the phone looks.
// While nothing plays, it offers what `program` can play: the songs in `recent`, and the liked ones.
export function createMusic({ show, program, recent, start = startWatcher, clock = Date.now }) {
  let song = {};
  let picture;
  let time; // { position, length, rate, at }, where it was at a moment of this PC's clock
  let number = 0; // a new one for each picture, so that the phone asks for it
  let watcher;
  let offersLiked = true;
  let programIs; // 'open', 'closed' or 'missing', once known

  let link; // { id, list }, where the song is in YouTube Music, once known

  const canChoose = () => !song.state && ['open', 'closed'].includes(programIs);
  function choices() {
    const songs = [
      ...(offersLiked ? [{ id: 'liked', label: 'Liked songs', icon: 'heart' }] : []),
      ...recent.list().map(({ id, title, artist, cover }) => ({ id, label: title, detail: artist, cover: Boolean(cover) })),
    ];
    // An open program is no choice worth its space, unless there is nothing else.
    if (programIs === 'open' && songs.length) return songs;
    return [...songs, { id: 'open', label: `${programIs === 'closed' ? 'Open' : 'Go to'} ${program}`, icon: 'music' }];
  }
  const remember = () => link && song.state && recent.add({ ...link, title: song.label, artist: song.artist, picture });
  function tell() {
    if (canChoose()) return show({ songs: choices(), ...(programIs === 'closed' ? { state: 'closed' } : { playlists: true }) });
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
      if (title !== song.label || artist !== song.artist) [time, link] = [];
      song = state === 'none' ? {} : { state, label: title, artist };
      if (state === 'none') picture = undefined;
      tell();
    }
    if (what === 'time') {
      const [position, length, rate] = rest.map(Number);
      time = length > 0 ? { position, length, rate, at: clock() } : undefined;
      tell();
    }
    if (what === 'link') {
      link = { id: rest[0], list: rest[1] };
      remember();
    }
    if (what === 'cover') {
      const data = Buffer.from(rest[0] || '', 'base64');
      const type = KINDS.find(([, begin]) => data.toString('hex', 0, 8).startsWith(begin))?.[0];
      picture = type && { type, data };
      number += 1;
      remember();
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
    canChoose,
    tell,
    now: () => song,
    // Whether the list has the liked songs, which someone can switch off.
    offerLiked(wanted) { offersLiked = wanted; },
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
