// How the music player on the phone looks. While nothing plays, Windows has nothing to continue. So it then offers
// what the program can play: the last songs, and the liked ones.
use crate::recent::{Cover, Recent, Song};
use crate::server::Look;
use crate::util::{now, Fields, Locked};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

#[derive(Clone, Default, Debug, PartialEq)]
pub struct Playing {
    pub runs: bool, // and not only paused
    pub title: String,
    pub artist: String,
    pub from: Option<&'static str>, // the program, when the deck knows it
}
/// How far the song was at a moment of this PC's clock. Lengths are in seconds.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Time {
    pub position: f64,
    pub length: f64,
    pub rate: f64, // 1 = normal
    pub at: i64,
}
impl Time {
    pub fn position_at(&self, runs: bool, moment: i64) -> f64 {
        (self.position + if runs { (moment - self.at) as f64 / 1000.0 * self.rate } else { 0.0 }).min(self.length)
    }
}

#[derive(Default)]
struct State {
    playing: Option<Playing>,
    picture: Option<Arc<Cover>>,
    time: Option<Time>,
    number: u32, // a new one for each picture, so that the phone asks for it
    link: Option<(String, String)>, // the song and its list in YouTube Music, once known
    no_liked: bool,
    only: bool, // the program, and nothing else that plays
    program: Option<String>, // "open", "closed" or "missing", once known
}
impl State {
    fn can_choose(&self) -> bool {
        self.playing.is_none() && matches!(self.program.as_deref(), Some("open" | "closed"))
    }
}

pub struct Music {
    pub recent: Recent,
    program: &'static str,
    show: Box<dyn Fn(Look) + Send + Sync>,
    state: Mutex<State>,
}
impl Music {
    pub fn new(program: &'static str, recent: Recent, show: impl Fn(Look) + Send + Sync + 'static) -> Music {
        Music { recent, program, show: Box::new(show), state: Mutex::default() }
    }
    fn change(&self, change: impl FnOnce(&mut State)) {
        let mut state = self.state.hold();
        change(&mut state);
        (self.show)(self.look(&state));
    }
    pub fn tell(&self) {
        self.change(|_| {});
    }

    fn look(&self, state: &State) -> Look {
        if state.can_choose() {
            let closed = state.program.as_deref() == Some("closed");
            let mut songs: Vec<Value> = vec![];
            if !state.no_liked {
                songs.push(json!({ "id": "liked", "label": "Liked songs", "icon": "heart" }));
            }
            songs.extend(self.recent.list().into_iter().map(|song| json!({ "id": song.id, "label": song.title, "detail": song.artist, "cover": song.cover.is_some() })));
            // An open program is no choice worth its space, unless there is nothing else.
            if closed || songs.is_empty() {
                songs.push(json!({ "id": "open", "label": format!("{} {}", if closed { "Open" } else { "Go to" }, self.program), "icon": "music" }));
            }
            return crate::fields! { "songs": songs, "state": closed.then_some("closed"), "playlists": (!closed).then_some(true) }.into();
        }
        let Some(Playing { runs, title, artist, from }) = state.playing.clone() else { return Look::default() };
        let time = state.time;
        let fields = crate::fields! {
            "state": if runs { "playing" } else { "paused" }, "label": title, "artist": artist, "cover": state.picture.as_ref().map(|_| state.number),
            "length": time.map(|time| time.length), "rate": time.map(|time| time.rate), "from": from.unwrap_or_default(),
        };
        let live = time.map(|time| -> Arc<dyn Fn(&mut Fields) + Send + Sync> {
            Arc::new(move |look| { look.insert("position".into(), time.position_at(runs, now()).into()); })
        });
        Look { fields, live }
    }

    fn remember(&self, state: &State) {
        if let (Some((id, list)), Some(playing)) = (&state.link, &state.playing) {
            self.recent.add(Song { id: id.clone(), list: list.clone(), title: playing.title.clone(), artist: playing.artist.clone(), cover: state.picture.clone() });
        }
    }

    // ---- What watch_music.rs finds out
    pub fn plays(&self, playing: Option<Playing>) {
        self.change(|state| {
            let name = |playing: &Option<Playing>| playing.as_ref().map(|playing| (playing.title.clone(), playing.artist.clone()));
            if name(&playing) != name(&state.playing) {
                (state.time, state.link) = (None, None);
            }
            if playing.is_none() {
                state.picture = None;
            }
            state.playing = playing;
        });
    }
    pub fn is_at(&self, time: Option<Time>) {
        self.change(|state| state.time = time);
    }
    pub fn has_picture(&self, picture: Option<Arc<Cover>>) {
        self.change(|state| {
            state.picture = picture;
            state.number += 1;
            self.remember(state);
        });
    }
    pub fn has_link(&self, id: String, list: String) {
        let mut state = self.state.hold();
        state.link = Some((id, list));
        self.remember(&state);
    }
    /// Nobody looks any more.
    pub fn forget(&self) {
        self.change(|state| (state.playing, state.picture, state.time, state.link) = (None, None, None, None));
    }

