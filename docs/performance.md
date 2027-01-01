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

## How it was measured

So that anyone can judge the numbers below, or repeat them:

- **The same script measures both.** `tools/measure.js` sends the same requests to both versions, in the same order, and stops the time in the same place. To the script, a version is only an address that answers.
- **In turns:** old, new, old, new, old, new. So a busy moment of the PC can't be the luck or the bad luck of one version.
- **Every number counts.** The tables use all rounds together, also the slow ones. [The folder `measurements`](measurements) has every single number, and `node tools/compare.js docs/measurements 1.3.2 2.0.0` makes the tables from them.
- **Middle, slow, worst.** In the middle means that half were faster. Slow means that nine of ten were faster. Worst is the slowest of all.
- **Random moments.** Before each change of the volume or a program, the script waits for a random time. Otherwise a version that looks every 0.4 seconds could always be caught right before its next look.
- **The same work.** Both had the same 12 buttons on the page and the same settings. The old one comes from the published version [1.3.2](https://github.com/Vu-Chau/every-phones-a-deck/releases/tag/v1.3.2).
- **The PC:** AMD Ryzen 5 5600X 6-Core Processor, 32 GB of memory, Windows 11 26H2, build 26300.10253, on 2 January 2027. For the old version: Node.js 20.11.1 and AutoHotkey 2.0.21. The new one was built with Rust 1.101.0, as for a release.

To repeat it, you need Node.js, AutoHotkey 2 for the old version, and Rust to build the helper, which changes the volume and opens the test window:

```
cargo build --release --bins --manifest-path rust/Cargo.toml --target-dir build/rust
node tools/measure.js build/rust/release/phone-deck.exe build/rust/release/measure-helper.exe new.json
node tools/measure.js <folder with 1.3.2> build/rust/release/measure-helper.exe old.json
```

### What these numbers don't say

- **It is one PC.** On another one, all numbers will be different. Which version is faster will hardly change, but by how much can.
- **The times end at the PC.** They stop when the PC has sent the new look. After that come the way to the phone (about 14 ms there and back over our Wi-Fi) and drawing it (about 16 ms on the Galaxy A70). Both versions need those in the same way, so on the phone the difference is as many milliseconds, but a smaller share.
- **The page and the phone app are the same in both.** Nothing here makes the phone itself faster or lighter.
- **It was a copy for measuring,** not the deck that runs every day: without the phone, and without the startup app. So row 1 doesn't count that one, in either version.
- **The old version had to be changed a little.** Its scripts only know the normal speakers, so `tools/measure.js` makes a copy of it that uses speakers nobody hears. It does the same steps, but asks for them by their id first. Everything else in it is as published.
- **The PC was in normal use,** with a browser and other programs open, and now and then a small job such as saving a file. In round 3, row 9 of the old version was slower than before, probably because of that. So small differences mean nothing. In row 2, 0.00% means too little to measure, and not nothing at all. Scripts of the old version that started and ended within those 40 seconds aren't in it, so its real number is a little higher.
- **Row 7 uses a small test window** with the file name of Remote Desktop, because a real program takes its own time to open.
- **Who measured:** the same AI that wrote the new version. So don't take its word for it, and run the script.

## The records

### 1.3.2 and 2.0.0

1.3.2 is the last one in JavaScript with AutoHotkey, and 2.0.0 is the one in Rust. Lower is better everywhere.

| # | What | Times, each | 1.3.2: middle / slow / worst | 2.0.0: middle / slow / worst | Middle |
|---|---|---|---|---|---|
| 3 | tap to answer, nothing to do | 150 | 0.7 ms / 0.9 ms / 2.6 ms | 0.5 ms / 0.7 ms / 1.6 ms | 1.4 times faster |
| 4 | tap to a changed volume | 72 | 59 ms / 79 ms / 123 ms | 6.3 ms / 6.8 ms / 7.6 ms | 9.2 times faster |
| 5 | tap to the new look | 72 | 253 ms / 395 ms / 442 ms | 6.4 ms / 6.9 ms / 7.7 ms | 39.3 times faster |
| 6 | change on the PC to the new look | 72 | 192 ms / 347 ms / 410 ms | 5.3 ms / 5.8 ms / 7.1 ms | 36.0 times faster |
| 7 | a program opens or closes | 36 | 393 ms / 682 ms / 690 ms | 9.9 ms / 14.1 ms / 18.7 ms | 39.7 times faster |
| 8 | start until the page answers | 15 | 145 ms / 162 ms / 209 ms | 24.7 ms / 41 ms / 110 ms | 5.8 times faster |
| 9 | all page files and the buttons | 60 | 21.4 ms / 32 ms / 56 ms | 8.7 ms / 10.1 ms / 13.6 ms | 2.5 times faster |

| # | What | Version | Each round |
|---|---|---|---|
| 1 | memory | 1.3.2 | 61.9 MB private, 122.7 MB in use, 4 programs; 64.7 MB private, 136.7 MB in use, 4 programs; 62.1 MB private, 122.9 MB in use, 4 programs |
| 1 | memory | 2.0.0 | 6.4 MB private, 37.0 MB in use, 1 programs; 7.6 MB private, 41.5 MB in use, 1 programs; 6.5 MB private, 37.1 MB in use, 1 programs |
| 2 | processor while nothing happens | 1.3.2 | 2.89% of one core; 3.08% of one core; 2.30% of one core |
| 2 | processor while nothing happens | 2.0.0 | 0.00% of one core; 0.04% of one core; 0.15% of one core |

Private memory belongs to the deck alone. "In use" also counts parts of Windows that it shares with other programs.

By hand:

| # | What | 1.3.2 | 2.0.0 | How |
|---|---|---|---|---|
| 10 | Reading the songs that come next | 461 ms; the list of all playlists 1410 ms | 331 ms; 1221 ms | Once each, while the same music was loaded. Most of it is waiting for YouTube Music's page, so take these as about the same. |
| 11 | From another song to the player | not measured | not measured | |
| 12 | Size on the disk | 2 MB, and before that Node.js (85 MB) and AutoHotkey (9 MB) | 4 MB, and nothing before that | The unpacked download. Much of the new one is the source, which isn't needed to run it. |
| 13 | The phone | 64 MB of memory; 16 ms in the middle and 36 ms for the slow ones to draw, and about half of the pictures were later than Android wants | not measured again | On the Galaxy A70. The page and the app are the same in both. |

**Why it is faster:** the old version started a small script for each tap. Other scripts looked at Windows every 0.3 to 0.7 seconds, so a button showed a change only after the next look. The new one is already running when a tap comes, and Windows calls it when something changes. That way of working isn't a secret of Rust. By our own estimate, the old version could have come down to about 45 ms in row 5 without Rust, by looking right after each tap. Nobody built that. What Rust adds is mainly that one small program does everything.

### The first try

Before the three rounds, each version was measured once, on the same day. These numbers aren't in the tables above. They are here because row 2 came out differently: the old version then needed 0.96% of one core, and later 2.3 to 3.1%. We don't know why. So take row 2 as "between one and three percent" for the old version, and "almost nothing" for the new one.

| # | What | 1.3.2: middle / slow / worst | The new one: middle / slow / worst |
|---|---|---|---|
| 1 | Private memory | 61.5 MB in 4 programs | 6.5 MB in 1 program |
| 2 | Processor while nothing happens | 0.96% of one core | 0.00% of one core |
| 3 | Tap to the answer | 0.6 / 0.6 / 1.8 ms | 0.5 / 0.7 / 1.2 ms |
| 4 | Tap to a changed volume | 44 / 49 / 73 ms | 6 / 7 / 7 ms |
| 5 | Tap to the new look | 230 / 408 / 429 ms | 6 / 7 / 7 ms |
| 6 | Change on the PC to the button | 202 / 331 / 361 ms | 5 / 6 / 6 ms |
| 7 | A program opens or closes | 371 / 578 / 623 ms | 11 / 13 / 14 ms |
| 8 | Start to a working page | 113 / 136 / 136 ms | 19 / 93 / 93 ms |
| 9 | The whole page and the buttons | 16.0 / 17.2 / 21.6 ms | 8.2 / 11.6 / 15.9 ms |
