// Shows each small window on the real screen for a moment, to look at it. It changes nothing on the PC, and only runs
// when someone asks for it: cargo test --lib looks -- --ignored
use crate::notice::{note, notice, Kind};
use crate::volume_bar::{self, Song};
use std::time::Duration;

#[test]
#[ignore = "it shows windows on the screen"]
fn looks() {
    let wait = |seconds: f32| std::thread::sleep(Duration::from_secs_f32(seconds));
    let _ = unsafe { windows::Win32::UI::HiDpi::SetProcessDpiAwarenessContext(windows::Win32::UI::HiDpi::DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
    crate::ui::start(|_| {}, |_| {});
    crate::audio::follow(vec![], |sound| crate::board::changed("volume", &sound.level));
    note("Microphones muted");
    for kind in [Kind::Later("at 11:30 pm".into()), Kind::Restart, Kind::ShutDown] {
        let _shown = notice(kind, 10, || {});
        wait(1.6);
    }
    wait(0.5);
    let picture = std::fs::read(crate::tests::project().join("public").join("icon-512.png")).unwrap();
    volume_bar::show(Some(Song { title: "A song with a rather long name that has no space".into(), artist: "Someone & Friends, Đường về nhà".into(), picture: Some(picture.into()) }), None);
    wait(1.5);
    volume_bar::show(Some(Song { title: "Short".into(), artist: "Someone".into(), picture: None }), Some("youtube"));
    wait(1.5);
    volume_bar::show(None, Some("amber"));
    wait(4.0);
}
