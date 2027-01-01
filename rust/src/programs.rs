// The programs that the deck can go to and start, and their windows.
use crate::audio::use_com;
use crate::util::Locked;
use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use windows::core::{w, Result, BOOL, GUID, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, PROPERTYKEY};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::System::Registry::{RegGetValueW, HKEY, HKEY_CLASSES_ROOT, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_ANY};
use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::UI::Input::KeyboardAndMouse::{keybd_event, KEYEVENTF_KEYUP, VK_MENU};
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, PSGetPropertyKeyFromName, SHGetPropertyStoreForWindow};
use windows::Win32::UI::Shell::{BHID_EnumItems, IEnumShellItems, IShellItem, IShellItem2, SHCreateItemFromParsingName, ShellExecuteW, SIGDN, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING};
use windows::Win32::UI::WindowsAndMessaging::*;

/// How to recognise its window, and what starts it.
enum How {
    /// The class of the window, the file of the program, and what to run. A file with a folder has to be exactly
    /// that one, as other programs bring their own.
    Program(&'static str, &'static str, &'static str),
    /// A website in a window of its own: its name in the start menu when it is installed as an app, with Edge, Chrome or
    /// the Store. When it isn't, the browser opens its address in such a window. Without an address, it has to be installed.
    Website(&'static str, &'static str),
    /// The name in the start menu, and the file of the program, for one that can be anywhere on the PC. Its window looks
    /// like one of a browser.
    App(&'static str, &'static str),
}
use How::*;
const PROGRAMS: [(&str, How); 12] = [
    ("edge", Program("Chrome_WidgetWin_1", "msedge.exe", "msedge.exe")),
    ("chrome", Program("Chrome_WidgetWin_1", r"*\Google\Chrome\Application\chrome.exe", r"*\Google\Chrome\Application\chrome.exe")),
    ("files", Program("CabinetWClass", "explorer.exe", "explorer.exe")),
    ("remote", Program("", "mstsc.exe", "mstsc.exe")),
    ("dota", Program("", "dota2.exe", "steam://rungameid/570")),
    ("youtube-music", Website("YouTube Music", "")),
    ("facebook", Website("Facebook", "https://www.facebook.com/")),
    ("youtube", Website("YouTube", "https://www.youtube.com/")),
    ("twitch", Website("Twitch", "https://www.twitch.tv/")),
    ("abc-news", Website("ABC News", "https://www.abc.net.au/news")),
    ("gemini", Website("Gemini", "https://gemini.google.com/app")),
    ("claude", App("Claude", "claude.exe")),
];
pub const SONGS: &str = "https://music.youtube.com/watch?"; // where YouTube Music plays a song
pub const YOUTUBE_MUSIC: &str = "YouTube Music";
const OUR_APP: &str = "Phone deck"; // the app to change the buttons is an Edge window too, but not the one meant
const BROWSER: &str = "Chrome_WidgetWin_1";

fn program(id: &str) -> Option<&'static How> {
    PROGRAMS.iter().find(|(one, _)| *one == id).map(|(_, how)| how)
}
// "*" is the folder for programs.
fn whole(path: &str) -> String {
    match path.strip_prefix('*') {
        Some(rest) => std::env::var("ProgramFiles").unwrap_or(r"C:\Program Files".into()) + rest,
        None => path.into(),
    }
}

pub type Window = isize; // as a number, because a window belongs to no part of the deck
pub fn handle(window: Window) -> HWND {
    HWND(window as *mut c_void)
}

