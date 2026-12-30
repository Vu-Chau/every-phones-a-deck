import net from 'node:net';
import readline from 'node:readline';

// Gets files from a public FTP server. That is how the Bureau of Meteorology gives its data to programs.
const MOST = 5_000_000; // bytes in one file

export async function getFiles({ host, port = 21, files, timeout = 40_000 }) {
  const control = net.connect(port, host);
  let fail;
  const failed = new Promise((_, reject) => { fail = reject; });
  failed.catch(() => {}); // each step below waits for it too
  const late = setTimeout(() => fail(new Error('no answer')), timeout);
  control.on('error', fail);
  control.on('close', () => fail(new Error('it hung up')));

  // An answer can have many lines. Its last one is the number, a space and some text.
  const answers = [];
  let waiting;
  const lines = readline.createInterface({ input: control });
  lines.on('error', fail); // it passes on the errors of the connection, and one that nobody hears stops the deck
  lines.on('line', (line) => {
    if (!/^\d{3} /.test(line)) return;
    answers.push(line);
    waiting?.();
  });
  async function answer(...wanted) {
    if (!answers.length) await Promise.race([failed, new Promise((resolve) => { waiting = resolve; })]);
    const line = answers.shift();
    if (!wanted.includes(line[0])) throw new Error(`it answered with ${line.slice(0, 3)}`);
    return line;
  }
  async function send(text, ...wanted) {
    control.write(`${text}\r\n`);
    return answer(...wanted);
  }

  async function get(file) {
    const [, dataPort] = /\(\|\|\|(\d{1,5})\|\)/.exec(await send('EPSV', '2')) || [];
    if (!dataPort) throw new Error('it gave no port');
    const data = net.connect(Number(dataPort), control.remoteAddress); // always the same computer
    const parts = [];
    let size = 0;
    const whole = new Promise((resolve, reject) => {
      data.on('data', (part) => {
        parts.push(part);
        size += part.length;
        if (size > MOST) reject(new Error('a file is too large'));
      });
      data.on('end', resolve);
      data.on('error', reject);
    });
    whole.catch(() => {});
    try {
      await send(`RETR ${file}`, '1');
      await Promise.race([failed, whole]);
      await answer('2');
    } finally {
      data.destroy();
    }
    return Buffer.concat(parts);
  }

  try {
    await answer('2');
    if ((await send('USER anonymous', '2', '3'))[0] === '3') await send('PASS guest', '2');
    await send('TYPE I', '2');
    const got = [];
    for (const file of files) got.push(await get(file));
    return got;
  } finally {
    clearTimeout(late);
    control.destroy();
  }
}
