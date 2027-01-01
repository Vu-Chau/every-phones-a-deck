// The songs that played last in YouTube Music, so that the phone can offer them again. They stay in this one file on
// the PC. Switched off in the app, the file is deleted.
use crate::util::{base64, from_base64, Locked};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

const BIGGEST: usize = 150_000; // bytes, for a cover
const MOST: usize = 20;

/// A picture file, and what kind it is.
#[derive(Debug, PartialEq)]
pub struct Cover {
    pub kind: &'static str,
    pub data: Arc<Vec<u8>>,
}
const KINDS: [(&str, &[u8]); 5] = [("image/jpeg", b"\xff\xd8\xff"), ("image/png", b"\x89PNG\r\n\x1a\n"), ("image/gif", b"GIF8"), ("image/webp", b"RIFF"), ("image/bmp", b"BM")];
impl Cover {
    /// Nothing when it isn't a picture.
    pub fn new(data: Vec<u8>) -> Option<Arc<Cover>> {
        let (kind, _) = KINDS.iter().find(|(_, begin)| data.starts_with(begin))?;
        Some(Arc::new(Cover { kind, data: Arc::new(data) }))
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Song {
    pub id: String,
    pub list: String,
    pub title: String,
    pub artist: String,
    pub cover: Option<Arc<Cover>>,
}
/// A name in an address of YouTube Music.
pub fn is_name(text: &str, least: usize, most: usize) -> bool {
    (least..=most).contains(&text.len()) && text.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}
impl Song {
    fn is_right(&self) -> bool {
        is_name(&self.id, 11, 11) && is_name(&self.list, 0, 100)
    }
    fn read(song: &Value) -> Option<Song> {
        let text = |name: &str| song[name].as_str().map(String::from);
        let song = Song { id: text("id")?, list: text("list").unwrap_or_default(), title: text("title")?, artist: text("artist")?, cover: song["cover"].as_str().and_then(|data| Cover::new(from_base64(data))) };
        song.is_right().then_some(song)
    }
    fn to_json(&self) -> Value {
        let mut all = json!({ "id": self.id, "list": self.list, "title": self.title, "artist": self.artist });
        if let Some(cover) = &self.cover {
            all["type"] = cover.kind.into();
            all["cover"] = base64(&cover.data).into();
        }
        all
    }
}

pub struct Recent {
    file: PathBuf,
    state: Mutex<(bool, Vec<Song>)>, // whether someone wants them, and the newest first
}
impl Recent {
    pub fn new(file: PathBuf) -> Recent {
        let saved: Value = std::fs::read(&file).ok().and_then(|text| serde_json::from_slice(&text).ok()).unwrap_or_default();
        let songs = saved["songs"].as_array().into_iter().flatten().filter_map(Song::read).take(MOST).collect();
        Recent { file, state: Mutex::new((true, songs)) }
    }
    pub fn list(&self) -> Vec<Song> {
        self.state.hold().1.clone()
    }
    pub fn find(&self, id: &str) -> Option<Song> {
        self.state.hold().1.iter().find(|song| song.id == id).cloned()
    }
    pub fn add(&self, mut song: Song) {
        song.cover = song.cover.filter(|cover| cover.data.len() < BIGGEST);
        let (wanted, songs) = &mut *self.state.hold();
        if !*wanted || !song.is_right() || songs.first() == Some(&song) {
            return;
        }
        songs.retain(|one| one.id != song.id && (one.title != song.title || one.artist != song.artist));
        songs.insert(0, song);
        songs.truncate(MOST);
        let all: Vec<Value> = songs.iter().map(Song::to_json).collect();
        let _ = std::fs::write(&self.file, json!({ "songs": all }).to_string()); // otherwise it only knows them until it stops
    }
    pub fn keep(&self, wanted: bool) {
        let mut state = self.state.hold();
        state.0 = wanted;
        if !wanted {
            state.1.clear();
            let _ = std::fs::remove_file(&self.file);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song(id: &str, title: &str) -> Song {
        Song { id: format!("{id:x<11}"), list: "LM".into(), title: title.into(), artist: "Someone".into(), cover: Cover::new(b"\xff\xd8\xff picture".to_vec()) }
    }

    #[test]
    fn it_keeps_the_last_songs_once_each() {
        let file = std::env::temp_dir().join(format!("deck-recent-{}.json", std::process::id()));
        let recent = Recent::new(file.clone());
        for i in 0..25 {
            recent.add(song(&format!("s{i}"), &format!("Song {i}")));
        }
        recent.add(song("s20", "Song 20"));
        recent.add(song("other", "Song 24")); // the same song with another number
        recent.add(Song { id: "<script>".into(), ..song("x", "Wrong") });
        let titles: Vec<String> = Recent::new(file.clone()).list().into_iter().map(|song| song.title).collect();
        assert_eq!((titles.len(), titles[..3].join(", ")), (20, "Song 24, Song 20, Song 23".into()));
        assert_eq!(Recent::new(file.clone()).list(), recent.list());
        recent.keep(false);
        recent.add(song("s1", "Song 1"));
        assert!(!file.exists() && recent.list().is_empty());
    }
}
