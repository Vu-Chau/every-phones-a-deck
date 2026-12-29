import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CODE_LIFETIME_MS = 2 * 60 * 1000;
const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');

// A code works once and only for a short time. It is swapped for a long-lived token, and only
// the hash of that token is kept on the PC.
export function createPairing(file) {
  const codes = new Map(); // hash of the code -> time it expires
  let tokens = new Set();
  try {
    tokens = new Set(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  return {
    newCode() {
      const code = crypto.randomBytes(16).toString('hex');
      codes.set(hash(code), Date.now() + CODE_LIFETIME_MS);
      return code;
    },
    useCode(code) {
      const key = hash(String(code));
      const expires = codes.get(key);
      codes.delete(key);
      return expires !== undefined && Date.now() < expires;
    },
    newToken() {
      const token = crypto.randomBytes(32).toString('hex');
      tokens.add(hash(token));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify([...tokens]));
      return token;
    },
    isPaired: (token) => Boolean(token) && tokens.has(hash(token)),
  };
}
