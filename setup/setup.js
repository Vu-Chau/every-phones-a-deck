import { areasOf, emptySpot, place, resize } from '/spans.js';
import { addressOf, iconOf, makeFolder, makeTile } from '/tile.js';

const $ = (query) => document.querySelector(query);
const deck = $('#deck');
const list = $('aside');
const functions = new Map(); // id -> { label, about, icon, picture, colour, wide, least, player, logo, town, other, long, program }
const past = []; // how it was before each change, for Undo
let profiles; // [{ id, name, columns, rows, buttons: [{ id, on } or null] }], the same as in the file
let layout; // the one of them that is on the phone, and in this app
let changes = 0;
let standard; // the layout that the deck came with. A profile can have a `default` of its own instead.
let iconSizes; // { least, most, usual }, in percent
let mostInside; // how many buttons fit in a folder
let colours; // [{ id, name }]
let fits; // the same, for the cover in the music player
let names; // the same, for the size of names that are too long
let rest; // the same, for names that still don't fit then
let town; // the name of the town for the weather
let source; // where that weather comes from, and what else is possible
const DARK = { id: 'dark', name: 'Dark' }; // how a button usually is when it is off
const logos = new Set(); // the icons of programs that this PC really has
let examples; // [{ id, name }], our own logos to choose from
let own = []; // the ids of someone's own pictures
const DRAWN = 'drawn'; // our line drawing instead of a logo
const LONGEST_SIDE = 256; // of a picture, in pixels
let version;
let chosen = null; // the number of the chosen spot
let inner = null; // the id of the chosen button in the folder on that spot, if any
let dragged = null; // { spot } or { id }, with { inner: true } from a folder, or { pulled } for the corner of a button

const spotsShown = () => layout.columns * layout.rows;
const spotOf = (id) => layout.buttons.findIndex((button) => button?.id === id);
const isFolder = (id) => Boolean(functions.get(id)?.folder);
// A button, also when it is in a folder
const find = (buttons, id) => buttons.flatMap((button) => (button ? [button, ...(button.inside || [])] : [])).find((button) => button.id === id);
// The chosen button, and the folder that is open here
const picked = (buttons) => (inner ? buttons[chosen].inside.find(({ id }) => id === inner) : buttons[chosen]);
const openFolder = () => (chosen !== null && isFolder(layout.buttons[chosen]?.id) ? layout.buttons[chosen] : undefined);
const nameOf = (id) => find(layout.buttons, id)?.name || functions.get(id).label;
const usualOf = (id) => functions.get(id);
// How a function looks where it is now, with its own colour when it has one.
function lookOf(id) {
  const { colour, iconSize, logo, starts, picture, inside, names: size, rest: then } = find(layout.buttons, id) || {};
  const usual = functions.get(id);
  const onCover = logo !== false && ((picture !== DRAWN && picture) || (logos.has(usual.logo) && usual.logo));
  const folder = usual.folder && { label: nameOf(id), names: size, rest: then, inside: (inside || []).filter(({ on }) => on).map((one) => ({ ...lookOf(one.id), id: one.id, span: functions.get(one.id).wide || 1, logo: undefined })) };
  return { ...usual, ...folder, ...(starts && { about: usual.about.replace('. The triangle starts it', ', or starts it') }), iconSize: iconSize || layout.iconSize, colour: colour || usual.colour, picture: usual.logo ? onCover : (picture === DRAWN ? undefined : picture || usual.picture) };
}
// What a default keeps: everything but the name.
const KEPT = ['columns', 'rows', 'iconSize', 'barColour', 'buttons'];
const kept = (profile) => Object.fromEntries(KEPT.filter((key) => profile[key] !== undefined).map((key) => [key, structuredClone(profile[key])]));
// Whether two of them look the same, in whatever order their parts are.
const inOrder = (key, value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value);
const isSame = (one, other) => JSON.stringify(kept(one), inOrder) === JSON.stringify(kept(other), inOrder);
const inWords = (names) => new Intl.ListFormat('en').format(names);

function say(text, problem = false) {
  $('#status').textContent = text;
  $('#status').classList.toggle('problem', problem);
}

// ---- Changing the layout. Every change is saved at once, and can be undone.

