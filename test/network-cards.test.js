import assert from 'node:assert/strict';
import { test } from 'node:test';
import { networkCards } from '../src/network-cards.js';

const card = (mac, more) => [{ family: 'IPv6', internal: false, mac }, { family: 'IPv4', internal: false, mac, ...more }];

test('the phone gets the network cards that can turn the PC on, and no others', () => {
  assert.deepEqual(networkCards({
    Ethernet: card('A1:b2:c3:d4:e5:f6'),
    'Wi-Fi': [...card('00:11:22:33:44:55'), ...card('00:11:22:33:44:55')],
    'Loopback Pseudo-Interface 1': card('00:00:00:00:00:00', { internal: true }),
    Tunnel: card('00:00:00:00:00:00'),
    'vEthernet (WSL)': card('00:15:5d:00:00:01'),
    'VirtualBox Host-Only Network': card('0a:00:27:00:00:01'),
    'Only the new kind of address': [{ family: 'IPv6', internal: false, mac: '00:11:22:33:44:66' }],
  }), ['a1b2c3d4e5f6', '001122334455']);
  assert.deepEqual(networkCards({}), []);
  assert.equal(networkCards(Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`Card ${n}`, card(`00:11:22:33:44:0${n}`)]))).length, 4);
});
