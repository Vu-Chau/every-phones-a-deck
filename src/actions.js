import { MICROPHONES, RECENT_FILE, SPEAKERS_FILE, TIMER_FILE, WEATHER_FILE } from './config.js';
import { shown } from './layout.js';
import { createMusic } from './music.js';
import { announce, goTo, NO_SPEAKERS, playInPlaylist, playInQueue, playSong, power as goOff, readPlaylist, readPlaylists, readQueue, setVolume, simple, start, switchMicrophone, toggleMicrophones, toggleScreen, useSpeakers, warn, watch } from './pc.js';
import { createPower } from './power.js';
import { createPlaylists, createQueue, isInPlaylists, isInQueue } from './queue.js';
import { createRecent } from './recent.js';
import { createSpeakers } from './speakers.js';
import { createTimer } from './timer.js';
import { createVolumeBar } from './volume-bar.js';
import { createWeather } from './weather.js';

const MUTE = {
  on: { state: 'on', label: 'Mics on', icon: 'mic' },
  muted: { state: 'off', label: 'Mics muted', icon: 'mic-off' },
  none: { state: 'off', label: 'No mic', icon: 'mic-off' },
};
const SCREEN = {
  on: { state: 'on', label: 'PC screen on', icon: 'screen' },
  off: { state: 'off', label: 'PC screen off', icon: 'screen-off' },
};
// UniKey, the program to type Vietnamese
const UNIKEY = {
  on: { state: 'on', label: 'Vietnamese', icon: 'key-v' },
  off: { state: 'off', label: 'English', icon: 'key-e' },
  closed: { state: 'closed' },
};
const soundLook = (now) => {
  if (now === undefined) return {};
  return now === 'muted' ? { state: 'off', label: 'Sound muted', icon: 'sound-off' } : { state: 'on', label: `Sound ${now}%` };
};
// now: the level, such as "40", or "40 muted"
const volumeLook = (now) => {
  if (now === undefined) return {};
  const [level, muted] = now.split(' ');
  return { level: Number(level), state: muted ? 'off' : 'on' };
};
// 'quieter' or 'louder' for one step, 'sound' to mute or not, or a level from 0 to 100. The PC's screen shows
// it, with the song that plays, as far as the music player knows it.
const volumeBar = createVolumeBar();
export const showVolume = (layout) => volumeBar.show(music.now(), music.picture(), layout.get().barColour);
function changeVolume(what, layout) {
  const isLevel = /^(?:\d{1,2}|100)$/.test(what);
  if (!isLevel && !['quieter', 'louder', 'sound'].includes(what)) return 'Nothing to choose';
  showVolume(layout);
  return isLevel ? setVolume(Number(what)) : simple(what, NO_SPEAKERS);
}
// number: 1 for the first microphone in the settings, 2 for the second, 0 for any other
const microphoneLook = (number) => ({ label: MICROPHONES[number - 1] ? `${MICROPHONES[number - 1].name} mic` : 'Other mic' });

// A program. A tap goes to it when it is open. While it is closed, its button has a small triangle: a tap
// on that, or holding the button, makes the button grow, with a Start in it. In the app on the PC someone
// can choose that a normal tap starts it instead.
// The names are in pc/programs.ahk.
const program = ({ id, needs, ...looks }) => ({
  id,
  about: 'Goes to it. The triangle starts it',
  picture: id,
  colour: 'paper',
  ...looks,
  run: () => goTo(id, { 3: `${looks.label} isn't open` }),
  start: () => start(id, { 3: `${needs || looks.label} isn't on this PC`, 4: `${looks.label} is starting` }),
  watch: (show) => watch(id, (now) => show(['closed', 'missing'].includes(now) ? { state: 'closed' } : {})),
});

// The set of buttons on the phone. With more than one, the button carries the name of the one that is
// on the phone, and the triangle lets someone choose another.
function profileLook({ active, profiles }) {
  if (profiles.length < 2) return {};
  const list = profiles.map(({ id, name }) => ({ id, label: name }));
  return { label: list.find(({ id }) => id === active).label, choices: { question: 'Choose a profile', now: active, list } };
}

