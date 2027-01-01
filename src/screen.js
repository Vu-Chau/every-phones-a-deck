const WAITS_MS = 5000;

// The PC's screen. Normally Windows turns it on for every key and every move of the mouse. Someone can choose
// that it `stays` off then. A small script, the keeper, does that: pc/keep-off.ahk. It ends by itself when
// someone presses Esc.
// - `act` does 'screen-on' or 'screen-off'.
// - `keepOff` turns it off and keeps it off. It returns a function that stops that, and calls `onEnd` at its end.
// - `changed` hears each time the screen goes 'on' or 'off', or undefined when nobody knows.
export function createScreen({ act, keepOff, changed, waits = WAITS_MS }) {
  let real; // what Windows says
  let said;
  let keeper; // { stop, dark }, while there is one
  const followers = new Set();

  // While it is kept off, Windows may turn it on for a moment. That is nothing for the button or the phone.
  const now = () => (keeper?.dark ? 'off' : real);
  function look() {
    if (now() === said) return;
    said = now();
    changed(said);
    for (const follower of [...followers]) follower();
  }
  function stop() {
    keeper?.stop();
    keeper = undefined;
  }
  function keep() {
    const mine = { dark: false };
    keeper = mine;
    mine.stop = keepOff(() => {
      if (keeper !== mine) return;
      keeper = undefined;
      look();
    });
  }
  // Waits until the screen is really like that.
  const becomes = (wanted) => new Promise((resolve, reject) => {
    const done = (finish, value) => {
      clearTimeout(timer);
      followers.delete(follower);
      finish(value);
    };
    const follower = () => { if (now() === wanted) done(resolve); };
    const timer = setTimeout(() => done(reject, new Error(`the screen didn't go ${wanted}`)), waits);
    followers.add(follower);
    follower();
  });

  return {
    reports(state) {
      real = state;
      if (keeper && state === 'off') keeper.dark = true;
      look();
    },
    async toggle(stays) {
      const wanted = now() === 'off' ? 'on' : 'off';
      stop();
      if (wanted === 'off' && stays) keep();
      else await act(`screen-${wanted}`);
      look();
      try {
        await becomes(wanted);
      } catch (error) {
        stop(); // or the mouse and the keyboard would do nothing
        throw error;
      }
    },
  };
}
