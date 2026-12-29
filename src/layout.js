import fs from 'node:fs';
import path from 'node:path';

export const SIZES = [[3, 2], [4, 2], [5, 2], [4, 3], [5, 3], [6, 3], [5, 4], [6, 4]]; // columns, rows
const SPOTS = 24; // the most that fit; a smaller size keeps the others in mind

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

// What the phone shows, spot by spot: the id of a function, or null.
export const shown = ({ columns, rows, buttons }) => Array.from({ length: columns * rows }, (_, i) => (buttons[i]?.on ? buttons[i].id : null));

export function createLayout({ file, ids, standard, log }) {
  const usual = checkLayout(standard, ids);
  let now = usual;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    // A function that no longer exists leaves an empty spot.
    saved.buttons = saved.buttons.map((button) => (ids.includes(button?.id) ? button : null));
    now = checkLayout(saved, ids) || usual;
  } catch (error) {
    if (error.code !== 'ENOENT') log(`The saved layout can't be read, so the standard one is used: ${error.message}`);
  }
  return {
    standard: usual,
    get: () => now,
    set(layout) {
      const next = checkLayout(layout, ids);
      if (!next) return false;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.new`, JSON.stringify(next, null, 2));
      fs.renameSync(`${file}.new`, file);
      now = next;
      return true;
    },
  };
}
