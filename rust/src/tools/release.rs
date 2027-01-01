// Makes a release and hands it to the startup app, which restarts the deck. Where the source and Rust are, it tests and
// builds the program first. In a folder that was only downloaded, the program is there already.
use super::{output, stop};
use crate::actions::ACTIONS;
use crate::config::config;
use crate::local::version_on;
use crate::server::pictures_of;
use crate::util::{now, write_whole};
use serde_json::{json, Value};
use std::fs;
use std::io::Result;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const KEEP: usize = 3;
const PAGES: [&str; 5] = ["public", "setup", "LICENSE.md", "NOTICE.md", "THIRD-PARTY.md"];
pub const STARTER: &str = "Phone deck.exe";
/// Before version 2, the startup app was a script. It starts itself again when it changes, and then it is this one.
const OLD_STARTER: &str = "#Requires AutoHotkey v2.0\n; The startup app is \"Phone deck.exe\" now. This only starts it, for a shortcut that still leads here.\nRun '\"' A_ScriptDir '\\Phone deck.exe\"', A_ScriptDir\nExitApp\n";

fn copy(from: &Path, to: &Path) -> Result<()> {
    if !from.is_dir() {
        return fs::copy(from, to).map(|_| ());
    }
    fs::create_dir_all(to)?;
    for one in fs::read_dir(from)? {
        let one = one?;
        copy(&one.path(), &to.join(one.file_name()))?;
    }
    Ok(())
}
/// Changes a file only when it really differs. A program that runs can't be changed, but it can get another name.
fn renew(from: &Path, to: &Path) -> Result<()> {
    let fresh = fs::read(from)?;
    if fs::read(to).is_ok_and(|now| now == fresh) {
        return Ok(());
    }
    let (new, old) = (to.with_extension("new"), to.with_extension("old"));
    fs::write(&new, fresh)?;
    let _ = fs::remove_file(&old);
    if to.exists() {
        fs::rename(to, &old)?;
    }
    fs::rename(new, to)
}
/// The number that the name of a release begins with. It only grows.
fn number(name: &str) -> Option<u64> {
    name.strip_prefix('r')?.split_once('-')?.0.parse().ok()
}

pub fn run(from_setup: bool) {
    if let Err(problem) = make(from_setup) {
        stop(&format!("The release can't be written: {problem}"));
    }
}

/// Tests and builds the programs, and returns where they are.
fn build(root: &Path) -> PathBuf {
    let source = root.join("rust").join("Cargo.toml");
    if !source.exists() || root.join("phone-deck.exe").exists() {
        return root.into();
    }
    let (source, target) = (source.to_string_lossy().into_owned(), root.join("build").join("rust").to_string_lossy().into_owned());
    let cargo = |words: &[&str]| output(&config().cargo, &[words, &["--manifest-path", &source, "--target-dir", &target]].concat(), root);
    println!("Testing and building it. The first time takes about five minutes, later it is faster.");
    if let Err(problem) = cargo(&["test", "--lib"]) {
        stop(&format!("The tests fail, so there is no release.\n{problem}"));
    }
    if let Err(problem) = cargo(&["build", "--release", "--bin", "phone-deck", "--bin", "phone-deck-starter"]) {
        stop(&format!("It can't be built.\n{problem}"));
    }
    root.join("build").join("rust").join("release")
}

