# Set up the phone deck, step by step

This guide takes you from nothing to a phone full of buttons that control your PC. You don't need to know how to program. Follow the steps in order; each one says what you should see before you go on.

You do steps 1 to 5 once. After that, the deck starts by itself.

> **This has only been tested on our own setup:** one PC with Windows 11 and one Samsung Galaxy A70. On yours, some things may look different or not work right away. An AI can fit it to your PC and phone, and do most of these steps with you: see [Let an AI fit it to your PC](#let-an-ai-fit-it-to-your-pc).

**Contents:** [What you need](#what-you-need) · [1. Download it](#1-download-it) · [2. Unpack it](#2-unpack-it) · [3. Prepare the phone](#3-prepare-the-phone) · [4. Set it up](#4-set-it-up) · [5. Choose your buttons](#5-choose-your-buttons) · [6. The Android app](#6-the-android-app-optional) · [7. Without the cable](#7-without-the-cable-optional) · [8. Two microphones](#8-two-microphones-optional) · [9. Turn on the PC](#9-turn-on-the-pc-from-the-phone-optional) · [Let an AI fit it to your PC](#let-an-ai-fit-it-to-your-pc) · [When something doesn't work](#when-something-doesnt-work) · [Later](#later)

## What you need

- **A PC with Windows 11.** Windows 10 probably works too, but nobody has tried it yet. The deck uses Edge, which comes with Windows, to show the app where you choose your buttons.
- **An Android phone.** Any phone with Android 11 or newer. It was made with a Samsung Galaxy A70. An iPhone doesn't work. The phone needs Chrome, which most Android phones have, or later [our own app](#6-the-android-app-optional).
- **A USB cable that carries data.** Many cheap cables only charge. The one that came with the phone is a good choice. You need it at least once, also when you want to use Wi-Fi later.
- **Google's phone tool,** which is free. The setup gets it for you, after you say yes. Older versions of the deck also needed Node.js and AutoHotkey; this one doesn't.
- **USB debugging,** a hidden setting on the phone. [Step 3](#3-prepare-the-phone) shows how to turn it on.
- **An internet connection** for the downloads. Later, the deck itself only needs one for the weather and for songs from YouTube Music. The deck needs no account.

### Only for some buttons and extras

You can leave all of this out, and add it whenever you like.

| If you want this | You also need this |
|---|---|
| A button for Dota 2, Chrome, Claude or UniKey | That program on your PC. Dota 2 comes from Steam. |
| [Songs and playlists](#the-music-player) to choose from in the music player | YouTube Music, installed as an app on your PC. For your playlists and liked songs, you have to be signed in there. |
| [The weather](#the-weather) | An internet connection, and a town that you choose |
| [Speakers](#speakers-change-where-the-sound-comes-out) | Two or more speakers or headphones |
| [Switch microphone](#8-two-microphones-optional) | Two microphones, and their names in a small file |
| [Our own app](#6-the-android-app-optional) on the phone, instead of Chrome | Java, and Google's build tools (108 MB) |
| [The deck without the cable](#7-without-the-cable-optional) | The phone and the PC on the same home network, and Android's Wireless debugging |
| [Turning on the PC](#9-turn-on-the-pc-from-the-phone-optional) from the phone | Our own app, the PC on a network cable, and a setting called Wake on LAN in the PC |

The other buttons only need what comes with Windows. [This list](dependencies.md#what-each-button-needs) says it for each button.

## 1. Download it

**[Download the newest version](https://github.com/Vu-Chau/every-phones-a-deck/releases/latest/download/phone-deck.zip)**. You get a file called `phone-deck.zip`, with everything in it.

## 2. Unpack it

1. Open your Downloads folder. Click the ZIP file with the **right** mouse button and choose **Properties**. At the bottom, tick **Unblock** if you see it, then click OK. Windows is careful with files from the internet, and this tells it that you trust this one.
2. Click the ZIP file with the right mouse button again and choose **Extract All**. Windows suggests a place such as `C:\Users\Anna\Downloads\phone-deck`. Take out the word `Downloads\`, so that it says `C:\Users\Anna\phone-deck`, and click Extract. Other people who have an account on this PC can't change what is in there.

**You should see** a folder with files such as `Set up` and `README`.

Leave this folder where it is from now on. The deck runs from it.

## 3. Prepare the phone

The PC talks to the phone through a setting called **USB debugging**. It lets a PC that you approve send commands to the phone over the cable. It is hidden, so first you make it visible.

1. On the phone, open **Settings**, then **About phone**.
2. Find **Build number**. On a Samsung it is one step further, under **Software information**.
3. Tap **Build number seven times**. The phone may ask for your PIN. Then it says that you are a developer now.
4. Go back to Settings and open **Developer options**. On a Samsung it is at the very bottom; on many other phones it is under **System**.
5. Turn on **USB debugging** and confirm.

Don't connect the phone yet. That comes in the next step.

> Only allow your own PC. If you stop using the deck, turn USB debugging off again.
>
> An old phone with few apps is best. The deck trusts what runs on it: a bad app on the same phone could press your buttons.

## 4. Set it up

1. In the project's folder on the PC, double-click **Set up**. A window with text opens. It checks everything and tells you what to do.
2. It asks whether it may download **Google's phone tool** (8 MB), and shows a link to Google's licence. Type `y` and press Enter to accept.
3. It puts the deck in its place. If Windows asks about access to the network, you can click Cancel: nothing on the network has to reach your PC, also not when you use Wi-Fi later.
4. It asks whether the deck should **start whenever you sign in to Windows**. Type `y` or `n` and press Enter. To change that later, double-click **Set up** again and give the other answer. The deck isn't in the list of Windows under Settings, Apps, Startup, because Windows gets to that list much later.
5. It asks for the phone. **Connect the phone with the cable now.**
6. The phone asks **"Allow USB debugging?"**. Tick **Always allow from this computer**, then tap **Allow**.

**You should see** the buttons on the phone within about ten seconds:

![The buttons on the phone in three rows, each with an icon and a name, and a wide music player in the middle row](phone.png)

If the browser asks something the first time it opens, answer it, and the buttons come after that. Tap once and the page fills the screen.

**Try it:** tap Louder or Quieter. The sound on your PC changes, and the Sound button shows the new number.

If a step goes wrong, the window says what to do. You can double-click **Set up** again as often as you like.

## 5. Choose your buttons

Click the icon with four coloured squares near the clock on your PC. You may have to click the small arrow (**^**) there first. You can also open **Phone deck buttons** in the Start menu.

![The app on the PC: the buttons as they are on the phone, and a list of everything they can do](app.png)

- **Move a button:** drag it to another place.
- **Make a button larger or smaller:** pull the mark in its bottom right corner. Or click the button and use **−** and **+** for its width and height. Buttons in its way move to an empty spot. When there is none, they go back to the list on the right, and **Undo** brings them back. The music player needs a width of at least two. You can only do this on the PC, so nothing on the phone changes by accident.
- **Give a button something else to do:** drag a function from the list on the right onto it.
- **Give a button another colour:** click it, then click a colour below. **Default colour** brings the old one back. Some buttons look different when something is off, muted or paused. They have a second row of colours for that.
- **Make the icons larger or smaller:** move the slider **All icons**, below the buttons. To change only one, click that button and move **Icon size**. It then keeps its own size, until you click **Same as all**. When a text needs the space, a large icon becomes a little smaller by itself.
- **Give a button another logo:** click it, then a logo in the row below. [Here is more about it](#change-a-logo).
- **Put several buttons in one:** [use a folder](#folders-several-buttons-in-one).
- **Remove a button:** click it, then **Empty this spot**.
- **Change how many buttons there are:** choose another **Size**, from 2 large ones to 24. A smaller size only hides the other buttons. They come back with a larger one.

The phone changes right away. There is nothing to save.

**Do you like it as it is?** Click **Save as default** at the bottom. Then you can try something else, and **Back to default** brings back all of it: the buttons, folders, colours, logos and sizes.

- Each profile has its own default. A new profile takes over the one of the profile it was copied from.
- To change your default, arrange the buttons anew and click **Save as default** again. **Undo** works here too.
- As long as you haven't saved one, **Back to default** brings back the buttons that the deck came with. After that, **Original layout** does.
- A grey button means that your buttons already are like that.

Does a button do nothing? A few of them need a program of their own. [Here is what each one needs](#only-for-some-buttons-and-extras).

**You have a working deck now.** Everything below is optional.

### Change a logo

The buttons of programs show the programs' own logos, taken from your PC. The others have simple icons that we drew. You can give every button another one:

1. In the app on the PC, click a button, such as Edge.
2. In the row **Logo**, click the one you want. The phone shows it right away.

There are eight example logos to try: a sword, two screens, a boat, a planet, two friends, drawers, a cassette and a cat. You can use any of them for any button. Here, seven buttons have one:

![The buttons on the phone with example logos: two friends for the microphones, a sword for Dota 2, two screens for Remote Desktop, a boat for Edge, drawers for Files, a cat for Screenshot, and a cassette on the cover in the music player](logos.png)

- **To use a picture of your own,** click **Your own picture** and choose a file, such as a PNG or JPG. A square one with a see-through background looks best. The app makes a small copy of it, which stays on your PC and is only shown on your phone.
- **To go back,** click the first one in the row, or **Undo**. If a program's own logo is on your PC, that is the first one, and our simple icon comes second.
- **Some icons change,** such as the microphone, which is crossed out when you mute it. A logo of yours stays the same. The button still gets darker, or the second colour that you chose, and its name says **Mics muted**. Only the weather button shows less then: the temperature and the rain, but no sun or clouds.
- **In the Volume button,** the logo is on the bar to slide. Its two small buttons keep their icons.
- **In the music player,** the logo is on the corner of the cover. Without one of your own, it changes with what plays. The switch **Logo on the cover** takes it off.

Your own picture stays in the row while a button uses it. When none does, it is gone after the deck starts again, and you can choose the file once more.

**Do you share your deck?** On your own phone, you can use what you like. The logos of companies belong to them, though, and most of them [want to be asked](dependencies.md#what-the-companies-say-about-their-logos) before you publish them. Our example logos are free to share under [this project's licence](../LICENSE.md).

### Folders: several buttons in one

A folder is a button that holds other buttons, as on a phone. You could put everything to watch and read in one, and it only takes one spot. Small pictures on it show what is inside, in the same places as when it is open. Tap it, and it opens:

![The buttons on the phone. A folder with the name Watch and read is open and shows YouTube, Twitch, ABC News, Gemini and Claude](folder.png)

- **Tap a button in it.** It does what it always does, and the folder closes. It stays open for buttons that you may want to tap again, such as the volume or the next song.
- **To close it without choosing,** tap beside it, or wait fifteen seconds.

You make and fill it in the app on the PC:

1. Drag **Folder** from the list on the right onto a button.
2. Type a name next to **Folder name** and press Enter. Without one it is called Folder.
3. Drag functions from the list, or buttons from the phone, onto the folder. Or keep the folder chosen and click functions in the list.

![The app on the PC with a folder chosen. Below the buttons is its name, "5 of 12 buttons", and the five buttons in it](app-folder.png)

- **To change a button in a folder,** such as its colour or its logo, click it below the folder's name. Its size there is always the usual one.
- **To sort them,** drag one onto another.
- **To take one out,** drag it onto the phone or back to the list on the right. Or click it, then **Take it out of the folder**.
- **Empty this spot** takes off the folder with everything in it. **Undo** brings all of it back.

You can have four folders in each profile, with up to twelve buttons in each. A folder can't hold another folder, and a button is either in a folder or on the phone beside it, not both.

### Profiles: another set of buttons

A profile is a set of buttons with a name. You could have one for gaming and one for work, up to eight.

1. In the app on the PC, click **New profile**. It starts as a copy of the one you were on.
2. Type a name for it and press Enter.
3. Change its buttons. The other profiles stay as they are.

**To change profiles on the phone,** tap the **Profile** button. It shows the name of the profile you are on, and each tap goes to the next one. To pick one from a list, tap the small triangle in its corner, or hold the button.

![The Profile button has grown and shows the profiles, with a tick at the one that is on the phone](profiles.png)

- Keep a Profile button in every profile. Without one you can only change back on the PC, and the app tells you so.
- **Delete this profile** removes the one you are on. Changed your mind? Click **Undo** before you close the app.

### Go to a program, or start it

A tap on a program's button brings its window to the front. Usually it doesn't start a program that is closed, so that nothing opens by accident. A closed program has a small triangle in the corner of its button:

- **Tap the triangle, or hold the button.** The button grows, and you can choose **Start**.
- **Changed your mind?** Choose **Cancel**, tap beside it, or wait eight seconds.
- **Would you rather start it with one tap?** Click the button in the app on the PC and switch on **Start it with one tap when it is closed**. That button then has no triangle. Each program has its own switch.

![A button that has grown, with Cancel and Start](start.png)

**Facebook, YouTube, Twitch, ABC News and Gemini are websites.** You don't have to install anything for them. Start opens the site in a window of its own, in the browser that Windows uses for links. So you are signed in there as always. The next tap goes back to that window, and the buttons **Edge** and **Chrome** leave it alone.

- **A tab in your normal browser window doesn't count.** The button only knows the site's own window, so the first time it says that the site isn't open.
- **The buttons show our simple icons.** To see the site's own icon, install it as an app: open the site in Edge and choose **Install this site as an app** in the menu with the three dots, under **More tools** or **Apps**. Then double-click **Set up** again. The button uses that app from then on. Or [choose a picture](#change-a-logo) for it.
- **If Windows uses another browser for links,** such as Firefox, the sites open in Edge, because Firefox has no such windows. You sign in there once.

**Claude** is the program for Windows, which has to be on your PC.

### The music player

The wide button shows what is playing on your PC: the song, the artist, the cover, and how far it is, such as 1:23/4:05. A thin line above the three buttons shows that too. It works with YouTube Music, YouTube and other websites in your browser, with Spotify, and with every other player that tells Windows what it plays. You don't have to sign in or set up anything. When two things play, it shows the one that Windows names, usually the one that began last.

- **Tap the arrows** to go back or to the next song.
- **Tap pause, the cover or the name of the song** to pause. Another tap plays it again.
- **Hold it** to see the current playlist of YouTube Music, or all your playlists while nothing plays, see below.
- **When nothing is playing,** it shows songs to choose from, see below. Without the YouTube Music app it only says so, and is darker.

**See the current playlist.** Hold the player for a moment while a song plays or is paused:

![The buttons on the phone. In the wide music player is a list of songs without covers. The one that plays is light. On the left is an arrow to your playlists, and the name of this one](playlist.png)

- **The song that plays is light.** Scroll with your finger to see what comes next, or what was before.
- **Tap a song** to go to it.
- **Tap the arrow on the left** for all your playlists, to change to another one. See **Choose a playlist** below.
- **Or just wait.** The list closes by itself, 20 seconds after your last touch.

This works with YouTube Music as an app on your PC, because the deck reads the list from that app's window. If something else is open in it, such as the words of the song, the deck opens the list there first. For Spotify and a browser tab, the button says **No list for this player**.

**Start music from the phone.** While nothing plays, the player shows a list of songs instead:

![The buttons on the phone. In the wide music player is a list with Liked songs and four songs with their covers, and a part of the next ones](songs.png)

- **Scroll with your finger** to see more. The list begins with **Liked songs** and then has the last 20 songs that played.
- **Tap a song** to play it. YouTube Music opens on the PC, and the song starts after a few seconds. **Liked songs** plays the ones you gave a thumbs up. The other songs play in the playlist they were in.
- **While YouTube Music is closed,** the end of the list has **Open YouTube Music**, to choose something else there.
- **Would you rather open YouTube Music with one tap?** Click the player in the app on the PC and switch on **Open YouTube Music with one tap when it is closed**. While YouTube Music is closed, the whole player is then one button that opens it. Hold it to see the songs.

This needs YouTube Music as an app on your PC: open music.youtube.com in Edge and choose **Install this site as an app** in the menu with the three dots, under **More tools** or **Apps**. With the same app from two browser profiles, it opens the one you used last. Each song opens in a new window, and the deck closes the old window of YouTube Music, in which nothing plays. Now and then another song starts for a moment. The deck notices that, and goes to the one you chose.

The list is short at first and grows while you listen. A song only gets on it when it plays in that app for about ten seconds and its window shows the song's own page, because that is where the deck finds its address. Songs from Spotify or from a browser tab don't get on it.

The deck keeps these songs on your PC only. You choose what is in the list: click the player in the app on the PC, and switch **Liked songs** or **Last songs** on or off. Switching off **Last songs** also deletes the ones it has, and keeps no new ones.

**Choose a playlist.** When YouTube Music is open and nothing plays, hold the player. While a song plays, hold it too, and then tap the arrow on the left:

![The buttons on the phone. In the wide music player is a list with the names of playlists. On the left is an arrow to go back, and the words Your playlists](playlists.png)

- **Tap a playlist** to open it. That takes about three seconds, and the window on the PC shows it too.
- **Tap the arrow on the left** to go back to the songs, or to the player while a song plays.

Then you see what is in it:

![The buttons on the phone. In the wide music player is a list that begins with Play from the start, and then has songs with their artists. On the left is an arrow to go back, and the name of the playlist](playlist-songs.png)

- **Tap Play from the start,** or the song to begin with. The rest of the playlist follows.
- **Tap the arrow** to choose another playlist.

These are the playlists in the menu on the left side of YouTube Music. Right after you open it, that menu needs a few seconds. The deck reads the names and songs when you ask for them, and doesn't keep them. Of a long playlist, it shows the songs that YouTube Music loads at first.

It takes three spots next to each other. In the app on the PC you can drag it around like any other button. When you put it where other buttons are, they trade places with it, or go back to the list if it comes from there. You can also make it [larger or smaller](#5-choose-your-buttons). It needs a width of two, and then leaves out the cover. When it is two high, the cover is back, and larger.

It starts in the red of YouTube Music, and you can give it another colour like any button. The corner of the cover shows the logo of what plays: YouTube Music, YouTube, Twitch or another website that has a button on the deck, when it runs in a window of its own. For a normal tab, it is the logo of Edge or Chrome, because Windows doesn't say which website that is. For everything else, such as Spotify, it is a small note. To take it off, click the player in the app on the PC and switch off **Logo on the cover**. You can also [choose one](#change-a-logo), which then stays.

**Only YouTube Music.** Would you rather have the player for your music alone? Click it in the app on the PC and switch on **Follow only YouTube Music, and nothing else that plays**. It then ignores videos, streams and every other player, and its three buttons reach only YouTube Music. While YouTube Music plays nothing, it shows your songs to choose from, also while a video plays. This needs YouTube Music as an app on your PC, and the switch is only there when you have it. For a video you can still use the buttons **Previous**, **Play or pause** and **Next**.

The cover fills a space as big as one button. In the app on the PC, click the player and choose how:

- **Cropped:** fills the space, and its edges are cut a little.
- **Blurred edges:** the whole cover, with a blurred copy of it behind. Good for videos, which are wide.
- **Whole:** the whole cover, with the player's colour beside it.
- **Stretched:** fills the space, but faces and text get a little wider.

With the sliders **Song name** and **Artist** you make those larger or smaller, also in the lists. A larger name takes some height from the three buttons under it. A name that then doesn't fit any more follows your choice under [Names that are too long](#names-that-are-too-long).

The player can't like a song. With two players open, it shows the one that Windows calls the current one, mostly the one you used last.

### Volume: a bar to slide

Drag **Volume** from the list onto a button. It takes two spots next to each other, so it can replace **Quieter** and **Louder**: both are in it.

![The volume button on the phone: a bar over its whole width with the level, and below it Quieter and Louder](volume.png)

- **Slide your finger along the bar** to change the volume. It moves as far as your finger does, wherever you begin. So touching it by accident never makes the PC loud all at once.
- **Tap the bar** to mute the PC, and again for the sound. Sliding also brings the sound back.
- **Tap one of the two buttons below it** for a little less or more.

**The PC shows each change too,** for a moment and just above the taskbar, with the song that plays:

![A small dark bar with the cover of a song, its name and artist, and below them the volume as a line and as 69%](volume-bar.png)

- It comes for **Volume**, **Quieter**, **Louder** and **Sound**. The volume keys on a keyboard still bring up Windows' own bar.
- **To give it another colour,** click one of these four buttons in the app on the PC and choose one at **Bar on the PC's screen**. The bar shows right away how it looks. Each profile has its own.
- You can click through it, and it never interrupts what you type.

### Speakers: change where the sound comes out

Drag **Speakers** from the list onto a button. It shows the name of the ones in use, such as your headset or the speakers on your desk.

- **Tap it** to go back to the ones you used before. Another tap changes again, so two taps bring you back.
- **Tap the small triangle, or hold the button,** to choose from all that are connected. A screen with speakers inside counts too.

The first time, the deck doesn't know yet which ones you used before. Choose them once with the triangle. It also notices when you change them in Windows.

### Names that are too long

Songs, artists, towns, speakers and profiles can have long names. Click the button in the app on the PC and choose what happens to them:

1. **Its size:** **Shrink** makes it smaller until it fits, but never too small to read. **Keep size** leaves it large.
2. **Still too long:** when it doesn't fit then, it goes on in a **Second line**, it is **Running** sideways so that you can read all of it, or its end is **Cut off**.

It starts with **Shrink** and **Second line**. The artist only has room for one line. When two lines of a large name are too high for the button, they get smaller too.

### The weather

Drag **Weather** from the list onto a button. It shows the temperature now, the chance of rain, and the town. When it rains already, it says so.

1. Click the button in the app on the PC.
2. Type your town next to **Town** and press Enter.
3. Click the right one in the list.

**Tap the button** on the phone to see more. What it says depends on where the weather comes from:

| | In Australia: Bureau of Meteorology | Elsewhere: Open-Meteo |
|---|---|---|
| **Temperature** | Measured by the nearest weather station | Worked out for your town |
| **Chance of rain** | For today | The highest in the next six hours |
| **A tap** | Today and tomorrow, such as "Cloudy. Tomorrow 21°, rain 20%" | When rain starts or stops, such as "Rain likely from 6 pm" |

For a town in Australia you can choose between the two in the app on the PC, next to **Weather from**. Choose Open-Meteo too if the button keeps saying "No answer": some networks block the way to the Bureau.

Both are free and need no account. [Open-Meteo](https://open-meteo.com/) gets what you type to find your town, then the place of that town, and keeps such requests for up to 90 days. The [Bureau](http://www.bom.gov.au/) only learns which state you want the weather for. Like every website, both see your internet address. The Bureau's files are large, about 70 MB a day. Nothing is asked while the button isn't on the phone.

### Power: shut down, restart or sleep

Drag **Power** from the list onto a button. A tap doesn't switch anything off. It opens three choices: **Shut down**, **Restart** and **Sleep**. Changed your mind? Tap beside them, or wait eight seconds.

After **Shut down** or **Restart**, a small window in the corner of the PC's screen counts down three seconds. To stop it, click the button in that window, or tap **Power** on the phone again. **Sleep** starts right away, because nothing gets lost.

- **Save your work first.** A program with something unsaved can hold up a shutdown or a restart, and Windows then asks on the PC's screen what to do. But not every program does that.
- **This button can't switch the PC on or wake it,** because the deck runs on the PC. Use the PC's power button, its keyboard or its mouse, or [set up our app to do it](#9-turn-on-the-pc-from-the-phone-optional). The buttons then come back by themselves, after a shutdown or a restart once you have signed in.

### Shut down later

Drag **Shut down later** from the list onto a button. A tap opens two ways to say when:

- **In:** how long from now, such as 1 h 30 min.
- **At:** the time, such as 11:30 pm.

Change either one with the buttons under it, and the other one follows. Hold a button to go faster. Then tap **Shut down in …** or **Shut down at …**. The button lights up and shows the time and how long is left. Tap it again to change it, or choose **Don't shut down**.

- **The PC's screen says so too.** When you set a time, a small window in the corner shows it for ten seconds. One minute before the time, it comes back and counts down. **Don't shut down** in it stops everything. Some games that fill the whole screen can hide it.
- **It never closes a program by force.** When something isn't saved, Windows may ask on the screen and wait. The PC then stays on, so save your work before you leave.
- **It is forgotten** when the PC restarts, is switched off, or sleeps at that time. So it can't surprise you the next morning.

### PC screen: keep it off

The button **PC screen** turns the PC's screen off, and on again. Normally Windows also turns it on for every key and every small move of the mouse. To stop that:

1. Click **PC screen** in the app on the PC.
2. Switch on **Only the phone or Esc turns it on again**.

After a tap on **PC screen**, the screen then stays off until you tap it again or press **Esc** on the keyboard. It works like this:

- **The mouse and the keyboard do nothing while the screen is off.** So you can't type or click something by accident. Only Esc works. The deck looks at a key only to see whether it is Esc, and writes nothing down.
- **If the phone is lost or its battery is empty,** press Esc. If the deck stops, the mouse and the keyboard work as usual again.
- **On the lock screen it doesn't work.** Windows doesn't let other programs see the keys there, so the mouse and the keyboard turn the screen on.
- **It is only for this button.** When Windows turns the screen off by itself, because nobody used the PC for a while, the mouse and the keyboard turn it on as always.
- **Some screens may light up for a moment** when you move the mouse. Windows still turns them on, and the deck turns them off again within about a second. The three screens this was tried on need longer than that to wake, so they stayed dark.

### UniKey: Vietnamese or English

If you type Vietnamese with [UniKey](https://www.unikey.org/), drag **UniKey** from the list onto a button. A tap changes between Vietnamese and English, the same as a click on UniKey's icon near the clock. The button shows a red V for Vietnamese or a blue E for English, also after you change it with the keyboard.

When UniKey is closed, the button has a small triangle, like [other programs](#go-to-a-program-or-start-it): tap it, or hold the button, to start UniKey. The switch **Start it with one tap when it is closed** is there for this button too. The deck finds UniKey by itself when it is in the start menu, where UniKey 4.3 puts itself, or when it starts with Windows.

The button was made with UniKey 4.3 RC5 for 64-bit Windows. With another version a tap should still work, but then the button can't show which language is on.

### The phone stays awake

As long as the PC's screen is on, the phone doesn't sleep and the buttons stay visible. Leave the phone on a charger, because its screen is on all day.

- **After five minutes without a touch, the buttons dim a little.** The same bright picture all day can leave marks on some screens. A tap on a dimmed button works right away, and everything is bright again.
- **When the PC's screen goes off,** the phone's screen goes off too, after 15 seconds without a touch. It doesn't matter whether you used the button **PC screen** or Windows did it by itself. When the PC's screen comes on, the phone's screen does too. If another app was open on the phone, it stays off.
- **To use the phone while the PC's screen is off,** wake it as you always do, with its power button or a double tap. A tap on **PC screen** then turns the PC's screen on.
- **A phone with a PIN, pattern or password** asks for it each time it comes on. [This is how to do without](#later).
- **When the PC is off or out of reach,** the phone says "Waiting for the PC" and goes black after five minutes. The buttons come back by themselves together with the PC. It can also [turn the PC on](#9-turn-on-the-pc-from-the-phone-optional).
- **To let the phone sleep anyway,** press its power button.

## 6. The Android app (optional)

Without the app, the buttons are a page in Chrome, and that works. But Chrome was made for reading websites, and it got in the way:

- Each time it went to full screen, it showed an animation and a message.
- After a reload, the page stood upright again until someone tapped it.

That is why there is an app of our own. It shows the same buttons, but opens straight in full screen, always lies on its side and keeps the screen on.

You build it yourself, on your own PC. That sounds harder than it is.

1. **Install Java.** Open [adoptium.net](https://adoptium.net/temurin/releases/?os=windows&arch=x64&package=jdk), download the **.msi** file of the newest **LTS** version for Windows x64, open it, and click Next until it is done. Leave its choices as they are.
2. Connect the phone.
3. In the project's folder, double-click **Make the Android app**.
4. It asks whether it may download **Google's build tools** (108 MB). Type `y` and press Enter.

**You should see** "It is on the phone" in the window, and the app opens on the phone within about ten seconds. From now on, the PC opens the app instead of Chrome.

### Your own signing key

Android only accepts an app that is signed with a key, and it only accepts an **update** that is signed with the **same** key. Everyone who builds this app has their own key.

**You don't have to do anything for this.** The first time you build the app, a new key is made for you, in the folder `secrets` inside the project:

| File | What it is |
|---|---|
| `app-key.p12` | The key |
| `app-key.txt` | The password of the key, a long random text |

- **Never share these two files**, and never put them on the internet. Someone who has them could make a false update for your app. Git leaves the folder out by itself.
- **Keep a copy** if you like, for example on a USB stick.
- **If you lose them,** remove the app "Phone deck" from the phone and do step 3 again. You get a new key, and your buttons stay as they were.

## 7. Without the cable (optional)

The deck also works over your Wi-Fi. The phone can then stand anywhere in the room, on a normal charger that fills it faster than the PC does. Do this at home, on your own Wi-Fi.

1. The phone and the PC must be on the same network. The PC may be connected with a network cable.
2. If you use the Android app from step 6 and built it before 30 December 2026, build it again first.
3. **Connect the phone with the cable** one more time.
4. In the project's folder, double-click **Use Wi-Fi**.
5. The phone asks **"Allow wireless debugging on this network?"**. Tick **Always allow on this network**, then tap **Allow**.

**You should see** "You can unplug the cable" in the window. Unplug it. The phone says "Waiting for the PC" for a moment, and then the buttons are back.

From now on, both ways work. With the cable in, the deck uses the cable.

**What this turns on.** Android calls it **Wireless debugging**. A PC that your phone has allowed can then control the phone over that Wi-Fi, and the connection is encrypted. Other PCs are refused. Your PC opens nothing to the network.

**After a restart of the phone, or when the Wi-Fi was gone,** Android turns this off. The Android app from step 6 turns it on again by itself, so the deck comes back after a moment. After a restart, the phone may first ask once more whether to allow it: tap **Allow**. For that, **Use Wi-Fi** gives the app a special permission. The permission would let it change other settings of the phone too, but it changes only this one. Without the app, connect the cable and double-click **Use Wi-Fi** again.

**To go back to the cable only,** connect the cable, open the black window [described below](#when-something-doesnt-work), type `tools\deck.cmd wifi off` and press Enter.

## 8. Two microphones (optional)

The button **Switch microphone** changes between two microphones, for example a headset and one on your desk. It needs to know their names.

1. In Windows, open **Settings, System, Sound**. Under **Input** you see your microphones. Write down a part of each name that the other one doesn't have.
2. In the project's folder, copy `settings.example.json` and name the copy `settings.local.json`.
3. Open the copy with Notepad. `name` is what the button shows, and `match` is the part you wrote down:

   ```json
   {
     "microphones": [
       { "name": "Headset", "match": "Arctis" },
       { "name": "Desk", "match": "Yeti" }
     ]
   }
   ```

4. Save it, double-click **Set up** again, then click the icon near the clock with the right mouse button and choose **Restart the deck**.

Switching changes the microphone that Windows uses. A call that is already running usually keeps the one it started with.

## 9. Turn on the PC from the phone (optional)

While the PC is off, the phone says "Waiting for the PC". With the Android app from step 6, it also has a button there:

![The phone says Waiting for the PC, over the greyed out buttons, and has a large yellow button Turn on the PC](turn-on.png)

Tap it, and sign in to Windows when the PC is on. Your buttons come back soon after that. If the phone's screen is black, tap it first. Does it take minutes? Then your deck still starts the old way: double-click **Set up** again and answer `y`.

**What you need**

- The Android app, built on or after 31 December 2026. If yours is older, do [step 6](#6-the-android-app-optional) again. Your buttons stay as they are.
- The PC on your network with a **cable**. Over Wi-Fi, most PCs can't be turned on, or only from sleep.
- The phone on the **same network**, on Wi-Fi, also when it is on the USB cable.
- The phone must have had the buttons on it at least once since then, because the PC tells it how to do this.

**Allow it on the PC.** Try it from sleep first: tap **Power**, then **Sleep**, wait until the PC is quiet, and tap **Turn on the PC**. That often works right away. If it doesn't, or not after a full shutdown, change these:

1. **In the PC's BIOS.** These are the settings that work before Windows starts. Restart the PC and press the Delete or F2 key again and again until they open. Look for **Wake on LAN**, or a similar name, and switch it on. If there is something called **ErP**, switch that off, because it cuts the power to the network. On MSI boards, both are under **Settings, Advanced**: **Wake Up Event Setup**, then **Resume By PCI-E/Networking Device**, and **Power Management Setup**, then **ErP Ready**. Change nothing else, save, and restart.
2. **In Windows.** Click the Start button with the right mouse button and choose **Device Manager**. Under **Network adapters**, double-click the one for your cable. Under **Power Management**, tick **Allow this device to wake the computer**. Under **Advanced**, switch on **Wake on Magic Packet**, and **Shutdown Wake-On-Lan** if it is there.
3. **Fast startup.** In the old Control Panel, open **Power Options**, then **Choose what the power buttons do**, and take the tick from **Turn on fast startup**, if there is one.

On our own PC, with an MSI board and a network cable, it works after a full shutdown. Some PCs only wake from sleep, and Windows itself promises no more than that.

The signal goes to your own network only, not to the internet. It can turn a PC on and nothing else. Every device on your Wi-Fi could send one, with or without the deck.

## Let an AI fit it to your PC

Your PC has other programs, microphones and speakers than ours, and your phone may have other menus. You don't have to work that out yourself. An AI that can open a folder on your PC, read the files and run commands can do it with you. We use [Claude Code](https://claude.com/claude-code), but it can be another one. Most of them need an account, and some cost money.

1. Do [steps 1 and 2](#1-download-it), so that you have the project's folder.
2. Open that folder in the AI's program.
3. Copy this text, fill in the last two lines, and send it:

```text
Help me set up this project and fit it to my PC and my phone.

First read README.md and everything in docs, and run: tools\deck.cmd check
It was only tested on one PC with Windows 11 and one Samsung Galaxy A70, so look for what is different here.
Explain each step in plain words, and tell me what I have to do on the phone myself.
Ask me before you install something, change a setting of Windows, or change what starts with it.
Keep everything under "Rules that keep it safe" in docs/architecture.md.
Don't open the folders called "secrets", and don't send anything to GitHub.
Write down what you change in the code in MY-CHANGES.md.

My phone:
What I want on my buttons:
```

It can also add a button for a program you use, or find out why something doesn't work.

- **Read what it wants to do** before you say yes. An AI can be wrong.
- **This project hides nothing from you or your AI,** and collects nothing. [Here is what we promise](../README.md#your-data-and-your-ai), and how to let your AI check it first.
- **What it reads goes to the company behind it.** That is why the text keeps it out of the folders with your keys.
- **A new version of this project replaces the files it changed.** With `MY-CHANGES.md`, the AI can make the same changes again.

## When something doesn't work

First have a look at what is ready and what is missing. Open the project's folder, click the address bar at the top, type `cmd` and press Enter. A black window opens. Type this and press Enter:

```powershell
tools\deck.cmd check
```

It changes nothing. Every line says `ready`, `optional` or `missing`, and what to do about it. If your problem isn't in the list below, [an AI can look for it](#let-an-ai-fit-it-to-your-pc) on your PC.

| What you see | What to do |
|---|---|
| "Windows protected your PC" | Click **More info**, then **Run anyway**. It appears when **Unblock** in step 2 was skipped. |
| "Smart App Control blocked" something | Windows then only allows programs whose maker paid for a certificate, and we have none. Don't switch this protection off only for the deck. [Version 1.3.2](https://github.com/Vu-Chau/every-phones-a-deck/releases/tag/v1.3.2) has no program of its own, so it may still work there. |
| "This folder holds only the source" | You have the project's code without the ready programs. Use the link in [step 1](#1-download-it). |
| Set up keeps asking for the phone | Try another cable first; this is the usual reason. Then try another USB port on the PC, and check that USB debugging is still on. |
| Still nothing with a good cable | Some phones need a driver from their maker. Google has [a list with links](https://developer.android.com/studio/run/oem-usb). |
| USB debugging can't be turned on (newer Samsung phones) | Turn off **Auto Blocker** in Settings, Security and privacy. It blocks commands over USB. |
| The phone never asks "Allow USB debugging?" | In Developer options, tap **Revoke USB debugging authorisations**, then unplug the phone and connect it again. |
| "Waiting for the PC" on the phone | Is the PC on? Is the cable in, or is the phone on your Wi-Fi? Is the icon with four squares near the clock? If not, open **Set up** again. |
| It doesn't come back over Wi-Fi | Open the app "Phone deck" on the phone and wait half a minute. If that doesn't help, connect the cable and leave it in for a minute: the deck then repairs the connection by itself. If it still doesn't work, double-click **Use Wi-Fi** again. |
| "Allow wireless debugging on this network?" appears again | Tick **Always allow on this network** and tap **Allow**. Android asks once for each Wi-Fi access point, so a house with several of them can ask several times. |
| The PC doesn't find the phone on the Wi-Fi | Both must be on the same network, not on a guest Wi-Fi: that often keeps devices apart. A VPN on the PC or the phone can do the same. |
| "Not paired yet" on the phone | Connect the cable; pairing only works over the cable. If it stays, click the icon near the clock with the right mouse button and choose **Restart the deck**. |
| "Another key" while building the app | An app with another key is on the phone. Remove "Phone deck" from the phone and try again. |
| The battery hardly charges, or goes down | A USB port on a PC gives less power than a charger. Use the deck [without the cable](#7-without-the-cable-optional) and a normal charger, or try another port, a USB hub with its own power supply, or a less bright screen. |
| One button says "Didn't work on the PC" | Click the icon near the clock with the right mouse button and choose **Open the log**. The last lines say what went wrong. |
| A program's button says "isn't open" | A tap only goes to a program that is open. To start it, tap the small triangle or hold the button, or [switch on](#go-to-a-program-or-start-it) that one tap starts it. |
| "Claude isn't on this PC" | The button needs Claude's program for Windows. To open Claude in the browser doesn't count. |
| A website's button says "isn't open", but it is | It is open in a tab. The button only knows [the site's own window](#go-to-a-program-or-start-it): tap the small triangle and choose **Start**. |
| "Steam isn't on this PC" | The Dota 2 button starts the game through Steam. Install Steam, or give that button something else to do. |
| The antivirus program complains about the deck | Some are careful with small programs that few people have and that can press keys. Allow it only if you got it with the link in [step 1](#1-download-it). Or [build it yourself](architecture.md#changing-it) from the code that you can read here. |

## Later

**A new version of this project.** [What is new](../CHANGELOG.md) shows whether you want it. [Download it](https://github.com/Vu-Chau/every-phones-a-deck/releases/latest/download/phone-deck.zip) and extract it over the same folder: when Windows asks, choose to replace the files. Then double-click **Set up**. Your buttons, your key and your settings stay. If your old version was 1.3.2 or older, the folders `src` and `pc` have no use any more, and you can delete them. Node.js and AutoHotkey too, if nothing else on your PC needs them. If your old version was 1.1.0 or older, also delete the file `CLAUDE.md` in the folder: it has our own working rules, and an AI program could take them for yours. If the new version doesn't start, the last one that worked comes back by itself.

**Another place for the folder.** Click the icon near the clock with the right mouse button and choose **Close until the next sign-in**. Move the folder, then double-click **Set up** in the new place.

**The phone's lock screen.** The deck keeps the phone awake while the PC's screen is on, so you see it only after that. To get rid of it, choose **None** in Settings, Lock screen, Screen lock type. Some Samsung phones don't offer None. If you use no PIN or pattern, this line in the black window from above does the same. `false` instead of `true` brings it back:

```powershell
downloads\platform-tools\adb shell locksettings set-disabled true
```

Anyone who picks up the phone can then use it, see the password of your Wi-Fi in its settings, and allow another PC. So do this only with a phone that has nothing private on it and stays at home.

**If the phone is lost or you give it away.** Near your PC, someone who has it could still press your buttons over the Wi-Fi. To stop that:

1. In the project's folder, open `installed`, then `data`, then `secrets`.
2. Delete `paired.json`, and `wifi.json` if it is there.
3. Click the icon near the clock with the right mouse button and choose **Restart the deck**.

Your next phone pairs by itself on the cable. When you give the phone away, also reset it to how it came from the factory.

**What to keep a copy of.** Everything that is only yours is in these places. The deck also works without them; you would only have to set those things up again.

| What | Where in the project's folder |
|---|---|
| Your buttons and profiles | `installed\data\layout.json` |
| Your town for the weather | `installed\data\weather.json` |
| The last songs, for the music player | `installed\data\recent.json` |
| Your own pictures for logos | the files `own-….png` in `installed\data\pictures` |
| Your microphones | `settings.local.json` |
| The key of your Android app | `secrets` |

**Remove it all.**

1. In the black window from above, type `powershell -ExecutionPolicy Bypass -File tools\startup.ps1 -Remove` and press Enter. The deck no longer starts with Windows.
2. Click the icon near the clock with the right mouse button and choose **Close until the next sign-in**.
3. Type `downloads\platform-tools\adb kill-server` and press Enter. It stops Google's phone tool.
4. Delete the project's folder.
5. On the phone, remove the app "Phone deck" and turn off **Wireless debugging** and **USB debugging**.

---

How it all works inside, and how to change it: [architecture.md](architecture.md). What each button needs, and exact versions: [dependencies.md](dependencies.md).
