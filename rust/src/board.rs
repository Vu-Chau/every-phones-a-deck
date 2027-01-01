// How everything on the PC is right now, as short words: "mics" is "muted", "screen" is "off". The parts that
// watch the PC write it here, and the buttons that show it hear about each change.
use crate::util::Locked;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

type Follower = Arc<dyn Fn(&str) + Send + Sync>;
static NOW: Mutex<Option<HashMap<&'static str, String>>> = Mutex::new(None);
static FOLLOWERS: Mutex<Option<HashMap<&'static str, Vec<Follower>>>> = Mutex::new(None);

pub fn now(what: &str) -> Option<String> {
    NOW.hold().as_ref()?.get(what).cloned()
}
pub fn changed(what: &'static str, state: &str) {
    if NOW.hold().get_or_insert_default().insert(what, state.into()).as_deref() == Some(state) {
        return;
    }
    let followers = FOLLOWERS.hold().get_or_insert_default().get(what).cloned().unwrap_or_default();
    for follower in followers {
        follower(state);
    }
}
pub fn watch(what: &'static str, follower: impl Fn(&str) + Send + Sync + 'static) {
    let follower: Follower = Arc::new(follower);
    FOLLOWERS.hold().get_or_insert_default().entry(what).or_default().push(follower.clone());
    if let Some(state) = now(what) {
        follower(&state);
    }
}
