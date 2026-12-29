import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The startup app sets these three. Without them, this is the version being worked on.
export const VERSION = process.env.DECK_VERSION || 'dev';
export const PORT = Number(process.env.DECK_PORT) || 8484;
const DATA = process.env.DECK_DATA || ROOT; // what belongs to this PC only and stays out of git

export const ADB = process.env.DECK_ADB || 'E:\\Tools\\platform-tools-37.0.3\\adb.exe';
export const AHK = 'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe';
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const SETUP_DIR = path.join(ROOT, 'setup');
export const PAIRED_FILE = path.join(DATA, 'secrets', 'paired.json');
export const LAYOUT_FILE = path.join(DATA, 'layout.json'); // which button does what
export const PICTURES_DIR = path.join(DATA, 'pictures'); // icons taken from installed programs
export const LOG_FILE = process.env.DECK_DATA && path.join(DATA, 'deck.log');

function localSettings() {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, 'settings.local.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}
export const MICROPHONES = localSettings().microphones || []; // [{ name, match }], match = part of the Windows name
