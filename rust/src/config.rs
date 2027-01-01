// Where things are, and what someone wrote in the settings.
use crate::util::log;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

pub struct Microphone {
    pub name: String,
    /// A part of the name that Windows has for it.
    pub part: String,
}
pub struct Config {
    /// The folder with the pages, in public and setup.
    pub root: PathBuf,
    /// What belongs to this PC only and stays out of git.
    pub data: PathBuf,
    /// The running deck.
    pub home: PathBuf,
    pub version: String,
    pub port: u16,
    pub microphones: Vec<Microphone>,
    /// Google's tool to talk to the phone.
    pub adb: PathBuf,
    /// Google's tools to build the app for the phone.
    pub android: PathBuf,
    /// What builds the deck itself.
    pub cargo: PathBuf,
}

fn variable(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.is_empty())
}
fn read(file: &Path) -> Value {
    match std::fs::read_to_string(file) {
        Ok(text) => serde_json::from_str(text.trim_start_matches('\u{feff}')).unwrap_or_else(|problem| {
            log(format!("{} can't be read: {problem}", file.display()));
            std::process::exit(1);
        }),
        Err(_) => Value::Null,
    }
}

impl Config {
    fn new() -> Config {
        // A release has the program next to its pages. While it is worked on, it runs inside the project.
        let root = variable("DECK_ROOT").map(PathBuf::from).unwrap_or_else(|| {
            let program = std::env::current_exe().unwrap_or_default();
            let folders = program.ancestors().skip(1).map(Path::to_path_buf).chain(std::env::current_dir());
            folders.into_iter().find(|folder| folder.join("public").join("index.html").exists()).unwrap_or_default()
        });
        let data = variable("DECK_DATA").map_or(root.clone(), PathBuf::from);
        let settings = read(&data.join("settings.local.json")); // written by hand, see settings.example.json
        let places = read(&data.join("places.json")); // a release writes this, so the running deck finds them too
        let place = |name: &str| places[name].as_str().or(settings["places"][name].as_str()).map(PathBuf::from);
        let microphones = settings["microphones"].as_array().into_iter().flatten();
        Config {
            version: variable("DECK_VERSION").unwrap_or("dev".into()),
            port: variable("DECK_PORT").and_then(|port| port.parse().ok()).unwrap_or(8484),
            home: variable("DECK_HOME").map(PathBuf::from).or(place("deck")).unwrap_or(root.join("installed")),
            adb: place("adb").unwrap_or(root.join("downloads").join("platform-tools").join("adb.exe")),
            cargo: place("cargo").unwrap_or("cargo".into()),
            android: place("android").unwrap_or(root.join("downloads").join("android-sdk")),
            microphones: microphones.filter_map(|one| Some(Microphone { name: one["name"].as_str()?.into(), part: one["match"].as_str()?.into() })).collect(),
            root,
            data,
        }
    }
    /// A file that only this PC has.
    pub fn kept(&self, name: &str) -> PathBuf {
        self.data.join(name)
    }
    pub fn secret(&self, name: &str) -> PathBuf {
        self.data.join("secrets").join(name)
    }
}

pub fn config() -> &'static Config {
    static CONFIG: OnceLock<Config> = OnceLock::new();
    CONFIG.get_or_init(Config::new)
}
