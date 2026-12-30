import { emptySpot, place, spansOf } from '/spans.js';
import { iconOf, makeTile } from '/tile.js';

const $ = (query) => document.querySelector(query);
const deck = $('#deck');
const list = $('aside');
const functions = new Map(); // id -> { label, about, icon, picture, colour, wide, player, logo, town, other, long }
const past = []; // how it was before each change, for Undo
let profiles; // [{ id, name, columns, rows, buttons: [{ id, on } or null] }], the same as in the file
let layout; // the one of them that is on the phone, and in this app
let changes = 0;
let standard;
let iconSizes; // { least, most, usual }, in percent
let colours; // [{ id, name }]
let fits; // the same, for the cover in the music player
let names; // the same, for the size of names that are too long
let rest; // the same, for names that still don't fit then
let town; // the name of the town for the weather
let source; // where that weather comes from, and what else is possible
const DARK = { id: 'dark', name: 'Dark' }; // how a button usually is when it is off
const logos = new Set(); // the icons of programs that this PC really has
let version;
let chosen = null; // the number of the chosen spot
let dragged = null; // { spot } or { id }

const spotsShown = () => layout.columns * layout.rows;
const spotOf = (id) => layout.buttons.findIndex((button) => button?.id === id);
const nameOf = (id) => functions.get(id).label;
const widthOf = (id) => functions.get(id).wide || 1;
// How a function looks where it is now, with its own colour when it has one.
function lookOf(id) {
  const { colour, iconSize, logo } = layout.buttons[spotOf(id)] || {};
  const usual = functions.get(id);
  return { ...usual, iconSize: iconSize || layout.iconSize, colour: colour || usual.colour, picture: logos.has(usual.logo) && logo !== false ? usual.logo : usual.picture };
}
const inWords = (names) => new Intl.ListFormat('en').format(names);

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

// Puts a function on a spot. One that already has a spot trades places. From the list, it takes the
// place of what was there, and for a wide one that can be more than one button.
function put(id, spot, { show = true } = {}) {
  if (spotOf(id) === spot) {
    chosen = spot;
    return draw();
  }
  const next = structuredClone(layout);
  const { spot: now, off } = place(next, id, spot, widthOf);
  if (show) next.buttons[now].on = true;
  const span = spansOf(next, widthOf)[now];
  chosen = now;
  const where = span > 1 ? `buttons ${now + 1} to ${now + span}` : `button ${now + 1}`;
  const gone = off.length ? ` It took the place of ${inWords(off.map(nameOf))}.` : '';
  return change(`${nameOf(id)} is on ${where}.${gone}`, (copy) => { copy.buttons = next.buttons; });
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

function makeSpot(button, spot, span) {
  const tile = makeTile();
  const { element } = tile;
  if (button) {
    tile.look(lookOf(button.id));
    element.classList.toggle('off', !button.on);
    if (!button.on) element.querySelector('.label').textContent += ' (off)';
    makeDraggable(element, { spot });
  } else {
    element.classList.add('empty');
    element.querySelector('.label').textContent = 'Empty';
  }
  element.dataset.spot = spot;
  element.style.gridColumn = `span ${span}`;
  element.setAttribute('aria-pressed', String(chosen === spot));
  element.addEventListener('click', () => {
    chosen = chosen === spot ? null : spot;
    draw();
  });
  makeDropPlace(element, () => dragged.spot !== spot, (what) => {
    if (what.id) put(what.id, spot);
    else put(layout.buttons[what.spot].id, spot, { show: false });
  });
  return element;
}

function makeFunction(id) {
  const { label, about, colour } = lookOf(id);
  const element = Object.assign(document.createElement('button'), { type: 'button', className: 'function' });
  const picture = Object.assign(document.createElement('span'), { className: 'picture' });
  picture.dataset.colour = colour;
  picture.append(iconOf(lookOf(id)));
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
    const empty = emptySpot(layout, id, widthOf);
    if (empty >= 0) return put(id, empty);
    return say(`Choose a button first, then click ${label} to put it there.`);
  });
  const item = document.createElement('li');
  item.append(element);
  return item;
}

