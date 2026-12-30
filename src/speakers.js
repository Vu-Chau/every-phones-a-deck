import { createHash } from 'node:crypto';
import fs from 'node:fs';

const REMEMBERED = 8;

// Windows calls them "LG TV (NVIDIA High Definition Audio)" or "Speakers (Pebble V3)". The useful half
// is the one that isn't about the sound card.
const CARD = /high definition audio|hd audio|display audio|realtek|audio device|smart sound|usb audio/i;
function shortName(name) {
  const [, before, inside] = /^(.+?) \((.+)\)$/.exec(name) || [];
  if (!before) return name;
  return CARD.test(inside) ? before : inside.replace(/^\d+- ?/, '');
}
export function namesOf(names) {
  const short = names.map(shortName);
  return short.map((name, i) => (short.indexOf(name) === short.lastIndexOf(name) ? name : names[i]));
}

// The phone never sees Windows' own ids, only a short form of them.
const keyOf = (id) => createHash('sha256').update(id).digest('hex').slice(0, 10);

// Knows which speakers are connected, and which were used before. `use` makes one the default.
export function createSpeakers({ file, use }) {
  let connected = []; // [{ id, key, name }]
  let used = []; // ids, the ones in use first, then the ones before
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')).used;
    used = saved.filter((id) => typeof id === 'string').slice(0, REMEMBERED);
  } catch { /* the first time */ }

  const inUse = () => connected.find(({ id }) => id === used[0]);
  async function change(speakers) {
    if (!speakers) return "They aren't connected";
    return speakers === inUse() ? '' : use(speakers.id);
  }

  return {
    // Takes a line from pc/watch-pc.ahk: the id of the default, then the id and the name of each.
    // Returns how the button looks.
    read(line) {
      if (line === undefined) return {};
      const [now, ...rest] = line.split('\t');
      const ids = rest.filter((_, i) => i % 2 === 0);
      const names = namesOf(rest.filter((_, i) => i % 2));
      connected = ids.map((id, i) => ({ id, key: keyOf(id), name: names[i] }));
      if (now && now !== used[0]) {
        used = [now, ...used.filter((id) => id !== now)].slice(0, REMEMBERED);
        try {
          fs.writeFileSync(file, JSON.stringify({ used }));
        } catch { /* then it only knows them until it stops */ }
      }
      if (!inUse()) return { state: 'off', label: 'No speakers' };
      return { label: inUse().name, choices: { question: 'Choose speakers', now: inUse().key, list: connected.map(({ key, name }) => ({ id: key, label: name })) } };
    },
    // To the ones used before these. Ones that aren't connected any more don't count.
    async back() {
      const others = connected.filter((one) => one !== inUse());
      const before = used.map((id) => others.find((one) => one.id === id)).find(Boolean);
      if (!others.length) return 'No other speakers';
      return before || others.length === 1 ? change(before || others[0]) : 'Tap the triangle to choose';
    },
    choose: (key) => change(connected.find((one) => one.key === key)),
  };
}
