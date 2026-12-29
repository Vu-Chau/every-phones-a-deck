// Runs every test. The files are named one by one, because Node.js versions differ in how they look
// for tests in a folder, and copies of the project in installed/ must not be tested too.
// Run it with: node tools/test.js   (or npm test)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';

const files = fs.readdirSync(path.join(ROOT, 'test')).filter((name) => name.endsWith('.test.js')).map((name) => path.join('test', name));
const { status } = spawnSync(process.execPath, ['--test', ...files], { cwd: ROOT, stdio: 'inherit' });
process.exitCode = status ?? 1;
