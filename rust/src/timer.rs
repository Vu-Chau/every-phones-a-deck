// Shuts the PC down later: in so many minutes, or at a time of day. The deck keeps the time itself and not Windows,
// because Windows then closes every program by force, also one with unsaved work.
use crate::clock::{from_local, in_halves, local, shifted, usual, DAY, MINUTE};
use crate::server::{Look, Says};
use crate::util::{log, now, spawn, Locked};
use serde_json::{json, Value};
use std::any::Any;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

const LONGEST: i64 = 24 * 60; // minutes
const WARNS: i64 = MINUTE; // so long before
const LATE: i64 = MINUTE; // the PC slept at that time. Then it doesn't shut down as soon as someone wakes it
const GONE: i64 = 3 * MINUTE; // the deck didn't run for so long: the PC was off

pub fn spell(ms: i64) -> String {
    let all = (ms + MINUTE - 1).div_euclid(MINUTE);
    match (all / 60, all % 60) {
        (0, minutes) => format!("{minutes} min"),
        (hours, 0) => format!("{hours} h"),
        (hours, minutes) => format!("{hours} h {minutes} min"),
    }
}

/// `in:90` is in 90 minutes, and `at:23:30` the next time that it is half past eleven. Anything else is nothing,
/// because the phone could send anything.
pub fn moment_of(choice: &str, now: i64) -> Option<i64> {
    let digits = |text: &str, most: usize| (1..=most).contains(&text.len()) && text.bytes().all(|c| c.is_ascii_digit());
    if let Some(minutes) = choice.strip_prefix("in:") {
        return Some(minutes).filter(|minutes| digits(minutes, 4)).and_then(|minutes| minutes.parse().ok()).filter(|minutes| (1..=LONGEST).contains(minutes)).map(|minutes: i64| now + minutes * MINUTE);
    }
    let (hour, minute) = choice.strip_prefix("at:")?.split_once(':')?;
    if hour.len() != 2 || minute.len() != 2 || !digits(hour, 2) || !digits(minute, 2) {
        return None;
    }
    let mut time = local(now);
    (time.wHour, time.wMinute, time.wSecond, time.wMilliseconds) = (hour.parse().ok()?, minute.parse().ok()?, 0, 0);
    if time.wHour > 23 || time.wMinute > 59 {
        return None;
    }
    let today = from_local(&time);
    if today > now {
        return Some(today);
    }
    let next = local(today + DAY); // on the day when the clock changes, that is another hour
    (time.wYear, time.wMonth, time.wDay) = (next.wYear, next.wMonth, next.wDay);
    Some(from_local(&time))
}

pub type OnNo = Box<dyn FnOnce() + Send>;
/// Something on the PC's screen, that goes away when this is dropped.
pub type Shown = Box<dyn Any + Send>;
pub trait Real: Send + Sync {
    fn shut_down(&self) -> Says;
    /// Says on the PC's screen when it shuts down.
    fn announce(&self, when: String, on_no: OnNo) -> Shown;
    /// Says that it does so in some seconds.
    fn warn(&self, seconds: u64, on_no: OnNo) -> Shown;
    fn show(&self, look: Look);
}

#[derive(Default)]
struct State {
    until: Option<i64>, // when it shuts down
    since: i64, // when someone chose that
    last: String, // what someone chose last, to begin with the next time
    seen: i64, // when it was saved last
    drawn: String,
    says: Option<Shown>,
    warned: bool,
    clock: u64, // the number of the one that ticks now
}
pub struct Timer {
    file: PathBuf,
    real: Box<dyn Real>,
    state: Mutex<State>,
    time: fn() -> i64,
    ticks: bool,
}

