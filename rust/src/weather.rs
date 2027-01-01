// The weather for one town. The deck only asks for it while the button is on the phone and a town is chosen. In
// Australia it asks the Bureau of Meteorology, unless someone chooses Open-Meteo.
use crate::bom::{self, Bom};
use crate::open_meteo;
use crate::server::{Look, Says};
use crate::util::{log, now, spawn, Locked};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

pub const SOURCES: [(&str, &str); 2] = [("bom", "Bureau of Meteorology"), ("open-meteo", "Open-Meteo")];
const REFRESH: i64 = 15 * 60_000; // new values come every quarter of an hour
const RETRY: i64 = 2 * 60_000;
const TOO_OLD: i64 = 2 * 3_600_000; // then no weather is better than the old one

/// The sky
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Clear,
    Partly,
    Cloud,
    Fog,
    Rain,
    Snow,
    Storm,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Weather {
    pub degrees: i64,
    pub kind: Kind,
    pub day: bool,
    pub wet: bool, // it falls right now
    pub chance: Option<i64>, // of rain, in percent
    pub say: String,
}
pub fn round(number: f64) -> i64 {
    (number + 0.5).floor() as i64
}
impl Weather {
    fn look(&self) -> (String, String, &'static str) {
        let rain = self.chance.map(|chance| format!("Rain {chance}%")).unwrap_or_default();
        let detail = match self.kind {
            Kind::Rain if self.wet => "Raining now".into(),
            Kind::Snow if self.wet => "Snowing now".into(),
            Kind::Storm if self.wet => "Storm now".into(),
            _ => rain,
        };
        let icon = match (self.kind, self.day) {
            (Kind::Clear, true) => "sun",
            (Kind::Clear, false) => "moon",
            (Kind::Partly, true) => "sun-cloud",
            (Kind::Partly | Kind::Cloud, _) => "cloud",
            (Kind::Fog, _) => "fog",
            (Kind::Rain, _) => "rain",
            (Kind::Snow, _) => "snow",
            (Kind::Storm, _) => "storm",
        };
        (format!("{}°", self.degrees), detail, icon)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Place {
    pub name: String,
    pub latitude: f64,
    pub longitude: f64,
    pub country: Option<String>,
    pub from: Option<String>, // "open-meteo" when someone chose that
}
/// Returns a clean copy of a place, or nothing when something in it isn't right.
pub fn check_place(place: &Value) -> Option<Place> {
    let name = place["name"].as_str()?.trim();
    let angle = |name: &str, most: f64| place[name].as_f64().filter(|angle| angle.abs() <= most).map(|angle| (angle * 100.0).round() / 100.0); // about a kilometre, finer than the forecast
    let country = place["country"].as_str().filter(|country| country.len() == 2 && country.bytes().all(|c| c.is_ascii_uppercase()));
    if name.is_empty() || name.chars().count() > 100 {
        return None;
    }
    Some(Place { name: name.into(), latitude: angle("latitude", 90.0)?, longitude: angle("longitude", 180.0)?, country: country.map(String::from), from: place["from"].as_str().filter(|from| *from == "open-meteo").map(String::from) })
}
impl Place {
    pub fn to_json(&self) -> Value {
        crate::fields! { "name": self.name.as_str(), "latitude": self.latitude, "longitude": self.longitude, "country": self.country.as_deref(), "from": self.from.as_deref() }.into()
    }
    fn source(&self) -> &'static str {
        if bom::knows(self) && self.from.is_none() { "bom" } else { "open-meteo" }
    }
}

type Ask = Box<dyn FnMut(&Place, i64) -> Result<Weather, String> + Send>;
#[derive(Default)]
struct State {
    place: Option<Place>,
    weather: Option<Weather>,
    got: i64, // when that weather came
    next: i64, // when to ask again
    following: bool,
    shown: String, // what the button got last
}
pub struct Report {
    file: PathBuf,
    state: Mutex<State>,
    bell: Condvar,
    ask: Mutex<Ask>,
    show: Mutex<Option<Box<dyn Fn(Look) + Send>>>,
}

impl Report {
    pub fn new(file: PathBuf) -> Arc<Report> {
        let mut bom = Bom::default();
        Report::with(file, Box::new(move |place, now| if place.source() == "bom" { bom.ask(place, now) } else { open_meteo::ask(place) }))
    }
    fn with(file: PathBuf, ask: Ask) -> Arc<Report> {
        let place = std::fs::read_to_string(&file).ok().and_then(|text| check_place(&serde_json::from_str(&text).ok()?));
        Arc::new(Report { file, state: Mutex::new(State { place, ..Default::default() }), bell: Condvar::new(), ask: Mutex::new(ask), show: Mutex::new(None) })
    }
    pub fn start(self: &Arc<Report>, show: impl Fn(Look) + Send + 'static) {
        *self.show.hold() = Some(Box::new(show));
        self.draw(now());
        let me = self.clone();
        spawn("weather", move || loop {
            let soon = me.look(now());
            let state = me.state.hold();
            // While nobody looks, it sleeps. Otherwise it looks at the clock each minute, which also comes right after the
            // PC slept.
            let _ = if soon { me.bell.wait_timeout(state, Duration::from_secs(60)).map(|_| ()).map_err(|_| ()) } else { me.bell.wait(state).map(|_| ()).map_err(|_| ()) };
        });
    }
    /// Asks when it is time to. Returns whether it should look again soon.
    fn look(&self, now: i64) -> bool {
        self.draw(now);
        let place = {
            let state = self.state.hold();
            match &state.place {
                Some(place) if state.following => {
                    if now < state.next {
                        return true;
                    }
                    place.clone()
                }
                _ => return false,
            }
        };
        let answer = (self.ask.hold())(&place, now);
        {
            let mut state = self.state.hold();
            if state.place.as_ref() != Some(&place) {
                return true; // another town was chosen in the meantime
            }
            match answer {
                Ok(weather) => (state.weather, state.got, state.next) = (Some(weather), now, now + REFRESH),
                Err(problem) => {
                    if state.next == 0 {
                        log(format!("The weather service can't be reached: {problem}"));
                    }
                    state.next = now + RETRY;
                }
            }
        }
        self.draw(now);
        true
    }
    fn draw(&self, now: i64) {
        let show = self.show.hold(); // kept until it is shown, so that the last one is also shown last
        let fields = {
            let mut state = self.state.hold();
            if state.weather.is_some() && now - state.got > TOO_OLD {
                state.weather = None;
            }
            let fields = match (&state.place, &state.weather) {
                (None, _) => crate::fields! { "state": "off", "label": "Weather", "detail": "No town yet" },
                (Some(_), None) => crate::fields! { "state": "off", "label": "Weather", "detail": if state.next > 0 { "No answer" } else { "" } },
                (Some(place), Some(weather)) => {
                    let (label, detail, icon) = weather.look();
                    crate::fields! { "label": label, "detail": detail, "icon": icon, "foot": place.name.split(',').next() }
                }
            };
            let words = Value::from(fields.clone()).to_string();
            if words == state.shown {
                return;
            }
            state.shown = words;
            fields
        };
        if let Some(show) = show.as_ref() {
            show(fields.into());
        }
    }
    /// Only while the button is on the phone
    pub fn follow(&self, on: bool) {
        self.state.hold().following = on;
        self.bell.notify_all();
    }
    pub fn tell(&self) -> Says {
        let state = self.state.hold();
        Ok(match (&state.place, &state.weather) {
            (None, _) => "Choose your town in the app on the PC",
            (_, None) => "No weather right now",
            (_, Some(weather)) => &weather.say,
        }.into())
    }

