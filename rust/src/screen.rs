// The PC's screen. Normally Windows turns it on for every key and every move of the mouse. Someone can choose that it
// `stays` off then. The keeper does that, see keep_off.rs. It ends by itself when someone presses Esc.
use crate::server::Says;
use crate::util::Locked;
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;
use windows::core::w;
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_MOVE, MOUSEINPUT};
use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, PostMessageW, SendMessageTimeoutW, SC_MONITORPOWER, SMTO_ABORTIFHUNG, WM_SYSCOMMAND};

const WAITS: Duration = Duration::from_secs(5);

pub fn turn_off() {
    let _ = unsafe { FindWindowW(w!("Progman"), None).and_then(|window| PostMessageW(Some(window), WM_SYSCOMMAND, WPARAM(SC_MONITORPOWER as usize), LPARAM(2))) };
}
pub fn turn_on() {
    unsafe {
        if let Ok(window) = FindWindowW(w!("Progman"), None) {
            SendMessageTimeoutW(window, WM_SYSCOMMAND, WPARAM(SC_MONITORPOWER as usize), LPARAM(-1), SMTO_ABORTIFHUNG, 1000, None);
        }
        // Some screens only wake when something moves.
        let by = |x| INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: x, dwFlags: MOUSEEVENTF_MOVE, ..Default::default() } } };
        SendInput(&[by(1)], size_of::<INPUT>() as i32);
        SendInput(&[by(-1)], size_of::<INPUT>() as i32);
    }
}

