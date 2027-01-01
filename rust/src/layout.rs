// Which button is where, and how it looks: the profiles that someone arranges in the app on the PC.
//
// A layout is { columns, rows, buttons }, with an `iconSize` for all its icons when that isn't the usual one,
// and a `barColour` for the volume bar on the PC's screen. Each button is null for an empty spot, or
// { id, on }. It can also have these of its own:
// - `wide` and `high`, how many spots it covers, when that isn't the usual size
// - `iconSize`, instead of the one for all
// - `colour`, and `otherColour` for when it is off or paused
// - `picture` for another logo than the program's own, see pictures.rs
// - `fit` for the cover in the music player, and `logo: false` to leave out the logo on it
// - `songSize` and `artistSize` for the names in the music player
// - `starts: true` for a program that one tap starts when it is closed
// - `stays: true` for a screen that the mouse and the keyboard don't turn on
// - `liked: false` and `recent: false` for a player that doesn't offer the liked or the last songs
// - `only: true` for a player that follows YouTube Music and nothing else
// - `names` and `rest` for names that are too long
//
// A profile can also have a `default`: a layout that someone saved, to come back to it later.
//
// A folder is a button that holds others: `inside` has them in their order, and `name` is what someone calls it. They are
// like any other button, but have no size of their own. A function is only once in a layout, so either in a folder or not.
use crate::pictures::is_picture;
use crate::spans::{areas_of, MOST_HIGH, MOST_WIDE};
use crate::util::{log, write_whole, Fields, Locked};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

pub const SIZES: [(usize, usize); 12] = [(2, 1), (3, 1), (2, 2), (5, 1), (3, 2), (4, 2), (5, 2), (4, 3), (5, 3), (6, 3), (5, 4), (6, 4)]; // columns, rows
pub const ICON_SIZES: (i64, i64, i64) = (50, 175, 100); // percent: the least, the most and the usual, also for the names in the music player
const SPOTS: usize = 24; // the most that fit; a smaller size keeps the others in mind
const PROFILES: usize = 8;
const NAME_LENGTH: usize = 20;
pub const MOST_INSIDE: usize = 12; // in a folder, so that its buttons stay large enough

pub type Button = Fields;

pub fn is_folder(id: &str) -> bool {
    id.starts_with("folder-")
}
/// The buttons in a folder, and none for any other button.
pub fn inside(button: &Button) -> impl Iterator<Item = &Button> {
    button.get("inside").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_object)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub columns: usize,
    pub rows: usize,
    pub icon_size: Option<i64>,
    pub bar_colour: Option<String>,
    pub buttons: Vec<Option<Button>>,
    /// How someone saved it, to come back to. Without one, that is the standard layout.
    pub default: Option<Box<Profile>>,
}
impl Profile {
    /// All buttons, also the ones in folders.
    pub fn each(&self) -> impl Iterator<Item = &Button> {
        self.buttons.iter().flatten().flat_map(|button| std::iter::once(button).chain(inside(button)))
    }
    pub fn button(&self, id: &str) -> Option<&Button> {
        self.each().find(|button| button["id"] == id)
    }
    /// Whether a button has this switch on.
    pub fn switch(&self, id: &str, name: &str, usual: bool) -> bool {
        self.button(id).and_then(|button| button.get(name)?.as_bool()).unwrap_or(usual)
    }
    /// What the phone shows, spot by spot: the id of a function, or nothing.
    pub fn shown(&self) -> Vec<Option<&str>> {
        self.buttons[..self.columns * self.rows].iter().map(|button| button.as_ref().filter(|button| button["on"] == true).and_then(|button| button["id"].as_str())).collect()
    }
    /// Whether it is on the phone, also when someone has to open a folder for it.
    pub fn shows(&self, id: &str) -> bool {
        let on = |button: &&Button| button["on"] == true;
        self.buttons[..self.columns * self.rows].iter().flatten().filter(on).any(|button| button["id"] == id || inside(button).filter(on).any(|one| one["id"] == id))
    }
    pub fn to_json(&self) -> Value {
        let mut all = crate::fields! { "id": self.id.as_str(), "name": self.name.as_str() };
        all.extend(self.plain());
        if let Some(default) = &self.default {
            all.insert("default".into(), default.plain().into());
        }
        all.into()
    }
    fn plain(&self) -> Fields {
        let buttons: Vec<Value> = self.buttons.iter().map(|button| button.clone().map_or(Value::Null, Value::from)).collect();
        crate::fields! { "columns": self.columns, "rows": self.rows, "iconSize": self.icon_size, "barColour": self.bar_colour.clone(), "buttons": buttons }
    }
}

