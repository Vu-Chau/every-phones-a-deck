// The panel of "Shut down later": how long from now, or at what time. Each of the two follows the other.
// The PC gets the one that was touched last, so "at 11:30 pm" stays that, however long someone takes.
const MINUTE = 60_000;
const DAY = 24 * 60; // minutes
const STEP = 5;
const HOLD_MS = 450; // then a held button goes on by itself
const REPEAT_MS = 110;

const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
const two = (number) => String(number).padStart(2, '0');
const localTime = () => Date.now() - new Date().getTimezoneOffset() * MINUTE;
const spell = (all) => [Math.floor(all / 60) && `${Math.floor(all / 60)} h`, (all % 60 || all < 60) && `${all % 60} min`].filter(Boolean).join(' ');
// The next or the one before of 0, 5, 10 and so on, also from a number in between
const stepped = (value, by) => (Math.abs(by) !== STEP ? value + by : by > 0 ? Math.floor(value / STEP) * STEP + STEP : Math.ceil(value / STEP) * STEP - STEP);

// How far the PC's clock is ahead of the phone's. To be asked as soon as the PC's time arrives.
export const aheadOf = ({ clock }) => clock - localTime();

// Returns { element, main, choice, stop }. `main` is the button that says what will happen.
export function makeTimer({ choice: last, hour12 }, ahead) {
  const [, kindLast, first, second] = /^(in|at):(\d+)(?::(\d+))?$/.exec(last);
  let kind = kindLast; // the one that was touched last: 'in' or 'at'
  let value = kind === 'in' ? Number(first) : Number(first) * 60 + Number(second); // minutes, or the minute of the day
  const format = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12, timeZone: 'UTC' });
  const spellTime = (minute) => format.format(minute * MINUTE);

  const nowInDay = () => ((localTime() + ahead) / MINUTE) % DAY;
  const left = () => (kind === 'in' ? value : Math.ceil(value > nowInDay() ? value - nowInDay() : value - nowInDay() + DAY));
  const time = () => (kind === 'at' ? value : Math.floor(nowInDay() + value) % DAY);

  const element = make('div', 'dials');
  const main = make('button', 'strong');
  const dials = {};
  for (const [name, title] of [['in', 'In'], ['at', 'At']]) {
    const dial = make('div', 'dial');
    const big = make('output', 'big');
    const words = make('span', 'title', title);
    dial.append(words, big);
    for (const [label, by] of [['− 1 h', -60], ['+ 1 h', 60], ['− 5 min', -STEP], ['+ 5 min', STEP]]) {
      const button = make('button', 'step', label);
      button.type = 'button';
      stepBy(button, () => change(name, by));
      dial.append(button);
    }
    element.append(dial);
    dials[name] = { dial, big, title: words };
  }

  function change(name, by) {
    if (name === 'in') value = Math.max(STEP, Math.min(stepped(left(), by), DAY - STEP));
    else value = (stepped(time(), by) + DAY) % DAY;
    kind = name;
    draw();
  }
  function draw() {
    dials.in.big.textContent = spell(left());
    const tomorrow = time() < nowInDay();
    dials.at.big.textContent = spellTime(time());
    dials.at.title.textContent = tomorrow ? 'Tomorrow' : 'At';
    for (const name of ['in', 'at']) dials[name].dial.classList.toggle('chosen', name === kind);
    main.textContent = kind === 'in' ? `Shut down in ${spell(value)}` : `Shut down ${tomorrow ? 'tomorrow ' : ''}at ${spellTime(value)}`;
  }
  draw();
  const ticking = setInterval(draw, 1000); // the one that follows moves on
  return {
    element,
    main,
    choice: () => (kind === 'in' ? `in:${value}` : `at:${two(Math.floor(value / 60))}:${two(value % 60)}`),
    stop: () => clearInterval(ticking),
  };
}

// One step for each tap, and many while a finger stays on it.
function stepBy(button, step) {
  let waiting;
  let repeating;
  let held = false;
  const letGo = () => { clearTimeout(waiting); clearInterval(repeating); };
  button.addEventListener('pointerdown', () => {
    letGo();
    held = false;
    waiting = setTimeout(() => {
      held = true;
      repeating = setInterval(() => (button.isConnected ? step() : letGo()), REPEAT_MS);
    }, HOLD_MS);
  });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(name, letGo);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('click', () => {
    if (!held) step();
    held = false;
  });
}
