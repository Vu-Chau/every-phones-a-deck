// Finds out what Windows says is playing, the same that Windows shows with its volume. It works for every player that
// tells Windows, such as YouTube Music in a browser or Spotify. Windows says when something changes, so this sleeps
// until then. It only runs while the player is on the phone. Someone can choose that it follows only YouTube Music.
use crate::music::{Music, Playing, Time};
use crate::programs::program_of;
use crate::recent::Cover;
use crate::server::Says;
use crate::util::{clean, now, spawn};
use crate::youtube::link_of;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Arc;
use std::time::{Duration, Instant};
use windows::core::Result;
use windows::Foundation::TypedEventHandler;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionMediaProperties as About,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;

const BIGGEST: u64 = 4_000_000; // bytes, for a picture
const LATER: [u64; 5] = [300, 800, 1500, 3000, 5000]; // a picture often comes a little later than its name
const SAFE: Duration = Duration::from_secs(30); // in case a player forgets to say something

/// Stops it when it is dropped.
pub struct Watching {
    stopped: Arc<AtomicBool>,
    bell: Sender<()>,
}
impl Watching {
    pub fn look_again(&self) {
        let _ = self.bell.send(());
    }
}
impl Drop for Watching {
    fn drop(&mut self) {
        self.stopped.store(true, SeqCst);
        let _ = self.bell.send(());
    }
}
pub fn watch(music: Arc<Music>) -> Watching {
    let (bell, rings) = channel();
    let stopped = Arc::new(AtomicBool::new(false));
    let watching = Watching { stopped: stopped.clone(), bell: bell.clone() };
    spawn("music", move || {
        crate::audio::use_com();
        while !stopped.load(SeqCst) {
            if let Err(problem) = follow(&music, &bell, &rings, &stopped) {
                crate::util::log(format!("Windows doesn't say what plays: {problem}"));
                std::thread::sleep(Duration::from_secs(5));
            }
        }
    });
    watching
}

fn from(session: &Session) -> Option<&'static str> {
    session.SourceAppUserModelId().ok().and_then(|app| program_of(&app.to_string_lossy()))
}
fn runs(session: &Session) -> Result<bool> {
    Ok(session.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing)
}
/// The one that Windows would show, usually what began last. Or only YouTube Music, whatever else plays. That can be
/// there twice, from two profiles of the browser, and then it is the one that plays.
fn session_of(manager: &Manager, only: bool) -> Option<Session> {
    if !only {
        return manager.GetCurrentSession().ok();
    }
    let all: Vec<Session> = manager.GetSessions().ok()?.into_iter().filter(|session| from(session) == Some("youtube-music")).collect();
    all.iter().find(|session| runs(session).unwrap_or(false)).or(all.first()).cloned()
}
fn tell(session: &Session, what: &str) -> Result<bool> {
    match what {
        "previous" => session.TrySkipPreviousAsync()?.join(),
        "next" => session.TrySkipNextAsync()?.join(),
        _ if runs(session)? => session.TryPauseAsync()?.join(),
        _ => session.TryPlayAsync()?.join(),
    }
}
/// 'previous', 'play' or 'next' for YouTube Music alone. A key for music would reach whatever began last.
pub fn press(what: &str) -> Says {
    crate::audio::use_com();
    let done = Manager::RequestAsync().and_then(|manager| manager.join()).and_then(|manager| session_of(&manager, true).map_or(Ok(false), |session| tell(&session, what)));
    Ok(if done.unwrap_or(false) { "" } else { "The player doesn't answer" }.into())
}

