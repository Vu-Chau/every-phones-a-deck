// A small window just above the taskbar with the volume, and the song that plays. Windows has one too, but
// without the song, and only for the keys of a keyboard. Clicks go through it, and it never takes the
// keyboard away from the window in front. Nothing of this reaches the internet or a file.
use crate::board;
use crate::ui::{colour, main_screen, on_ui, program, register};
use std::cell::RefCell;
use std::ffi::c_void;
use std::sync::Arc;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Graphics::GdiPlus::*;
use windows::Win32::UI::Shell::SHCreateMemStream;
use windows::Win32::UI::WindowsAndMessaging::*;

/// The colours of a button, as in public/tiles.css. Two of them are light, so the text on them is dark.
pub const BAR_COLOURS: [(&str, u32); 9] = [
    ("dark", 0x1d2a33), ("amber", 0xf0b53c), ("ochre", 0x855513), ("youtube", 0xeb002c), ("wine", 0x74303f),
    ("moss", 0x38533f), ("petrol", 0x24586a), ("steel", 0x3a5261), ("paper", 0xf1e7d0),
];
const STAYS: u32 = 2500; // milliseconds after the last change
const WIDTH: i32 = 340;
const COVER: i32 = 60;
const NAME: PCWSTR = w!("PhoneDeckVolume");

#[derive(Default)]
struct Bar {
    window: HWND,
    shown: bool,
    back: u32,
    light: u32,
    title: String,
    artist: String,
    picture: Option<Arc<Vec<u8>>>,
    cover: Option<(HBITMAP, i32)>, // and how large it is
    level: i32,
    muted: bool,
}
thread_local! { static BAR: RefCell<Option<Bar>> = const { RefCell::new(None) }; }

pub struct Song {
    pub title: String,
    pub artist: String,
    pub picture: Option<Arc<Vec<u8>>>,
}

/// Shows it for a moment. `song` is what plays, if something does.
pub fn show(song: Option<Song>, name: Option<&str>) {
    let (id, back) = BAR_COLOURS.into_iter().find(|(id, _)| Some(*id) == name).unwrap_or(BAR_COLOURS[0]);
    let light = if ["amber", "paper"].contains(&id) { 0x1f1a10 } else { 0xf1e7d0 };
    on_ui(move || {
        BAR.with_borrow_mut(|bar| {
            let bar = bar.get_or_insert_with(make);
            let Song { title, artist, picture } = song.unwrap_or(Song { title: String::new(), artist: String::new(), picture: None });
            let other = match (&bar.picture, &picture) {
                (Some(old), Some(new)) => !Arc::ptr_eq(old, new),
                (old, new) => old.is_some() != new.is_some(),
            };
            if other || bar.cover.is_some_and(|(_, size)| size != cover_size()) {
                if let Some((old, _)) = bar.cover.take() {
                    let _ = unsafe { DeleteObject(old.into()) };
                }
                bar.cover = picture.as_ref().and_then(|data| square(data, cover_size(), back)).map(|bitmap| (bitmap, cover_size()));
                bar.picture = picture;
            }
            (bar.back, bar.light, bar.title, bar.artist) = (back, light, title, artist);
            read_level(bar);
            place(bar);
        });
    });
}
/// Another level, while it is on the screen.
pub fn level_changed() {
    on_ui(|| {
        BAR.with_borrow_mut(|bar| {
            if let Some(bar) = bar.as_mut().filter(|bar| bar.shown) {
                read_level(bar);
                stay(bar);
            }
        })
    });
}