function drawChosen() {
  const button = chosen === null ? null : layout.buttons[chosen];
  const about = button && lookOf(button.id);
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
  const usual = about && functions.get(button.id);
  $('#looks').classList.toggle('unused', !about);
  for (const part of ['#player', '#song-sizes', '#offers']) $(part).hidden = !usual?.player;
  $('#other').hidden = !usual?.other;
  $('#weather').hidden = !usual?.town;
  $('#long').hidden = !usual?.long;
  $('#which').textContent = usual?.long || '';
  if (!usual?.town) $('#towns').replaceChildren();
  if (!about) return;
  $(`#colours [value="${about.colour}"]`).checked = true;
  drawSize('#icon-size', about.iconSize);
  $('#same').hidden = !button.iconSize;
  if (usual.other) {
    const other = [DARK, ...colours].find(({ id }) => id === button.otherColour) || DARK;
    $('#when').textContent = usual.other;
    $(`#others [value="${other.id}"]`).checked = true;
    $('#other-colour').textContent = other.name;
  }
  if (document.activeElement !== $('#town')) $('#town').value = town || '';
  drawSource();
  $('#colour').textContent = colours.find(({ id }) => id === about.colour).name;
  $('#usual').hidden = about.colour === usual.colour;
  for (const [group, wanted] of [['#fits', button.fit || fits[0].id], ['#names', button.names || names[0].id], ['#rest', button.rest || rest[0].id]]) {
    for (const element of $(group).children) element.setAttribute('aria-pressed', element.value === wanted);
  }
  $('#logo').parentElement.hidden = !logos.has(usual.logo);
  $('#logo').checked = button.logo !== false;
  $('#liked').checked = button.liked !== false;
  $('#recent').checked = button.recent !== false;
  drawSize('#song-size', button.songSize);
  drawSize('#artist-size', button.artistSize);
}

// The sliders for sizes: the icons of all buttons, the icon of the chosen one, and the names in the music
// player. While someone moves one, only the picture of the phone follows. It is saved when they let go.
function drawSize(group, size = iconSizes.usual) {
  $(`${group} input`).value = size;
  $(`${group} output`).textContent = `${size}%`;
}
function followSize(group, spots, done) {
  $(`${group} input`).addEventListener('input', ({ target }) => {
    $(`${group} output`).textContent = `${target.value}%`;
    for (const spot of spots()) $(`#deck [data-spot="${spot}"]`)?.style.setProperty('--icon', target.value / 100);
  });
  $(`${group} input`).addEventListener('change', ({ target }) => done(Number(target.value)));
}
followSize('#icon-size', () => [chosen], (size) => change(`${nameOf(layout.buttons[chosen].id)}, icon size: ${size}%.`, ({ buttons }) => { buttons[chosen].iconSize = size; }));
followSize('#icon-sizes', () => layout.buttons.flatMap((button, spot) => (button && !button.iconSize ? [spot] : [])), (size) => {
  const own = layout.buttons.filter((button) => button?.iconSize).map(({ id }) => nameOf(id));
  change(`All icons: ${size}%.${own.length ? ` Not ${inWords(own)}, with a size of ${own.length > 1 ? 'their' : 'its'} own.` : ''}`, (now) => {
    if (size === iconSizes.usual) delete now.iconSize;
    else now.iconSize = size;
  });
});
for (const [group, key, name] of [['#song-size', 'songSize', 'Song name'], ['#artist-size', 'artistSize', 'Artist']]) {
  followSize(group, () => [], (size) => change(`${name}: ${size}%.`, ({ buttons }) => {
    if (size === iconSizes.usual) delete buttons[chosen][key];
    else buttons[chosen][key] = size;
  }));
}
$('#same').addEventListener('click', () => change(`${nameOf(layout.buttons[chosen].id)} has the same icon size as all.`, ({ buttons }) => { delete buttons[chosen].iconSize; }));

const makeColours = (group, list, onPick) => list.map(({ id, name }) => {
  const element = Object.assign(document.createElement('input'), { type: 'radio', name: group, value: id, title: name, ariaLabel: name });
  element.dataset.colour = id;
  element.addEventListener('change', () => onPick(id, name));
  return element;
});

// The colour for when it is off, muted or paused
function paintOther(colour, name) {
  const { id } = layout.buttons[chosen];
  const { other } = functions.get(id);
  change(`${nameOf(id)}, ${other[0].toLowerCase()}${other.slice(1)}: ${name}.`, ({ buttons }) => {
    if (colour === DARK.id) delete buttons[chosen].otherColour;
    else buttons[chosen].otherColour = colour;
  });
}

