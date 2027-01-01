// The rules that the whole project keeps: what the front page promises, that the guides are complete, and that the pages
// know every button. What gets published is only checked in a Git checkout. In a download, people and their AI may add
// what they like: that may not stop the setup.
use super::project;
use crate::actions::{standard, ACTIONS, COLOURS, FITS, NAMES, REST};
use crate::pictures::LOGOS;
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;
use std::process::Command;

const CODE: [&str; 5] = ["android", "public", "setup", "rust", "tools"];
const TEXT: [&str; 13] = ["cmd", "css", "html", "java", "js", "json", "lock", "md", "ps1", "rs", "svg", "toml", "xml"];
const DOCUMENTS: [&str; 8] = ["README.md", "NOTICE.md", "THIRD-PARTY.md", "CHANGELOG.md", "docs/setup.md", "docs/architecture.md", "docs/dependencies.md", "docs/performance.md"];

fn read(name: &str) -> String {
    fs::read_to_string(project().join(name)).unwrap_or_else(|problem| panic!("{name}: {problem}")).replace("\r\n", "\n")
}
fn published() -> bool {
    project().join(".git").exists()
}
fn is_text(name: &Path) -> bool {
    name.extension().and_then(|ending| ending.to_str()).is_some_and(|ending| TEXT.contains(&ending))
}
/// All text files in a folder, such as "rust/src/main.rs".
fn texts_in(folder: &str) -> Vec<String> {
    let mut names = vec![];
    for one in fs::read_dir(project().join(folder)).unwrap().flatten() {
        let name = [folder, one.file_name().to_str().unwrap()].join("/");
        match one.path().is_dir() {
            true => names.extend(texts_in(&name)),
            false if is_text(&one.path()) => names.push(name),
            false => {}
        }
    }
    names
}
fn at_the_top() -> Vec<String> {
    fs::read_dir(project()).unwrap().flatten().filter(|one| one.path().is_file() && is_text(&one.path())).map(|one| one.file_name().into_string().unwrap()).collect()
}
/// What stands between two words, every time.
fn between<'a>(text: &'a str, before: &str, after: &str) -> Vec<&'a str> {
    text.split(before).skip(1).filter_map(|part| Some(part.split_once(after)?.0)).collect()
}
/// Everything that is made of these characters, and what comes right after it.
fn words(text: &str, holds: impl Fn(char) -> bool) -> Vec<(&str, Option<char>)> {
    let mut all = vec![];
    let mut rest = text;
    while let Some(start) = rest.find(&holds) {
        let end = start + rest[start..].find(|c| !holds(c)).unwrap_or(rest.len() - start);
        all.push((&rest[start..end], rest[end..].chars().next()));
        rest = &rest[end..];
    }
    all
}
fn part<'a>(page: &'a str, title: &str) -> &'a str {
    page.split("\n## ").find(|text| text.starts_with(&format!("{title}\n"))).unwrap_or_else(|| panic!("no part {title}"))
}

#[test]
fn the_code_knows_no_other_addresses_than_these() {
    if !published() {
        return;
    }
    let known = [
        "localhost", "127.0.0.1", // this PC
        "api.open-meteo.com", "geocoding-api.open-meteo.com", "ftp.bom.gov.au", // the weather
        "dl.google.com", // the setup gets Google's tools there, after a yes
        "open-meteo.com", "www.bom.gov.au", "developer.android.com", "adoptium.net", // only links to click or read
        "schemas.android.com", "schemas.microsoft.com", "www.w3.org", // names in a file format, never opened
        "android.app", "android.net", "java.net", "java.io", // parts of Android and Java, not addresses
        "music.youtube.com", // the app on this PC opens a song there, when someone chooses one
        "www.facebook.com", "www.youtube.com", "www.twitch.tv", "www.abc.net.au", "gemini.google.com", // the browser opens these, when someone taps their button
        "example.com", "elsewhere.example", // nobody's, for the tests
        "github.com", "crates.io-index", "crates.io", // where Rust gets the parts from other people, when someone builds the deck
    ];
    let endings = ["com", "net", "org", "io", "au", "dev", "app", "ai", "co", "me"];
    let mut wrong = vec![];
    for name in CODE.iter().flat_map(|folder| texts_in(folder)) {
        let text = read(&name);
        let linked = text.split("http://").skip(1).chain(text.split("https://").skip(1)).chain(text.split("ftp://").skip(1)).map(|rest| rest.split(|c: char| !(c.is_ascii_alphanumeric() || ".-".contains(c))).next().unwrap());
        let named = words(&text, |c| c.is_ascii_alphanumeric() || ".-_".contains(c)).into_iter().filter(|(word, next)| {
            word.contains('.') && *next != Some('(') && word.rsplit('.').next().is_some_and(|ending| endings.contains(&ending))
        }).map(|(word, _)| word);
        wrong.extend(linked.chain(named).filter(|host| !host.is_empty() && !known.contains(&host.trim_end_matches('.').to_lowercase().as_str())).map(|host| format!("{name}: {host}")));
    }
    assert_eq!(wrong, [""; 0]);
}

