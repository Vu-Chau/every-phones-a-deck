import os from 'node:os';

const MOST = 4;

// The addresses of this PC's network cards, such as "a1b2c3d4e5f6". A signal with such an address turns a PC
// on, when its BIOS and Windows allow that. Only cards that are on a network right now, and none that a
// program made up. They go to a paired phone only, and never into the log.
export function networkCards(all = os.networkInterfaces()) {
  const cards = Object.entries(all)
    .filter(([name]) => !/virtual|vethernet|vmware|bluetooth/i.test(name))
    .flatMap(([, addresses]) => addresses.filter(({ family, internal }) => family === 'IPv4' && !internal))
    .map(({ mac }) => mac.replaceAll(':', '').toLowerCase())
    .filter((mac) => /^[0-9a-f]{12}$/.test(mac) && !/^0+$/.test(mac));
  return [...new Set(cards)].slice(0, MOST);
}
