import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openCommand, pickPhone } from '../src/phone.js';

const CABLE = 'ABC123\tdevice\n';
const WIFI = 'adb-ABC123-x._adb-tls-connect._tcp\tdevice\n';

test('a phone counts only once it has allowed this PC', () => {
  assert.equal(pickPhone(''), undefined);
  assert.equal(pickPhone('ABC123\tunauthorized\n'), undefined);
  assert.equal(pickPhone('ABC123\toffline\n'), undefined);
  assert.equal(pickPhone('emulator-5554\tdevice\n'), undefined);
  assert.equal(pickPhone(CABLE), 'ABC123');
});

test('it keeps the current connection and falls back to the other one', () => {
  const wifi = WIFI.split('\t')[0];
  assert.equal(pickPhone(CABLE + WIFI, wifi), wifi);
  assert.equal(pickPhone(CABLE + WIFI, 'ABC123'), 'ABC123');
  assert.equal(pickPhone(WIFI, 'ABC123'), wifi);
  assert.equal(pickPhone(CABLE, wifi), 'ABC123');
  assert.equal(pickPhone('', wifi), undefined);
});

test('the PC opens our own app, and Chrome only without it', () => {
  const command = openCommand(8484, 'abc123');
  assert.match(command, /^if pm path local\.phonedeck .*; then am start -n local\.phonedeck\/\.MainActivity --es code abc123; else am start .*localhost:8484\/pair\?code=abc123.*; fi$/);
});
