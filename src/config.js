import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PORT = 8484;
export const ADB = process.env.DECK_ADB || 'E:\\Tools\\platform-tools-37.0.3\\adb.exe';
export const AHK = 'C:\\Program Files\\AutoHotkey\\v2\\AutoHotkey64.exe';
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const PAIRED_FILE = path.join(ROOT, 'secrets', 'paired.json'); // ignored by git
