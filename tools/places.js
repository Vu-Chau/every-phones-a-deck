// Tells the PowerShell scripts where things are on this PC.
import fs from 'node:fs';
import { ADB, AHK, HOME, PORT, SDK } from '../src/config.js';

// Letters such as é go as \u codes, because PowerShell reads what Node.js says in another alphabet.
const plain = (text) => text.replace(/[\u0080-\uffff]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`);
console.log(plain(JSON.stringify({ deck: HOME, ahk: AHK, adb: ADB, android: SDK, port: PORT, ahkReady: fs.existsSync(AHK), adbReady: fs.existsSync(ADB) })));
