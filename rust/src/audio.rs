// The microphones and speakers that Windows knows, and the PC's volume.
use crate::util::{spawn, Locked};
use std::sync::{Arc, Mutex, OnceLock};
use windows::core::{implement, interface, IUnknown, Result, GUID, HRESULT, HSTRING, PCWSTR};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::Endpoints::{IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl};
use windows::Win32::Media::Audio::{
    eCapture, eConsole, eRender, EDataFlow, ERole, IMMDevice, IMMDeviceEnumerator, IMMNotificationClient, IMMNotificationClient_Impl, MMDeviceEnumerator, AUDIO_VOLUME_NOTIFICATION_DATA, DEVICE_STATE, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ};

thread_local! { static READY: () = { let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }; }; }
/// Every part that asks Windows' larger services something does this first. Doing it again costs nothing.
pub fn use_com() {
    READY.with(|_| {});
}

pub const SPEAKERS: EDataFlow = eRender;
pub const MICROPHONES: EDataFlow = eCapture;

fn devices() -> Result<IMMDeviceEnumerator> {
    use_com();
    unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
}

pub struct Device {
    device: IMMDevice,
    pub id: String,
}
impl Device {
    fn new(device: IMMDevice) -> Result<Device> {
        let id = unsafe {
            let id = device.GetId()?;
            let text = id.to_string().unwrap_or_default();
            CoTaskMemFree(Some(id.0 as _));
            text
        };
        Ok(Device { device, id })
    }
    pub fn name(&self) -> String {
        let read = || unsafe { Ok::<_, windows::core::Error>(self.device.OpenPropertyStore(STGM_READ)?.GetValue(&PKEY_Device_FriendlyName)?.to_string()) };
        read().unwrap_or_default()
    }
    pub fn volume(&self) -> Result<Volume> {
        Ok(Volume(unsafe { self.device.Activate(CLSCTX_ALL, None)? }))
    }
}

/// All that are plugged in and enabled.
pub fn active(kind: EDataFlow) -> Result<Vec<Device>> {
    unsafe {
        let list = devices()?.EnumAudioEndpoints(kind, DEVICE_STATE_ACTIVE)?;
        (0..list.GetCount()?).map(|i| Device::new(list.Item(i)?)).collect()
    }
}
pub fn usual(kind: EDataFlow) -> Result<Device> {
    Device::new(unsafe { devices()?.GetDefaultAudioEndpoint(kind, eConsole)? })
}
/// The speakers whose volume the deck shows and changes. tools/measure.js takes some that nobody uses.
pub fn speakers() -> Result<Device> {
    static TEST: OnceLock<Option<String>> = OnceLock::new();
    match TEST.get_or_init(|| std::env::var("DECK_TEST_SPEAKERS").ok()) {
        Some(id) => Device::new(unsafe { devices()?.GetDevice(&HSTRING::from(id.as_str()))? }),
        None => usual(SPEAKERS),
    }
}

#[derive(Clone)]
pub struct Volume(IAudioEndpointVolume);
impl Volume {
    pub fn level(&self) -> Result<i32> {
        Ok((unsafe { self.0.GetMasterVolumeLevelScalar()? } * 100.0).round() as i32)
    }
    pub fn set_level(&self, level: i32) -> Result<()> {
        unsafe { self.0.SetMasterVolumeLevelScalar(level.clamp(0, 100) as f32 / 100.0, std::ptr::null()) }
    }
    pub fn muted(&self) -> Result<bool> {
        Ok(unsafe { self.0.GetMute()? }.as_bool())
    }
    pub fn set_muted(&self, muted: bool) -> Result<()> {
        unsafe { self.0.SetMute(muted, std::ptr::null()) }
    }
}

/// Mutes every microphone, or turns them all back on when none was left on. Returns whether they are muted now, or
/// nothing when there are none.
pub fn toggle_microphones() -> Result<Option<bool>> {
    let all: Vec<Volume> = active(MICROPHONES)?.iter().map(Device::volume).collect::<Result<_>>()?;
    if all.is_empty() {
        return Ok(None);
    }
    let mute = all.iter().any(|one| !one.muted().unwrap_or(true));
    for one in &all {
        one.set_muted(mute)?;
    }
    Ok(Some(mute))
}

/// Which of the given parts of names the usual microphone matches: 1, 2, ... or 0 for none.
pub fn usual_microphone(parts: &[String]) -> usize {
    let name = usual(MICROPHONES).map(|one| one.name().to_lowercase()).unwrap_or_default();
    parts.iter().position(|part| !name.is_empty() && name.contains(&part.to_lowercase())).map_or(0, |at| at + 1)
}

// Microsoft doesn't document this part. Common sound-switching tools use the same call. The others before it only
// keep its place in the list.
#[interface("f8679f50-850a-41cf-9c72-430f290290c8")]
unsafe trait IPolicyConfig: IUnknown {
    unsafe fn a(&self) -> HRESULT;
    unsafe fn b(&self) -> HRESULT;
    unsafe fn c(&self) -> HRESULT;
    unsafe fn d(&self) -> HRESULT;
    unsafe fn e(&self) -> HRESULT;
    unsafe fn f(&self) -> HRESULT;
    unsafe fn g(&self) -> HRESULT;
    unsafe fn h(&self) -> HRESULT;
    unsafe fn i(&self) -> HRESULT;
    unsafe fn j(&self) -> HRESULT;
    unsafe fn SetDefaultEndpoint(&self, id: PCWSTR, role: ERole) -> HRESULT;
}
const POLICY: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

