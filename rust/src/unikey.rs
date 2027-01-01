// UniKey, the program to type Vietnamese. It ignores keys that another program presses, so the deck does what a
// click on its icon near the clock does: it sends the same message to UniKey's hidden window.
// UniKey only saves its state now and then, so the state is read from UniKey itself, and only in a version that is
// known here. In any other version the switch may still work, but the button can't show the state.
use crate::programs::{about, file_of, registry_text, run, Root};
use crate::server::Says;
use crate::util::Locked;
use std::ffi::c_void;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use windows::core::w;
use windows::Win32::Foundation::{CloseHandle, HANDLE, HMODULE, HWND, LPARAM, WPARAM};
use windows::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows::Win32::System::ProcessStatus::EnumProcessModules;
use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ};
use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindowThreadProcessId, PostMessageW};

struct Version {
    size: u64, // of UniKeyNT.exe
    place: usize, // where it keeps its state
    window: usize,
}
const VERSIONS: [Version; 1] = [Version { size: 1_272_216, place: 0x126778, window: 0x850 }]; // 4.3 RC5 for 64 bit, of 2020-09-29

fn window() -> Option<HWND> {
    unsafe { FindWindowW(w!("UniKey MainWnd"), None) }.ok().filter(|window| !window.is_invalid())
}

/// UniKey while it is open, and where to read in it if its version is known.
struct Open {
    pid: u32,
    process: HANDLE,
    at: Option<(usize, &'static Version)>,
}
unsafe impl Send for Open {}
impl Drop for Open {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.process) };
    }
}
impl Open {
    fn new(window: HWND, pid: u32) -> Open {
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, false, pid).unwrap_or_default(); // look and read only
            let size = std::fs::metadata(file_of(window)).map_or(0, |about| about.len());
            let (mut base, mut needed) = (HMODULE::default(), 0);
            let first = VERSIONS.iter().find(|one| one.size == size).filter(|_| !process.is_invalid() && EnumProcessModules(process, &mut base, size_of::<HMODULE>() as u32, &mut needed).is_ok());
            Open { pid, process, at: first.map(|version| (base.0 as usize, version)) }
        }
    }
    fn number<T: Default>(&self, place: usize) -> T {
        let mut value = T::default();
        let right = unsafe { ReadProcessMemory(self.process, place as *const c_void, &mut value as *mut T as *mut c_void, size_of::<T>(), None) };
        if right.is_ok() { value } else { T::default() }
    }
}

/// "on" = Vietnamese, "off" = English, "unknown" = open, but not a version from the list, or "closed".
pub fn state() -> &'static str {
    static OPEN: Mutex<Option<Open>> = Mutex::new(None);
    let mut open = OPEN.hold();
    let Some(window) = window() else {
        *open = None;
        return "closed";
    };
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(window, Some(&mut pid)) };
    if open.as_ref().is_none_or(|open| open.pid != pid) {
        *open = Some(Open::new(window, pid));
    }
    let Some(open) = open.as_ref() else { return "unknown" };
    let Some((base, version)) = open.at else { return "unknown" };
    let place: usize = open.number(base + version.place);
    // The window's number is kept in the same place. When it fits, this really is the state.
    if place == 0 || open.number::<usize>(place + version.window) != window.0 as usize {
        return "unknown";
    }
    if open.number::<i32>(place) != 0 { "on" } else { "off" }
}

pub fn switch() -> Says {
    let Some(window) = window() else { return Ok("UniKey isn't open".into()) };
    let before = state();
    // Message 0x401 and icon 0x1ABF are UniKey's own numbers, 0x201 is a press of the left mouse button.
    if unsafe { PostMessageW(Some(window), 0x401, WPARAM(0x1abf), LPARAM(0x201)) }.is_err() {
        return Ok("UniKey runs as administrator".into());
    }
    let changed = before == "unknown" || (0..50).any(|_| {
        std::thread::sleep(Duration::from_millis(10));
        state() != before
    });
    if changed { Ok("".into()) } else { Err("UniKey didn't switch".into()) }
}

/// UniKey is one file that people put anywhere. It adds itself to the start menu, and when it starts with Windows,
/// its place is there too.
fn file() -> Option<String> {
    let places = [about("longpk.unikey.win8", "System.Link.TargetParsingPath"), registry_text(Root::User, r"Software\Microsoft\Windows\CurrentVersion\Run", "UniKey").trim_matches(['"', ' ']).into()];
    places.into_iter().find(|file| {
        let name = Path::new(file).file_name().unwrap_or_default().to_string_lossy().to_lowercase();
        name.starts_with("unikey") && name.ends_with(".exe") && Path::new(file).exists()
    })
}
pub fn start() -> Says {
    if window().is_some() {
        return Ok("".into());
    }
    let Some(file) = file() else { return Ok("UniKey isn't on this PC".into()) };
    let folder = Path::new(&file).parent().map(|folder| folder.display().to_string());
    let opens = run(&file, "", folder.as_deref()) && (0..100).any(|_| {
        std::thread::sleep(Duration::from_millis(50));
        window().is_some()
    });
    if opens { Ok("".into()) } else { Err("UniKey didn't open".into()) }
}
