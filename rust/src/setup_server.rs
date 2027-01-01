// The app on the PC that decides which button does what. It has a port of its own, which is never passed on to
// the phone, so the phone can't open it or change anything.
use crate::actions::{COLOURS, FITS, NAMES, REST};
use crate::layout::{is_folder, Layout, ICON_SIZES, MOST_INSIDE, SIZES};
use crate::pictures::{own_picture, Pictures, LOGOS};
use crate::server::{pictures_of, Action, Deck};
use crate::util::log;
use crate::weather::Report;
use crate::web::{files_of, listen, Answer, Request};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

const MAX_BODY: usize = 131_072;
const MAX_PICTURE: usize = 400_000; // as text, which is a third longer than the picture

pub struct Setup {
    pub version: String,
    pub actions: &'static [Action],
    pub layout: Arc<Layout>,
    pub deck: Arc<Deck>,
    pub weather: Arc<Report>,
    pub public: PathBuf,
    pub setup: PathBuf,
    pub pictures: Pictures,
    /// Opens the page on the phone, if one is connected.
    pub open_phone: Box<dyn Fn() -> bool + Send + Sync>,
}

impl Setup {
    pub fn listen(self, port: u16) -> std::io::Result<u16> {
        let files = files_of(
            &[(&self.setup, &["index.html", "setup.js", "setup.css"]), (&self.public, &["tile.js", "line.js", "spans.js", "tiles.css", "icons.js", "icon.svg"])],
            pictures_of(self.actions), &self.pictures.0, &self.public,
        );
        listen(port, move |request| self.answer(request, &files).into())
    }

    fn answer(&self, request: &mut Request, files: &HashMap<String, PathBuf>) -> Answer {
        if request.method == "GET" {
            if let Some(file) = files.get(&request.path).cloned().or_else(|| own_picture(&request.path, &self.pictures.0)) {
                return Answer::file(&file);
            }
        }
        match format!("{} {}", request.method, request.path).as_str() {
            "GET /api/setup" => Answer::json(200, self.whole()),
            "POST /api/layout" => {
                let Some(next) = request.json(MAX_BODY) else { return Answer::says(400, "Unreadable request") };
                if !next.is_object() || !self.layout.set(&next) {
                    return Answer::says(400, "This layout is not possible");
                }
                Answer::json(200, json!({ "onPhone": self.deck.phone_is_watching(false) }))
            }
            // A picture from this PC, to use as a logo. The page has made it small before.
            "POST /api/picture" => match request.json(MAX_PICTURE).map(|body| self.pictures.add(body["png"].as_str().unwrap_or_default())) {
                Some(Ok(Some(id))) => Answer::json(200, json!({ "id": id })),
                Some(Ok(None)) => Answer::says(400, "This picture can't be used"),
                _ => Answer::says(400, "This picture can't be saved"),
            },
            // The page itself never talks to the internet: the deck asks for it.
            route @ ("POST /api/towns" | "POST /api/town" | "POST /api/source") => {
                let Some(body) = request.json(1024) else { return Answer::says(400, "Unreadable request") };
                if route != "POST /api/towns" {
                    let done = if route == "POST /api/town" { self.weather.choose(&body) } else { self.weather.from(body["id"].as_str().unwrap_or_default()) };
                    return if done { Answer::json(200, json!({ "town": self.weather.town(), "source": self.weather.source() })) } else { Answer::says(400, "This is not possible") };
                }
                let name = body["name"].as_str().unwrap_or_default().trim();
                if !(2..=60).contains(&name.chars().count()) {
                    return Answer::says(400, "Type at least two letters");
                }
                match self.weather.search(name) {
                    Ok(towns) => Answer::json(200, json!({ "towns": towns })),
                    Err(problem) => {
                        log(format!("The weather service can't be reached: {problem}"));
                        Answer::says(502, "The weather service can't be reached")
                    }
                }
            }
            // The app for the phone asks this when it is new there, so that it is paired right away.
            "POST /api/open" => Answer::json(200, json!({ "connected": (self.open_phone)() })),
            _ => Answer::says(404, "Not found"),
        }
    }

    fn whole(&self) -> Value {
        let named = |list: &[(&str, &str)]| -> Value { list.iter().map(|(id, name)| json!({ "id": id, "name": name })).collect() };
        let functions: Vec<Value> = self.actions.iter().map(|one| {
            crate::fields! {
                "id": one.id, "label": one.label, "about": one.about, "icon": one.icon, "picture": one.picture, "colour": one.colour,
                "wide": one.wide, "least": one.least, "player": one.player.then_some(true), "logo": one.logo, "town": one.town.then_some(true),
                "other": one.other, "long": one.long, "bar": one.bar.then_some(true), "canStay": one.can_stay.then_some(true), "program": one.starts, "folder": is_folder(one.id).then_some(true),
            }.into()
        }).collect();
        let (active, profiles) = self.layout.all();
        crate::fields! {
            "version": self.version.as_str(),
            "sizes": json!(SIZES),
            "iconSizes": json!({ "least": ICON_SIZES.0, "most": ICON_SIZES.1, "usual": ICON_SIZES.2 }),
            "mostInside": MOST_INSIDE,
            "colours": named(&COLOURS),
            "fits": named(&FITS),
            "names": named(&NAMES),
            "rest": named(&REST),
            "town": self.weather.town(),
            "source": self.weather.source(),
            "logos": named(&LOGOS),
            "own": json!(self.pictures.list()),
            "functions": functions,
            "active": active,
            "profiles": profiles.iter().map(|one| one.to_json()).collect::<Vec<_>>(),
            "standard": self.layout.standard_json(),
        }.into()
    }
}
