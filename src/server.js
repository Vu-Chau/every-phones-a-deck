import http from 'node:http';
import path from 'node:path';
import { shown, tilesOf } from './layout.js';
import { DRAWN } from './pictures.js';
import { letIn, ownPicture, pictureFiles, readBody, send, sendFile } from './web.js';

const FILES = ['deck.css', 'tiles.css', 'shell.js', 'deck.js', 'tile.js', 'player.js', 'line.js', 'grow.js', 'timer.js', 'slider.js', 'waiting.js', 'icons.js', 'icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
const MAX_BODY = 1024;
const allInOrder = (actions) => ({ columns: actions.length, rows: 1, buttons: actions.map(({ id }) => ({ id, on: true })) });

export function createDeckServer({ port, version = 'dev', pairing, actions, layout = { get: () => allInOrder(actions) }, publicDir, picturesDir = '', tapPhone = async () => {}, sleepPhone = async () => {}, networkCards = () => [], log = console.log }) {
  const byId = new Map(actions.map((action) => [action.id, action]));
  const files = new Map([
    ['/', path.join(publicDir, 'index.html')],
    ...FILES.map((name) => [`/${name}`, path.join(publicDir, name)]),
    ...pictureFiles(actions, picturesDir, publicDir),
  ]);
  const listeners = new Set();
  const busy = new Set(); // ids of buttons whose action is still running
  const looks = new Map(); // id -> how the button looks right now, when that can change
  let screenOn = true; // the PC's
  function lookOf({ id, label, icon, picture, colour, player, slider, logo, long, start }) {
    const { buttons, iconSize } = layout.get();
    const chosen = buttons.find((button) => button?.id === id) || {};
    const other = chosen.picture === DRAWN ? undefined : chosen.picture; // the logo that someone chose instead of the usual icon
    return {
      id,
      label,
      icon,
      iconSize: chosen.iconSize || iconSize,
      picture: logo || !chosen.picture ? picture : other,
      colour: chosen.colour || colour,
      otherColour: chosen.otherColour,
      player,
      slider,
      fit: chosen.fit,
      songSize: chosen.songSize,
      artistSize: chosen.artistSize,
      ...(long && { names: chosen.names || 'shrink', rest: chosen.rest || 'wrap' }),
      logo: chosen.logo === false ? undefined : logo && (other || logo),
      starts: start && chosen.starts,
      ...looks.get(id),
    };
  }
  const usualOf = (id) => byId.get(id);

  const tokenOf = (req) => /(?:^|;\s*)deck=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];

  async function press(req, res) {
    let id;
    let start;
    let choice;
    try {
      ({ id, start, choice } = JSON.parse(await readBody(req, MAX_BODY)));
    } catch {
      return send(res, 400, { message: 'Unreadable request' });
    }
    const action = byId.get(id);
    if (!action || !shown(layout.get()).includes(id)) return send(res, 404, { message: 'This button is not on the phone' });
    if (start !== undefined && (start !== true || !action.start)) return send(res, 404, { message: 'Nothing to start' });
    if (choice !== undefined && (typeof choice !== 'string' || !action.choose)) return send(res, 404, { message: 'Nothing to choose' });
    if (!action.run) {
      log(`Test: ${action.label}`);
      return send(res, 200, { test: true, message: action.would });
    }
    if (busy.has(id) && !action.quick) return send(res, 409, { message: 'Still working on it' });
    busy.add(id);
    try {
      const work = () => (choice === undefined ? action.run({ layout }) : action.choose(choice, { layout }));
      const answer = await (start ? action.start() : work());
      if (!action.slider || choice === undefined) log(`${start ? 'Started' : 'Done'}: ${action.label}`); // sliding sends many
      return send(res, 200, typeof answer === 'object' ? answer : { message: answer || '' }); // some have more to say than a text
    } catch (error) {
      log(`Failed: ${action.label}: ${error.message}`);
      return send(res, 500, { message: "Didn't work on the PC" });
    } finally {
      busy.delete(id);
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = letIn(req, res, port);
    if (!url) return undefined;
    const route = `${req.method} ${url.pathname}`;
    const paired = pairing.isPaired(tokenOf(req));

    if (route === 'GET /pair') {
      const valid = pairing.useCode(url.searchParams.get('code') || '');
      if (valid && !paired) {
        // Lax, not Strict: Chrome holds a Strict cookie back when the PC opens the page through the cable.
        res.setHeader('Set-Cookie', `deck=${pairing.newToken()}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`);
        log('A device was paired');
      }
      res.writeHead(303, { Location: '/' });
      return res.end();
    }

    const file = files.get(url.pathname) || ownPicture(url.pathname, picturesDir);
    if (req.method === 'GET' && file) return sendFile(res, file);
    // The startup app asks this to see whether the right version is running.
    if (route === 'GET /version') return res.setHeader('Content-Type', 'text/plain').end(version);

    if (!url.pathname.startsWith('/api/')) return send(res, 404, { message: 'Not found' });
    if (!paired) return send(res, 401, { message: 'Not paired' });

    if (route === 'GET /api/deck') {
      // Our app reads this cookie to turn the PC on when nobody is here to ask. The page can't.
      const cards = networkCards();
      if (cards.length) res.setHeader('Set-Cookie', `wake=${cards.join('-')}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`);
      return send(res, 200, {
        version,
        screenOn,
        canWake: cards.length > 0,
        columns: layout.get().columns,
        rows: layout.get().rows,
        buttons: tilesOf(layout.get(), usualOf).map((tile) => tile && { ...lookOf(byId.get(tile.id)), ...tile }),
      });
    }
    // The picture that belongs to what is playing. The number at the end only makes the phone ask again.
    if (route === 'GET /api/cover') {
      const id = url.searchParams.get('of');
      const picture = shown(layout.get()).includes(id) && byId.get(id).cover?.(url.searchParams.get('song'));
      if (!picture) return send(res, 404, { message: 'No picture' });
      res.writeHead(200, { 'Content-Type': picture.type, 'Cache-Control': 'no-store' });
      return res.end(picture.data);
    }
    if (route === 'GET /api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(': connected\n\n');
      res.onPhone = /Android/.test(req.headers['user-agent']);
      res.inApp = /PhoneDeckApp/.test(req.headers['user-agent']);
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
      return undefined;
    }
    if (route === 'POST /api/press') return press(req, res);
    if (route === 'POST /api/tap') {
      try {
        await tapPhone();
        return send(res, 200, {});
      } catch (error) {
        log(`Could not tap the phone for full screen: ${error.message.split('\n')[0]}`);
        return send(res, 500, {});
      }
    }
    // The phone's page asks for this when nobody has touched it for a while. Only while the PC's screen is off.
    if (route === 'POST /api/sleep') {
      if (screenOn) return send(res, 409, {});
      try {
        await sleepPhone();
        return send(res, 200, {});
      } catch (error) {
        log(`Could not turn the phone's screen off: ${error.message.split('\n')[0]}`);
        return send(res, 500, {});
      }
    }
    return send(res, 404, { message: 'Not found' });
  });

  const tell = (event, data = {}) => {
    for (const res of listeners) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const heartbeat = setInterval(() => tell('alive'), 5000);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));

  return {
    server,
    reloadPages: () => tell('reload'),
    layoutChanged: () => tell('layout'),
    pcScreen(on) {
      screenOn = on;
      tell('screen', { on });
    },
    phoneIsWatching: (onlyInApp = false) => [...listeners].some((res) => (onlyInApp ? res.inApp : res.onPhone)),
    show(id, look) {
      looks.set(id, look);
      tell('look', lookOf(byId.get(id)));
    },
  };
}
