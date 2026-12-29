# Phone deck

An old Android phone becomes a control panel for the PC: a screen full of our own buttons, like a stream controller but without fixed keys.

**Now:** equal buttons with icons, fifteen of them unless you choose another size, and an app on the PC to decide which button does what. The standard layout: Microphones, PC screen, Dota 2, Remote Desktop, Edge, previous, play or pause, next, files, last window, quieter, louder, sound, show desktop, screenshot. The ones for the microphones, the screen and the sound show how things are, also when that changes on the PC. The phone (Android 11) connects through the USB cable.

## Use it

The deck starts with Windows: a small icon near the clock, with "Change the buttons", "Restart the deck", "Pause the deck" and "Open the log". It opens our Android app on the phone when the phone is connected, full screen and sideways. Without the app it uses Chrome, which wants a tap before it goes full screen, so there the PC taps the phone once and the page catches it. After five minutes without a touch the page goes black; one tap brings it back without pressing a button (`DARK_AFTER_MS` in `public/deck.js`).

**Change the buttons:** click the icon near the clock, or open "Phone deck buttons" in the Start menu. Drag to move a button or to put another function on it, switch buttons off, and choose how many there are. The phone follows at once.

- **It isn't running:** open `E:\Tools\phone-deck\phone-deck.ahk`.
- **The phone is new or was reset:** turn on USB debugging (Settings, About phone, tap Build number seven times, then Developer options), plug it in with a data cable, and accept the question on the phone. Then run `node tools/app.js` to put the app on it. Pairing happens by itself.
- **No longer start with Windows:** Settings, Apps, Startup, or `tools/startup.ps1 -Remove`.

## Change it

1. Change something here. `node src/start.js --preview` shows it on the PC, next to the running deck, and follows every change. Open the link it prints.
2. Commit it.
3. `node tools/release.js` tests it, copies it to `E:\Tools\phone-deck\releases` and hands it to the startup app, which restarts the deck. The phone takes it over without reloading the page. If the new version doesn't start, the last good one comes back.

The Android app in `android/` is only a frame around the page, so it rarely changes. When it does, `node tools/app.js` builds it and puts it on the connected phone. That needs a Java JDK and Google's Android build tools in `E:\Tools\android-sdk` (build-tools 37.0.0 and platform android-30).

On another PC: make a release, then run `tools/startup.ps1` once.

## How it works

- `src/actions.js` is the complete list of what the phone may trigger. A new function goes there, and then shows up in the app. The phone sends only a name from that list, and only what is on the phone right now works.
- `setup/` is the app to change the buttons, and `src/layout.js` keeps the choice in `layout.json`. It has a port of its own (8486), which is not passed on to the phone.
- `pc/` holds the small AutoHotkey scripts that act on the PC. Muting, the screen, Dota 2 and Remote Desktop press F16, F15, F14 and F13, so the user's own shortcut script (`switch_apps.ahk`) does the work and must be running. `watch-pc.ahk` only looks at the PC, and stops when the deck stops.
- `src/server.js` serves the page. It listens only on this PC. The phone reaches it through Google's phone tool, so nothing else on the network can.
- `src/phone.js` notices the phone, on the cable or through Android's Wireless debugging, and opens the page on it with a pairing code that works once. If the page is already open, it leaves it alone.
- `public/` is what the phone shows. `tile.js` and `tiles.css` draw the buttons there and in the app. `shell.js` stays while the rest is swapped for a new version, because a reload would end full screen.
- `tools/phone-deck.ahk` is the startup app.
- Only on this PC and never in git: `secrets/` (who is paired, and the key that signs the Android app: without it, the app must be removed from the phone before a new version fits), `settings.local.json`, `layout.json`, and `pictures/` (icons taken from the installed programs by `tools/program-icons.ps1`). The startup app has its own copies in `E:\Tools\phone-deck\data`.
- `settings.local.json` says which microphones Switch microphone goes between. `match` is a part of the name in the Windows sound settings: `{ "microphones": [{ "name": "Headset", "match": "..." }, { "name": "Desk", "match": "..." }] }`
- Switching the microphone changes the Windows default. A Claude call that is already running keeps the microphone it started with.

`npm test` checks the safety rules and the startup app.

## Later

- Wi-Fi instead of the cable, through Android's Wireless debugging.
- A way to start Claude's voice mode. No documented shortcut for it was found (December 2026).
