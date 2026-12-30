// How large the buttons are, and where. The deck and the app on the PC both use this, so they always agree.
// `usualOf(id)` has the size of a function that nobody changed: `wide` spots, 1 for most, and `least`, the
// fewest that it needs side by side. A button in a layout can have another size: `wide` and `high`.
export const MOST = { wide: 6, high: 4 };

const range = (start, length, step = 1) => Array.from({ length }, (_, i) => start + i * step);
const cellsOf = ({ spot, wide, high }, columns) => range(spot, high, columns).flatMap((first) => range(first, wide));

function sizeOf(button, { columns, rows }, usualOf) {
  const { wide = 1, least = 1 } = usualOf(button.id);
  return {
    wide: Math.min(button.wide || wide, columns),
    high: Math.min(button.high || 1, rows),
    least: Math.min(least, columns),
  };
}

// A button only has its own spot in the layout. The others that it covers are empty there: to its right
// and below, as far as it likes and there is space. In a tight place it is just smaller. Returns for each
// spot which area covers it: { spot, wide, high }, with the first spot of that area.
export function areasOf(layout, usualOf) {
  const { columns, rows, buttons } = layout;
  const areas = Array(columns * rows);
  const isFree = (i) => !areas[i] && !buttons[i];
  for (const spot of areas.keys()) {
    if (areas[spot]) continue;
    const likes = buttons[spot] ? sizeOf(buttons[spot], layout, usualOf) : { wide: 1, high: 1 };
    const area = { spot, wide: 1, high: 1 };
    while (area.wide < Math.min(likes.wide, columns - (spot % columns)) && isFree(spot + area.wide)) area.wide += 1;
    while (area.high < Math.min(likes.high, rows - Math.floor(spot / columns)) && range(spot + area.high * columns, area.wide).every(isFree)) area.high += 1;
    for (const i of cellsOf(area, columns)) areas[i] = area;
  }
  return areas;
}

// Puts a function on a spot, in the layout it is given. A large one moves to the left and up until it
// fits. When it was on the phone already, the buttons in its way get the spots that it leaves, or others
// that are empty. Otherwise they go off the phone, and so does one that finds no space of its smallest
// size. Returns where it is now, and which functions went off.
export function place(layout, id, spot, usualOf) {
  const { columns, rows, buttons } = layout;
  const areas = areasOf(layout, usualOf);
  const from = buttons.findIndex((button) => button?.id === id);
  const button = from < 0 ? { id, on: true } : buttons[from];
  const there = buttons[spot];
  const spotsOf = (one) => { const { wide, high } = sizeOf(one, layout, usualOf); return wide * high; };
  // A small one onto a large one: the large one moves, so that every button keeps a spot.
  if (areas[from] && there && spotsOf(there) > spotsOf(button)) {
    const { off } = place(layout, there.id, from, usualOf);
    return { spot: buttons.indexOf(button), off };
  }

  const { wide, high } = sizeOf(button, layout, usualOf);
  const start = Math.min(spot % columns, columns - wide) + Math.min(Math.floor(spot / columns), rows - high) * columns;
  const taken = cellsOf({ spot: start, wide, high }, columns);
  const left = areas[from] ? cellsOf(areas[from], columns) : from < 0 ? [] : [from];
  const inTheWay = [];
  const others = new Set(taken.map((i) => areas[i]).filter((area) => buttons[area.spot] && area.spot !== from));
  for (const area of others) {
    const other = buttons[area.spot];
    const smaller = !taken.includes(area.spot) && beside(area, start, columns, sizeOf(other, layout, usualOf).least);
    if (smaller) {
      Object.assign(other, smaller);
      for (const i of cellsOf(area, columns)) areas[i] = undefined;
      for (const i of cellsOf({ spot: area.spot, ...smaller }, columns)) areas[i] = area;
    } else {
      inTheWay.push(other);
      left.push(...cellsOf(area, columns).filter((i) => !left.includes(i)));
    }
  }
  for (const i of [...left, ...taken]) buttons[i] = null;
  buttons[start] = button;

  const isOpen = (i) => !buttons[i] && !taken.includes(i) && (left.includes(i) || !areas[i] || !buttons[areas[i].spot]);
  const open = from < 0 ? [] : [...new Set([...left, ...areas.keys()])].filter(isOpen);
  const off = inTheWay.filter((other) => !settle(other, open, layout, usualOf));
  return { spot: start, off: off.map((other) => other.id) };
}

// What is left of an area when another one begins at `start`, inside it: the part above or beside it.
function beside({ spot, wide, high }, start, columns, least) {
  const right = (start % columns) - (spot % columns);
  const down = Math.floor(start / columns) - Math.floor(spot / columns);
  const parts = [{ wide, high: down }, { wide: right, high }].filter((part) => part.high > 0 && part.wide >= least);
  return parts.sort((a, b) => b.wide * b.high - a.wide * a.high)[0];
}

// Gives a button one of the open spots: where it fits as it is, or at least in its smallest size.
function settle(button, open, layout, usualOf) {
  const { columns } = layout;
  const { wide, high, least } = sizeOf(button, layout, usualOf);
  for (const size of [{ wide, high }, { wide: least, high: 1 }]) {
    const spot = open.find((i) => (i % columns) + size.wide <= columns && cellsOf({ spot: i, ...size }, columns).every((cell) => open.includes(cell)));
    if (spot === undefined) continue;
    layout.buttons[spot] = button;
    for (const cell of cellsOf({ spot, ...size }, columns)) open.splice(open.indexOf(cell), 1);
    return true;
  }
  return false;
}

// Gives a button another size, but never less than it needs. Buttons in its way move to empty spots, or
// go off the phone. Returns the same as `place`.
export function resize(layout, spot, { wide, high }, usualOf) {
  const { columns, rows, buttons } = layout;
  const button = buttons[spot];
  const usual = usualOf(button.id);
  const { least } = sizeOf(button, layout, usualOf);
  const next = { wide: Math.min(columns, Math.max(least, wide)), high: Math.min(rows, Math.max(1, high)) };
  delete button.wide;
  delete button.high;
  if (next.wide !== Math.min(usual.wide || 1, columns)) button.wide = next.wide;
  if (next.high > 1) button.high = next.high;
  return place(layout, button.id, spot, usualOf);
}

// The first place where a function fits without taking anything off, or -1.
export function emptySpot(layout, id, usualOf) {
  const areas = areasOf(layout, usualOf);
  const { wide } = sizeOf({ id }, layout, usualOf);
  return areas.findIndex((_, spot) => (spot % layout.columns) + wide <= layout.columns
    && range(spot, wide).every((i) => !layout.buttons[areas[i].spot]));
}
