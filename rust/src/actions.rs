// The complete list of things the phone may trigger. Which of them are on the phone, and where, is chosen in the app on
// the PC. The phone only ever sends an id, and only one that is on it works.
use crate::audio::{self, MICROPHONES, SPEAKERS};
use crate::board::{self, watch};
use crate::config::config;
use crate::doing;
use crate::keep_off::keep_off;
use crate::layout::Layout;
use crate::music::Music;
use crate::network_cards::network_cards;
use crate::notice::{note, notice, Kind};
use crate::phone;
use crate::power::{self, Power};
use crate::programs::{go_to, Went};
use crate::queue::{is_in_playlists, is_in_queue, App, Lists};
use crate::recent::Recent;
use crate::screen::{self, Screen};
use crate::server::{Action, Deck, Look, Picture, Says, Work};
use crate::speakers::Speakers;
use crate::timer::{OnNo, Shown, Timer};
use crate::util::{log, Locked};
use crate::volume_bar;
use crate::watch_music::{self, Watching};
use crate::weather::Report;
use crate::youtube::{self, Entry};
use crate::{fields, unikey};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Mutex};

// - `picture` is the program's own icon, if this PC has it. Otherwise the page draws `icon`. Someone can choose another
//   logo for every button. So what `icon` says should also be in the label or the colour. Only the sky of the weather
//   isn't.
// - `colour` is the one it has until someone chooses another, from COLOURS. A button that is off is dark. With `other`,
//   someone can choose a colour for that too, and it says when that is.
// - `wide` is how many spots it likes to have, side by side, and `least` how many it needs. `player` makes it look like a
//   music player, and `logo` is a program's own icon in its corner. `slider` makes it a bar to slide, with two buttons.
// - `quick` buttons count every tap, also while the last one is still running.
// - `starts` has a small triangle while its program is closed, with a Start in it. `chooses` has several things to choose
//   from.
// - `town` lets someone choose a town for it in the app. `can_stay` lets someone choose that the mouse and the keyboard
//   don't turn the screen on, see screen.rs.
// - `long` is for a button whose text can be too long, and says which text. It lets someone choose from NAMES and REST.
const fn button(id: &'static str, label: &'static str, about: &'static str, icon: &'static str, colour: &'static str) -> Action {
    Action { id, label, about, icon, colour, picture: None, other: None, long: None, logo: None, wide: None, least: None, player: false, slider: false, quick: false, bar: false, can_stay: false, town: false, starts: false, chooses: false }
}
// A program. A tap goes to it when it is open. While it is closed, its button has a small triangle: a tap on that, or
// holding the button, makes the button grow, with a Start in it. In the app on the PC someone can choose that a normal tap
// starts it instead. How to find each of them is in programs.rs.
const fn program(id: &'static str, label: &'static str, icon: &'static str) -> Action {
    Action { picture: Some(id), starts: true, ..button(id, label, "Goes to it. The triangle starts it", icon, "paper") }
}
const PLAYER: &str = crate::programs::YOUTUBE_MUSIC;

/// It holds other buttons, which the app on the PC puts in. The page opens it by itself, so it never triggers anything.
const fn folder(id: &'static str) -> Action {
    Action { long: Some("Long folder name"), ..button(id, "Folder", "Opens to show the buttons you put in it", "container", "steel") }
}

