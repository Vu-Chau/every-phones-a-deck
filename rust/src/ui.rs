// The part of the deck that owns its windows, and that hears from Windows when something happens: that the
// screen goes off, or that a program opens or closes. It sleeps until then.
use crate::util::{spawn, Locked};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicIsize, Ordering::SeqCst};
use std::sync::mpsc::channel;
use std::sync::Mutex;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HANDLE, HINSTANCE, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTOPRIMARY};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Power::{RegisterPowerSettingNotification, POWERBROADCAST_SETTING};
use windows::Win32::System::SystemServices::GUID_CONSOLE_DISPLAY_STATE;
use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::WindowsAndMessaging::*;

type Work = Box<dyn FnOnce() + Send>;
static TODO: Mutex<VecDeque<Work>> = Mutex::new(VecDeque::new());
static WINDOW: AtomicIsize = AtomicIsize::new(0);
const WORK: u32 = WM_APP;
pub const SCREEN_IS: WPARAM = WPARAM(PBT_POWERSETTINGCHANGE as usize);

pub type Answer = unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT;

pub fn program() -> HINSTANCE {
    unsafe { GetModuleHandleW(None) }.unwrap_or_default().into()
}
/// A kind of window with its own way to answer.
pub fn register(name: PCWSTR, answer: Answer) {
    let class = WNDCLASSEXW { cbSize: size_of::<WNDCLASSEXW>() as u32, lpfnWndProc: Some(answer), hInstance: program(), lpszClassName: name, hCursor: unsafe { LoadCursorW(None, IDC_ARROW) }.unwrap_or_default(), ..Default::default() };
    unsafe { RegisterClassExW(&class) };
}
/// A window that nobody sees. Windows tells it about the screen.
pub fn listener(name: PCWSTR, answer: Answer) -> HWND {
    register(name, answer);
    unsafe {
        let window = CreateWindowExW(WS_EX_TOOLWINDOW, name, w!("Phone deck"), WS_POPUP, 0, 0, 0, 0, None, None, Some(program()), None).unwrap_or_default();
        let _ = RegisterPowerSettingNotification(HANDLE(window.0), &GUID_CONSOLE_DISPLAY_STATE, DEVICE_NOTIFY_WINDOW_HANDLE);
        window
    }
}
/// Whether the screen is off, from what Windows says about it: 0 = off, 1 = on, 2 = dimmed.
pub unsafe fn says_off(about: LPARAM) -> bool {
    (*(about.0 as *const POWERBROADCAST_SETTING)).Data[0] == 0
}
/// Works until the part is told to stop.
pub fn listen() {
    let mut message = MSG::default();
    unsafe {
        while GetMessageW(&mut message, None, 0, 0).0 > 0 {
            let _ = TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
}

/// Runs something in the part that owns the windows.
pub fn on_ui(work: impl FnOnce() + Send + 'static) {
    TODO.hold().push_back(Box::new(work));
    let window = HWND(WINDOW.load(SeqCst) as _);
    let _ = unsafe { PostMessageW(Some(window), WORK, WPARAM(0), LPARAM(0)) };
}

unsafe extern "system" fn answer(window: HWND, message: u32, what: WPARAM, about: LPARAM) -> LRESULT {
    match message {
        WORK => {
            let work = TODO.hold().pop_front();
            if let Some(work) = work {
                work();
            }
            LRESULT(0)
        }
        WM_POWERBROADCAST if what == SCREEN_IS => {
            SCREEN.hold().iter().for_each(|tell| tell(says_off(about)));
            LRESULT(1)
        }
        _ => DefWindowProcW(window, message, what, about),
    }
}

type Tell<T> = Option<Box<dyn Fn(T) + Send>>;
static SCREEN: Mutex<Tell<bool>> = Mutex::new(None);
static WINDOWS: Mutex<Tell<(HWND, bool)>> = Mutex::new(None);

unsafe extern "system" fn happened(_: HWINEVENTHOOK, event: u32, window: HWND, object: i32, child: i32, _: u32, _: u32) {
    if object != OBJID_WINDOW.0 || child != 0 || window.is_invalid() {
        return;
    }
    let comes = event == EVENT_OBJECT_SHOW || event == EVENT_OBJECT_UNCLOAKED;
    if comes && GetAncestor(window, GA_ROOT) != window {
        return; // only a part of a window
    }
    WINDOWS.hold().iter().for_each(|tell| tell((window, comes)));
}

/// Starts it. `screen` hears whether the screen is off, and `windows` each window that comes (true) or goes.
pub fn start(screen: impl Fn(bool) + Send + 'static, windows: impl Fn((HWND, bool)) + Send + 'static) {
    *SCREEN.hold() = Some(Box::new(screen));
    *WINDOWS.hold() = Some(Box::new(windows));
    let (send, ready) = channel();
    spawn("windows", move || {
        let window = listener(w!("PhoneDeck"), answer);
        WINDOW.store(window.0 as isize, SeqCst);
        for (first, last) in [(EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE), (EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED)] {
            unsafe { SetWinEventHook(first, last, None, Some(happened), 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS) };
        }
        let _ = send.send(());
        listen();
    });
    let _ = ready.recv();
}

/// The space for windows on the main screen, and how much larger than usual everything is there.
pub fn main_screen() -> (RECT, f32) {
    unsafe {
        let screen = MonitorFromPoint(Default::default(), MONITOR_DEFAULTTOPRIMARY);
        let mut about = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(screen, &mut about);
        let (mut x, mut y) = (96, 96);
        let _ = GetDpiForMonitor(screen, MDT_EFFECTIVE_DPI, &mut x, &mut y);
        (about.rcWork, x as f32 / 96.0)
    }
}
/// A colour as people write it, 0xRRGGBB, the way Windows wants it.
pub fn colour(rgb: u32) -> COLORREF {
    COLORREF((rgb & 0xff) << 16 | rgb & 0xff00 | rgb >> 16)
}
pub fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}