// The music player. It shows what is playing on the PC, and has three buttons of its own. While nothing
// plays, Windows has nothing to continue. So it then offers the last songs from YouTube Music instead,
// if that is an app on this PC. Choosing one opens the app if needed, because that is what it says. While
// something plays or is paused, holding the player asks for the 'queue': the songs that come next, and the arrow
// there for the 'playlists' in the app's menu. While the app is open and nothing plays, holding asks for the
// playlists at once. Someone can choose that a tap opens the closed app first. The songs are then there when the
// player is held.
const PLAYER = 'YouTube Music';
let showMusic = () => {};
const recent = createRecent({ file: RECENT_FILE });
const music = createMusic({ show: (look) => showMusic(look), program: PLAYER, recent });
const queue = createQueue({ read: readQueue, play: playInQueue, resume: () => simple('play') });
const playlists = createPlaylists({ read: readPlaylists, open: readPlaylist, play: playInPlaylist });
let opening = false;
async function openMusic(work) {
  if (opening) return 'Already opening it';
  opening = true;
  try {
    return await work({ 3: `${PLAYER} isn't on this PC` });
  } finally {
    opening = false;
  }
}
async function playMusic(what) {
  if (['previous', 'play', 'next'].includes(what)) return music.canChoose() ? 'Choose a song' : simple(what);
  if (what === 'queue') return queue.list(music.now());
  if (isInQueue(what)) return queue.choose(what, music.now());
  if (what === 'playlists') return playlists.list();
  if (isInPlaylists(what)) return openMusic(() => playlists.choose(what));
  if (what === 'open') return openMusic((says) => start('youtube-music', says));
  const song = what === 'liked' ? { list: 'LM' } : recent.find(what);
  return song ? openMusic((says) => playSong('youtube-music', song, says)) : 'This song is gone';
}
function watchMusic(show, { layout }) {
  showMusic = show;
  watch('youtube-music', music.follows);
  layout.follow(() => {
    const player = layout.get().buttons.find((button) => button?.id === 'music');
    if (player) {
      recent.keep(player.recent !== false);
      music.offerLiked(player.liked !== false);
    }
    music.follow(shown(layout.get()).includes('music'));
    music.tell();
  });
}

// The weather. The town is chosen in the app on the PC.
export const weather = createWeather({ file: WEATHER_FILE });
function watchWeather(show, { layout, log }) {
  weather.start({ show, log });
  layout.follow(() => weather.follow(shown(layout.get()).includes('weather')));
}

const power = createPower({ act: goOff, warn });
const timer = createTimer({ file: TIMER_FILE, announce, warn: (...what) => warn('shut-down', ...what), shutDown: async () => (await simple('shut-down', '', "Windows doesn't allow it")) });

const speakers = createSpeakers({ file: SPEAKERS_FILE, use: useSpeakers });