/// The player that it follows, and what it tells us.
struct Player {
    session: Session,
    told: [i64; 3],
}
impl Player {
    fn new(session: Session, bell: &Sender<()>) -> Result<Player> {
        let (one, two, three) = (bell.clone(), bell.clone(), bell.clone());
        let told = [
            session.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| { let _ = one.send(()); Ok(()) }))?,
            session.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| { let _ = two.send(()); Ok(()) }))?,
            session.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| { let _ = three.send(()); Ok(()) }))?,
        ];
        Ok(Player { session, told })
    }
}
impl Drop for Player {
    fn drop(&mut self) {
        let _ = self.session.RemoveMediaPropertiesChanged(self.told[0]);
        let _ = self.session.RemovePlaybackInfoChanged(self.told[1]);
        let _ = self.session.RemoveTimelinePropertiesChanged(self.told[2]);
    }
}

#[derive(Default)]
struct Seen {
    said: Option<Option<Playing>>,
    time: Option<Time>,
    picture: Option<Arc<Cover>>,
    pictures: Vec<Instant>, // when to look for a picture again, the last first
}

fn follow(music: &Arc<Music>, bell: &Sender<()>, rings: &Receiver<()>, stopped: &AtomicBool) -> Result<()> {
    let manager = Manager::RequestAsync()?.join()?;
    let (one, two) = (bell.clone(), bell.clone());
    let told = manager.CurrentSessionChanged(&TypedEventHandler::new(move |_, _| { let _ = one.send(()); Ok(()) }))?;
    let came = manager.SessionsChanged(&TypedEventHandler::new(move |_, _| { let _ = two.send(()); Ok(()) }))?;
    let mut player: Option<Player> = None;
    let mut seen = Seen::default();
    let mut link = Link::default();
    loop {
        let session = session_of(&manager, music.follows_only());
        if session.as_ref() != player.as_ref().map(|player| &player.session) {
            player = session.and_then(|session| Player::new(session, bell).ok());
        }
        // When the player has just closed, it can't be asked any more. Windows says so right after.
        let _ = look(music, player.as_ref().map(|player| &player.session), &mut seen);
        link.look(music);

        let soon = seen.pictures.last().into_iter().chain(&link.next).min().map_or(SAFE, |next| next.saturating_duration_since(Instant::now()));
        match rings.recv_timeout(soon.min(SAFE)) {
            Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {}
            Ok(()) => {
                // A player says several things at once. Together they are one look.
                std::thread::sleep(Duration::from_millis(15));
                while rings.try_recv().is_ok() {}
            }
        }
        if stopped.load(SeqCst) {
            break;
        }
    }
    let _ = manager.RemoveCurrentSessionChanged(told);
    let _ = manager.RemoveSessionsChanged(came);
    Ok(())
}

fn look(music: &Music, session: Option<&Session>, seen: &mut Seen) -> Result<()> {
    let (mut playing, mut time, mut about) = (None, None, None);
    if let Some(session) = session {
        let runs = runs(session)?;
        let song = session.TryGetMediaPropertiesAsync()?.join()?;
        let title = clean(&song.Title()?.display().to_string());
        if !title.is_empty() {
            playing = Some(Playing { runs, title, artist: clean(&song.Artist()?.display().to_string()), from: from(session) });
            time = time_of(session, runs).unwrap_or(None);
        }
        about = Some(song);
    }
    if seen.said.as_ref() != Some(&playing) {
        // Another song, and not only a pause.
        let name = |playing: Option<&Playing>| playing.map(|playing| (playing.title.clone(), playing.artist.clone()));
        if seen.said.is_none() || name(seen.said.as_ref().and_then(Option::as_ref)) != name(playing.as_ref()) {
            seen.pictures = LATER.iter().rev().map(|ms| Instant::now() + Duration::from_millis(*ms)).collect();
        }
        music.plays(playing.clone());
        (seen.said, seen.time) = (Some(playing.clone()), None);
    }
    // The phone counts along by itself. It only has to know when that would be wrong, such as after a jump.
    let runs = playing.as_ref().is_some_and(|playing| playing.runs);
    let fits = match (&time, &seen.time) {
        (Some(now), Some(before)) => now.length == before.length && now.rate == before.rate && (now.position - before.position_at(runs, now.at)).abs() <= 1.0,
        (now, before) => now.is_none() && before.is_none(),
    };
    if !fits {
        music.is_at(time);
        seen.time = time;
    }
    if playing.is_none() {
        seen.picture = None;
        seen.pictures.clear();
        return Ok(());
    }
    let picture = about.and_then(|song| picture_of(&song).ok()).and_then(Cover::new);
    let tries = seen.pictures.len();
    seen.pictures.retain(|next| *next > Instant::now());
    // For a moment there can be none, and that only counts when it stays so.
    if picture != seen.picture && (picture.is_some() || (tries > 0 && seen.pictures.is_empty())) {
        music.has_picture(picture.clone());
        seen.picture = picture;
    }
    Ok(())
}