    // ---- What the app on the PC needs
    pub fn town(&self) -> Option<String> {
        self.state.hold().place.as_ref().map(|place| place.name.clone())
    }
    pub fn search(&self, name: &str) -> Result<Vec<Value>, String> {
        open_meteo::search_towns(name)
    }
    /// Where it comes from, and what else is possible for this town
    pub fn source(&self) -> Option<Value> {
        let state = self.state.hold();
        let place = state.place.as_ref()?;
        let all: Vec<Value> = SOURCES.iter().filter(|_| bom::knows(place)).map(|(id, name)| json!({ "id": id, "name": name })).collect();
        Some(json!({ "now": place.source(), "all": all }))
    }
    pub fn from(&self, id: &str) -> bool {
        let Some(mut place) = self.state.hold().place.clone().filter(|_| SOURCES.iter().any(|(one, _)| *one == id)) else { return false };
        place.from = Some(id.into());
        self.choose(&place.to_json())
    }
    /// Returns whether that was possible. The choice of the source stays with another town.
    pub fn choose(&self, wanted: &Value) -> bool {
        let mut wanted = wanted.clone();
        if let (Some(Value::String(from)), None) = (self.state.hold().place.as_ref().map(|place| place.from.clone().into()), wanted.get("from")) {
            wanted["from"] = from.into();
        }
        let Some(place) = check_place(&wanted) else { return false };
        if let Err(problem) = std::fs::write(&self.file, place.to_json().to_string()) {
            log(format!("The town can't be saved: {problem}"));
            return false;
        }
        {
            let mut state = self.state.hold();
            (state.place, state.weather, state.next) = (Some(place), None, 0);
        }
        self.draw(now());
        self.bell.notify_all();
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};

