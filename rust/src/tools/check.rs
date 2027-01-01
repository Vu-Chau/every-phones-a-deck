// Shows what is ready on this PC and what is still missing. It changes nothing. docs/setup.md has the steps behind each
// line.
use super::app::java_folder;
use super::output;
use super::release::STARTER;
use crate::config::config;
use crate::local::version_on;
use crate::phone::{ask_tool, on_wifi, pick_phone, shell, start_tool};
use std::path::{Path, PathBuf};

/// A line, such as "  ready    The phone: over the cable". Returns whether it is ready.
fn show(name: &str, found: Option<String>, otherwise: &str, needed: bool) -> bool {
    let ready = found.is_some();
    let (word, note) = (if ready { "ready" } else if needed { "missing" } else { "optional" }, found.unwrap_or(otherwise.into()));
    println!("  {word:<8} {name}{}{note}", if note.is_empty() { "" } else { ": " });
    ready || !needed
}
fn there(file: PathBuf) -> Option<String> {
    file.exists().then(String::new)
}

pub fn run() {
    let config = config();
    let here = Path::new(".");
    let mut missing = 0;
    let mut need = |name: &str, found: Option<String>, otherwise: &str| missing += u32::from(!show(name, found, otherwise, true));
    let may = |name: &str, found: Option<String>, otherwise: &str| show(name, found, otherwise, false);

    println!("Programs");
    let adb = output(&config.adb, &["version"], here).ok().and_then(|says| Some(says.lines().find_map(|line| line.strip_prefix("Version "))?.to_string()));
    need("Google's phone tool", adb.clone(), &config.adb.to_string_lossy());
    may("Git", output("git", &["--version"], here).ok().map(|says| says.replace("git version ", "")), "only to keep versions of your changes");
    may("Rust", output(&config.cargo, &["--version"], here).ok().map(|says| says.replace("cargo ", "")), "only to change the program itself");

    println!("To build the Android app (without it, the deck uses Chrome)");
    let java = java_folder().and_then(|java| output(java.join("javac.exe"), &["-version"], here).ok()).map(|says| says.replace("javac ", ""));
    may("Java JDK 11 or newer", java.filter(|version| version.split('.').next().and_then(|number| number.parse().ok()).unwrap_or(0) >= 11), "no javac on the PATH");
    let (tools, platform) = (config.android.join("build-tools").join("37.0.0"), config.android.join("platforms").join("android-30"));
    may("Android build tools", there(tools.join("aapt2.exe")), &tools.to_string_lossy());
    may("Android 11 platform", there(platform.join("android.jar")), &platform.to_string_lossy());
    may("Key that signs the app", there(config.root.join("secrets").join("app-key.p12")), "it is made the first time");

    println!("This PC");
    let current = std::fs::read_to_string(config.home.join("current.txt")).ok().map(|text| text.trim().to_string());
    need("A release", current, "double-click \"Set up.cmd\"");
    let startup = PathBuf::from(std::env::var("APPDATA").unwrap_or_default()).join("Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Phone deck.lnk");
    let task = output("schtasks.exe", &["/query", "/tn", "\\Phone deck", "/xml"], here).ok().filter(|says| !says.contains("<Enabled>false</Enabled>")).map(|_| "right at the sign-in".to_string());
    may("Starts with Windows", task.or_else(|| there(startup)), "double-click \"Set up.cmd\" and answer y");
    need("The deck is running", Some(version_on(config.port)).filter(|version| !version.is_empty()), &format!("open {}", config.home.join(STARTER).display()));
    may("Names of the microphones", (!config.microphones.is_empty()).then(String::new), "only for the Switch microphone button");

    println!("The phone");
    let phones = adb.and_then(|_| start_tool().and_then(|()| ask_tool("host:devices")).ok()).unwrap_or_default();
    let connected = pick_phone(&phones, None);
    need("Connected", connected.as_ref().map(|serial| if on_wifi(serial) { "over Wi-Fi" } else { "over the cable" }.into()), if phones.contains("unauthorized") { "accept the question on the phone" } else { "check the cable and USB debugging" });
    if let Some(serial) = connected {
        let app = shell(&serial, "dumpsys package local.phonedeck", 10).ok().and_then(|says| Some(says.split_once("versionName=")?.1.split_whitespace().next()?.to_string()));
        may("The Android app is on it", app, "the deck opens in Chrome");
    }
    may("Works without the cable", there(config.home.join("data").join("secrets").join("wifi.json")), "double-click \"Use Wi-Fi.cmd\"");
    if missing > 0 {
        println!("\n{missing} missing. docs/setup.md says how to get there.");
        std::process::exit(1);
    }
    println!("\nEverything is ready.");
}