type Ends = Box<dyn FnOnce() + Send>;
/// What really happens. The tests have another one.
pub trait Real: Send + Sync {
    fn turn(&self, on: bool);
    /// Turns it off and keeps it off. Gives back what stops that, and calls the function at its end.
    fn keep_off(&self, on_end: Ends) -> Ends;
    /// Hears each time the screen goes "on" or "off".
    fn changed(&self, state: &'static str);
}

#[derive(Default)]
struct State {
    real: Option<bool>, // whether it is off, as Windows says it
    said: Option<bool>,
    keeper: Option<Keeper>,
    keepers: u64,
}
struct Keeper {
    number: u64,
    dark: bool,
    stop: Option<Ends>,
}
impl State {
    /// While it is kept off, Windows may turn it on for a moment. That is nothing for the button or the phone.
    fn off(&self) -> Option<bool> {
        if self.keeper.as_ref().is_some_and(|keeper| keeper.dark) { Some(true) } else { self.real }
    }
}

pub struct Screen {
    state: Mutex<State>,
    bell: Condvar,
    telling: Mutex<()>,
    real: Box<dyn Real>,
    waits: Duration,
}
impl Screen {
    pub fn new(real: Box<dyn Real>) -> Arc<Screen> {
        Screen::with(real, WAITS)
    }
    fn with(real: Box<dyn Real>, waits: Duration) -> Arc<Screen> {
        Arc::new(Screen { state: Mutex::default(), bell: Condvar::new(), telling: Mutex::new(()), real, waits })
    }
    fn look(&self) {
        let _one_at_a_time = self.telling.hold();
        let now = {
            let mut state = self.state.hold();
            let now = state.off();
            if now == state.said {
                return;
            }
            state.said = now;
            now
        };
        self.bell.notify_all();
        if let Some(off) = now {
            self.real.changed(if off { "off" } else { "on" });
        }
    }
    /// Windows says whether the screen is off.
    pub fn reports(&self, off: bool) {
        {
            let mut state = self.state.hold();
            state.real = Some(off);
            if let Some(keeper) = state.keeper.as_mut().filter(|_| off) {
                keeper.dark = true;
            }
        }
        self.look();
    }
    fn stop(&self) {
        let keeper = self.state.hold().keeper.take();
        if let Some(stop) = keeper.and_then(|keeper| keeper.stop) {
            stop();
        }
    }
    fn keep(self: &Arc<Screen>) {
        let number = {
            let mut state = self.state.hold();
            state.keepers += 1;
            state.keeper = Some(Keeper { number: state.keepers, dark: false, stop: None });
            state.keepers
        };
        let me = self.clone();
        let stop = self.real.keep_off(Box::new(move || {
            {
                let mut state = me.state.hold();
                if state.keeper.as_ref().is_none_or(|keeper| keeper.number != number) {
                    return;
                }
                state.keeper = None;
            }
            me.look();
        }));
        if let Some(keeper) = self.state.hold().keeper.as_mut().filter(|keeper| keeper.number == number) {
            keeper.stop = Some(stop);
        }
    }
    /// `stays` is for a screen that only the deck and Esc may turn on again. It comes back when the screen is really
    /// like that.
    pub fn toggle(self: &Arc<Screen>, stays: bool) -> Says {
        let wanted = self.state.hold().off() != Some(true); // off
        self.stop();
        if wanted && stays {
            self.keep();
        } else {
            self.real.turn(!wanted);
        }
        self.look();
        let state = self.state.hold();
        let (state, late) = self.bell.wait_timeout_while(state, self.waits, |state| state.off() != Some(wanted)).unwrap_or_else(|broken| broken.into_inner());
        drop(state);
        drop(self.telling.hold()); // until everyone has heard it
        if late.timed_out() {
            self.stop(); // or the mouse and the keyboard would do nothing
            return Err(format!("the screen didn't go {}", if wanted { "off" } else { "on" }));
        }
        Ok("".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::util::spawn;
    use std::sync::atomic::{AtomicBool, Ordering::SeqCst};

    #[derive(Default)]
    struct Fake {
        did: Mutex<Vec<String>>,
        end: Mutex<Option<Ends>>,
        broken: AtomicBool,
        screen: Mutex<Option<Arc<Screen>>>,
    }
    struct Pc(Arc<Fake>);
    impl Pc {
        // Windows says it a moment later.
        fn says(&self, off: bool) {
            if self.0.broken.load(SeqCst) {
                return;
            }
            let screen = self.0.screen.hold().clone().unwrap();
            spawn("test", move || {
                std::thread::sleep(Duration::from_millis(10));
                screen.reports(off);
            });
        }
        fn did(&self, what: &str) {
            self.0.did.hold().push(what.into());
        }
    }
    impl Real for Pc {
        fn turn(&self, on: bool) {
            self.did(if on { "turned on" } else { "turned off" });
            self.says(!on);
        }
        fn keep_off(&self, on_end: Ends) -> Ends {
            self.did("keeps off");
            *self.0.end.hold() = Some(on_end);
            self.says(true);
            let fake = self.0.clone();
            Box::new(move || fake.did.hold().push("stopped".into()))
        }
        fn changed(&self, state: &'static str) {
            self.did(state);
        }
    }
    fn screen() -> (Arc<Fake>, Arc<Screen>) {
        let fake = Arc::new(Fake::default());
        let screen = Screen::with(Box::new(Pc(fake.clone())), Duration::from_millis(200));
        *fake.screen.hold() = Some(screen.clone());
        screen.reports(false);
        (fake, screen)
    }
    fn did(fake: &Fake) -> String {
        std::mem::take(&mut *fake.did.hold()).join(", ")
    }

    #[test]
    fn a_tap_turns_it_off_and_on() {
        let (fake, screen) = screen();
        assert!(screen.toggle(false).is_ok() && screen.toggle(false).is_ok());
        assert_eq!(did(&fake), "on, turned off, off, turned on, on");
    }

    #[test]
    fn it_can_stay_off_until_a_tap_or_esc() {
        let (fake, screen) = screen();
        screen.toggle(true).unwrap();
        screen.reports(false); // the mouse moved, and Windows turned it on for a moment
        screen.reports(true);
        assert_eq!(did(&fake), "on, keeps off, off");
        screen.toggle(true).unwrap();
        assert_eq!(did(&fake), "stopped, turned on, on");

        screen.toggle(true).unwrap();
        did(&fake);
        screen.reports(false);
        let esc = fake.end.hold().take().unwrap();
        esc();
        assert_eq!(did(&fake), "on");
    }

    #[test]
    fn the_mouse_and_the_keyboard_work_again_when_it_fails() {
        let (fake, screen) = screen();
        fake.broken.store(true, SeqCst);
        assert!(screen.toggle(true).is_err());
        assert_eq!(did(&fake), "on, keeps off, stopped");
    }
}