impl Timer {
    pub fn new(file: PathBuf, real: Box<dyn Real>) -> Arc<Timer> {
        Timer::with(file, real, now, true)
    }
    fn with(file: PathBuf, real: Box<dyn Real>, time: fn() -> i64, ticks: bool) -> Arc<Timer> {
        Arc::new(Timer { file, real, state: Mutex::new(State { last: "in:60".into(), ..Default::default() }), time, ticks })
    }
    /// Goes on with what was planned. Only a deck that was restarted does. After a restart of the PC nobody expects it
    /// any more.
    pub fn start(self: &Arc<Timer>, pc_started: i64) {
        let now = (self.time)();
        let kept: Value = std::fs::read_to_string(&self.file).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default();
        let goes_on = {
            let mut state = self.state.hold();
            if let Some(last) = kept["last"].as_str().filter(|last| moment_of(last, now).is_some()) {
                state.last = last.into();
            }
            if let (Some(until), Some(since), Some(seen)) = (kept["until"].as_i64(), kept["since"].as_i64(), kept["seen"].as_i64()) {
                if until > now && since > pc_started && now - seen < GONE {
                    (state.until, state.since, state.seen) = (Some(until), since, seen);
                }
            }
            state.until.is_some()
        };
        if goes_on {
            self.begin();
        }
        self.draw(&mut self.state.hold());
    }
    fn save(&self, state: &mut State) {
        state.seen = (self.time)();
        let mut all = json!({ "last": state.last });
        if let Some(until) = state.until {
            all = json!({ "last": state.last, "until": until, "since": state.since, "seen": state.seen });
        }
        let _ = std::fs::write(&self.file, all.to_string()); // otherwise it only knows this until it stops
    }
    fn draw(&self, state: &mut State) {
        let now = (self.time)();
        let choice = state.until.map_or(state.last.clone(), |until| { let time = local(until); format!("at:{:02}:{:02}", time.wHour, time.wMinute) });
        let mut look = crate::fields! { "timer": json!({ "set": state.until.is_some(), "choice": choice, "hour12": in_halves() }), "state": if state.until.is_some() { "set" } else { "off" } };
        if let Some(until) = state.until {
            look.insert("label".into(), format!("Off at {}", usual(until)).into());
            look.insert("detail".into(), format!("in {}", spell(until - now)).into());
        }
        let drawn = Value::from(look.clone()).to_string();
        if drawn != state.drawn {
            state.drawn = drawn;
            // The clock of the PC, for a phone whose own clock is wrong.
            let time = self.time;
            self.real.show(Look { fields: look, live: Some(Arc::new(move |look| look["timer"]["clock"] = shifted(time()).into())) });
        }
    }
    fn stop(&self, state: &mut State) {
        state.until = None;
        state.clock += 1;
        state.says = None;
        state.warned = false;
        self.save(state);
        self.draw(state);
    }
    fn cancel(&self, who: &str) {
        let mut state = self.state.hold();
        if state.until.is_some() {
            self.stop(&mut state);
            log(format!("The PC doesn't shut down any more: {who}"));
        }
    }
    fn on_no(self: &Arc<Timer>) -> OnNo {
        let timer = self.clone();
        Box::new(move || timer.cancel("someone at the PC said no"))
    }
    fn begin(self: &Arc<Timer>) {
        let mine = {
            let mut state = self.state.hold();
            state.clock += 1;
            state.clock
        };
        if !self.ticks {
            return;
        }
        let timer = self.clone();
        spawn("timer", move || loop {
            std::thread::sleep(Duration::from_secs(1));
            if timer.state.hold().clock != mine {
                return;
            }
            timer.tick();
        });
    }
    fn tick(self: &Arc<Timer>) {
        let now = (self.time)();
        let mut state = self.state.hold();
        let Some(until) = state.until else { return };
        let left = until - now;
        if left < -LATE {
            drop(state);
            return self.cancel("it was asleep at that time");
        }
        if left <= 0 {
            self.stop(&mut state);
            drop(state);
            log("The PC shuts down now, as planned");
            match self.real.shut_down() {
                Ok(problem) if problem == "" => {}
                Ok(problem) => log(format!("It didn't: {}", problem.as_str().unwrap_or_default())),
                Err(problem) => log(format!("It didn't: {problem}")),
            }
            return;
        }
        if left <= WARNS && !state.warned {
            state.says = None;
            state.says = Some(self.real.warn(((left + 999) / 1000) as u64, self.on_no()));
            state.warned = true;
        }
        if now - state.seen >= MINUTE {
            self.save(&mut state);
        }
        self.draw(&mut state);
    }
    pub fn choose(self: &Arc<Timer>, choice: &str) -> Says {
        if choice == "cancel" {
            self.cancel("someone said so on the phone");
            return Ok("".into());
        }
        let now = (self.time)();
        let Some(moment) = moment_of(choice, now) else { return Ok("Choose a time".into()) };
        {
            let mut state = self.state.hold();
            state.says = None;
            state.warned = false;
            (state.until, state.since, state.last) = (Some(moment), now, choice.into());
            self.save(&mut state);
            let time = local(moment);
            log(format!("The PC shuts down at {:02}:{:02}", time.wHour, time.wMinute));
            if moment - now > WARNS {
                // Tomorrow is the furthest that it can be.
                let day = if time.wDay == local(now).wDay { "" } else { "tomorrow " };
                state.says = Some(self.real.announce(format!("{day}at {}", usual(moment)), self.on_no()));
            }
        }
        self.begin();
        self.draw(&mut self.state.hold());
        Ok("".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicI64, Ordering::SeqCst};

    static TIME: AtomicI64 = AtomicI64::new(0);
    fn time() -> i64 {
        TIME.load(SeqCst)
    }
    fn at(hour: u16, minute: u16) -> i64 {
        let mut day = local(1_750_000_000_000);
        (day.wHour, day.wMinute, day.wSecond, day.wMilliseconds) = (hour, minute, 0, 0);
        from_local(&day)
    }

    #[test]
    fn it_understands_only_what_it_should() {
        let now = at(22, 0);
        assert_eq!(moment_of("in:90", now), Some(now + 90 * MINUTE));
        assert_eq!(moment_of("at:23:30", now), Some(now + 90 * MINUTE));
        assert_eq!(moment_of("at:21:00", now), Some(now + 23 * 60 * MINUTE));
        assert_eq!(moment_of("at:22:00", now), Some(now + DAY));
        for wrong in ["", "in:0", "in:1441", "in:-5", "in:1e3", "at:24:00", "at:9:30", "at:12:60", "now", "in:90 /f", "in:+9", "at:+1:30"] {
            assert_eq!(moment_of(wrong, now), None, "{wrong}");
        }
        assert_eq!([spell(30_000), spell(60 * MINUTE), spell(90 * MINUTE + 1)], ["1 min", "1 h", "1 h 31 min"]);
    }

    #[derive(Default)]
    struct Pc {
        did: Arc<Mutex<Vec<String>>>,
        no: Arc<Mutex<Option<OnNo>>>,
    }
    struct Gone(Arc<Mutex<Vec<String>>>);
    impl Drop for Gone {
        fn drop(&mut self) {
            self.0.hold().push("gone".into());
        }
    }
    impl Real for Pc {
        fn shut_down(&self) -> Says {
            self.did.hold().push("SHUT DOWN".into());
            Ok("".into())
        }
        fn announce(&self, when: String, on_no: OnNo) -> Shown {
            self.did.hold().push(format!("says {}", when.split(' ').next().unwrap()));
            *self.no.hold() = Some(on_no);
            Box::new(Gone(self.did.clone()))
        }
        fn warn(&self, seconds: u64, on_no: OnNo) -> Shown {
            self.did.hold().push(format!("warns {seconds}"));
            *self.no.hold() = Some(on_no);
            Box::new(Gone(self.did.clone()))
        }
        fn show(&self, look: Look) {
            self.did.hold().push(format!("{} {}", look.fields["state"].as_str().unwrap(), look.fields.get("detail").and_then(Value::as_str).unwrap_or("-")));
        }
    }

    // One test, because they all turn the same clock.
    #[test]
    fn it_warns_and_then_shuts_down_and_a_no_stops_it() {
        let folder = std::env::temp_dir().join(format!("deck-timer-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let file = folder.join("timer.json");
        let (pc, did) = (Pc::default(), Arc::new(Mutex::new(vec![])));
        let no = pc.no.clone();
        let timer = Timer::with(file.clone(), Box::new(Pc { did: did.clone(), no: no.clone() }), time, false);
        let said = || std::mem::take(&mut *did.hold()).join(", ");
        let start = at(20, 0);
        let later = |ms: i64| TIME.store(start + ms, SeqCst);
        later(0);
        timer.start(0);
        assert_eq!(said(), "off -");
        timer.choose("in:10").unwrap();
        assert_eq!(said(), "says at, set in 10 min");
        later(4 * MINUTE);
        timer.tick();
        assert_eq!(said(), "set in 6 min");
        later(9 * MINUTE + 1);
        timer.tick();
        timer.tick();
        assert_eq!(said(), "gone, warns 60, set in 1 min");
        later(10 * MINUTE);
        timer.tick();
        timer.tick();
        assert_eq!(said(), "gone, off -, SHUT DOWN");

        timer.choose("in:30").unwrap();
        let stop = no.hold().take().unwrap();
        said();
        stop();
        assert_eq!(said(), "gone, off -");
        timer.choose("in:30").unwrap();
        timer.choose("cancel").unwrap();
        timer.tick();
        assert!(!said().contains("SHUT"));

        // Asleep at that time
        timer.choose("in:5").unwrap();
        said();
        later(20 * MINUTE);
        timer.tick();
        assert_eq!(said(), "gone, off -");

        // A deck that is restarted goes on, but not after a restart of the PC, and not when it was away for long.
        timer.choose("in:60").unwrap();
        said();
        let again = |pc_started: i64| {
            Timer::with(file.clone(), Box::new(Pc { did: did.clone(), no: Arc::default() }), time, false).start(pc_started);
            said()
        };
        assert_eq!(again(0), "set in 1 h");
        assert_eq!(again(time() + 1), "off -");
        later(24 * MINUTE);
        assert_eq!(again(0), "off -");
        std::fs::remove_dir_all(folder).unwrap();
    }
}