/// Makes the connected device with this id the usual one, also for calls. False when it isn't connected.
pub fn use_device(kind: EDataFlow, right: impl Fn(&Device) -> bool) -> Result<bool> {
    let Some(device) = active(kind)?.into_iter().find(right) else { return Ok(false) };
    let id = HSTRING::from(device.id.as_str());
    unsafe {
        let policy: IPolicyConfig = CoCreateInstance(&POLICY, None, CLSCTX_ALL)?;
        for role in 0..3 {
            policy.SetDefaultEndpoint(PCWSTR(id.as_ptr()), ERole(role)).ok()?;
        }
    }
    Ok(true)
}

// ---- Windows tells when something changes. It calls from a part of its own, so this only passes it on.

type Call = Arc<dyn Fn(Change) + Send + Sync>;
#[derive(Clone, Copy, PartialEq)]
pub enum Change {
    Level,
    Devices,
}

#[implement(IAudioEndpointVolumeCallback)]
struct OnLevel(Call);
impl IAudioEndpointVolumeCallback_Impl for OnLevel_Impl {
    fn OnNotify(&self, _: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> Result<()> {
        (self.0)(Change::Level);
        Ok(())
    }
}
#[implement(IMMNotificationClient)]
struct OnDevices(Call);
impl IMMNotificationClient_Impl for OnDevices_Impl {
    fn OnDeviceStateChanged(&self, _: &PCWSTR, _: DEVICE_STATE) -> Result<()> {
        (self.0)(Change::Devices);
        Ok(())
    }
    fn OnDeviceAdded(&self, _: &PCWSTR) -> Result<()> {
        (self.0)(Change::Devices);
        Ok(())
    }
    fn OnDeviceRemoved(&self, _: &PCWSTR) -> Result<()> {
        (self.0)(Change::Devices);
        Ok(())
    }
    fn OnDefaultDeviceChanged(&self, _: EDataFlow, _: ERole, _: &PCWSTR) -> Result<()> {
        (self.0)(Change::Devices);
        Ok(())
    }
    fn OnPropertyValueChanged(&self, _: &PCWSTR, _: &PROPERTYKEY) -> Result<()> {
        Ok(())
    }
}

/// A volume whose changes we hear about, for as long as this is kept.
struct Followed {
    volume: Volume,
    told: IAudioEndpointVolumeCallback,
}
impl Followed {
    fn new(device: &Device, call: &Call) -> Result<Followed> {
        let volume = device.volume()?;
        let told: IAudioEndpointVolumeCallback = OnLevel(call.clone()).into();
        unsafe { volume.0.RegisterControlChangeNotify(&told)? };
        Ok(Followed { volume, told })
    }
}
impl Drop for Followed {
    fn drop(&mut self) {
        let _ = unsafe { self.volume.0.UnregisterControlChangeNotify(&self.told) };
    }
}

/// How the sound of the PC is right now, in the words that the buttons use.
#[derive(Default, Clone, PartialEq)]
pub struct Sound {
    pub mics: String,     // "on", "muted" or "none"
    pub default: String,  // which microphone from the settings is the usual one, 0 for another
    pub level: String,    // "40" or "40 muted"
    pub speakers: String, // the id of the usual ones, then the id and the name of each, with tabs between them
}

/// Calls `tell` at the start, and again after each change that someone can see.
pub fn follow(names: Vec<String>, tell: impl Fn(&Sound) + Send + 'static) {
    spawn("sound", move || {
        let (send, changes) = std::sync::mpsc::channel();
        let send = Mutex::new(send);
        let call: Call = Arc::new(move |change| { let _ = send.hold().send(change); });
        let register = || -> Result<_> {
            let (all, told): (_, IMMNotificationClient) = (devices()?, OnDevices(call.clone()).into());
            unsafe { all.RegisterEndpointNotificationCallback(&told) }?;
            Ok((all, told))
        };
        let mut told = None;
        let (mut sound, mut said) = (Sound::default(), Sound::default());
        let (mut mics, mut out): (Vec<Followed>, Option<Followed>) = (vec![], None);
        let (mut anew, mut again) = (true, 0);
        loop {
            if anew {
                // While one is plugged in or out, or right after the sign-in, Windows can't say for a moment. Then it
                // looks once more.
                told = told.or_else(|| register().ok());
                let all = active(MICROPHONES).and_then(|all| all.iter().map(|one| Followed::new(one, &call)).collect());
                let ok = all.is_ok() && told.is_some();
                mics = all.unwrap_or_default();
                out = speakers().and_then(|one| Followed::new(&one, &call)).ok();
                sound.default = usual_microphone(&names).to_string();
                let mut line = usual(SPEAKERS).map(|one| one.id).unwrap_or_default();
                for one in active(SPEAKERS).unwrap_or_default() {
                    line += &format!("\t{}\t{}", one.id, one.name().replace('\t', " "));
                }
                sound.speakers = line;
                if !ok {
                    again = again.max(1);
                }
            }
            sound.mics = if mics.is_empty() { "none" } else if mics.iter().all(|one| one.volume.muted().unwrap_or(true)) { "muted" } else { "on" }.into();
            if let Some(Followed { volume, .. }) = &out {
                if let (Ok(level), Ok(muted)) = (volume.level(), volume.muted()) {
                    sound.level = format!("{level}{}", if muted { " muted" } else { "" });
                }
            }
            if sound != said {
                tell(&sound);
                said = sound.clone();
            }
            // After a change of the devices it looks twice more, because some of them take a moment.
            let first = if again > 0 {
                again -= 1;
                changes.recv_timeout(std::time::Duration::from_millis(600)).unwrap_or(Change::Devices)
            } else {
                match changes.recv() {
                    Ok(Change::Devices) => {
                        again = 2;
                        Change::Devices
                    }
                    Ok(change) => change,
                    Err(_) => return,
                }
            };
            anew = first == Change::Devices;
            while let Ok(more) = changes.try_recv() {
                anew |= more == Change::Devices;
            }
        }
    });
}
