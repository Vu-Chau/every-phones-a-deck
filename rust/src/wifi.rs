// Keeps the phone connected over Wi-Fi, next to the cable or instead of it. It uses Android's own Wireless debugging: the
// phone only accepts a PC that it has allowed over the cable before, and the connection is encrypted. This PC opens no
// port for it; it goes to the phone.
use crate::util::{log, now, write_whole};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::Duration;

const LOOK: Duration = Duration::from_secs(5);
const OLD_PLACE_EVERY: u32 = 6; // looks: twice a minute, because a phone that is away takes a while to not answer
const REPAIR_AFTER: u32 = 6; // looks: half a minute
const REPAIR: i64 = 10 * 60_000; // until the next try
const REPAIRS: u32 = 3; // then it isn't that, such as on a Wi-Fi that keeps devices apart

fn is_address(text: &str) -> bool {
    let Some((place, port)) = text.split_once(':') else { return false };
    place.parse::<std::net::Ipv4Addr>().is_ok() && !port.is_empty() && port.bytes().all(|c| c.is_ascii_digit())
}
fn place_of(address: &str) -> &str {
    address.split(':').next().unwrap_or_default()
}

/// Where the phone is right now. Android gives it another port each time.
pub fn address_of(services: &str, serial: &str) -> Option<String> {
    services.lines().find_map(|line| {
        let mut parts = line.split_whitespace();
        let (name, kind, address) = (parts.next()?, parts.next()?, parts.next()?);
        (name.starts_with(&format!("adb-{serial}-")) && kind.starts_with("_adb-tls-connect.") && is_address(address)).then(|| address.into())
    })
}
pub fn find_phone(serial: &str) -> Option<String> {
    address_of(&crate::phone::ask_tool("host:mdns:services").ok()?, serial)
}

/// Which phone uses the Wi-Fi, and where it was the last time. Nothing when Wi-Fi isn't used.
pub fn phone_on_wifi(file: &std::path::Path) -> Option<(String, Option<String>)> {
    let kept: Value = serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()?;
    Some((kept["serial"].as_str()?.into(), kept["address"].as_str().filter(|address| is_address(address)).map(String::from)))
}
pub fn remember_phone(file: &std::path::Path, serial: &str, address: &str) {
    if let Err(problem) = write_whole(file, json!({ "serial": serial, "address": address }).to_string().as_bytes()) {
        log(format!("Where the phone is can't be saved: {problem}"));
    }
}

/// What it asks and does. The tests have another one.
pub trait Around: Send {
    /// One question to Google's phone tool
    fn ask(&self, question: &str) -> Result<String, String>;
    fn page_is_open(&self) -> bool;
    /// Tries a connection when the page isn't open.
    fn works(&self, serial: &str) -> bool;
    /// Over Wi-Fi, it has another name.
    fn on_cable(&self, serial: &str) -> bool;
    /// Starts the phone's Wireless debugging again. Returns whether it was on.
    fn restart(&self, serial: &str) -> bool;
}
pub fn connects(answer: Result<String, String>) -> bool {
    answer.is_ok_and(|says| says.starts_with("connected") || says.starts_with("already connected"))
}