fn cover_size() -> i32 {
    (COVER as f32 * main_screen().1).round() as i32
}
fn make() -> Bar {
    register(NAME, answer);
    let how = WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED;
    unsafe {
        let window = CreateWindowExW(how, NAME, w!("Phone deck"), WS_POPUP, 0, 0, 0, 0, None, None, Some(program()), None).unwrap_or_default();
        let _ = SetLayeredWindowAttributes(window, COLORREF(0), 248, LWA_ALPHA); // without this, clicks don't go through
        let _ = DwmSetWindowAttribute(window, DWMWA_WINDOW_CORNER_PREFERENCE, &DWMWCP_ROUND as *const _ as *const c_void, 4);
        Bar { window, ..Default::default() }
    }
}
fn read_level(bar: &mut Bar) {
    let now = board::now("volume").unwrap_or_default();
    let (level, muted) = now.split_once(' ').unwrap_or((&now, ""));
    (bar.level, bar.muted) = (level.parse().unwrap_or(0), !muted.is_empty());
}
// Without a song it only has the level, and is not as high.
fn place(bar: &mut Bar) {
    let (space, scale) = main_screen();
    let size = |points: i32| (points as f32 * scale).round() as i32;
    let high = if bar.title.is_empty() { 44 } else { 84 };
    unsafe {
        let _ = SetWindowPos(bar.window, Some(HWND_TOPMOST), (space.left + space.right - size(WIDTH)) / 2, space.bottom - size(high + 12), size(WIDTH), size(high), SWP_NOACTIVATE | SWP_SHOWWINDOW);
    }
    bar.shown = true;
    stay(bar);
}
fn stay(bar: &Bar) {
    unsafe {
        SetTimer(Some(bar.window), 1, STAYS, None);
        // Otherwise Windows draws it when it finds the time, up to a second later on a busy PC.
        let _ = RedrawWindow(Some(bar.window), None, None, RDW_INVALIDATE | RDW_UPDATENOW);
    }
}

unsafe extern "system" fn answer(window: HWND, message: u32, what: WPARAM, about: LPARAM) -> LRESULT {
    match message {
        WM_PAINT => {
            // Borrowed already while it is placed: then it is drawn right after that.
            BAR.with(|bar| match bar.try_borrow() {
                Result::Ok(bar) => bar.iter().for_each(|bar| draw(bar)),
                Err(_) => draw_later(),
            });
            DefWindowProcW(window, message, what, about)
        }
        WM_ERASEBKGND => LRESULT(1),
        WM_TIMER => {
            let _ = KillTimer(Some(window), 1);
            let _ = ShowWindow(window, SW_HIDE);
            BAR.with_borrow_mut(|bar| bar.iter_mut().for_each(|bar| bar.shown = false));
            LRESULT(0)
        }
        _ => DefWindowProcW(window, message, what, about),
    }
}
fn draw_later() {
    on_ui(|| BAR.with_borrow(|bar| bar.iter().for_each(draw)));
}

/// A colour between the one of the window and the one of its text.
fn between(back: u32, light: u32, share: u32) -> u32 {
    [16, 8, 0].iter().map(|by| (((back >> by & 255) * share + (light >> by & 255) * (100 - share) + 50) / 100) << by).sum()
}

