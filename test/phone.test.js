import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cableOf, openCommand, pickPhone, WAKE } from '../src/phone.js';
import { addressOf } from '../src/wifi.js';

const CABLE = 'ABC123\tdevice\n';
const WIFI = 'adb-ABC123-x._adb-tls-connect._tcp\tdevice\n';

test('a phone counts only once it has allowed this PC', () => {
  assert.equal(pickPhone(''), undefined);
  assert.equal(pickPhone('ABC123\tunauthorized\n'), undefined);
  assert.equal(pickPhone('ABC123\toffline\n'), undefined);
  assert.equal(pickPhone('emulator-5554\tdevice\n'), undefined);
  assert.equal(pickPhone(CABLE), 'ABC123');
});

test('the cable comes first, and Wi-Fi takes over without it', () => {
  const wifi = WIFI.split('\t')[0];
  assert.equal(pickPhone(CABLE + WIFI, wifi), 'ABC123');
  assert.equal(pickPhone(WIFI + CABLE), 'ABC123');
  assert.equal(pickPhone('10.0.0.5:40001\tdevice\n10.0.0.6:40002\tdevice\n', '10.0.0.6:40002'), '10.0.0.6:40002');
  assert.equal(cableOf(WIFI), undefined);
  assert.equal(cableOf('adb-ABC123._adb._tcp\tdevice\n'), undefined, 'the older kind of name on a network');
  assert.equal(cableOf(`List of devices attached\r\n${WIFI}ABC123\tdevice\r\n`), 'ABC123');
  assert.equal(pickPhone(CABLE + WIFI, 'ABC123'), 'ABC123');
  assert.equal(pickPhone(WIFI, 'ABC123'), wifi);
  assert.equal(pickPhone(CABLE, wifi), 'ABC123');
  assert.equal(pickPhone('', wifi), undefined);
});

test('without a code, the page opens but nothing gets paired', () => {
  assert.equal(openCommand(8484, '', true), 'am start -n local.phonedeck/.MainActivity');
  assert.match(openCommand(8484, '', false), /'http:\/\/localhost:8484\/'/);
});

test('only the phone we know is looked for on the Wi-Fi', () => {
  const services = [
    'adb-OTHER9-aaaaaa\t_adb-tls-connect._tcp\t10.0.0.4:40000',
    'adb-ABC123-bbbbbb\t_adb-tls-pairing._tcp\t10.0.0.5:41000',
    'adb-ABC1234-cccccc\t_adb-tls-connect._tcp\t10.0.0.6:42000',
    'adb-ABC123-bbbbbb\t_adb-tls-connect._tcp\t10.0.0.5:43000',
  ].join('\n');
  assert.equal(addressOf(services, 'ABC123'), '10.0.0.5:43000');
  assert.equal(addressOf(services, 'ABC12'), undefined);
  assert.equal(addressOf('', 'ABC123'), undefined);
});

test('the phone only wakes when the deck is what it showed last', () => {
  const [check, ...rest] = WAKE.split('; ');
  assert.match(check, /local\.phonedeck\|com\.android\.chrome' \|\| exit 0$/);
  assert.deepEqual(rest, ['input keyevent KEYCODE_WAKEUP', 'wm dismiss-keyguard']);
});

test('the PC opens our own app, and Chrome only without it', () => {
  assert.equal(openCommand(8484, 'abc123', true), 'am start -n local.phonedeck/.MainActivity --es code abc123');
  assert.match(openCommand(8484, 'abc123', false), /^am start .*'http:\/\/localhost:8484\/pair\?code=abc123'/);
});
