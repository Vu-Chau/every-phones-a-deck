// The songs that YouTube Music plays one after another, and the playlists in its menu. The deck only reads them when
// someone asks, and keeps the last answer to know which one they mean when they choose one.
use crate::music::Playing;
use crate::server::Says;
use crate::util::Locked;
use crate::youtube::Entry;
use serde_json::{json, Value};
use std::sync::Mutex;

const MOST: usize = 200;

/// What really reads and plays them: youtube.rs. The tests have another one.
pub trait App: Send + Sync {
    fn queue(&self, title: &str) -> Option<(String, Vec<Entry>)>;
    fn play_in_queue(&self, title: &str, number: usize, wanted: &str) -> Says;
    fn playlists(&self) -> Vec<String>;
    fn playlist(&self, number: usize, name: &str) -> Vec<Entry>;
    fn play_in_playlist(&self, number: usize, name: &str, song: usize, title: &str) -> Says;
    /// Goes on with a paused song.
    fn resume(&self) -> Says;
}

#[derive(Default)]
struct Opened {
    number: usize,
    name: String,
    songs: Vec<Entry>,
}
pub struct Lists {
    app: Box<dyn App>,
    songs: Mutex<Vec<Entry>>, // that come next
    names: Mutex<Vec<String>>,
    opened: Mutex<Option<Opened>>, // the playlist that someone looked into last
}

/// The number in "q7", when it begins with this letter.
fn number_in(id: &str, letter: char) -> Option<usize> {
    let number = id.strip_prefix(letter)?;
    ((1..=3).contains(&number.len()) && number.bytes().all(|c| c.is_ascii_digit())).then(|| number.parse().ok())?
}
pub fn is_in_queue(id: &str) -> bool {
    number_in(id, 'q').is_some()
}
pub fn is_in_playlists(id: &str) -> bool {
    id == "whole" || number_in(id, 'p').is_some() || number_in(id, 's').is_some()
}
fn entries(songs: &[Entry], letter: char) -> impl Iterator<Item = Value> + '_ {
    songs.iter().enumerate().map(move |(i, song)| json!({ "id": format!("{letter}{i}"), "label": song.title, "detail": song.artist }))
}
const SONG_IS_GONE: &str = "This song is gone";

