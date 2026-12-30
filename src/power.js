// Shut down, restart or sleep. The first two begin with a notice on the PC's screen, and some seconds in
// which someone can stop it: there, or with a tap on the phone.
const SECONDS = 10;
const SHOWS_MS = 5000; // how long the button then says what happens
const GOING = { 'shut-down': 'Shutting down', restart: 'Restarting' };
const CHOICES = {
  question: 'What should the PC do?',
  opens: true, // a tap opens these, because the button has nothing else to do
  list: [{ id: 'shut-down', label: 'Shut down' }, { id: 'restart', label: 'Restart' }, { id: 'sleep', label: 'Sleep' }],
};

// `act` really does it, and returns what to say. `warn` shows the notice, and returns a function that
// takes it away.
export function createPower({ act, warn, later = setTimeout, notLater = clearTimeout }) {
  let show = () => {};
  let log = () => {};
  let waiting; // { timer, unwarn }, while there is still time to stop it
  let telling;

  const rest = (says) => show({ choices: CHOICES, ...(says && { label: says }) });
  function stop() {
    notLater(waiting.timer);
    waiting.unwarn();
    waiting = undefined;
  }
  function cancel(who) {
    if (!waiting) return;
    stop();
    rest();
    log(`The PC stays on: ${who}`);
  }
  async function go(what) {
    stop();
    log(`${GOING[what]} now`);
    const says = await act(what).catch((error) => error.message);
    log(says);
    rest(says);
    telling = later(() => { if (!waiting) rest(); }, SHOWS_MS);
  }

  return {
    start(tools) {
      ({ show, log } = tools);
      rest();
    },
    // A tap only does something while the PC is about to go.
    tap: async () => {
      if (!waiting) return 'Choose one';
      cancel('someone said so on the phone');
      return 'The PC stays on';
    },
    async choose(what) {
      if (!CHOICES.list.some(({ id }) => id === what)) return 'Nothing to choose';
      if (waiting) return 'It is already on its way';
      if (!GOING[what]) return act(what);
      notLater(telling);
      log(`${GOING[what]} in ${SECONDS} seconds`);
      waiting = {
        unwarn: warn(what, SECONDS, () => cancel('someone at the PC said no')),
        timer: later(() => go(what), SECONDS * 1000),
      };
      show({ state: 'set', label: GOING[what], detail: 'Tap to stop' });
      return '';
    },
  };
}
