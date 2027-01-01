// The startup app, with the icon near the clock. It lives in the folder where the releases are, next to:
//   current.txt   the version that should run; a release writes it
//   good.txt      the last version that really started
//   releases\     one folder for each version
//   data\         the layout, settings, paired phones, program icons and the log
// It starts the deck, starts it again when it stops, changes to a new release by itself, and goes back to the last good
// version when a new one doesn't start. Windows wakes it when one of these happens. Otherwise it sleeps.
use crate::local::version_on;
use crate::programs::run as open;
use crate::ui::{program, register, wide};
use crate::util::{log, log_to, now, sha256, Locked};
use std::cell::Cell;
use std::os::windows::io::AsRawHandle;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::sync::Mutex;
use std::time::SystemTime;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, LRESULT, POINT, WAIT_OBJECT_0, WPARAM};
use windows::Win32::Storage::FileSystem::{FindFirstChangeNotificationW, FindNextChangeNotification, FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE};
use windows::Win32::System::JobObjects::*;
use windows::Win32::System::Threading::{CreateMutexW, WaitForSingleObject, CREATE_NO_WINDOW};
use windows::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows::Win32::UI::Shell::*;
use windows::Win32::UI::WindowsAndMessaging::*;

const PATIENCE: i64 = 15_000; // how long a version may take to answer, in milliseconds
const QUICK: i64 = 10_000; // a version that stops sooner than this didn't really start
const SOON: i64 = 150;
const LATE: i64 = 60_000; // it looks anyway now and then, in case Windows forgot to wake it

/// What it looks at and does. The tests have another one.
trait Around {
    fn read(&self, file: &str) -> String;
    fn write(&mut self, file: &str, text: &str);
    fn is_there(&self, version: &str) -> bool;
    fn start(&mut self, version: &str);
    fn stop(&mut self);
    fn runs(&mut self) -> bool;
    /// The version that answers
    fn answer(&self) -> String;
    fn tell(&mut self, text: &str);
}

struct Keeper<A: Around> {
    around: A,
    version: String,
    since: i64, // when it started
    answered: bool,
    quick_stops: u32,
    start_at: Option<i64>, // after a quick stop, it waits a moment
    retry_at: Option<i64>, // nothing starts, so it waits for a new release, or tries again then
    told: bool, // that nothing starts, once is enough
    paused: bool,
}
impl<A: Around> Keeper<A> {
    fn new(around: A) -> Keeper<A> {
        Keeper { around, version: String::new(), since: 0, answered: false, quick_stops: 0, start_at: None, retry_at: None, told: false, paused: false }
    }
    fn start(&mut self, version: String, now: i64) {
        self.around.stop();
        self.around.start(&version);
        (self.version, self.since, self.answered, self.start_at, self.retry_at) = (version, now, false, None, None);
    }
    /// Does what is needed, and returns in how many milliseconds to look again at the latest.
    fn check(&mut self, now: i64) -> i64 {
        if self.paused {
            return LATE;
        }
        let wanted = self.around.read("current.txt");
        if wanted.is_empty() {
            return LATE;
        }
        if wanted != self.version {
            (self.quick_stops, self.told) = (0, false); // the first start, or a new release
            self.start(wanted, now);
            return SOON;
        }
        if let Some(at) = self.retry_at.or(self.start_at) {
            if now < at {
                return at - now;
            }
            if self.retry_at.is_some() {
                self.quick_stops = 0;
            }
            self.start(wanted, now);
            return SOON;
        }
        if !self.around.runs() {
            self.quick_stops = if now - self.since < QUICK { self.quick_stops + 1 } else { 0 };
            if self.quick_stops >= 3 {
                return self.go_back(now);
            }
            self.start_at = Some(now + if self.quick_stops > 0 { 1000 } else { 0 });
            return self.check(now);
        }
        if self.answered {
            return LATE;
        }
        if self.around.answer() == self.version {
            (self.answered, self.told) = (true, false);
            self.around.write("good.txt", &self.version);
            return LATE;
        }
        if now - self.since > PATIENCE { self.go_back(now) } else { SOON }
    }
    /// The version didn't start. Takes the last good one, or waits when there is none. It tries again each minute,
    /// because it can be something else, such as Windows that is just shutting down and then doesn't.
    fn go_back(&mut self, now: i64) -> i64 {
        self.around.stop();
        let good = self.around.read("good.txt");
        if !good.is_empty() && good != self.version && self.around.is_there(&good) {
            self.around.tell(&format!("Version {} didn't start, so {good} is running again.", self.version));
            self.around.write("current.txt", &good);
            self.quick_stops = 0;
            self.start(good, now);
            return SOON;
        }
        if !std::mem::replace(&mut self.told, true) {
            self.around.tell("The deck doesn't start. It tries again each minute, and when there is a new release.");
        }
        self.retry_at = Some(now + LATE);
        LATE
    }
    fn restart(&mut self) {
        self.paused = false;
        self.around.stop();
        (self.version, self.retry_at, self.start_at) = (String::new(), None, None);
    }
    fn pause(&mut self) {
        if self.paused {
            return self.restart();
        }
        self.paused = true;
        self.around.stop();
    }
}