pub fn class_of(window: HWND) -> String {
    let mut name = [0u16; 256];
    let length = unsafe { GetClassNameW(window, &mut name) };
    String::from_utf16_lossy(&name[..length as usize])
}
pub fn title_of(window: HWND) -> String {
    let mut name = [0u16; 512];
    let length = unsafe { GetWindowTextW(window, &mut name) };
    String::from_utf16_lossy(&name[..length as usize])
}
/// The file of the program that a window belongs to.
pub fn file_of(window: HWND) -> String {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return String::new() };
        let mut name = [0u16; 1024];
        let mut length = name.len() as u32;
        let right = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut length);
        let _ = CloseHandle(process);
        if right.is_ok() { String::from_utf16_lossy(&name[..length as usize]) } else { String::new() }
    }
}
// Windows calls one "visible" that is on another desktop, or belongs to an app that sleeps.
fn is_seen(window: HWND) -> bool {
    unsafe {
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(window, DWMWA_CLOAKED, &mut cloaked as *mut u32 as _, 4);
        IsWindowVisible(window).as_bool() && cloaked == 0
    }
}
/// All windows that someone can see, from front to back.
pub fn windows() -> Vec<Window> {
    unsafe extern "system" fn add(window: HWND, list: LPARAM) -> BOOL {
        if is_seen(window) {
            (*(list.0 as *mut Vec<Window>)).push(window.0 as Window);
        }
        true.into()
    }
    let mut list: Vec<Window> = vec![];
    let _ = unsafe { EnumWindows(Some(add), LPARAM(&mut list as *mut _ as isize)) };
    list
}

/// Whether a window can be one of the programs, so that it is worth a look when it appears.
pub fn may_matter(window: HWND) -> bool {
    let class = class_of(window);
    let file = file_of(window).to_lowercase();
    PROGRAMS.iter().any(|(_, how)| match how {
        Program(wanted, exe, _) => (wanted.is_empty() || *wanted == class) && file.ends_with(exe.rsplit('\\').next().unwrap_or(exe)),
        Website(..) => class == BROWSER,
        App(_, exe) => class == BROWSER && file.ends_with(&format!(r"\{exe}")),
    })
}

/// The window of each program that is open: the one in front if it has several. The app of a website is a window of
/// the browser too. So each is told apart by the id that Windows has for it, such as "MSEdge".
pub fn open_programs() -> HashMap<&'static str, Window> {
    let mut found = HashMap::new();
    for window in windows() {
        let class = class_of(handle(window));
        let file = file_of(handle(window));
        let lower = file.to_lowercase();
        let name = lower.rsplit('\\').next().unwrap_or_default();
        let app = if class == BROWSER { app_of(handle(window)) } else { String::new() };
        for (id, how) in &PROGRAMS {
            let right = match how {
                Program(wanted, exe, _) => {
                    (wanted.is_empty() || *wanted == class)
                        && if exe.contains('\\') { lower == whole(exe).to_lowercase() } else { name == *exe }
                        && !is_web_app(&app)
                        && !PROGRAMS.iter().any(|(_, how)| matches!(how, Website(_, address) if is_window_for(&app, address)))
                        && !title_of(handle(window)).contains(OUR_APP)
                }
                Website(wanted, address) => class == BROWSER && (is_called(&name_of(&app), wanted) || is_window_for(&app, address)),
                App(_, exe) => class == BROWSER && name == *exe,
            };
            if right {
                found.entry(*id).or_insert(window);
            }
        }
    }
    found
}
pub fn window_of(id: &str) -> Option<Window> {
    open_programs().get(id).copied()
}
/// All windows of a website that is installed as an app.
pub fn windows_of(website: &str) -> Vec<Window> {
    windows().into_iter().filter(|&one| class_of(handle(one)) == BROWSER && is_called(&name_of(&app_of(handle(one))), website)).collect()
}
/// Which program it is that plays something, by the id that Windows has for it. What plays in a normal tab can be any
/// website, so that counts as its browser. Nothing when it is none of ours.
pub fn program_of(app: &str) -> Option<&'static str> {
    let name = name_of(app);
    let website = PROGRAMS.iter().find(|(_, how)| matches!(how, Website(wanted, address) if is_called(&name, wanted) || is_window_for(app, address)));
    website.map(|(id, _)| *id).or(match app.split('.').next() {
        _ if is_web_app(app) => None,
        Some("MSEdge") => Some("edge"),
        Some("Chrome") => Some("chrome"),
        _ => None,
    })
}
/// "open" or "closed" for each program, or "missing" for an app that isn't on this PC.
pub fn states() -> Vec<(&'static str, &'static str, Option<Window>)> {
    let open = open_programs();
    PROGRAMS
        .iter()
        .map(|(id, how)| match (open.get(id), how) {
            (Some(window), _) => (*id, "open", Some(*window)),
            (None, Website(name, "") | App(name, _)) if apps_named(name).is_empty() => (*id, "missing", None),
            _ => (*id, "closed", None),
        })
        .collect()
}

