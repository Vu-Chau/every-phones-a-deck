import { iconOf, makeTile } from '/tile.js';

const $ = (query) => document.querySelector(query);
const deck = $('#deck');
const list = $('aside');
const functions = new Map(); // id -> { label, about, icon, picture, colour }
const past = []; // how it was before each change, for Undo
let profiles; // [{ id, name, columns, rows, buttons: [{ id, on } or null] }], the same as in the file
let layout; // the one of them that is on the phone, and in this app
let changes = 0;
let standard;
let version;
let chosen = null; // the number of the chosen spot
let dragged = null; // { spot } or { id }

const spotsShown = () => layout.columns * layout.rows;
const spotOf = (id) => layout.buttons.findIndex((button) => button?.id === id);
const nameOf = (id) => functions.get(id).label;

function say(text, problem = false) {
  $('#status').textContent = text;
  $('#status').classList.toggle('problem', problem);
}

// ---- Changing the layout. Every change is saved at once, and can be undone.

// `active` is only sent when this app changes which profile is on the phone.
let saving = Promise.resolve();
function save(what, active) {
  const body = JSON.stringify({ profiles, active });
  changes += 1;
  saving = saving.then(async () => {
    try {
      const response = await fetch('/api/layout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(5000) });
      const { onPhone, message } = await response.json();
      if (!response.ok) return say(`Not saved: ${message}`, true);
      return say(`${what} ${onPhone ? 'The phone shows it now.' : 'The phone shows it as soon as the deck is open there.'}`);
    } catch {
      return say('Not saved, because the deck is not running. Start it with its icon near the clock.', true);
    }
  });
}

function use(list, id) {
  profiles = list;
  layout = list.find((profile) => profile.id === id) || list[0];
}

// `edit` changes a copy of the profile, or the whole list. It returns the id of another profile to
// go to, if any.
function change(what, edit) {
  const next = structuredClone(profiles);
  const goTo = edit(next.find(({ id }) => id === layout.id), next);
  if (JSON.stringify(next) === JSON.stringify(profiles)) return;
  past.push({ profiles, id: layout.id });
  use(next, goTo || layout.id);
  draw();
  save(what, goTo);
}

function goTo(id) {
  use(profiles, id);
  chosen = null;
  draw();
  save(`${layout.name}.`, id);
}

function addProfile() {
  const numbers = profiles.map(({ id }) => Number(id.slice(1)));
  const number = Math.max(...numbers) + 1;
  chosen = null;
  change(`This is a copy of ${layout.name}. Give it a name and change its buttons.`, (now, list) => {
    list.push({ ...structuredClone(now), id: `p${number}`, name: `Profile ${list.length + 1}` });
    return `p${number}`;
  });
  $('#name').select();
}

function removeProfile() {
  const { name, id } = layout;
  chosen = null;
  change(`Deleted ${name}. Undo brings it back.`, (now, list) => {
    const at = list.findIndex((profile) => profile.id === id);
    list.splice(at, 1);
    return list[Math.max(0, at - 1)].id;
  });
}

const swap = (from, to) => change(`Moved ${nameOf(layout.buttons[from].id)}.`, ({ buttons }) => {
  [buttons[from], buttons[to]] = [buttons[to], buttons[from]];
});

// Puts a function on a spot. One that already has a spot trades places.
function put(id, spot) {
  const from = spotOf(id);
  chosen = spot;
  if (from === spot) return draw();
  return change(`${nameOf(id)} is on button ${spot + 1}.`, ({ buttons }) => {
    if (from >= 0) buttons[from] = buttons[spot];
    buttons[spot] = { id, on: true };
  });
}

const takeOff = (spot) => change(`Took off ${nameOf(layout.buttons[spot].id)}.`, ({ buttons }) => { buttons[spot] = null; });

function undo() {
  if (!past.length) return;
  const before = past.pop();
  use(before.profiles, before.id);
  draw();
  save('Undone.', before.id);
}

// ---- Drawing

function makeDraggable(element, what) {
  element.draggable = true;
  element.addEventListener('dragstart', (event) => {
    dragged = what;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', '');
    element.classList.add('dragged');
  });
  element.addEventListener('dragend', () => {
    dragged = null;
    element.classList.remove('dragged');
    for (const target of document.querySelectorAll('.target')) target.classList.remove('target');
  });
}

function makeDropPlace(element, accepts, drop) {
  element.addEventListener('dragover', (event) => {
    if (!dragged || !accepts()) return;
    event.preventDefault();
    element.classList.add('target');
  });
  element.addEventListener('dragleave', (event) => {
    if (!element.contains(event.relatedTarget)) element.classList.remove('target');
  });
  element.addEventListener('drop', (event) => {
    event.preventDefault();
    element.classList.remove('target');
    const what = dragged;
    dragged = null;
    if (what) drop(what);
  });
}

function makeSpot(button, spot) {
  const tile = makeTile();
  const { element } = tile;
  if (button) {
    tile.look(functions.get(button.id));
    element.classList.toggle('off', !button.on);
    if (!button.on) element.querySelector('.label').textContent += ' (off)';
    makeDraggable(element, { spot });
  } else {
    element.classList.add('empty');
    element.querySelector('.label').textContent = 'Empty';
  }
  element.dataset.spot = spot;
  element.setAttribute('aria-pressed', String(chosen === spot));
  element.addEventListener('click', () => {
    chosen = chosen === spot ? null : spot;
    draw();
  });
  makeDropPlace(element, () => dragged.spot !== spot, (what) => {
    chosen = spot;
    if (what.id) put(what.id, spot);
    else swap(what.spot, spot);
  });
  return element;
}

function makeFunction(id) {
  const { label, about, colour } = functions.get(id);
  const element = Object.assign(document.createElement('button'), { type: 'button', className: 'function' });
  const picture = Object.assign(document.createElement('span'), { className: 'picture' });
  picture.dataset.colour = colour;
  picture.append(iconOf(functions.get(id)));
  const words = document.createElement('span');
  words.append(Object.assign(document.createElement('b'), { textContent: label }), Object.assign(document.createElement('small'), { textContent: about }));
  element.append(picture, words);
  element.dataset.id = id;
  makeDraggable(element, { id });
  element.addEventListener('click', () => {
    const spot = spotOf(id);
    if (chosen !== null) return put(id, chosen);
    if (spot >= 0 && spot < spotsShown()) {
      chosen = spot;
      return draw();
    }
    const empty = layout.buttons.findIndex((button, i) => !button && i < spotsShown());
    if (empty >= 0) return put(id, empty);
    return say(`Choose a button first, then click ${label} to put it there.`);
  });
  const item = document.createElement('li');
  item.append(element);
  return item;
}

function drawChosen() {
  const button = chosen === null ? null : layout.buttons[chosen];
  const about = button && functions.get(button.id);
  const picture = $('#chosen .picture');
  picture.replaceChildren(...(about ? [iconOf(about)] : []));
  picture.dataset.colour = about ? about.colour : '';
  picture.hidden = !about;
  if (chosen === null) {
    $('#chosen h2').textContent = 'No button chosen';
    $('#chosen .words p').textContent = 'Click a button above to change it.';
  } else {
    $('#chosen h2').textContent = about ? about.label : `Button ${chosen + 1} is empty`;
    $('#chosen .words p').textContent = about ? about.about : 'Click a function in the list to put it here.';
  }
  $('#chosen .switch').hidden = !about;
  $('#chosen input').checked = Boolean(button?.on);
  $('#clear').hidden = !about;
}

function draw() {
  if (chosen !== null && chosen >= spotsShown()) chosen = null;
  const focused = document.activeElement?.dataset;
  const again = focused?.spot ? `[data-spot="${focused.spot}"]` : (focused?.id && `[data-id="${focused.id}"]`) || (focused?.profile && `[data-profile="${focused.profile}"]`);

  $('#profiles').replaceChildren(...profiles.map(({ id, name }) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    button.dataset.profile = id;
    button.setAttribute('aria-pressed', String(id === layout.id));
    button.addEventListener('click', () => { if (id !== layout.id) goTo(id); });
    return button;
  }));
  $('#add').disabled = profiles.length >= 8;
  $('#remove').disabled = profiles.length < 2;
  if (document.activeElement !== $('#name')) $('#name').value = layout.name;

  deck.style.setProperty('--columns', layout.columns);
  deck.style.setProperty('--rows', layout.rows);
  deck.replaceChildren(...layout.buttons.slice(0, spotsShown()).map(makeSpot));
  const onPhone = new Set(layout.buttons.slice(0, spotsShown()).filter((button) => button?.on).map(({ id }) => id));
  const ids = [...functions.keys()];
  $('#used').replaceChildren(...ids.filter((id) => onPhone.has(id)).map(makeFunction));
  $('#unused').replaceChildren(...ids.filter((id) => !onPhone.has(id)).map(makeFunction));
  $('#no-way-back').hidden = profiles.length < 2 || onPhone.has('profile');
  $('#size').value = `${layout.columns}x${layout.rows}`;
  $('#undo').disabled = !past.length;
  drawChosen();
  if (again) $(again)?.focus();
}

