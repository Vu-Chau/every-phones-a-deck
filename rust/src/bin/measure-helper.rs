// Only for tools/measure.js. It reads lines: "speakers" answers with the id of some that nobody uses,
// "level" and "volume 40" are about those, and "open" and "close" are about a small window out of sight.
use std::io::{stdin, stdout, BufRead, Write};
use windows::core::{w, Interface, Result, HSTRING};
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::Media::Audio::{eConsole, eRender, Endpoints::IAudioEndpointVolume, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::UI::WindowsAndMessaging::*;

unsafe fn id_of(device: &IMMDevice) -> Result<String> {
    let id = device.GetId()?;
    let text = id.to_string().unwrap_or_default();
    CoTaskMemFree(Some(id.0 as _));
    Ok(text)
}

unsafe fn unused(all: &IMMDeviceEnumerator) -> Result<Option<String>> {
    let usual = id_of(&all.GetDefaultAudioEndpoint(eRender, eConsole)?)?;
    let list = all.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
    for i in 0..list.GetCount()? {
        let id = id_of(&list.Item(i)?)?;
        if id != usual {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

fn main() -> Result<()> {
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let id = unused(&all)?;
        let volume: Option<IAudioEndpointVolume> = match &id {
            Some(id) => Some(all.GetDevice(&HSTRING::from(id.as_str()))?.Activate(CLSCTX_ALL, None)?),
            None => None,
        };
        let mut window: Option<HWND> = None;
        for line in stdin().lock().lines().map_while(|line| line.ok()) {
            let (what, more) = line.split_once(' ').unwrap_or((&line, ""));
            let answer = match (what, &volume) {
                ("speakers", _) => id.clone().unwrap_or_default(),
                ("level", Some(volume)) => (volume.GetMasterVolumeLevelScalar()? * 100.0).round().to_string(),
                ("volume", Some(volume)) => {
                    volume.SetMasterVolumeLevelScalar(more.parse::<f32>().unwrap_or(0.0) / 100.0, std::ptr::null())?;
                    String::new()
                }
                ("open", _) => {
                    let made = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, w!("Static"), w!("Measuring"), WS_POPUP | WS_VISIBLE, -3000, -3000, 10, 10, None, None, None, None)?;
                    window = Some(made);
                    String::new()
                }
                ("close", _) => {
                    if let Some(old) = window.take() {
                        DestroyWindow(old)?;
                    }
                    String::new()
                }
                _ => "?".into(),
            };
            let _ = (WPARAM(0), LPARAM(0), all.as_raw());
            writeln!(stdout(), "{answer}").ok();
            stdout().flush().ok();
        }
    }
    Ok(())
}
