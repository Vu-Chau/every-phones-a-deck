# How the phone deck works

For whoever maintains it. To only set it up, follow [setup.md](setup.md).

**In one paragraph:** a small web server on the PC serves a page with buttons. The phone shows that page through its USB cable, or over the Wi-Fi. A tap sends the *name* of a function to the PC. If that name is on a fixed list, the PC runs the script that belongs to it. A second page, only for the PC, decides which function is on which button. There can be several such sets of buttons, called profiles, and the phone can change between them. A startup app keeps the server running and changes to new versions.

Keep the diagrams in step with the code: when a part, a port, a file or the order of things changes, change it here in the same commit.

## The parts

```mermaid
flowchart TB
  subgraph PHONE["Android phone"]
    PAGE["The page with the buttons: public/<br/>shown by our app (android/) or by Chrome"]
  end

  subgraph PC["Windows PC"]
    ADB["Google's phone tool<br/>adb, port 5037"]
    EDGE["App to change the buttons<br/>setup/, in an Edge window"]
    TRAY["Startup app near the clock<br/>tools/phone-deck.ahk"]

    subgraph DECK["The deck: one Node.js process, src/start.js"]
      PHONEJS["Finds the phone<br/>src/phone.js"]
      WIFIJS["Keeps it connected over Wi-Fi<br/>src/wifi.js"]
      SERVER["Server for the phone<br/>src/server.js, port 8484"]
      SETUP["Server for the PC<br/>src/setup-server.js, port 8486"]
      LIST["Fixed list of functions<br/>src/actions.js"]
      LAYOUT["Profiles: which button does what<br/>src/layout.js"]
      PCJS["Runs scripts, follows the PC<br/>src/pc.js"]
      MUSICJS["Follows what is playing<br/>src/music.js"]
      SPEAKERSJS["Knows the speakers, and<br/>which came before: src/speakers.js"]
      WEATHERJS["Asks for the weather<br/>src/weather.js"]
    end

    SCRIPTS["AutoHotkey scripts<br/>pc/"]
    WINDOWS["Windows: sound, screen, programs, players"]
    DATA[("layout.json")]
    USED[("speakers.json")]
  end

  PAGE <-- "USB cable, or Wi-Fi, encrypted" --> ADB
  WIFIJS -- "looks for the phone on the network" --> ADB
  ADB <--> SERVER
  PHONEJS -- "opens the page" --> ADB
  EDGE <--> SETUP
  TRAY -- opens --> EDGE
  TRAY -- "starts, watches, updates" --> DECK
  SERVER --> LIST
  SERVER --> LAYOUT
  SETUP --> LAYOUT
  LIST --> PCJS
  LIST --> MUSICJS
  LIST --> SPEAKERSJS
  LIST --> WEATHERJS
  SETUP -- "which town" --> WEATHERJS
  WEATHERJS -- "every 15 minutes" --> METEO["Bureau of Meteorology or<br/>Open-Meteo, on the internet"]
  SPEAKERSJS --> PCJS
  SPEAKERSJS <--> USED
  PCJS <-- "do this / this changed" --> SCRIPTS
  SCRIPTS -- "song, artist, time, cover, address" --> MUSICJS
  SCRIPTS <--> WINDOWS
  LAYOUT <--> DATA
```

The phone opens `http://localhost:8484`. That works because of `adb reverse`: the phone tool passes that port on the phone, through the cable or the Wi-Fi, to the same port on the PC. Port 8486 is never passed on, so the phone can't reach the page that changes the buttons.

## Why it is built this way

| Choice | Why |
|---|---|
| The deck runs on the PC, and the phone only shows a page | Everything a button does happens on the PC. A change also reaches the phone right away, without installing anything there. |
| Our own Android app instead of Chrome | It began as a page in Chrome. A browser only allows full screen after a tap, shows an animation and a message each time, and turned the page upright after a reload. That was annoying on something you use all day. |
| The app is only a frame around that page | So the buttons still change without a new app, and Chrome still works for someone who doesn't want to build it. |
| The app also looks after the Wi-Fi connection | Android turns Wireless debugging off when the Wi-Fi drops. An app can be allowed to turn it on again, a page in Chrome can't. |
| Everyone builds the app with their own key | A key that is shared would let anyone make an update that phones accept. |

## One tap

This is the button Microphones. The other buttons go the same way; most of them don't have to wait for a report.

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant Page as Page on the phone
  participant Server as src/server.js
  participant Pc as src/pc.js
  participant Do as pc/do.ahk
  participant Watch as pc/watch-pc.ahk
  participant Windows

  Note over Watch: runs as long as the deck does
  You->>Page: tap
  Page->>Server: POST /api/press with id "mute"
  Note over Server: Known address? Paired?<br/>On the list, and on the phone now?
  alt something is wrong
    Server-->>Page: 401, 403, 404 or 409
  else all good
    Server->>Pc: toggleMicrophones()
    Pc->>Do: start with "mics"
    Do->>Windows: mute every microphone, show a note at the mouse
    Watch->>Windows: looks every 0.4 seconds
    Watch-->>Pc: "mics muted"
    Pc-->>Server: the new look of the button
    Server-->>Page: event "look": dark, Mics muted
    Pc-->>Server: done, or failed after 5 seconds
    Server-->>Page: 200, or 500 "Didn't work on the PC"
  end
```

The button always shows what `watch-pc.ahk` sees, never what a tap was supposed to do. That is why it is also right after you mute with the keyboard.

## A program that is closed

A tap goes to a program and usually doesn't start it. Starting takes a second, separate choice:

```mermaid
flowchart TD
  WATCH["pc/watch-pc.ahk looks every 0.7 seconds<br/>which programs have a window"] --> OPEN{"Open?"}
  OPEN -- yes --> PLAIN["Button without a triangle"]
  OPEN -- no --> TRIANGLE["Button with a triangle"]
  PLAIN -- "tap" --> GO["Its window comes to the front"]
  TRIANGLE -- "tap" --> SAYS["The button says it isn't open"]
  TRIANGLE -- "tap on the triangle,<br/>or hold the button" --> GROWN["The button grows<br/>public/grow.js"]
  GROWN -- "Start" --> STARTS["POST /api/press with the id and start: true,<br/>then pc/open.ahk with the name and start"]
  GROWN -- "Cancel, a tap beside it,<br/>or 8 seconds" --> TRIANGLE
  STARTS --> WATCH