/// A player says where it was at some moment. From then on, it goes on by itself while it plays.
fn time_of(session: &Session, runs: bool) -> Result<Option<Time>> {
    const SECOND: f64 = 10_000_000.0;
    let times = session.GetTimelineProperties()?;
    let begin = times.StartTime()?.duration;
    let length = (times.EndTime()?.duration - begin) as f64 / SECOND;
    if !(1.0..=86_400.0).contains(&length) {
        return Ok(None); // a live programme has no end
    }
    let rate = session.GetPlaybackInfo()?.PlaybackRate().and_then(|rate| rate.Value()).ok().filter(|rate| *rate > 0.0).unwrap_or(1.0);
    let at = now();
    let moment = times.LastUpdatedTime()?.unix_millis();
    let since = (at - moment) as f64 / 1000.0;
    let mut position = (times.Position()?.duration - begin) as f64 / SECOND;
    if runs && since > 0.0 && since < 86_400.0 {
        position += since * rate;
    }
    let round = |value: f64, parts: f64| (value * parts).round() / parts;
    Ok(Some(Time { position: round(position.clamp(0.0, length), 10.0), length: round(length, 10.0), rate: round(rate, 100.0), at }))
}

fn picture_of(song: &About) -> Result<Vec<u8>> {
    let stream = song.Thumbnail()?.OpenReadAsync()?.join()?;
    let size = stream.Size()?;
    let mut data = vec![0; size as usize * usize::from(size <= BIGGEST)];
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    reader.LoadAsync(data.len() as u32)?.join()?;
    reader.ReadBytes(&mut data)?;
    Ok(data)
}

/// Where the song is in YouTube Music. The link comes later than the name, and until then the window still has the one
/// of a song before. So it only counts when it is the same after four more seconds. It is only there while the app shows
/// the song's page, so after half a minute this looks less often.
#[derive(Default)]
struct Link {
    name: Option<(String, String)>, // of the song that it is about
    looks: u32,
    next: Option<Instant>,
    seen: Option<(String, String)>,
    known: Option<((String, String), (String, String))>, // the last link, and the song it was for
}
impl Link {
    fn look(&mut self, music: &Music) {
        let playing = music.now();
        let name = playing.as_ref().map(|playing| (playing.title.clone(), playing.artist.clone()));
        if name != self.name {
            (self.looks, self.seen) = (0, None);
            self.next = name.as_ref().map(|_| Instant::now() + Duration::from_secs(4));
            self.name = name;
        }
        let (Some(next), Some(name), Some(playing)) = (self.next, self.name.clone(), playing) else { return };
        if Instant::now() < next {
            return;
        }
        self.looks += 1;
        self.next = (self.looks < 20).then(|| Instant::now() + Duration::from_secs(if self.looks < 8 { 4 } else { 10 })); // then it stays unknown
        if !playing.runs {
            return;
        }
        let link = link_of(&playing.title);
        let other = self.known.as_ref().is_none_or(|(known, of)| Some(known) != link.as_ref() || *of == name);
        if link.is_some() && link == self.seen && other {
            self.next = None;
            self.known = link.clone().map(|link| (link, name));
            if let Some((id, list)) = link.clone() {
                music.has_link(id, list);
            }
        }
        self.seen = link;
    }
}
