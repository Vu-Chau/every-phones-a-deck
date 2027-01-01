# What everything depends on

Every button leans on something that isn't ours: a program, a part of Windows, or a website. When one of those changes, a button can stop working although nothing changed here. This page says what each one leans on, and where to look then.

The deck uses no packages from other people. Besides the programs below, there is only our own code.

**Contents:** [Every button](#what-every-button-needs) · [Each button](#what-each-button-needs) · [YouTube Music](#youtube-music) · [The phone](#the-phone) · [The internet](#the-internet) · [Setting up and building](#setting-up-and-building) · [Icons and pictures](#icons-and-pictures) · [Versions](#versions-that-worked-together) · [What breaks most easily](#what-breaks-most-easily)

## What every button needs

| What | What for | Where in the project |
|---|---|---|
| **Windows 11** | Everything on the PC. Windows 10 probably works too, but nobody has tried it. | |
| **Node.js** 20 or newer | Runs the deck | `src/` |
| **AutoHotkey** version 2 | Does the work on Windows: presses keys, moves windows, and looks how things are. `pc/do.ahk` has the small actions, and `pc/watch-pc.ahk` only looks. | `pc/` |
| **Google's phone tool** (`adb`) | Brings the page to the phone, over the cable or the Wi-Fi | `src/phone.js`, `src/wifi.js` |
| **An Android phone** with our app, or with Chrome | Shows the buttons. Our app needs Android 11 or newer. | `android/`, `public/` |
| **Edge** | Shows the app on the PC where you choose the buttons | `tools/phone-deck.ahk`, `setup/` |
| **The Startup folder** of Windows | Starts the deck after you sign in | `tools/startup.ps1` |

## What each button needs

"Not official" means that Microsoft or the maker of the program doesn't describe this way, so it can change without a word.

| Button | What has to be on the PC | What it leans on | Script |
|---|---|---|---|
| **Microphones** | A microphone | Windows' own sound service. The note at the mouse is ours. | `pc/audio.ahk`, `pc/note.ahk` |
| **Switch microphone** | Two microphones, with their names in `settings.local.json` | A call of Windows that is **not official** | `pc/switch-microphone.ahk` |
| **PC screen** | | The message of Windows that turns the screen off and on. Windows itself reports how it is now. To keep it off: two hooks of Windows, for the mouse and for the keyboard. | `pc/screen.ahk`, `pc/keep-off.ahk` |
| **UniKey** | UniKey, not running as administrator | Its hidden window and its messages, **not official**. To show the language, also a place in its memory that is only known for one version. | `pc/unikey.ahk` |
| **Power** | For sleep: a PC that can sleep | `shutdown.exe`, and Windows' own call for sleep | `pc/do.ahk`, `pc/notice.ahk` |
| **Shut down later** | The deck has to run until then | `shutdown.exe` | `pc/do.ahk`, `pc/notice.ahk` |
| **Lock PC** | | Windows' own call for it | `pc/do.ahk` |
| **Dota 2** | Steam, with the game | Steam's address `steam://rungameid/570`, and the program's name `dota2.exe` | `pc/programs.ahk`, `pc/open.ahk` |
| **Remote Desktop** | Comes with Windows | The program's name `mstsc.exe` | the same two |
| **Edge** | Comes with Windows | The program's name `msedge.exe` | the same two |
| **Chrome** | Chrome, installed for all users in the Program Files folder | The program's place and name | the same two |
| **Facebook** | Facebook as an app, from the Store or from a browser | The app's name in the start menu, exactly "Facebook" | the same two |
| **Files** | Comes with Windows | The program's name `explorer.exe`, and the kind of its windows | the same two |
| **Music player** | Any player that Windows knows about. For the lists: YouTube Music as an app, see [below](#youtube-music). | Windows' list of what plays, and the media keys | `pc/watch-music.ahk` |
| **Previous**, **Play or pause**, **Next** | A player that listens to the media keys | The media keys | `pc/do.ahk` |
| **Quieter**, **Louder**, **Volume**, **Sound** | Speakers | Windows' own sound service. The small bar on the PC also uses two fonts of Windows, Segoe UI and Segoe MDL2 Assets. | `pc/volume.ahk`, `pc/volume-bar.ahk` |
| **Speakers** | Two or more speakers | The same call as for the microphones, **not official** | `pc/switch-speakers.ahk` |
| **Weather** | Internet, and a town that you chose | A weather service, see [below](#the-internet) | `src/bom.js`, `src/open-meteo.js` |
| **Profile** | More than one profile | Nothing | |
| **Last window**, **Minimize** | | The order of the open windows | `pc/do.ahk` |
| **All windows** | | Task View, a part of Windows | `pc/do.ahk` |
| **Show desktop** | | A message of the taskbar that is **not official**. If it does nothing, Windows key + D. | `pc/do.ahk` |
| **Screenshot** | The Snipping Tool, which comes with Windows | Its address `ms-screenclip:` | `pc/do.ahk` |

## YouTube Music

The music player shows what plays from any player. But only YouTube Music can give it songs and playlists to choose from. YouTube Music has no official way for other programs to do that, so the deck reads the page in the app's window, as a program does that reads the screen aloud. It needs no key and no password. Your playlists and liked songs only show when you are signed in to YouTube Music in that app.

This all has to stay as it is:

| What for | What it leans on | Where |
|---|---|---|
| Finding the app | Its name in the start menu, exactly "YouTube Music". It can come from Edge, Chrome or the Store. | `pc/programs.ahk` |
| Reading the page | UI Automation, the part of Windows for screen readers, and that the browser describes its page to it | `pc/page.ahk` |
| Opening one of the last songs | Addresses like `https://music.youtube.com/watch?v=…&list=…`, and the browser's start option `--app-launch-url-for-shortcuts-menu-item`, which is **not official** | `pc/open.ahk` |
| Noting the last songs | The same address in the window, while it shows the song's page | `pc/watch-music.ahk` |
| Liked songs | YouTube Music's own name for that list, `LM` | `src/actions.js` |
| Showing and choosing from lists | The names below, and what `pc/queue.ahk` does with them | `pc/youtube-music.ahk` |

These are the names of the parts on the page. They are the same in every language, but YouTube can change them any day:

| Name on the page | What the deck finds with it |
|---|---|
| `ytmusic-player-bar` | The title of what plays, at the bottom |
| `ytmusic-player-queue-item` | The songs of the current playlist |
| `ytmusic-queue-header-renderer` | The name of the current playlist |
| `ytmusic-item-thumbnail-overlay-renderer` | The play button on a song's picture |
| `toggle-player-page-button`, `tab-header` | The buttons that open the song's page, and the list on it |
| `ytmusic-guide-entry-renderer` | Your playlists, in the menu on the left |
| `guide-button` | The button that opens this menu |
| `ytmusic-responsive-header-renderer` | The name of an opened playlist |
| `ytmusic-responsive-list-item-renderer` | The songs in it |
| `ytmusic-shelf-renderer` | Where the suggestions below it begin |

## The phone

| What | What it leans on | Where |
|---|---|---|
| The page itself | The browser inside Android (WebView) for our app, or Chrome | `public/` |
| Opening it, and the way back to the PC | USB debugging, and Android's commands `am` and `pm` | `src/phone.js` |
| Without the cable | Android's Wireless debugging, on the same Wi-Fi. Our app switches it on again after a restart of the phone. For that it has a permission that only the PC can give (`WRITE_SECURE_SETTINGS`). | `src/wifi.js`, `WirelessDebugging.java` |
| The whole screen in Chrome | A tap that the PC sends, because Chrome only allows it after one | `src/phone.js` |
| The phone's screen going off and on with the PC's | The keys for that, sent by the PC | `src/phone.js` |
| **Turn on the PC** | Our app, the phone's Wi-Fi, a PC on a network cable, and Wake on LAN in its BIOS and in Windows | `PcSwitch.java`, `src/network-cards.js` |

## The internet

Of the deck itself, only the weather needs it. No service here needs an account or a key.

| Address | What for | When |
|---|---|---|
| `ftp.bom.gov.au` | The weather in Australia, from the Bureau of Meteorology. The names of its files are in `src/bom.js`. | At most every 15 minutes, while the button is on the phone |
| `api.open-meteo.com` | The weather everywhere else | The same |
| `geocoding-api.open-meteo.com` | Finding a town | While you search for one |
| `dl.google.com` | Google's tools | Once, while setting up, after you agree |
| `music.youtube.com` | A song. YouTube Music's own app opens it, not the deck. | When you choose one of the last songs |

## Setting up and building

| What | What for | Needed? |
|---|---|---|
| PowerShell 5.1 and `curl.exe` | The setup. Both come with Windows. | Yes |
| Java JDK 11 or newer | Building the Android app | Only for our app |
| Google's build-tools and the Android 11 platform | The same | Only for our app |
| Git | Keeping versions of your changes | No |

`node tools/check.js` shows which of these are on your PC, and what is missing.

## Icons and pictures

| What | Where it comes from | In this repository |
|---|---|---|
| The drawn icons, also the V and E for UniKey | Our own, in `public/icons.js` | Yes, under this project's [licence](../LICENSE.md) |
| The eight example logos, for any button | Our own, in `public/logos/` | Yes, the same |
| The deck's own icon | Our own | Yes, the same |
| The real icons of Edge, Chrome, Files, Remote Desktop, Dota 2, Facebook and YouTube Music | Taken from the programs on your own PC by `tools/program-icons.ps1` | No. They belong to their owners and stay on your PC. |
| A picture that you chose as a logo | From your PC. The deck keeps a small copy. | No. It stays on your PC. |
| The covers of songs | From the player on your PC | No, for the same reason |

Without a program's own icon, its button shows a drawn one. [You can also give it another logo](setup.md#change-a-logo). Please keep real logos and covers out of anything you send to this project, also out of pictures of the screen. [NOTICE.md](../NOTICE.md) has the rest.

### What the companies say about their logos

Read on 31 December 2026. None of these pages makes an exception for a free or open project, or for a button that opens the program. So the real icons stay out of this repository, and each deck takes them from its own PC. This is a summary, not legal advice.

| Whose | Its icon in a public repository | Its rules |
|---|---|---|
| Microsoft: Edge, Files, Remote Desktop | Only with a licence from Microsoft | [Trademarks](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks), [icons and screenshots](https://www.microsoft.com/en-us/legal/intellectualproperty/copyright/permissions) |
| Google: Chrome | Only after a request through Google's form | [Showing Google's brand](https://partnermarketinghub.withgoogle.com/brands/google/branding-guidelines/how-to-show-googles-brand/) |
| YouTube: YouTube Music | Only after approval through YouTube's form | [Brand request](https://support.google.com/youtube/contact/brand_request?hl=en) |
| Meta: Facebook | Only for the uses in its guide, or with permission. The guide names neither a button like ours nor passing the file on. | [Facebook logo](https://www.meta.com/brand/resources/facebook/logo/) |
| Valve: Dota 2 | Only with Valve's written consent. Fan art is free for noncommercial use, but Valve doesn't say that a copied icon counts as that. | [Subscriber agreement](https://store.steampowered.com/subscriber_agreement/), [trademarks](https://store.steampowered.com/legal) |

The names of the programs in plain text are another matter: Microsoft and Google allow them, as long as nothing suggests that they belong to this project or support it.

## Versions that worked together

Seen working on 31 December 2026. Newer ones usually work too. When something stopped after an update, compare with this list.

| What | Version | Where from |
|---|---|---|
| Windows | 11 Home, 26H2 (build 26300) | |
| Node.js | 20.11.1. The tests also pass with 24.24.0. | [nodejs.org](https://nodejs.org/dist/) |
| AutoHotkey | 2.0.21 | [autohotkey.com](https://www.autohotkey.com/download/2.0/) |
| Edge | 159 | Comes with Windows |
| UniKey | 4.3 for 64 bit, of 29 September 2020. Its file has 1,272,216 bytes. | |
| Phone | Samsung Galaxy A70, Android 11 | |
| Chrome and WebView on the phone | 159 | |
| Android platform-tools | 37.0.3 | `tools/download.ps1` |
| Android build-tools | 37.0.0 | `tools/download.ps1` |
| Android platform | 30 (Android 11), revision 3 | `tools/download.ps1` |
| Java JDK | Eclipse Temurin 25.0.5 | [adoptium.net](https://adoptium.net/temurin/releases/) |

Websites have no version. What the deck knows about YouTube Music's page is from the same day.

`tools/download.ps1` holds the exact address and checksum of each Google file, and refuses any other. To use a newer one, change both there. The build-tools version is also in `tools/app.js`.

## What breaks most easily

The likeliest first:

| What changes | What you notice | Where to look |
|---|---|---|
| YouTube Music's page | "No list for this player", "No playlists found" or "No songs found", or the last songs stop growing. Back, pause and next still work. | The names [above](#youtube-music), in `pc/youtube-music.ahk` |
| The browser's start option | A last song opens the app, but doesn't play | `PlaySong` in `pc/open.ahk` |
| UniKey, after an update | The button switches, but doesn't show the language | `UniKeyVersions` in `pc/unikey.ahk` |
| The Bureau's files | The weather stops, but only in Australia. Until it is fixed, choose Open-Meteo in the app on the PC. | `src/bom.js` |
| Windows, after a large update | Speakers or Switch microphone "didn't work on the PC" | `SetDefault` in `pc/audio.ahk` |
| Android, after a large update | The phone doesn't connect without the cable. With the cable it still does. | `src/wifi.js` |

When you add a button or lean on something new, add its line here too. `test/dependencies.test.js` fails when a button, a script, an address or a name from YouTube Music's page is missing.