// The town for the weather. The deck asks for it, this page never talks to the internet.
async function post(route, body) {
  const answer = await fetch(route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await answer.json();
  if (!answer.ok) throw new Error(data.message);
  return data;
}
function drawSource() {
  $('#source').hidden = !source?.all.length;
  $('#sources').replaceChildren(...(source?.all || []).map(({ id, name }) => {
    const element = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    element.setAttribute('aria-pressed', id === source.now);
    element.addEventListener('click', () => chooseSource(id, name));
    return element;
  }));
  $('#bureau').hidden = source?.now !== 'bom';
  $('#meteo').hidden = source?.now === 'bom';
}
async function chooseSource(id, name) {
  try {
    ({ source } = await post('/api/source', { id }));
    drawSource();
    say(`Weather from: ${name}.`);
  } catch (error) {
    say(error.message, true);
  }
}
async function findTown() {
  try {
    const { towns } = await post('/api/towns', { name: $('#town').value });
    $('#towns').replaceChildren(...towns.map((place) => {
      const element = Object.assign(document.createElement('button'), { type: 'button', textContent: place.name });
      element.addEventListener('click', () => chooseTown(place));
      return element;
    }));
    say(towns.length ? 'Now click the right one.' : 'No town with that name.');
  } catch (error) {
    say(error.message, true);
  }
}
async function chooseTown(place) {
  try {
    ({ town, source } = await post('/api/town', place));
    drawSource();
    $('#towns').replaceChildren();
    $('#town').value = town;
    say(`The weather is for ${town} now.`);
  } catch (error) {
    say(error.message, true);
  }
}

// Gives the chosen button a colour. The one it always had isn't noted, so it follows a new version.
function paint(colour) {
  const { id } = layout.buttons[chosen];
  const { name } = colours.find((one) => one.id === colour);
  change(`${nameOf(id)} has a new colour: ${name}.`, ({ buttons }) => {
    if (colour === functions.get(id).colour) delete buttons[chosen].colour;
    else buttons[chosen].colour = colour;
  });
}

// One of several ways to show something, such as the cover in the music player. The usual way, which is
// the first one, isn't noted either.
const makeWays = (key, list, words) => list.map(({ id, name }) => {
  const element = Object.assign(document.createElement('button'), { type: 'button', value: id, textContent: name });
  element.addEventListener('click', () => change(`${words()}: ${name}.`, ({ buttons }) => {
    if (id === list[0].id) delete buttons[chosen][key];
    else buttons[chosen][key] = id;
  }));
  return element;
});

function draw() {
  const spans = spansOf(layout, widthOf);
  if (chosen !== null && chosen >= spotsShown()) chosen = null;
  while (chosen !== null && !spans[chosen]) chosen -= 1; // a wide button took this spot too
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
  deck.replaceChildren(...spans.flatMap((span, spot) => (span ? [makeSpot(layout.buttons[spot], spot, span)] : [])));
  const onPhone = new Set(layout.buttons.slice(0, spotsShown()).filter((button) => button?.on).map(({ id }) => id));
  const ids = [...functions.keys()];
  $('#used').replaceChildren(...ids.filter((id) => onPhone.has(id)).map(makeFunction));
  $('#unused').replaceChildren(...ids.filter((id) => !onPhone.has(id)).map(makeFunction));
  $('#no-way-back').hidden = profiles.length < 2 || onPhone.has('profile');
  $('#size').value = `${layout.columns}x${layout.rows}`;
  drawSize('#icon-sizes', layout.iconSize);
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
$('#usual').addEventListener('click', () => paint(functions.get(layout.buttons[chosen].id).colour));
$('#liked').addEventListener('change', ({ target }) => change(`Liked songs are ${target.checked ? 'in' : 'no longer in'} the list.`, ({ buttons }) => {
  if (target.checked) delete buttons[chosen].liked;
  else buttons[chosen].liked = false;
}));
$('#recent').addEventListener('change', ({ target }) => change(target.checked ? 'The player keeps the last songs, only on this PC.' : 'The last songs are deleted, and no new ones are kept.', ({ buttons }) => {
  if (target.checked) delete buttons[chosen].recent;
  else buttons[chosen].recent = false;
}));
$('#logo').addEventListener('change', ({ target }) => change(`The YouTube Music icon is ${target.checked ? 'on' : 'off'}.`, ({ buttons }) => {
  if (target.checked) delete buttons[chosen].logo;
  else buttons[chosen].logo = false;
}));
$('#find').addEventListener('click', findTown);
$('#town').addEventListener('keydown', ({ key }) => { if (key === 'Enter') findTown(); });
$('#town').addEventListener('focus', ({ target }) => target.select());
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
$('#standard').addEventListener('click', () => change('Back to the standard layout.', (next) => {
  delete next.iconSize;
  Object.assign(next, structuredClone(standard));
}));
$('#size').addEventListener('change', ({ target }) => {
  const [columns, rows] = target.value.split('x').map(Number);
  change(`Now ${columns * rows} buttons.`, (next) => { Object.assign(next, { columns, rows }); });
});
document.addEventListener('keydown', (event) => {
  if (event.target.matches('input[type="text"]')) return; // these keys are for the text there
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
    ({ version, standard, iconSizes, colours, fits, names, rest, town, source } = setup);
    if (first) {
      for (const { id, ...about } of setup.functions) functions.set(id, about);
      for (const slider of document.querySelectorAll('[type="range"]')) Object.assign(slider, { min: iconSizes.least, max: iconSizes.most });
      $('#colours').replaceChildren(...makeColours('colour', colours, paint));
      $('#others').replaceChildren(...makeColours('other', [DARK, ...colours], paintOther));
      $('#fits').replaceChildren(...makeWays('fit', fits, () => 'The cover has a new look'));
      const longName = () => functions.get(layout.buttons[chosen].id).long;
      $('#names').replaceChildren(...makeWays('names', names, longName));
      $('#rest').replaceChildren(...makeWays('rest', rest, () => `${longName()}, when it still doesn't fit`));
      await Promise.all(setup.functions.filter(({ logo }) => logo).map(({ logo }) => new Promise((resolve) => {
        const image = Object.assign(new Image(), { onload: () => { logos.add(logo); resolve(); }, onerror: resolve });
        image.src = `/pictures/${logo}.png`;
      })));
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