pub static ACTIONS: [Action; 38] = [
    Action { other: Some("When muted"), ..button("mute", "Microphones", "Mutes or unmutes all microphones", "mic", "amber") },
    button("switch-mic", "Switch microphone", "Changes to your other microphone", "mic", "ochre"),
    Action { other: Some("When off"), can_stay: true, ..button("screen", "PC screen", "Turns the PC's screen off or on", "screen", "steel") },
    Action { other: Some("On English"), starts: true, ..button("unikey", "UniKey", "Types Vietnamese or English", "key-v", "steel") },
    Action { chooses: true, ..button("power", "Power", "Shut down, restart or sleep", "power", "steel") },
    Action { other: Some("When not set"), chooses: true, ..button("timer", "Shut down later", "In an hour, or at a time you choose", "timer", "amber") },
    button("lock", "Lock PC", "Windows asks for your sign-in", "lock", "steel"),
    program("dota", "Dota 2", "game"),
    program("remote", "Remote Desktop", "remote"),
    program("edge", "Edge", "globe"),
    program("chrome", "Chrome", "globe"),
    program("facebook", "Facebook", "globe"),
    program("youtube", "YouTube", "video"),
    program("twitch", "Twitch", "live"),
    program("abc-news", "ABC News", "news"),
    program("claude", "Claude", "chat"),
    program("gemini", "Gemini", "chat-dots"),
    Action { about: "Goes to your folders", ..program("files", "Files", "folder") },
    Action { other: Some("When paused"), long: Some("Long names"), wide: Some(3), least: Some(2), player: true, logo: Some("youtube-music"), quick: true, starts: true, chooses: true, ..button("music", "Music player", "What is playing, on two spots or more", "music", "youtube") },
    Action { quick: true, ..button("previous", "Previous", "Goes back a song or video", "previous", "petrol") },
    Action { quick: true, ..button("play", "Play or pause", "Music or video", "play", "petrol") },
    Action { quick: true, ..button("next", "Next", "Skips to the next song or video", "next", "petrol") },
    Action { quick: true, bar: true, ..button("quieter", "Quieter", "Turns the sound down a little", "quieter", "wine") },
    Action { quick: true, bar: true, ..button("louder", "Louder", "Turns the sound up a little", "louder", "wine") },
    Action { other: Some("When muted"), wide: Some(2), least: Some(2), slider: true, quick: true, bar: true, chooses: true, ..button("volume", "Volume", "A bar to slide, with Quieter and Louder", "volume", "wine") },
    Action { other: Some("When muted"), bar: true, ..button("sound", "Sound", "Mutes or unmutes the PC's sound", "sound", "wine") },
    Action { long: Some("Long speaker name"), chooses: true, ..button("speakers", "Speakers", "Changes to the ones you used before", "speakers", "wine") },
    Action { town: true, long: Some("Long town name"), ..button("weather", "Weather", "Temperature, and the chance of rain", "sun-cloud", "petrol") },
    Action { long: Some("Long profile name"), quick: true, chooses: true, ..button("profile", "Profile", "Changes to your next set of buttons", "profile", "ochre") },
    button("last-window", "Last window", "Goes back to the one before", "windows", "moss"),
    button("all-windows", "All windows", "Shows everything that is open", "grid", "moss"),
    button("minimize", "Minimize", "Hides the window in front", "minimize", "moss"),
    button("desktop", "Show desktop", "Hides all windows, or shows them", "desktop", "moss"),
    button("screenshot", "Screenshot", "You pick a part of the screen", "screenshot", "moss"),
    folder("folder-1"),
    folder("folder-2"),
    folder("folder-3"),
    folder("folder-4"),
];

/// The colours to choose from for a button. How they look is in public/tiles.css.
pub const COLOURS: [(&str, &str); 8] = [
    ("amber", "Yellow"), ("ochre", "Brown"), ("youtube", "YouTube Music red"), ("wine", "Dark red"),
    ("moss", "Green"), ("petrol", "Blue-green"), ("steel", "Grey-blue"), ("paper", "Cream"),
];
/// How the cover can fill its space in the music player. The first one is the usual. How they look is in public/deck.css.
pub const FITS: [(&str, &str); 4] = [("crop", "Cropped"), ("blur", "Blurred edges"), ("whole", "Whole"), ("stretch", "Stretched")];
/// Two choices for a name that is too long for its space: its size, and what happens when it still doesn't fit. The first
/// ones are the usual ways. public/line.js does it.
pub const NAMES: [(&str, &str); 2] = [("shrink", "Shrink"), ("keep", "Keep size")];
pub const REST: [(&str, &str); 3] = [("wrap", "Second line"), ("run", "Running"), ("cut", "Cut off")];