// ---- The controls that are always there

$('#chosen input').addEventListener('change', ({ target }) => {
  const { id } = layout.buttons[chosen];
  change(`${nameOf(id)} is ${target.checked ? 'on' : 'off'}.`, ({ buttons }) => { buttons[chosen].on = target.checked; });
});
$('#clear').addEventListener('click', () => takeOff(chosen));
$('#undo').addEventListener('click', undo);
$('#add').addEventListener('click', addProfile);
$('#remove').addEventListener('click', removeProfile);
$('#name').addEventListener('change', ({ target }) => {
  const name = target.value.trim();
  target.value = name || layout.name;
  if (name) change(`The name is ${name} now.`, (now) => { now.name = name; });
});
$('#name').addEventListener('keydown', ({ key, target }) => {
  if (key === 'Escape') target.value = layout.name;
  if (key === 'Enter' || key === 'Escape') target.blur();
});
$('#standard').addEventListener('click', () => change('Back to the standard layout.', (next) => { Object.assign(next, structuredClone(standard)); }));
$('#size').addEventListener('change', ({ target }) => {
  const [columns, rows] = target.value.split('x').map(Number);
  change(`Now ${columns * rows} buttons.`, (next) => { Object.assign(next, { columns, rows }); });
});
document.addEventListener('keydown', (event) => {
  if (event.target === $('#name')) return; // these keys are for the text there
  if (event.ctrlKey && event.key.toLowerCase() === 'z') undo();
  if (event.key === 'Escape' && chosen !== null) {
    chosen = null;
    draw();
  }
  if (event.key === 'Delete' && chosen !== null && layout.buttons[chosen]) takeOff(chosen);
});
makeDropPlace(list, () => dragged.spot !== undefined, (what) => takeOff(what.spot));

// Also follows the phone, because someone can choose another profile there.
async function load() {
  await saving;
  const before = changes;
  try {
    const setup = await (await fetch('/api/setup')).json();
    if (before !== changes || dragged) return undefined; // something was changed here in the meantime
    if (version && version !== setup.version) return location.reload(); // the deck was updated
    const first = !version;
    ({ version, standard } = setup);
    if (first) {
      for (const { id, ...rest } of setup.functions) functions.set(id, rest);
      $('#size').replaceChildren(...setup.sizes.map(([columns, rows]) => new Option(`${columns * rows} buttons, ${columns} by ${rows}`, `${columns}x${rows}`)));
    }
    if (first || layout.id !== setup.active || JSON.stringify(profiles) !== JSON.stringify(setup.profiles)) {
      if (!first && layout.id !== setup.active) chosen = null;
      use(setup.profiles, setup.active);
      draw();
    }
  } catch {
    say('The deck is not running. Start it with its icon near the clock.', true);
  }
  return undefined;
}
window.addEventListener('focus', load);
setInterval(() => { if (document.visibilityState === 'visible') load(); }, 1500);
load();
