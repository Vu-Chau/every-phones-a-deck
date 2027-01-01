// Knows which speakers are connected, and which were used before.
use crate::server::{Look, Says};
use crate::util::{sha256, Locked};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;

const REMEMBERED: usize = 8;

// Windows calls them "LG TV (NVIDIA High Definition Audio)" or "Speakers (Pebble V3)". The useful half is the one
// that isn't about the sound card.
const CARDS: [&str; 8] = ["high definition audio", "hd audio", "display audio", "realtek", "audio device", "smart sound", "usb audio", "intel® smart"];
fn short_name(name: &str) -> String {
    let Some((before, inside)) = name.strip_suffix(')').and_then(|name| name.split_once(" (")).filter(|(before, inside)| !before.is_empty() && !inside.is_empty()) else { return name.into() };
    let lower = inside.to_lowercase();
    if CARDS.iter().any(|card| lower.contains(card)) {
        return before.into();
    }
    // Windows counts those that are there twice: "2- Pebble V3"
    let rest = inside.trim_start_matches(|c: char| c.is_ascii_digit());
    if rest.len() < inside.len() { rest.strip_prefix('-').map_or(inside, str::trim_start) } else { inside }.into()
}
pub fn names_of(names: &[&str]) -> Vec<String> {
    let short: Vec<String> = names.iter().map(|name| short_name(name)).collect();
    short.iter().zip(names).map(|(name, whole)| if short.iter().filter(|one| *one == name).count() == 1 { name.clone() } else { whole.to_string() }).collect()
}

#[derive(Clone, PartialEq)]
struct One {
    id: String,
    key: String, // the phone never sees Windows' own ids, only a short form of them
    name: String,
}
#[derive(Default)]
struct Known {
    connected: Vec<One>,
    used: Vec<String>, // ids, the ones in use first, then the ones before
}
impl Known {
    fn in_use(&self) -> Option<&One> {
        self.connected.iter().find(|one| Some(&one.id) == self.used.first())
    }
}

pub struct Speakers {
    file: PathBuf,
    /// Makes the ones with this id the usual ones.
    make_usual: fn(&str) -> Says,
    known: Mutex<Known>,
}
impl Speakers {
    pub fn new(file: PathBuf, make_usual: fn(&str) -> Says) -> Speakers {
        let saved: Value = std::fs::read_to_string(&file).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default();
        let used = saved["used"].as_array().into_iter().flatten().filter_map(|id| id.as_str().map(String::from)).take(REMEMBERED).collect();
        Speakers { file, make_usual, known: Mutex::new(Known { connected: vec![], used }) }
    }
    /// Takes the id of the usual ones, then the id and the name of each, with tabs between them. Returns how the button
    /// looks.
    pub fn read(&self, line: &str) -> Look {
        let mut parts = line.split('\t');
        let now = parts.next().unwrap_or_default();
        let rest: Vec<&str> = parts.collect();
        let names = names_of(&rest.iter().skip(1).step_by(2).copied().collect::<Vec<_>>());
        let mut known = self.known.hold();
        known.connected = rest.iter().step_by(2).zip(names).map(|(id, name)| One { id: id.to_string(), key: sha256(id.as_bytes())[..10].into(), name }).collect();
        if !now.is_empty() && known.used.first().is_none_or(|one| one != now) {
            known.used.retain(|one| one != now);
            known.used.insert(0, now.into());
            known.used.truncate(REMEMBERED);
            let _ = std::fs::write(&self.file, json!({ "used": known.used }).to_string()); // otherwise it only knows them until it stops
        }
        let Some(now) = known.in_use() else { return crate::fields! { "state": "off", "label": "No speakers" }.into() };
        let list: Vec<Value> = known.connected.iter().map(|one| json!({ "id": one.key, "label": one.name })).collect();
        crate::fields! { "label": now.name.as_str(), "choices": json!({ "question": "Choose speakers", "now": now.key, "list": list }) }.into()
    }
    /// To the ones used before these. Ones that aren't connected any more don't count.
    pub fn back(&self) -> Says {
        let id = {
            let known = self.known.hold();
            let others: Vec<&One> = known.connected.iter().filter(|one| Some(*one) != known.in_use()).collect();
            let before = known.used.iter().find_map(|id| others.iter().find(|one| one.id == *id));
            match (before, others.len()) {
                (_, 0) => return Ok("No other speakers".into()),
                (Some(one), _) => one.id.clone(),
                (None, 1) => others[0].id.clone(),
                _ => return Ok("Tap the triangle to choose".into()),
            }
        };
        (self.make_usual)(&id)
    }
    pub fn choose(&self, key: &str) -> Says {
        let id = {
            let known = self.known.hold();
            let Some(one) = known.connected.iter().find(|one| one.key == key) else { return Ok("They aren't connected".into()) };
            if Some(one) == known.in_use() {
                return Ok("".into());
            }
            one.id.clone()
        };
        (self.make_usual)(&id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_useful_half_of_a_name_stays() {
        assert_eq!(names_of(&["LG TV (NVIDIA High Definition Audio)", "Speakers (Pebble V3)", "Speakers (2- Pebble Pro)", "Headphones"]), ["LG TV", "Pebble V3", "Pebble Pro", "Headphones"]);
        assert_eq!(names_of(&["Speakers (Realtek(R) Audio)", "Digital (Realtek(R) Audio)"]), ["Speakers", "Digital"]);
        assert_eq!(names_of(&["Left (Box)", "Right (Box)"]), ["Left (Box)", "Right (Box)"], "two of the same stay whole");
    }

    #[test]
    fn a_tap_goes_back_to_the_ones_before() {
        let file = std::env::temp_dir().join(format!("deck-speakers-{}.json", std::process::id()));
        let speakers = Speakers::new(file.clone(), |id| Ok(id.into()));
        let look = speakers.read("b\ta\tOne\tb\tTwo\tc\tThree");
        assert_eq!(look.fields["label"], "Two");
        assert_eq!(speakers.back().unwrap(), "Tap the triangle to choose");
        speakers.read("c\ta\tOne\tb\tTwo\tc\tThree");
        assert_eq!(speakers.back().unwrap(), "b");
        let again = Speakers::new(file.clone(), |id| Ok(id.into()));
        again.read("c\ta\tOne\tc\tThree");
        assert_eq!(again.back().unwrap(), "a", "b is gone, and only one other is left");
        let key = look.fields["choices"]["list"][0]["id"].as_str().unwrap().to_string();
        assert_eq!((again.choose(&key).unwrap(), again.choose("nothing").unwrap()), ("a".into(), "They aren't connected".into()));
        assert_eq!(again.read("").fields["label"], "No speakers");
        std::fs::remove_file(file).unwrap();
    }
}