```

The grown button ignores touches in its first 0.4 seconds, so a double tap on the triangle can't start anything.

**Someone can choose that one tap starts it,** for each program in the app on the PC. `layout.json` then has `starts: true` for that button. The page leaves out the triangle, and a tap on the closed program sends the same `start: true` as the Start in a grown button.

**The music player has the same switch,** for YouTube Music. Its look is then also `state: 'closed'`, with the songs next to it. With `starts`, `public/player.js` draws one large button instead of the list and sends the choice `open`. Holding it shows the list for 20 seconds. When the program has opened, the list comes back, and touches in its first 0.7 seconds don't count: a second tap must not start a song.

**The power button** grows at a normal tap, because it has nothing else to do. Its choices have `opens: true` for that. For shut down and restart, `src/power.js` first shows a notice on the PC's screen for three seconds. In that time, a tap on the button or a click in the notice stops it. `pc/do.ahk` then does one of three things:

- **Shut down and restart** use Windows' own `shutdown.exe`, without `/f`. So a program with unsaved work can hold it up, and Windows asks on the screen.
- **Sleep** only comes back when the PC wakes up again. So a second copy of the script does it 0.7 seconds later, and the phone gets its answer first.
- **Laptops with Modern Standby** don't have the usual sleep. They sleep when the screen goes off, so the script turns it off. This was written after Microsoft's description and not tried, because our PC has the usual sleep.

**Shutting down later** is in `src/timer.js`. The page sends `in:90` for in 90 minutes, `at:23:30` for the next time that it is half past eleven, or `cancel`. The panel is in `public/timer.js`, and it sends whichever of the two was touched last.

```mermaid
stateDiagram-v2
  [*] --> Off
  Off --> Counting: in:90 or at:23:30
  Counting --> Counting: another time
  Counting --> Off: cancel on the phone
  Counting --> Warning: one minute before, pc/notice.ahk
  Warning --> Off: cancel, or a click at the PC
  Warning --> Down: the time is there, pc/do.ahk shut-down
  Counting --> Off: the PC slept, was off or restarted
```

- **Every shutdown and every restart shows a notice on the PC.** `pc/notice.ahk` shows all three: the three seconds after a tap, the last minute before a later shutdown, and the time right after someone set it. It never comes to the front, so it takes no key that someone is typing. When someone clicks no, it ends with code 5, and the deck then stops the shutdown. The deck counts by itself, so a notice that someone closes in another way changes nothing.
- **The deck keeps the time, and not Windows.** `shutdown /t` would do that too, but it then closes every program by force, also one with unsaved work.
- **`timer.json` holds the time and what was chosen last.** So a new version of the deck goes on counting. It is saved again every minute. A deck that starts and finds it older than three minutes knows that the PC was off, and forgets it.
- **The phone's clock doesn't matter.** Each look of the button brings the PC's own time, and the panel counts with that.

**Websites as apps.** Facebook and YouTube Music are websites that someone installed as an app, from Edge, Chrome or the Store. Their windows belong to the browser, so the program's name says nothing. But Windows has an id for each such app. `pc/programs.ahk` asks each browser window for its id, and the start menu for the name that belongs to it. That is also why the buttons Edge and Chrome leave these windows alone. To start one, it looks for that name in the whole start menu. That takes about a second, so `watch-pc.ahk` does it at most every five minutes, and only for an app that is closed. When two browser profiles have the same app, Windows' own list of what was started last decides.

### A screen that stays off

Windows turns the screen on for every key and every move of the mouse, and has no setting against that. With `stays: true` for the button **PC screen** in `layout.json`, `src/screen.js` starts `pc/keep-off.ahk` instead of only turning the screen off:

```mermaid
stateDiagram-v2
  [*] --> Dark: a tap on PC screen starts pc/keep-off.ahk
  Dark --> Lit: a key or the mouse, and Windows turns the screen on
  Lit --> Dark: off again right away
  Dark --> [*]: Esc, or PC screen on the phone
  Lit --> [*]: the PC is locked, or it stays on for three seconds
```

- **Turning it off again is what keeps it dark.** Windows turns the screen on for a move of the mouse even when a hook takes that move away. Windows then reported the screen as on for up to 1.1 seconds at a time. The three monitors this was tried on need longer to light up, so nothing was seen. A faster one may flash.
- **Two hooks take all input from the mouse and the keyboard,** so nobody types or clicks without seeing it. What programs send still gets through, such as the deck's own media keys. The script compares a key with Esc and keeps nothing.
- **Nobody is ever left without a mouse and a keyboard.** The script stops when the deck is gone, when the screen doesn't go dark within three seconds, when the PC sleeps or wakes, and when the screen comes on while the PC is locked. There, no other program sees the keys, so Esc couldn't work.
- **Esc is there twice:** in the hook, and as a hotkey of Windows. Windows hides the keys from the hook while a program that runs as administrator is in front.
- **A moment of light isn't reported.** While the script runs, `src/screen.js` says "off" to the button and the phone. Otherwise the phone would light up each time too.
- **Why not switch off the monitors themselves?** They can be told to over their own cable (DDC/CI). On the PC this was made on, two of three monitors said yes and came back on within seconds.

## The music player

Windows keeps a list of everything that plays, for its own controls next to the volume. The player reads that list, so it needs no account and doesn't care which program plays.

It has one gap: YouTube Music isn't on that list until someone chooses a song, and until then the play key does nothing. So while the list is empty, the player offers [songs to start](#starting-a-song) instead of its buttons.

```mermaid
sequenceDiagram
  autonumber
  participant Page as public/player.js
  participant Server as src/server.js
  participant Music as src/music.js
  participant Watch as pc/watch-music.ahk
  participant Windows as Windows, list of players

  Note over Music,Watch: only runs while the player is on the phone
  loop every 0.5 seconds
    Watch->>Windows: the current player: song, artist, time, playing?
  end
  Watch-->>Music: "now playing …" and "time …", when something changed
  Music-->>Server: the new look
  Server-->>Page: event "look" with song, artist and time
  Watch->>Windows: the cover, up to 10 times after a new song
  Watch-->>Music: "cover …"
  Music-->>Page: event "look" with the number of the cover
  Page->>Server: GET /api/cover
  Server-->>Page: the picture, straight from memory
  Page->>Server: POST /api/press with id "music" and choice "next"
  Note over Server: pc/do.ahk presses the media key
