// The music player: what is playing on the PC, with its picture, and buttons for back, pause and next.
// As everywhere on the deck there is little to miss: a tap next to the three buttons pauses or plays.
const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);
const { iconOf } = await import(`/tile.js${new URL(import.meta.url).search}`);
const { makeLine } = await import(`/line.js${new URL(import.meta.url).search}`);

const ANSWER_MS = 2500;
const OPENS_WITHIN_MS = 15000; // a player that has to start first
const make = (tag, className) => Object.assign(document.createElement(tag), { className });

// 83 seconds is 1:23
function clock(seconds) {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  const two = (number) => String(number).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

// While nothing plays, it shows a list of songs to choose from. `onPress` gets 'previous', 'play', 'next'
// or the id of one of those.
export function makePlayer({ id, span, onPress }) {
  const element = make('div', 'player');
  element.dataset.span = span;
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Music player');
  const cover = make('span', 'cover');
  const words = make('span', 'words');
  const title = make('b', '');
  const artist = make('span', 'artist');
  const time = make('span', 'time');
  words.append(title, artist, time);
  const [previous, play, next] = ['previous', 'play', 'next'].map((what) => {
    const button = Object.assign(make('button', what), { type: 'button' });
    button.dataset.what = what;
    return button;
  });
  previous.append(drawIcon('previous'));
  previous.setAttribute('aria-label', 'Previous');
  next.append(drawIcon('next'));
  next.setAttribute('aria-label', 'Next');
  const songs = make('div', 'songs');
  element.append(cover, words, previous, play, next, songs);

  let now = {};
  const hasSong = () => now.state === 'playing' || now.state === 'paused';
  let shownCover;
  let answering;
  let expecting;
  let heard; // when the PC last said where the song is, by this phone's own clock
  let shownLogo;
  const artistLine = makeLine(artist, { space: words, wraps: false });
  const titleLine = makeLine(title, { space: words });

  function drawState(state) {
    element.dataset.state = state || '';
    const other = state !== 'playing' && now.otherColour; // chosen for when it is silent, so it isn't darker then
    element.dataset.colour = other || now.colour;
    element.classList.toggle('lit', Boolean(other));
    play.replaceChildren(drawIcon(state === 'playing' ? 'pause' : 'resume'));
    play.setAttribute('aria-label', state === 'playing' ? 'Pause' : 'Play');
  }
  function drawWords() {
    artistLine.show(hasSong() ? now.artist : 'Start a song on the PC', now);
    titleLine.show(hasSong() ? now.label : 'Nothing is playing', now);
  }
  function drawTime() {
    const { length, position, rate, state } = now;
    const at = state === 'playing' ? position + ((performance.now() - heard) / 1000) * rate : position;
    const text = hasSong() && length && !answering ? `${clock(Math.min(at, length))}/${clock(length)}` : '';
    const wider = text.length !== time.textContent.length;
    time.textContent = text;
    if (wider) artistLine.fit(); // it has another space now
  }
  function drawLogo() {
    if (now.logo === shownLogo) return;
    shownLogo = now.logo;
    element.querySelector('.logo')?.remove();
    if (!shownLogo) return;
    const logo = Object.assign(new Image(), { className: 'logo', alt: '', draggable: false, src: `/pictures/${shownLogo}.png` });
    logo.onerror = () => logo.remove(); // the program isn't on this PC
    element.append(logo);
  }
  const ticking = setInterval(() => {
    if (element.isConnected) drawTime();
    else clearInterval(ticking); // the deck was drawn again, with another player
  }, 250);
  function drawCover() {
    if (now.cover === shownCover && cover.hasChildNodes()) return;
    shownCover = now.cover;
    if (!shownCover) return cover.replaceChildren(drawIcon('music'));
    const image = Object.assign(new Image(), { alt: '', draggable: false });
    const wanted = shownCover;
    image.onload = () => {
      if (shownCover !== wanted) return;
      const behind = Object.assign(image.cloneNode(), { className: 'behind' }); // for blurred edges
      cover.replaceChildren(behind, image);
      element.style.setProperty('--ratio', image.naturalWidth / image.naturalHeight || 1);
    };
    image.onerror = () => { if (shownCover === wanted) cover.replaceChildren(drawIcon('music')); };
    image.src = `/api/cover?of=${id}&n=${wanted}`;
    return undefined;
  }

  // The songs to choose from. A finger scrolls through them when they don't all fit.
  let shownSongs = '';
  let tiles = new Map(); // id -> { tile, say }
  let waiting;
  function drawSongs() {
    const list = now.songs;
    element.classList.toggle('choosing', Boolean(list));
    const wanted = JSON.stringify([list, now.names, now.rest]);
    if (!list || wanted === shownSongs) return;
    shownSongs = wanted;
    const before = waiting;
    stopWaiting();
    songs.classList.toggle('scrolls', list.length > (span > 1 ? 4 : 2));
    tiles = new Map(list.map((song) => {
      const tile = Object.assign(make('button', 'song'), { type: 'button' });
      tile.dataset.what = song.id;
      const picture = make('span', 'picture');
      picture.append(iconOf({ picture: song.id === 'open' && now.logo, icon: song.icon || 'music' }));
      if (song.cover) {
        const image = Object.assign(new Image(), { className: 'cover-of', alt: '', draggable: false, loading: 'lazy', src: `/api/cover?of=${id}&song=${song.id}` });
        image.onerror = () => image.remove();
        picture.append(image);
      }
      const names = make('span', 'names');
      const [name, by] = [make('b', ''), make('span', 'artist')];
      names.append(name, ...(song.detail ? [by] : []));
      tile.append(picture, names);
      const nameLine = makeLine(name, { space: names });
      const byLine = makeLine(by, { space: names, wraps: false });
      const say = (text = song.label) => nameLine.show(text, now);
      return [song.id, { tile, say, draw() { say(); byLine.show(song.detail || '', now); } }];
    }));
    songs.replaceChildren(...[...tiles.values()].map(({ tile }) => tile));
    for (const { draw } of tiles.values()) draw();
    if (before) tellOn(before.choice, before.text, before.until - performance.now());
  }
  function stopWaiting() {
    clearTimeout(waiting?.timer);
    waiting?.tile.classList.remove('waits');
    waiting?.say();
    waiting = undefined;
  }
  // Shows on the song that was chosen what happens to it.
  function tellOn(choice, text, time) {
    stopWaiting();
    const one = tiles.get(choice);
    if (!one) return;
    waiting = { ...one, choice, text, until: performance.now() + time, timer: setTimeout(stopWaiting, time) };
    one.tile.classList.add('waits');
    one.say(text);
  }

  function tap(event) {
    const what = event.target.closest('button')?.dataset.what || 'play';
    if (now.songs && what === 'play') return undefined; // between two songs
    if (what === 'play' && hasSong()) { // shows it right away, and what Windows says a moment later
      drawState(element.dataset.state === 'playing' ? 'paused' : 'playing');
      clearTimeout(expecting);
      expecting = setTimeout(() => drawState(now.state), ANSWER_MS);
    }
    return onPress(what);
  }

  return {
    element,
    tap,
    look(look) {
      now = look;
      heard = performance.now();
      element.dataset.fit = now.fit || 'crop';
      element.style.setProperty('--icon', (now.iconSize || 100) / 100);
      clearTimeout(expecting);
      drawState(now.state);
      drawCover();
      drawLogo();
      if (!now.songs) stopWaiting();
      drawSongs();
      if (!answering) drawWords();
      drawTime();
    },
    opening(choice) {
      if (now.songs) tellOn(choice, 'Opening…', OPENS_WITHIN_MS);
    },
    answer(message) {
      if (!message) return;
      if (now.songs) {
        tellOn(waiting?.choice, message, ANSWER_MS);
        return;
      }
      time.textContent = '';
      artistLine.show('', now);
      titleLine.show(message, { names: 'shrink' });
      clearTimeout(answering);
      answering = setTimeout(() => { answering = undefined; drawWords(); }, ANSWER_MS);
    },
  };
}
