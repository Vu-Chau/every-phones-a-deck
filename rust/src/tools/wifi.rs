// Lets the phone work over Wi-Fi as well as over the cable. "Use Wi-Fi.cmd" runs it.
use super::stop;
use crate::config::config;
use crate::phone::{ask_tool, cable_of, restart_wireless, shell, start_tool};
use crate::wifi::{connects, find_phone, phone_on_wifi, remember_phone};
use std::time::{Duration, Instant};

const WAIT: Duration = Duration::from_secs(90);
const SILENT: Duration = Duration::from_secs(10); // a phone that is there says so sooner

pub fn run(off: bool) {
    let file = config().home.join("data").join("secrets").join("wifi.json"); // the running deck reads it
    let _ = start_tool();
    let list = ask_tool("host:devices").unwrap_or_else(|problem| stop(&format!("Google's phone tool doesn't work: {problem}")));
    let Some(serial) = cable_of(&list) else { stop("Connect the phone with its cable first. This only needs it once.") };
    let phone = |command: &str| shell(serial, command, 15).map(|says| says.trim().to_string()).unwrap_or_else(|problem| stop(&format!("The phone: {problem}")));
    // The app may turn Wireless debugging on, and nothing else with it. An old app doesn't know that, and the phone says so.
    let may = |what: &str| phone(&format!("pm {what} local.phonedeck android.permission.WRITE_SECURE_SETTINGS && echo fine")).ends_with("fine");

    if off {
        let _ = std::fs::remove_file(file);
        may("revoke"); // first, or the app turns it on again
        phone("settings put global adb_wifi_enabled 0");
        println!("Wi-Fi is off. The deck works over the cable only.");
        return;
    }
    if phone("getprop ro.build.version.release").split('.').next().and_then(|number| number.parse().ok()).unwrap_or(0) < 11 {
        stop("This needs Android 11 or newer.");
    }
    let mut was_on = phone("settings get global adb_wifi_enabled") == "1";
    if !was_on {
        println!("Look at the phone: tick \"Always allow on this network\", then tap Allow.");
        phone("settings put global adb_wifi_enabled 1");
    }
    let start = Instant::now();
    let address = loop {
        if let Some(address) = find_phone(serial) {
            break address;
        }
        if start.elapsed() > WAIT {
            stop("The PC does not find the phone on the Wi-Fi. Are both on the same network, and did you tap Allow? Then try again.");
        }
        if was_on && start.elapsed() > SILENT {
            was_on = false; // once is enough
            restart_wireless(serial);
        }
        std::thread::sleep(Duration::from_secs(1));
    };
    if !connects(ask_tool(&format!("host:connect:{address}"))) {
        stop("The phone does not accept this PC over Wi-Fi. Unplug the cable, connect it again, tick \"Always allow from this computer\" on the phone, then try again.");
    }
    let before = phone_on_wifi(&file).map(|(serial, _)| serial);
    remember_phone(&file, serial, &address);
    if before.as_deref() != Some(serial) {
        println!("The PC remembers this phone.");
    }
    println!("{}", if may("grant") { "The app turns Wireless debugging on again by itself after a restart or when the Wi-Fi was gone." } else { "Without the newest Android app, Android turns this off when the phone restarts or loses the Wi-Fi. Then connect the cable and run this again." });
    println!("It works over Wi-Fi. You can unplug the cable.");
}
