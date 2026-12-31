# Changes

The newest version is at the top. [Download it here](https://github.com/Vu-Chau/every-phones-a-deck/releases/latest).

## Next

- **Start music from the phone.** While nothing plays, the music player shows a list of songs that you scroll with a finger: your liked songs, and the last 20 that played. A tap opens YouTube Music on the PC and plays that song. It needs YouTube Music as an app on your PC.
- **Hold the music player to see the current playlist,** while a song plays or is paused. A tap on a song goes to it. This needs YouTube Music as an app on your PC.
- **Hold it while nothing plays to open one of your playlists,** and play it from the start or from any song. While a song plays, the arrow beside the current playlist leads there too. YouTube Music has to be open for that.
- **You choose what is in the list when nothing plays:** one switch for your liked songs and one for the last songs. The last songs stay on your PC, and switching them off also deletes them.
- **Any button can cover more than one spot.** In the app on the PC, pull its corner, or use the buttons for width and height. The ones in its way move to empty spots or go back to the list. The music player needs a width of two, and shows a larger cover when it is higher.
- **One tap can start a closed program,** if you want that. It is a switch for each program in the app on the PC, also for YouTube Music in the music player. Without it, only the small triangle starts it, as before.
- **A volume button with a bar to slide,** and Quieter and Louder below it. A tap on the bar mutes the PC.
- **The PC shows each change of the volume** from the phone in a small bar above the taskbar, with the song that plays. You choose its colour. Louder now also ends muting, like the keys of a keyboard.
- **The UniKey button can start UniKey** when it is closed, like the buttons of other programs.
- **Layouts with 2, 3, 4 and 5 large buttons,** next to the ones with 6 to 24.
- **A thin line in the music player** shows how far the song is.
- **The song's name and the artist can be larger or smaller,** each with a slider in the app on the PC.
- **A power button.** A tap opens three choices: shut down, restart and sleep.
- **Turn on the PC from the phone.** While the PC is off, the phone has a button for it. This needs the newest Android app and a PC on a network cable, and some PCs need a setting for it.
- **Shut down later.** Set a time, or how long from now. The button then counts down.
- **The PC says so before it shuts down or restarts,** in a small window with a button to stop it: ten seconds before when you choose it now, and one minute before when you set it for later.
- **A button for Facebook,** if you have it as an app on your PC. It starts or goes to that app.
- **The phone's screen goes off with the PC's screen,** and comes on again with it. Before, it only dimmed.
- **The Edge and Chrome buttons no longer go to a website that is installed as an app,** such as Facebook. They go to the browser itself.
- **Change the logo of a program.** Choose one of eight example logos, our simple drawing, or [a picture of your own](docs/setup.md#change-a-logo). The logo on the cover in the music player can change too.
- **A list of what each button depends on:** [the programs, parts of Windows and websites](docs/dependencies.md) behind it, and where to look when one stops working.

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
