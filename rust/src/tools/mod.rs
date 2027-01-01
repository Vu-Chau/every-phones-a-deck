// What someone runs by hand, or the setup does. Each of them writes what it does, and nothing here belongs to the
// running deck.
mod app;
mod check;
mod release;
mod wifi;

use crate::config::config;
use serde_json::json;
use std::path::Path;
use std::process::Command;

/// Says why it can't go on, and stops.
fn stop(text: &str) -> ! {
    eprintln!("{text}");
    std::process::exit(1);
}
/// Runs a program and returns what it writes, or its complaint.
fn output(program: impl AsRef<std::ffi::OsStr>, words: &[&str], folder: &Path) -> Result<String, String> {
    let done = Command::new(program).args(words).current_dir(folder).stdin(std::process::Stdio::null()).output().map_err(|problem| problem.to_string())?;
    let says = |data: &[u8]| String::from_utf8_lossy(data).trim().to_string();
    if done.status.success() {
        return Ok(says(&done.stdout));
    }
    let problem = says(&done.stderr);
    Err(if problem.is_empty() { says(&done.stdout) } else { problem })
}

pub fn run() {
    let words: Vec<String> = std::env::args().skip(1).collect();
    let has = |word: &str| words.iter().any(|one| one == word);
    match words.first().map(String::as_str) {
        Some("release") => release::run(has("--from-setup")),
        Some("wifi") => wifi::run(has("off")),
        Some("app") => app::run(has("--build")),
        Some("check") => check::run(),
        // Tells the PowerShell scripts where things are on this PC. Letters such as é go as codes, because PowerShell
        // reads what other programs say in another alphabet.
        Some("places") => {
            let config = config();
            let text = json!({ "deck": config.home, "adb": config.adb, "android": config.android, "port": config.port, "adbReady": config.adb.exists() }).to_string();
            println!("{}", text.encode_utf16().map(|one| if one < 128 { char::from(one as u8).to_string() } else { format!("\\u{one:04x}") }).collect::<String>());
        }
        _ => {
            println!("release          makes a release, which the running deck then uses\nwifi             lets the phone work without the cable; \"wifi off\" ends that\napp              builds the app for the phone and puts it there; with --build it only builds it\ncheck            shows what is ready on this PC, and what is missing");
            std::process::exit(2);
        }
    }
}
