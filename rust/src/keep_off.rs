// Turns the PC's screen off and keeps it off, until the deck ends this or someone presses Esc.
// Windows has no setting for that, so it takes two things:
// - Each time Windows turns the screen on, it goes off again right away. Windows does that for the mouse and the
//   keyboard even when nothing of them gets through. Most screens need longer than that to light up.
// - Nothing from the mouse and the keyboard gets through, so nobody types or clicks by accident. What programs send
//   still works, such as the deck's own media keys.
// It looks at a key only to see whether it is Esc, and keeps or writes down nothing about it.
// It never leaves someone without a mouse and a keyboard: it belongs to the deck, so Windows ends it with the deck. And
// it stops when the screen stays on for three seconds, and when the PC sleeps.
use crate::screen::{turn_off, turn_on};
use crate::ui::{listener, program, says_off, SCREEN_IS};
use crate::util::spawn;
use std::cell::RefCell;
use std::collections::HashSet;
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::StationsAndDesktops::{CloseDesktop, OpenInputDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_READOBJECTS};
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, VK_ESCAPE};
use windows::Win32::UI::WindowsAndMessaging::*;

const STOP: u32 = WM_APP;
const LIT_TOO_LONG: Duration = Duration::from_secs(3);

struct Keeper {
    window: HWND,
    off: bool,
    lit_since: Instant,
    hooks: Vec<HHOOK>,
    taken: HashSet<u32>, // the keys and buttons that went down while nothing gets through
}
thread_local! { static KEEPER: RefCell<Option<Keeper>> = const { RefCell::new(None) }; }

/// Gives back what stops it. `on_end` is called at its end in any case.
pub fn keep_off(on_end: Box<dyn FnOnce() + Send>) -> Box<dyn FnOnce() + Send> {
    let (send, window) = channel();
    spawn("keep-off", move || {
        let window = listener(w!("PhoneDeckKeepsOff"), answer);
        KEEPER.set(Some(Keeper { window, off: false, lit_since: Instant::now(), hooks: vec![], taken: HashSet::new() }));
        let _ = send.send(window.0 as isize);
        unsafe {
            // Windows doesn't show our hooks the keys for a program that runs as administrator. This way, Esc works there
            // too.
            let _ = RegisterHotKey(Some(window), 1, HOT_KEY_MODIFIERS(0), VK_ESCAPE.0 as u32);
            take_input();
            turn_off();
            SetTimer(Some(window), 1, 250, None);
            crate::ui::listen();
            let _ = UnregisterHotKey(Some(window), 1);
        }
        give_input_back();
        let _ = unsafe { DestroyWindow(window) };
        KEEPER.set(None);
        on_end();
    });
    let window = window.recv().unwrap_or_default();
    Box::new(move || { let _ = unsafe { PostMessageW(Some(HWND(window as _)), STOP, WPARAM(0), LPARAM(0)) }; })
}

/// Also called again later, because Windows drops a hook that was too slow once.
fn take_input() {
    let new: Vec<HHOOK> = [WH_KEYBOARD_LL, WH_MOUSE_LL].into_iter().filter_map(|kind| unsafe { SetWindowsHookExW(kind, Some(take), Some(program()), 0) }.ok()).collect();
    let old = KEEPER.with_borrow_mut(|keeper| keeper.as_mut().map(|keeper| std::mem::replace(&mut keeper.hooks, new)));
    for hook in old.into_iter().flatten() {
        let _ = unsafe { UnhookWindowsHookEx(hook) };
    }
}
fn give_input_back() {
    let old = KEEPER.with_borrow_mut(|keeper| keeper.as_mut().map(|keeper| std::mem::take(&mut keeper.hooks)));
    for hook in old.into_iter().flatten() {
        let _ = unsafe { UnhookWindowsHookEx(hook) };
    }
}

/// On the lock screen, and when Windows asks for permission, no other program sees the keys. So Esc would do nothing
/// there, and the mouse and the keyboard have to turn the screen on as usual.
fn is_locked() -> bool {
    unsafe {
        match OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_READOBJECTS) {
            Ok(desktop) => {
                let mut name = [0u16; 64];
                let right = GetUserObjectName(desktop, &mut name);
                let _ = CloseDesktop(desktop);
                !right
            }
            Err(_) => true,
        }
    }
}
// The usual desktop is called "Default", and the lock screen has one of its own.
#[allow(non_snake_case)]
unsafe fn GetUserObjectName(desktop: windows::Win32::System::StationsAndDesktops::HDESK, name: &mut [u16]) -> bool {
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::StationsAndDesktops::{GetUserObjectInformationW, UOI_NAME};
    let right = GetUserObjectInformationW(HANDLE(desktop.0), UOI_NAME, Some(name.as_mut_ptr() as _), size_of_val(name) as u32, None);
    right.is_ok() && String::from_utf16_lossy(name).starts_with("Default\0")
}