```

- **The cover comes later than the name** in many players, sometimes seconds later. That is why the script keeps looking for a while after each new song.
- **The phone counts the time by itself.** A player only says now and then where it was at some moment. The script works out where it is now, and tells the phone again only after a jump, a pause, another speed or another song. `src/music.js` works it out once more when a phone asks later.
- **The thin line above the buttons** is the same time, as `--at` from 0 to 1. It isn't there when a player doesn't say how long the song is.
- **The page shows a pause right away** and takes it back after 2.5 seconds if Windows doesn't agree.
- **AutoHotkey has no names for these Windows functions.** The script calls them by number. The numbers are the order in which Windows declares them, starting after the first six, which every such object has.
- **AutoHotkey doesn't tell capitals apart.** A variable `cover` hides a function `Cover`, without a warning inside a `try`.

### Starting a song

```mermaid
flowchart TD
  PLAYS["A song plays in the YouTube Music app"] --> LINK["pc/watch-music.ahk reads the address<br/>that this window shows: song and list"]
  LINK --> KEEP["src/recent.js keeps the last 20<br/>with name, artist and cover: recent.json"]
  EMPTY{"Does anything play?"} -- "no, and the app is on this PC" --> LIST["The player shows a list:<br/>Liked songs, the last songs,<br/>and Open while it is closed"]
  KEEP --> LIST
  LIST -- "tap: POST /api/press<br/>with the id of one of them" --> OPEN["pc/open.ahk opens the app<br/>with the address of that song"]
  OPEN --> CLOSE["The new window plays by itself.<br/>The app's old windows are closed"]
  CLOSE --> RIGHT{"Does the right<br/>title play?"}
  RIGHT -- yes --> PLAYS
  RIGHT -- no --> PRESS["Presses the song with<br/>that title in the list"]
  PRESS --> PLAYS
```

- **An app plays by itself when it is opened with a song's address.** A normal start and the play key don't do that. The browser gets the address the way the entries in an app's menu in the start menu give it: `--app-id` with `--app-launch-url-for-shortcuts-menu-item`. `BrowserOf` in `pc/open.ahk` finds the browser, the profile and the app's number in the start menu. This was tried with Edge. For Chrome it is written after Chrome's shortcuts, but not tried.
- **Such an address always opens another window.** That is why the old ones are closed, and why this list is only there while nothing plays. While something plays, there is [another one](#the-playlist-that-plays-now).
- **The address comes from the window itself,** through UI Automation, the part of Windows that screen readers use. `AddressOf` only asks windows of the YouTube Music app, never another tab or window. The first answer is often empty, so it asks again. It is only there while the window shows the song's page. The title in the bar at the bottom of the page says which song plays there, because the window's own title doesn't always.
- **The address can be late.** For a moment after a new song starts, the window still has the one of a song before. So the watcher only takes it when it is the same four seconds later. And `pc/open.ahk` looks at the title once a song has started, in case an address was wrong all the same.
- **The address is taken apart and checked.** Only the ids of the song and the list are kept, in letters, digits, `-` and `_`. `pc/open.ahk` checks them again and puts them into the one address that is in `pc/programs.ahk`.
- **Liked songs** is the list `LM`, which each account of YouTube Music has.
- **`liked: false`** on the player's button in `layout.json` takes the liked songs off the list. **`recent: false`** switches the memory off, and `src/recent.js` then deletes the file.

### All playlists

While the app is open and nothing plays, holding the player asks for `playlists`. While a song plays, the arrow beside the current playlist does. `pc/queue.ahk` finds them in the menu of the app's window, where each has a link to its page and its own play button. So this needs no address and no other window. `src/queue.js` gives the phone the names as p0, p1, p2 …, as it does with songs.

```mermaid
sequenceDiagram
  participant Phone
  participant Deck as src/queue.js
  participant App as pc/queue.ahk and the app's window
  Phone->>Deck: playlists
  Deck->>App: playlists
  App-->>Phone: the names, as p0, p1 …
  Phone->>Deck: p3
  Deck->>App: songs 4 "its name"
  Note over App: opens the page of the playlist,<br/>and goes back to the song that plays, if any
  App-->>Phone: "Play from the start", and the songs as s0, s1 …
  alt Play from the start
    Phone->>Deck: whole
    Deck->>App: start 4 "its name" 1 "the first title"
  else a song
    Phone->>Deck: s7
    Deck->>App: start 4 "its name" 8 "the song's title"
  end
  Note over App: presses the play button
```

- **The page changes in steps.** For a moment, it still has the songs of the playlist before. So the script waits for the right name, another address and the same songs twice in a row.
- **The suggestions below a playlist don't belong to it.** They begin at another kind of heading, and the script stops there.
- **The same button plays and pauses.** For the song that plays already, it would pause. In every language, that button begins with another word than the ones beside the playlists in the menu. So `PlaysAlready` compares them, and then nothing is pressed.
- **A list that was opened while nothing played closes when a song starts.** One that was opened during a song stays until someone chooses, goes back, or doesn't touch it for 20 seconds.

- **The names are texts inside a link,** which Windows usually leaves out for programs that read a page. `PartsOf` with `whole` asks for them too.
- **After pressing, the script opens the page of the song** if the app doesn't, because only there the window has an address for the last songs.
- **Right after the app opened, the menu is still empty.** The script waits up to five seconds, and halfway it presses the button for the menu, which a narrow window hides.

### The playlist that plays now

Windows says which song plays, but not which ones come next. The window of the YouTube Music app does, under "Up next". So when someone holds the player, the deck reads it there, once, with the part of Windows that screen readers use. That takes about half a second.

```mermaid
sequenceDiagram
  participant Page as public/player.js
  participant Queue as src/queue.js
  participant Script as pc/queue.ahk
  participant App as The YouTube Music window
  Page->>Queue: hold: choice "queue"
  Queue->>Script: list, with the title of what plays
  Script->>App: which of the windows has this title at its bottom?
  Script->>App: everything on the page, in one go
  Script-->>Queue: name of the playlist, and each title and artist
  Queue-->>Page: at most 200 songs, as q0, q1, q2 …
  Page->>Queue: tap: choice "q12"
  Queue->>Script: play, with number and title
  Script->>App: presses the button of that song