/// Signs that control something, that take no room, or that only mean something to a program.
fn is_hidden(sign: char) -> bool {
    (sign.is_control() && !"\t\r\n".contains(sign))
        || matches!(sign, '\u{ad}' | '\u{34f}' | '\u{600}'..='\u{605}' | '\u{61c}' | '\u{6dd}' | '\u{70f}' | '\u{8e2}' | '\u{115f}' | '\u{1160}' | '\u{17b4}' | '\u{17b5}' | '\u{180b}'..='\u{180f}'
            | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{2800}' | '\u{3164}' | '\u{e000}'..='\u{f8ff}' | '\u{fe00}'..='\u{fe0f}' | '\u{feff}' | '\u{ffa0}'
            | '\u{fff0}'..='\u{fffb}' | '\u{1d173}'..='\u{1d17a}' | '\u{e0000}'..='\u{10ffff}')
}
#[test]
fn no_file_has_characters_that_people_cannot_see() {
    if !published() {
        return;
    }
    let names: Vec<String> = CODE.iter().chain(&["docs", "test"]).flat_map(|folder| texts_in(folder)).chain(at_the_top()).collect();
    assert!(names.contains(&"README.md".into()) && names.len() > 50);
    let hidden: Vec<&String> = names.iter().filter(|name| read(name).trim_start_matches('\u{feff}').contains(is_hidden)).collect();
    assert_eq!(hidden, [""; 0]);
}

#[test]
fn the_documents_have_no_hidden_comments() {
    if !published() {
        return;
    }
    for name in texts_in("docs").into_iter().chain(at_the_top()).filter(|name| name.ends_with(".md")) {
        assert!(!read(&name).contains("<!--"), "{name}");
    }
}

/// Someone may have such files for themselves, so only what is in Git counts.
#[test]
fn nothing_in_the_project_steers_an_ai_by_itself() {
    if !published() {
        return;
    }
    let names = String::from_utf8(Command::new("git").arg("ls-files").current_dir(project()).output().unwrap().stdout).unwrap();
    assert!(names.lines().any(|name| name == "README.md"));
    let folders = [".claude", ".cursor", ".windsurf", ".clinerules", ".aider", ".mcp", ".vscode"];
    let steers = |part: &str| {
        let part = part.to_lowercase();
        let named = part.strip_suffix(".md").is_some_and(|name| name.starts_with("claude") || name.starts_with("agents") || name == "gemini" || name == "copilot-instructions");
        named || folders.iter().any(|one| part.starts_with(one))
    };
    let wrong: Vec<&str> = names.lines().filter(|name| name.split('/').any(steers)).collect();
    assert_eq!(wrong, [""; 0]);
}

// docs/dependencies.md says what each button leans on. These fail when something is missing there.

#[test]
fn every_button_has_a_line_with_what_it_needs() {
    let page = read("docs/dependencies.md");
    let named: BTreeSet<&str> = part(&page, "What each button needs").lines().filter(|line| line.starts_with("| **")).flat_map(|line| line.split(" |").next().unwrap().split("**").skip(1).step_by(2)).collect();
    assert_eq!(named, ACTIONS.iter().map(|action| action.label).collect());
}