/// How the phone looks until something else is chosen in the app.
pub fn standard() -> Value {
    let buttons = ["mute", "screen", "dota", "remote", "edge", "music", "", "", "files", "profile", "quieter", "louder", "sound", "desktop", "screenshot"];
    json!({ "columns": 5, "rows": 3, "buttons": buttons.map(|id| if id.is_empty() { Value::Null } else { json!({ "id": id, "on": true }) }) })
}

// ---- How a button looks, from the words on the board
fn mics_look(now: &str) -> Look {
    match now {
        "on" => fields! { "state": "on", "label": "Mics on", "icon": "mic" },
        "muted" => fields! { "state": "off", "label": "Mics muted", "icon": "mic-off" },
        _ => fields! { "state": "off", "label": "No mic", "icon": "mic-off" },
    }.into()
}
fn screen_look(now: &str) -> Look {
    if now == "on" { fields! { "state": "on", "label": "PC screen on", "icon": "screen" } } else { fields! { "state": "off", "label": "PC screen off", "icon": "screen-off" } }.into()
}
fn unikey_look(now: &str) -> Look {
    match now {
        "on" => fields! { "state": "on", "label": "Vietnamese", "icon": "key-v" },
        "off" => fields! { "state": "off", "label": "English", "icon": "key-e" },
        "closed" => fields! { "state": "closed" },
        _ => fields! {},
    }.into()
}
/// The level, such as "40", or "40 muted"
fn sound_look(now: &str) -> Look {
    if now.contains(' ') { fields! { "state": "off", "label": "Sound muted", "icon": "sound-off" } } else { fields! { "state": "on", "label": format!("Sound {now}%") } }.into()
}
fn volume_look(now: &str) -> Look {
    let (level, muted) = now.split_once(' ').unwrap_or((now, ""));
    fields! { "level": level.parse::<i64>().unwrap_or(0), "state": if muted.is_empty() { "on" } else { "off" } }.into()
}
/// The number of a microphone in the settings, or 0 for any other
fn microphone_look(now: &str) -> Look {
    let name = now.parse::<usize>().ok().and_then(|number| config().microphones.get(number.checked_sub(1)?));
    fields! { "label": name.map_or("Other mic".into(), |one| format!("{} mic", one.name)) }.into()
}
fn program_look(now: &str) -> Look {
    fields! { "state": (now != "open").then_some("closed") }.into()
}
/// With more than one set of buttons, the button carries the name of the one that is on the phone, and the triangle lets
/// someone choose another.
fn profile_look(layout: &Layout) -> Look {
    let (active, profiles) = layout.all();
    if profiles.len() < 2 {
        return Look::default();
    }
    let list: Vec<Value> = profiles.iter().map(|one| json!({ "id": one.id, "label": one.name })).collect();
    let name = profiles.iter().find(|one| one.id == active).map(|one| one.name.clone());
    fields! { "label": name, "choices": json!({ "question": "Choose a profile", "now": active, "list": list }) }.into()
}

// ---- The work
static PHONE: Mutex<Option<String>> = Mutex::new(None); // the connected one, as Google's tool calls it
pub fn phone() -> Option<String> {
    PHONE.hold().clone()
}
pub fn phone_is(serial: Option<&str>) {
    *PHONE.hold() = serial.map(String::from);
}

pub struct Buttons {
    layout: Arc<Layout>,
    deck: Arc<Deck>,
    pub screen: Arc<Screen>,
    power: Arc<Power>,
    timer: Arc<Timer>,
    speakers: Speakers,
    music: Arc<Music>,
    lists: Lists,
    pub weather: Arc<Report>,
    watching: Mutex<Option<Watching>>, // what plays, while the player is on the phone
    opening: AtomicBool,
}

