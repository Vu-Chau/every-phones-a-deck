// The page on the phone, and what it may ask for.
use crate::layout::{inside, is_folder, tiles_of, Layout};
use crate::pairing::Pairing;
use crate::pictures::{own_picture, DRAWN};
use crate::util::{is_hex, log, spawn, Fields, Locked, ToValue};
use crate::web::{files_of, listen, Answer, Done, Request};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::net::{Shutdown, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const FILES: [&str; 18] = ["index.html", "deck.css", "tiles.css", "shell.js", "deck.js", "tile.js", "folder.js", "player.js", "line.js", "grow.js", "timer.js", "slider.js", "waiting.js", "icons.js", "icon.svg", "icon-192.png", "icon-512.png", "manifest.webmanifest"];
const MAX_BODY: usize = 1024;
const WAKE: &str = "HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000";

/// One thing that the phone may trigger, and how its button looks. actions.rs has the list and says more.
#[derive(Clone, Copy, Default)]
pub struct Action {
    pub id: &'static str,
    pub label: &'static str,
    pub about: &'static str,
    pub icon: &'static str,
    pub colour: &'static str,
    pub picture: Option<&'static str>,
    pub other: Option<&'static str>,
    pub long: Option<&'static str>,
    pub logo: Option<&'static str>,
    pub wide: Option<usize>,
    pub least: Option<usize>,
    pub player: bool,
    pub slider: bool,
    pub quick: bool,
    pub bar: bool,
    pub can_stay: bool,
    pub town: bool,
    pub starts: bool,
    pub chooses: bool,
}

/// How a button looks right now. `live` adds what changes all the time, such as how far a song is. It is worked
/// out anew each time someone asks, because a phone can ask for it later.
#[derive(Clone, Default)]
pub struct Look {
    pub fields: Fields,
    pub live: Option<Arc<dyn Fn(&mut Fields) + Send + Sync>>,
}
impl From<Fields> for Look {
    fn from(fields: Fields) -> Look {
        Look { fields, live: None }
    }
}

pub struct Picture {
    pub kind: &'static str,
    pub data: Vec<u8>,
}
/// What a button answers: a few words, or more than that.
pub type Says = Result<Value, String>;

/// The work behind the buttons.
pub trait Work: Send + Sync {
    fn run(&self, id: &str) -> Says;
    fn start(&self, id: &str) -> Says;
    fn choose(&self, id: &str, choice: &str) -> Says;
    fn cover(&self, id: &str, song: Option<&str>) -> Option<Picture>;
    /// Both of these turn to the phone itself.
    fn tap_phone(&self) -> Result<(), String>;
    fn sleep_phone(&self) -> Result<(), String>;
    fn network_cards(&self) -> Vec<String>;
}

struct Listener {
    number: u64,
    stream: TcpStream,
    on_phone: bool,
    in_app: bool,
}

pub struct Deck {
    version: String,
    actions: &'static [Action],
    layout: Arc<Layout>,
    pairing: Arc<Pairing>,
    files: HashMap<String, PathBuf>,
    pictures: PathBuf,
    listeners: Mutex<Vec<Listener>>,
    numbers: AtomicU64,
    busy: Mutex<HashSet<&'static str>>, // ids of buttons whose action is still running
    looks: Mutex<HashMap<&'static str, Look>>, // how a button looks right now, when that can change
    screen_on: AtomicBool, // the PC's
}

impl Deck {
    pub fn new(version: &str, actions: &'static [Action], layout: Arc<Layout>, pairing: Arc<Pairing>, public: PathBuf, pictures: PathBuf) -> Arc<Deck> {
        let files = files_of(&[(&public, &FILES)], pictures_of(actions), &pictures, &public);
        Arc::new(Deck { version: version.into(), actions, layout, pairing, files, pictures, listeners: Mutex::default(), numbers: AtomicU64::new(0), busy: Mutex::default(), looks: Mutex::default(), screen_on: AtomicBool::new(true) })
    }

    pub fn listen(self: &Arc<Deck>, port: u16, work: Arc<dyn Work>) -> std::io::Result<u16> {
        let deck = self.clone();
        let port = listen(port, move |request| deck.answer(request, &*work))?;
        let deck = self.clone();
        spawn("heartbeat", move || loop {
            std::thread::sleep(Duration::from_secs(5));
            deck.tell("alive", &json!({}));
        });
        Ok(port)
    }

    fn action(&self, id: &str) -> Option<&'static Action> {
        self.actions.iter().find(|one| one.id == id)
    }

    fn look_of(&self, action: &Action, looks: &HashMap<&'static str, Look>) -> Fields {
        let layout = self.layout.get();
        let nothing = Fields::new();
        let chosen = layout.button(action.id).unwrap_or(&nothing);
        let own = |name: &str| chosen.get(name).cloned();
        let picture = chosen.get("picture").and_then(Value::as_str);
        let other = picture.filter(|picture| *picture != DRAWN); // the logo that someone chose instead of the usual icon
        let mut look = crate::fields! {
            "id": action.id,
            "label": own("name").unwrap_or(action.label.into()),
            "icon": action.icon,
            "iconSize": own("iconSize").or(layout.icon_size.to_value()),
            "picture": if action.logo.is_some() || picture.is_none() { action.picture } else { other },
            "colour": own("colour").unwrap_or(action.colour.into()),
            "otherColour": own("otherColour"),
            "player": action.player.then_some(true),
            "slider": action.slider.then_some(true),
            "quick": action.quick.then_some(true),
            "fit": own("fit"),
            "songSize": own("songSize"),
            "artistSize": own("artistSize"),
            "names": action.long.map(|_| own("names").unwrap_or("shrink".into())),
            "rest": action.long.map(|_| own("rest").unwrap_or("wrap".into())),
            "logo": action.logo.filter(|_| chosen.get("logo") != Some(&false.into())).map(|logo| other.unwrap_or(logo)),
            "starts": if action.starts { own("starts") } else { None },
        };
        if let Some(Look { fields, live }) = looks.get(action.id) {
            look.extend(fields.clone());
            if let Some(live) = live {
                live(&mut look);
            }
        }
        // What plays brings its own logo, unless someone chose one or wants none. What we don't know gets a note.
        if let Some(from) = look.shift_remove("from") {
            if look.contains_key("logo") && other.is_none() {
                let program = self.actions.iter().find(|one| one.picture.or(one.logo).is_some_and(|logo| from == logo));
                look.insert("logo".into(), program.map(|_| from).into());
                look.insert("logoIcon".into(), program.map_or("music", |one| one.icon).into());
            }
        }
        look
    }

    fn answer(self: &Arc<Deck>, request: &mut Request, work: &dyn Work) -> Done {
        let route = format!("{} {}", request.method, request.path);
        let paired = self.pairing.is_paired(request.cookie("deck").filter(|token| is_hex(token, 64)));
        if route == "GET /pair" {
            let right = self.pairing.use_code(&request.value("code").unwrap_or_default());
            let mut answer = Answer { status: 303, headers: vec![("Location", "/".into())], body: vec![] };
            if right && !paired {
                // Lax, not Strict: Chrome holds a Strict cookie back when the PC opens the page through the cable.
                answer = answer.with("Set-Cookie", format!("deck={}; {WAKE}", self.pairing.new_token()));
                log("A device was paired");
            }
            return answer.into();
        }
        if request.method == "GET" {
            if let Some(file) = self.files.get(&request.path).cloned().or_else(|| own_picture(&request.path, &self.pictures)) {
                return Answer::file(&file).into();
            }
        }
        // The startup app asks this to see whether the right version is running.
        if route == "GET /version" {
            return Answer::new(200, "text/plain", self.version.as_str()).into();
        }
        if !request.path.starts_with("/api/") {
            return Answer::says(404, "Not found").into();
        }
        if !paired {
            return Answer::says(401, "Not paired").into();
        }
        match route.as_str() {
            "GET /api/deck" => self.whole(work).into(),
            // The picture that belongs to what is playing. The number at the end only makes the phone ask again.
            "GET /api/cover" => {
                let id = request.value("of").unwrap_or_default();
                let song = request.value("song");
                match self.action(&id).filter(|_| self.layout.get().shows(&id)).and_then(|_| work.cover(&id, song.as_deref().filter(|song| !song.is_empty()))) {
                    Some(Picture { kind, data }) => Answer::new(200, kind, data).into(),
                    None => Answer::says(404, "No picture").into(),
                }
            }
            "GET /api/events" => self.events(request.header("user-agent").unwrap_or_default()),
            "POST /api/press" => self.press(request, work).into(),
            "POST /api/tap" => match work.tap_phone() {
                Ok(()) => Answer::json(200, json!({})).into(),
                Err(problem) => {
                    log(format!("Could not tap the phone for full screen: {}", problem.lines().next().unwrap_or_default()));
                    Answer::json(500, json!({})).into()
                }
            },
            // The phone's page asks for this when nobody has touched it for a while. Only while the PC's screen is off.
            "POST /api/sleep" if self.screen_on.load(SeqCst) => Answer::json(409, json!({})).into(),
            "POST /api/sleep" => match work.sleep_phone() {
                Ok(()) => Answer::json(200, json!({})).into(),
                Err(problem) => {
                    log(format!("Could not turn the phone's screen off: {}", problem.lines().next().unwrap_or_default()));
                    Answer::json(500, json!({})).into()
                }
            },
            _ => Answer::says(404, "Not found").into(),
        }
    }

    fn whole(&self, work: &dyn Work) -> Answer {
        let cards = work.network_cards();
        let layout = self.layout.get();
        let looks = self.looks.hold();
        let usual = |id: &str| self.action(id).and_then(|action| action.wide).unwrap_or(1);
        let look_inside = |one: &Fields| {
            let id = one["id"].as_str().filter(|_| one["on"] == true)?;
            let mut look = self.look_of(self.action(id)?, &looks);
            look.insert("span".into(), usual(id).into());
            Some(Value::from(look))
        };
        let buttons: Vec<Value> = tiles_of(&layout, usual)
            .into_iter()
            .map(|tile| {
                let Some((id, wide, high)) = tile else { return Value::Null };
                let Some(action) = self.action(&id) else { return Value::Null };
                let mut look = self.look_of(action, &looks);
                look.insert("span".into(), wide.into());
                if high > 1 {
                    look.insert("high".into(), high.into());
                }
                if let Some(folder) = layout.button(&id).filter(|_| is_folder(&id)) {
                    look.insert("inside".into(), inside(folder).filter_map(look_inside).collect::<Vec<_>>().into());
                }
                look.into()
            })
            .collect();
        let answer = Answer::json(200, json!({ "version": self.version, "screenOn": self.screen_on.load(SeqCst), "canWake": !cards.is_empty(), "columns": layout.columns, "rows": layout.rows, "buttons": buttons }));
        // Our app reads this cookie to turn the PC on when nobody is here to ask. The page can't.
        if cards.is_empty() { answer } else { answer.with("Set-Cookie", format!("wake={}; {WAKE}", cards.join("-"))) }
    }

    fn press(&self, request: &mut Request, work: &dyn Work) -> Answer {
        let Some(Value::Object(asked)) = request.json(MAX_BODY) else { return Answer::says(400, "Unreadable request") };
        let id = asked.get("id").and_then(Value::as_str).unwrap_or_default();
        let Some(action) = self.action(id).filter(|_| !is_folder(id) && self.layout.get().shows(id)) else { return Answer::says(404, "This button is not on the phone") };
        let start = match asked.get("start") {
            None => false,
            Some(Value::Bool(true)) if action.starts => true,
            Some(_) => return Answer::says(404, "Nothing to start"),
        };
        let choice = match asked.get("choice") {
            None => None,
            Some(Value::String(choice)) if action.chooses => Some(choice.as_str()),
            Some(_) => return Answer::says(404, "Nothing to choose"),
        };
        let first = self.busy.hold().insert(action.id);
        if !first && !action.quick {
            return Answer::says(409, "Still working on it");
        }
        // Also when the work breaks off, the button can be used again.
        struct Free<'a>(&'a Deck, &'static str);
        impl Drop for Free<'_> {
            fn drop(&mut self) {
                self.0.busy.hold().remove(self.1);
            }
        }
        let _free = Free(self, action.id);
        let done = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| match (start, choice) {
            (true, _) => work.start(action.id),
            (_, Some(choice)) => work.choose(action.id, choice),
            _ => work.run(action.id),
        }))
        .unwrap_or_else(|_| Err("it broke off".into()));
        match done {
            Ok(answer) => {
                if !action.slider || choice.is_none() {
                    log(format!("{}: {}", if start { "Started" } else { "Done" }, action.label)); // sliding sends many
                }
                if answer.is_object() { Answer::json(200, answer) } else { Answer::says(200, answer.as_str().unwrap_or_default()) }
            }
            Err(problem) => {
                log(format!("Failed: {}: {problem}", action.label));
                Answer::says(500, "Didn't work on the PC")
            }
        }
    }

    fn events(self: &Arc<Deck>, browser: &str) -> Done {
        let deck = self.clone();
        let (on_phone, in_app) = (browser.contains("Android"), browser.contains("PhoneDeckApp"));
        Done::Stream(Box::new(move |stream| {
            let number = deck.numbers.fetch_add(1, SeqCst);
            deck.listeners.hold().push(Listener { number, stream, on_phone, in_app });
            Box::new(move || deck.listeners.hold().retain(|one| one.number != number))
        }))
    }

    /// Says something to every page that is open. One that doesn't take it is closed, and comes back by itself.
    fn tell(&self, event: &str, data: &Value) {
        let text = format!("event: {event}\ndata: {data}\n\n");
        self.listeners.hold().retain_mut(|one| {
            let took = one.stream.write_all(text.as_bytes()).is_ok();
            if !took {
                let _ = one.stream.shutdown(Shutdown::Both);
            }
            took
        });
    }
    pub fn reload_pages(&self) {
        self.tell("reload", &json!({}));
    }
    pub fn layout_changed(&self) {
        self.tell("layout", &json!({}));
    }
    pub fn pc_screen(&self, on: bool) {
        self.screen_on.store(on, SeqCst);
        self.tell("screen", &json!({ "on": on }));
    }
    pub fn phone_is_watching(&self, only_in_app: bool) -> bool {
        self.listeners.hold().iter().any(|one| if only_in_app { one.in_app } else { one.on_phone })
    }
    /// Another look for a button.
    pub fn show(&self, id: &'static str, look: impl Into<Look>) {
        let Some(action) = self.action(id) else { return };
        let mut looks = self.looks.hold(); // kept until it is told, so that the last one is also told last
        looks.insert(id, look.into());
        let look = self.look_of(action, &looks);
        self.tell("look", &look.into());
    }
}

/// The names of all icons that come from programs on this PC.
pub fn pictures_of(actions: &'static [Action]) -> impl Iterator<Item = &'static str> {
    actions.iter().flat_map(|action| [action.picture, action.logo]).flatten()
}