#[test]
fn every_part_that_asks_windows_for_something_is_there_and_every_file_named_exists() {
    let page = read("docs/dependencies.md");
    for name in texts_in("rust/src").into_iter().filter(|name| name.matches('/').count() == 2 && read(name).contains("use windows::Win32::")) {
        assert!(page.contains(&format!("`{name}`")), "{name} is not in docs/dependencies.md");
    }
    for document in DOCUMENTS.iter().filter(|name| **name != "CHANGELOG.md") {
        for name in read(document).split('`').skip(1).step_by(2).filter(|name| ["test/", "tools/", "public/", "setup/", "android/", "docs/", "rust/"].iter().any(|folder| name.starts_with(folder)) && !name.contains([' ', '*', '<'])) {
            assert!(project().join(name).exists(), "{document}: {name}");
        }
    }
}

#[test]
fn every_name_from_the_page_of_youtube_music_is_there() {
    let names = |text: &str| -> BTreeSet<String> {
        words(text, |c| c.is_ascii_lowercase() || c == '-').into_iter().map(|(word, _)| word.to_string())
            .filter(|word| (word.starts_with("ytmusic-") && word.len() > 8) || ["toggle-player-page-button", "guide-button", "tab-header"].contains(&word.as_str())).collect()
    };
    let (code, page) = (read("rust/src/youtube.rs"), read("docs/dependencies.md"));
    let used = names(code.split("#[cfg(test)]").next().unwrap());
    assert!(used.len() > 5);
    assert_eq!(names(part(&page, "YouTube Music")), used);
}

#[test]
fn every_address_that_the_deck_or_its_setup_uses_is_there() {
    let page = read("docs/dependencies.md");
    for (file, host) in [("rust/src/bom.rs", "ftp.bom.gov.au"), ("rust/src/open_meteo.rs", "api.open-meteo.com"), ("rust/src/open_meteo.rs", "geocoding-api.open-meteo.com"), ("rust/src/programs.rs", "music.youtube.com"), ("tools/download.ps1", "dl.google.com")] {
        assert!(read(file).contains(host), "{host} is no longer in {file}");
        assert!(part(&page, "The internet").contains(&format!("`{host}`")), "{host} is not in docs/dependencies.md");
    }
}

#[test]
fn the_links_inside_the_documents_lead_somewhere() {
    let without_code = |text: &str| text.split("```").step_by(2).collect::<String>();
    let places = |text: &str| -> Vec<String> {
        text.lines().filter(|line| line.starts_with('#')).filter_map(|line| line.split_once("# ")).map(|(_, title)| {
            title.to_lowercase().chars().filter(|c| c.is_alphanumeric() || " _-".contains(*c)).map(|c| if c == ' ' { '-' } else { c }).collect()
        }).collect()
    };
    for name in DOCUMENTS {
        let here = project().join(name);
        for link in between(&without_code(&read(name)), "](", ")").into_iter().filter(|link| !link.starts_with("http") && !link.contains(' ')) {
            let (file, place) = link.split_once('#').unwrap_or((link, ""));
            let target = if file.is_empty() { here.clone() } else { here.parent().unwrap().join(file) };
            assert!(target.exists(), "{name}: {link}");
            assert!(place.is_empty() || places(&fs::read_to_string(&target).unwrap()).contains(&place.to_string()), "{name}: {link}");
        }
    }
}

// What the pages have to know about the buttons.

#[test]
fn every_button_is_complete_and_the_pages_know_its_looks() {
    let (icons, tiles, deck, line) = (read("public/icons.js"), read("public/tiles.css"), read("public/deck.css"), read("public/line.js"));
    assert_eq!(ACTIONS.iter().map(|action| action.id).collect::<BTreeSet<_>>().len(), ACTIONS.len());
    for action in &ACTIONS {
        assert!(!action.label.is_empty() && !action.about.is_empty(), "{}", action.id);
        assert!([format!("\n  {}: ", action.icon), format!("\n  '{}': ", action.icon)].iter().any(|one| icons.contains(one)), "the icon of {}", action.id);
        assert!(COLOURS.iter().any(|(id, _)| *id == action.colour), "the colour of {}", action.id);
    }
    for (id, name) in COLOURS {
        assert!(!name.is_empty() && tiles.contains(&format!("\n[data-colour=\"{id}\"] {{")) && deck.contains(&format!(".player[data-colour=\"{id}\"] {{")), "{id}");
    }
    for (i, (id, _)) in FITS.iter().enumerate() {
        assert_eq!(deck.contains(&format!("[data-fit=\"{id}\"]")), i > 0, "{id}: the first one is the usual way");
    }
    for (id, _) in [NAMES[1], REST[0], REST[1]] {
        assert!(line.contains(&format!("=== '{id}'")), "{id}");
    }
    assert_eq!((NAMES[0].0, REST[0].0), ("shrink", "wrap"), "the usual ways, also in server.rs");
}

