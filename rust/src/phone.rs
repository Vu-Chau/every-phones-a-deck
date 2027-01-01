// The way to the phone. It goes through Google's tool for Android (adb), which runs on this PC as long as the deck does.
// The deck talks to that tool itself, so no program has to start for it. Only phones that have allowed this PC ever
// count as ready.
use crate::config::config;
use crate::doing::quietly;
use crate::util::log;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::time::{Duration, Instant};

const RETRY: Duration = Duration::from_secs(5);
const PAGE_RETURNS: Duration = Duration::from_secs(8); // an open page tries again every few seconds

/// The tool itself can be told to use another port, in the same way.
fn tool_port() -> u16 {
    std::env::var("ANDROID_ADB_SERVER_PORT").ok().and_then(|port| port.parse().ok()).unwrap_or(5037)
}

// ---- Talking to the tool. Each question has four digits with its length before it. The answer begins with OKAY or FAIL.

struct Tool(TcpStream);
impl Tool {
    fn new(patience: Duration) -> Result<Tool, String> {
        let stream = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, tool_port())), Duration::from_secs(2)).map_err(|_| "the phone tool doesn't run")?;
        let _ = stream.set_read_timeout(Some(patience));
        let _ = stream.set_write_timeout(Some(patience));
        Ok(Tool(stream))
    }
    fn ask(&mut self, question: &str) -> Result<(), String> {
        self.0.write_all(format!("{:04x}{question}", question.len()).as_bytes()).map_err(|problem| problem.to_string())?;
        self.accepts()
    }
    fn accepts(&mut self) -> Result<(), String> {
        let mut answer = [0u8; 4];
        self.0.read_exact(&mut answer).map_err(|_| "the phone tool did not answer")?;
        if &answer == b"OKAY" {
            return Ok(());
        }
        let text = self.rest();
        Err(text.get(4..).filter(|text| !text.is_empty()).unwrap_or("the phone tool said no").into())
    }
    /// Everything until the other side is done.
    fn rest(&mut self) -> String {
        let mut text = vec![];
        let _ = self.0.read_to_end(&mut text);
        String::from_utf8_lossy(&text).into_owned()
    }
    /// A text with its length before it. Nothing when the tool is gone.
    fn text(&mut self) -> Option<String> {
        let mut length = [0u8; 4];
        self.0.read_exact(&mut length).ok()?;
        let mut text = vec![0; usize::from_str_radix(std::str::from_utf8(&length).ok()?, 16).ok()?];
        self.0.read_exact(&mut text).ok()?;
        Some(String::from_utf8_lossy(&text).into_owned())
    }
}
/// One question to the tool itself.
pub fn ask_tool(question: &str) -> Result<String, String> {
    let mut tool = Tool::new(Duration::from_secs(12))?;
    tool.ask(question)?;
    Ok(tool.text().unwrap_or_default())
}
/// Runs a command on the phone, and returns what it writes. The deck only ever sends the ones below.
pub fn shell(serial: &str, command: &str, patience: u64) -> Result<String, String> {
    let mut tool = Tool::new(Duration::from_secs(patience))?;
    tool.ask(&format!("host:transport:{serial}"))?;
    tool.ask(&format!("shell:{command}"))?;
    let mut text = vec![];
    tool.0.read_to_end(&mut text).map_err(|_| "the phone did not answer in time")?;
    Ok(String::from_utf8_lossy(&text).into_owned())
}
/// Lets the phone reach this PC's page through that connection.
fn let_through(serial: &str, port: u16) -> Result<(), String> {
    let mut tool = Tool::new(Duration::from_secs(15))?;
    tool.ask(&format!("host:transport:{serial}"))?;
    tool.ask(&format!("reverse:forward:tcp:{port};tcp:{port}"))?;
    tool.accepts()
}
pub fn start_tool() -> Result<(), String> {
    let adb = &config().adb;
    // It keeps running in the folder it was started from, and locks it. So that is its own folder, not the one of this
    // version of the deck, which gets deleted some day.
    let end = quietly(adb).arg("start-server").current_dir(adb.parent().unwrap_or(adb)).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status();
    match end {
        Ok(end) if end.success() => Ok(()),
        Ok(_) => Err("it stopped with an error".into()),
        Err(problem) => Err(problem.to_string()),
    }
}

