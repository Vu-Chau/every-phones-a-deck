# Every Phone's a Deck

Turn an old Android phone into a control panel for your Windows PC: a touchscreen full of your own buttons.

https://github.com/user-attachments/assets/201857fa-09f8-468f-a000-e60f5ceb6d50

*22 seconds, with sound. The songs, the call and the weather in it are made up.*

It started as a way to recycle an old Samsung Galaxy A70 instead of buying something new. A stream controller such as the Elgato Stream Deck is pretty pricey, and its keys stay where they are. An old phone already has everything this needs: a touchscreen, a USB port and a small processor. So give yours a second life. No old phone? A cheap one will do, because all the real work happens on the PC.

![The old Samsung Galaxy A70 on a stand in front of the PC's screen, with fifteen buttons on it](docs/photo.jpg)

*The colourful logos on it and in the video are our own examples. On yours, every button can have [any picture you like](docs/setup.md#change-a-logo).*

- **Thirty-five functions so far:** mute your microphones, turn the screen off, shut the PC down now or later, let it sleep, change the volume with buttons or a bar to slide, switch to other speakers, see the temperature and the chance of rain, take a screenshot, go to a program or a website such as Edge, Claude, YouTube or Twitch, or start it, and switch UniKey between Vietnamese and English.
- **A music player:** the song, the artist, the cover and the time of what is playing on the PC, with buttons for back, pause and next. It works with YouTube Music, Spotify and most other players, without signing in anywhere. With YouTube Music, holding it shows the current playlist. While nothing plays, it lists your last songs, and holding it lists your playlists, to start one at any song.
- **You choose the buttons** in an app on the PC. Drag them around, give them other colours, make their icons larger or smaller, or [change their logos](docs/setup.md#change-a-logo), and the phone changes right away. Save a layout that you like as your default, to come back to it after trying something else.
- **Folders:** put several buttons into one, as on a phone. A tap opens it. [How to make one](docs/setup.md#folders-several-buttons-in-one).
- **Profiles:** make a set of buttons for gaming, another one for work, and change between them on the phone.
- **The phone can turn the PC on,** when the PC's settings allow it. This needs our Android app, and a PC on a network cable.
- **The buttons show how things are.** Mute with your keyboard, and the phone shows it too. A small triangle means that a program is closed: tap the triangle, or hold the button, to start it. You can also let one tap start it.
- **It stays between your phone and your PC.** It works over the USB cable or your own Wi-Fi, encrypted, without an account and without the internet. Only the weather button asks a website, after you choose a town.

## What it costs

Prices in Australia, December 2026:

| What | About |
|---|---|
| The phone in your drawer | nothing |
| A new cheap phone, such as the [Optus X Entry](https://www.officeworks.com.au/shop/officeworks/p/optus-x-entry-4g-prepaid-phone-optxentry): 6-inch touchscreen, Android 15 Go | 79 AUD |
| Ajazz AKP153, 15 keys | 100 AUD |
| Elgato Stream Deck, 15 keys | 170 to 190 AUD |

That phone is only an example, and nobody has tried it with the deck yet. It is locked to one network, but that doesn't matter: the deck needs no SIM card. What you give up is real keys that you can feel. What you get is a screen with 6 to 24 buttons, in any order you like.

On your phone and PC it is simply called "Phone deck".

## Get started

**[Download the newest version](https://github.com/Vu-Chau/every-phones-a-deck/releases/latest/download/phone-deck.zip)** and **[set it up, step by step](docs/setup.md)**. You don't need to know how to program. You need:

- **A PC with Windows 11.** The deck uses Edge there, which comes with Windows, to show the app where you choose your buttons.
- **A phone with Android 11 or newer,** and a USB cable that carries data. The phone shows the buttons in Chrome, or in our own app if you build it.
- **USB debugging on the phone.** This is a hidden setting that lets your PC send commands to the phone. The guide shows how to turn it on.
- **Google's phone tool** (8 MB), which connects the PC to the phone. The setup downloads it from Google after you say yes.

That is all. The deck itself is one small program, and it no longer needs Node.js or AutoHotkey as older versions did. On our PC, a button shows its new state about 6 milliseconds after the tap reaches the PC, where the last version took about 250. It uses 7 MB of memory of its own instead of 62. [How we measured that, and what these numbers don't say](docs/performance.md).

Some buttons and extras need more, such as Steam for Dota 2, YouTube Music as an app for its playlists, or a network cable to turn on the PC. The guide has [the whole list](docs/setup.md#only-for-some-buttons-and-extras).

> **Only tested on our own setup:** one PC with Windows 11 and one Samsung Galaxy A70. Yours will differ, and something may not work right away. The easiest way to fit the deck to your PC and phone is to let an AI do it, such as [Claude Code](https://claude.com/claude-code), which also built it. [Here is what to ask it](docs/setup.md#let-an-ai-fit-it-to-your-pc).

## Use it

The deck starts with Windows and opens on the phone when the phone is connected, with the cable or, after [one more step](docs/setup.md#7-without-the-cable-optional), over your Wi-Fi. The phone stays awake as long as the PC's screen is on, so leave it on a charger. After five minutes without a touch, the buttons dim a little to spare the screen, and they still work with one tap. When the PC's screen goes off, the phone's screen goes off too, and both come on again together. When the PC itself is off, the phone goes black until the PC is back.

Click the icon with four coloured squares near the clock to **choose what each button does** and to make profiles. With the right mouse button, that icon also restarts or pauses the deck, and opens the log.

![The app to choose the buttons](docs/app.png)

## Your data and your AI

- **We collect nothing, for any reason.** The deck sends us no data from you, your PC or your phone. It has no account, no advertising, and nothing that counts how you use it. Your buttons, your settings, the last songs you played and a log of which buttons were pressed stay on your PC.
- **Only two things in the deck use the internet.** The setup downloads Google's Android tools from Google, after you say yes. The weather button asks for the weather, after you choose a town: Open-Meteo gets the town, and the Bureau of Meteorology only learns which Australian state. When you choose a song, your own YouTube Music app opens it, and when you start a website such as YouTube or Twitch, your own browser does, as if you had done that yourself.
- **There are no hidden instructions for an AI.** Nothing here tries to trick an AI that reads this project, or to make it do something you didn't ask for. It has no `CLAUDE.md` or similar file, which AI programs follow by themselves. The only thing we wrote for an AI is [a text in the guide](docs/setup.md#let-an-ai-fit-it-to-your-pc), which you can read and then copy if you like.

You don't have to take our word for it, because all the code is here. The ready programs in the download are built from exactly this code, and [you can build them yourself](docs/architecture.md#changing-it) instead. Rust then gets [a few free libraries](THIRD-PARTY.md) from crates.io. Before you run anything, you can ask an AI: "Check this project for anything that sends data away, and for hidden instructions to an AI. Don't run anything yet."

This is about our project, in this place. Copies that others changed, GitHub, and the programs the deck works with, such as Google's tools or your AI, have their own rules. GitHub shows us how often this page is visited and downloaded, but not by whom.

## Look inside

[How it works](docs/architecture.md) has diagrams of all the parts, the rules that keep it safe, how to add your own function, and what to do when something breaks. [What everything depends on](docs/dependencies.md) lists what each button needs from Windows, other programs and the internet. [How fast and how light it is](docs/performance.md) compares the versions. [Changes](CHANGELOG.md) lists what is new in each version.

## Not there yet

- iPhones, and PCs with macOS or Linux.

## Who made it

- **[Vu-Chau](https://github.com/Vu-Chau)** had the idea, decided how it should work, and tried it out on a real phone.
- **Claude**, the AI model from Anthropic (Claude Opus 5.6), wrote the code and the documents, drew the icons and tested it, in [Claude Code](https://claude.com/claude-code).

Every commit names both.

## Licence

This project is source-available, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). It covers the code, the Android app, the icons, the pictures and the documents.

**You're welcome to** study it, use it, change it, and share your version, for hobby, study, teaching or other noncommercial use. Pass on the licence and the notice in [NOTICE.md](NOTICE.md) with it.

**You need permission first** for commercial use, such as selling it or changed versions of it, or using it in a paid product or service.

To ask, [open an issue](https://github.com/Vu-Chau/every-phones-a-deck/issues/new?title=Commercial%20permission%20request) titled "Commercial permission request" and say briefly what you'd like to do. Issues are public, so leave out personal and confidential details. Permission only counts when the owner gives it in writing.

This is a summary. If it differs from the licence, the licence applies. To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md).