// The complete list of things the phone may trigger. Which of them are on the phone, and where, is
// chosen in the app on the PC. The phone only ever sends an id, and only one that is on it works.
// - `run` does the real work on the PC. Without it, a button only says what it `would` do.
// - `start` is what the Start inside a grown button does.
// - `choose` does the same for a button with several things to choose from. It gets the chosen id.
// - `watch` keeps the button in step with the PC by calling `show` with a new look.
// - `quick` buttons count every tap, also while the last one is still running.
// - `picture` is the program's own icon, if this PC has it. Otherwise the page draws `icon`. Someone can choose
//   another logo for every button. So what `icon` says should also be in the label or the colour. Only the sky of
//   the weather isn't.
// - `colour` is the one it has until someone chooses another, from COLOURS. A button that is off is dark.
//   With `other`, someone can choose a colour for that too, and it says when that is.
// - `wide` is how many spots it likes to have, side by side, and `least` how many it needs. `player` makes it look like a music player,
//   `cover` gives the picture for that, and `logo` is a program's own icon in its corner. `slider` makes it a bar
//   to slide, with two buttons.
// - `town` lets someone choose a town for it in the app.
// - `canStay` lets someone choose that the mouse and the keyboard don't turn the screen on, see screen.js.
// - `long` is for a button whose text can be too long, and says which text. It lets someone choose from
//   NAMES and REST.
export const ACTIONS = [
  { id: 'mute', label: 'Microphones', about: 'Mutes or unmutes all microphones', icon: 'mic', colour: 'amber', other: 'When muted', run: toggleMicrophones, watch: (show) => watch('mics', (now) => show(MUTE[now] || {})) },
  { id: 'switch-mic', label: 'Switch microphone', about: 'Changes to your other microphone', icon: 'mic', colour: 'ochre', run: switchMicrophone, watch: (show) => watch('default', (now) => show(now === undefined ? {} : microphoneLook(Number(now)))) },
  { id: 'screen', label: 'PC screen', about: "Turns the PC's screen off or on", icon: 'screen', colour: 'steel', other: 'When off', canStay: true, run: ({ layout }) => toggleScreen(Boolean(layout.get().buttons.find((button) => button?.id === 'screen')?.stays)), watch: (show) => watch('screen', (now) => show(SCREEN[now] || {})) },
  { id: 'unikey', label: 'UniKey', about: 'Types Vietnamese or English', icon: 'key-v', colour: 'steel', other: 'On English', run: () => simple('unikey', "UniKey isn't open", 'UniKey runs as administrator'), start: () => simple('start-unikey', "UniKey isn't on this PC"), watch: (show) => watch('unikey', (now) => show(UNIKEY[now] || {})) },
  { id: 'power', label: 'Power', about: 'Shut down, restart or sleep', icon: 'power', colour: 'steel', run: power.tap, choose: power.choose, watch: (show, tools) => power.start({ show, ...tools }) },
  { id: 'timer', label: 'Shut down later', about: 'In an hour, or at a time you choose', icon: 'timer', colour: 'amber', other: 'When not set', run: async () => 'Choose a time', choose: timer.choose, watch: (show, tools) => timer.start({ show, ...tools }) },
  { id: 'lock', label: 'Lock PC', about: 'Windows asks for your sign-in', icon: 'lock', colour: 'steel', run: () => simple('lock') },

  program({ id: 'dota', label: 'Dota 2', icon: 'game', needs: 'Steam' }),
  program({ id: 'remote', label: 'Remote Desktop', icon: 'remote' }),
  program({ id: 'edge', label: 'Edge', icon: 'globe' }),
  program({ id: 'chrome', label: 'Chrome', icon: 'globe' }),
  program({ id: 'facebook', label: 'Facebook', icon: 'globe' }),
  program({ id: 'files', label: 'Files', about: 'Goes to your folders', icon: 'folder' }),

  { id: 'music', label: 'Music player', about: 'What is playing, on two spots or more', icon: 'music', colour: 'youtube', other: 'When paused', long: 'Long names', wide: 3, least: 2, player: true, logo: 'youtube-music', quick: true, run: () => playMusic('play'), start: () => playMusic('open'), choose: playMusic, cover: (song) => (song ? recent.picture(song) : music.picture()), watch: watchMusic },
  { id: 'previous', label: 'Previous', about: 'Goes back a song or video', icon: 'previous', colour: 'petrol', quick: true, run: () => simple('previous') },
  { id: 'play', label: 'Play or pause', about: 'Music or video', icon: 'play', colour: 'petrol', quick: true, run: () => simple('play') },
  { id: 'next', label: 'Next', about: 'Skips to the next song or video', icon: 'next', colour: 'petrol', quick: true, run: () => simple('next') },

  { id: 'quieter', label: 'Quieter', about: 'Turns the sound down a little', icon: 'quieter', colour: 'wine', quick: true, bar: true, run: ({ layout }) => changeVolume('quieter', layout) },
  { id: 'louder', label: 'Louder', about: 'Turns the sound up a little', icon: 'louder', colour: 'wine', quick: true, bar: true, run: ({ layout }) => changeVolume('louder', layout) },
  { id: 'volume', label: 'Volume', about: 'A bar to slide, with Quieter and Louder', icon: 'volume', colour: 'wine', other: 'When muted', wide: 2, least: 2, slider: true, quick: true, bar: true, run: ({ layout }) => changeVolume('sound', layout), choose: (what, { layout }) => changeVolume(what, layout), watch: (show) => watch('volume', (now) => show(volumeLook(now))) },
  { id: 'sound', label: 'Sound', about: "Mutes or unmutes the PC's sound", icon: 'sound', colour: 'wine', other: 'When muted', bar: true, run: ({ layout }) => changeVolume('sound', layout), watch: (show) => watch('sound', (now) => show(soundLook(now))) },
  { id: 'speakers', label: 'Speakers', about: 'Changes to the ones you used before', icon: 'speakers', colour: 'wine', long: 'Long speaker name', run: () => speakers.back(), choose: (id) => speakers.choose(id), watch: (show) => watch('speakers', (now) => show(speakers.read(now))) },

  { id: 'weather', label: 'Weather', about: 'Temperature, and the chance of rain', icon: 'sun-cloud', colour: 'petrol', town: true, long: 'Long town name', run: async () => weather.tell(), watch: watchWeather },
  { id: 'profile', label: 'Profile', about: 'Changes to your next set of buttons', icon: 'profile', colour: 'ochre', long: 'Long profile name', quick: true, run: ({ layout }) => (layout.next() ? '' : 'Add one in the app on the PC'), choose: (id, { layout }) => (layout.set({ active: id }) ? '' : 'This profile is gone'), watch: (show, { layout }) => layout.follow(() => show(profileLook(layout.all()))) },
  { id: 'last-window', label: 'Last window', about: 'Goes back to the one before', icon: 'windows', colour: 'moss', run: () => simple('last-window', 'No other window') },
  { id: 'all-windows', label: 'All windows', about: 'Shows everything that is open', icon: 'grid', colour: 'moss', run: () => simple('all-windows') },
  { id: 'minimize', label: 'Minimize', about: 'Hides the window in front', icon: 'minimize', colour: 'moss', run: () => simple('minimize', 'No window in front') },
  { id: 'desktop', label: 'Show desktop', about: 'Hides all windows, or shows them', icon: 'desktop', colour: 'moss', run: () => simple('desktop', 'No window to bring back') },
  { id: 'screenshot', label: 'Screenshot', about: 'You pick a part of the screen', icon: 'screenshot', colour: 'moss', run: () => simple('screenshot') },
];