// ---- Which phone

/// Whether this is a phone on the Wi-Fi: an address, or a name on the network. The tool lists the same phone twice when
/// it's on the cable and on Wi-Fi.
pub fn on_wifi(serial: &str) -> bool {
    let port = serial.rsplit_once(':').map(|(_, port)| port);
    port.is_some_and(|port| !port.is_empty() && port.bytes().all(|c| c.is_ascii_digit())) || serial.contains("._adb.") || serial.contains("._adb-")
}
fn ready_in(list: &str) -> impl Iterator<Item = &str> {
    list.lines().filter_map(|line| line.split_once('\t')).filter(|(serial, state)| *state == "device" && !serial.starts_with("emulator-")).map(|(serial, _)| serial)
}
/// The cable comes first. Otherwise stay with the current connection while it lasts.
pub fn pick_phone(list: &str, current: Option<&str>) -> Option<String> {
    let pick = |ready: Vec<&str>| current.filter(|current| ready.contains(current)).or(ready.first().copied()).map(String::from);
    pick(ready_in(list).filter(|serial| !on_wifi(serial)).collect()).or_else(|| pick(ready_in(list).collect()))
}
pub fn cable_of(list: &str) -> Option<&str> {
    ready_in(list).find(|serial| !on_wifi(serial))
}

/// Follows whether the phone is there, on the cable or on Wi-Fi. The tool reports changes itself, so nothing is polled.
/// `tell` hears the name of the phone each time, or nothing when it is gone.
pub fn watch_phones(tell: impl Fn(Option<&str>)) -> ! {
    let (mut current, mut said): (Option<String>, String) = (None, String::new());
    let mut note = |text: &str| {
        if text != said {
            log(text);
            said = text.into();
        }
    };
    loop {
        let mut tool = Tool::new(Duration::from_secs(10));
        if tool.is_err() {
            if let Err(problem) = start_tool() {
                note(&format!("Google's phone tool did not start: {problem}"));
                std::thread::sleep(RETRY);
                continue;
            }
            tool = Tool::new(Duration::from_secs(10));
        }
        if let Ok(mut tool) = tool {
            if tool.ask("host:track-devices").is_ok() {
                let _ = tool.0.set_read_timeout(None);
                let mut last = false;
                while !last {
                    let list = tool.text();
                    last = list.is_none();
                    let list = list.unwrap_or_default();
                    let next = pick_phone(&list, current.as_deref());
                    if next.is_none() && list.lines().any(|line| line.ends_with("\tunauthorized")) {
                        note("The phone is asking whether to allow this PC");
                    }
                    if next == current {
                        continue;
                    }
                    match &next {
                        Some(next) => note(&format!("The phone is connected {}", if on_wifi(next) { "over Wi-Fi" } else { "over the cable" })),
                        None => note("The phone is disconnected"),
                    }
                    tell(next.as_deref());
                    current = next;
                }
            }
        }
        std::thread::sleep(RETRY);
    }
}

// ---- What the deck does on the phone. These are all commands that it ever sends there.

const APP: &str = "local.phonedeck";
/// One tap, always at the same place and only while Chrome is in front.
const TAP: &str = "dumpsys window | grep mCurrentFocus | grep -q com.android.chrome || exit 0; \
    s=$(wm size | tail -n 1); s=${s##* }; a=${s%x*}; b=${s#*x}; \
    [ $a -lt $b ] && m=$((a / 2)) || m=$((b / 2)); input tap $m $m"; // on the page, upright and sideways
