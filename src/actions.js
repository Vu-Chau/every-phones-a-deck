import { MICROPHONES } from './config.js';
import { goTo, open, simple, switchMicrophone, toggleMicrophones, toggleScreen, watch } from './pc.js';

const MUTE = {
  on: { state: 'on', label: 'Mics on', icon: 'mic' },
  muted: { state: 'off', label: 'Mics muted', icon: 'mic-off' },
  none: { state: 'off', label: 'No mic', icon: 'mic-off' },
};
const SCREEN = {
  on: { state: 'on', label: 'PC screen on', icon: 'screen' },
  off: { state: 'off', label: 'PC screen off', icon: 'screen-off' },
};
const soundLook = (now) => {
  if (now === undefined) return {};
  return now === 'muted' ? { state: 'off', label: 'Sound muted', icon: 'sound-off' } : { state: 'on', label: `Sound ${now}%` };
};

// The complete list of things the phone may trigger, in the order of the screen. The phone only
// ever sends an id from here.
// - `run` does the real work on the PC. Without it, a button only says what it `would` do.
// - `watch` keeps the button in step with the PC by calling `show` with a new look.
// - `quick` buttons count every tap, also while the last one is still running.
// - `picture` is the program's own icon, if this PC has it. Otherwise the phone draws `icon`.
export const ACTIONS = [
  { id: 'mute', label: 'Microphones', icon: 'mic', run: toggleMicrophones, watch: (show) => watch('mics', (now) => show(MUTE[now] || {})) },
  { id: 'screen', label: 'PC screen', icon: 'screen', run: toggleScreen, watch: (show) => watch('screen', (now) => show(SCREEN[now] || {})) },
  { id: 'dota', label: 'Dota 2', icon: 'game', picture: 'dota', run: () => goTo('dota', "Dota 2 isn't open") },
  { id: 'remote', label: 'Remote Desktop', icon: 'remote', picture: 'remote', run: () => goTo('remote', "Remote Desktop isn't open") },
  { id: 'edge', label: 'Edge', icon: 'globe', picture: 'edge', run: () => open('edge') },

  { id: 'previous', label: 'Previous', icon: 'previous', quick: true, run: () => simple('previous') },
  { id: 'play', label: 'Play or pause', icon: 'play', quick: true, run: () => simple('play') },
  { id: 'next', label: 'Next', icon: 'next', quick: true, run: () => simple('next') },
  { id: 'files', label: 'Files', icon: 'folder', picture: 'files', run: () => open('files') },
  { id: 'last-window', label: 'Last window', icon: 'windows', run: () => simple('last-window', 'No other window') },

  { id: 'quieter', label: 'Quieter', icon: 'quieter', quick: true, run: () => simple('quieter') },
  { id: 'louder', label: 'Louder', icon: 'louder', quick: true, run: () => simple('louder') },
  { id: 'sound', label: 'Sound', icon: 'sound', run: () => simple('sound'), watch: (show) => watch('sound', (now) => show(soundLook(now))) },
  { id: 'desktop', label: 'Show desktop', icon: 'desktop', run: () => simple('desktop') },
  { id: 'screenshot', label: 'Screenshot', icon: 'screenshot', run: () => simple('screenshot') },
];

// number: 1 for the first microphone in the settings, 2 for the second, 0 for any other
const microphoneLook = (number) => ({ label: MICROPHONES[number - 1] ? `${MICROPHONES[number - 1].name} mic` : 'Other mic' });

// Finished buttons that are not on the phone right now, so the phone can't trigger them.
// To use one, move it into the list above.
export const SPARE = [
  { id: 'switch-mic', label: 'Switch microphone', icon: 'mic', run: switchMicrophone, watch: (show) => watch('default', (now) => show(now === undefined ? {} : microphoneLook(Number(now)))) },
];
