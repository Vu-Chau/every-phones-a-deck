// The deck itself: starts all of its parts and ties them together.
use crate::actions::{self, standard, Buttons, ACTIONS};
use crate::audio;
use crate::board::{self, watch};
use crate::config::config;
use crate::layout::Layout;
use crate::pairing::Pairing;
use crate::phone;
use crate::pictures::Pictures;
use crate::programs::{may_matter, states};
use crate::server::Deck;
use crate::setup_server::Setup;
use crate::util::{log, log_to, spawn, Locked};
use crate::wifi::{Around, Search};
use crate::{ui, unikey};
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use windows::core::HSTRING;
use windows::Win32::Storage::FileSystem::{FindFirstChangeNotificationW, FindNextChangeNotification, FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE};
use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};
use windows::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};

fn stop(problem: &str) -> ! {
    log(problem);
    std::process::exit(1);
}

/// A preview is only for looking at the page on this PC, next to a deck that is already running.
pub fn run(preview: bool) -> ! {
    let config = config();
    log_to(std::env::var_os("DECK_DATA").map(|_| config.kept("deck.log")));
    std::panic::set_hook(Box::new(|problem| log(format!("A part broke off: {problem}"))));
    let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
    let port = if preview { 8485 } else { config.port };
    let setup_port = port + 2; // the startup app opens this one

    let pairing = Arc::new(Pairing::new(config.secret("paired.json")).unwrap_or_else(|problem| stop(&problem)));
    let layout = Arc::new(Layout::new(config.kept("layout.json"), ACTIONS.iter().map(|one| one.id).collect(), &standard()));
    let pictures = Pictures(config.kept("pictures"));
    if layout.restored {
        pictures.tidy(&layout.all().1.iter().map(|one| (**one).clone()).collect::<Vec<_>>());
    }
    let public = config.root.join("public");
    let deck = Deck::new(&config.version, &ACTIONS, layout.clone(), pairing.clone(), public.clone(), pictures.0.clone());
    let buttons = Buttons::new(layout.clone(), deck.clone());
    if let Err(problem) = deck.listen(port, buttons.clone()) {
        stop(&if problem.kind() == std::io::ErrorKind::AddrInUse { "Another deck is already running.".into() } else { format!("Stopped: {problem}") });
    }
    log(format!("The deck ({}) is running on http://localhost:{port}", config.version));

    watch_pc(&layout, &buttons);
    buttons.start();
    let shows = deck.clone();
    layout.follow(move || shows.layout_changed());
    // Another colour for the volume bar shows on the PC's screen right away.
    let (bar, changed, shows) = (Mutex::new(layout.get()), layout.clone(), buttons.clone());
    layout.follow(move || {
        let now = changed.get();
        let before = std::mem::replace(&mut *bar.hold(), now.clone());
        if now.id == before.id && now.bar_colour != before.bar_colour {
            shows.show_volume();
        }
    });
    // The phone's screen follows the PC's. When the phone isn't connected yet, it wakes as soon as it is.
    let wakes = Arc::new(AtomicBool::new(false));
    let (wants, shows) = (wakes.clone(), deck.clone());
    watch("screen", move |now| {
        shows.pc_screen(now != "off");
        wants.store(now == "on", SeqCst);
        wake(&wants);
    });

    let open_page = { let (pairing, deck) = (pairing.clone(), deck.clone()); move |serial: String| {
        let (pairing, deck) = (pairing.clone(), deck.clone());
        spawn("page", move || {
            if let Err(problem) = phone::open_page(&serial, port, || pairing.new_code(), |only_in_app| deck.phone_is_watching(only_in_app)) {
                log(format!("Could not reach the page on the phone: {problem}"));
            }
        });
    } };
    let opens = open_page.clone();
    let setup = Setup {
        version: config.version.clone(), actions: &ACTIONS, layout: layout.clone(), deck: deck.clone(), weather: buttons.weather.clone(), public: public.clone(), setup: config.root.join("setup"), pictures,
        open_phone: Box::new(move || actions::phone().map(&opens).is_some()),
    };
    if let Err(problem) = setup.listen(setup_port) {
        log(format!("The app to change the buttons did not start: {problem}"));
    }

    if preview {
        log(format!("Open this once to look at the page: http://localhost:{port}/pair?code={}\nChange the buttons: http://localhost:{setup_port}", pairing.new_code()));
        follow_changes(&public, &deck);
        loop {
            std::thread::park(); // the phone belongs to the running deck
        }
    }
    let around = Wireless(deck.clone());
    spawn("wifi", move || Search::new(config.secret("wifi.json"), around).follow());
    phone::watch_phones(move |serial| {
        actions::phone_is(serial);
        if let Some(serial) = serial {
            wake(&wakes);
            open_page(serial.into());
        }
    })
}