/// The screen only goes on when the deck is what the phone showed last. A phone with a PIN then asks for it.
const WAKE: &str = "dumpsys window | grep mFocusedApp | grep -qE 'local.phonedeck|com.android.chrome' || exit 0; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard";
const SLEEP: &str = "input keyevent KEYCODE_SLEEP";
/// Starts Wireless debugging again if it is on. The phone then says anew where it is.
const RESTART_WIRELESS: &str = "[ \"$(settings get global adb_wifi_enabled)\" = 1 ] || exit 0; settings put global adb_wifi_enabled 0; sleep 2; settings put global adb_wifi_enabled 1; echo again";

pub fn tap(serial: &str) -> Result<(), String> {
    shell(serial, TAP, 3).map(|_| ())
}
pub fn sleep(serial: &str) -> Result<(), String> {
    shell(serial, SLEEP, 5).map(|_| ())
}
pub fn wake(serial: &str) -> Result<(), String> {
    shell(serial, WAKE, 5).map(|_| ())
}
/// Returns whether it was on, and has started again.
pub fn restart_wireless(serial: &str) -> bool {
    shell(serial, RESTART_WIRELESS, 12).is_ok_and(|says| says.contains("again"))
}
pub fn works(serial: &str) -> bool {
    shell(serial, "true", 4).is_ok()
}

/// If the page is already open on the phone, it comes back by itself. Otherwise this opens it: in our own app, or in
/// Chrome without the app. With our app on the phone, a page that is still open in Chrome doesn't count.
/// Over Wi-Fi this never sends a code that pairs, because anyone there could pretend to be the phone. Such a device gets
/// a page that can do nothing. On the cable, someone has plugged it in.
pub fn open_page(serial: &str, port: u16, new_code: impl Fn() -> String, page_is_open: impl Fn(bool) -> bool) -> Result<(), String> {
    let_through(serial, port)?;
    let has_app = shell(serial, &format!("pm path {APP}"), 15).is_ok_and(|says| says.contains("package:"));
    let until = Instant::now() + PAGE_RETURNS;
    while Instant::now() < until {
        if page_is_open(has_app) {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    let code = if on_wifi(serial) { None } else { Some(new_code()) };
    shell(serial, &open_command(port, code.as_deref(), has_app), 15).map(|_| ())
}
fn open_command(port: u16, code: Option<&str>, has_app: bool) -> String {
    if has_app {
        return format!("am start -n {APP}/.MainActivity{}", code.map(|code| format!(" --es code {code}")).unwrap_or_default());
    }
    // The last part makes the browser use one tab again instead of opening a new one each time.
    format!("am start -a android.intent.action.VIEW -d 'http://localhost:{port}/{}' --es com.android.browser.application_id phone-deck", code.map(|code| format!("pair?code={code}")).unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_cable_comes_first() {
        let cable = "ABC123\tdevice\n192.168.1.5:40001\tdevice\n";
        assert_eq!(pick_phone(cable, Some("192.168.1.5:40001")).as_deref(), Some("ABC123"));
        assert_eq!(cable_of(cable), Some("ABC123"));
        let wifi = "ABC123\tunauthorized\n192.168.1.5:40001\tdevice\nadb-ABC123-x._adb-tls-connect._tcp\tdevice\n";
        assert_eq!(pick_phone(wifi, Some("adb-ABC123-x._adb-tls-connect._tcp")).as_deref(), Some("adb-ABC123-x._adb-tls-connect._tcp"));
        assert_eq!(pick_phone(wifi, None).as_deref(), Some("192.168.1.5:40001"));
        assert_eq!(pick_phone("ABC\toffline\nemulator-5554\tdevice\n", None), None);
        assert_eq!(cable_of(wifi), None);
    }

    #[test]
    fn a_code_only_goes_over_the_cable() {
        assert_eq!(open_command(8484, Some("c0de"), true), "am start -n local.phonedeck/.MainActivity --es code c0de");
        assert_eq!(open_command(8484, None, true), "am start -n local.phonedeck/.MainActivity");
        assert!(open_command(8484, Some("c0de"), false).contains("'http://localhost:8484/pair?code=c0de'"));
        assert!(open_command(8484, None, false).contains("'http://localhost:8484/'"));
        assert!(WAKE.contains(APP));
    }
}
