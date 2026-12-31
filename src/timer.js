import fs from 'node:fs';
import os from 'node:os';

// Shuts the PC down later: in so many minutes, or at a time of day. The deck keeps the time itself and not
// Windows, because Windows then closes every program by force, also one with unsaved work.
const MINUTE = 60_000;
const LONGEST = 24 * 60; // minutes
const WARNS_MS = MINUTE; // so long before
const LATE_MS = MINUTE; // the PC slept at that time. Then it doesn't shut down as soon as someone wakes it
const GONE_MS = 3 * MINUTE; // the deck didn't run for so long: the PC was off

const two = (number) => String(number).padStart(2, '0');
const timeOf = (moment, middle = ':') => { const time = new Date(moment); return `${two(time.getHours())}${middle}${two(time.getMinutes())}`; };
const usual = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }); // 23:30 or 11:30 pm, like this PC

export function spell(ms) {
  const all = Math.ceil(ms / MINUTE);
  const [hours, minutes] = [Math.floor(all / 60), all % 60];
  return [hours && `${hours} h`, (minutes || !hours) && `${minutes} min`].filter(Boolean).join(' ');
}

// `in:90` is in 90 minutes, and `at:23:30` the next time that it is half past eleven. Anything else is
// undefined, because the phone could send anything.
export function momentOf(choice, now) {
  const minutes = Number(/^in:(\d{1,4})$/.exec(choice)?.[1]);
  if (minutes) return minutes <= LONGEST ? now + minutes * MINUTE : undefined;
  const [, hour, minute] = /^at:([01]\d|2[0-3]):([0-5]\d)$/.exec(choice) || [];
  if (!hour) return undefined;
  const time = new Date(now);
  time.setHours(hour, minute, 0, 0);
  if (time.getTime() <= now) time.setDate(time.getDate() + 1);
  return time.getTime();
}

// `announce` says on the PC's screen when it shuts down, and `warn` that it does so in some seconds. Both
// return a function that takes that away again.
export function createTimer({ file, shutDown, announce, warn, now = Date.now, startedAt = () => Date.now() - os.uptime() * 1000 }) {
  let show = () => {};
  let log = () => {};
  let until; // when it shuts down
  let since; // when someone chose that
  let last = 'in:60'; // what someone chose last, to begin with the next time
  let shown;
  let seen = 0; // when it was saved last
  let ticking;
  let unsay; // takes away what the PC's screen says about it
  let warned;

  function save() {
    seen = now();
    try {
      fs.writeFileSync(file, JSON.stringify({ last, ...(until && { until, since, seen }) }));
    } catch { /* then it only knows this until it stops */ }
  }
  function lookNow() {
    const timer = { set: Boolean(until), choice: until ? `at:${timeOf(until)}` : last, hour12: usual.resolvedOptions().hour12 };
    // The clock of the PC, for a phone whose own clock is wrong. Worked out anew each time it is sent.
    Object.defineProperty(timer, 'clock', { enumerable: true, get: () => now() - new Date(now()).getTimezoneOffset() * MINUTE });
    return until
      ? { timer, state: 'set', label: `Off at ${usual.format(until)}`, detail: `in ${spell(until - now())}` }
      : { timer, state: 'off' };
  }
  function draw() {
    const look = lookNow();
    const words = JSON.stringify([look.label, look.detail, look.timer.choice]);
    if (words !== shown) show(look);
    shown = words;
  }
  function sayNothing() {
    unsay?.();
    unsay = undefined;
    warned = false;
  }
  // Tomorrow is the furthest that it can be.
  const whenOf = (moment) => `${new Date(moment).getDate() === new Date(now()).getDate() ? '' : 'tomorrow '}at ${usual.format(moment)}`;
  function stop() {
    until = undefined;
    clearInterval(ticking);
    sayNothing();
    save();
    draw();
  }
  function cancel(who) {
    if (!until) return;
    stop();
    log(`The PC doesn't shut down any more: ${who}`);
  }
  async function tick() {
    const left = until - now();
    if (left < -LATE_MS) return cancel('it was asleep at that time');
    if (left <= 0) {
      stop();
      log('The PC shuts down now, as planned');
      try {
        const problem = await shutDown();
        if (problem) log(`It didn't: ${problem}`);
      } catch (error) {
        log(`It didn't: ${error.message}`);
      }
      return undefined;
    }
    if (left <= WARNS_MS && !warned) {
      sayNothing();
      unsay = warn(Math.ceil(left / 1000), () => cancel('someone at the PC said no'));
      warned = true;
    }
    if (now() - seen >= MINUTE) save();
    return draw();
  }
  function begin() {
    clearInterval(ticking);
    ticking = setInterval(tick, 1000);
    ticking.unref?.();
  }

  return {
    tick,
    start(tools) {
      ({ show, log } = tools);
      try {
        const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (momentOf(kept.last, now())) last = kept.last;
        // Only a deck that was restarted goes on. After a restart of the PC nobody expects it any more.
        const goesOn = kept.until > now() && kept.since > startedAt() && now() - kept.seen < GONE_MS;
        if (goesOn) ({ until, since } = kept);
      } catch { /* nothing chosen yet */ }
      if (until) begin();
      draw();
    },
    choose(choice) {
      if (choice === 'cancel') {
        cancel('someone said so on the phone');
        return '';
      }
      const moment = momentOf(choice, now());
      if (!moment) return 'Choose a time';
      sayNothing();
      [until, since, last] = [moment, now(), choice];
      save();
      log(`The PC shuts down at ${timeOf(until)}`);
      if (until - now() > WARNS_MS) unsay = announce(whenOf(until), () => cancel('someone at the PC said no'));
      begin();
      draw();
      return '';
    },
  };
}