fn wake(wants: &Arc<AtomicBool>) {
    let Some(serial) = actions::phone().filter(|_| wants.swap(false, SeqCst)) else { return };
    let wants = wants.clone();
    spawn("wake", move || if phone::wake(&serial).is_err() { wants.store(true, SeqCst) });
}

struct Wireless(Arc<Deck>);
impl Around for Wireless {
    fn ask(&self, question: &str) -> Result<String, String> {
        phone::ask_tool(question)
    }
    fn page_is_open(&self) -> bool {
        self.0.phone_is_watching(false)
    }
    fn works(&self, serial: &str) -> bool {
        phone::works(serial)
    }
    fn on_cable(&self, serial: &str) -> bool {
        actions::phone().as_deref() == Some(serial)
    }
    fn restart(&self, serial: &str) -> bool {
        phone::restart_wireless(serial)
    }
}

/// Everything that looks at the PC and writes it on the board.
fn watch_pc(layout: &Arc<Layout>, buttons: &Arc<Buttons>) {
    static OPEN: Mutex<Option<HashSet<isize>>> = Mutex::new(None); // the windows of the programs
    let (send, changes) = channel();
    let screen = buttons.screen.clone();
    ui::start(move |off| screen.reports(off), move |(window, comes)| {
        let matters = if comes { may_matter(window) } else { OPEN.hold().as_ref().is_some_and(|open| open.contains(&(window.0 as isize))) };
        if matters {
            let _ = send.send(());
        }
    });
    spawn("programs", move || watch_programs(&changes, |open| *OPEN.hold() = Some(open)));

    audio::follow(config().microphones.iter().map(|one| one.part.clone()).collect(), |sound| {
        for (what, now) in [("mics", &sound.mics), ("default", &sound.default), ("volume", &sound.level), ("speakers", &sound.speakers)] {
            board::changed(what, now);
        }
    });

    // UniKey is the only one that doesn't say when it changes. So this looks, but only while its button is on the phone.
    let (send, changes) = channel();
    let (shown, now) = (Arc::new(AtomicBool::new(false)), layout.clone());
    let wanted = shown.clone();
    spawn("unikey", move || loop {
        let soon = if !wanted.load(SeqCst) {
            Duration::from_secs(3600)
        } else {
            let state = unikey::state();
            board::changed("unikey", state);
            Duration::from_millis(if state == "closed" { 1000 } else { 250 })
        };
        let _ = changes.recv_timeout(soon);
    });
    layout.follow(move || {
        shown.store(now.get().shows("unikey"), SeqCst);
        let _ = send.send(());
    });
}

// A program's window often gets its name a moment after it appears. So after each change it looks again twice. And now
// and then it looks anyway, for what Windows doesn't say, such as another name.
fn watch_programs(changes: &Receiver<()>, known: impl Fn(HashSet<isize>)) {
    const AGAIN: [u64; 3] = [1500, 400, 20]; // milliseconds, the last one first
    let mut left = AGAIN.len();
    loop {
        let all = states();
        known(all.iter().filter_map(|(_, _, window)| *window).collect());
        for (id, state, _) in all {
            board::changed(id, state);
        }
        let wait = if left > 0 { Duration::from_millis(AGAIN[left - 1]) } else { Duration::from_secs(15) };
        left = left.saturating_sub(1);
        if changes.recv_timeout(wait).is_ok() {
            left = AGAIN.len();
            std::thread::sleep(Duration::from_millis(5));
            while changes.try_recv().is_ok() {}
        }
    }
}

/// Only the preview follows changes while someone works on the page. The phone gets finished versions.
fn follow_changes(folder: &std::path::Path, deck: &Arc<Deck>) {
    let (folder, deck) = (HSTRING::from(folder), deck.clone());
    spawn("changes", move || unsafe {
        let Ok(changes) = FindFirstChangeNotificationW(&folder, true, FILE_NOTIFY_CHANGE_LAST_WRITE | FILE_NOTIFY_CHANGE_FILE_NAME) else { return };
        loop {
            WaitForSingleObject(changes, INFINITE);
            std::thread::sleep(Duration::from_millis(150));
            let _ = FindNextChangeNotification(changes);
            deck.reload_pages();
        }
    });
}
