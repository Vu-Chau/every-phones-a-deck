// The music player: what is playing on the PC, with its picture, and buttons for back, pause and next.
// As everywhere on the deck there is little to miss: a tap next to the three buttons pauses or plays.
const { drawIcon } = await import(`/icons.js${new URL(import.meta.url).search}`);

const ANSWER_MS = 2500;
const make = (tag, className) => Object.assign(document.createElement(tag), { className });

// 83 seconds is 1:23
function clock(seconds) {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  const two = (number) => String(number).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

// `onPress` gets 'previous', 'play' or 'next'.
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
  element.append(cover, words, previous, play, next);

  let now = {};
  let shownCover;
  let answering;
  let expecting;
  let heard; // when the PC last said where the song is, by this phone's own clock
  let shownLogo;

  function drawState(state) {
    element.dataset.state = state || '';
    play.replaceChildren(drawIcon(state === 'playing' ? 'pause' : 'resume'));
    play.setAttribute('aria-label', state === 'playing' ? 'Pause' : 'Play');
  }
  function drawWords() {
    title.textContent = now.state ? now.label : 'Nothing is playing';
    artist.textContent = now.state ? now.artist : 'Start a song on the PC';
  }
  function drawTime() {
    const { length, position, rate, state } = now;
    const at = state === 'playing' ? position + ((performance.now() - heard) / 1000) * rate : position;
    time.textContent = state && length && !answering ? `${clock(Math.min(at, length))}/${clock(length)}` : '';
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

  element.addEventListener('click', (event) => {
    const what = event.target.closest('button')?.dataset.what || 'play';
    if (what === 'play' && now.state) { // shows it right away, and what Windows says a moment later
      drawState(element.dataset.state === 'playing' ? 'paused' : 'playing');
      clearTimeout(expecting);
      expecting = setTimeout(() => drawState(now.state), ANSWER_MS);
    }
    onPress(what);
  });
  element.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    element,
    look(look) {
      now = look;
      heard = performance.now();
      element.dataset.colour = now.colour;
      element.dataset.fit = now.fit || 'crop';
      clearTimeout(expecting);
      drawState(now.state);
      drawCover();
      drawLogo();
      if (!answering) drawWords();
      drawTime();
    },
    answer(message) {
      if (!message) return;
      title.textContent = message;
      artist.textContent = '';
      time.textContent = '';
      clearTimeout(answering);
      answering = setTimeout(() => { answering = undefined; drawWords(); }, ANSWER_MS);
    },
  };
}
