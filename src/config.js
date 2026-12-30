import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The startup app sets these three. Without them, this is the version being worked on.
export const VERSION = process.env.DECK_VERSION || 'dev';
export const PORT = Number(process.env.DECK_PORT) || 8484;
const DATA = process.env.DECK_DATA || ROOT; // what belongs to this PC only and stays out of git

function read(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error(`${name} can't be read: ${error.message}`);
  }
}
const settings = read('settings.local.json'); // written by hand, see settings.example.json
export const MICROPHONES = settings.microphones || []; // [{ name, match }], match = part of the Windows name

// Where things are on this PC. A release writes places.json, so the running deck finds them too.
const places = { ...settings.places, ...read('places.json') };
const firstFound = (...files) => files.find((file) => fs.existsSync(file)) || files[0];
export const HOME = process.env.DECK_HOME || places.deck || path.join(ROOT, 'installed'); // the running deck
export const ADB = places.adb || path.join(ROOT, 'downloads', 'platform-tools', 'adb.exe');
export const SDK = places.android || path.join(ROOT, 'downloads', 'android-sdk');
export const AHK = places.ahk || firstFound(
  path.join(process.env.ProgramFiles || 'C:\\Program Files', 'AutoHotkey', 'v2', 'AutoHotkey64.exe'),
  path.join(process.env.LOCALAPPDATA || '', 'Programs', 'AutoHotkey', 'v2', 'AutoHotkey64.exe'),
);

export const PUBLIC_DIR = path.join(ROOT, 'public');
export const SETUP_DIR = path.join(ROOT, 'setup');
export const PAIRED_FILE = path.join(DATA, 'secrets', 'paired.json');
export const WIFI_FILE = path.join(DATA, 'secrets', 'wifi.json'); // which phone to look for on the Wi-Fi
export const LAYOUT_FILE = path.join(DATA, 'layout.json'); // which button does what
export const SPEAKERS_FILE = path.join(DATA, 'speakers.json'); // which speakers were used last
export const RECENT_FILE = path.join(DATA, 'recent.json'); // the songs that played last
export const TIMER_FILE = path.join(DATA, 'timer.json'); // when the PC shuts down, if someone planned it
export const WEATHER_FILE = path.join(DATA, 'weather.json'); // the town for the weather
export const PICTURES_DIR = path.join(DATA, 'pictures'); // icons taken from installed programs
export const LOG_FILE = process.env.DECK_DATA && path.join(DATA, 'deck.log');
