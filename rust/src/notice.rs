// What the deck says on the PC's screen: a small note at the mouse, and a notice in the corner before the PC
// shuts down or restarts, with a button to stop that. Neither takes the keyboard away from the window in front.
use crate::ui::{colour, main_screen, on_ui, program, register, wide};
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicU64, Ordering::SeqCst};
use std::time::{Duration, Instant};
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::ApplicationInstallationAndServicing::{ActivateActCtx, CreateActCtxW, ACTCTXW};
use windows::Win32::UI::Controls::{InitCommonControlsEx, ICC_TAB_CLASSES, INITCOMMONCONTROLSEX, TOOLTIPS_CLASSW, TTF_ABSOLUTE, TTF_TRACK, TTM_ADDTOOLW, TTM_TRACKACTIVATE, TTM_TRACKPOSITION, TTS_ALWAYSTIP, TTS_NOPREFIX, TTTOOLINFOW};
use windows::Win32::UI::WindowsAndMessaging::*;

const ACTCTX_FLAG_RESOURCE_NAME_VALID: u32 = 8; // the library doesn't have it

// Windows only gives its newer buttons to a program that asks for them in a file of its own. One of Windows' own
// files has the same words in it.
fn use_new_controls() {
    thread_local! { static DONE: Cell<bool> = const { Cell::new(false) }; }
    if DONE.replace(true) {
        return;
    }
    unsafe {
        let ask = ACTCTXW { cbSize: size_of::<ACTCTXW>() as u32, dwFlags: ACTCTX_FLAG_RESOURCE_NAME_VALID, lpSource: w!("shell32.dll"), lpResourceName: PCWSTR(124 as *const u16), ..Default::default() };
        if let Ok(context) = CreateActCtxW(&ask) {
            let mut cookie = 0;
            let _ = ActivateActCtx(Some(context), &mut cookie);
        }
        let _ = InitCommonControlsEx(&INITCOMMONCONTROLSEX { dwSize: size_of::<INITCOMMONCONTROLSEX>() as u32, dwICC: ICC_TAB_CLASSES });
    }
}

// ---- The note

thread_local! { static NOTE: Cell<HWND> = Cell::new(HWND::default()); }
/// Shows a small note at the mouse for a moment. A newer one takes the place of an older one.
pub fn note(text: &'static str) {
    on_ui(move || unsafe {
        use_new_controls();
        let _ = DestroyWindow(NOTE.get());
        let Ok(window) = CreateWindowExW(WS_EX_TOPMOST, TOOLTIPS_CLASSW, None, WS_POPUP | WINDOW_STYLE(TTS_NOPREFIX | TTS_ALWAYSTIP), 0, 0, 0, 0, None, None, Some(program()), None) else { return };
        NOTE.set(window);
        let mut words = wide(text);
        let tool = TTTOOLINFOW { cbSize: size_of::<TTTOOLINFOW>() as u32, uFlags: TTF_TRACK | TTF_ABSOLUTE, lpszText: windows::core::PWSTR(words.as_mut_ptr()), ..Default::default() };
        let tool = LPARAM(&tool as *const _ as isize);
        let mut mouse = POINT::default();
        let _ = GetCursorPos(&mut mouse);
        SendMessageW(window, TTM_ADDTOOLW, None, Some(tool));
        SendMessageW(window, TTM_TRACKPOSITION, None, Some(LPARAM(((mouse.y + 16) << 16 | (mouse.x + 16) & 0xffff) as isize)));
        SendMessageW(window, TTM_TRACKACTIVATE, Some(WPARAM(1)), Some(tool));
        unsafe extern "system" fn gone(window: HWND, _: u32, _: usize, _: u32) {
            let _ = DestroyWindow(window);
        }
        SetTimer(Some(window), 77, 1500, Some(gone));
    });
}

// ---- The notice

const NAME: PCWSTR = w!("PhoneDeckNotice");
const DONT: usize = 1;
const OK: usize = 2;