#[test]
fn every_example_logo_is_there_and_gets_nothing_from_elsewhere() {
    let folder = project().join("public").join("logos");
    let there: BTreeSet<String> = fs::read_dir(&folder).unwrap().flatten().map(|one| one.file_name().into_string().unwrap()).collect();
    assert_eq!(there, LOGOS.iter().map(|(id, _)| format!("{}.svg", id.strip_prefix("logo-").unwrap())).collect());
    for name in there {
        let text = fs::read_to_string(folder.join(&name)).unwrap();
        assert!(text.trim_start().starts_with("<svg ") && text.contains("viewBox=\"0 0 "), "{name}");
        for word in ["<script", "<style", "href", "url(http", "<image", "<foreignObject", "onload", "style="] {
            assert!(!text.contains(word), "{name}: {word}");
        }
    }
}

#[test]
fn the_volume_bar_has_the_colours_of_the_buttons() {
    let (tiles, bar) = (read("public/tiles.css"), read("rust/src/volume_bar.rs"));
    let code = bar.split("BAR_COLOURS").nth(1).unwrap().split("];").next().unwrap();
    for (id, as_button) in COLOURS.iter().map(|(id, _)| (*id, *id)).chain([("dark", "slate")]) {
        let colour = tiles.split(&format!("--{as_button}: #")).nth(1).unwrap().get(..6).unwrap();
        assert!(code.contains(&format!("(\"{id}\", 0x{colour})")), "{id} is {colour} in public/tiles.css");
    }
}

#[test]
fn the_standard_layout_fills_fifteen_spots() {
    let layout = standard();
    let spots: u64 = layout["buttons"].as_array().unwrap().iter().filter_map(|one| one["id"].as_str()).map(|id| ACTIONS.iter().find(|action| action.id == id).unwrap().wide.unwrap_or(1) as u64).sum();
    assert_eq!((spots, layout["columns"].as_u64().unwrap() * layout["rows"].as_u64().unwrap()), (15, 15));
}

// What a button may never do.

#[test]
fn a_shutdown_never_throws_unsaved_work_away_and_no_key_is_kept() {
    for name in texts_in("rust/src").iter().filter(|name| !name.contains("/tests/")) {
        let text = read(name);
        assert!(!text.contains("\"/f\"") && !text.contains("EWX_FORCE"), "{name}: unsaved work can hold a shutdown up");
        assert!(!text.contains("SetWindowsHookEx") || name.ends_with("/keep_off.rs"), "{name}: only the part that keeps the screen off looks at keys");
    }
    let keys: Vec<String> = read("rust/src/keep_off.rs").split("#[cfg(test)]").next().unwrap().lines().filter(|line| !line.trim_start().starts_with("//")).map(str::to_string).collect();
    for word in ["log(", "fs::", "println", "write", "format!"] {
        assert!(!keys.iter().any(|line| line.contains(word)), "{word}: it may not keep or pass on what someone types");
    }
}

/// The same rules for the size of a button are in Rust and on the pages. The pages have a test of their own, for who
/// has Node.js. Nobody needs it to use or build the deck.
#[test]
fn the_pages_use_the_same_sizes() {
    match Command::new("node").args(["--test", "test/spans.test.js"]).current_dir(project()).output() {
        Ok(done) => assert!(done.status.success(), "{}", String::from_utf8_lossy(&done.stdout)),
        Err(_) => println!("Skipped, because there is no Node.js here"),
    }
}
