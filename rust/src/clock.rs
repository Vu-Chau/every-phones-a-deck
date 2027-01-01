// The time of day on this PC. Moments are in milliseconds since 1970.
use windows::core::PCWSTR;
use windows::Win32::Foundation::{FILETIME, SYSTEMTIME};
use windows::Win32::Globalization::{GetLocaleInfoEx, GetTimeFormatEx, LOCALE_SSHORTTIME, TIME_NOSECONDS};
use windows::Win32::System::SystemInformation::GetTickCount64;
use windows::Win32::System::Time::{FileTimeToSystemTime, SystemTimeToFileTime, SystemTimeToTzSpecificLocalTime, TzSpecificLocalTimeToSystemTime};

pub const MINUTE: i64 = 60_000;
pub const DAY: i64 = 24 * 60 * MINUTE;
const SINCE_1601: i64 = 11_644_473_600_000; // Windows counts from there

pub fn to_parts(moment: i64) -> SYSTEMTIME {
    let all = ((moment + SINCE_1601) * 10_000) as u64;
    let mut parts = SYSTEMTIME::default();
    let _ = unsafe { FileTimeToSystemTime(&FILETIME { dwLowDateTime: all as u32, dwHighDateTime: (all >> 32) as u32 }, &mut parts) };
    parts
}
pub fn from_parts(parts: &SYSTEMTIME) -> i64 {
    let mut time = FILETIME::default();
    let _ = unsafe { SystemTimeToFileTime(parts, &mut time) };
    ((time.dwHighDateTime as i64) << 32 | time.dwLowDateTime as i64) / 10_000 - SINCE_1601
}
/// A moment as the clock of this PC shows it.
pub fn local(moment: i64) -> SYSTEMTIME {
    let mut parts = SYSTEMTIME::default();
    let _ = unsafe { SystemTimeToTzSpecificLocalTime(None, &to_parts(moment), &mut parts) };
    parts
}
pub fn from_local(parts: &SYSTEMTIME) -> i64 {
    let mut universal = SYSTEMTIME::default();
    let _ = unsafe { TzSpecificLocalTimeToSystemTime(None, parts, &mut universal) };
    from_parts(&universal)
}
/// The local time as if it were the one of Greenwich. A phone reads it that way, so its own place doesn't matter.
pub fn shifted(moment: i64) -> i64 {
    from_parts(&local(moment))
}

/// "23:30" or "11:30 pm", like this PC writes it.
pub fn usual(moment: i64) -> String {
    let mut text = [0u16; 40];
    let length = unsafe { GetTimeFormatEx(PCWSTR::null(), TIME_NOSECONDS, Some(&local(moment)), None, Some(&mut text)) };
    String::from_utf16_lossy(&text[..(length.max(1) - 1) as usize])
}
/// Whether this PC writes 11:30 pm.
pub fn in_halves() -> bool {
    let mut text = [0u16; 40];
    unsafe { GetLocaleInfoEx(PCWSTR::null(), LOCALE_SSHORTTIME, Some(&mut text)) };
    text.contains(&(b'h' as u16))
}
/// When this PC was started.
pub fn started_at() -> i64 {
    crate::util::now() - unsafe { GetTickCount64() } as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_moment_goes_there_and_back() {
        let moment = 1_735_788_645_000; // 2025-01-02 03:30:45 in Greenwich
        let parts = to_parts(moment);
        assert_eq!((parts.wYear, parts.wMonth, parts.wDay, parts.wHour, parts.wMinute, parts.wSecond), (2025, 1, 2, 3, 30, 45));
        assert_eq!(from_parts(&parts), moment);
        assert_eq!(from_local(&local(moment)), moment);
        assert_eq!((shifted(moment + 7) - moment - 7) % (15 * MINUTE), 0);
        assert!(usual(moment).contains(&format!("{:02}", local(moment).wMinute)));
    }
}
