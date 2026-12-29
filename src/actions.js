import { toggleMicrophones, watchMicrophones } from './pc.js';

const MICROPHONES = {
  on: { state: 'on', label: 'Mics on', hint: 'Tap to mute all' },
  muted: { state: 'muted', label: 'Mics muted', hint: 'Tap to unmute all' },
  none: { state: 'none', label: 'No mic', hint: 'None is connected' },
};

// The complete list of things the phone may trigger. The phone only ever sends an id from here.
// `run` does the real work on the PC. Without it, a button only says what it would do.
// `watch` keeps the button in step with the PC by calling `show` with a new look.
export const ACTIONS = [
  {
    id: 'mute',
    label: 'Microphones',
    hint: 'Mute or unmute all',
    run: toggleMicrophones,
    watch: (show) => watchMicrophones((now) => show(MICROPHONES[now] || {})),
  },
  { id: 'switch-mic', label: 'Switch microphone', hint: 'Headset or desk', would: 'Would switch microphone' },
  { id: 'claude', label: 'New Claude chat', hint: 'Opens on the PC', would: 'Would open a new chat' },
  { id: 'dota', label: 'Dota 2', hint: 'Go to the game', would: 'Would go to Dota 2' },
  { id: 'screen', label: 'PC screen', hint: 'Off or on', would: 'Would turn the screen off or on' },
];
