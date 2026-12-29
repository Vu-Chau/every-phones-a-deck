import { MICROPHONES } from './config.js';
import { goToDota, newClaudeChat, switchMicrophone, toggleMicrophones, toggleScreen, watch } from './pc.js';

const MUTE = {
  on: { state: 'on', label: 'Mics on', hint: 'Tap to mute all' },
  muted: { state: 'muted', label: 'Mics muted', hint: 'Tap to unmute all' },
  none: { state: 'none', label: 'No mic', hint: 'None is connected' },
};

const SCREEN = {
  on: { state: 'on', label: 'PC screen on', hint: 'Tap to turn off' },
  off: { state: 'off', label: 'PC screen off', hint: 'Tap to turn on' },
};

// number: 1 for the first microphone in the settings, 2 for the second, 0 for any other
function microphoneLook(number) {
  const current = MICROPHONES[number - 1];
  const next = MICROPHONES[number % MICROPHONES.length];
  return { label: current ? `${current.name} mic` : 'Other mic', hint: `Tap for ${next.name.toLowerCase()}` };
}

// The complete list of things the phone may trigger. The phone only ever sends an id from here.
// `run` does the real work on the PC. Without it, a button only says what it would do.
// `watch` keeps the button in step with the PC by calling `show` with a new look.
export const ACTIONS = [
  {
    id: 'mute',
    label: 'Microphones',
    hint: 'Mute or unmute all',
    run: toggleMicrophones,
    watch: (show) => watch('mics', (now) => show(MUTE[now] || {})),
  },
  {
    id: 'switch-mic',
    label: 'Switch microphone',
    hint: 'Changes the Windows default',
    ...(MICROPHONES.length < 2 ? { would: 'Not set up, see README' } : {
      run: switchMicrophone,
      watch: (show) => watch('default', (now) => show(now === undefined ? {} : microphoneLook(Number(now)))),
    }),
  },
  { id: 'claude', label: 'New Claude chat', hint: 'Opens on the PC', run: newClaudeChat },
  { id: 'dota', label: 'Dota 2', hint: 'Go to the game', run: goToDota },
  {
    id: 'screen',
    label: 'PC screen',
    hint: 'Off or on',
    run: toggleScreen,
    watch: (show) => watch('screen', (now) => show(SCREEN[now] || {})),
  },
];