// `active` is only sent when this app changes which profile is on the phone.
let saving = Promise.resolve();
function save(what, active, onPc = false) {
  const body = JSON.stringify({ profiles, active });
  changes += 1;
  saving = saving.then(async () => {
    try {
      const response = await fetch('/api/layout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(5000) });
      const { onPhone, message } = await response.json();
      if (!response.ok) return say(`Not saved: ${message}`, true);
      return say(onPc ? what : `${what} ${onPhone ? 'The phone shows it now.' : 'The phone shows it as soon as the deck is open there.'}`);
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
function change(what, edit, onPc) {
  const next = structuredClone(profiles);
  const goTo = edit(next.find(({ id }) => id === layout.id), next);
  if (JSON.stringify(next) === JSON.stringify(profiles)) return;
  past.push({ profiles, id: layout.id });
  use(next, goTo || layout.id);
  draw();
  save(what, goTo, onPc);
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

// Keeps the profile as it is now, to come back to. The layout that the deck came with needs no copy.
function saveDefault() {
  change(`This is the default for ${layout.name} now. Back to default brings it back.`, (now) => {
    delete now.default;
    if (!isSame(now, standard)) now.default = kept(now);
  }, true);
}

function goBackTo(look, what) {
  change(what, (now) => {
    for (const key of KEPT) delete now[key];
    Object.assign(now, kept(look));
  });
}

// Takes a button out of the folder that it is in, if any, and returns it.
function takeOut({ buttons }, id) {
  for (const { inside } of buttons.filter((button) => button?.inside)) {
    const at = inside.findIndex((one) => one.id === id);
    if (at >= 0) return inside.splice(at, 1)[0];
  }
  return undefined;
}

// Puts a function into a folder: at the end, or at the place of another button in it.
function putIn(id, spot, place) {
  const next = structuredClone(layout);
  const folder = next.buttons[spot];
  folder.inside ||= [];
  const to = place ? folder.inside.findIndex((one) => one.id === place) : folder.inside.length;
  const within = folder.inside.some((one) => one.id === id);
  if (!within && folder.inside.length >= mostInside) return say(`${nameOf(folder.id)} is full. ${mostInside} buttons fit in a folder.`, true);
  const from = next.buttons.findIndex((button) => button?.id === id);
  const button = takeOut(next, id) || next.buttons[from] || { id };
  if (from >= 0) next.buttons[from] = null;
  delete button.wide; // in a folder, every button has its usual size
  delete button.high;
  folder.inside.splice(to, 0, { ...button, on: within ? button.on : true });
  chosen = spot;
  inner = within ? id : null;
  return change(within ? `${nameOf(id)} has another place in ${nameOf(folder.id)}.` : `${nameOf(id)} is in ${nameOf(folder.id)} now.`, (copy) => { copy.buttons = next.buttons; });
}

// Puts a function on a spot. One that already has a spot trades places. From the list, it takes the
// place of what was there, and for a wide one that can be more than one button.
function put(id, spot, { show = true } = {}) {
  if (spotOf(id) === spot) {
    chosen = spot;
    inner = null;
    return draw();
  }
  const isNew = spotOf(id) < 0;
  const next = structuredClone(layout);
  const before = takeOut(next, id);
  const { spot: now, off } = place(next, id, spot, usualOf);
  if (before) next.buttons[now] = before; // with its colour and everything else
  if (show) next.buttons[now].on = true;
  const { wide, high } = areasOf(next, usualOf)[now];
  chosen = now;
  inner = null;
  const where = wide > 1 && high === 1 ? `buttons ${now + 1} to ${now + wide}` : `button ${now + 1}`;
  const gone = off.length ? ` It took the place of ${inWords(off.map(nameOf))}.` : '';
  change(`${nameOf(id)} is on ${where}.${gone}`, (copy) => { copy.buttons = next.buttons; });
  if (isNew && isFolder(id)) $('#folder-name').select();
  return undefined;
}

// Gives a button another size. The ones in its way move to empty spots, or go back to the list.
function stretch(spot, size) {
  const { id } = layout.buttons[spot];
  const next = structuredClone(layout);
  const { spot: now, off } = resize(next, spot, size, usualOf);
  const { wide, high } = areasOf(next, usualOf)[now];
  chosen = now;
  if (JSON.stringify(next) === JSON.stringify(layout)) return draw();
  const gone = off.length ? ` There was no space left for ${inWords(off.map(nameOf))}. Undo brings ${off.length > 1 ? 'them' : 'it'} back.` : '';
  return change(`${nameOf(id)} is ${wide} wide and ${high} high.${gone}`, (copy) => { copy.buttons = next.buttons; });
}

function takeOff(spot) {
  const { id, inside = [] } = layout.buttons[spot];
  const more = inside.length ? `, with ${inWords(inside.map((one) => nameOf(one.id)))} in it. Undo brings it back` : '';
  change(`Took off ${nameOf(id)}${more}.`, ({ buttons }) => { buttons[spot] = null; });
}
const takeInnerOut = (id) => change(`Took ${nameOf(id)} out of the folder.`, (next) => { takeOut(next, id); });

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

// The corner of a button. Pulling it makes the button larger or smaller.
function makeHandle(element, { spot, high: rows, wide: columns }) {
  const handle = Object.assign(document.createElement('span'), { className: 'handle', title: 'Pull to make it larger or smaller' });
  const ghost = Object.assign(document.createElement('div'), { className: 'ghost' });
  const [column, row] = [spot % layout.columns, Math.floor(spot / layout.columns)];
  let size;
  function pull({ clientX, clientY }) {
    const box = deck.getBoundingClientRect();
    const [x, y] = [(clientX - box.left - deck.clientLeft) / deck.clientWidth, (clientY - box.top - deck.clientTop) / deck.clientHeight];
    const within = (value, least, most) => Math.min(most, Math.max(least, value));
    const least = Math.min(usualOf(layout.buttons[spot].id).least || 1, layout.columns - column);
    size = {
      wide: within(Math.floor(x * layout.columns) - column + 1, least, layout.columns - column),
      high: within(Math.floor(y * layout.rows) - row + 1, 1, layout.rows - row),
    };
    ghost.style.gridArea = `${row + 1} / ${column + 1} / span ${size.high} / span ${size.wide}`;
    ghost.textContent = `${size.wide} wide, ${size.high} high`;
  }
  function end(save) {
    if (!dragged?.pulled) return;
    dragged = null;
    element.draggable = true;
    ghost.remove();
    document.removeEventListener('keydown', escape, true);
    if (save && (size.wide !== columns || size.high !== rows)) stretch(spot, size);
  }
  function escape(event) {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    end(false);
  }
  handle.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    dragged = { pulled: true };
    element.draggable = false; // or the browser would move the whole button
    handle.setPointerCapture(event.pointerId);
    document.addEventListener('keydown', escape, true);
    pull(event);
    deck.append(ghost);
  });
  handle.addEventListener('pointermove', (event) => { if (dragged?.pulled) pull(event); });
  handle.addEventListener('pointerup', () => end(true));
  handle.addEventListener('pointercancel', () => end(false));
  handle.addEventListener('click', (event) => event.stopPropagation()); // that would choose the button, or let it go
  return handle;
}

// A button as it looks on the phone, or how it would look there.
function makeButton({ id, on }, what) {
  const tile = isFolder(id) ? makeFolder() : makeTile();
  tile.look(lookOf(id));
  tile.element.classList.toggle('off', !on);
  if (!on) tile.element.querySelector('.label').textContent += ' (off)';
  makeDraggable(tile.element, what);
  return tile.element;
}

function makeSpot(button, area) {
  const { spot, wide, high } = area;
  const element = button ? makeButton(button, { spot }) : makeTile().element;
  if (button) {
    element.append(makeHandle(element, area));
  } else {
    element.classList.add('empty');
    element.querySelector('.label').textContent = 'Empty';
  }
  element.dataset.spot = spot;
  element.style.gridArea = `span ${high} / span ${wide}`; // the grid fills its rows in this order
  element.setAttribute('aria-pressed', String(chosen === spot && !inner));
  element.addEventListener('click', () => {
    chosen = chosen === spot && !inner ? null : spot;
    inner = null;
    draw();
  });
  makeDropPlace(element, () => dragged.spot !== spot && !(dragged.inner && chosen === spot), (what) => {
    const id = idOf(what);
    if (isFolder(button?.id) && !isFolder(id)) putIn(id, spot);
    else put(id, spot, { show: Boolean(what.id) });
  });
  return element;
}
const idOf = ({ id, spot }) => id || layout.buttons[spot].id;

// The buttons in the chosen folder. They can change places, and go out again.
function drawFolder() {
  const folder = openFolder();
  $('#folder').hidden = !folder;
  if (!folder) return;
  const { inside = [], name = '' } = folder;
  if (document.activeElement !== $('#folder-name')) $('#folder-name').value = name;
  $('#how-full').textContent = inside.length ? `${inside.length} of ${mostInside} buttons` : 'Drag buttons here, or click functions in the list.';
  $('#inside').replaceChildren(...inside.map((button) => {
    const element = makeButton(button, { id: button.id, inner: true });
    element.dataset.inner = button.id;
    element.setAttribute('aria-pressed', String(inner === button.id));
    element.addEventListener('click', () => {
      inner = inner === button.id ? null : button.id;
      draw();
    });
    makeDropPlace(element, () => dragged.id !== button.id && !isFolder(idOf(dragged)), (what) => putIn(idOf(what), chosen, button.id));
    return element;
  }));
}

function makeFunction(id) {
  const { label, about, colour } = lookOf(id);
  const home = layout.buttons.findIndex((button) => button?.inside?.some((one) => one.id === id)); // the folder that it is in
  const element = Object.assign(document.createElement('button'), { type: 'button', className: 'function' });
  const picture = Object.assign(document.createElement('span'), { className: 'picture' });
  picture.dataset.colour = colour;
  picture.append(iconOf(lookOf(id)));
  const words = document.createElement('span');
  words.append(Object.assign(document.createElement('b'), { textContent: label }), Object.assign(document.createElement('small'), { textContent: home >= 0 ? `In the folder ${nameOf(layout.buttons[home].id)}` : about }));
  element.append(picture, words);
  element.dataset.id = id;
  makeDraggable(element, { id });
  element.addEventListener('click', () => {
    const spot = home >= 0 ? home : spotOf(id);
    const folder = openFolder();
    if (folder && !isFolder(id) && home !== chosen) return putIn(id, chosen);
    if (chosen !== null && !folder) return put(id, chosen);
    if (spot >= 0 && spot < spotsShown()) {
      chosen = spot;
      inner = home >= 0 ? id : null;
      return draw();
    }
    const empty = emptySpot(layout, id, usualOf);
    if (empty >= 0) return put(id, empty);
    return say(`Choose a button first, then click ${label} to put it there.`);
  });
  const item = document.createElement('li');
  item.append(element);
  return item;
}

function drawChosen() {
  const button = chosen === null ? null : picked(layout.buttons);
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
  $('#clear').textContent = inner ? 'Take it out of the folder' : 'Empty this spot';
  $('#area').hidden = Boolean(inner);
  const usual = about && functions.get(button.id);
  $('#looks').classList.toggle('unused', !about);
  for (const part of ['#player', '#song-sizes', '#offers']) $(part).hidden = !usual?.player;
  $('#logos').hidden = !about;
  $('#other').hidden = !usual?.other;
  $('#bar').hidden = !usual?.bar;
  $('#program').hidden = !usual?.program;
  $('#stay').hidden = !usual?.canStay;
  $('#follow').hidden = !usual?.player || !(logos.has(usual.logo) || button.only); // it needs the app on this PC
  $('#weather').hidden = !usual?.town;
  $('#long').hidden = !usual?.long;
  $('#which').textContent = usual?.long || '';
  if (!usual?.town) $('#towns').replaceChildren();
  if (!about) return;
  $(`#colours [value="${about.colour}"]`).checked = true;
  if (!inner) drawArea();
  drawPictures(button, about);
  drawSize('#icon-size', about.iconSize);
  $('#same').hidden = !button.iconSize;
  if (usual.other) {
    const other = [DARK, ...colours].find(({ id }) => id === button.otherColour) || DARK;
    $('#when').textContent = usual.other;
    $(`#others [value="${other.id}"]`).checked = true;
    $('#other-colour').textContent = other.name;
  }
  const bar = [DARK, ...colours].find(({ id }) => id === layout.barColour) || DARK;
  $(`#bars [value="${bar.id}"]`).checked = true;
  $('#bar-colour').textContent = bar.name;
  if (document.activeElement !== $('#town')) $('#town').value = town || '';
  drawSource();
  $('#colour').textContent = colours.find(({ id }) => id === about.colour).name;
  $('#usual').hidden = about.colour === usual.colour;
  for (const [group, wanted] of [['#fits', button.fit || fits[0].id], ['#names', button.names || names[0].id], ['#rest', button.rest || rest[0].id]]) {
    for (const element of $(group).children) element.setAttribute('aria-pressed', element.value === wanted);
  }
  $('#logo').checked = button.logo !== false;
  $('#only').checked = Boolean(button.only);
  $('#starts').checked = Boolean(button.starts);
  $('#starts').nextElementSibling.textContent = `${usual.player ? 'Open YouTube Music' : 'Start it'} with one tap when it is closed`;
  $('#stays').checked = Boolean(button.stays);
  $('#liked').checked = button.liked !== false;
  $('#recent').checked = button.recent !== false;
  drawSize('#song-size', button.songSize);
  drawSize('#artist-size', button.artistSize);
}

// The logos to choose from: the program's own when it is one, our drawing, our examples and someone's own pictures.
// In the music player, the logo is on the cover, and a switch takes it off.
let shownPictures;
function drawPictures({ id, picture, logo }, { colour }) {
  const usual = functions.get(id);
  const itsOwn = logos.has(usual.picture || usual.logo);
  const wanted = JSON.stringify([id, own]);
  if (wanted !== shownPictures) {
    shownPictures = wanted;
    const all = [
      ...(itsOwn ? [{ id: '', name: 'Its own logo', picture: usual.picture || usual.logo }] : []),
      ...(usual.logo ? [] : [{ id: itsOwn ? DRAWN : '', name: (usual.folder && 'Small pictures of its buttons') || (usual.picture ? 'Drawn' : 'The usual icon') }]),
      ...examples.map((one) => ({ ...one, picture: one.id })),
      ...own.map((one) => ({ id: one, name: 'Your picture', picture: one })),
    ];
    $('#pictures').replaceChildren(...all.map(({ id: value, name, picture: address }) => {
      const element = Object.assign(document.createElement('button'), { type: 'button', value, title: name, ariaLabel: name });
      const inside = Object.assign(document.createElement('span'), { className: 'picture' });
      inside.append(iconOf({ picture: address, icon: usual.icon }));
      element.append(inside);
      element.addEventListener('click', () => pickPicture(value, name));
      return element;
    }));
  }
  const now = picture === DRAWN && !itsOwn ? '' : picture || '';
  for (const element of $('#pictures').children) {
    element.setAttribute('aria-pressed', element.value === now && logo !== false);
    element.firstChild.dataset.colour = colour;
  }
}
function pickPicture(picture, name, id = picked(layout.buttons).id) {
  change(picture ? `${nameOf(id)}, new logo: ${name}.` : `${nameOf(id)}: the usual logo is back.`, ({ buttons }) => {
    const button = find(buttons, id);
    if (picture) button.picture = picture;
    else delete button.picture;
    delete button.logo; // it was switched off
  });
}
// Makes a picture small enough for a button, whole and in the middle. Nothing but its pixels is kept.
async function makeSmall(file) {
  const image = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: LONGEST_SIDE, height: LONGEST_SIDE });
  const scale = LONGEST_SIDE / Math.max(image.width, image.height);
  const [wide, high] = [image.width * scale, image.height * scale];
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, (LONGEST_SIDE - wide) / 2, (LONGEST_SIDE - high) / 2, wide, high);
  return canvas.toDataURL('image/png').split(',')[1];
}
async function useOwn(file) {
  const { id } = picked(layout.buttons);
  let png;
  try {
    png = await makeSmall(file);
  } catch {
    return say("This file can't be used. Take a picture such as a PNG or JPG.", true);
  }
  try {
    const { id: picture } = await post('/api/picture', { png });
    if (!own.includes(picture)) own = [...own, picture];
    if (find(layout.buttons, id)) pickPicture(picture, 'your picture', id); // someone can have chosen another button by now
  } catch (error) {
    say(error.message, true);
  }
  return undefined;
}

// How many spots the chosen button covers, and what else is possible.
function drawArea() {
  const area = areasOf(layout, usualOf)[chosen];
  const { least = 1 } = usualOf(picked(layout.buttons).id);
  for (const button of document.querySelectorAll('#area button')) {
    const { part, step } = button.dataset;
    const size = area[part] + Number(step);
    button.disabled = size < (part === 'wide' ? least : 1) || size > (part === 'wide' ? layout.columns : layout.rows);
    button.parentElement.querySelector('output').textContent = `${area[part]} ${part}`;
  }
  $('#least').textContent = least > 1 ? `It needs a width of ${least}.` : '';
}
for (const button of document.querySelectorAll('#area button')) {
  button.addEventListener('click', () => {
    const { wide, high } = areasOf(layout, usualOf)[chosen];
    const { part, step } = button.dataset;
    stretch(chosen, { wide, high, [part]: { wide, high }[part] + Number(step) });
  });
}

// The sliders for sizes: the icons of all buttons, the icon of the chosen one, and the names in the music
// player. While someone moves one, only the picture of the phone follows. It is saved when they let go.
function drawSize(group, size = iconSizes.usual) {
  $(`${group} input`).value = size;
  $(`${group} output`).textContent = `${size}%`;
}
// `tiles` returns the buttons here that follow.
function followSize(group, tiles, done) {
  $(`${group} input`).addEventListener('input', ({ target }) => {
    $(`${group} output`).textContent = `${target.value}%`;
    for (const tile of tiles()) tile.style.setProperty('--icon', target.value / 100);
  });
  $(`${group} input`).addEventListener('change', ({ target }) => done(Number(target.value)));
}
const tiles = () => [...document.querySelectorAll('#deck [data-spot], #inside [data-inner]')];
const buttonOf = ({ dataset: { spot, inner: id } }) => (id ? find(layout.buttons, id) : layout.buttons[spot]);
followSize('#icon-size', () => tiles().filter((tile) => buttonOf(tile) === picked(layout.buttons)), (size) => change(`${nameOf(picked(layout.buttons).id)}, icon size: ${size}%.`, ({ buttons }) => { picked(buttons).iconSize = size; }));
followSize('#icon-sizes', () => tiles().filter((tile) => !buttonOf(tile)?.iconSize), (size) => {
  const own = layout.buttons.flatMap((button) => [button, ...(button?.inside || [])]).filter((button) => button?.iconSize).map(({ id }) => nameOf(id));
  change(`All icons: ${size}%.${own.length ? ` Not ${inWords(own)}, with a size of ${own.length > 1 ? 'their' : 'its'} own.` : ''}`, (now) => {
    if (size === iconSizes.usual) delete now.iconSize;
    else now.iconSize = size;
  });
});
for (const [group, key, name] of [['#song-size', 'songSize', 'Song name'], ['#artist-size', 'artistSize', 'Artist']]) {
  followSize(group, () => [], (size) => change(`${name}: ${size}%.`, ({ buttons }) => {
    if (size === iconSizes.usual) delete picked(buttons)[key];
    else picked(buttons)[key] = size;
  }));
}
$('#same').addEventListener('click', () => change(`${nameOf(picked(layout.buttons).id)} has the same icon size as all.`, ({ buttons }) => { delete picked(buttons).iconSize; }));

const makeColours = (group, list, onPick) => list.map(({ id, name }) => {
  const element = Object.assign(document.createElement('input'), { type: 'radio', name: group, value: id, title: name, ariaLabel: name });
  element.dataset.colour = id;
  element.addEventListener('change', () => onPick(id, name));
  return element;
});

// The colour for when it is off, muted or paused
function paintOther(colour, name) {
  const { id } = picked(layout.buttons);
  const { other } = functions.get(id);
  change(`${nameOf(id)}, ${other[0].toLowerCase()}${other.slice(1)}: ${name}.`, ({ buttons }) => {
    if (colour === DARK.id) delete picked(buttons).otherColour;
    else picked(buttons).otherColour = colour;
  });
}

// The volume bar on the PC's screen has one colour, whichever button changes the volume.
function paintBar(colour) {
  const { name } = [DARK, ...colours].find((one) => one.id === colour);
  change(`The volume bar on the PC's screen has a new colour: ${name}.`, (next) => {
    if (colour === DARK.id) delete next.barColour;
    else next.barColour = colour;
  }, true);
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
  const { id } = picked(layout.buttons);
  const { name } = colours.find((one) => one.id === colour);
  change(`${nameOf(id)} has a new colour: ${name}.`, ({ buttons }) => {
    if (colour === functions.get(id).colour) delete picked(buttons).colour;
    else picked(buttons).colour = colour;
  });
}

// One of several ways to show something, such as the cover in the music player. The usual way, which is
// the first one, isn't noted either.
const makeWays = (key, list, words) => list.map(({ id, name }) => {
  const element = Object.assign(document.createElement('button'), { type: 'button', value: id, textContent: name });
  element.addEventListener('click', () => change(`${words()}: ${name}.`, ({ buttons }) => {
    if (id === list[0].id) delete picked(buttons)[key];
    else picked(buttons)[key] = id;
  }));
  return element;
});

function draw() {
  const areas = areasOf(layout, usualOf);
  if (chosen !== null) chosen = areas[chosen]?.spot ?? null; // a large button can have taken this spot too
  if (!openFolder()?.inside?.some(({ id }) => id === inner)) inner = null;
  const focused = document.activeElement?.dataset;
  const again = focused?.spot ? `[data-spot="${focused.spot}"]` : (focused?.inner && `[data-inner="${focused.inner}"]`) || (focused?.id && `[data-id="${focused.id}"]`) || (focused?.profile && `[data-profile="${focused.profile}"]`);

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
  deck.replaceChildren(...areas.filter((area, spot) => area.spot === spot).map((area) => makeSpot(layout.buttons[area.spot], area)));
  const onPhone = new Set(layout.buttons.slice(0, spotsShown()).filter((button) => button?.on).flatMap(({ id, inside = [] }) => [id, ...inside.filter(({ on }) => on).map((one) => one.id)]));
  const nextFolder = [...functions.keys()].find((id) => isFolder(id) && !find(layout.buttons, id)); // one new folder at a time
  const ids = [...functions.keys()].filter((id) => !isFolder(id) || id === nextFolder || find(layout.buttons, id));
  $('#used').replaceChildren(...ids.filter((id) => onPhone.has(id)).map(makeFunction));
  $('#unused').replaceChildren(...ids.filter((id) => !onPhone.has(id)).map(makeFunction));
  $('#no-way-back').hidden = profiles.length < 2 || onPhone.has('profile');
  $('#size').value = `${layout.columns}x${layout.rows}`;
  drawSize('#icon-sizes', layout.iconSize);
  $('#save-default').disabled = isSame(layout, layout.default || standard); // it is the default already
  $('#default').disabled = $('#save-default').disabled;
  $('#original').hidden = !layout.default;
  $('#original').disabled = isSame(layout, standard);
  $('#undo').disabled = !past.length;
  drawFolder();
  drawChosen();
  if (again) $(again)?.focus();
}

// ---- The controls that are always there

$('#chosen input').addEventListener('change', ({ target }) => {
  const { id } = picked(layout.buttons);
  change(`${nameOf(id)} is ${target.checked ? 'on' : 'off'}.`, ({ buttons }) => { picked(buttons).on = target.checked; });
});
const takeChosenOff = () => (inner ? takeInnerOut(inner) : takeOff(chosen));
$('#clear').addEventListener('click', takeChosenOff);
$('#undo').addEventListener('click', undo);
$('#usual').addEventListener('click', () => paint(functions.get(picked(layout.buttons).id).colour));
function sayStarts(id, oneTap) {
  if (functions.get(id).player) return oneTap ? 'When YouTube Music is closed, one tap on the player opens it. Hold the player for the songs.' : 'When YouTube Music is closed, the player shows the songs.';
  return `${nameOf(id)}: ${oneTap ? 'one tap starts it when it is closed.' : 'only the small triangle starts it, or holding the button.'}`;
}
$('#starts').addEventListener('change', ({ target }) => change(sayStarts(picked(layout.buttons).id, target.checked), ({ buttons }) => {
  if (target.checked) picked(buttons).starts = true;
  else delete picked(buttons).starts;
}));
$('#stays').addEventListener('change', ({ target }) => change(target.checked ? 'While the screen is off, the mouse and the keyboard do nothing. Esc or the phone turns it on.' : 'The mouse and the keyboard turn the screen on again.', ({ buttons }) => {
  if (target.checked) picked(buttons).stays = true;
  else delete picked(buttons).stays;
}));
$('#only').addEventListener('change', ({ target }) => change(target.checked ? 'The player now follows only the YouTube Music app. It ignores everything else that plays.' : 'The player shows whatever plays on the PC again.', ({ buttons }) => {
  if (target.checked) picked(buttons).only = true;
  else delete picked(buttons).only;
}));
$('#liked').addEventListener('change', ({ target }) => change(`Liked songs are ${target.checked ? 'in' : 'no longer in'} the list.`, ({ buttons }) => {
  if (target.checked) delete picked(buttons).liked;
  else picked(buttons).liked = false;
}));
$('#recent').addEventListener('change', ({ target }) => change(target.checked ? 'The player keeps the last songs, only on this PC.' : 'The last songs are deleted, and no new ones are kept.', ({ buttons }) => {
  if (target.checked) delete picked(buttons).recent;
  else picked(buttons).recent = false;
}));
$('#logo').addEventListener('change', ({ target }) => change(`The logo on the cover is ${target.checked ? 'on' : 'off'}.`, ({ buttons }) => {
  if (target.checked) delete picked(buttons).logo;
  else picked(buttons).logo = false;
}));
$('#own').addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', ({ target }) => {
  const [file] = target.files;
  target.value = ''; // so that the same file counts again
  if (file) useOwn(file);
});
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
$('#folder-name').addEventListener('change', ({ target }) => {
  const name = target.value.trim();
  target.value = name;
  const spot = chosen;
  change(name ? `The folder is called ${name} now.` : 'The folder has no name of its own now.', ({ buttons }) => {
    if (name) buttons[spot].name = name;
    else delete buttons[spot].name;
  });
});
for (const [field, before] of [['#name', () => layout.name], ['#folder-name', () => openFolder()?.name || '']]) {
  $(field).addEventListener('keydown', ({ key, target }) => {
    if (key === 'Escape') target.value = before();
    if (key === 'Enter' || key === 'Escape') target.blur();
  });
}
$('#save-default').addEventListener('click', saveDefault);
$('#default').addEventListener('click', () => goBackTo(layout.default || standard, `${layout.name} is back to its default.`));
$('#original').addEventListener('click', () => goBackTo(standard, 'Your default is still there. This is the layout that the deck came with.'));
$('#size').addEventListener('change', ({ target }) => {
  const [columns, rows] = target.value.split('x').map(Number);
  change(`Now ${columns * rows} buttons.`, (next) => { Object.assign(next, { columns, rows }); });
});
document.addEventListener('keydown', (event) => {
  if (event.target.matches('input[type="text"]')) return; // these keys are for the text there
  if (event.ctrlKey && event.key.toLowerCase() === 'z') undo();
  if (event.key === 'Escape' && chosen !== null) {
    if (!inner) chosen = null;
    inner = null;
    draw();
  }
  if (event.key === 'Delete' && chosen !== null && layout.buttons[chosen]) takeChosenOff();
});
makeDropPlace(list, () => dragged.spot !== undefined || dragged.inner, (what) => (what.inner ? takeInnerOut(what.id) : takeOff(what.spot)));
makeDropPlace($('#folder'), () => dragged.spot !== chosen && !isFolder(idOf(dragged)), (what) => putIn(idOf(what), chosen));

