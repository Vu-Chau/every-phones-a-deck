import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { RESTART_WIRELESS } from '../src/phone.js';
import { createSearch, phoneOnWifi, rememberPhone } from '../src/wifi.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wifi-'));
const file = path.join(folder, 'secrets', 'wifi.json');
after(() => fs.rmSync(folder, { recursive: true }));

// A stand-in for Google's phone tool, a phone, and the clock
let world;
let look;
let clock;
const start = () => {
  look = createSearch({
    file,
    now: () => clock,
    pageIsOpen: () => false,
    works: async (name) => world.connected.includes(name) && name === world.at,
    onCable: () => world.cable,
    restart: async () => { world.restarts += 1; if (world.heals) world.says = world.at; return true; },
    log: (text) => world.log.push(text),
    async ask(question) {
      if (question === 'host:mdns:services') return world.says ? `adb-ABC123-x\t_adb-tls-connect._tcp\t${world.says}\n` : '';
      if (question === 'host:devices') return `ABC123\tdevice\n${world.connected.map((one) => `${one}\tdevice\n`).join('')}`;
      const [, what, address] = /^host:(connect|disconnect):(.+)$/.exec(question);
      world.asked.push(`${what} ${address}`);
      if (what === 'disconnect') { world.connected = world.connected.filter((one) => one !== address); return ''; }
      if (address !== world.at) return `failed to connect to ${address}`;
      world.connected.push(address);
      return `connected to ${address}`;
    },
  });
};
const looks = async (times) => { for (let i = 0; i < times; i += 1) { await look(); clock += 5000; } };
beforeEach(() => {
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
  clock = 1_000_000;
  world = { at: '10.0.0.5:43000', says: '10.0.0.5:43000', connected: [], cable: false, heals: true, restarts: 0, asked: [], log: [] };
  start();
});

test('without the step for Wi-Fi, nothing is looked for', async () => {
  await looks(20);
  assert.deepEqual([world.asked, world.restarts, fs.existsSync(file)], [[], 0, false]);
});

test('the phone is found, and its place is remembered', async () => {
  rememberPhone(file, { serial: 'ABC123' });
  await looks(3);
  assert.deepEqual(world.asked, ['connect 10.0.0.5:43000']);
  assert.deepEqual(phoneOnWifi(file), { serial: 'ABC123', address: '10.0.0.5:43000' });
});

test('a phone that no longer says where it is, is found at its last place after a restart of the PC', async () => {
  rememberPhone(file, { serial: 'ABC123', address: '10.0.0.5:43000' });
  world.says = undefined;
  await looks(3);
  assert.deepEqual([world.connected, world.asked], [['10.0.0.5:43000'], ['connect 10.0.0.5:43000']]);
});

test('a new place replaces the last one', async () => {
  rememberPhone(file, { serial: 'ABC123', address: '10.0.0.5:41111' });
  world.connected = ['10.0.0.5:41111'];
  await looks(2);
  assert.deepEqual(world.asked, ['disconnect 10.0.0.5:41111', 'connect 10.0.0.5:43000']);
  assert.equal(phoneOnWifi(file).address, '10.0.0.5:43000');
});

test('on the cable, a phone that the PC does not find is repaired after half a minute', async () => {
  rememberPhone(file, { serial: 'ABC123', address: '10.0.0.9:40000' });
  Object.assign(world, { says: undefined, cable: true });
  await looks(5);
  assert.equal(world.restarts, 0);
  await looks(2);
  assert.deepEqual([world.restarts, world.connected], [1, ['10.0.0.5:43000']]);
  assert.match(world.log.join(), /Started the phone's Wireless debugging again/);
  await looks(300);
  assert.equal(world.restarts, 1); // it works now, so nothing is touched
});

test('a repair that does not help is tried three times and no more', async () => {
  rememberPhone(file, { serial: 'ABC123' });
  Object.assign(world, { says: undefined, cable: true, heals: false });
  await looks(100); // more than eight minutes
  assert.equal(world.restarts, 1);
  await looks(1000);
  assert.equal(world.restarts, 3);
});

test('a phone that is away is not looked for at its last place all the time, and never repaired', async () => {
  rememberPhone(file, { serial: 'ABC123', address: '10.0.0.5:43000' });
  Object.assign(world, { says: undefined, at: 'nowhere' });
  await looks(60); // five minutes
  assert.deepEqual([world.asked.length, world.restarts], [10, 0]);
});

test('only an address counts as a place, and a broken file as no phone', () => {
  rememberPhone(file, { serial: 'ABC123', address: 'example.com:80' });
  assert.deepEqual(phoneOnWifi(file), { serial: 'ABC123', address: undefined });
  fs.writeFileSync(file, '{');
  assert.deepEqual(phoneOnWifi(file), {});
});

test('Wireless debugging only starts again when it was on', () => {
  assert.match(RESTART_WIRELESS, /^\[ "\$\(settings get global adb_wifi_enabled\)" = 1 \] \|\| exit 0; /);
});