```

- **The window isn't opened, closed or brought to the front.** `Press` in `pc/page.ahk` presses a button on the page without the mouse, also behind other windows. So the playlist goes on from the chosen song.
- **The list can have moved** before someone taps. So the script takes the song with the same title that is nearest to the number.
- **It finds the parts by their class,** such as `ytmusic-player-queue-item`, because the words on the page depend on the language. When YouTube Music changes its page, look at `pc/youtube-music.ahk` first.
- **The phone gets no titles to send back.** It only sends a number, and `src/queue.js` knows which song that is.
- **Tapping the song that plays** does nothing, or goes on with it when it is paused.

## Buttons of any size

A function with `wide: 3` likes three spots, and most like one. `least: 2` is the fewest that it needs side by side. In `layout.json`, a button has `wide` and `high` when someone gave it another size in the app on the PC. The phone has no way to change a size.

A saved layout has a button on one spot only, its top left one. The other spots that it covers are empty there. `public/spans.js` works out which ones those are, with `areasOf`: the button takes the empty spots to its right and below, as far as it likes and there is space. In a tight place it is smaller. The server and the app on the PC use the same file, so they always agree, and older layouts stay valid.

The same file decides what happens when a button is put somewhere (`place`) or gets another size (`resize`):

- **One that is on the phone already trades places,** so none gets lost. One from the list takes the place of what was there.
- **A button in the way of a larger one** moves to an empty spot, where it keeps its size if it can. Without one, it goes back to the list.
- **A large neighbour gives way** and keeps the part above or beside the new one, unless that is narrower than its `least`.
- **At the right and the bottom edge,** a button grows to the left and up.

`test/spans.test.js` makes 2000 made-up changes in a row and checks after each that no button is lost, covered or too small.

## Colours

`COLOURS` in `src/actions.js` lists the colours to choose from, and `public/tiles.css` says what they look like. Text stays readable on each of them, which a free choice couldn't promise. `layout.json` only has a colour for a button that got another one, in that profile. All others follow `colour` in `src/actions.js`, so a new version can still change them. A button that is off is dark, unless someone chose an `otherColour` for that. It is offered for the functions with `other` in `src/actions.js`, which says when that is, such as "When muted".

The music player also has `logo`, the icon of a program from this PC, or [another one that someone chose](#logos). It lies on the corner of the cover, or next to the song's name when there is no room for a cover.

The cover's space is as big as one button, which is rarely square. `FITS` in `src/actions.js` lists the ways to fill it: cut the edges, show it whole with a blurred copy behind it, whole on the player's colour, or stretched. `layout.json` notes it as `fit` when it isn't the first one. `layout.json` notes `logo: false` when someone switched it off.

## Icon sizes

`layout.json` keeps `iconSize`, in percent: one for all icons of a profile, and one for each button that has its own. Neither is there when it is the usual size. The limits are `ICON_SIZES` in `src/layout.js`. The page turns the number into `--icon`, and the rules in `public/tiles.css` and `public/deck.css` multiply the size of the icon by it.

The music player also has `songSize` and `artistSize`, with the same limits, for its two names. `public/player.js` gives a larger name more of the height.

The row with the icon can shrink and the rows with text can't. So a large icon gives way to a long text, and nothing is pushed off the button.

## Logos

Most buttons show `icon` from `src/actions.js`, a drawing in `public/icons.js`. The button of a program also has `picture`: the program's own icon, which `tools/program-icons.ps1` took from this PC. When that isn't there, the page draws `icon` instead. The music player has `logo` for the corner of its cover.

Someone can choose another one for every button in the app on the PC. `layout.json` then has `picture` for that button:

| `picture` | What it is |
|---|---|
| `logo-` and a name | One of our examples: a file in `public/logos/`, and a line in `LOGOS` in `src/pictures.js` |
| `own-` and 16 letters and digits | A picture of their own, in `data/pictures/` |
| `drawn` | Our line drawing, although the program's icon is there |

- **A chosen logo stays when `icon` changes,** such as from a microphone to a crossed out one. So how things are must also show in the colour or the label. That is so for all of them but the sky over the weather.
- **`makeIcon` in `public/tile.js` only changes the icon when it is another one.** Otherwise a picture would load again, and flicker, each time the volume beside it changes.
- **The app makes a picture small before it sends it:** 256 pixels at most, always as PNG. So nothing but its pixels is kept, also no place or date from a camera. `src/pictures.js` checks the kind and the size again and takes nothing else. An SVG could hold a script, so only our own logos are SVG.
- **Only the app on the PC can add one.** The phone has no way to do that.
- **The name comes from what is in the picture,** so the same one is there only once. There can be 40.
- **When the deck starts, it deletes the ones that no button has.** Until then they stay, so Undo works. It deletes none when `layout.json` couldn't be read.

The examples have a cream edge, so that they stand out on every colour. They have no style sheet and no link, and `test/pictures.test.js` checks that.

## Long names

`public/line.js` draws every text that can be too long: the song and the artist, the town, the speakers and the profile. A function with `long` in `src/actions.js` gets the two choices in the app on the PC. `layout.json` notes them as `names` (`NAMES`: shrink or keep the size) and `rest` (`REST`: a second line, running, or cut off) when they aren't the usual ones.

- **Shrinking** stops at 11 pixels. A second line comes earlier, at three quarters of the usual size, because it reads better than tiny letters.
- **A name that doesn't fit in any way** is cut off in a larger size again.
- **Running** moves the text with a copy of it behind, so it goes round without a jump. It stops while the screen is dark, and doesn't start on a phone that is set to show less movement.
- The size is worked out again when the button changes its size.

## The volume

`slider: true` in `src/actions.js` makes a button a bar to slide with two buttons, drawn by `public/slider.js`. It sends `quieter`, `louder`, `sound` to mute or not, or a level from `0` to `100`.

- **The bar follows the finger at once,** and the PC a moment later. The page sends one level at a time and skips the ones in between, because each takes about a fifth of a second. For 1.5 seconds after that, an older level from the PC doesn't move the bar back.
- **It moves by as much as the finger does,** and never jumps to where the finger is. A stray touch at the right end would otherwise be 100 %.
- **`watch-pc.ahk` reports `sound` and `volume`.** The first is for the Sound button and only says that the PC is muted, the second also has the level then.
- **The PC shows it with a window of our own.** Windows' small window with the volume only comes after a press of a volume key, and Windows 11 left the song out of it. So `src/volume-bar.js` starts `pc/volume-bar.ahk` at the first change from the phone and then writes lines to it: the colour, the song, its cover, and `show`. The window reads the level itself, so it follows a finger that slides. It goes away 2.5 seconds after the last change, and the script ends when the deck does.
- **Nobody loses a click or a letter to that window.** It never comes to the front, and clicks go through it (`+E0x08000020`).
- **Its colour is `barColour` in `layout.json`,** one for each profile, and it isn't there when it is dark. `BAR_COLOURS` in `src/volume-bar.js` repeats the colours of `public/tiles.css`, because the script can't read a style sheet. A test compares them. `bar: true` in `src/actions.js` marks the functions that offer the choice. A new colour shows the bar at once, see `src/start.js`.

## Speakers

`pc/watch-pc.ahk` looks every 0.6 seconds which speakers are connected and which are the default, and `src/speakers.js` turns that into a button:

- **The ones before.** Each time the default changes, no matter who changed it, the new one goes to the front of a list in `speakers.json`. A tap takes the next one on it that is connected, so a headset that is off is passed over.
- **Names.** Windows says "Speakers (Pebble V3)" for some and "LG TV (NVIDIA High Definition Audio)" for others. The button shows the half that isn't about the sound card, or all of it when two would be the same.
- **Switching.** `pc/switch-speakers.ahk` makes them the default for normal use and for calls. Microsoft has no official way for this. The call it uses is the one that other tools for this use too.

## The weather

The weather is the only part of the deck that uses the internet. `src/weather.js` decides when to ask and what the button says. It asks at most every 15 minutes, only while the button is on the phone, and only after someone chose a town. There are two sources, and each gives the same few values:

- **`src/bom.js`, for towns in Australia:** the Bureau of Meteorology's free [FTP service](http://www.bom.gov.au/catalogue/anon-ftp.shtml), which is meant for programs and allows personal use. `src/ftp.js` gets the files, because Node.js can't do that by itself.
- **`src/open-meteo.js`, for everywhere else,** and for Australia when someone chooses it (`from` in `weather.json`): [Open-Meteo](https://open-meteo.com/en/docs), which is free for private use and needs no key, up to 10,000 times a day.

Good to know about the Bureau:

- **One file holds a whole state.** The deck looks for the nearest station that measured in the last 90 minutes, and for the nearest place with a forecast. A third file says where those places are. All three have fixed names in `src/bom.js`.
- **The chance of rain is for the whole day.** The Bureau's free files have none for each hour.
- **"Raining now"** means that the station measured rain in the last ten minutes, or more rain than the time before. Not every station has the first number.
- **Its website is not a way in.** It refuses programs, and nothing says who may use the addresses behind its own app.
- **Open-Meteo's own copy of the Bureau's forecast** has been empty since the middle of 2025.

About both:

- **The town** is chosen in the app on the PC. The page there asks the deck, and the deck asks Open-Meteo's search, so the page itself still loads nothing from elsewhere. `weather.json` keeps the name and the place, rounded to about a kilometre.
- **Open-Meteo's chance of rain** belongs to the hour before its time. That is why the first number is left out: that hour is over.
- **Without an answer,** the last weather stays for two hours. After that the button says so.
- **In the United States** and a few other countries, the temperature is in Fahrenheit.

## UniKey

UniKey ignores keys that another program presses, so its own shortcut is no use to the deck. `pc/unikey.ahk` does this instead:

- **To switch,** it sends UniKey's hidden window the message that Windows sends after a click on UniKey's icon near the clock.
- **To know which language is on,** it reads one number from UniKey's memory, and changes nothing there. UniKey does save its state in the registry, but only now and then. Where that number is depends on the version, so `UniKeyVersions` names each known one by the size of its file. As a check, UniKey's window number has to be next to it. In any other version the button switches but doesn't show the language.
- **To start it,** `UniKeyFile` looks for its file. UniKey is a single file that people put anywhere, but version 4.3 adds itself to the start menu as `longpk.unikey.win8`, and its own setting to start with Windows has the place too. It isn't in `pc/programs.ahk`, because it has no window to go to.

To add a version, find the new place in that program, and add a line to `UniKeyVersions`.

The V and the E are drawn, in `public/icons.js`. UniKey's own are only 16 dots wide and look bad on a button.

## Changing profiles

A profile is a set of buttons with a name. `src/layout.js` keeps all of them, and which one is on the phone. Both servers use it, so a change on one side shows on the other.

```mermaid
sequenceDiagram
  autonumber
  participant Phone as The page on the phone
  participant Server as src/server.js
  participant Actions as src/actions.js
  participant Layout as src/layout.js
  participant App as App on the PC

  alt a tap on the button Profile
    Phone->>Server: POST /api/press, id "profile"
    Server->>Actions: run
    Actions->>Layout: the next one
  else chosen from the list in the grown button
    Phone->>Server: the same, with choice "p2"
    Server->>Actions: choose
    Actions->>Layout: this one, if it exists
  else clicked or changed on the PC
    App->>Layout: POST /api/layout, through src/setup-server.js
  end
  Layout->>Layout: checks it, saves layout.json
  Layout-->>Server: something changed
  Server-->>Phone: the new name on the button, then "layout"
  Phone->>Server: GET /api/deck
  Server-->>Phone: the buttons of this profile
  App->>Layout: every 1.5 seconds: which one is it now?