/// A whole number, also when someone wrote it as 5.0.
pub fn number(value: Option<&Value>) -> Option<i64> {
    let value = value?;
    value.as_i64().or_else(|| value.as_f64().filter(|n| n.fract() == 0.0 && n.abs() < 1e9).map(|n| n as i64))
}
fn word(value: Option<&Value>) -> Option<&str> {
    value?.as_str().filter(|text| (1..=20).contains(&text.len()) && text.bytes().all(|c| c.is_ascii_lowercase()))
}
fn icon_size(value: Option<&Value>) -> Option<i64> {
    number(value).filter(|size| (ICON_SIZES.0..=ICON_SIZES.1).contains(size))
}

/// Without the spaces around it, or nothing when it is empty or too long.
fn name_in(value: Option<&Value>) -> Option<&str> {
    value?.as_str().map(str::trim).filter(|name| !name.is_empty() && name.encode_utf16().count() <= NAME_LENGTH)
}

fn clean(button: &Button) -> Button {
    let mut all = crate::fields! { "id": button["id"].clone(), "on": button["on"].clone() };
    let mut keep = |name: &str, value: Option<Value>| if let Some(value) = value { all.insert(name.into(), value); };
    for (name, most) in [("wide", MOST_WIDE), ("high", MOST_HIGH)] {
        keep(name, number(button.get(name)).filter(|size| (1..=most as i64).contains(size)).map(Value::from));
    }
    for name in ["colour", "otherColour", "fit", "names", "rest"] {
        keep(name, word(button.get(name)).map(Value::from));
    }
    for name in ["iconSize", "songSize", "artistSize"] {
        keep(name, icon_size(button.get(name)).map(Value::from));
    }
    keep("picture", button.get("picture").and_then(Value::as_str).filter(|picture| is_picture(picture)).map(Value::from));
    for (name, only) in [("starts", true), ("stays", true), ("only", true), ("logo", false), ("liked", false), ("recent", false)] {
        keep(name, button.get(name).filter(|value| **value == only).cloned());
    }
    all
}

/// The same for a button that may be a folder. Nothing when it isn't right, or when `used` has a function of it already.
fn check_button<'a>(button: &'a Value, ids: &[&str], used: &mut HashSet<&'a str>) -> Option<Button> {
    let button = button.as_object()?;
    let id = button.get("id")?.as_str()?;
    if !ids.contains(&id) || !button.get("on")?.is_boolean() || !used.insert(id) {
        return None;
    }
    let mut all = clean(button);
    if is_folder(id) {
        if let Some(name) = name_in(button.get("name")) {
            all.insert("name".into(), name.into());
        }
        let list = button.get("inside").map_or(Some(&[][..]), |list| list.as_array().map(Vec::as_slice)).filter(|list| list.len() <= MOST_INSIDE)?;
        let inside = list.iter().map(|one| {
            let mut one = check_button(one, ids, used).filter(|one| !one["id"].as_str().is_some_and(is_folder))?;
            one.remove("wide");
            one.remove("high");
            Some(Value::from(one))
        });
        all.insert("inside".into(), inside.collect::<Option<Vec<Value>>>()?.into());
    }
    Some(all)
}

/// Returns a clean copy without a name, or nothing when something in it isn't right.
pub fn check_layout(layout: &Value, ids: &[&str]) -> Option<Profile> {
    let (columns, rows) = (number(layout.get("columns"))? as usize, number(layout.get("rows"))? as usize);
    let buttons = layout.get("buttons")?.as_array()?;
    if !SIZES.contains(&(columns, rows)) || buttons.len() > SPOTS {
        return None;
    }
    let mut used = HashSet::new();
    let mut all = Vec::with_capacity(SPOTS);
    for button in buttons {
        all.push(if button.is_null() { None } else { Some(check_button(button, ids, &mut used)?) });
    }
    all.resize(SPOTS, None);
    Some(Profile { id: String::new(), name: String::new(), columns, rows, icon_size: icon_size(layout.get("iconSize")), bar_colour: word(layout.get("barColour")).map(String::from), buttons: all, default: None })
}