/// Whether a name in the start menu is this website. Chrome adds a number to the second one, and a website without a name
/// for its app gets the title of its page, such as "ABC News - Just in".
fn is_called(name: &str, wanted: &str) -> bool {
    name == wanted || [" - ", " – ", " | ", " ("].iter().any(|between| name.split(between).any(|part| part == wanted))
}
/// Whether a window of a browser shows only this website. Its id then has the address in it, such as
/// "MSEdge.www.youtube.com_/".
fn is_window_for(app: &str, address: &str) -> bool {
    let host = address.trim_start_matches("https://").split('/').next().unwrap_or_default();
    !host.is_empty() && app.contains(&format!(".{host}_"))
}
/// The browser that someone uses for links, so that they are signed in as always. Another kind than these can't open a
/// website in a window of its own, so then it is Edge, which every Windows has.
fn browser() -> String {
    let usual = registry_text(Root::User, r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice", "ProgId");
    let command = registry_text(Root::Classes, &format!(r"{usual}\shell\open\command"), "");
    let file = command.trim_start_matches('"').split('"').next().unwrap_or_default();
    let can = ["msedge.exe", "chrome.exe", "brave.exe", "vivaldi.exe"].iter().any(|exe| file.to_lowercase().ends_with(&format!(r"\{exe}")));
    if can { file.into() } else { "msedge.exe".into() }
}
fn is_web_app(id: &str) -> bool {
    id.contains('!') || id.contains("_crx_")
}

const APP_ID: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3), pid: 5 };
/// The id that Windows has for the program of a window, or nothing.
fn app_of(window: HWND) -> String {
    use_com();
    unsafe { SHGetPropertyStoreForWindow::<IPropertyStore>(window).and_then(|store| store.GetValue(&APP_ID)) }.map(|value| value.to_string()).unwrap_or_default()
}

fn item(path: &str) -> Result<IShellItem2> {
    use_com();
    unsafe { SHCreateItemFromParsingName(&HSTRING::from(path), None) }
}
fn words(item: &IShellItem, how: SIGDN) -> String {
    unsafe {
        let Ok(name) = item.GetDisplayName(how) else { return String::new() };
        let text = name.to_string().unwrap_or_default();
        CoTaskMemFree(Some(name.0 as _));
        text
    }
}
/// What the start menu knows about an app, such as "System.Link.Arguments".
pub fn about(app: &str, what: &str) -> String {
    let read = || unsafe {
        let mut key = PROPERTYKEY::default();
        PSGetPropertyKeyFromName(&HSTRING::from(what), &mut key)?;
        let value = item(&format!(r"shell:AppsFolder\{app}"))?.GetString(&key)?;
        let text = value.to_string().unwrap_or_default();
        CoTaskMemFree(Some(value.0 as _));
        Ok::<_, windows::core::Error>(text)
    };
    read().unwrap_or_default()
}

/// The name that an app has in the start menu.
fn name_of(id: &str) -> String {
    static NAMES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
    if !is_web_app(id) {
        return String::new();
    }
    let mut names = NAMES.hold();
    let names = names.get_or_insert_default();
    if !names.contains_key(id) {
        let name = item(&format!(r"shell:AppsFolder\{id}")).map(|item| words(&item, SIGDN_NORMALDISPLAY)).unwrap_or_default();
        names.insert(id.into(), name);
    }
    names[id].clone()
}

