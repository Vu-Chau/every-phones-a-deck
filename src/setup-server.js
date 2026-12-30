import http from 'node:http';
import path from 'node:path';
import { ICON_SIZES, SIZES } from './layout.js';
import { letIn, pictureFiles, readBody, send, sendFile } from './web.js';

const MAX_BODY = 32768;

// The app on the PC that decides which button does what. It has a port of its own, which is never
// passed on to the phone, so the phone can't open it or change anything.
export function createSetupServer({ port, version = 'dev', actions, colours = [], fits = [], names = [], rest = [], weather, layout, setupDir, publicDir, picturesDir = '', phoneIsWatching = () => false, openPhone = () => false }) {
  const files = new Map([
    ['/', path.join(setupDir, 'index.html')],
    ...['setup.js', 'setup.css'].map((name) => [`/${name}`, path.join(setupDir, name)]),
    ...['tile.js', 'line.js', 'spans.js', 'tiles.css', 'icons.js', 'icon.svg'].map((name) => [`/${name}`, path.join(publicDir, name)]),
    ...pictureFiles(actions, picturesDir),
  ]);
  const functions = actions.map(({ id, label, about, icon, picture, colour, wide, least, player, logo, town, other, long, bar, start }) => ({ id, label, about, icon, picture, colour, wide, least, player, logo, town, other, long, bar, program: Boolean(start) }));

  return http.createServer(async (req, res) => {
    const url = letIn(req, res, port);
    if (!url) return undefined;
    const route = `${req.method} ${url.pathname}`;
    if (req.method === 'GET' && files.has(url.pathname)) return sendFile(res, files.get(url.pathname));
    if (route === 'GET /api/setup') return send(res, 200, { version, sizes: SIZES, iconSizes: ICON_SIZES, colours, fits, names, rest, town: weather?.town(), source: weather?.source(), functions, ...layout.all(), standard: layout.standard });
    if (route === 'POST /api/layout') {
      let next;
      try {
        next = JSON.parse(await readBody(req, MAX_BODY));
      } catch {
        return send(res, 400, { message: 'Unreadable request' });
      }
      if (typeof next !== 'object' || !next || !layout.set(next)) return send(res, 400, { message: 'This layout is not possible' });
      return send(res, 200, { onPhone: phoneIsWatching() });
    }
    // The page itself never talks to the internet: the deck asks for it.
    if (weather && ['POST /api/towns', 'POST /api/town', 'POST /api/source'].includes(route)) {
      let body;
      try {
        body = JSON.parse(await readBody(req, 1024));
      } catch {
        return send(res, 400, { message: 'Unreadable request' });
      }
      if (route !== 'POST /api/towns') {
        const done = route === 'POST /api/town' ? weather.choose(body) : weather.from(body?.id);
        return done ? send(res, 200, { town: weather.town(), source: weather.source() }) : send(res, 400, { message: 'This is not possible' });
      }
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 60) return send(res, 400, { message: 'Type at least two letters' });
      try {
        return send(res, 200, { towns: await weather.search(name) });
      } catch {
        return send(res, 502, { message: "The weather service can't be reached" });
      }
    }
    // tools/app.js asks this when it has put the app on the phone, so that it is paired right away.
    if (route === 'POST /api/open') return send(res, 200, { connected: openPhone() });
    return send(res, 404, { message: 'Not found' });
  });
}