/// A profile is a layout with an id and a name. The same goes for these: clean copies, or nothing.
pub fn check_profiles(profiles: &Value, ids: &[&str]) -> Option<Vec<Profile>> {
    let list = profiles.as_array().filter(|list| (1..=PROFILES).contains(&list.len()))?;
    let mut used = HashSet::new();
    list.iter()
        .map(|profile| {
            let id = profile.get("id")?.as_str()?;
            let name = name_in(profile.get("name"))?;
            let right = id.strip_prefix('p').is_some_and(|n| (1..=4).contains(&n.len()) && n.bytes().all(|c| c.is_ascii_digit()));
            if !right || !used.insert(id) {
                return None;
            }
            let default = profile.get("default").and_then(|default| check_layout(default, ids)).map(Box::new);
            Some(Profile { id: id.into(), name: name.into(), default, ..check_layout(profile, ids)? })
        })
        .collect()
}

/// What the phone shows as a list of buttons, each { id, span }, or null for an empty spot. `span` is how wide it
/// is, and `high` is there when it is more than one spot high. A large button is in it once, and one that
/// is off leaves its spots empty. The phone fills its rows in this order.
pub fn tiles_of(layout: &Profile, usual_wide: impl Fn(&str) -> usize) -> Vec<Option<(String, usize, usize)>> {
    let ids = layout.shown();
    let areas = areas_of(layout, usual_wide);
    areas
        .iter()
        .enumerate()
        .filter_map(|(spot, area)| match ids[area.spot] {
            None => Some(None),
            Some(id) if area.spot == spot => Some(Some((id.to_string(), area.wide, area.high))),
            Some(_) => None,
        })
        .collect()
}

struct Now {
    active: usize,
    profiles: Vec<Arc<Profile>>,
}
type Follower = Arc<dyn Fn() + Send + Sync>;

/// Keeps the profiles, and which of them is on the phone.
pub struct Layout {
    file: PathBuf,
    ids: Vec<&'static str>,
    pub standard: Profile,
    /// Whether these are the saved profiles, and not the standard one because of a problem.
    pub restored: bool,
    now: Mutex<Now>,
    changing: Mutex<()>,
    followers: Mutex<Vec<Follower>>,
}

impl Layout {
    pub fn new(file: PathBuf, ids: Vec<&'static str>, standard: &Value) -> Layout {
        let usual = check_layout(standard, &ids).expect("the standard layout is right");
        let mut now = Now { active: 0, profiles: vec![Arc::new(Profile { id: "p1".into(), name: "Main".into(), ..usual.clone() })] };
        let mut restored = false;
        match std::fs::read_to_string(&file) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            read => match read.map_err(|error| error.to_string()).and_then(|text| restore(&text, &ids)) {
                Ok(Some((profiles, active))) => {
                    restored = true;
                    now = Now { active, profiles: profiles.into_iter().map(Arc::new).collect() };
                }
                Ok(None) => {}
                Err(problem) => log(format!("The saved layout can't be read, so the standard one is used: {problem}")),
            },
        }
        Layout { file, ids, standard: usual, restored, now: Mutex::new(now), changing: Mutex::new(()), followers: Mutex::new(vec![]) }
    }
    /// The one on the phone.
    pub fn get(&self) -> Arc<Profile> {
        let now = self.now.hold();
        now.profiles[now.active].clone()
    }
    /// All of them, and the id of the one on the phone.
    pub fn all(&self) -> (String, Vec<Arc<Profile>>) {
        let now = self.now.hold();
        (now.profiles[now.active].id.clone(), now.profiles.clone())
    }
    pub fn standard_json(&self) -> Value {
        self.standard.plain().into()
    }
    /// Changes the profiles, the one on the phone, or both: { profiles, active }. Returns whether that was possible.
    pub fn set(&self, next: &Value) -> bool {
        {
            let _one_at_a_time = self.changing.hold();
            let (active, old) = self.all();
            let profiles = match next.get("profiles") {
                Some(list) => match check_profiles(list, &self.ids) {
                    Some(list) => list.into_iter().map(Arc::new).collect(),
                    None => return false,
                },
                None => old,
            };
            let at = |id: &str| profiles.iter().position(|one| one.id == id);
            let now = match next.get("active") {
                Some(wanted) => match wanted.as_str().and_then(at) {
                    Some(there) => there,
                    None => return false,
                },
                None => at(&active).unwrap_or(0),
            };
            let all: Vec<Value> = profiles.iter().map(|one| one.to_json()).collect();
            let text = serde_json::to_string_pretty(&json!({ "active": profiles[now].id, "profiles": all })).unwrap_or_default();
            if let Err(error) = write_whole(&self.file, text.as_bytes()) {
                log(format!("The layout can't be saved: {error}"));
                return false;
            }
            *self.now.hold() = Now { active: now, profiles };
        }
        let followers = self.followers.hold().clone();
        for follower in followers {
            follower();
        }
        true
    }
    /// To the next profile, and after the last one to the first. False when there is only one.
    pub fn next(&self) -> bool {
        let (active, profiles) = self.all();
        let at = profiles.iter().position(|one| one.id == active).unwrap_or(0);
        profiles.len() > 1 && self.set(&json!({ "active": profiles[(at + 1) % profiles.len()].id }))
    }
    /// Calls it now, and again after every change.
    pub fn follow(&self, follower: impl Fn() + Send + Sync + 'static) {
        let follower: Follower = Arc::new(follower);
        self.followers.hold().push(follower.clone());
        follower();
    }
}

