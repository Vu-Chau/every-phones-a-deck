// The small things that a button does on the PC.
use crate::audio::{self, use_com};
use crate::programs::{activate, class_of, handle, run, title_of, windows};
use crate::screen::turn_off;
use crate::server::Says;
use crate::util::spawn;
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::Duration;
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
use windows::Win32::System::Power::{GetPwrCapabilities, IsPwrSuspendAllowed, SetSuspendState, SYSTEM_POWER_CAPABILITIES};
use windows::Win32::System::Shutdown::LockWorkStation;
use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_D, VK_LWIN, VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK};
use windows::Win32::UI::Shell::{IShellDispatch5, Shell};
use windows::Win32::UI::WindowsAndMessaging::*;

pub const NO_SPEAKERS: &str = "No speakers";

/// Something to say on the button, when it isn't there.
fn or_say(done: bool, says: &str) -> Says {
    Ok(if done { "" } else { says }.into())
}

fn press(keys: &[VIRTUAL_KEY]) {
    let one = |key: VIRTUAL_KEY, how: KEYBD_EVENT_FLAGS| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: key, dwFlags: how, ..Default::default() } } };
    let all: Vec<INPUT> = keys.iter().map(|&key| one(key, KEYEVENTF_EXTENDEDKEY)).chain(keys.iter().rev().map(|&key| one(key, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP))).collect();
    unsafe { SendInput(&all, size_of::<INPUT>() as i32) };
}
/// The keys that a keyboard has for music. Windows passes them on to the player.
pub fn media(what: &str) -> Says {
    press(&[match what {
        "previous" => VK_MEDIA_PREV_TRACK,
        "next" => VK_MEDIA_NEXT_TRACK,
        _ => VK_MEDIA_PLAY_PAUSE,
    }]);
    Ok("".into())
}

/// 'quieter' or 'louder' for one step, 'sound' to mute or not, or a level from 0 to 100. Louder and a level also end
/// muting, as on a keyboard. Quieter leaves it.
pub fn change_volume(what: &str) -> Says {
    let Ok(volume) = audio::speakers().and_then(|speakers| speakers.volume()) else { return Ok(NO_SPEAKERS.into()) };
    let change = || {
        let muted = volume.muted()?;
        if what == "sound" {
            return volume.set_muted(!muted);
        }
        let (level, stays) = match what {
            "quieter" => (volume.level()? - 5, muted),
            "louder" => (volume.level()? + 5, false),
            level => (level.parse().unwrap_or_default(), false),
        };
        volume.set_level(level)?;
        if muted != stays { volume.set_muted(stays) } else { Ok(()) }
    };
    change().map(|_| "".into()).map_err(|problem: windows::core::Error| problem.to_string())
}

fn is_desktop(window: HWND) -> bool {
    ["Progman", "WorkerW"].contains(&class_of(window).as_str())
}
fn front() -> HWND {
    unsafe { GetForegroundWindow() }
}
/// The taskbar's own message for this. Windows also has a command for it, but that often does nothing. Win+D is the
/// second choice, because Remote Desktop can send it to the other PC.
pub fn desktop() -> Says {
    let before = is_desktop(front());
    let changed = || (0..50).any(|_| {
        std::thread::sleep(Duration::from_millis(20));
        is_desktop(front()) != before
    });
    let _ = unsafe { FindWindowW(w!("Shell_TrayWnd"), None).and_then(|bar| PostMessageW(Some(bar), WM_COMMAND, WPARAM(407), LPARAM(0))) };
    if changed() {
        return Ok("".into());
    }
    press(&[VK_LWIN, VK_D]);
    or_say(changed(), "No window to bring back")
}
pub fn minimize() -> Says {
    let window = front();
    if window.is_invalid() || is_desktop(window) || class_of(window) == "Shell_TrayWnd" {
        return Ok("No window in front".into());
    }
    let _ = unsafe { ShowWindowAsync(window, SW_MINIMIZE) };
    Ok("".into())
}
/// Like Alt+Tab, but without pressing keys: the window that was used before this one.
pub fn last_window() -> Says {
    let now = front().0 as isize;
    let small = (WS_EX_TOPMOST | WS_EX_TOOLWINDOW).0 as isize;
    let before = windows().into_iter().find(|&one| {
        let window = handle(one);
        one != now && !title_of(window).is_empty() && !is_desktop(window) && unsafe { !IsIconic(window).as_bool() && GetWindowLongPtrW(window, GWL_EXSTYLE) & small == 0 }
    });
    match before {
        Some(window) => {
            activate(window);
            Ok("".into())
        }
        None => Ok("No other window".into()),
    }
}
pub fn all_windows() -> Says {
    use_com();
    unsafe { CoCreateInstance::<_, IShellDispatch5>(&Shell, None, CLSCTX_ALL).and_then(|shell| shell.WindowSwitcher()) }.map(|_| "".into()).map_err(|problem| problem.to_string())
}
pub fn screenshot() -> Says {
    if run("ms-screenclip:", "", None) { Ok("".into()) } else { Err("Windows has no tool for that".into()) }
}
pub fn lock() -> Says {
    unsafe { LockWorkStation() }.map(|_| "".into()).map_err(|problem| problem.to_string())
}

/// A program without a window of its own.
pub fn quietly(file: impl AsRef<std::ffi::OsStr>) -> Command {
    const NO_WINDOW: u32 = 0x0800_0000;
    let mut command = Command::new(file);
    command.creation_flags(NO_WINDOW).stdin(Stdio::null());
    command
}

pub const NOT_ALLOWED: &str = "Windows doesn't allow it";
/// Without force, so a program with unsaved work can still hold it up, and Windows asks.
fn shut_down_with(how: &[&str]) -> bool {
    let file = format!(r"{}\System32\shutdown.exe", std::env::var("SystemRoot").unwrap_or(r"C:\Windows".into()));
    quietly(file).args(how).args(["/t", "0"]).stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|end| end.success())
}
pub fn shut_down() -> Says {
    or_say(shut_down_with(&["/s", "/hybrid"]) || shut_down_with(&["/s"]), NOT_ALLOWED) // hybrid = like the start menu
}
pub fn restart() -> Says {
    or_say(shut_down_with(&["/r"]), NOT_ALLOWED)
}
/// Going to sleep only comes back when the PC wakes up. So it does it a moment later, and the phone gets its answer
/// first.
pub fn sleep() -> Says {
    // Newer laptops have "Modern Standby" instead of the usual sleep.
    let mut can = SYSTEM_POWER_CAPABILITIES::default();
    let always_connected = unsafe { GetPwrCapabilities(&mut can) } != 0 && can.AoAc != 0;
    if !always_connected && unsafe { IsPwrSuspendAllowed() } == 0 {
        return Ok("This PC can't sleep".into());
    }
    spawn("sleep", move || {
        std::thread::sleep(Duration::from_millis(700));
        if always_connected {
            turn_off(); // such a PC sleeps when its screen goes off
        } else {
            unsafe { SetSuspendState(0, 0, 0) };
        }
    });
    Ok("".into())
}
