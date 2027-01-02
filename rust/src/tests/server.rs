// The rules of the two servers, asked from outside like a browser does.
use super::Folder;
use crate::fields;
use crate::layout::Layout;
use crate::pairing::Pairing;
use crate::pictures::Pictures;
use crate::server::{Action, Deck, Picture, Says, Work};
use crate::setup_server::Setup;
use crate::util::{base64, Locked};
use crate::weather::Report;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

fn actions() -> &'static [Action] {
    static ALL: OnceLock<Vec<Action>> = OnceLock::new();
    ALL.get_or_init(|| {
        let usual = Action { icon: "mic", colour: "paper", ..Default::default() };
        vec![
            Action { id: "real", label: "Real", ..usual },
            Action { id: "broken", label: "Broken", ..usual },
            Action { id: "quick", label: "Quick", quick: true, ..usual },
            Action { id: "slow", label: "Slow", ..usual },
            Action { id: "program", label: "Program", starts: true, picture: Some("edge"), ..usual },
            Action { id: "volume", label: "Volume", chooses: true, ..usual },
            Action { id: "player", label: "Player", colour: "youtube", logo: Some("youtube-music"), long: Some("Names"), ..usual },
            Action { id: "folder-1", label: "Folder", long: Some("Names"), ..usual },
        ]
    })
}

#[derive(Default)]
struct Hand {
    did: Mutex<Vec<String>>,
    cover: Mutex<Option<&'static str>>,
    cards: Mutex<Vec<String>>,
    quick: AtomicU32,
    slow: Mutex<Option<(Sender<()>, Receiver<()>)>>, // says that it runs, and waits for its end
}
impl Hand {
    fn did(&self) -> String {
        std::mem::take(&mut *self.did.hold()).join(", ")
    }
}
impl Work for Hand {
    fn run(&self, id: &str) -> Says {
        match id {
            "broken" => return Err("secret detail".into()),
            "quick" => {
                self.quick.fetch_add(1, SeqCst);
                std::thread::sleep(Duration::from_millis(50));
            }
            "slow" => {
                let (runs, end) = self.slow.hold().take().unwrap();
                runs.send(()).unwrap();
                end.recv().unwrap();
            }
            "program" => return Ok("Program isn't open".into()),
            _ => self.did.hold().push(id.into()),
        }
        Ok("".into())
    }
    fn start(&self, id: &str) -> Says {
        self.did.hold().push(format!("start {id}"));
        Ok("".into())
    }
    fn choose(&self, id: &str, choice: &str) -> Says {
        self.did.hold().push(format!("{id} {choice}"));
        Ok(json!({ "from": "Somewhere", "list": [] }))
    }
    fn cover(&self, id: &str, _: Option<&str>) -> Option<Picture> {
        (id == "player").then_some(())?;
        self.cover.hold().map(|data| Picture { kind: "image/png", data: data.into() })
    }
    fn tap_phone(&self) -> Result<(), String> {
        self.did.hold().push("tap".into());
        Ok(())
    }
    fn sleep_phone(&self) -> Result<(), String> {
        self.did.hold().push("sleep".into());
        Ok(())
    }
    fn network_cards(&self) -> Vec<String> {
        self.cards.hold().clone()
    }
}

