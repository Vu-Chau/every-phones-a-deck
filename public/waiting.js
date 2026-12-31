// What the page says while the PC isn't there. In our app it has a button that turns the PC on. Only the
// app can send the signal for that, so the page opens an address that the app catches, and the app
// answers with an event.
const PATIENCE_MS = 90 * 1000; // for the PC to start, before it can be tried again
const canSend = Number(/PhoneDeckApp\/(\d+)/.exec(navigator.userAgent)?.[1]) >= 2; // the first app had no number
const SAYS = {
  waiting: ['Waiting for the PC', 'The deck comes back by itself when the PC is on.', 'Turn on the PC'],
  sent: ['Turning on the PC', 'Sign in to Windows when it is on. Your buttons can take a few minutes to come back.'],
  late: ['The PC doesn’t answer yet', 'Is it on? Then sign in to Windows, and wait a few minutes. If it stays off, its settings may not allow this yet. The guide says how to change them.', 'Try again'],
  offline: ['The phone isn’t on your Wi-Fi', 'It needs your Wi-Fi at home to turn on the PC.', 'Try again'],
};

export function makeWaiting(notice) {
  const button = Object.assign(document.createElement('button'), { type: 'button', id: 'wake', hidden: true });
  notice.append(button);
  let canWake = false; // whether the PC has said how
  let state = 'waiting';
  let patience;

  function draw() {
    const [title, text, action] = SAYS[state];
    notice.querySelector('h1').textContent = title;
    notice.querySelector('p').textContent = text;
    button.textContent = action || '';
    button.hidden = !canSend || !canWake || !action;
  }
  function become(next) {
    clearTimeout(patience);
    state = next;
    if (next === 'sent') patience = setTimeout(() => become('late'), PATIENCE_MS);
    if (!notice.hidden) draw();
  }
  const answered = ({ detail }) => become(detail ? 'sent' : 'offline');
  window.addEventListener('wake', answered);
  button.addEventListener('click', () => { window.location.href = 'phonedeck:wake'; });

  return {
    pcCanWake(can) { canWake = can; },
    show() {
      notice.hidden = false;
      draw();
    },
    showUnpaired() {
      notice.hidden = false;
      notice.querySelector('h1').textContent = 'Not paired yet';
      notice.querySelector('p').textContent = 'Connect the phone to the PC with the cable. The PC then pairs it by itself.';
      button.hidden = true;
    },
    hide() {
      notice.hidden = true;
      become('waiting');
    },
    remove() {
      clearTimeout(patience);
      window.removeEventListener('wake', answered);
      button.remove();
    },
  };
}