// ---- The real one

struct Pc {
    home: PathBuf,
    port: u16,
    job: HANDLE,
    child: Option<Child>,
    icon: Option<Icon>,
}
impl Around for Pc {
    fn read(&self, file: &str) -> String {
        std::fs::read_to_string(self.home.join(file)).unwrap_or_default().trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}').into()
    }
    fn write(&mut self, file: &str, text: &str) {
        let _ = std::fs::write(self.home.join(file), text);
        if let Some(icon) = self.icon.as_mut().filter(|_| file == "good.txt") {
            icon.runs(text);
        }
    }
    fn is_there(&self, version: &str) -> bool {
        self.home.join("releases").join(version).is_dir()
    }
    fn start(&mut self, version: &str) {
        let folder = self.home.join("releases").join(version);
        let own = folder.join("phone-deck.exe");
        let mut command = Command::new(&own);
        command.arg("deck");
        if !own.exists() && folder.join("src").join("start.js").exists() {
            // A version from before 2.0 is a program for Node.js.
            command = Command::new(self.read("data\\node.txt"));
            command.arg("src\\start.js");
        }
        command.current_dir(&folder).env("DECK_DATA", self.home.join("data")).env("DECK_HOME", &self.home).env("DECK_ROOT", &folder).env("DECK_PORT", self.port.to_string()).env("DECK_VERSION", version);
        self.child = match command.creation_flags(CREATE_NO_WINDOW.0).spawn() {
            Ok(child) => {
                let _ = unsafe { AssignProcessToJobObject(self.job, HANDLE(child.as_raw_handle())) };
                Some(child)
            }
            Err(problem) => {
                log(format!("Version {version} can't start: {problem}"));
                None
            }
        };
    }
    fn stop(&mut self) {
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
    fn runs(&mut self) -> bool {
        self.child.as_mut().is_some_and(|child| matches!(child.try_wait(), Ok(None)))
    }
    fn answer(&self) -> String {
        version_on(self.port)
    }
    fn tell(&mut self, text: &str) {
        log(text);
        if let Some(icon) = &mut self.icon {
            icon.tell(text);
        }
    }
}

/// When the deck's program ends, also because this one does. What the deck itself has started goes on, such as a browser.
fn job() -> HANDLE {
    unsafe {
        let Ok(job) = CreateJobObjectW(None, PCWSTR::null()) else { return HANDLE::default() };
        let mut rules = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        rules.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
        let _ = SetInformationJobObject(job, JobObjectExtendedLimitInformation, &rules as *const _ as _, size_of_val(&rules) as u32);
        job
    }
}

// ---- The icon near the clock

const CLICKED: u32 = WM_APP;
static WISHES: Mutex<Vec<Wish>> = Mutex::new(vec![]);
static TASKBAR_IS_NEW: AtomicU32 = AtomicU32::new(0);
#[derive(Clone, Copy, PartialEq)]
enum Wish {
    Buttons = 1,
    Restart,
    Pause,
    Log,
    Close,
    Menu,
    Icon,
}