fn make(from_setup: bool) -> Result<()> {
    let config = config();
    let (root, home) = (&config.root, &config.home);
    let git = |words: &[&str]| output("git", words, root).unwrap_or_else(|problem| stop(&format!("Git: {problem}")));
    let with_git = root.join(".git").exists();
    if with_git && !git(&["status", "--porcelain"]).is_empty() {
        stop("Commit your changes first. A release holds only what is committed.");
    }
    let programs = build(root);
    let version = if with_git { format!("r{}-{}", git(&["rev-list", "--count", "HEAD"]), git(&["rev-parse", "--short", "HEAD"])) } else { format!("r{}-copy", now() / 1000) };
    let folder = home.join("releases").join(&version);
    if !folder.exists() {
        let new = home.join("releases").join(format!("{version}.new"));
        let _ = fs::remove_dir_all(&new);
        fs::create_dir_all(&new)?;
        for name in PAGES {
            copy(&root.join(name), &new.join(name))?;
        }
        copy(&programs.join("phone-deck.exe"), &new.join("phone-deck.exe"))?;
        fs::rename(new, &folder)?;
    }

    // What belongs to this PC only. The settings are written by hand here, so they always go along. Who is paired is
    // copied once and then left alone.
    let data = home.join("data");
    fs::create_dir_all(data.join("secrets"))?;
    for (name, always) in [("settings.local.json", true), ("secrets/paired.json", false)] {
        if root.join(name).exists() && (always || !data.join(name).exists()) {
            fs::copy(root.join(name), data.join(name))?;
        }
    }
    let places = data.join("places.json"); // for the deck
    let mut known: Value = fs::read_to_string(&places).ok().and_then(|text| serde_json::from_str(&text).ok()).filter(Value::is_object).unwrap_or(json!({}));
    known["adb"] = json!(config.adb);
    fs::write(places, known.to_string())?;
    if pictures_of(&ACTIONS).any(|name| !data.join("pictures").join(format!("{name}.png")).exists()) {
        let (script, pictures) = (root.join("tools").join("program-icons.ps1"), data.join("pictures"));
        if let Err(problem) = output("powershell.exe", &["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", &script.to_string_lossy(), "-Folder", &pictures.to_string_lossy()], root) {
            println!("The programs' own icons can't be taken, so the buttons have drawn ones: {problem}");
        }
    }

    renew(&root.join("tools").join("deck.ico"), &home.join("deck.ico"))?;
    renew(&programs.join("phone-deck-starter.exe"), &home.join(STARTER))?;
    let old = home.join("phone-deck.ahk");
    if old.exists() && fs::read_to_string(&old)? != OLD_STARTER {
        fs::write(old, OLD_STARTER)?;
    }
    let first = !home.join("current.txt").exists() || (from_setup && version_on(config.port).is_empty()); // the setup starts it itself
    write_whole(&home.join("current.txt"), version.as_bytes())?;
    println!("Released {version}");
    if first {
        if !from_setup {
            println!("To start it, run tools\\startup.ps1 once.");
        }
        return Ok(());
    }

    let until = Instant::now() + Duration::from_secs(20);
    while version_on(config.port) != version {
        if Instant::now() > until {
            stop("The startup app has not taken it yet. Is it running? If the new version fails, it keeps the last good one.");
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    println!("The deck is running it now.");
    let mut old: Vec<String> = fs::read_dir(home.join("releases"))?.flatten().filter_map(|one| one.file_name().into_string().ok()).filter(|name| number(name).is_some() && *name != version).collect();
    old.sort_by_key(|name| std::cmp::Reverse(number(name)));
    for name in old.iter().skip(KEEP - 1) {
        if let Err(problem) = fs::remove_dir_all(home.join("releases").join(name)) {
            println!("The old version {name} is still in use ({problem}). The next release tries again.");
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::Folder;

    #[test]
    fn a_program_that_runs_can_still_be_renewed() {
        let folder = Folder::new();
        let (from, to) = (folder.0.join("from.exe"), folder.0.join("to.exe"));
        let cmd = PathBuf::from(std::env::var("SystemRoot").unwrap()).join("System32").join("cmd.exe");
        fs::copy(cmd, &to).unwrap();
        let mut runs = std::process::Command::new(&to).args(["/c", "pause"]).stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::null()).spawn().unwrap();
        fs::write(&from, "new").unwrap();
        renew(&from, &to).unwrap();
        assert_eq!(fs::read(&to).unwrap(), b"new");
        let before = fs::metadata(&to).unwrap().modified().unwrap();
        renew(&from, &to).unwrap();
        assert_eq!(fs::metadata(&to).unwrap().modified().unwrap(), before, "the same again changes nothing");
        runs.kill().unwrap();
        runs.wait().unwrap();
    }

    #[test]
    fn the_newest_release_has_the_largest_number() {
        assert!(number("r80-900ddbd") > number("r9-abc") && number("r1735000000-copy") > number("r80-900ddbd"));
        assert_eq!((number("r80-900ddbd.new").is_some(), number("else"), number("rx-1")), (true, None, None));
    }
}
