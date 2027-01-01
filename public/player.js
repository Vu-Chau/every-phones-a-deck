// The music player: what is playing on the PC, with its picture, and buttons for back, pause and next.
// As everywhere on the deck there is little to miss: a tap next to the three buttons pauses or plays.
const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);
const { iconOf, startsNow } = await import(`/tile.js${new URL(import.meta.url).search}`);
const { makeLine } = await import(`/line.js${new URL(import.meta.url).search}`);

const ANSWER_MS = 2500;
const OPENS_WITHIN_MS = 15000; // a player that has to start first
const SECOND_TAP_MS = 700;
const QUEUE_CLOSES_AFTER_MS = 20000; // without a touch
const make = (tag, className) => Object.assign(document.createElement(tag), { className });

// 83 seconds is 1:23
function clock(seconds) {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  const two = (number) => String(number).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

// While nothing plays, it shows a list of songs to choose from, and holding it shows the playlists if the
// program is open. While something plays or is paused, holding it shows the songs that come next. When someone
// chose that one tap opens the closed program, it is one large button for that, and holding it shows the list
// of songs. `onPress` gets 'previous', 'play', 'next', 'queue' or 'playlists' to ask for those, or the id of
// what someone chose. It returns what the PC answers.
export function makePlayer({ id, span: cells, high = 1, onPress }) {
  const element = make('div', 'player');
  const span = Math.min(cells, 3); // from three on, everything fits side by side
  const onTop = high > 1 && span < 3; // the cover
  element.dataset.span = span;
  element.classList.toggle('on-top', onTop);
  element.style.setProperty('--cells', cells);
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
  const back = Object.assign(make('button', 'back'), { type: 'button' });
  back.dataset.what = 'back';
  back.setAttribute('aria-label', 'Back to the player');
  const from = make('span', 'from'); // the name of the playlist
  back.append(drawIcon('back'), from);
  const progress = make('span', 'progress'); // a thin line for how far the song is
  progress.append(make('span', ''));
  element.append(cover, words, progress, previous, play, next, back, songs);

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
    progress.hidden = !hasSong() || !length;
    progress.style.setProperty('--at', length ? Math.min(Math.max(at / length, 0), 1) : 0);
    const text = hasSong() && length && !answering ? `${clock(Math.min(at, length))}/${clock(length)}` : '';
    const wider = text.length !== time.textContent.length;
    time.textContent = text;
    if (wider) artistLine.fit(); // it has another space now
  }
  function drawLogo() {
    const shows = hasSong() && now.logo !== undefined && (now.logo || now.cover); // without a cover, there is a note already
    const wanted = shows ? `${now.logo} ${now.logoIcon}` : '';
    if (wanted === shownLogo) return;
    shownLogo = wanted;
    element.querySelector('.logo')?.remove();
    if (!wanted) return;
    const logo = make('span', 'logo'); // of the program that plays, or our drawing when this PC doesn't have that
    logo.append(iconOf({ picture: now.logo, icon: now.logoIcon || 'music' }));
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
  // While the songs that come next are shown, or the playlists: { kind, from, list, at, before, during }. `before` is
  // what the arrow goes back to, and `during` says that the playlists were opened while a song played.
  let queue;
  let closing;
  let shownSongs = '';
  let tiles = new Map(); // id -> { tile, say }
  let held = false; // whether the songs are shown because someone held the button that opens the program
  let grewAt = -Infinity; // when that button turned into the list
  const isOpener = () => Boolean(now.songs) && startsNow(now) && !held;
  const withoutOpener = () => (held ? now.songs?.filter((song) => song.id !== 'open') : now.songs); // the tap before did that
  function opener() {
    const open = now.songs.find((song) => song.id === 'open');
    return [{ ...open, detail: now.songs.length > 1 ? 'Hold for your songs' : '' }];
  }
  let waiting;
  function drawSongs() {
    const list = isOpener() ? opener() : queue?.list || withoutOpener();
    element.classList.toggle('choosing', Boolean(list));
    element.classList.toggle('queue', Boolean(queue));
    const wanted = JSON.stringify([list, now.names, now.rest, now.logo]);
    if (!list || wanted === shownSongs) return;
    shownSongs = wanted;
    const before = waiting;
    stopWaiting();
    if (songs.classList.contains('opener') && !isOpener()) grewAt = performance.now();
    songs.classList.toggle('opener', isOpener());
    songs.classList.toggle('scrolls', Boolean(queue) || list.length > (span > 1 ? 4 : 2));
    tiles = new Map(list.map((song) => {
      const tile = Object.assign(make('button', 'song'), { type: 'button' });
      tile.dataset.what = song.id;
      tile.classList.toggle('first', song.id === 'whole'); // no song, so it looks different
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
  // The one that plays is lit. The same song can be in the list twice, so the next one from here on.
  function markPlaying() {
    if (queue?.kind !== 'queue') return;
    const isIt = ({ label }) => label === now.label;
    const later = queue.list.findIndex((song, i) => i >= queue.at && isIt(song));
    const at = later < 0 ? queue.list.findIndex(isIt) : later;
    for (const { tile } of tiles.values()) tile.classList.toggle('plays', tile.dataset.what === queue.list[at]?.id);
    queue.at = Math.max(at, 0);
  }
  function closeAfter(time) {
    clearTimeout(closing);
    if (queue || held) closing = setTimeout(closeQueue, time);
  }
  const closeLater = () => closeAfter(QUEUE_CLOSES_AFTER_MS);
  function closeQueue() {
    clearTimeout(closing);
    queue = undefined;
    held = false;
    drawSongs();
    drawWords();
  }
  function holdOpener() {
    held = true;
    drawSongs();
    closeLater();
  }
  function showPlaylists(next) {
    queue = { kind: 'playlists', ...next };
    from.textContent = queue.from || '';
    drawSongs();
    songs.scrollTop = queue.scrolled || 0;
    closeLater();
    return queue;
  }
  async function openPlaylists(during = false) {
    const line = (label) => showPlaylists({ during, list: [{ id: 'play', label, icon: 'music' }] }); // 'play' does nothing here
    const mine = line('Reading your playlists…');
    const answer = await onPress('playlists');
    if (queue !== mine) return; // someone went back, or a song plays now
    if (answer?.list) return void showPlaylists({ ...answer, during });
    line(answer?.message || 'The PC doesn’t answer');
    closeAfter(ANSWER_MS);
  }
  async function openQueue() {
    titleLine.show('Reading the playlist…', { names: 'shrink' });
    const answer = await onPress('queue');
    if (!answer?.list || !hasSong()) {
      if (!answering) drawWords();
      return;
    }
    queue = { kind: 'queue', list: answer.list, at: 0 };
    from.textContent = answer.from || '';
    drawSongs();
    drawWords();
    markPlaying();
    songs.scrollTop = tiles.get(queue.list[queue.at].id).tile.offsetTop - songs.offsetTop;
    closeLater();
  }
  async function choose(what) {
    const mine = queue;
    if (what === 'back' && mine.kind === 'queue') return openPlaylists(true);
    if (what === 'back') return mine.before ? showPlaylists(mine.before) : closeQueue();
    if (what === 'play') return undefined; // between two songs
    const answer = await onPress(what);
    if (queue !== mine) return undefined; // someone went back meanwhile
    if (answer?.list) return showPlaylists({ ...answer, during: mine.during, before: { ...mine, scrolled: songs.scrollTop } }); // the songs of a playlist
    if (answer && !answer.message && (mine.kind === 'queue' || mine.during)) closeQueue(); // the others go when a song plays
    return undefined;
  }
  songs.addEventListener('scroll', closeLater);
  element.addEventListener('pointerdown', closeLater);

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
    if (queue) return choose(what);
    if (now.songs && what === 'play') return undefined; // between two songs
    if (now.songs && performance.now() - grewAt < SECOND_TAP_MS) return undefined; // it was meant for the button that was there before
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
    canHold: () => !queue && (hasSong() || Boolean(now.playlists) || (isOpener() && now.songs.length > 1)),
    hold: () => (isOpener() ? holdOpener() : hasSong() ? openQueue() : openPlaylists()),
    look(look) {
      now = look;
      heard = performance.now();
      element.dataset.fit = now.fit || 'crop';
      element.style.setProperty('--icon', (now.iconSize || 100) / 100);
      const [songSize, artistSize] = [now.songSize, now.artistSize].map((size) => (size || 100) / 100);
      element.style.setProperty('--song-size', songSize);
      element.style.setProperty('--artist-size', artistSize);
      // Larger names get more of the height, and the three buttons under them less.
      const more = Math.min(1.6, Math.max(1, songSize * 0.53 + artistSize * 0.47));
      element.style.gridTemplateRows = onTop ? `4.6fr ${2.5 * more}fr ${4.9 - 2.5 * more}fr` : `${2 * more}fr ${5 - 2 * more}fr`;
      clearTimeout(expecting);
      drawState(now.state);
      drawCover();
      drawLogo();
      if (!now.songs && !queue) stopWaiting();
      const stays = queue?.kind === 'queue' || queue?.during ? hasSong() : now.playlists;
      if (queue && !stays) closeQueue();
      if (!startsNow(now)) held = false;
      drawSongs();
      markPlaying();
      if (!answering) drawWords();
      drawTime();
    },
    opening(choice) {
      if (now.songs || queue) tellOn(choice, 'Opening…', OPENS_WITHIN_MS);
    },
    answer(message) {
      if (!message) return;
      if (now.songs || queue) {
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
