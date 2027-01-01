# How fast and how light the deck is

The list that every version goes through, so that two versions can be compared fairly. `tools/measure.js` does
all rows marked "tool", with a copy of the deck of its own. It changes the volume only of speakers that nobody uses.
You may see the small volume bar for a moment.

## What counts

| # | What | How it is measured | Why it matters |
|---|---|---|---|
| 1 | Memory of everything that runs | tool: private memory of the deck and all its helpers, one minute after the start | The deck runs all day |
| 2 | Processor while nothing happens | tool: over 40 seconds, in percent of one core | Energy, and a quiet PC |
| 3 | From a tap to the answer | tool: a button that does nothing on the PC, 50 times | What the deck itself adds to every tap |
| 4 | From a tap to a changed volume | tool: unused speakers, 24 times | The work of a real button |
| 5 | From a tap to the new look on the button | tool: the same taps, until the page is told | What you see |
| 6 | From a change on the PC to the button | tool: another program changes the volume, 24 times | Keys and other programs change it too |
| 7 | From opening a program to its button | tool: a small test window, 12 times | Dota 2, Edge and the others |
| 8 | From starting the deck to a working page | tool: 5 starts | After an update or a restart |
| 9 | Loading the whole page and the buttons | tool: all files and `/api/deck`, 20 times | After the phone wakes up |
| 10 | Reading the songs that come next | by hand, while YouTube Music plays | Holding the player |
| 11 | From another song to the player | by hand, while music plays | The player |
| 12 | Size on the disk, and what has to be installed | by hand | Setting it up |
| 13 | On the phone: memory, processor and the time to draw | by hand: `dumpsys meminfo`, `ps` and `dumpsys gfxinfo` for `local.phonedeck` | An old phone |

## The records

### Version 1.3.2: JavaScript with Node, and AutoHotkey

Measured on 2 January 2027 with `node tools/measure.js js`, on a PC with a Ryzen 5 5600X, 32 GB of memory and
Windows 11 Home, with Node 20 and AutoHotkey 2. "Slow" is the slowest one in ten.

| # | What | In the middle | Slow | Worst |
|---|---|---|---|---|
| 1 | Memory of its own | 61.5 MB in 4 programs | | |
| 1 | Memory, with what it shares with others | 122.4 MB | | |
| 2 | Processor while nothing happens | 0.96% of one core | | |
| 3 | Tap to the answer | 0.6 ms | 0.6 ms | 1.8 ms |
| 4 | Tap to a changed volume | 44 ms | 49 ms | 73 ms |
| 5 | Tap to the new look | 230 ms | 408 ms | 429 ms |
| 6 | Change on the PC to the button | 202 ms | 331 ms | 361 ms |
| 7 | A program opens or closes | 371 ms | 578 ms | 623 ms |
| 8 | Start to a working page | 113 ms | 136 ms | 136 ms |
| 9 | The whole page and the buttons | 16.0 ms | 17.2 ms | 21.6 ms |