// Also follows the phone, because someone can choose another profile there.
async function load() {
  await saving;
  const before = changes;
  try {
    const setup = await (await fetch('/api/setup')).json();
    if (before !== changes || dragged) return undefined; // something was changed here in the meantime
    if (version && version !== setup.version) return location.reload(); // the deck was updated
    const first = !version;
    ({ version, standard, iconSizes, mostInside, colours, fits, names, rest, town, source, logos: examples, own } = setup);
    if (first) {
      for (const { id, ...about } of setup.functions) functions.set(id, about);
      for (const slider of document.querySelectorAll('[type="range"]')) Object.assign(slider, { min: iconSizes.least, max: iconSizes.most });
      $('#colours').replaceChildren(...makeColours('colour', colours, paint));
      $('#others').replaceChildren(...makeColours('other', [DARK, ...colours], paintOther));
      $('#bars').replaceChildren(...makeColours('bar', [DARK, ...colours], paintBar));
      $('#fits').replaceChildren(...makeWays('fit', fits, () => 'The cover has a new look'));
      const longName = () => functions.get(picked(layout.buttons).id).long;
      $('#names').replaceChildren(...makeWays('names', names, longName));
      $('#rest').replaceChildren(...makeWays('rest', rest, () => `${longName()}, when it still doesn't fit`));
      await Promise.all(setup.functions.map(({ picture, logo }) => picture || logo).filter(Boolean).map((logo) => new Promise((resolve) => {
        const image = Object.assign(new Image(), { onload: () => { logos.add(logo); resolve(); }, onerror: resolve });
        image.src = addressOf(logo);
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