pub enum Kind {
    ShutDown,
    Restart,
    /// It says when, such as "at 11:30 pm", and goes away again.
    Later(String),
}
struct Notice {
    number: u64,
    kind: Kind,
    ends: Instant,
    said: String,
    words: HWND,
    brush: HBRUSH,
    fonts: [HFONT; 2],
    on_no: Option<Box<dyn FnOnce() + Send>>,
}
thread_local! { static NOTICES: RefCell<HashMap<isize, Notice>> = RefCell::default(); }

impl Notice {
    fn text(&self) -> String {
        let left = self.ends.saturating_duration_since(Instant::now()).as_secs_f32().ceil();
        match &self.kind {
            Kind::Later(when) => format!("The PC shuts down {when}"),
            Kind::Restart => format!("The PC restarts in {left} s"),
            Kind::ShutDown => format!("The PC shuts down in {left} s"),
        }
    }
}

/// Takes its notice away when it is dropped.
pub struct Shown(u64);
impl Drop for Shown {
    fn drop(&mut self) {
        let number = self.0;
        on_ui(move || {
            let window = NOTICES.with_borrow(|all| all.iter().find(|(_, one)| one.number == number).map(|(window, _)| *window));
            if let Some(window) = window {
                let _ = unsafe { DestroyWindow(HWND(window as *mut c_void)) };
            }
        });
    }
}

/// Says that the PC goes in so many seconds, or when it shuts down later. `on_no` is called when someone there
/// stops it, and not from the part with the windows, so it may take its time.
pub fn notice(kind: Kind, seconds: u64, on_no: impl FnOnce() + Send + 'static) -> Shown {
    static NUMBERS: AtomicU64 = AtomicU64::new(1);
    let number = NUMBERS.fetch_add(1, SeqCst);
    on_ui(move || make(number, kind, seconds, Box::new(on_no)));
    Shown(number)
}

fn make(number: u64, kind: Kind, seconds: u64, on_no: Box<dyn FnOnce() + Send>) {
    use_new_controls();
    thread_local! { static READY: () = register(NAME, answer); }
    READY.with(|_| {});
    let (space, scale) = main_screen();
    let size = |points: i32| (points as f32 * scale).round() as i32;
    let later = matches!(kind, Kind::Later(_));
    let inner = if later { 420 } else { 340 }; // "The PC shuts down tomorrow at 11:30 pm" fits on one line
    let (wide_, high) = (size(inner + 40), size(150));
    let under = if later { w!("Someone set that on the phone.") } else if seconds < 20 { w!("You can still stop it here.") } else { w!("Save your work, or stop it here.") };
    let dont = if matches!(kind, Kind::Restart) { w!("Don't restart") } else { w!("Don't shut down") };
    unsafe {
        let Ok(window) = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, NAME, w!("Phone deck"), WS_POPUP | WS_CAPTION, 0, 0, wide_, high, None, None, Some(program()), None) else { return };
        let font = |points: f32, weight: FONT_WEIGHT| CreateFontW(-(points * 96.0 / 72.0 * scale).round() as i32, 0, 0, 0, weight.0 as i32, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, 0, w!("Segoe UI"));
        let fonts = [font(14.0, FW_BOLD), font(11.0, FW_NORMAL)];
        let put = |kind: PCWSTR, text: PCWSTR, style: WINDOW_STYLE, (x, y, w, h): (i32, i32, i32, i32), id: usize, font: HFONT| {
            let part = CreateWindowExW(WINDOW_EX_STYLE(0), kind, text, WS_CHILD | WS_VISIBLE | style, size(x), size(y), size(w), size(h), Some(window), Some(HMENU(id as *mut c_void)), Some(program()), None).unwrap_or_default();
            SendMessageW(part, WM_SETFONT, Some(WPARAM(font.0 as usize)), Some(LPARAM(1)));
            part
        };
        let mut notice = Notice { number, kind, ends: Instant::now() + Duration::from_secs(seconds.clamp(1, 120)), said: String::new(), words: HWND::default(), brush: CreateSolidBrush(colour(0x1d2a33)), fonts, on_no: Some(on_no) };
        notice.said = notice.text();
        notice.words = put(w!("STATIC"), PCWSTR(wide(&notice.said).as_ptr()), WINDOW_STYLE(0x80), (20, 16, inner, 28), 0, fonts[0]); // 0x80 = "&" is only a letter
        put(w!("STATIC"), under, WINDOW_STYLE(0x80), (20, 48, inner, 24), 0, fonts[1]);
        put(w!("BUTTON"), dont, WS_TABSTOP, (20, 86, if later { inner - 120 } else { inner }, 40), DONT, fonts[1]);
        if later {
            put(w!("BUTTON"), w!("OK"), WS_TABSTOP, (20 + inner - 110, 86, 110, 40), OK, fonts[1]);
        }
        NOTICES.with_borrow_mut(|all| all.insert(window.0 as isize, notice));
        // The frame around it depends on Windows, so it is measured.
        let (mut whole, mut inside) = (RECT::default(), RECT::default());
        let _ = GetWindowRect(window, &mut whole);
        let _ = GetClientRect(window, &mut inside);
        let (w, h) = (whole.right - whole.left + size(inner + 40) - inside.right, whole.bottom - whole.top + size(142) - inside.bottom);
        let _ = SetWindowPos(window, Some(HWND_TOPMOST), space.right - w - size(24), space.bottom - h - size(24), w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        SetTimer(Some(window), 1, 200, None);
    }
}