    // ---- What the buttons need
    pub fn picture(&self) -> Option<Arc<Cover>> {
        self.state.hold().picture.clone()
    }
    pub fn now(&self) -> Option<Playing> {
        self.state.hold().playing.clone()
    }
    pub fn can_choose(&self) -> bool {
        self.state.hold().can_choose()
    }
    /// Whether the list has the liked songs, which someone can switch off.
    pub fn offer_liked(&self, wanted: bool) {
        self.state.hold().no_liked = !wanted;
    }
    /// Whether the player ignores everything but the program, which someone can switch on.
    pub fn follow_only(&self, wanted: bool) {
        self.state.hold().only = wanted;
    }
    pub fn follows_only(&self) -> bool {
        self.state.hold().only
    }
    /// Whether the program is open.
    pub fn program_is(&self, program: &str) {
        self.change(|state| state.program = Some(program.into()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn music() -> (Music, Arc<Mutex<Look>>) {
        let file = std::env::temp_dir().join(format!("deck-music-{}-{:?}.json", std::process::id(), std::thread::current().id()));
        let _ = std::fs::remove_file(&file);
        let last = Arc::new(Mutex::new(Look::default()));
        let shown = last.clone();
        (Music::new("YouTube Music", Recent::new(file), move |look| *shown.hold() = look), last)
    }
    fn plays(runs: bool, title: &str) -> Option<Playing> {
        Some(Playing { runs, title: title.into(), artist: "Someone".into(), from: Some("youtube-music") })
    }
    fn live(look: &Look) -> Fields {
        let mut fields = look.fields.clone();
        look.live.as_ref().unwrap()(&mut fields);
        fields
    }

    #[test]
    fn it_shows_what_plays_and_how_far() {
        let (music, look) = music();
        music.plays(plays(true, "One"));
        music.is_at(Some(Time { position: 10.0, length: 200.0, rate: 2.0, at: now() - 5000 }));
        music.has_picture(Cover::new(b"GIF89a".to_vec()));
        let fields = live(&look.hold());
        assert!((fields["position"].as_f64().unwrap() - 20.0).abs() < 0.5);
        assert_eq!((&fields["state"], &fields["label"], &fields["cover"]), (&"playing".into(), &"One".into(), &1.into()));
        music.is_at(Some(Time { position: 199.0, length: 200.0, rate: 1.0, at: now() - 5000 }));
        assert_eq!(live(&look.hold())["position"], 200.0, "never past its end");
        music.plays(plays(false, "One"));
        assert_eq!(live(&look.hold())["position"], 199.0, "paused, it stays");
        music.plays(plays(true, "Two"));
        assert!(look.hold().live.is_none(), "another song begins anew");
        assert_eq!(look.hold().fields["cover"], 1, "until the next picture comes");
        music.plays(None);
        assert!(music.picture().is_none() && look.hold().fields.is_empty());
    }

    #[test]
    fn it_offers_songs_while_nothing_plays() {
        let (music, look) = music();
        let labels = || look.hold().fields.get("songs").map(|songs| songs.as_array().unwrap().iter().map(|song| song["label"].as_str().unwrap().to_string()).collect::<Vec<_>>().join(", "));
        music.program_is("missing");
        assert_eq!(labels(), None);
        music.program_is("closed");
        assert_eq!(labels().unwrap(), "Liked songs, Open YouTube Music");
        assert_eq!(look.hold().fields["state"], "closed");
        music.program_is("open");
        assert_eq!(labels().unwrap(), "Liked songs");
        music.offer_liked(false);
        music.tell();
        assert_eq!(labels().unwrap(), "Go to YouTube Music");

        music.plays(plays(true, "One"));
        assert!(!music.can_choose());
        music.has_link("abcdefghijk".into(), "LM".into());
        music.has_picture(Cover::new(b"GIF89a".to_vec()));
        music.plays(None);
        assert_eq!(labels().unwrap(), "One");
        assert_eq!(look.hold().fields["songs"][0]["cover"], true);
        music.recent.keep(false);
    }
}