```

- **The phone can only choose a profile that exists.** Making, naming, changing and deleting them works only in the app on the PC.
- **`layout.json`** is `{ active, profiles }`, and each profile is `{ id, name, columns, rows, buttons }`. A file from before there were profiles holds a single layout. It becomes the profile Main when it is read, and is written in the new form at the first change.
- **A version from before there were profiles can't read the new file.** If someone goes back to one, the standard buttons show, but the file stays as it is until they change a button.

## The phone connects

```mermaid
sequenceDiagram
  autonumber
  participant Phone
  participant Adb as adb
  participant Js as src/phone.js
  participant Server as src/server.js

  Js->>Adb: tell me about every change (track-devices)
  Phone->>Adb: cable in, and this PC is allowed
  Adb-->>Js: a phone is ready
  Js->>Adb: adb reverse, port 8484 to 8484
  Js->>Adb: is our app installed?
  loop up to 8 seconds
    Js->>Server: is the page open on the phone again?
  end
  alt the page came back by itself
    Note over Js: nothing to do
  else it isn't open
    Js->>Server: make a code, only for a phone on the cable
    Js->>Adb: open our app, or Chrome, with that code
    Adb->>Phone: open
    Phone->>Server: GET /pair with the code
    Server-->>Phone: cookie "deck", then the page
    Phone->>Server: GET /api/deck, then /api/events
    Server-->>Phone: the buttons, and from then on every change
  end
```

This is the same over Wi-Fi, but without a code: the phone has to be paired already.

### The phone sleeps

The page and our app keep the phone awake. A page can't turn the screen off, so the PC does it, with `adb`:

```mermaid
sequenceDiagram
  autonumber
  participant Windows
  participant Js as src/start.js
  participant Page as Page on the phone
  participant Phone

  Windows->>Js: the PC's screen is off (pc/watch-pc.ahk, src/screen.js)
  Js->>Page: event "screen", off
  Note over Page: 15 seconds without a touch
  Page->>Js: POST /api/sleep, refused while the PC's screen is on
  Js->>Phone: adb: sleep
  Windows->>Js: the PC's screen is on
  Js->>Phone: adb: wake up, only if the deck is what it showed last
```

If the phone can't be reached at that moment, the page dims as usual. To wake it, the deck tries again as soon as the phone is connected.

A code works once and for two minutes. The cookie works for a year. The PC keeps only a hash of it, so the file with paired phones is of no use to someone who copies it.

## Without the cable

`Use Wi-Fi.cmd` runs `tools/wifi.js` once, with the phone on the cable. It turns on Android's Wireless debugging, waits for the Allow on the phone, writes down in `data/secrets/wifi.json` which phone it is and where on the network, and gives our app a permission. From then on:

```mermaid
sequenceDiagram
  autonumber
  participant App as Our app on the phone
  participant Android
  participant Adb as adb
  participant Wifi as src/wifi.js
  participant Js as src/phone.js

  loop every 5 seconds
    Wifi->>Adb: where is this phone on the network?
    Adb-->>Wifi: its address, with a port that changes
    Wifi->>Adb: connect, unless it is connected there already
  end
  Note over Wifi: no answer? Then its last place counts
  Adb->>Android: connect, encrypted
  Note over Android: Accepts only a PC that was<br/>allowed over the cable
  Adb-->>Js: a phone is ready
  Note over Js: The cable comes first.<br/>Without it, Wi-Fi takes over.

  Note over App,Android: The Wi-Fi was gone, or the phone restarted
  Android->>Android: turns Wireless debugging off
  App->>Android: turns it on again within seconds
  Note over Android: after a restart, someone taps Allow once more
  Wifi->>Adb: finds the new port, drops the old connection

  Note over Wifi,Android: The phone is on the cable, but silent on the Wi-Fi for half a minute
  Js->>Android: Wireless debugging off and on
  Android-->>Adb: says anew where it is
