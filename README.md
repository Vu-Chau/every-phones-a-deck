# Phone deck

An old Android phone becomes a control panel for the PC: a screen full of our own buttons, like a stream controller but without fixed keys.

**Now:** the page opens on the phone (Android 11) through the cable and pairs by itself. It turns sideways and full screen on the first tap. Its five buttons mute or unmute all microphones, switch the microphone, open a new Claude chat, go to Dota 2 if it's open, and turn the PC screen off or on. The buttons for the microphones and the screen show how things are, also when that changes on the PC.

## Start it

1. In this folder, run `node src/start.js`. Keep that window open.
2. Plug the phone into the PC with a data cable. USB debugging must be on: Settings, About phone, tap Build number seven times, then Developer options, USB debugging.
3. The first time, the phone asks whether to allow this PC. Accept it.

The page should then open on the phone by itself, already paired. The first tap makes it full screen.

To stop it, close the window. The phone tool keeps running until `E:\Tools\platform-tools-37.0.3\adb.exe kill-server`.

## How it works

- `src/actions.js` is the complete list of what the phone may trigger. The phone sends only a name from that list.
- `pc/` holds the small AutoHotkey scripts that act on the PC. Muting, the screen and Dota 2 press F16, F15 and F14, so the user's own shortcut script (`switch_apps.ahk`) does the work and must be running. `watch-pc.ahk` only looks at the microphones and the screen, and stops when the deck stops.
- `settings.local.json` says which microphones to switch between. It stays out of git. `match` is a part of the name in the Windows sound settings: `{ "microphones": [{ "name": "Headset", "match": "..." }, { "name": "Desk", "match": "..." }] }`
- On trial, off by default: with `"moveClaudeCall": true` in `settings.local.json`, switching the microphone also tries to move a Claude call that is already running. The call keeps its microphone until that one disappears, so `pc/move-claude.ahk` hides the old one for up to three seconds. A second script brings it back if the first is killed, and the deck checks again each time it starts. Without this: switch, end the call, start a new one.
- `src/server.js` serves the page. It listens only on this PC, so the phone reaches it through the cable and nothing on the network can.
- `src/phone.js` notices the phone, on the cable or through Android's Wireless debugging, and opens the page on it with a pairing code that works once. If the page is already open, it leaves it alone.
- `public/` is what the phone shows. Saving a change there reloads the phone.
- `secrets/` holds who is paired and stays out of git. Delete it to unpair everything.

`npm test` checks the safety rules. To look at the page on the PC, add `--preview` to the start command and open the link it prints.

## Later

- Wi-Fi instead of the cable, only for the home network.
- Starting by itself with Windows.
- A way to start Claude's voice mode. No documented shortcut for it was found (December 2026).