    #[test]
    fn every_weather_has_an_icon_on_the_page() {
        let icons = std::fs::read_to_string(crate::tests::project().join("public").join("icons.js")).unwrap();
        for kind in [Kind::Clear, Kind::Partly, Kind::Cloud, Kind::Fog, Kind::Rain, Kind::Snow, Kind::Storm] {
            for day in [true, false] {
                let icon = Weather { degrees: 1, kind, day, wet: false, chance: None, say: String::new() }.look().2;
                assert!(icons.contains(&format!("\n  {icon}: ")) || icons.contains(&format!("\n  '{icon}': ")), "{icon}");
            }
        }
    }

    #[test]
    fn only_a_right_place_gets_in() {
        let place = check_place(&json!({ "name": " Here, Tasmania, Australia ", "latitude": -42.87936, "longitude": 147.3, "country": "AU", "from": "elsewhere", "more": 1 })).unwrap();
        assert_eq!(place.to_json(), json!({ "name": "Here, Tasmania, Australia", "latitude": -42.88, "longitude": 147.3, "country": "AU" }));
        for wrong in [json!({}), json!({ "name": "", "latitude": 1, "longitude": 1 }), json!({ "name": "x", "latitude": 91, "longitude": 1 }), json!({ "name": "x", "latitude": "1", "longitude": 1 }), json!({ "name": "x".repeat(101), "latitude": 1, "longitude": 1 })] {
            assert!(check_place(&wrong).is_none(), "{wrong}");
        }
    }

    #[test]
    fn it_asks_only_when_it_is_time() {
        static ASKED: AtomicUsize = AtomicUsize::new(0);
        let file = std::env::temp_dir().join(format!("deck-weather-{}.json", std::process::id()));
        let report = Report::with(file.clone(), Box::new(|place, _| {
            if ASKED.fetch_add(1, SeqCst) == 2 {
                return Err("no answer".into());
            }
            Ok(Weather { degrees: 21, kind: Kind::Partly, day: false, wet: false, chance: Some(40), say: place.source().into() })
        }));
        let looks = Arc::new(Mutex::new(vec![]));
        let shown = looks.clone();
        *report.show.hold() = Some(Box::new(move |look: Look| shown.hold().push(Value::from(look.fields))));
        let mut time = now();
        assert!(!report.look(time) && report.tell().unwrap() == "Choose your town in the app on the PC");
        report.follow(true);
        assert!(report.choose(&json!({ "name": "Here, Tasmania, Australia", "latitude": -42.9, "longitude": 147.3, "country": "AU" })));
        assert!(report.look(time) && report.look(time + 1000) && ASKED.load(SeqCst) == 1);
        assert_eq!(looks.hold().last().unwrap(), &json!({ "label": "21°", "detail": "Rain 40%", "icon": "cloud", "foot": "Here" }));
        assert_eq!((report.tell().unwrap(), report.source().unwrap()["all"].as_array().unwrap().len()), ("bom".into(), 2));
        assert!(report.from("open-meteo") && !report.from("elsewhere"));
        report.look(time);
        assert_eq!(report.tell().unwrap(), "open-meteo");

        time += REFRESH;
        report.look(time); // it fails once, and the old weather stays for a while
        assert_eq!(report.tell().unwrap(), "open-meteo");
        report.follow(false);
        report.look(time + TOO_OLD);
        assert_eq!((report.tell().unwrap(), ASKED.load(SeqCst)), ("No weather right now".into(), 3));
        assert_eq!(Report::with(file.clone(), Box::new(|_, _| Err(String::new()))).town().unwrap(), "Here, Tasmania, Australia");
        std::fs::remove_file(file).unwrap();
    }
}
