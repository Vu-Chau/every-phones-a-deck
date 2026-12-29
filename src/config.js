import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PORT = 8484;
export const ADB = process.env.DECK_ADB || 'E:\\Tools\\platform-tools-37.0.3\\adb.exe';
export const AHK = 'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe';
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const PAIRED_FILE = path.join(ROOT, 'secrets', 'paired.json'); // ignored by git

// What belongs to this PC only, such as which microphones there are. Ignored by git.
export function localSettings() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'settings.local.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}
export const MICROPHONES = localSettings().microphones || []; // [{ name, match }], match = part of the Windows name