/// A function that no longer exists leaves an empty spot, and in a folder none.
fn forget_unknown(layout: &mut Value, ids: &[&str]) -> Option<()> {
    let known = |button: &Value| button.get("id").and_then(Value::as_str).is_some_and(|id| ids.contains(&id));
    for button in layout.get_mut("buttons")?.as_array_mut()? {
        if !known(button) {
            *button = Value::Null;
        } else if let Some(inside) = button.get_mut("inside").and_then(Value::as_array_mut) {
            inside.retain(known);
        }
    }
    Some(())
}

fn restore(text: &str, ids: &[&str]) -> Result<Option<(Vec<Profile>, usize)>, String> {
    let saved: Value = serde_json::from_str(text).map_err(|error| error.to_string())?;
    let mut list = match saved.get("profiles") {
        Some(list) => list.as_array().cloned().ok_or("it has no list of profiles")?,
        None => {
            // Before there were profiles, it was one layout.
            let mut only = saved.as_object().cloned().ok_or("it isn't a layout")?;
            only.insert("id".into(), "p1".into());
            only.insert("name".into(), "Main".into());
            vec![only.into()]
        }
    };
    for profile in &mut list {
        forget_unknown(profile, ids).ok_or("a profile has no buttons")?;
        if let Some(default) = profile.get_mut("default") {
            forget_unknown(default, ids);
        }
    }
    let Some(profiles) = check_profiles(&list.into(), ids) else { return Ok(None) };
    let active = profiles.iter().position(|one| saved.get("active").is_some_and(|id| *id == *one.id)).unwrap_or(0);
    Ok(Some((profiles, active)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::spans::Area;
    use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};

    const IDS: [&str; 5] = ["a", "b", "c", "music", "volume"];
    fn layout(columns: usize, rows: usize, buttons: Value) -> Value {
        json!({ "columns": columns, "rows": rows, "buttons": buttons })
    }
    fn usual(id: &str) -> usize {
        match id { "music" => 3, "volume" => 2, _ => 1 }
    }

    #[test]
    fn only_a_right_layout_gets_in() {
        let on = |id: &str| json!({ "id": id, "on": true });
        let good = check_layout(&layout(5, 3, json!([on("a"), null, { "id": "b", "on": false, "wide": 2, "high": 9, "colour": "amber", "fit": "<b>", "iconSize": 120, "songSize": 20, "stays": true, "only": true, "starts": "yes", "logo": false, "liked": true, "extra": 1 }])), &IDS).unwrap();
        assert_eq!(good.buttons.len(), 24);
        assert_eq!(Value::from(good.buttons[2].clone().unwrap()), json!({ "id": "b", "on": false, "wide": 2, "colour": "amber", "iconSize": 120, "stays": true, "only": true, "logo": false }));
        for wrong in [
            layout(5, 5, json!([])), layout(5, 3, json!([on("x")])), layout(5, 3, json!([on("a"), on("a")])), layout(5, 3, json!([{ "id": "a", "on": 1 }])),
            layout(5, 3, json!("a")), layout(5, 3, json!(["a"])), layout(5, 3, json!(vec![Value::Null; 25])), json!(null), json!(3),
        ] {
            assert!(check_layout(&wrong, &IDS).is_none(), "{wrong}");
        }
    }

    #[test]
    fn a_folder_holds_buttons() {
        let ids = ["a", "b", "c", "folder-1", "folder-2"];
        let on = |id: &str| json!({ "id": id, "on": true });
        let folder = |inside: Value| json!({ "id": "folder-1", "on": true, "name": " Games ", "inside": inside });
        let good = check_layout(&layout(2, 1, json!([folder(json!([{ "id": "a", "on": true, "wide": 2, "colour": "moss" }, { "id": "b", "on": false }])), { "id": "c", "on": true, "name": "No", "inside": [] }])), &ids).unwrap();
        assert_eq!(Value::from(good.buttons[0].clone().unwrap()), json!({ "id": "folder-1", "on": true, "name": "Games", "inside": [{ "id": "a", "on": true, "colour": "moss" }, { "id": "b", "on": false }] }));
        assert_eq!(Value::from(good.buttons[1].clone().unwrap()), on("c"), "only a folder has a name and buttons");
        assert_eq!(["folder-1", "a", "b", "c"].map(|id| good.shows(id)), [true, true, false, true]);
        assert_eq!((good.button("a").unwrap()["colour"].clone(), good.shown()), (json!("moss"), vec![Some("folder-1"), Some("c")]));
        let empty = check_layout(&layout(2, 1, json!([{ "id": "folder-1", "on": false }, null, folder(json!([on("a")]))])), &ids);
        assert!(empty.is_none(), "the same folder twice");
        let hidden = check_layout(&layout(2, 1, json!([{ "id": "folder-1", "on": false, "inside": [on("a")] }, null, { "id": "folder-2", "on": true, "inside": [on("b")] }])), &ids).unwrap();
        assert!(!hidden.shows("a") && !hidden.shows("b"), "its folder is off, or has no spot");
        for wrong in [json!([on("x")]), json!([on("a"), on("a")]), json!([on("folder-2")]), json!([null]), json!("a"), json!([on("c")])] {
            assert!(check_layout(&layout(2, 1, json!([folder(wrong.clone()), on("c")])), &ids).is_none(), "{wrong}");
        }
        let many: Vec<String> = (0..13).map(|i| format!("n{i}")).collect();
        let all: Vec<&str> = many.iter().map(String::as_str).chain(["folder-1"]).collect();
        let fits = |count: usize| check_layout(&layout(2, 1, json!([folder(all[..count].iter().map(|id| on(id)).collect())])), &all).is_some();
        assert_eq!((fits(12), fits(13)), (true, false));
        let saved = json!({ "columns": 2, "rows": 1, "buttons": [folder(json!([on("gone"), on("b")]))] }).to_string();
        let (profiles, _) = restore(&saved, &ids).unwrap().unwrap();
        assert!(profiles[0].shows("b") && !profiles[0].shows("gone"));
    }

    #[test]
    fn profiles_need_a_name_and_an_id() {
        let one = |id: &str, name: &str| json!({ "id": id, "name": name, "columns": 2, "rows": 1, "buttons": [] });
        let list = check_profiles(&json!([one("p1", " Work "), one("p2", "Play")]), &IDS).unwrap();
        assert_eq!((list[0].name.as_str(), list[1].id.as_str()), ("Work", "p2"));
        for wrong in [json!([]), json!([one("p1", "A"), one("p1", "B")]), json!([one("x1", "A")]), json!([one("p12345", "A")]), json!([one("p1", " ")]), json!([one("p1", &"x".repeat(21))]), json!(vec![one("p1", "A"); 9])] {
            assert!(check_profiles(&wrong, &IDS).is_none(), "{wrong}");
        }
    }

    #[test]
    fn the_phone_gets_each_button_once_and_only_empty_spots_when_it_is_off() {
        let tiles = |columns: usize, rows: usize, buttons: Value| -> Vec<String> {
            tiles_of(&check_layout(&layout(columns, rows, buttons), &IDS).unwrap(), usual).into_iter().map(|one| one.map_or(".".into(), |(id, wide, high)| format!("{id}{wide}x{high}"))).collect()
        };
        let small = |id: &str| json!({ "id": id, "on": true });
        let row = |on: bool| json!([small("a"), { "id": "music", "on": on }, null, null, small("b")]);
        assert_eq!(tiles(5, 1, row(true)), ["a1x1", "music3x1", "b1x1"]);
        assert_eq!(tiles(5, 1, row(false)), ["a1x1", ".", ".", ".", "b1x1"]);
        let high = |on: bool| json!([{ "id": "a", "on": on, "wide": 2, "high": 2 }, null, small("b"), null, null, small("c")]);
        assert_eq!(tiles(3, 2, high(true)), ["a2x2", "b1x1", "c1x1"]);
        assert_eq!(tiles(3, 2, high(false)), [".", ".", "b1x1", ".", ".", "c1x1"]);
    }

    #[test]
    fn a_large_button_covers_empty_spots() {
        let on = |id: &str| json!({ "id": id, "on": true });
        let areas = |value: Value| areas_of(&check_layout(&value, &IDS).unwrap(), usual);
        let all = areas(layout(5, 2, json!([on("music"), null, null, on("a"), on("volume"), { "id": "b", "on": true, "wide": 2, "high": 2 }])));
        assert_eq!(all[2], Area { spot: 0, wide: 3, high: 1 });
        assert_eq!(all[4], Area { spot: 4, wide: 1, high: 1 }, "no space at the edge");
        assert_eq!(all[6], Area { spot: 5, wide: 2, high: 1 }, "no row below");
        let tight = areas(layout(5, 3, json!([on("music"), null, on("a")])));
        assert_eq!(tight[1], Area { spot: 0, wide: 2, high: 1 });
        let tall = areas(layout(4, 3, json!([{ "id": "a", "on": true, "wide": 2, "high": 2 }, null, null, null, null, null, on("b")])));
        assert_eq!(tall[5], Area { spot: 0, wide: 2, high: 2 });
    }

    #[test]
    fn the_phone_gets_a_large_button_once() {
        let value = layout(5, 1, json!([{ "id": "music", "on": true }, null, null, { "id": "volume", "on": false }, null]));
        let tiles = tiles_of(&check_layout(&value, &IDS).unwrap(), usual);
        assert_eq!(tiles, [Some(("music".into(), 3, 1)), None, None]);
    }

    #[test]
    fn a_profile_keeps_its_own_default() {
        let profile = |default: Value| json!([{ "id": "p1", "name": "One", "columns": 2, "rows": 1, "buttons": [{ "id": "b", "on": true }], "default": default }]);
        let saved = layout(5, 3, json!([{ "id": "a", "on": true, "colour": "moss", "extra": 1 }, { "id": "gone", "on": true }]));
        let text = json!({ "active": "p1", "profiles": profile(saved.clone()) }).to_string();
        let one = restore(&text, &IDS).unwrap().unwrap().0.remove(0);
        let default = one.to_json()["default"].clone();
        assert_eq!((&default["columns"], &default["buttons"][0], &default["buttons"][1]), (&json!(5), &json!({ "id": "a", "on": true, "colour": "moss" }), &Value::Null));
        assert!(default.get("name").is_none() && one.shows("b") && !one.shows("a"), "it is only kept");
        // One that isn't right is left out, and never costs the buttons.
        for wrong in [saved, json!(3), Value::Null, json!({})] {
            let one = check_profiles(&profile(wrong), &IDS).unwrap().remove(0);
            assert!(one.default.is_none() && one.to_json().get("default").is_none() && one.shows("b"));
        }
    }

    #[test]
    fn a_layout_is_kept_and_followed() {
        let folder = std::env::temp_dir().join(format!("deck-layout-{}", std::process::id()));
        let file = folder.join("layout.json");
        let standard = layout(5, 3, json!([{ "id": "a", "on": true }]));
        let first = Arc::new(Layout::new(file.clone(), IDS.to_vec(), &standard));
        assert!(!first.restored && !first.next(), "there is only one");
        static CALLS: AtomicUsize = AtomicUsize::new(0);
        let inside = first.clone();
        first.follow(move || { inside.get(); CALLS.fetch_add(1, SeqCst); });
        let two = json!([{ "id": "p1", "name": "One", "columns": 2, "rows": 1, "buttons": [{ "id": "b", "on": true }] }, { "id": "p7", "name": "Two", "columns": 2, "rows": 1, "buttons": [] }]);
        assert!(first.set(&json!({ "profiles": two, "active": "p7" })));
        assert!(!first.set(&json!({ "active": "p3" })) && !first.set(&json!({ "profiles": [] })));
        assert!(first.next());
        assert_eq!((first.get().name.clone(), CALLS.load(SeqCst)), ("One".into(), 3));
        let again = Layout::new(file.clone(), IDS.to_vec(), &standard);
        assert!(again.restored && again.get().shows("b"));

        // From before there were profiles, with a function that is gone.
        std::fs::write(&file, r#"{"columns":2,"rows":1,"buttons":[{"id":"gone","on":true},{"id":"c","on":true}]}"#).unwrap();
        let old = Layout::new(file.clone(), IDS.to_vec(), &standard);
        assert_eq!(old.get().shown(), [None, Some("c")]);
        std::fs::write(&file, "{ broken").unwrap();
        assert!(!Layout::new(file, IDS.to_vec(), &standard).restored);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
