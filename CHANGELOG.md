# Changes

The newest version is at the top. [Download it here](https://github.com/Vu-Chau/every-phones-a-deck/releases/latest).

## 2.0.0 (2 January 2027)

**The deck is new inside.** It was a server in JavaScript with AutoHotkey scripts, and now it is one small program, written in Rust. On the phone and in the app on the PC everything looks and works as before.

- **Buttons react faster.** On our PC, a button shows its new state about 6 milliseconds after the tap reaches the PC, instead of about 250. The phone itself needs as long as before to show it. [All numbers, and how we measured them](docs/performance.md).
- **It is much lighter.** It uses 7 MB of memory of its own instead of 62, and almost no processor time while nothing happens, instead of one to three percent of one core.
- **Nothing to install first.** Node.js and AutoHotkey are no longer needed.
- **If a version can't start and there is no older one,** the deck now tries again every minute, instead of staying off.

**Coming from an older version?** Extract the new one over the same folder and double-click **Set up**, as always. Your buttons, your settings and the app on the phone stay as they are. Afterwards you can delete the folders `src` and `pc`.

The programs have no paid certificate, so Windows or an antivirus program may ask about them. [What to do then](docs/setup.md#when-something-doesnt-work).

Also new:

- **Folders.** Put several buttons into one, as on a phone: a tap opens it, and it closes by itself. You give it a name, and fill it by dragging buttons onto it in the app on the PC. [How to make one](docs/setup.md#folders-several-buttons-in-one).
- **Save as default.** Keep the buttons of a profile as they are now. After trying something else, **Back to default** brings them back.
- **Buttons for YouTube, Twitch, ABC News, Gemini and Claude.** A tap goes to the window that is open. The websites need nothing installed: they open in a window of their own in your browser, where you are signed in already. Facebook works like that now too.
- **The music player can follow only YouTube Music.** With the new switch, it ignores videos, streams and everything else, and its buttons reach only YouTube Music. [How to switch it on](docs/setup.md#the-music-player).
- **The logo on the cover changes with what plays,** such as YouTube or Twitch. For something that the deck doesn't know, it is a small note.
- **The deck is there much sooner after you sign in.** Windows started it last, after all your other programs, and on our PC that took four minutes or more. Now it has a place of its own and no longer waits for them. **Set up** changes that for you.
- **The PC's screen can stay off.** Normally Windows turns it on for every key and every small move of the mouse. Click **PC screen** in the app on the PC and switch on **Only the phone or Esc turns it on again**. Until then, the mouse and the keyboard do nothing. [How it works](docs/setup.md#pc-screen-keep-it-off).

## 1.3.2 (31 December 2026)

- **Shut down and Restart wait three seconds instead of ten.** You can still stop them in that time: tap **Power** on the phone, or click the button in the small window on the PC. Three seconds are too short to save something, so save your work before you tap.

**Shut down later** still warns you one minute before. Your buttons, your settings and the app on the phone stay as they are.

## 1.3.1 (31 December 2026)

A repair for everyone who uses the deck without the cable.

- **After pulling the cable, the phone could stay on "Waiting for the PC",** although Wi-Fi was set up. A phone can stop telling the network where it is. The deck now remembers where it was, and repairs this by itself while the cable is in.
- **Use Wi-Fi** repairs it too, when you double-click it again.

Your buttons, your settings and the app on the phone stay as they are.

## 1.3.0 (31 December 2026)

**Coming from an older version?** Your buttons and settings stay as they are. If you use our app on the phone and want to turn on the PC with it, [make the app again](docs/setup.md#6-the-android-app-optional). Everything else works with the app you have.

**Not tried for real yet:** restart, sleep and shut down later. We only tested them without really switching a PC off. So save your work before you use them for the first time. As before, all of this was only tested on one PC and one phone.

### Music

This needs [YouTube Music as an app on your PC](docs/setup.md#the-music-player), because the deck reads the lists from it.

- **Start music from the phone.** While nothing plays, the music player lists your liked songs and the last 20 that played. Tap one to play it. You choose which of the two are in the list. The last songs stay on your PC, and switching them off deletes them.
- **Hold the player to see the current playlist,** and tap a song to go to it. The arrow beside its name leads to all your playlists.
- **Hold it while nothing plays to open one of your playlists,** and play it from the start or from any song.
- **A thin line shows how far the song is.** This works with every player, and so do the sliders for the size of the song's name and the artist.

### Power

- **A Power button** with three choices: shut down, restart and sleep.
- **Shut down later:** at a time, or in so many hours and minutes. The button counts down.
- **The PC warns you first,** in a small window with a button to stop it: ten seconds before, or one minute when you set it for later.
- **Turn on the PC from the phone.** This needs our app on the phone, a PC on a network cable, and on some PCs [a setting](docs/setup.md#9-turn-on-the-pc-from-the-phone-optional).
- **The phone's screen goes off with the PC's screen,** and comes on again with it. Before, it only dimmed.

### Volume

- **A Volume button with a bar to slide,** and Quieter and Louder below it.
- **The PC shows each change** from the phone in a small bar above the taskbar, with the song that plays. You choose its colour.
- **Louder also ends muting,** like the keys of a keyboard.

### Buttons

- **Give any button another logo:** one of eight example logos, or [a picture of your own](docs/setup.md#change-a-logo).
- **Any button can cover more than one spot.** Pull its corner in the app on the PC.
- **Layouts with 2, 3, 4 and 5 large buttons,** next to the ones with 6 to 24.
- **One tap can start a closed program,** if you want that. Each program has its own switch.
- **A button for Facebook,** if you have it as an app on your PC. The Edge and Chrome buttons no longer go to such apps, but to the browser itself.
- **The UniKey button can start UniKey** when it is closed.

### The guide

- **[Everything you need](docs/setup.md#what-you-need)** is in one place now, also for single buttons.
- **[What each button depends on](docs/dependencies.md)** says where to look when one stops working.

## 1.2.0 (30 December 2026)

**Coming from an older version? Delete the file `CLAUDE.md` in the project's folder.** It held our own working rules, such as pushing to GitHub without asking. An AI program that opens the folder reads such a file by itself, and could have taken them for yours. The new version doesn't have it.

- **You choose how large the icons are:** all of them with one slider, or only one button.
- **The weather in Australia comes from the Bureau of Meteorology:** the temperature that the nearest station measured, and the Bureau's own chance of rain for today. A tap tells you about today and tomorrow. In the app on the PC you can go back to Open-Meteo, which knows the rain for each hour.
- **The town and the rain on the weather button are larger.**
- **The guide shows how to let an AI fit the deck to your PC and phone.** So far it was only tested on ours.
- **The front page says what happens with your data:** we collect nothing, and nothing in the project is hidden, for you or for an AI. The tests check that.

## 1.1.0 (30 December 2026)

Music, weather, and more to choose. Your own layout stays as it is: drag the new buttons onto it in the app on the PC.

- **A music player.** A wide button shows the song, the artist, the cover and the time of what is playing on the PC, with back, pause and next. It works with YouTube Music, Spotify and most other players, and it is part of the standard layout. You choose how the cover fills its space.
- **Every button can have another colour.** Click it in the app on the PC and pick one. The usual colours stay until you do. Buttons that change, such as the microphones when they are muted, can have a second colour for that.
- **A switch for UniKey,** between typing Vietnamese and English. It shows which one is on, with a red V or a blue E.
- **The weather.** A button shows the temperature and the chance of rain where you live. Type your town in the app on the PC.
- **Long names fit their space:** songs, artists, your town, speakers and profiles. They get smaller, and go on in a second line. In the app on the PC you can also have them keep their size, run sideways, or end in "…".
- **A button for your speakers.** It shows which ones are in use. A tap goes back to the ones before, for example from the headset to the desk, and the triangle shows all that are connected.
- **Buttons can be wide.** The app on the PC makes room for them.

## 1.0.1 (30 December 2026)

After a second safety check:

- **The guide puts the deck in your own user folder.** In `C:\phone-deck`, other people with an account on the same PC could change it. Set up now warns about such a folder.
- **Websites can no longer find out** through the deck which programs are on your PC. They never could press a button.
- **What to do when the phone is lost,** and what the deck trusts, are in the guide and in [how it works](docs/architecture.md#what-it-trusts).
- Folders with letters such as é in their name work.

If you have 1.0.0 in `C:\phone-deck` and other people have an account on that PC, [move the folder](docs/setup.md#later) into your own user folder.

## 1.0.0 (30 December 2026)

The first version for everyone.

- **Your phone is a screen full of buttons for your PC,** 6 to 24 of them. A Samsung Galaxy A70 with Android 11 is what it was made and tried with.
- **Twenty-one functions:** microphones, screen, sound, music, screenshots, windows, and programs such as Edge, Remote Desktop and Dota 2.
- **An app on the PC to arrange the buttons.** Drag them around, and the phone changes right away.
- **Profiles:** up to eight sets of buttons, such as one for gaming and one for work. The Profile button on the phone changes between them.
- **A tap never starts a closed program by accident.** It shows a small triangle. Tap that, or hold the button, to start it.
- **Works over the USB cable or your own Wi-Fi,** encrypted, without an account and without the internet.
- **The phone stays awake while the deck is on,** and dims after five minutes without a touch.
- **Our own Android app,** which you build on your own PC with a double click. Without it, the deck runs in Chrome.
- **One file sets it all up,** and a [guide](docs/setup.md) for people who have never done anything like it.

Not tried yet: another PC, and any other phone. If you try one, [say how it went](https://github.com/Vu-Chau/every-phones-a-deck/issues).