struct RealScreen;
impl screen::Real for RealScreen {
    fn turn(&self, on: bool) {
        if on { screen::turn_on() } else { screen::turn_off() }
    }
    fn keep_off(&self, on_end: Box<dyn FnOnce() + Send>) -> Box<dyn FnOnce() + Send> {
        keep_off(on_end)
    }
    fn changed(&self, state: &'static str) {
        board::changed("screen", state);
    }
}
struct RealPower(Arc<Deck>);
impl power::Real for RealPower {
    fn act(&self, what: &str) -> Says {
        power::says(what, match what {
            "shut-down" => doing::shut_down(),
            "restart" => doing::restart(),
            _ => doing::sleep(),
        })
    }
    fn warn(&self, what: &str, seconds: u64, on_no: OnNo) -> Shown {
        Box::new(notice(if what == "restart" { Kind::Restart } else { Kind::ShutDown }, seconds, on_no))
    }
    fn show(&self, look: Look) {
        self.0.show("power", look);
    }
}
struct RealTimer(Arc<Deck>);
impl crate::timer::Real for RealTimer {
    fn shut_down(&self) -> Says {
        doing::shut_down()
    }
    fn announce(&self, when: String, on_no: OnNo) -> Shown {
        Box::new(notice(Kind::Later(when), 10, on_no))
    }
    fn warn(&self, seconds: u64, on_no: OnNo) -> Shown {
        Box::new(notice(Kind::ShutDown, seconds, on_no))
    }
    fn show(&self, look: Look) {
        self.0.show("timer", look);
    }
}
struct YouTubeMusic;
impl App for YouTubeMusic {
    fn queue(&self, title: &str) -> Option<(String, Vec<Entry>)> {
        youtube::read_queue(title)
    }
    fn play_in_queue(&self, title: &str, number: usize, wanted: &str) -> Says {
        youtube::play_in_queue(title, number, wanted)
    }
    fn playlists(&self) -> Vec<String> {
        youtube::read_playlists()
    }
    fn playlist(&self, number: usize, name: &str) -> Vec<Entry> {
        youtube::read_playlist(number, name)
    }
    fn play_in_playlist(&self, number: usize, name: &str, song: usize, title: &str) -> Says {
        youtube::play_in_playlist(number, name, song, title)
    }
    fn resume(&self) -> Says {
        doing::media("play")
    }
}

fn use_speakers(id: &str) -> Says {
    let done = audio::use_device(SPEAKERS, |one| one.id == id).map_err(|problem| problem.to_string())?;
    Ok(if done { "" } else { "They aren't connected" }.into())
}
fn switch_microphone() -> Says {
    let parts: Vec<String> = config().microphones.iter().map(|one| one.part.clone()).collect();
    if parts.len() < 2 {
        return Ok("Not set up, see the guide".into());
    }
    let next = parts[audio::usual_microphone(&parts) % parts.len()].to_lowercase();
    let done = audio::use_device(MICROPHONES, |one| one.name().to_lowercase().contains(&next)).map_err(|problem| problem.to_string())?;
    Ok(if done { "" } else { "The other one isn't connected" }.into())
}
fn toggle_microphones() -> Says {
    Ok(match audio::toggle_microphones().map_err(|problem| problem.to_string())? {
        None => "No microphone found",
        Some(muted) => {
            note(if muted { "Microphones muted" } else { "Microphones on" });
            ""
        }
    }.into())
}
fn open(id: &str, start: bool) -> Says {
    let label = ACTIONS.iter().find(|one| one.id == id).map_or("", |one| one.label);
    let needs = match id {
        "dota" => "Steam",
        "youtube-music" | "music" => PLAYER,
        _ => label,
    };
    Ok(match go_to(id, start)? {
        Went::Done => String::new(),
        Went::NotOpen => format!("{label} isn't open"),
        Went::NotHere => format!("{needs} isn't on this PC"),
        Went::Starting => format!("{label} is starting"),
    }.into())
}

