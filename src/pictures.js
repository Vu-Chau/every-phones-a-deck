// The logos that someone can choose for a button instead of the program's own: our examples, which are
// in public/logos and free to publish, our line drawing, or a picture of their own.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DRAWN = 'drawn';
export const LOGOS = [
  ['sword', 'Sword'], ['screens', 'Two screens'], ['boat', 'Boat'], ['planet', 'Planet'],
  ['friends', 'Friends'], ['drawers', 'Drawers'], ['cassette', 'Cassette'], ['cat', 'Cat'],
].map(([id, name]) => ({ id: `logo-${id}`, name }));

export const LONGEST_SIDE = 256; // in pixels; the app makes a picture that small before it sends it
const MOST = 40;
const OWN = /^own-[0-9a-f]{16}$/;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const isPicture = (value) => typeof value === 'string' && (value === DRAWN || OWN.test(value) || LOGOS.some(({ id }) => id === value));

// A picture has its size in the first part, right after its kind.
function isSmallPng(data) {
  if (data.length < 33 || !data.subarray(0, 8).equals(PNG) || data.toString('latin1', 12, 16) !== 'IHDR') return false;
  return [16, 20].every((at) => data.readUInt32BE(at) >= 1 && data.readUInt32BE(at) <= LONGEST_SIDE);
}

// Someone's own pictures. They stay in this folder, next to the icons of the programs.
export function createPictures(folder) {
  const at = (id) => path.join(folder, `${id}.png`);
  function list() {
    try {
      const found = fs.readdirSync(folder).filter((name) => name.endsWith('.png') && OWN.test(name.slice(0, -4))).map((name) => name.slice(0, -4));
      return found.map((id) => ({ id, since: fs.statSync(at(id)).mtimeMs })).sort((a, b) => a.since - b.since).map(({ id }) => id);
    } catch {
      return []; // there is no such folder yet
    }
  }
  return {
    list,
    // The name comes from what is in it, so the same picture is there once. Gives nothing for anything else.
    add(base64) {
      const data = Buffer.from(typeof base64 === 'string' ? base64 : '', 'base64');
      if (!isSmallPng(data)) return undefined;
      const id = `own-${crypto.createHash('sha256').update(data).digest('hex').slice(0, 16)}`;
      const now = list();
      if (now.includes(id)) return id;
      if (now.length >= MOST) return undefined;
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(at(id), data);
      return id;
    },
    // Forgets the ones that no button has any more. Until the next start they stay, so Undo works.
    tidy(profiles) {
      const used = new Set(profiles.flatMap(({ buttons }) => buttons.map((button) => button?.picture)));
      for (const id of list()) if (!used.has(id)) fs.rmSync(at(id));
    },
  };
}