struct Got {
    status: u16,
    head: String,
    body: Vec<u8>,
}
impl Got {
    fn json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap()
    }
    fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).into()
    }
    fn header(&self, name: &str) -> Option<&str> {
        self.head.lines().find_map(|line| line.strip_prefix(name)?.strip_prefix(": "))
    }
}
/// Asks with exactly these headers, except for the host when there is none.
fn ask(port: u16, route: &str, headers: &[(&str, &str)], body: &str) -> Got {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    let mut text = format!("{route} HTTP/1.1\r\n");
    if !headers.iter().any(|(name, _)| *name == "Host") {
        text += &format!("Host: localhost:{port}\r\n");
    }
    for (name, value) in headers {
        text += &format!("{name}: {value}\r\n");
    }
    text += &format!("Content-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
    stream.write_all(text.as_bytes()).unwrap();
    let mut all = vec![];
    stream.read_to_end(&mut all).unwrap();
    let end = all.windows(4).position(|part| part == b"\r\n\r\n").unwrap();
    let head = String::from_utf8_lossy(&all[..end]).to_string();
    Got { status: head[9..12].parse().unwrap(), head, body: all[end + 4..].into() }
}

struct Place {
    folder: Folder,
    layout: Arc<Layout>,
    pairing: Arc<Pairing>,
    deck: Arc<Deck>,
    hand: Arc<Hand>,
    port: u16,
}
impl Place {
    fn new() -> Place {
        let folder = Folder::new();
        for (name, text) in [("index.html", "The page"), ("tile.js", "a")] {
            std::fs::write(folder.0.join(name), text).unwrap();
        }
        let ids: Vec<&'static str> = actions().iter().map(|one| one.id).collect();
        let buttons: Vec<Value> = ids.iter().map(|id| json!({ "id": id, "on": true })).chain(std::iter::repeat_n(Value::Null, 5)).collect();
        let layout = Arc::new(Layout::new(folder.0.join("layout.json"), ids, &json!({ "columns": 4, "rows": 3, "buttons": buttons })));
        let pairing = Arc::new(Pairing::new(folder.0.join("secrets").join("paired.json")).unwrap());
        let deck = Deck::new("dev", actions(), layout.clone(), pairing.clone(), folder.0.clone(), folder.0.join("pictures"));
        let hand = Arc::new(Hand::default());
        let port = deck.listen(0, hand.clone()).unwrap();
        Place { folder, layout, pairing, deck, hand, port }
    }
    fn home(&self) -> String {
        format!("http://localhost:{}", self.port)
    }
    fn get(&self, path: &str, cookie: &str) -> Got {
        ask(self.port, &format!("GET {path}"), &[("Cookie", cookie)], "")
    }
    fn pair(&self) -> String {
        let got = self.get(&format!("/pair?code={}", self.pairing.new_code()), "");
        got.header("Set-Cookie").unwrap().split(';').next().unwrap().into()
    }
    fn post(&self, path: &str, cookie: &str, body: Value) -> Got {
        ask(self.port, &format!("POST {path}"), &[("Origin", &self.home()), ("Cookie", cookie)], &body.to_string())
    }
    fn press(&self, cookie: &str, id: impl Into<Value>) -> Got {
        self.post("/api/press", cookie, json!({ "id": id.into() }))
    }
    fn button(&self, cookie: &str, id: &str) -> Value {
        let all = self.get("/api/deck", cookie).json();
        all["buttons"].as_array().unwrap().iter().find(|one| one["id"] == id).unwrap().clone()
    }
    /// Gives a button some looks of its own.
    fn choose(&self, id: &str, looks: Value) {
        let mut all = json!({ "active": self.layout.all().0, "profiles": self.layout.all().1.iter().map(|one| one.to_json()).collect::<Vec<_>>() });
        for button in all["profiles"][0]["buttons"].as_array_mut().unwrap() {
            if button["id"] == id {
                *button = json!({ "id": id, "on": true });
                button.as_object_mut().unwrap().extend(looks.as_object().unwrap().clone());
            }
        }
        assert!(self.layout.set(&all), "{looks}");
    }
}

#[test]
fn an_unpaired_device_can_do_nothing() {
    let place = Place::new();
    for path in ["/api/deck", "/api/events", "/api/cover?of=player", "/api/anything"] {
        assert_eq!(place.get(path, "").status, 401, "{path}");
    }
    assert_eq!(place.press("", "real").status, 401);
    for token in ["0".repeat(64), "0".repeat(63), "x".repeat(64), String::new()] {
        assert_eq!(place.press(&format!("deck={token}"), "real").status, 401);
    }
    assert_eq!(place.hand.did(), "");
}

#[test]
fn a_pairing_code_works_once_and_a_wrong_one_never() {
    let place = Place::new();
    let code = place.pairing.new_code();
    let first = place.get(&format!("/pair?code={code}"), "");
    assert_eq!((first.status, first.header("Location")), (303, Some("/")));
    assert!(first.header("Set-Cookie").unwrap().ends_with("; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000"));
    for again in [code.as_str(), "wrong", ""] {
        assert_eq!(place.get(&format!("/pair?code={again}"), "").header("Set-Cookie"), None);
    }
    assert_eq!(place.get("/pair", "").header("Set-Cookie"), None);
}

#[test]
fn pairing_survives_a_restart_and_the_token_itself_is_not_stored() {
    let place = Place::new();
    let cookie = place.pair();
    let token = cookie.strip_prefix("deck=").unwrap();
    let file = place.folder.0.join("secrets").join("paired.json");
    assert!(Pairing::new(file.clone()).unwrap().is_paired(Some(token)));
    assert!(!std::fs::read_to_string(file).unwrap().contains(token));
}

#[test]
fn a_paired_device_can_press_what_is_on_the_phone_and_nothing_else() {
    let place = Place::new();
    let cookie = place.pair();
    assert_eq!(place.press(&cookie, "real").status, 200);
    for id in [json!("calc.exe"), json!("__proto__"), json!(""), json!(null), json!(5), json!(["real"])] {
        assert_eq!(place.press(&cookie, id.clone()).status, 404, "{id}");
    }
    for body in ["", "real", "[]", "\"real\"", "{\"id\":\"real\"", &format!("{{\"id\":\"real\",\"more\":\"{}\"}}", "x".repeat(2000))] {
        assert_eq!(ask(place.port, "POST /api/press", &[("Origin", &place.home()), ("Cookie", &cookie)], body).status, 400, "{body}");
    }
    assert_eq!(place.hand.did(), "real");
    // One that was taken off the phone stops to work.
    place.choose("real", json!({ "on": false }));
    assert_eq!((place.press(&cookie, "real").status, place.hand.did().as_str()), (404, ""));
}

#[test]
fn a_tap_never_starts_a_program_only_start_does() {
    let place = Place::new();
    let cookie = place.pair();
    assert_eq!(place.press(&cookie, "program").json(), json!({ "message": "Program isn't open" }));
    for start in [json!(false), json!(1), json!("calc.exe"), json!(null), json!({})] {
        assert_eq!(place.post("/api/press", &cookie, json!({ "id": "program", "start": start })).status, 404, "{start}");
    }
    assert_eq!(place.post("/api/press", &cookie, json!({ "id": "real", "start": true })).status, 404);
    assert_eq!(place.hand.did(), "");
    assert_eq!(place.post("/api/press", &cookie, json!({ "id": "program", "start": true })).status, 200);
    assert_eq!(place.hand.did(), "start program");
}

#[test]
fn only_a_button_with_choices_takes_one() {
    let place = Place::new();
    let cookie = place.pair();
    let choose = |id: &str, choice: Value| place.post("/api/press", &cookie, json!({ "id": id, "choice": choice }));
    assert_eq!(choose("real", json!("1")).status, 404);
    for wrong in [json!(1), json!(null), json!({}), json!(true)] {
        assert_eq!(choose("volume", wrong).status, 404);
    }
    assert_eq!(choose("volume", json!("40")).json(), json!({ "from": "Somewhere", "list": [] }));
    assert_eq!(place.hand.did(), "volume 40");
}

#[test]
fn other_websites_are_refused_even_in_a_paired_browser() {
    let place = Place::new();
    let (cookie, home) = (place.pair(), place.home());
    let other = format!("example.com:{}", place.port);
    let press = |headers: &[(&str, &str)]| ask(place.port, "POST /api/press", &[&[("Cookie", cookie.as_str())], headers].concat(), "{\"id\":\"real\"}").status;
    assert_eq!(press(&[("Origin", "https://example.com")]), 403);
    assert_eq!(press(&[("Origin", "")]), 403);
    assert_eq!(press(&[("Origin", "null")]), 403);
    assert_eq!(press(&[]), 403);
    assert_eq!(press(&[("Host", &other), ("Origin", &home)]), 403);
    assert_eq!(press(&[("Host", &other), ("Origin", &format!("http://{other}"))]), 403);
    assert_eq!(press(&[("Origin", &home), ("Sec-Fetch-Site", "cross-site")]), 403);
    assert_eq!(place.hand.did(), "");

    // Nor can they look for files here. But the page itself opens, also when another program opens it in the browser.
    let get = |from: &str, kind: &str| ask(place.port, "GET /version", &[("Sec-Fetch-Site", from), ("Sec-Fetch-Dest", kind)], "").status;
    for kind in ["image", "script", "iframe", "object", "empty"] {
        assert_eq!(get("cross-site", kind), 403, "{kind}");
    }
    assert_eq!(get("same-site", "image"), 403, "another port on this PC");
    assert_eq!((get("same-origin", "image"), get("none", "document"), get("cross-site", "document")), (200, 200, 200));
}

#[test]
fn a_failure_stays_vague_on_the_phone() {
    let place = Place::new();
    let got = place.press(&place.pair(), "broken");
    assert_eq!((got.status, got.json()), (500, json!({ "message": "Didn't work on the PC" })));
}

#[test]
fn only_the_listed_files_are_served() {
    let place = Place::new();
    place.pair();
    for path in ["/../Cargo.toml", "/%2e%2e/secrets/paired.json", "/secrets/paired.json", "/layout.json", "/index.html", "/pictures/../layout.json", "/pictures/own-0000000000000000.png", "//", "/pictures/"] {
        assert_eq!(place.get(path, "").status, 404, "{path}");
    }
    let page = place.get("/", "");
    assert_eq!((page.status, page.text().as_str(), page.header("Content-Type")), (200, "The page", Some("text/html; charset=utf-8")));
    assert!(page.header("Content-Security-Policy").unwrap().starts_with("default-src 'self'; frame-ancestors 'none'"));
    assert_eq!(place.get("/version", "").text(), "dev");
}

#[test]
fn a_button_shows_how_things_are_and_the_looks_that_were_chosen_for_it() {
    let place = Place::new();
    let cookie = place.pair();
    let usual = json!({ "id": "real", "label": "Real", "icon": "mic", "colour": "paper", "span": 1 });
    assert_eq!(place.button(&cookie, "real"), usual);
    place.deck.show("real", fields! { "state": "off", "label": "Muted", "icon": "mic-off" });
    assert_eq!(place.button(&cookie, "real"), json!({ "id": "real", "state": "off", "label": "Muted", "icon": "mic-off", "colour": "paper", "span": 1 }));
    place.deck.show("real", fields! {});
    assert_eq!(place.button(&cookie, "real"), usual);

    let usual = json!({ "id": "player", "label": "Player", "icon": "mic", "colour": "youtube", "logo": "youtube-music", "names": "shrink", "rest": "wrap", "span": 1 });
    assert_eq!(place.button(&cookie, "player"), usual);
    place.choose("player", json!({ "colour": "moss", "otherColour": "wine", "fit": "blur", "rest": "run", "logo": false, "songSize": 120, "iconSize": 80 }));
    place.deck.show("player", fields! { "label": "Song" });
    assert_eq!(place.button(&cookie, "player"), json!({ "id": "player", "label": "Song", "icon": "mic", "iconSize": 80, "colour": "moss", "otherColour": "wine", "fit": "blur", "songSize": 120, "names": "shrink", "rest": "run", "span": 1 }));
    place.choose("player", json!({}));
    place.deck.show("player", fields! {});
    assert_eq!(place.button(&cookie, "player"), usual);
}

#[test]
fn every_button_can_have_another_logo_and_one_tap_starts_only_a_program() {
    let place = Place::new();
    let cookie = place.pair();
    let shown = |id: &str| { let one = place.button(&cookie, id); one.get("picture").or(one.get("logo")).cloned() };
    assert_eq!((shown("program"), shown("player"), shown("real")), (Some(json!("edge")), Some(json!("youtube-music")), None));
    for id in ["program", "player", "real"] {
        place.choose(id, json!({ "picture": "logo-boat", "starts": true }));
        assert_eq!(shown(id), Some(json!("logo-boat")));
        assert_eq!(place.button(&cookie, id).get("starts").is_some(), id == "program");
        place.choose(id, json!({ "picture": "drawn" }));
    }
    assert_eq!((shown("program"), shown("player"), shown("real")), (None, Some(json!("youtube-music")), None));
}

#[test]
fn what_plays_brings_its_own_logo() {
    let place = Place::new();
    let cookie = place.pair();
    let logo = || { let one = place.button(&cookie, "player"); assert!(one.get("from").is_none()); (one.get("logo").cloned(), one.get("logoIcon").cloned()) };
    for (from, shown) in [("edge", json!("edge")), ("youtube-music", json!("youtube-music")), ("", Value::Null)] {
        place.deck.show("player", fields! { "label": "Song", "from": from });
        assert_eq!(logo(), (Some(shown), Some(json!(if from.is_empty() { "music" } else { "mic" }))), "{from}");
    }
    place.choose("player", json!({ "picture": "logo-boat" }));
    assert_eq!(logo(), (Some(json!("logo-boat")), None), "a chosen one stays");
    place.choose("player", json!({ "logo": false }));
    assert_eq!(logo(), (None, None));
}

#[test]
fn only_a_paired_device_gets_the_picture_of_what_is_playing() {
    let place = Place::new();
    let cookie = place.pair();
    assert_eq!(place.get("/api/cover?of=player&n=1", &cookie).status, 404, "nothing is playing");
    *place.hand.cover.hold() = Some("picture");
    let got = place.get("/api/cover?of=player&n=1", &cookie);
    assert_eq!((got.status, got.header("Content-Type"), got.text().as_str()), (200, Some("image/png"), "picture"));
    assert_eq!(place.get("/api/cover?of=player&n=1", "").status, 401);
    for of in ["real", "unknown", ""] {
        assert_eq!(place.get(&format!("/api/cover?of={of}"), &cookie).status, 404);
    }
}

#[test]
fn extra_taps_are_ignored_while_it_runs_but_quick_buttons_count_every_tap() {
    let place = Place::new();
    let cookie = place.pair();
    let ((says, runs), (finish, end)) = (channel(), channel());
    *place.hand.slow.hold() = Some((says, end));
    std::thread::scope(|scope| {
        let first = scope.spawn(|| place.press(&cookie, "slow").status);
        runs.recv().unwrap();
        assert_eq!(place.press(&cookie, "slow").status, 409);
        finish.send(()).unwrap();
        assert_eq!(first.join().unwrap(), 200);
        let quick: Vec<_> = (0..3).map(|_| scope.spawn(|| place.press(&cookie, "quick").status)).collect();
        assert!(quick.into_iter().all(|one| one.join().unwrap() == 200));
    });
    assert_eq!(place.hand.quick.load(SeqCst), 3);
}

#[test]
fn the_phone_only_gets_tapped_or_put_to_sleep_by_its_own_page() {
    let place = Place::new();
    let cookie = place.pair();
    let post = |path: &str, cookie: &str| place.post(path, cookie, json!({})).status;
    let other = |path: &str| ask(place.port, &format!("POST {path}"), &[("Origin", "https://example.com"), ("Cookie", &cookie)], "").status;
    assert_eq!((post("/api/tap", ""), other("/api/tap"), post("/api/tap", &cookie)), (401, 403, 200));
    assert_eq!(place.hand.did(), "tap");
    assert_eq!((post("/api/sleep", &cookie), place.get("/api/deck", &cookie).json()["screenOn"].clone()), (409, json!(true)), "the PC's screen is on");
    place.deck.pc_screen(false);
    assert_eq!((post("/api/sleep", ""), other("/api/sleep"), place.hand.did().as_str()), (401, 403, ""));
    assert_eq!((post("/api/sleep", &cookie), place.get("/api/deck", &cookie).json()["screenOn"].clone(), place.hand.did().as_str()), (200, json!(false), "sleep"));
    place.deck.pc_screen(true);
    assert_eq!(post("/api/sleep", &cookie), 409);
}

#[test]
fn only_a_paired_phone_hears_how_to_turn_the_pc_on_and_its_page_cannot_read_it() {
    let place = Place::new();
    *place.hand.cards.hold() = vec!["a1b2c3d4e5f6".into(), "001122334455".into()];
    let stranger = place.get("/api/deck", "");
    assert_eq!((stranger.status, stranger.header("Set-Cookie")), (401, None));
    let cookie = place.pair();
    let known = place.get("/api/deck", &cookie);
    assert!(known.header("Set-Cookie").unwrap().starts_with("wake=a1b2c3d4e5f6-001122334455; HttpOnly; "));
    assert!(known.json()["canWake"] == true && !known.text().contains("a1b2c3d4e5f6"));
    place.hand.cards.hold().clear();
    let without = place.get("/api/deck", &format!("wake=a1b2c3d4e5f6; {cookie}"));
    assert_eq!((without.status, without.header("Set-Cookie"), without.json()["canWake"].clone()), (200, None, json!(false)));
}

#[test]
fn an_open_page_hears_what_changes_and_one_connection_carries_many_taps() {
    let place = Place::new();
    let cookie = place.pair();
    let open = |browser: &str| {
        let mut stream = TcpStream::connect(("127.0.0.1", place.port)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        stream.write_all(format!("GET /api/events HTTP/1.1\r\nHost: localhost:{}\r\nCookie: {cookie}\r\nUser-Agent: {browser}\r\n\r\n", place.port).as_bytes()).unwrap();
        let wait = std::time::Instant::now();
        let mut text = String::new();
        while !text.contains(": connected") && wait.elapsed() < Duration::from_secs(5) {
            let mut part = [0; 2048];
            let got = stream.read(&mut part).unwrap();
            text += &String::from_utf8_lossy(&part[..got]);
        }
        std::thread::sleep(Duration::from_millis(50)); // until it is on the list
        stream
    };
    let until = |want: bool, only_in_app: bool| {
        let wait = std::time::Instant::now();
        while place.deck.phone_is_watching(only_in_app) != want {
            assert!(wait.elapsed() < Duration::from_secs(5));
            std::thread::sleep(Duration::from_millis(5));
        }
    };
    let mut pc = open("Windows");
    assert!(!place.deck.phone_is_watching(false));
    let chrome = open("Mozilla/5.0 (Linux; Android 11) Chrome");
    assert!(place.deck.phone_is_watching(false) && !place.deck.phone_is_watching(true), "a page in Chrome doesn't count as our app");
    let app = open("Mozilla/5.0 (Linux; Android 11) Chrome PhoneDeckApp");
    assert!(place.deck.phone_is_watching(true));
    place.deck.show("real", fields! { "state": "off" });
    place.deck.pc_screen(false);
    place.deck.layout_changed();
    let mut text = String::new();
    while !text.contains("event: layout") {
        let mut part = [0; 2048];
        let got = pc.read(&mut part).unwrap();
        text += &String::from_utf8_lossy(&part[..got]);
    }
    assert!(text.contains("event: look\ndata: {\"id\":\"real\"") && text.contains("event: screen\ndata: {\"on\":false}\n\n"), "{text}");
    drop(app);
    until(false, true);
    drop(chrome);
    until(false, false);

    let mut stream = TcpStream::connect(("127.0.0.1", place.port)).unwrap();
    let tap = format!("POST /api/press HTTP/1.1\r\nHost: localhost:{}\r\nOrigin: {}\r\nCookie: {cookie}\r\nContent-Length: 13\r\n\r\n{{\"id\":\"real\"}}", place.port, place.home());
    for _ in 0..3 {
        stream.write_all(tap.as_bytes()).unwrap();
        let mut part = [0; 2048];
        let got = stream.read(&mut part).unwrap();
        assert!(String::from_utf8_lossy(&part[..got]).starts_with("HTTP/1.1 200 OK"));
    }
    assert_eq!(place.hand.did(), "real, real, real");
}

#[test]
fn a_page_that_only_listens_stays_connected() {
    let place = Place::new();
    let cookie = place.pair();
    let mut stream = TcpStream::connect(("127.0.0.1", place.port)).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    stream.write_all(format!("GET /api/events HTTP/1.1\r\nHost: localhost:{}\r\nCookie: {cookie}\r\nUser-Agent: Android PhoneDeckApp\r\n\r\n", place.port).as_bytes()).unwrap();
    std::thread::sleep(crate::web::IDLE + Duration::from_secs(1)); // longer than a quiet connection may stay
    assert!(place.deck.phone_is_watching(true), "the deck hung up on the page");
    place.deck.layout_changed();
    let mut text = String::new();
    while !text.contains("event: layout") {
        let mut part = [0; 2048];
        let got = stream.read(&mut part).unwrap();
        assert!(got > 0, "the deck hung up on the page");
        text += &String::from_utf8_lossy(&part[..got]);
    }
}

#[test]
fn a_folder_brings_its_buttons_and_only_those_that_are_on_can_be_pressed() {
    let place = Place::new();
    let cookie = place.pair();
    let set = |on: bool| {
        let folder = json!({ "id": "folder-1", "on": on, "name": "Games", "inside": [{ "id": "real", "on": true, "colour": "moss" }, { "id": "slow", "on": false }] });
        assert!(place.layout.set(&json!({ "profiles": [{ "id": "p1", "name": "Mine", "columns": 2, "rows": 1, "buttons": [folder, { "id": "quick", "on": true }] }] })));
    };
    set(true);
    let folder = place.button(&cookie, "folder-1");
    assert_eq!((folder["label"].clone(), folder["inside"].as_array().unwrap().len(), folder["names"].clone()), (json!("Games"), 1, json!("shrink")));
    assert_eq!((folder["inside"][0]["id"].clone(), folder["inside"][0]["colour"].clone(), folder["inside"][0]["span"].clone()), (json!("real"), json!("moss"), json!(1)));
    assert!(place.button(&cookie, "quick").get("inside").is_none());
    assert_eq!(["real", "slow", "folder-1"].map(|id| place.press(&cookie, id).status), [200, 404, 404]);
    set(false);
    assert_eq!((place.press(&cookie, "real").status, place.hand.did().as_str()), (404, "real"));
}

// ---- The app on the PC
fn app(place: &Place, opened: Arc<AtomicU32>) -> u16 {
    let setup = Setup {
        version: "dev".into(), actions: actions(), layout: place.layout.clone(), deck: place.deck.clone(), weather: Report::new(place.folder.0.join("weather.json")),
        public: place.folder.0.clone(), setup: place.folder.0.clone(), pictures: Pictures(place.folder.0.join("pictures")),
        open_phone: Box::new(move || opened.fetch_add(1, SeqCst) < 100),
    };
    setup.listen(0).unwrap()
}
fn send(port: u16, path: &str, body: &str) -> Got {
    ask(port, &format!("POST {path}"), &[("Origin", &format!("http://localhost:{port}"))], body)
}

#[test]
fn a_change_in_the_app_reaches_the_phone_and_nobody_else_can_make_one() {
    let place = Place::new();
    let opened = Arc::new(AtomicU32::new(0));
    let port = app(&place, opened.clone());
    let cookie = place.pair();
    let whole = || ask(port, "GET /api/setup", &[], "").json();
    let before = whole();
    assert_eq!((before["functions"].as_array().unwrap().len(), before["active"].clone()), (actions().len(), json!("p1")));
    let next = json!({ "profiles": [{ "id": "p1", "name": "Mine", "columns": 2, "rows": 1, "buttons": [{ "id": "quick", "on": true }, { "id": "real", "on": false }] }] }).to_string();
    for headers in [vec![("Origin", "https://example.com")], vec![], vec![("Host", "example.com"), ("Origin", "http://example.com")]] {
        assert_eq!(ask(port, "POST /api/layout", &headers, &next).status, 403);
        assert_eq!(ask(port, "POST /api/open", &headers, "").status, 403);
    }
    for wrong in ["{\"profiles\":[]}", "{\"active\":\"p9\"}", "{\"profiles\":\"p1\"}", "[]", "7", "", "{}x"] {
        assert_eq!(send(port, "/api/layout", wrong).status, 400, "{wrong}");
    }
    assert_eq!(send(port, "/api/layout", &next.replace("quick", "calc.exe")).status, 400);
    // The phone has no way in.
    for path in ["/api/layout", "/api/open", "/api/picture", "/api/town"] {
        assert_eq!(place.post(path, &cookie, serde_json::from_str(&next).unwrap()).status, 404, "{path}");
    }
    assert_eq!((place.get("/api/setup", &cookie).status, whole(), opened.load(SeqCst)), (404, before, 0));

    assert_eq!(send(port, "/api/layout", &next).json(), json!({ "onPhone": false }));
    let deck = place.get("/api/deck", &cookie).json();
    assert_eq!((deck["columns"].clone(), deck["buttons"][0]["id"].clone(), deck["buttons"][1].clone()), (json!(2), json!("quick"), json!(null)));
    assert_eq!(place.press(&cookie, "real").status, 404);
    assert_eq!((send(port, "/api/open", "").json(), opened.load(SeqCst)), (json!({ "connected": true }), 1));
    for (path, body) in [("/api/town", "{\"name\":\"\"}"), ("/api/towns", "{\"name\":\"x\"}"), ("/api/source", "{\"id\":\"bom\"}")] {
        assert_eq!(send(port, path, body).status, 400, "{path}");
    }
}

#[test]
fn only_a_small_picture_gets_in_and_only_through_the_app() {
    fn png(wide: u32, high: u32) -> String {
        let size = [wide.to_be_bytes(), high.to_be_bytes()].concat();
        base64(&[b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".as_slice(), &size, &[8, 6, 0, 0, 0], &[0; 40]].concat())
    }
    let place = Place::new();
    let port = app(&place, Arc::default());
    let add = |png: Value| send(port, "/api/picture", &json!({ "png": png }).to_string());
    assert_eq!(ask(port, "POST /api/picture", &[("Origin", "https://example.com")], &json!({ "png": png(8, 8) }).to_string()).status, 403);
    let wrong = [json!(null), json!(7), json!(""), json!("hello"), json!(base64(b"<svg xmlns=\"http://www.w3.org/2000/svg\"><script>1</script></svg>")), json!(base64(&[b"MZ".as_slice(), &[0; 60]].concat())), json!(png(257, 8)), json!(png(8, 0)), json!("A".repeat(500_000))];
    for one in wrong {
        assert_eq!(add(one.clone()).status, 400, "{}", &one.to_string()[..one.to_string().len().min(20)]);
    }
    assert!(!place.folder.0.join("pictures").exists());
    let id = add(json!(png(256, 256))).json()["id"].as_str().unwrap().to_string();
    assert_eq!(add(json!(png(256, 256))).json(), json!({ "id": id }), "the same one again");
    assert_eq!(ask(port, "GET /api/setup", &[], "").json()["own"], json!([id]));
    for port in [port, place.port] {
        assert_eq!(ask(port, &format!("GET /pictures/{id}.png"), &[], "").header("Content-Type"), Some("image/png"));
    }
}