impl Buttons {
    pub fn new(layout: Arc<Layout>, deck: Arc<Deck>) -> Arc<Buttons> {
        let config = config();
        let shows = deck.clone();
        Arc::new(Buttons {
            screen: Screen::new(Box::new(RealScreen)),
            power: Power::new(Box::new(RealPower(deck.clone()))),
            timer: Timer::new(config.kept("timer.json"), Box::new(RealTimer(deck.clone()))),
            speakers: Speakers::new(config.kept("speakers.json"), use_speakers),
            music: Arc::new(Music::new(PLAYER, Recent::new(config.kept("recent.json")), move |look| shows.show("music", look))),
            lists: Lists::new(Box::new(YouTubeMusic)),
            weather: Report::new(config.kept("weather.json")),
            watching: Mutex::new(None),
            opening: AtomicBool::new(false),
            layout,
            deck,
        })
    }

    /// Keeps the buttons in step with the PC.
    pub fn start(self: &Arc<Buttons>) {
        let follow = |what: &'static str, id: &'static str, look: fn(&str) -> Look| {
            let deck = self.deck.clone();
            watch(what, move |now| deck.show(id, look(now)));
        };
        follow("mics", "mute", mics_look);
        follow("default", "switch-mic", microphone_look);
        follow("screen", "screen", screen_look);
        follow("unikey", "unikey", unikey_look);
        follow("volume", "sound", sound_look);
        follow("volume", "volume", volume_look);
        for one in ACTIONS.iter().filter(|one| one.starts && one.picture.is_some()) {
            follow(one.id, one.id, program_look);
        }
        watch("volume", |_| volume_bar::level_changed());
        let me = self.clone();
        watch("speakers", move |now| me.deck.show("speakers", me.speakers.read(now)));
        let me = self.clone();
        watch("youtube-music", move |now| me.music.program_is(now));
        self.power.rest(None);
        self.timer.start(crate::clock::started_at());
        let deck = self.deck.clone();
        self.weather.start(move |look| deck.show("weather", look));
        let me = self.clone();
        self.layout.follow(move || me.layout_changed());
    }
    fn layout_changed(&self) {
        let layout = self.layout.get();
        self.deck.show("profile", profile_look(&self.layout));
        self.weather.follow(layout.shows("weather"));
        if layout.button("music").is_some() {
            self.music.recent.keep(layout.switch("music", "recent", true));
            self.music.offer_liked(layout.switch("music", "liked", true));
            self.music.follow_only(layout.switch("music", "only", false));
        }
        let mut watching = self.watching.hold();
        match (layout.shows("music"), watching.is_some()) {
            (true, false) => *watching = Some(watch_music::watch(self.music.clone())),
            (false, true) => {
                *watching = None;
                self.music.forget();
            }
            (true, true) => watching.iter().for_each(Watching::look_again), // it may have to follow another one now
            _ => {}
        }
        self.music.tell();
    }

    /// The PC's screen shows the volume, with the song that plays, as far as the music player knows it.
    pub fn show_volume(&self) {
        let song = self.music.now().map(|now| volume_bar::Song { title: now.title, artist: now.artist, picture: self.music.picture().map(|picture| picture.data.clone()) });
        volume_bar::show(song, self.layout.get().bar_colour.as_deref());
    }
    fn change_volume(&self, what: &str) -> Says {
        let level = what.len() <= 3 && what.bytes().all(|c| c.is_ascii_digit()) && what.parse().is_ok_and(|level: u32| level <= 100);
        if !level && !["quieter", "louder", "sound"].contains(&what) {
            return Ok("Nothing to choose".into());
        }
        let done = doing::change_volume(what);
        self.show_volume();
        done
    }

