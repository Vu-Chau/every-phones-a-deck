import fs from 'node:fs';
import path from 'node:path';
import { areasOf, MOST } from '../public/spans.js';
import { isPicture } from './pictures.js';

export const SIZES = [[2, 1], [3, 1], [2, 2], [5, 1], [3, 2], [4, 2], [5, 2], [4, 3], [5, 3], [6, 3], [5, 4], [6, 4]]; // columns, rows
export const ICON_SIZES = { least: 50, most: 175, usual: 100 }; // percent, also for the names in the music player
const SPOTS = 24; // the most that fit; a smaller size keeps the others in mind
const PROFILES = 8;
const NAME_LENGTH = 20;

// A layout is { columns, rows, buttons }, with an `iconSize` for all its icons when that isn't the usual
// one, and a `barColour` for the volume bar on the PC's screen. Each button is null for an empty spot, or { id, on }. It can also have these of its own:
// - `wide` and `high`, how many spots it covers, when that isn't the usual size
// - `iconSize`, instead of the one for all
// - `colour`, and `otherColour` for when it is off or paused
// - `picture` for another logo than the program's own, see pictures.js
// - `fit` for the cover in the music player, and `logo: false` to leave out the logo on it
// - `songSize` and `artistSize` for the names in the music player
// - `starts: true` for a program that one tap starts when it is closed
// - `stays: true` for a screen that the mouse and the keyboard don't turn on
// - `liked: false` and `recent: false` for a player that doesn't offer the liked or the last songs
// - `names` and `rest` for names that are too long
const isWord = (value) => typeof value === 'string' && /^[a-z]{1,20}$/.test(value);
const isIconSize = (value) => Number.isInteger(value) && value >= ICON_SIZES.least && value <= ICON_SIZES.most;
const isSize = (value, most) => Number.isInteger(value) && value >= 1 && value <= most;
function clean(button) {
  const words = ['colour', 'otherColour', 'fit', 'names', 'rest'].filter((key) => isWord(button[key]));
  return {
    id: button.id,
    on: button.on,
    ...(isSize(button.wide, MOST.wide) && { wide: button.wide }),
    ...(isSize(button.high, MOST.high) && { high: button.high }),
    ...Object.fromEntries(words.map((key) => [key, button[key]])),
    ...Object.fromEntries(['iconSize', 'songSize', 'artistSize'].filter((key) => isIconSize(button[key])).map((key) => [key, button[key]])),
    ...(isPicture(button.picture) && { picture: button.picture }),
    ...Object.fromEntries(['starts', 'stays'].filter((key) => button[key] === true).map((key) => [key, true])),
    ...Object.fromEntries(['logo', 'liked', 'recent'].filter((key) => button[key] === false).map((key) => [key, false])),
  };
}

// Returns a clean copy, or undefined when something in it isn't right.
export function checkLayout(layout, ids) {
  const { columns, rows, buttons, iconSize, barColour } = layout || {};
  if (!SIZES.some(([c, r]) => c === columns && r === rows)) return undefined;
  if (!Array.isArray(buttons) || buttons.length > SPOTS) return undefined;
  const used = new Set();
  for (const button of buttons) {
    if (button === null) continue;
    if (!ids.includes(button?.id) || typeof button.on !== 'boolean' || used.has(button.id)) return undefined;
    used.add(button.id);
  }
  return { columns, rows, ...(isIconSize(iconSize) && { iconSize }), ...(isWord(barColour) && { barColour }), buttons: Array.from({ length: SPOTS }, (_, i) => (buttons[i] ? clean(buttons[i]) : null)) };
}

// A profile is a layout with an id and a name. The same goes for these: a clean copy, or undefined.
export function checkProfiles(profiles, ids) {
  if (!Array.isArray(profiles) || !profiles.length || profiles.length > PROFILES) return undefined;
  const list = profiles.map((profile) => {
    const layout = checkLayout(profile, ids);
    const name = typeof profile?.name === 'string' ? profile.name.trim() : '';
    return layout && /^p\d{1,4}$/.test(profile.id) && name && name.length <= NAME_LENGTH ? { id: profile.id, name, ...layout } : undefined;
  });
  if (list.includes(undefined) || new Set(list.map(({ id }) => id)).size < list.length) return undefined;
  return list;
}

// What the phone shows, spot by spot: the id of a function, or null.
export const shown = ({ columns, rows, buttons }) => Array.from({ length: columns * rows }, (_, i) => (buttons[i]?.on ? buttons[i].id : null));

// The same as a list of buttons, each { id, span }, or null for an empty spot. `span` is how wide it is, and
// `high` is there when it is more than one spot high. A large button is in it once, and one that is off
// leaves its spots empty. The phone fills its rows in this order.
export function tilesOf(layout, usualOf) {
  const ids = shown(layout);
  return areasOf(layout, usualOf).flatMap(({ spot: first, wide, high }, spot) => {
    if (!ids[first]) return [null];
    return first === spot ? [{ id: ids[spot], span: wide, ...(high > 1 && { high }) }] : [];
  });
}

// Keeps the profiles, and which of them is on the phone.
export function createLayout({ file, ids, standard, log }) {
  const usual = checkLayout(standard, ids);
  const followers = [];
  let profiles = [{ id: 'p1', name: 'Main', ...usual }];
  let active = 'p1';
  let restored = false;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = saved.profiles || [{ id: 'p1', name: 'Main', ...saved }]; // before there were profiles, it was one layout
    // A function that no longer exists leaves an empty spot.
    for (const profile of list) profile.buttons = profile.buttons.map((button) => (ids.includes(button?.id) ? button : null));
    const right = checkProfiles(list, ids);
    profiles = right || profiles;
    restored = Boolean(right);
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
    restored, // whether these are the saved profiles, and not the standard one because of a problem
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