// All of it is drawn on a picture first, so that nothing flickers.
fn draw(bar: &Bar) {
    unsafe {
        let screen = GetDC(Some(bar.window));
        let mut all = RECT::default();
        let _ = GetClientRect(bar.window, &mut all);
        let canvas = CreateCompatibleDC(Some(screen));
        let picture = CreateCompatibleBitmap(screen, all.right, all.bottom);
        let before = SelectObject(canvas, picture.into());
        paint(bar, canvas, all, all.right as f32 / WIDTH as f32);
        let _ = BitBlt(screen, 0, 0, all.right, all.bottom, Some(canvas), 0, 0, SRCCOPY);
        SelectObject(canvas, before);
        let _ = DeleteObject(picture.into());
        let _ = DeleteDC(canvas);
        ReleaseDC(Some(bar.window), screen);
    }
}
unsafe fn paint(bar: &Bar, canvas: HDC, all: RECT, scale: f32) {
    let size = |points: i32| (points as f32 * scale).round() as i32;
    let part = |x: i32, y: i32, w: i32, h: i32| RECT { left: size(x), top: size(y), right: size(x + w), bottom: size(y + h) };
    let fill = |rect: RECT, rgb: u32| {
        let brush = CreateSolidBrush(colour(rgb));
        FillRect(canvas, &rect, brush);
        let _ = DeleteObject(brush.into());
    };
    let write = |text: &str, mut rect: RECT, face: PCWSTR, points: f32, bold: bool, rgb: u32, how: DRAW_TEXT_FORMAT| {
        let weight = if bold { FW_BOLD } else { FW_NORMAL }.0 as i32;
        let font = CreateFontW(-(points * 96.0 / 72.0 * scale).round() as i32, 0, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, 0, face);
        let before = SelectObject(canvas, font.into());
        SetTextColor(canvas, colour(rgb));
        let mut text: Vec<u16> = text.encode_utf16().collect();
        DrawTextW(canvas, &mut text, &mut rect, how | DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX | DT_END_ELLIPSIS);
        SelectObject(canvas, before);
        let _ = DeleteObject(font.into());
    };
    let (segoe, icons) = (w!("Segoe UI"), w!("Segoe MDL2 Assets"));
    let (back, light) = (bar.back, bar.light);
    let (dim, track) = (between(back, light, 45), between(back, light, 80));
    SetBkMode(canvas, TRANSPARENT);
    fill(all, back);
    let song = !bar.title.is_empty();
    if song {
        match bar.cover {
            Some((cover, wide)) => {
                let from = CreateCompatibleDC(Some(canvas));
                let before = SelectObject(from, cover.into());
                let _ = BitBlt(canvas, size(12), size(12), wide, wide, Some(from), 0, 0, SRCCOPY);
                SelectObject(from, before);
                let _ = DeleteDC(from);
            }
            None => {
                fill(part(12, 12, COVER, COVER), between(back, light, 92));
                write("\u{e8d6}", part(12, 12, COVER, COVER), icons, 26.0, false, dim, DT_CENTER); // a note
            }
        }
        write(&bar.title, part(86, 9, 242, 23), segoe, 12.0, true, light, DT_LEFT);
        write(&bar.artist, part(86, 31, 242, 20), segoe, 10.0, false, light, DT_LEFT);
    }
    let (left, line) = if song { (86, 55) } else { (16, 12) };
    write(if bar.muted { "\u{e74f}" } else { "\u{e767}" }, part(left, line, 22, 20), icons, 12.0, false, light, DT_LEFT);
    let from = left + 28;
    let long = WIDTH - from - 62;
    fill(part(from, line + 7, long, 6), track);
    fill(RECT { right: size(from) + size(long) * bar.level / 100, ..part(from, line + 7, long, 6) }, if bar.muted { dim } else { light });
    let says = if bar.muted { "Muted".to_string() } else { format!("{}%", bar.level) };
    write(&says, part(WIDTH - 62, line - 1, 50, 20), segoe, 10.0, true, light, DT_RIGHT);
}

/// A picture as a square of this size, with its edges cut off. Nothing when it can't be read.
fn square(data: &[u8], size: i32, back: u32) -> Option<HBITMAP> {
    unsafe {
        let mut token = 0;
        let start = GdiplusStartupInput { GdiplusVersion: 1, ..Default::default() };
        if GdiplusStartup(&mut token, &start, std::ptr::null_mut()) != Ok {
            return None;
        }
        let stream = SHCreateMemStream(Some(data));
        let mut from = std::ptr::null_mut();
        let mut bitmap = HBITMAP::default();
        if GdipCreateBitmapFromStream(stream.as_ref(), &mut from) == Ok && !from.is_null() {
            let (mut wide, mut high) = (0, 0);
            GdipGetImageWidth(from.cast(), &mut wide);
            GdipGetImageHeight(from.cast(), &mut high);
            let side = wide.min(high) as i32;
            let (mut to, mut pen) = (std::ptr::null_mut(), std::ptr::null_mut());
            GdipCreateBitmapFromScan0(size, size, 0, 0x26200a, None, &mut to);
            GdipGetImageGraphicsContext(to.cast(), &mut pen);
            GdipSetInterpolationMode(pen, InterpolationModeHighQualityBicubic);
            GdipSetPixelOffsetMode(pen, PixelOffsetModeHighQuality);
            GdipDrawImageRectRectI(pen, from.cast(), 0, 0, size, size, (wide as i32 - side) / 2, (high as i32 - side) / 2, side, side, UnitPixel, std::ptr::null(), 0, std::ptr::null_mut());
            GdipCreateHBITMAPFromBitmap(to, &mut bitmap, 0xff000000 | back);
            GdipDeleteGraphics(pen);
            GdipDisposeImage(to.cast());
            GdipDisposeImage(from.cast());
        }
        drop(stream);
        GdiplusShutdown(token);
        (!bitmap.is_invalid()).then_some(bitmap)
    }
}
