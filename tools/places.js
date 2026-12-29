// Tells the PowerShell scripts where things are on this PC.
import fs from 'node:fs';
import { ADB, AHK, HOME, PORT, SDK } from '../src/config.js';

console.log(JSON.stringify({ deck: HOME, ahk: AHK, adb: ADB, android: SDK, port: PORT, ahkReady: fs.existsSync(AHK), adbReady: fs.existsSync(ADB) }));
