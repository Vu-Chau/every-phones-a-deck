import fs from 'node:fs';
import path from 'node:path';
import { LOGOS } from './pictures.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

export function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export function sendFile(res, file) {
  fs.readFile(file, (error, content) => {
    if (error) return send(res, 404, { message: 'Not found' });
    res.setHeader('Content-Type', TYPES[path.extname(file)]);
    return res.end(content);
  });
}

export function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > max) reject(new Error('too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

// The rules for every request, on both pages. Returns the address, or nothing when it was refused.
export function letIn(req, res, port) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  const { host, origin, 'sec-fetch-site': from, 'sec-fetch-dest': as } = req.headers;
  // Other websites must not reach this server through a name that points at this PC, and a page from
  // anywhere else can't change or press anything.
  const known = host === `localhost:${port}` || host === `127.0.0.1:${port}`;
  // Nor may it look for pictures or files here, which would tell it what is on this PC. A browser says
  // so in these headers. Opening the page itself stays possible, because that is what the PC does.
  const lookingIn = from !== undefined && from !== 'same-origin' && from !== 'none' && as !== 'document';
  if (!known || lookingIn || (req.method !== 'GET' && origin !== `http://${host}`)) {
    send(res, 403, { message: 'Not allowed' });
    return undefined;
  }
  return new URL(req.url, `http://${host}`);
}

// The names of all icons that come from programs on this PC
export const picturesOf = (actions) => actions.flatMap(({ picture, logo }) => [picture, logo]).filter(Boolean);
export const pictureFiles = (actions, folder, publicDir) => new Map([
  ...picturesOf(actions).map((name) => [`/pictures/${name}.png`, path.join(folder, `${name}.png`)]),
  ...LOGOS.map(({ id }) => `/logos/${id.slice('logo-'.length)}.svg`).map((name) => [name, path.join(publicDir, name)]),
]);
// Someone's own picture. These come and go while the deck runs.
export function ownPicture(name, folder) {
  const [, id] = /^\/pictures\/(own-[0-9a-f]{16})\.png$/.exec(name) || [];
  return id && path.join(folder, `${id}.png`);
}