/// The ids of all apps in the start menu with this name. Going through them takes about a second, so what it finds
/// is kept for five minutes.
pub fn apps_named(name: &str) -> Vec<String> {
    static FOUND: Mutex<Option<(Instant, Vec<(&str, String)>)>> = Mutex::new(None);
    let mut found = FOUND.hold();
    if !found.as_ref().is_some_and(|(at, _)| at.elapsed() < Duration::from_secs(300)) {
        let mut list = vec![];
        let _ = (|| unsafe {
            let all: IEnumShellItems = item("shell:AppsFolder")?.BindToHandler(None, &BHID_EnumItems)?;
            loop {
                let mut next = [None];
                let mut got = 0;
                if all.Next(&mut next, Some(&mut got)).is_err() || got == 0 {
                    break;
                }
                let Some(one) = &next[0] else { break };
                let title = words(one, SIGDN_NORMALDISPLAY);
                let named = PROGRAMS.iter().find_map(|(_, how)| match how {
                    Website(name, _) if is_called(&title, name) => Some(*name),
                    App(name, _) if title == *name => Some(*name),
                    _ => None,
                });
                if let Some(name) = named {
                    list.push((name, words(one, SIGDN_PARENTRELATIVEPARSING)));
                }
            }
            Ok::<_, windows::core::Error>(())
        })();
        *found = Some((Instant::now(), list));
    }
    found.as_ref().map(|(_, list)| list.iter().filter(|(one, _)| *one == name).map(|(_, id)| id.clone()).collect()).unwrap_or_default()
}

pub enum Root {
    User,
    Machine,
    Classes,
}
/// A value from the registry, as the bytes that are in it.
pub fn registry(root: Root, key: &str, name: &str) -> Option<Vec<u8>> {
    let root: HKEY = match root {
        Root::User => HKEY_CURRENT_USER,
        Root::Machine => HKEY_LOCAL_MACHINE,
        Root::Classes => HKEY_CLASSES_ROOT,
    };
    let (key, name) = (HSTRING::from(key), HSTRING::from(name));
    unsafe {
        let mut length = 0;
        RegGetValueW(root, &key, &name, RRF_RT_ANY, None, None, Some(&mut length)).ok().ok()?;
        let mut data = vec![0u8; length as usize];
        RegGetValueW(root, &key, &name, RRF_RT_ANY, None, Some(data.as_mut_ptr() as _), Some(&mut length)).ok().ok()?;
        data.truncate(length as usize);
        Some(data)
    }
}
pub fn registry_text(root: Root, key: &str, name: &str) -> String {
    let data = registry(root, key, name).unwrap_or_default();
    let text: Vec<u16> = data.chunks_exact(2).map(|two| u16::from_le_bytes([two[0], two[1]])).collect();
    String::from_utf16_lossy(&text).trim_end_matches('\0').into()
}

/// Two browser profiles can each have the same app. This is the one that was started last.
pub fn last_used(apps: &[String]) -> String {
    let when = |app: &String| {
        // Windows moves each letter by 13 here.
        let hidden: String = app.chars().map(|c| match c {
            'a'..='m' | 'A'..='M' => (c as u8 + 13) as char,
            'n'..='z' | 'N'..='Z' => (c as u8 - 13) as char,
            _ => c,
        }).collect();
        let data = registry(Root::User, r"Software\Microsoft\Windows\CurrentVersion\Explorer\UserAssist\{CEBFF5CD-ACE2-4F4F-9178-9926F41749EA}\Count", &hidden).unwrap_or_default();
        data.get(60..68).map_or(0, |moment| u64::from_le_bytes(moment.try_into().unwrap_or_default()))
    };
    let mut best = (0, apps[0].clone());
    for app in apps {
        let moment = when(app);
        if moment > best.0 {
            best = (moment, app.clone());
        }
    }
    best.1
}

/// Starts something, like a double click on it. Returns whether that worked.
pub fn run(what: &str, with: &str, folder: Option<&str>) -> bool {
    use_com();
    let (what, with, folder) = (HSTRING::from(what), HSTRING::from(with), folder.map(HSTRING::from));
    let folder = folder.as_ref().map_or(PCWSTR::null(), |folder| PCWSTR(folder.as_ptr()));
    unsafe { ShellExecuteW(None, w!("open"), &what, &with, folder, SW_SHOWNORMAL).0 as isize > 32 }
}

fn wait_for(most: Duration, each: Duration, mut right: impl FnMut() -> bool) -> bool {
    let until = Instant::now() + most;
    loop {
        if right() {
            return true;
        }
        if Instant::now() > until {
            return false;
        }
        std::thread::sleep(each);
    }
}

