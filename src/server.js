import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/deck.css': ['deck.css', 'text/css; charset=utf-8'],
  '/deck.js': ['deck.js', 'text/javascript; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
};
const MAX_BODY = 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) reject(new Error('too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

export function createDeckServer({ port, pairing, actions, publicDir, log = console.log }) {
  const byId = new Map(actions.map((action) => [action.id, action]));
  const allowedHosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  const listeners = new Set();
  const busy = new Set(); // ids of buttons whose action is still running
  const looks = new Map(); // id -> how the button looks right now, when that can change
  const lookOf = ({ id, label, hint }) => ({ id, label, hint, ...looks.get(id) });

  const send = (res, status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };
  const tokenOf = (req) => /(?:^|;\s*)deck=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];

  async function press(req, res) {
    let id;
    try {
      id = JSON.parse(await readBody(req)).id;
    } catch {
      return send(res, 400, { message: 'Unreadable request' });
    }
    const action = byId.get(id);
    if (!action) return send(res, 404, { message: 'This button is not on the list' });
    if (!action.run) {
      log(`Test: ${action.label}`);
      return send(res, 200, { test: true, message: action.would });
    }
    if (busy.has(id)) return send(res, 409, { message: 'Still working on it' });
    busy.add(id);
    try {
      const message = await action.run();
      log(`Done: ${action.label}`);
      return send(res, 200, { message: message || 'Done' });
    } catch (error) {
      log(`Failed: ${action.label}: ${error.message}`);
      return send(res, 500, { message: "Didn't work on the PC" });
    } finally {
      busy.delete(id);
    }
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");

    // Other websites must not reach this server through a name that points at this PC.
    if (!allowedHosts.has(req.headers.host)) return send(res, 403, { message: 'Not allowed' });
    const url = new URL(req.url, `http://${req.headers.host}`);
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

    if (req.method === 'GET' && Object.hasOwn(FILES, url.pathname)) {
      const [name, type] = FILES[url.pathname];
      res.setHeader('Content-Type', type);
      return fs.createReadStream(path.join(publicDir, name)).on('error', () => res.destroy()).pipe(res);
    }

    if (!url.pathname.startsWith('/api/')) return send(res, 404, { message: 'Not found' });
    if (!paired) return send(res, 401, { message: 'Not paired' });

    if (route === 'GET /api/deck') {
      return send(res, 200, {
        test: actions.some((action) => !action.run),
        buttons: actions.map(lookOf),
      });
    }
    if (route === 'GET /api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(': connected\n\n');
      res.onPhone = /Android/.test(req.headers['user-agent']);
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
      return undefined;
    }
    if (route === 'POST /api/press') {
      // A page from anywhere else can't press buttons, even in a paired browser.
      if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, { message: 'Not allowed' });
      return press(req, res);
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
    phoneIsWatching: () => [...listeners].some((res) => res.onPhone),
    show(id, look) {
      looks.set(id, look);
      tell('look', lookOf(byId.get(id)));
    },
  };
}