```

- **A phone can go silent.** Its Wireless debugging runs, and its setting says so, but it no longer tells the network where it is. It happened on our phone after a day, and nobody noticed while the cable was in. The PC had restarted since, so it didn't know the place any more either, and pulling the cable ended in "Waiting for the PC". That is why `src/wifi.js` remembers the last place, and repairs the phone while the cable is in: at most three times, ten minutes apart, until it is found. It never turns on what someone turned off.

- **The PC goes to the phone, never the other way round.** So the PC opens no port, and the firewall needs no exception.
- **The PC can't check over Wi-Fi which phone it really is.** Android checks the PC, but nothing checks the phone. That is why a code that pairs is only ever sent over the cable. A device that pretends to be the phone gets the page of an unpaired phone, which can do nothing.
- **The app's part** is `WirelessDebugging.java`, and `AfterRestart.java` for a restart. Both do nothing without the permission `WRITE_SECURE_SETTINGS`, which only the PC can give. On a Wi-Fi that isn't allowed, Android asks. Android 11 asked once more after a restart of the phone. The app tries twice and then waits for the next time the Wi-Fi comes back.
- **With both connections, `adb` lists the phone twice,** so every command needs `-s` and the right one. `pickPhone` in `src/phone.js` chooses.

## Turning the PC on

While the PC is off, there is no server to ask. So this is the one thing that our app does by itself, with Wake-on-LAN, a signal that network cards understand.

```mermaid
sequenceDiagram
  autonumber
  participant Server as src/server.js
  participant Page as public/waiting.js
  participant App as PcSwitch.java
  participant Card as The PC's network card

  Note over Server,App: while the PC is on
  Page->>Server: GET /api/deck
  Server-->>App: cookie "wake", the addresses of the network cards
  Server-->>Page: canWake, but not the addresses
  Note over Server,Card: the PC is off
  Page->>Page: "Waiting for the PC", with the button
  Page->>App: opens phonedeck:wake
  App->>Card: the signal, three times, to everyone on the Wi-Fi
  App-->>Page: event "wake", false when there is no Wi-Fi
  Note over Page: after 90 seconds without the PC: Try again
```

- **`src/network-cards.js` picks the cards** that are on a network right now, at most four. It leaves out the ones that programs make up.
- **The addresses are in a cookie,** because the app can read those of its page at any time, also after a restart of the phone. The page itself can't read this one. Only a paired phone gets it.
- **The button is there twice.** Mostly the page is still open when the PC goes off, and shows it. When the page can't load, such as after a restart of the phone, the app has its own.
- **The app says `PhoneDeckApp/2` in its name for the browser.** An older app has no number there, and its page shows no button.
- **Nobody answers the signal.** So neither the app nor the page knows whether it arrived. They only see the PC come back.

## From a change to the running deck

```mermaid
flowchart LR
  A["Commit a change,<br/>or extract a newer ZIP"] --> B["node tools/release.js"]
  B --> C{"Committed?<br/>Tests pass?"}
  C -- no --> D["Stops and<br/>says why"]
  C -- yes --> E["Copies it to<br/>releases/, names it<br/>in current.txt"]
```

The startup app looks at `current.txt` every second, and takes it from there:

```mermaid
flowchart TD
  E["New version in current.txt"] --> F["Stop the old deck,<br/>start this version"]
  F --> G{"Right answer<br/>in 15 seconds?"}
  G -- yes --> H["Note it in good.txt.<br/>The phone swaps the page<br/>without reloading"]
  G -- no --> I{"Another version<br/>in good.txt?"}
  H -- "it stops" --> J["Start it again"]
  J --> G
  J -- "3 quick stops" --> I
  I -- yes --> K["Put that one<br/>in current.txt"]
  K --> F
  I -- no --> L["Wait for a<br/>new release"]
  L --> E
