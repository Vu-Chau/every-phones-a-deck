// Shut down, restart or sleep. The first two begin with a notice on the PC's screen, and some seconds in which
// someone can stop it: there, or with a tap on the phone.
use crate::server::{Look, Says};
use crate::timer::{OnNo, Shown};
use crate::util::{log, spawn, Locked};
use serde_json::json;
use std::sync::{Arc, Mutex};
use std::time::Duration;

const SECONDS: u64 = 3;
const SHOWS: Duration = Duration::from_secs(5); // how long the button then says what happens

pub trait Real: Send + Sync {
    /// Really does it, and returns what to say.
    fn act(&self, what: &str) -> Says;
    fn warn(&self, what: &str, seconds: u64, on_no: OnNo) -> Shown;
    fn show(&self, look: Look);
}
#[derive(Default)]
struct State {
    notice: Option<Shown>, // while there is still time to stop it
    turn: u64,
}
pub struct Power {
    real: Box<dyn Real>,
    state: Mutex<State>,
    second: Duration,
}

fn going(what: &str) -> Option<&'static str> {
    match what {
        "shut-down" => Some("Shutting down"),
        "restart" => Some("Restarting"),
        _ => None,
    }
}

impl Power {
    pub fn new(real: Box<dyn Real>) -> Arc<Power> {
        Power::with(real, Duration::from_secs(1))
    }
    fn with(real: Box<dyn Real>, second: Duration) -> Arc<Power> {
        Arc::new(Power { real, state: Mutex::default(), second })
    }
    pub fn rest(&self, says: Option<&str>) {
        let choices = json!({
            "question": "What should the PC do?",
            "opens": true, // a tap opens these, because the button has nothing else to do
            "list": [{ "id": "shut-down", "label": "Shut down" }, { "id": "restart", "label": "Restart" }, { "id": "sleep", "label": "Sleep" }],
        });
        self.real.show(crate::fields! { "choices": choices, "label": says }.into());
    }
    fn cancel(&self, who: &str) -> bool {
        {
            let mut state = self.state.hold();
            if state.notice.take().is_none() {
                return false;
            }
            state.turn += 1;
        }
        self.rest(None);
        log(format!("The PC stays on: {who}"));
        true
    }
    /// A tap only does something while the PC is about to go.
    pub fn tap(&self) -> Says {
        Ok(if self.cancel("someone said so on the phone") { "The PC stays on" } else { "Choose one" }.into())
    }
    pub fn choose(self: &Arc<Power>, what: &str) -> Says {
        let Some(words) = going(what) else { return if what == "sleep" { self.real.act(what) } else { Ok("Nothing to choose".into()) } };
        let mine = {
            let mut state = self.state.hold();
            if state.notice.is_some() {
                return Ok("It is already on its way".into());
            }
            state.turn += 1;
            let me = self.clone();
            state.notice = Some(self.real.warn(what, SECONDS, Box::new(move || { me.cancel("someone at the PC said no"); })));
            state.turn
        };
        log(format!("{words} in {SECONDS} seconds"));
        self.real.show(crate::fields! { "state": "set", "label": words, "detail": "Tap to stop" }.into());
        let (me, what) = (self.clone(), what.to_string());
        spawn("power", move || {
            std::thread::sleep(me.second * SECONDS as u32);
            {
                let mut state = me.state.hold();
                if state.turn != mine {
                    return;
                }
                state.notice = None;
            }
            log(format!("{words} now"));
            let says = me.real.act(&what).map_or_else(|problem| problem, |says| says.as_str().unwrap_or_default().into());
            log(&says);
            me.rest(Some(&says));
            std::thread::sleep(SHOWS.min(me.second * 5));
            if me.state.hold().turn == mine {
                me.rest(None);
            }
        });
        Ok("".into())
    }
}

/// What to say when it works.
pub fn says(what: &str, done: Says) -> Says {
    let words = going(what).unwrap_or("Going to sleep");
    done.map(|says| if says == "" { words.into() } else { says })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    struct Pc(Arc<Mutex<Vec<String>>>, Arc<Mutex<Option<OnNo>>>);
    impl Real for Pc {
        fn act(&self, what: &str) -> Says {
            self.0.hold().push(format!("DID {what}"));
            says(what, Ok("".into()))
        }
        fn warn(&self, what: &str, seconds: u64, on_no: OnNo) -> Shown {
            self.0.hold().push(format!("warns {what} {seconds}"));
            *self.1.hold() = Some(on_no);
            Box::new(())
        }
        fn show(&self, look: Look) {
            self.0.hold().push(look.fields.get("label").and_then(Value::as_str).unwrap_or("choices").into());
        }
    }

    #[test]
    fn someone_can_stop_it_in_time() {
        let (did, no) = (Arc::new(Mutex::new(vec![])), Arc::new(Mutex::new(None)));
        let power = Power::with(Box::new(Pc(did.clone(), no.clone())), Duration::from_millis(20));
        let said = || std::mem::take(&mut *did.hold()).join(", ");
        let wait = |ms| std::thread::sleep(Duration::from_millis(ms));

        power.choose("shut-down").unwrap();
        assert_eq!(power.choose("restart").unwrap(), "It is already on its way");
        assert_eq!(power.tap().unwrap(), "The PC stays on");
        wait(150);
        assert_eq!(said(), "warns shut-down 3, Shutting down, choices");

        power.choose("restart").unwrap();
        let stop = no.hold().take().unwrap();
        stop();
        wait(150);
        assert_eq!(said(), "warns restart 3, Restarting, choices");

        power.choose("restart").unwrap();
        wait(400);
        assert_eq!(said(), "warns restart 3, Restarting, DID restart, Restarting, choices");
        assert_eq!(power.tap().unwrap(), "Choose one");
        assert_eq!(power.choose("sleep").unwrap(), "Going to sleep");
        assert_eq!(power.choose("format").unwrap(), "Nothing to choose");
        assert_eq!(said(), "DID sleep");
    }
}