struct Icon {
    window: HWND,
    picture: HICON,
    version: String,
    /// Right after someone signs in, there may be no taskbar yet, or it is too busy to take the icon.
    shown: Cell<bool>,
}
fn copy<const MOST: usize>(text: &str) -> [u16; MOST] {
    let mut all = [0; MOST];
    for (to, from) in all.iter_mut().take(MOST - 1).zip(text.encode_utf16()) {
        *to = from;
    }
    all
}
impl Icon {
    fn new(window: HWND, home: &Path) -> Icon {
        let file = HSTRING::from(home.join("deck.ico").as_path());
        let picture = unsafe {
            let size = GetSystemMetrics(SM_CXSMICON);
            LoadImageW(None, &file, IMAGE_ICON, size, size, LR_LOADFROMFILE).map(|picture| HICON(picture.0)).or_else(|_| LoadIconW(None, IDI_APPLICATION)).unwrap_or_default()
        };
        let icon = Icon { window, picture, version: String::new(), shown: Cell::new(false) };
        icon.show();
        icon
    }
    /// A busy taskbar can say no although it took the icon. Then it can be changed, and is there.
    fn show(&self) {
        self.shown.set(self.say(NIM_ADD, |_| {}) || self.say(NIM_MODIFY, |_| {}));
    }
    fn name(&self) -> String {
        format!("Phone deck {}", self.version).trim_end().into()
    }
    fn say(&self, what: NOTIFY_ICON_MESSAGE, change: impl FnOnce(&mut NOTIFYICONDATAW)) -> bool {
        let mut data = NOTIFYICONDATAW { cbSize: size_of::<NOTIFYICONDATAW>() as u32, hWnd: self.window, uID: 1, uFlags: NIF_MESSAGE | NIF_ICON | NIF_TIP, uCallbackMessage: CLICKED, hIcon: self.picture, szTip: copy(&self.name()), ..Default::default() };
        change(&mut data);
        unsafe { Shell_NotifyIconW(what, &data) }.as_bool()
    }
    fn runs(&mut self, version: &str) {
        self.version = version.into();
        self.say(NIM_MODIFY, |_| {});
    }
    fn tell(&mut self, text: &str) {
        self.say(NIM_MODIFY, |data| {
            data.uFlags |= NIF_INFO;
            (data.szInfo, data.szInfoTitle, data.dwInfoFlags) = (copy(text), copy("Phone deck"), NIIF_INFO);
        });
    }
    fn menu(&self, paused: bool) -> Option<Wish> {
        unsafe {
            let menu = CreatePopupMenu().ok()?;
            let add = |flags, wish: usize, text: &str| { let _ = AppendMenuW(menu, flags, wish, PCWSTR(wide(text).as_ptr())); };
            add(MF_STRING | MF_GRAYED, 0, &self.name());
            add(MF_SEPARATOR, 0, "");
            add(MF_STRING, Wish::Buttons as usize, "Change the buttons");
            add(MF_STRING, Wish::Restart as usize, "Restart the deck");
            add(MF_STRING | if paused { MF_CHECKED } else { MF_UNCHECKED }, Wish::Pause as usize, "Pause the deck");
            add(MF_STRING, Wish::Log as usize, "Open the log");
            add(MF_SEPARATOR, 0, "");
            add(MF_STRING, Wish::Close as usize, "Close until the next sign-in");
            let _ = SetMenuDefaultItem(menu, Wish::Buttons as u32, 0);
            let mut mouse = POINT::default();
            let _ = GetCursorPos(&mut mouse);
            let _ = SetForegroundWindow(self.window); // or the menu would stay open
            let chosen = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_NONOTIFY, mouse.x, mouse.y, None, self.window, None).0 as usize;
            let _ = DestroyMenu(menu);
            [Wish::Buttons, Wish::Restart, Wish::Pause, Wish::Log, Wish::Close].into_iter().find(|wish| *wish as usize == chosen)
        }
    }
}
impl Drop for Icon {
    fn drop(&mut self) {
        self.say(NIM_DELETE, |_| {});
    }
}
unsafe extern "system" fn answer(window: HWND, message: u32, what: WPARAM, about: LPARAM) -> LRESULT {
    let wish = match (message, about.0 as u32) {
        (CLICKED, WM_LBUTTONUP) => Wish::Buttons,
        (CLICKED, WM_RBUTTONUP) => Wish::Menu,
        (WM_CLOSE, _) => Wish::Close,
        (WM_ENDSESSION, _) if what.0 != 0 => Wish::Close,
        (message, _) if message == TASKBAR_IS_NEW.load(SeqCst) => Wish::Icon,
        _ => return DefWindowProcW(window, message, what, about),
    };
    WISHES.hold().push(wish);
    LRESULT(0)
}