```

The newest three versions stay on the PC, and a release deletes older ones. If a program still uses one of those, its folder stays until the next release.

A setup from nothing goes the same way: `Set up.cmd` starts `tools/setup.ps1`, which checks the programs, downloads the phone tool (`tools/download.ps1`), makes the first release, starts the startup app (`tools/startup.ps1`) and waits for the phone.

## Changing it

1. Change something. `node src/start.js --preview` shows it on the PC at port 8485, next to the running deck, and follows every change to the page. Open the link it prints.
2. Run the tests with `npm test`.
3. Commit it, then run `node tools/release.js`. In a folder without Git, it takes the files as they are.

Some things to keep to:

- Keep the [rules that keep it safe](#rules-that-keep-it-safe).
- It has to work on anyone's PC, so the code has no fixed drive letters or folders. Places of one PC go in `settings.local.json`.
- A text that can be too long, such as a name from outside, gets the choices under [Long names](#long-names).
- A new button gets a line in [dependencies.md](dependencies.md), and so does anything new that isn't ours. A test checks most of it. If people have to install something or have something for it, it also goes under [What you need](setup.md#what-you-need) in the guide, and on the front page when nothing works without it.
- Change the documents together with the code, and take a picture again when its screen changed.
- Leave passwords, pairing codes, network names and device ids out of the project.

`tools/release.js` only brings a version to your own deck. To publish one for everybody, see [below](#publishing-a-version).

| To do this | Change this |
|---|---|
| Add a function | A line in `src/actions.js`, and what it does in `pc/do.ahk`. It then shows up in the app to change the buttons. |
| Add a program | A line in `pc/programs.ahk`: how to recognise its window, and what starts it. Then a line with `program({ … })` and the same name in `src/actions.js`. |
| Add a website that is installed as an app | The same, with `website` and its name in the start menu instead of `window` and `start`. |
| Add a game from Steam | The same. What starts it is `steam://rungameid/` and the number of the game, which is in the address of its page in the Steam shop. |
| How long to hold a button | `HOLD_MS` in `public/grow.js` |
| Add a drawn icon | `public/icons.js` |
| Use a program's own icon | `tools/program-icons.ps1`, and `picture` in `src/actions.js`. |
| Add an example logo | An SVG file in `public/logos/`, drawn by yourself, and a line in `LOGOS` in `src/pictures.js` |
| Other colours for the buttons | `public/tiles.css`, used by the phone and by the app on the PC |
| Another colour to choose from | A line in `COLOURS` in `src/actions.js`, one in `public/tiles.css`, and one for `.player` in `public/deck.css` |
| How long until the buttons dim, or the phone goes black when the PC is off | `REST_AFTER_MS` in `public/deck.js` |
| How long until the phone's screen goes off, after the PC's | `SLEEP_AFTER_MS` in `public/deck.js` |
| What turns the PC's screen on again when it should stay off | `pc/keep-off.ahk` |
| How dark dimmed buttons are | `#dark.dim` in `public/deck.css` |
| Other sizes to choose from | `SIZES` in `src/layout.js` |
| How small and large the icons can be | `ICON_SIZES` in `src/layout.js` |
| How many profiles there can be, and how long a name | `PROFILES` and `NAME_LENGTH` in `src/layout.js`, and the same two numbers in `setup/` |
| A button with a list to choose from | `choose` in `src/actions.js`, and `choices` in its look. The buttons Profile and Speakers are the examples. |
| How wide a button usually is, and the least it needs | `wide` and `least` in `src/actions.js`. The rules for large ones are in `public/spans.js`. |
| Another text that can be too long | `makeLine` in `public/line.js`, `--shrink` in its font size, and `long` in `src/actions.js` for the choices |
| Another way to show the cover | A line in `FITS` in `src/actions.js`, and its look under `.player` in `public/deck.css` |
| Weather from another source | A file like `src/open-meteo.js`, and `SOURCES` in `src/weather.js` |
| A second colour for when a button is off | `other` in `src/actions.js` |
| Smaller lines on a button | `detail` and `foot` in its look. The button Weather is the example. |
| How long someone can stop a shutdown or a restart | `SECONDS` in `src/power.js`, and `WARNS_MS` in `src/timer.js` for a later one |
| How the music player looks | `public/player.js`, and `.player` in `public/deck.css` |
| What the phone says while the PC is away | `public/waiting.js`, and `makeWaiting` in `MainActivity.java` for when the page can't load |
| How the volume bar looks and moves | `public/slider.js`, and `.slider` in `public/deck.css` |
| How the volume bar on the PC looks, and how long it stays | `pc/volume-bar.ahk` |
| How large a step of Quieter and Louder is | `StepVolume` in `pc/do.ahk` |
| Another version of UniKey | `UniKeyVersions` in `pc/unikey.ahk` |
| The buttons someone starts with | `STANDARD` in `src/actions.js` |
| The Android app | `android/`, then `node tools/app.js`. It is only a frame around the page, so this is rare. |

### An example: a button that opens the calculator

In `src/actions.js`, in the list `ACTIONS`:

```js
{ id: 'calculator', label: 'Calculator', about: 'Opens the calculator', icon: 'grid', colour: 'moss', run: () => simple('calculator') },
```

In `pc/do.ahk`, above `default:`:

```ahk
case "calculator": Run "calc.exe"
```

## Publishing a version

This is for milestones, not for every change. The number is `version` in `package.json`: the last part goes up for repairs, the middle one for something new, and the first one when people have to set something up again.

1. Raise the number, and write in `CHANGELOG.md` what is new, in words for people who only use it. Commit and push that.
2. Make the file that people download. It has the same name every time, because the links in the guide go to it:
   ```
   git -c core.autocrlf=false archive --format=zip --output=build/phone-deck.zip HEAD
   ```
3. Extract it into an empty folder and run `node tools/test.js` there. Then do the same in a folder with the last version, over its files, because that is how people update.
4. Publish it, with the text for this version from `CHANGELOG.md` in `build/notes.md`:
   ```
   gh release create v1.0.0 build/phone-deck.zip --target main --title "1.0.0" --notes-file build/notes.md
   ```

The file holds only what is in Git, so no settings, keys or saved buttons.

## Rules that keep it safe

These are the reason a stranger can't use your PC through the deck. `npm test` checks them.

- **The phone sends only a name.** It never sends a command, a path or text to type. An unknown name gets 404. For the button Profile it can add which profile, for Speakers which of the connected ones, for Power one of `shut-down`, `restart` and `sleep`, for Shut down later a number of minutes, a time or `cancel`, and for the music player one of `previous`, `play`, `next`, `liked`, `open`, `queue`, or the id of a song in one of its two lists. Anything else does nothing.
- **Only what is on the phone right now works.** A function that you took off the phone is refused, and so is one from another profile until the phone changes to that profile.
- **A tap on a program's button only starts it when someone chose that on the PC.** The request always needs the word `start` next to the name, and it only works for a function that has something to start. In the list of songs a tap does start YouTube Music, because that is what the list is for.
- **Switching the PC off takes two taps.** A tap on Power only opens the choices, and a request without a choice does nothing. After that, someone still has three seconds to stop it, on the phone or at the PC.
- **The phone can ask for two things besides a button:** one tap on itself for full screen, and its own screen to go off. The second only works while the PC's screen is off.
- **Nothing on the network can reach it.** Both servers listen on `127.0.0.1` only. The phone comes in through `adb`, over the cable or over an encrypted Wi-Fi connection that the PC starts.
- **The signal that turns the PC on can do nothing else.** The app sends it to the home network only, and any device there could send one too.
- **Pairing only works over the cable,** because someone has to plug it in. On the Wi-Fi, any device could pretend to be the phone.
- **Only a paired phone works,** and only the PC can start the pairing.
- **Other websites are kept out.** The server refuses other host names, and requests that come from another page, also for a picture: that would tell a website which programs are on the PC. Its own page may not load anything from elsewhere.
- **The deck sends out one thing only:** what someone types to find their town, and then the place of that town, to Open-Meteo for the weather. The Bureau of Meteorology is only asked for the files of a state. None of it goes into the log. The project's owner gets nothing at all.
- **Nothing is hidden, for people or for an AI.** `test/promise.test.js` fails when the code gets an address on the internet that isn't on its list, or when a file has characters or comments that people don't see. It also fails when the project has a file that AI programs follow by themselves, such as `CLAUDE.md`: that would steer the AI of everyone who downloads it. The front page promises all this, so change both together. The test only runs in a Git checkout: in a download, people may change their own copy as they like.
- **What you listen to stays with you.** Only a paired phone gets the song and its cover, and only while the player is on the phone. The last 20 songs from the YouTube Music app are kept in `recent.json` on the PC, unless someone switches that off. They are never written to the log, and the deck sends them nowhere. Only when someone taps one, the YouTube Music app opens it. The names of the playlists and the playlist that plays now are only read when someone holds the player, and aren't kept in a file.
- **Nothing writes down keys.** `pc/keep-off.ahk` is the only script that sees them, and only while the screen stays off. It compares them with Esc and keeps nothing. `test/screen.test.js` checks that it has no way to write or send.
- **The scripts have a fixed list too.** `pc/do.ahk` and `pc/open.ahk` stop with code 2 at a name they don't know. The programs are in `pc/programs.ahk`.