/// Looks for the phone and connects to it, unless it is connected already. A phone can stop saying where it is while its
/// Wireless debugging still runs. So the place where it was the last time counts too, and when the phone is on the cable,
/// its Wireless debugging starts again.
pub struct Search<A: Around> {
    file: PathBuf, // which phone; the setup of the Wi-Fi writes it
    around: A,
    said: bool,
    misses: u32, // how often it wasn't there, one after another
    repairs: u32,
    repair_at: i64,
}
impl<A: Around> Search<A> {
    pub fn new(file: PathBuf, around: A) -> Search<A> {
        Search { file, around, said: false, misses: 0, repairs: 0, repair_at: 0 }
    }
    pub fn follow(mut self) -> ! {
        loop {
            let _ = self.look(now()); // the tool may just be starting
            std::thread::sleep(LOOK);
        }
    }
    fn look(&mut self, now: i64) -> Result<(), String> {
        let Some((serial, last)) = phone_on_wifi(&self.file) else { return Ok(()) };
        let found = address_of(&self.around.ask("host:mdns:services")?, &serial);
        let address = found.clone().or(last.clone());
        let mut connected = false;
        for (name, state) in self.around.ask("host:devices")?.lines().filter_map(|line| line.split_once('\t')) {
            let this_one = Some(name) == last.as_deref() || found.as_deref().is_some_and(|found| place_of(found) == place_of(name));
            if !is_address(name) || !this_one {
                continue;
            }
            if state == "device" && Some(name) == address.as_deref() && (self.around.page_is_open() || self.around.works(name)) {
                connected = true;
            } else {
                let _ = self.around.ask(&format!("host:disconnect:{name}")); // an old one that leads nowhere
            }
        }
        if let Some(address) = address {
            let may_try = found.is_some() || self.misses % OLD_PLACE_EVERY == 0;
            if connected || (may_try && connects(self.around.ask(&format!("host:connect:{address}")))) {
                if Some(&address) != last.as_ref() {
                    remember_phone(&self.file, &serial, &address);
                }
                (self.said, self.misses, self.repairs, self.repair_at) = (false, 0, 0, 0);
                return Ok(());
            }
        }
        if found.is_some() && !self.said {
            self.said = true;
            log("The phone is on the Wi-Fi but doesn't accept this PC. Connect the cable once.");
        }
        self.misses += 1;
        if found.is_some() || self.misses < REPAIR_AFTER || self.repairs >= REPAIRS || now < self.repair_at || !self.around.on_cable(&serial) {
            return Ok(());
        }
        self.repairs += 1;
        self.repair_at = now + REPAIR;
        if self.around.restart(&serial) {
            log("Started the phone's Wireless debugging again, because the PC didn't find it on the Wi-Fi");
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::util::Locked;
    use std::sync::{Arc, Mutex};

    #[derive(Default)]
    struct World {
        services: String,
        devices: String,
        accepts: bool,
        works: bool,
        cable: bool,
        did: Vec<String>,
    }
    struct Fake(Arc<Mutex<World>>);
    impl Around for Fake {
        fn ask(&self, question: &str) -> Result<String, String> {
            let mut world = self.0.hold();
            match question {
                "host:mdns:services" => return Ok(world.services.clone()),
                "host:devices" => return Ok(world.devices.clone()),
                _ => {}
            }
            world.did.push(question.trim_start_matches("host:").into());
            Ok(if world.accepts { "connected to it" } else { "failed to connect" }.into())
        }
        fn page_is_open(&self) -> bool {
            false
        }
        fn works(&self, _: &str) -> bool {
            self.0.hold().works
        }
        fn on_cable(&self, _: &str) -> bool {
            self.0.hold().cable
        }
        fn restart(&self, _: &str) -> bool {
            self.0.hold().did.push("restart".into());
            true
        }
    }

    #[test]
    fn it_finds_the_phone_again() {
        let file = std::env::temp_dir().join(format!("deck-wifi-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&file);
        let world = Arc::new(Mutex::new(World { accepts: true, ..Default::default() }));
        let mut search = Search::new(file.clone(), Fake(world.clone()));
        let did = || std::mem::take(&mut world.hold().did).join(", ");
        search.look(0).unwrap();
        assert_eq!(did(), "", "Wi-Fi isn't set up");

        remember_phone(&file, "ABC", "192.168.1.5:1000");
        world.hold().services = "adb-OTHER-x\t_adb-tls-connect._tcp\t192.168.1.9:1\nadb-ABC-x\t_adb-tls-connect._tcp.\t192.168.1.5:2000\n".into();
        world.hold().devices = "ABC\tdevice\n192.168.1.5:1000\toffline\n192.168.1.9:1\tdevice\n".into();
        search.look(0).unwrap();
        assert_eq!(did(), "disconnect:192.168.1.5:1000, connect:192.168.1.5:2000");
        assert_eq!(phone_on_wifi(&file).unwrap().1.unwrap(), "192.168.1.5:2000");
        world.hold().devices = "192.168.1.5:2000\tdevice\n".into();
        world.hold().works = true;
        search.look(0).unwrap();
        assert_eq!(did(), "", "it is connected and works");

        // The phone stops saying where it is, and doesn't answer.
        {
            let mut world = world.hold();
            (world.services, world.devices, world.accepts, world.cable) = (String::new(), String::new(), false, true);
        }
        for _ in 0..6 {
            search.look(1).unwrap();
        }
        assert_eq!(did(), "connect:192.168.1.5:2000, restart");
        for i in 0..200 {
            search.look(REPAIR * i / 10).unwrap();
        }
        assert_eq!(did().matches("restart").count(), 2, "three times in all");
        std::fs::remove_file(file).unwrap();
    }
}