unsafe extern "system" fn answer(window: HWND, message: u32, what: WPARAM, about: LPARAM) -> LRESULT {
    let here = |work: &mut dyn FnMut(&mut Notice)| NOTICES.with_borrow_mut(|all| all.get_mut(&(window.0 as isize)).map(work));
    match message {
        WM_TIMER => {
            let (mut over, mut text) = (false, None);
            here(&mut |notice| {
                over = Instant::now() >= notice.ends;
                let now = notice.text();
                if now != notice.said {
                    notice.said = now.clone();
                    text = Some((notice.words, now));
                }
            });
            if let Some((words, text)) = text {
                let _ = SetWindowTextW(words, PCWSTR(wide(&text).as_ptr()));
            }
            if over {
                let _ = DestroyWindow(window);
            }
            LRESULT(0)
        }
        WM_COMMAND if [DONT, OK].contains(&(what.0 & 0xffff)) => {
            let mut on_no = None;
            here(&mut |notice| on_no = notice.on_no.take());
            let _ = DestroyWindow(window);
            if let Some(on_no) = on_no.filter(|_| what.0 & 0xffff == DONT) {
                crate::util::spawn("no", on_no);
            }
            LRESULT(0)
        }
        WM_CTLCOLORSTATIC | WM_CTLCOLORBTN => {
            let canvas = HDC(what.0 as *mut c_void);
            SetTextColor(canvas, colour(0xf1e7d0));
            SetBkColor(canvas, colour(0x1d2a33));
            let mut brush = HBRUSH::default();
            here(&mut |notice| brush = notice.brush);
            LRESULT(brush.0 as isize)
        }
        WM_ERASEBKGND => {
            let mut all = RECT::default();
            let _ = GetClientRect(window, &mut all);
            here(&mut |notice| { FillRect(HDC(what.0 as *mut c_void), &all, notice.brush); });
            LRESULT(1)
        }
        WM_MOUSEACTIVATE => LRESULT(MA_NOACTIVATE as isize),
        WM_CLOSE => LRESULT(0), // only the buttons and the time end it
        WM_NCDESTROY => {
            let gone = NOTICES.with_borrow_mut(|all| all.remove(&(window.0 as isize)));
            if let Some(Notice { brush, fonts, .. }) = gone {
                let _ = DeleteObject(brush.into());
                for font in fonts {
                    let _ = DeleteObject(font.into());
                }
            }
            DefWindowProcW(window, message, what, about)
        }
        _ => DefWindowProcW(window, message, what, about),
    }
}
