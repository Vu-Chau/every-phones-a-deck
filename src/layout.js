import fs from 'node:fs';
import path from 'node:path';

export const SIZES = [[3, 2], [4, 2], [5, 2], [4, 3], [5, 3], [6, 3], [5, 4], [6, 4]]; // columns, rows
const SPOTS = 24; // the most that fit; a smaller size keeps the others in mind
const PROFILES = 8;
const NAME_LENGTH = 20;

// A layout is { columns, rows, buttons }. Each button is null for an empty spot, or { id, on }.
// Returns a clean copy, or undefined when something in it isn't right.
export function checkLayout(layout, ids) {
  const { columns, rows, buttons } = layout || {};
  if (!SIZES.some(([c, r]) => c === columns && r === rows)) return undefined;
  if (!Array.isArray(buttons) || buttons.length > SPOTS) return undefined;
  const used = new Set();
  for (const button of buttons) {
    if (button === null) continue;
    if (!ids.includes(button?.id) || typeof button.on !== 'boolean' || used.has(button.id)) return undefined;
    used.add(button.id);
  }
  return { columns, rows, buttons: Array.from({ length: SPOTS }, (_, i) => (buttons[i] ? { id: buttons[i].id, on: buttons[i].on } : null)) };
}

// A profile is a layout with an id and a name. The same goes for these: a clean copy, or undefined.
export function checkProfiles(profiles, ids) {
  if (!Array.isArray(profiles) || !profiles.length || profiles.length > PROFILES) return undefined;
  const clean = profiles.map((profile) => {
    const layout = checkLayout(profile, ids);
    const name = typeof profile?.name === 'string' ? profile.name.trim() : '';
    return layout && /^p\d{1,4}$/.test(profile.id) && name && name.length <= NAME_LENGTH ? { id: profile.id, name, ...layout } : undefined;
  });
  if (clean.includes(undefined) || new Set(clean.map(({ id }) => id)).size < clean.length) return undefined;
  return clean;
}

// What the phone shows, spot by spot: the id of a function, or null.
export const shown = ({ columns, rows, buttons }) => Array.from({ length: columns * rows }, (_, i) => (buttons[i]?.on ? buttons[i].id : null));

// Keeps the profiles, and which of them is on the phone.
export function createLayout({ file, ids, standard, log }) {
  const usual = checkLayout(standard, ids);
  const followers = [];
  let profiles = [{ id: 'p1', name: 'Main', ...usual }];
  let active = 'p1';
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = saved.profiles || [{ id: 'p1', name: 'Main', ...saved }]; // before there were profiles, it was one layout
    // A function that no longer exists leaves an empty spot.
    for (const profile of list) profile.buttons = profile.buttons.map((button) => (ids.includes(button?.id) ? button : null));
    profiles = checkProfiles(list, ids) || profiles;
    active = profiles.some(({ id }) => id === saved.active) ? saved.active : profiles[0].id;
  } catch (error) {
    if (error.code !== 'ENOENT') log(`The saved layout can't be read, so the standard one is used: ${error.message}`);
  }

  // Changes the profiles, the one on the phone, or both. Returns whether that was possible.
  function set({ profiles: list = profiles, active: wanted } = {}) {
    const next = checkProfiles(list, ids);
    if (!next || (wanted !== undefined && !next.some(({ id }) => id === wanted))) return false;
    const now = wanted ?? (next.some(({ id }) => id === active) ? active : next[0].id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.new`, JSON.stringify({ active: now, profiles: next }, null, 2));
    fs.renameSync(`${file}.new`, file);
    profiles = next;
    active = now;
    for (const follower of followers) follower();
    return true;
  }

  return {
    standard: usual,
    get: () => profiles.find(({ id }) => id === active),
    all: () => ({ active, profiles }),
    set,
    // To the next profile, and after the last one to the first. False when there is only one.
    next: () => profiles.length > 1 && set({ active: profiles[(profiles.findIndex(({ id }) => id === active) + 1) % profiles.length].id }),
    // Calls it now, and again after every change.
    follow(follower) {
      followers.push(follower);
      follower();
    },
  };
}