fn changed(file: &Path) -> Option<SystemTime> {
    std::fs::metadata(file).and_then(|about| about.modified()).ok()
}

pub fn run() -> ! {
    let own = std::env::current_exe().unwrap_or_default();
    let home = own.parent().unwrap_or(Path::new(".")).to_path_buf();
    let own_time = changed(&own);
    let port = std::env::var("DECK_PORT").ok().and_then(|port| port.parse().ok()).unwrap_or(8484);
    let quiet = std::env::var("DECK_QUIET").is_ok_and(|quiet| !quiet.is_empty()); // for a trial: nothing on the screen
    let _ = std::fs::create_dir_all(home.join("data"));
    log_to(Some(home.join("data").join("deck.log")));

    // Only one of them for each folder. A new one takes the place of the one before.
    let title = HSTRING::from(home.as_path());
    let class = w!("PhoneDeckStarter");
    let (window, changes) = unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        if let Ok(before) = FindWindowW(class, &title) {
            let _ = PostMessageW(Some(before), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
        let only = CreateMutexW(None, false, &HSTRING::from(format!("PhoneDeck-{}", &sha256(home.to_string_lossy().to_lowercase().as_bytes())[..16]))).unwrap_or_default();
        WaitForSingleObject(only, 15_000);
        TASKBAR_IS_NEW.store(RegisterWindowMessageW(w!("TaskbarCreated")), SeqCst);
        register(class, answer);
        let window = CreateWindowExW(WS_EX_TOOLWINDOW, class, &title, WS_POPUP, 0, 0, 0, 0, None, None, Some(program()), None).unwrap_or_default();
        (window, FindFirstChangeNotificationW(&HSTRING::from(home.as_path()), false, FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE).unwrap_or_default())
    };
    let icon = (!quiet).then(|| Icon::new(window, &home));
    let mut keeper = Keeper::new(Pc { home: home.clone(), port, job: job(), child: None, icon });
    loop {
        let mut message = MSG::default();
        while unsafe { PeekMessageW(&mut message, None, 0, 0, PM_REMOVE) }.as_bool() {
            unsafe { DispatchMessageW(&message) };
        }
        let wishes = std::mem::take(&mut *WISHES.hold());
        for mut wish in wishes {
            if wish == Wish::Menu {
                let Some(chosen) = keeper.around.icon.as_ref().and_then(|icon| icon.menu(keeper.paused)) else { continue };
                wish = chosen;
            }
            match wish {
                Wish::Buttons => change_buttons(port),
                Wish::Restart => keeper.restart(),
                Wish::Pause => keeper.pause(),
                Wish::Log => { open("notepad.exe", &format!("\"{}\"", home.join("data").join("deck.log").display()), None); }
                Wish::Icon => keeper.around.icon.iter().for_each(Icon::show),
                Wish::Close | Wish::Menu => {
                    keeper.around.stop();
                    drop(keeper.around.icon.take());
                    std::process::exit(0);
                }
            }
        }
        let time = changed(&own);
        if time.is_some() && time != own_time {
            // The startup app itself was updated. The new one waits until this one is gone.
            keeper.around.stop();
            drop(keeper.around.icon.take());
            let _ = Command::new(&own).current_dir(&home).spawn();
            std::process::exit(0);
        }
        let mut wait = keeper.check(now()).clamp(0, LATE) as u32;
        if let Some(icon) = keeper.around.icon.as_ref().filter(|icon| !icon.shown.get()) {
            icon.show();
            wait = wait.min(1000);
        }
        let handles: Vec<HANDLE> = [Some(changes), keeper.around.child.as_ref().map(|child| HANDLE(child.as_raw_handle()))].into_iter().flatten().collect();
        unsafe {
            if MsgWaitForMultipleObjects(Some(&handles), false, wait, QS_ALLINPUT) == WAIT_OBJECT_0 {
                std::thread::sleep(std::time::Duration::from_millis(20)); // until all of it is written
                let _ = FindNextChangeNotification(changes);
            }
        }
    }
}

/// The app to choose what each button does: a page of the deck, in a window of its own.
fn change_buttons(port: u16) {
    let page = format!("http://localhost:{}/", port + 2);
    if !open("msedge.exe", &format!("--app={page}"), None) {
        open(&page, "", None);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[derive(Default)]
    struct Fake {
        files: HashMap<String, String>,
        broken: Vec<&'static str>, // versions that stop at once
        silent: Vec<&'static str>, // versions that run but don't answer
        runs: Option<String>,
        did: Vec<String>,
    }
    impl Around for Fake {
        fn read(&self, file: &str) -> String {
            self.files.get(file).cloned().unwrap_or_default()
        }
        fn write(&mut self, file: &str, text: &str) {
            self.files.insert(file.into(), text.into());
        }
        fn is_there(&self, _: &str) -> bool {
            true
        }
        fn start(&mut self, version: &str) {
            self.did.push(version.into());
            self.runs = (!self.broken.contains(&version)).then(|| version.into());
        }
        fn stop(&mut self) {
            self.runs = None;
        }
        fn runs(&mut self) -> bool {
            self.runs.is_some()
        }
        fn answer(&self) -> String {
            self.runs.clone().filter(|version| !self.silent.contains(&version.as_str())).unwrap_or_default()
        }
        fn tell(&mut self, _: &str) {
            self.did.push("says so".into());
        }
    }
    fn keeper(current: &str) -> Keeper<Fake> {
        let mut keeper = Keeper::new(Fake { broken: vec!["broken"], silent: vec!["silent"], ..Default::default() });
        keeper.around.write("current.txt", current);
        keeper
    }
    /// Lets this much time pass, and looks as often as it wants to.
    fn pass(keeper: &mut Keeper<Fake>, now: &mut i64, time: i64) -> String {
        let end = *now + time;
        loop {
            let next = *now + keeper.check(*now).max(1);
            if next > end {
                *now = end;
                return std::mem::take(&mut keeper.around.did).join(", ");
            }
            *now = next;
        }
    }

    #[test]
    fn it_starts_the_deck_takes_a_new_release_and_starts_it_again_after_a_crash() {
        let (mut keeper, mut now) = (keeper("one"), 0);
        assert_eq!(pass(&mut keeper, &mut now, 1000), "one");
        assert_eq!(keeper.around.read("good.txt"), "one");
        keeper.around.write("current.txt", "two");
        assert_eq!(pass(&mut keeper, &mut now, 20_000), "two");
        keeper.around.runs = None; // it broke off
        assert_eq!(pass(&mut keeper, &mut now, 1000), "two");
        keeper.pause();
        assert!(keeper.around.runs.is_none());
        assert_eq!(pass(&mut keeper, &mut now, 200_000), "");
        keeper.pause();
        assert_eq!(pass(&mut keeper, &mut now, 1000), "two");
        assert_eq!(keeper.around.read("good.txt"), "two");
    }

    #[test]
    fn it_goes_back_to_the_last_good_version_when_a_release_does_not_start() {
        for (bad, tries) in [("broken", "broken, broken, broken, says so, one"), ("silent", "silent, says so, one")] {
            let (mut keeper, mut now) = (keeper("one"), 0);
            pass(&mut keeper, &mut now, 1000);
            keeper.around.write("current.txt", bad);
            assert_eq!(pass(&mut keeper, &mut now, 20_000), tries);
            assert_eq!((keeper.around.read("current.txt").as_str(), keeper.around.runs.as_deref()), ("one", Some("one")));
            keeper.around.write("current.txt", "three");
            assert_eq!(pass(&mut keeper, &mut now, 1000), "three");
        }
    }

    #[test]
    fn without_a_good_version_it_tries_again_and_waits_for_a_release() {
        let (mut keeper, mut now) = (keeper("broken"), 0);
        assert_eq!(pass(&mut keeper, &mut now, 30_000), "broken, broken, broken, says so");
        assert_eq!(pass(&mut keeper, &mut now, 60_000), "broken, broken, broken", "it says so only once");
        keeper.around.write("current.txt", "two");
        keeper.check(now);
        assert_eq!(keeper.around.runs.as_deref(), Some("two"));

        // Such as while Windows shuts down, and then doesn't: the same version starts again later.
        keeper.around.write("good.txt", "two");
        keeper.around.broken.push("two");
        keeper.around.runs = None;
        pass(&mut keeper, &mut now, 30_000);
        assert!(keeper.around.runs.is_none());
        keeper.around.broken.clear();
        pass(&mut keeper, &mut now, 70_000);
        assert_eq!(keeper.around.runs.as_deref(), Some("two"));
    }
}