// The colours to choose from for a button. How they look is in public/tiles.css.
export const COLOURS = [
  ['amber', 'Yellow'], ['ochre', 'Brown'], ['youtube', 'YouTube Music red'], ['wine', 'Dark red'],
  ['moss', 'Green'], ['petrol', 'Blue-green'], ['steel', 'Grey-blue'], ['paper', 'Cream'],
].map(([id, name]) => ({ id, name }));

// How the cover can fill its space in the music player. The first one is the usual. How they look is in
// public/deck.css.
export const FITS = [
  { id: 'crop', name: 'Cropped' }, { id: 'blur', name: 'Blurred edges' }, { id: 'whole', name: 'Whole' }, { id: 'stretch', name: 'Stretched' },
];

// Two choices for a name that is too long for its space: its size, and what happens when it still
// doesn't fit. The first ones are the usual ways. public/line.js does it.
export const NAMES = [{ id: 'shrink', name: 'Shrink' }, { id: 'keep', name: 'Keep size' }];
export const REST = [{ id: 'wrap', name: 'Second line' }, { id: 'run', name: 'Running' }, { id: 'cut', name: 'Cut off' }];

// How the phone looks until something else is chosen in the app.
export const STANDARD = {
  columns: 5,
  rows: 3,
  buttons: [
    'mute', 'screen', 'dota', 'remote', 'edge',
    'music', null, null, 'files', 'profile',
    'quieter', 'louder', 'sound', 'desktop', 'screenshot',
  ].map((id) => id && { id, on: true }),
};