unsafe extern "system" fn answer(window: HWND, message: u32, what: WPARAM, about: LPARAM) -> LRESULT {
    let with = |work: &mut dyn FnMut(&mut Keeper)| KEEPER.with_borrow_mut(|keeper| keeper.iter_mut().for_each(|keeper| work(keeper)));
    match message {
        WM_POWERBROADCAST if what == SCREEN_IS => {
            let off = says_off(about);
            let mut lit = false;
            with(&mut |keeper| {
                lit = keeper.off && !off; // Windows first says how it was before
                keeper.off = off;
                if lit {
                    keeper.lit_since = Instant::now();
                }
            });
            if lit {
                if is_locked() {
                    PostQuitMessage(0);
                } else {
                    take_input();
                    turn_off();
                }
            }
            LRESULT(1)
        }
        WM_POWERBROADCAST if [PBT_APMSUSPEND, PBT_APMRESUMESUSPEND, PBT_APMRESUMEAUTOMATIC].contains(&(what.0 as u32)) => {
            PostQuitMessage(0);
            LRESULT(1)
        }
        WM_TIMER => {
            with(&mut |keeper| if !keeper.off && keeper.lit_since.elapsed() > LIT_TOO_LONG { PostQuitMessage(0) });
            LRESULT(0)
        }
        WM_HOTKEY => {
            give_input_back();
            turn_on();
            PostQuitMessage(0);
            LRESULT(0)
        }
        STOP => {
            PostQuitMessage(0);
            LRESULT(0)
        }
        _ => DefWindowProcW(window, message, what, about),
    }
}

/// What to do with a key or a button of the mouse. One that was already down may come up, or it would seem stuck.
#[derive(Debug, PartialEq)]
enum Do {
    Pass,
    Stop,
    TurnOn,
}
fn decide(taken: &mut HashSet<u32>, message: u32, which: u32) -> Do {
    match message {
        WM_KEYDOWN | WM_SYSKEYDOWN | WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN | WM_XBUTTONDOWN => {
            taken.insert(which);
            Do::Stop
        }
        WM_KEYUP | WM_SYSKEYUP | WM_LBUTTONUP | WM_RBUTTONUP | WM_MBUTTONUP | WM_XBUTTONUP if !taken.remove(&which) => Do::Pass,
        WM_KEYUP | WM_SYSKEYUP if which == VK_ESCAPE.0 as u32 => Do::TurnOn,
        _ => Do::Stop,
    }
}
unsafe extern "system" fn take(code: i32, what: WPARAM, about: LPARAM) -> LRESULT {
    let message = what.0 as u32;
    let pass = || CallNextHookEx(None, code, what, about);
    let (sent, which) = if message < WM_MOUSEFIRST {
        let key = &*(about.0 as *const KBDLLHOOKSTRUCT);
        (key.flags.contains(LLKHF_INJECTED), key.vkCode)
    } else {
        let mouse = &*(about.0 as *const MSLLHOOKSTRUCT);
        (mouse.flags & LLMHF_INJECTED != 0, 1000 + message.saturating_sub(WM_LBUTTONDOWN) / 3) // the same for down and up
    };
    if code < 0 || sent {
        return pass(); // by a program
    }
    let (does, window) = KEEPER.with(|keeper| match keeper.try_borrow_mut() {
        Ok(mut keeper) => keeper.as_mut().map_or((Do::Pass, HWND::default()), |keeper| (decide(&mut keeper.taken, message, which), keeper.window)),
        Err(_) => (Do::Stop, HWND::default()),
    });
    match does {
        Do::Pass => return pass(),
        Do::Stop => {}
        Do::TurnOn => { let _ = PostMessageW(Some(window), WM_HOTKEY, WPARAM(1), LPARAM(0)); }
    }
    LRESULT(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_gets_through_but_esc_turns_it_on() {
        let mut taken = HashSet::new();
        let mut key = |message, which| decide(&mut taken, message, which);
        assert_eq!(key(WM_KEYUP, 65), Do::Pass, "it was down before");
        assert_eq!(key(WM_KEYDOWN, 65), Do::Stop);
        assert_eq!(key(WM_KEYUP, 65), Do::Stop);
        assert_eq!(key(WM_KEYUP, 65), Do::Pass);
        assert_eq!(key(WM_MOUSEMOVE, 1000), Do::Stop);
        assert_eq!(key(WM_LBUTTONDOWN, 1000), Do::Stop);
        assert_eq!(key(WM_LBUTTONUP, 1000), Do::Stop);
        assert_eq!(key(WM_KEYDOWN, 27), Do::Stop);
        assert_eq!(key(WM_KEYUP, 27), Do::TurnOn);
    }
}