impl Lists {
    pub fn new(app: Box<dyn App>) -> Lists {
        Lists { app, songs: Mutex::default(), names: Mutex::default(), opened: Mutex::default() }
    }
    pub fn queue(&self, now: Option<Playing>) -> Says {
        let Some(now) = now else { return Ok("Nothing is playing".into()) };
        let Some((from, mut songs)) = self.app.queue(&now.title) else { return Ok("No list for this player".into()) };
        songs.truncate(MOST);
        let list: Vec<Value> = entries(&songs, 'q').collect();
        *self.songs.hold() = songs;
        Ok(json!({ "from": from, "list": list }))
    }
    pub fn choose_in_queue(&self, id: &str, now: Option<Playing>) -> Says {
        let now = now.unwrap_or_default();
        let Some((number, song)) = number_in(id, 'q').and_then(|number| Some((number, self.songs.hold().get(number)?.clone()))) else { return Ok(SONG_IS_GONE.into()) };
        if song.title == now.title {
            return if now.runs { Ok("".into()) } else { self.app.resume() };
        }
        self.app.play_in_queue(&now.title, number, &song.title)
    }
    pub fn playlists(&self) -> Says {
        let mut names = self.app.playlists();
        names.truncate(MOST);
        if names.is_empty() {
            return Ok("No playlists found".into());
        }
        let list: Vec<Value> = names.iter().enumerate().map(|(i, name)| json!({ "id": format!("p{i}"), "label": name })).collect();
        *self.names.hold() = names;
        Ok(json!({ "from": "Your playlists", "list": list }))
    }
    /// Choosing a playlist opens it. Then someone can play it from the start, which is its first song, or from another one.
    pub fn choose_in_playlists(&self, id: &str) -> Says {
        if let Some(number) = number_in(id, 'p') {
            let Some(name) = self.names.hold().get(number).cloned() else { return Ok("This playlist is gone".into()) };
            let mut songs = self.app.playlist(number, &name);
            songs.truncate(MOST);
            if songs.is_empty() {
                return Ok("No songs found".into());
            }
            let whole = json!({ "id": "whole", "label": "Play from the start", "icon": "resume" });
            let list: Vec<Value> = std::iter::once(whole).chain(entries(&songs, 's')).collect();
            *self.opened.hold() = Some(Opened { number, name: name.clone(), songs });
            return Ok(json!({ "from": name, "list": list }));
        }
        let song = if id == "whole" { Some(0) } else { number_in(id, 's') };
        let (number, name, title) = match &*self.opened.hold() {
            None => return Ok("This playlist is gone".into()),
            Some(Opened { number, name, songs }) => match song.and_then(|song| songs.get(song)) {
                None => return Ok(SONG_IS_GONE.into()),
                Some(song) => (*number, name.clone(), song.title.clone()),
            },
        };
        self.app.play_in_playlist(number, &name, song.unwrap_or(0), &title)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fake;
    fn songs(titles: &[&str]) -> Vec<Entry> {
        titles.iter().map(|title| Entry { title: title.to_string(), artist: "Someone".into(), ..Default::default() }).collect()
    }
    impl App for Fake {
        fn queue(&self, title: &str) -> Option<(String, Vec<Entry>)> {
            (title == "One").then(|| ("Evening".into(), songs(&["One", "Two"])))
        }
        fn play_in_queue(&self, title: &str, number: usize, wanted: &str) -> Says {
            Ok(format!("{title} -> {number} {wanted}").into())
        }
        fn playlists(&self) -> Vec<String> {
            vec!["Morning".into(), "Evening".into()]
        }
        fn playlist(&self, number: usize, _: &str) -> Vec<Entry> {
            if number == 1 { songs(&["Three", "Four"]) } else { vec![] }
        }
        fn play_in_playlist(&self, number: usize, name: &str, song: usize, title: &str) -> Says {
            Ok(format!("{number} {name} {song} {title}").into())
        }
        fn resume(&self) -> Says {
            Ok("goes on".into())
        }
    }
    fn now(title: &str, runs: bool) -> Option<Playing> {
        Some(Playing { runs, title: title.into(), artist: String::new(), from: None })
    }

    #[test]
    fn the_songs_that_come_next() {
        let lists = Lists::new(Box::new(Fake));
        assert_eq!(lists.queue(None).unwrap(), "Nothing is playing");
        assert_eq!(lists.queue(now("Elsewhere", true)).unwrap(), "No list for this player");
        assert_eq!(lists.choose_in_queue("q0", now("One", true)).unwrap(), SONG_IS_GONE);
        assert_eq!(lists.queue(now("One", true)).unwrap(), json!({ "from": "Evening", "list": [{ "id": "q0", "label": "One", "detail": "Someone" }, { "id": "q1", "label": "Two", "detail": "Someone" }] }));
        assert_eq!(lists.choose_in_queue("q1", now("One", true)).unwrap(), "One -> 1 Two");
        assert_eq!(lists.choose_in_queue("q0", now("One", true)).unwrap(), "");
        assert_eq!(lists.choose_in_queue("q0", now("One", false)).unwrap(), "goes on");
        assert_eq!(lists.choose_in_queue("q9", now("One", true)).unwrap(), SONG_IS_GONE);
    }

    #[test]
    fn a_playlist_and_a_song_in_it() {
        let lists = Lists::new(Box::new(Fake));
        assert_eq!(lists.choose_in_playlists("whole").unwrap(), "This playlist is gone");
        assert_eq!(lists.playlists().unwrap()["list"][1], json!({ "id": "p1", "label": "Evening" }));
        assert_eq!(lists.choose_in_playlists("p0").unwrap(), "No songs found");
        assert_eq!(lists.choose_in_playlists("p7").unwrap(), "This playlist is gone");
        assert_eq!(lists.choose_in_playlists("p1").unwrap()["list"].as_array().unwrap().len(), 3);
        assert_eq!(lists.choose_in_playlists("whole").unwrap(), "1 Evening 0 Three");
        assert_eq!(lists.choose_in_playlists("s1").unwrap(), "1 Evening 1 Four");
        assert_eq!(lists.choose_in_playlists("s5").unwrap(), SONG_IS_GONE);
        for id in ["q1", "q12"] {
            assert!(is_in_queue(id) && !is_in_playlists(id));
        }
        for id in ["q", "q1234", "x1", "q-1", "q+1", ""] {
            assert!(!is_in_queue(id) && !is_in_playlists(id), "{id}");
        }
    }
}