    /// Only one at a time, because opening it takes a while.
    fn open_music(&self, work: impl FnOnce() -> Says) -> Says {
        struct Done<'a>(&'a AtomicBool);
        impl Drop for Done<'_> {
            fn drop(&mut self) {
                self.0.store(false, SeqCst);
            }
        }
        if self.opening.swap(true, SeqCst) {
            return Ok("Already opening it".into());
        }
        let _done = Done(&self.opening);
        work()
    }
    // Besides its three buttons: choosing a song opens the app if needed, because that is what it says. While something
    // plays or is paused, holding the player asks for the 'queue': the songs that come next, and the arrow there for the
    // 'playlists' in the app's menu. While the app is open and nothing plays, holding asks for the playlists at once.
    fn play_music(&self, what: &str) -> Says {
        match what {
            "previous" | "play" | "next" if self.music.can_choose() => Ok("Choose a song".into()),
            "previous" | "play" | "next" if self.music.follows_only() => watch_music::press(what),
            "previous" | "play" | "next" => doing::media(what),
            "queue" => self.lists.queue(self.music.now()),
            "playlists" => self.lists.playlists(),
            "open" => self.open_music(|| open("youtube-music", true)),
            "liked" => self.open_music(|| youtube::play_song(None, "LM", None)),
            _ if is_in_queue(what) => self.lists.choose_in_queue(what, self.music.now()),
            _ if is_in_playlists(what) => self.open_music(|| self.lists.choose_in_playlists(what)),
            _ => match self.music.recent.find(what) {
                Some(song) => self.open_music(|| youtube::play_song(Some(&song.id), &song.list, Some(&song.title))),
                None => Ok("This song is gone".into()),
            },
        }
    }
}

impl Work for Buttons {
    fn run(&self, id: &str) -> Says {
        match id {
            "mute" => toggle_microphones(),
            "switch-mic" => switch_microphone(),
            "screen" => self.screen.toggle(self.layout.get().switch("screen", "stays", false)),
            "unikey" => unikey::switch(),
            "power" => self.power.tap(),
            "timer" => Ok("Choose a time".into()),
            "lock" => doing::lock(),
            "music" => self.play_music("play"),
            "previous" | "play" | "next" => doing::media(id),
            "quieter" | "louder" | "sound" => self.change_volume(id),
            "volume" => self.change_volume("sound"),
            "speakers" => self.speakers.back(),
            "weather" => self.weather.tell(),
            "profile" => Ok(if self.layout.next() { "" } else { "Add one in the app on the PC" }.into()),
            "last-window" => doing::last_window(),
            "all-windows" => doing::all_windows(),
            "minimize" => doing::minimize(),
            "desktop" => doing::desktop(),
            "screenshot" => doing::screenshot(),
            program => open(program, false),
        }
    }
    fn start(&self, id: &str) -> Says {
        match id {
            "unikey" => unikey::start(),
            "music" => self.play_music("open"),
            program => open(program, true),
        }
    }
    fn choose(&self, id: &str, choice: &str) -> Says {
        match id {
            "power" => self.power.choose(choice),
            "timer" => self.timer.choose(choice),
            "music" => self.play_music(choice),
            "volume" => self.change_volume(choice),
            "speakers" => self.speakers.choose(choice),
            "profile" => Ok(if self.layout.set(&json!({ "active": choice })) { "" } else { "This profile is gone" }.into()),
            _ => Ok("Nothing to choose".into()),
        }
    }
    fn cover(&self, id: &str, song: Option<&str>) -> Option<Picture> {
        let cover = match (id, song) {
            ("music", Some(song)) => self.music.recent.find(song)?.cover?,
            ("music", None) => self.music.picture()?,
            _ => return None,
        };
        Some(Picture { kind: cover.kind, data: cover.data.to_vec() })
    }
    fn tap_phone(&self) -> Result<(), String> {
        phone().map_or(Ok(()), |serial| phone::tap(&serial))
    }
    fn sleep_phone(&self) -> Result<(), String> {
        phone::sleep(&phone().ok_or("no phone is connected")?)?;
        log("The phone's screen went off, like the PC's");
        Ok(())
    }
    fn network_cards(&self) -> Vec<String> {
        network_cards()
    }
}
