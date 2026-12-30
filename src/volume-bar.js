import { spawn } from 'node:child_process';
import path from 'node:path';
import { AHK, ROOT } from './config.js';

// The colours of a button, as in public/tiles.css. Two of them are light, so the text on them is dark.
export const BAR_COLOURS = { dark: '1d2a33', amber: 'f0b53c', ochre: '855513', youtube: 'eb002c', wine: '74303f', moss: '38533f', petrol: '24586a', steel: '3a5261', paper: 'f1e7d0' };
const textOn = (colour) => (['amber', 'paper'].includes(colour) ? '1f1a10' : 'f1e7d0');

const base64 = (text) => Buffer.from(text || '').toString('base64') || '-';

// The small window on the PC's screen with the volume and the song, see pc/volume-bar.ahk. It starts at the
// first change of the volume from the phone, and then stays ready. Nothing of this reaches the internet or a file.
export function createVolumeBar({ start = startBar } = {}) {
  let write; // to the window, while it is there
  let shown; // the picture it has
  let painted; // and the colour
  return {
    // `song` is { state, label, artist }, without `state` when nothing plays. `picture` is { data }, if there is one.
    show(song = {}, picture = undefined, colour = 'dark') {
      if (!write) {
        shown = painted = undefined;
        write = start(() => { write = undefined; });
      }
      const known = colour in BAR_COLOURS ? colour : 'dark';
      if (known !== painted) write(`colour ${BAR_COLOURS[known]} ${textOn(known)}\n`);
      painted = known;
      const there = song.state ? song : {};
      write(`song ${base64(there.label)} ${base64(there.artist)}\n`);
      const cover = song.state ? picture : undefined;
      if (shown && !cover) write('cover -\n'); // never the picture of another song
      write('show\n');
      if (cover && cover !== shown) write(`cover ${base64(cover.data)}\n`); // the window doesn't wait for it
      shown = cover;
    },
  };
}

function startBar(onEnd) {
  const child = spawn(AHK, [path.join(ROOT, 'pc', 'volume-bar.ahk')], { stdio: ['pipe', 'ignore', 'ignore'] });
  child.on('error', onEnd);
  child.on('exit', onEnd);
  child.stdin.on('error', () => {}); // it has just stopped
  return (line) => child.stdin.write(line);
}