/// Brings a window to the front. Windows only lets a program do that when someone has just used it, so this goes
/// through what the front window is allowed to do.
pub fn activate(window: Window) -> bool {
    let window = handle(window);
    unsafe {
        // Otherwise the window only blinks in the taskbar.
        let _ = SystemParametersInfoW(SPI_SETFOREGROUNDLOCKTIMEOUT, 0, None, SPIF_SENDCHANGE);
        if IsIconic(window).as_bool() {
            let _ = ShowWindowAsync(window, SW_RESTORE);
        }
        let in_front = || GetForegroundWindow() == window;
        for turn in 0..4 {
            if turn == 1 {
                // A press of Alt counts as being used. Up first, so that no menu opens.
                keybd_event(VK_MENU.0 as u8, 0, KEYEVENTF_KEYUP, 0);
            }
            let front = GetWindowThreadProcessId(GetForegroundWindow(), None);
            let (own, theirs) = (GetCurrentThreadId(), GetWindowThreadProcessId(window, None));
            let joined: Vec<u32> = [front, theirs].into_iter().filter(|&one| one != 0 && one != own && AttachThreadInput(own, one, true).as_bool()).collect();
            let _ = SetForegroundWindow(window);
            let _ = BringWindowToTop(window);
            for one in joined {
                let _ = AttachThreadInput(own, one, false);
            }
            if wait_for(Duration::from_millis(if turn < 3 { 150 } else { 1500 }), Duration::from_millis(5), in_front) {
                return true;
            }
        }
        false
    }
}

pub enum Went {
    Done,
    NotOpen,
    NotHere,
    Starting,
}
/// Brings a program to the front. It only starts one that isn't open when `start` says so.
pub fn go_to(id: &str, start: bool) -> std::result::Result<Went, String> {
    let how = program(id).ok_or("there is no such program")?;
    let mut window = window_of(id);
    if window.is_none() {
        if !start {
            return Ok(Went::NotOpen);
        }
        let (what, with) = match how {
            Website(name, _) | App(name, _) if !apps_named(name).is_empty() => (format!(r"shell:AppsFolder\{}", last_used(&apps_named(name))), String::new()),
            Website(_, "") | App(..) => return Ok(Went::NotHere),
            Website(_, address) => (browser(), format!("--app={address}")),
            Program(_, _, what) => (whole(what), String::new()),
        };
        let game = what.starts_with("steam:"); // Steam starts it, and starts itself first if needed
        if (game && registry_text(Root::Classes, r"steam\shell\open\command", "").is_empty()) || !run(&what, &with, None) {
            return Ok(Went::NotHere);
        }
        if game {
            return Ok(Went::Starting);
        }
        wait_for(Duration::from_secs(6), Duration::from_millis(50), || {
            window = window_of(id);
            window.is_some()
        });
    }
    match window {
        Some(window) if activate(window) => Ok(Went::Done),
        _ => Err("it stayed in the background".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_website_is_known_by_its_name() {
        for name in ["ABC News", "ABC News - Just in", "Just in | ABC News", "ABC News (1)", "ABC News – Home"] {
            assert!(is_called(name, "ABC News"), "{name}");
        }
        assert!(is_window_for("MSEdge.www.youtube.com_/", "https://www.youtube.com/") && is_window_for("Chrome.www.abc.net.au_/news.Profile2", "https://www.abc.net.au/news"));
        for (app, program) in [
            ("MSEdge.www.twitch.tv_/", Some("twitch")), ("MSEdge.www.youtube.com_/", Some("youtube")), ("MSEdge", Some("edge")), ("Chrome.UserData.Profile2", Some("chrome")),
            ("Spotify.exe", None), ("Chrome._crx_nothing", None), ("", None),
        ] {
            assert_eq!(program_of(app), program, "{app}");
        }
        for (app, address) in [("MSEdge", "https://www.youtube.com/"), ("MSEdge.www.youtube.com_/", ""), ("MSEdge.www.youtube.com_/", "https://www.twitch.tv/"), ("", "")] {
            assert!(!is_window_for(app, address), "{app}");
        }
        for (name, wanted) in [("YouTube Music", "YouTube"), ("YouTube TV", "YouTube"), ("YouTube", "YouTube Music"), ("", "YouTube"), ("My ABC News", "ABC News")] {
            assert!(!is_called(name, wanted), "{name}");
        }
    }
}
