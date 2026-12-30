// Where wide buttons go. The deck and the app on the PC both use this, so they always agree.
// `widthOf(id)` is how many spots a function likes to have, which is 1 for most.

// A wide button also takes the empty spots to its right, as far as it likes and its row goes. In a
// tight place it is just smaller. Returns the width of each spot's button, and 0 for a spot that
// belongs to a button on its left.
export function spansOf({ columns, rows, buttons }, widthOf) {
  const spans = [];
  while (spans.length < columns * rows) {
    const spot = spans.length;
    const most = Math.min(buttons[spot] ? widthOf(buttons[spot].id) : 1, columns - (spot % columns));
    let span = 1;
    while (span < most && !buttons[spot + span]) span += 1;
    spans.push(span, ...Array(span - 1).fill(0));
  }
  return spans;
}

const range = (start, length) => Array.from({ length }, (_, i) => start + i);

// Puts a function on a spot, in the layout it is given. A wide one moves to the left until it fits in
// the row. When it was on the phone already, the buttons in its way get the spots that it leaves.
// Otherwise they go off the phone. Returns where it is now, and which functions went off. In a layout with
// two columns, a button that likes three spots gets two.
export function place(layout, id, spot, widthOf) {
  const { columns, rows, buttons } = layout;
  const from = buttons.findIndex((button) => button?.id === id);
  const there = buttons[spot];
  // A small one onto a wide one: the wide one moves, so that every button keeps a spot.
  if (from >= 0 && there && widthOf(there.id) > widthOf(id)) {
    const { off } = place(layout, there.id, from, widthOf);
    return { spot: buttons.findIndex((button) => button?.id === id), off };
  }
  const width = Math.min(widthOf(id), columns);
  const start = Math.min(spot, spot - (spot % columns) + columns - width);
  const taken = range(start, width);
  const left = from < 0 ? [] : range(from, spansOf(layout, widthOf)[from] || 1);
  const button = from < 0 ? { id, on: true } : buttons[from];
  const inTheWay = taken.map((i) => buttons[i]).filter((other) => other && other !== button);
  for (const i of [...left, ...taken]) buttons[i] = null;
  buttons[start] = button;
  const free = left.filter((i) => !taken.includes(i));
  if (from >= 0) free.push(...range(0, columns * rows).filter((i) => !buttons[i] && !taken.includes(i) && !free.includes(i)));
  for (const i of free.slice(0, inTheWay.length)) buttons[i] = inTheWay.shift();
  return { spot: start, off: inTheWay.map((other) => other.id) };
}

// The first place where a function fits without taking anything off, or -1.
export function emptySpot(layout, id, widthOf) {
  const spans = spansOf(layout, widthOf);
  const width = Math.min(widthOf(id), layout.columns);
  return spans.findIndex((_, spot) => (spot % layout.columns) + width <= layout.columns
    && range(spot, width).every((i) => spans[i] === 1 && !layout.buttons[i]));
}