### What it trusts

No rule covers these, so it is good to know them:

- **The other apps on the phone.** For the phone, the deck is whatever answers at `localhost`. A bad app there could pose as the deck, take over the pairing and press the buttons. It gets no further than the fixed list.
- **Whoever holds the phone.** The guide says what to do when it is lost.
- **Whatever is plugged into the PC as a phone.** `adb` lets the phone check the PC, but not the other way round.
- **Other accounts on the PC.** They can open the app on port 8486 and use `adb`, but not press a button. If they can change the project's folder, they can make the deck run anything. That is why the guide puts it in the user's own folder, and why `Set up.cmd` warns about any other.
- **The Wi-Fi, for working at all.** A device that poses as the phone can't press anything, but it can keep the real phone from connecting.

## Ports

| Port | What | Reached by |
|---|---|---|
| 8484 | The page with the buttons | The phone through `adb`, and this PC |
| 8486 | The app to change the buttons, always the first port plus 2 | This PC |
| 8485, 8487 | The same two for `--preview` | This PC |
| 5037 | Google's phone tool | This PC |
| 8491 to 8499 | The tests, while they run | This PC |

8484 is also in `android/src/local/phonedeck/MainActivity.java` and in `tools/phone-deck.ahk`.

## Files

| Folder | What is in it |
|---|---|
| `src/` | The deck itself. No packages from outside, only what Node.js brings. |
| `public/` | The page on the phone. `shell.js` stays when a new version is swapped in; `deck.js` is the rest. |
| `setup/` | The app on the PC to change the buttons |
| `pc/` | The scripts that act on Windows. `watch-pc.ahk` only looks. |
| `android/` | The Android app |
| `tools/` | Setting up, releasing, building the app, checking |
| `test/` | The tests |

These stay out of Git, because they belong to one PC only:

| What | Where | If it is lost |
|---|---|---|
| Key of the Android app | `secrets/app-key.p12` and `app-key.txt` | Remove the app from the phone and build it again |
| Settings, written by hand | `settings.local.json`, see `settings.example.json` | Write them again |
| Google's tools | `downloads/` | `tools/download.ps1` gets them again |
| The running deck | `installed/` | `tools/release.js` makes it again |
| Your profiles: which button does what | `installed/data/layout.json` | The standard buttons come back, in one profile |
| Which speakers were used last | `installed/data/speakers.json` | It learns them again |
| The town for the weather | `installed/data/weather.json` | Choose it again |
| When the PC shuts down later | `installed/data/timer.json` | It doesn't shut down |
| The last songs of the music player | `installed/data/recent.json` | The list fills again while you listen |
| Who is paired | `installed/data/secrets/paired.json` | The phone pairs again by itself, on the cable |
| Which phone to look for on the Wi-Fi, and its last address there | `installed/data/secrets/wifi.json` | Run `Use Wi-Fi.cmd` again |
| Icons of programs | `installed/data/pictures/` | The next release takes them again |
| Your own pictures for logos | The same folder, as `own-….png` | Choose them again. Until then, the button shows our drawing. |
| What happened | `installed/data/deck.log` | It starts a new one |

### Other places

Someone who keeps programs elsewhere can say so in `settings.local.json`. All of these are optional:

```json
{
  "places": {
    "deck": "E:\\Tools\\phone-deck",
    "adb": "E:\\Tools\\platform-tools\\adb.exe",
    "android": "E:\\Tools\\android-sdk",
    "ahk": "E:\\Tools\\AutoHotkey\\v2\\AutoHotkey64.exe"
  }
}
```

`deck` takes the place of `installed`. `src/config.js` finds everything, and `tools/places.js` tells the PowerShell scripts. A release writes the places down for the running deck in `data/places.json`.

The startup app gives the deck its version, port and data folder as `DECK_VERSION`, `DECK_PORT` and `DECK_DATA`. For a trial next to the real one, set `DECK_HOME` to another folder and `DECK_PORT` to another port, and keep the phone away from it, unplugged and with Wireless debugging off: the Android app only knows port 8484.

## Ideas for later

Nothing here is built yet.

### Our own secure connection over Wi-Fi, without Wireless debugging

**Why:** after a restart of the phone, someone has to tap Allow for Wireless debugging. It also gives the PC far more power over the phone than the deck needs.

- **Swap keys over the cable, once.** That is the moment someone proves that both belong together, as with pairing today. The PC and the app each keep the key of the other one, and refuse everyone else on the network. Everything between them is encrypted, with what Android and Node.js bring, never with something we make up.
- **The PC still goes to the phone.** The app waits for a connection and passes the page through it, as `adb reverse` does now. So the PC opens no port, the firewall needs no exception, and both servers stay on `127.0.0.1`.
- **It closes a gap.** Today the PC can't check over Wi-Fi which phone it really is. With its key it could.
- **What the app has to do itself then,** because `adb` does it today: open the deck, the tap for full screen, waking the screen and switching it off. Find out first how much of that Android allows an app. The rest could keep using `adb` where it is there.
- **To solve first:** how the PC finds the phone when its address changes, and how the app keeps waiting while Android saves battery.
- **The cable stays as it is,** also for the first pairing and for installing the app.

## What it depends on

[dependencies.md](dependencies.md) lists the programs, parts of Windows, websites and names that each button leans on, the versions that worked together, and what breaks most easily.

## When something is wrong

One button stopped, and the others work? Look at [what breaks most easily](dependencies.md#what-breaks-most-easily) first.

1. `node tools/check.js` shows what is ready and what is missing.
2. `deck.log` says what the deck did. "Open the log" at the icon near the clock opens it.
3. To see an error directly, choose "Pause the deck" at that icon and run `node src/start.js` in the project.

| In the log | Means |
|---|---|
| `Another deck is already running` | Something else uses port 8484, usually a second copy of the deck |
| `Google's phone tool did not start` | `adb` isn't where `src/config.js` looks for it |
| `The phone is on the Wi-Fi but doesn't accept this PC` | Android forgot this PC, which can happen after a week without it. Connect the cable once. |
| `The phone is asking whether to allow this PC` | Someone has to tap Allow on the phone |
| `Failed: …: do.ahk changed nothing` | The script ran, but Windows didn't change within 5 seconds |
| `Failed: PC screen: the screen didn't go off` | The same for the screen. The mouse and the keyboard work as usual then. |

Two things that are easy to forget:

- **`127.0.0.1` in scripts, not `localhost`.** Windows first tries another address for `localhost`, and PowerShell and AutoHotkey then wait too long.
- **Shortcuts made from inside a packaged app** can end up in a private copy of the Startup folder, where they do nothing. Run `tools/startup.ps1` from a normal window.
