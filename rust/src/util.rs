// Small things that several parts need.
use serde_json::{Map, Value};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Win32::Foundation::SYSTEMTIME;
use windows::Win32::Security::Cryptography::{BCryptGenRandom, BCryptHash, BCRYPT_SHA256_ALG_HANDLE, BCRYPT_USE_SYSTEM_PREFERRED_RNG};
use windows::Win32::System::SystemInformation::GetLocalTime;

pub type Fields = Map<String, Value>;

/// Makes a list of names and values, and leaves out the ones without a value, like JSON in the browser does.
#[macro_export]
macro_rules! fields {
    ($($name:literal : $value:expr),* $(,)?) => {{
        #[allow(unused_mut)]
        let mut all = $crate::util::Fields::new();
        $( if let Some(value) = $crate::util::ToValue::to_value($value) { all.insert($name.to_string(), value); } )*
        all
    }};
}
pub trait ToValue {
    fn to_value(self) -> Option<Value>;
}
macro_rules! to_value {
    ($($kind:ty),*) => { $(impl ToValue for $kind { fn to_value(self) -> Option<Value> { Some(Value::from(self)) } })* };
}
to_value!(bool, i32, i64, u32, u64, usize, f64, &str, String, Value, Vec<Value>, Fields);
impl<T: ToValue> ToValue for Option<T> {
    fn to_value(self) -> Option<Value> {
        self.and_then(ToValue::to_value)
    }
}

/// A lock that also works after a part of the deck has failed while it held it.
pub trait Locked<T> {
    fn hold(&self) -> MutexGuard<'_, T>;
}
impl<T> Locked<T> for Mutex<T> {
    fn hold(&self) -> MutexGuard<'_, T> {
        self.lock().unwrap_or_else(|broken| broken.into_inner())
    }
}

pub fn hex(data: &[u8]) -> String {
    data.iter().map(|byte| format!("{byte:02x}")).collect()
}
pub fn sha256(data: &[u8]) -> String {
    let mut out = [0u8; 32];
    let _ = unsafe { BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, data, &mut out) };
    hex(&out)
}
/// Words that nobody can guess, for codes and tokens. Without them nothing may be paired, so it stops then.
pub fn random_hex<const BYTES: usize>() -> String {
    let mut out = [0u8; BYTES];
    let status = unsafe { BCryptGenRandom(None, &mut out, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    assert!(status.is_ok(), "Windows gave no random numbers");
    hex(&out)
}
pub fn is_hex(text: &str, length: usize) -> bool {
    text.len() == length && text.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))
}

const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
pub fn base64(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for part in data.chunks(3) {
        let all = (u32::from(part[0]) << 16) | (u32::from(*part.get(1).unwrap_or(&0)) << 8) | u32::from(*part.get(2).unwrap_or(&0));
        for i in 0..4 {
            out.push(if i <= part.len() { LETTERS[(all >> (18 - 6 * i)) as usize & 63] as char } else { '=' });
        }
    }
    out
}
pub fn from_base64(text: &str) -> Vec<u8> {
    let (mut out, mut all, mut bits) = (Vec::with_capacity(text.len() * 3 / 4), 0u32, 0);
    for c in text.bytes() {
        let Some(value) = LETTERS.iter().position(|&one| one == c) else { continue };
        all = (all << 6) | value as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((all >> bits) as u8);
            all &= (1 << bits) - 1;
        }
    }
    out
}

/// One line of text with single spaces, and not too long.
pub fn clean(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(200).collect()
}

/// Milliseconds since 1970.
pub fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as i64)
}

/// A file that is written in one go, so that it is never there half.
pub fn write_whole(file: &std::path::Path, text: &[u8]) -> std::io::Result<()> {
    if let Some(folder) = file.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let new = PathBuf::from(format!("{}.new", file.display()));
    std::fs::write(&new, text)?;
    std::fs::rename(new, file)
}

static LOG: OnceLock<Option<PathBuf>> = OnceLock::new();
static WRITING: Mutex<()> = Mutex::new(());
/// Where the log goes, next to the screen. It begins anew when it gets large.
pub fn log_to(file: Option<PathBuf>) {
    if let Some(file) = &file {
        if std::fs::metadata(file).is_ok_and(|about| about.len() > 200_000) {
            let _ = std::fs::remove_file(file);
        }
    }
    let _ = LOG.set(file);
}
pub fn log(text: impl AsRef<str>) {
    let text = text.as_ref();
    let _one_at_a_time = WRITING.hold();
    let _ = writeln!(std::io::stdout(), "{text}");
    if let Some(Some(file)) = LOG.get() {
        let SYSTEMTIME { wYear, wMonth, wDay, wHour, wMinute, wSecond, .. } = unsafe { GetLocalTime() };
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(file) {
            let _ = writeln!(file, "{wYear:04}-{wMonth:02}-{wDay:02} {wHour:02}:{wMinute:02}:{wSecond:02} {text}");
        }
    }
}

/// A part that runs next to the others. It gets a small share of memory, because none of them needs much. When one breaks
/// off, the deck stops, and the startup app starts it again. Only a single connection may break off alone.
pub fn spawn(name: &'static str, work: impl FnOnce() + Send + 'static) {
    let _ = std::thread::Builder::new().name(name.into()).stack_size(512 * 1024).spawn(move || {
        if std::panic::catch_unwind(std::panic::AssertUnwindSafe(work)).is_err() && !["connection", "test"].contains(&name) {
            std::process::exit(1);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_goes_there_and_back() {
        for text in ["", "a", "ab", "abc", "abcd", "Một bài hát ♫"] {
            assert_eq!(from_base64(&base64(text.as_bytes())), text.as_bytes());
        }
        assert_eq!(base64(b"ab"), "YWI=");
        assert_eq!(base64(b"Man"), "TWFu");
    }

    #[test]
    fn a_hash_is_the_usual_one() {
        assert_eq!(sha256(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert!(is_hex(&random_hex::<16>(), 32) && random_hex::<16>() != random_hex::<16>());
    }

    #[test]
    fn what_has_no_value_is_left_out() {
        let all = fields! { "a": 1, "b": None::<&str>, "c": Some("x") };
        assert_eq!(serde_json::to_string(&all).unwrap(), r#"{"a":1,"c":"x"}"#);
    }
}
