import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ACTIONS } from '../src/actions.js';
import { createLayout } from '../src/layout.js';
import { createSetupServer } from '../src/setup-server.js';
import { readWeather } from '../src/open-meteo.js';
import { checkPlace, createWeather, lookOfWeather } from '../src/weather.js';

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'phone-deck-')), 'weather.json');
const PLACE = { name: 'Little Harbour, Farland', latitude: 12.34567, longitude: -45.678, country: 'FA' };

// An answer from the service at 17:20, with a chance of rain for each hour, the one that is over first
const answer = (chances, current = {}) => ({
  current: { temperature_2m: 19.4, precipitation: 0, weather_code: 0, is_day: 1, ...current },
  hourly: { time: chances.map((_, i) => `2026-01-05T${String((17 + i) % 24).padStart(2, '0')}:00`), precipitation_probability: chances },
});
const read = (...all) => readWeather(answer(...all));

test('the button shows the temperature and the chance of rain in the next six hours', () => {
  assert.deepEqual(lookOfWeather(read([90, 5, 10, 40, 0, 0, 0, 80])), { label: '19°', detail: 'Rain 40%', icon: 'sun' });
  assert.equal(lookOfWeather(read([0, 0], { is_day: 0 })).icon, 'moon');
  assert.equal(lookOfWeather(read([0, 0], { temperature_2m: -0.3 })).label, '0°');
  assert.deepEqual(lookOfWeather(read([0, 70], { weather_code: 61 })), { label: '19°', detail: 'Raining now', icon: 'rain' });
  assert.equal(lookOfWeather(read([0, 70], { weather_code: 3, precipitation: 0.2 })).detail, 'Raining now');
  assert.equal(lookOfWeather(read([0, 70], { weather_code: 75 })).detail, 'Snowing now');
  assert.equal(lookOfWeather(read([null, null])).detail, '', 'a place without that forecast');
});

test('every weather has an icon', () => {
  const icons = fs.readFileSync(new URL('../public/icons.js', import.meta.url), 'utf8');
  for (const code of [0, 1, 2, 3, 45, 48, 51, 57, 61, 67, 71, 77, 80, 82, 85, 86, 95, 99]) {
    for (const day of [0, 1]) {
      const { icon } = lookOfWeather(read([0, 0], { weather_code: code, is_day: day }));
      assert.match(icons, new RegExp(`^  '?${icon}'?: `, 'm'), `${code}`);
    }
  }
});

test('a tap says when it starts or stops', () => {
  assert.equal(read([90, 0, 10, 20]).say, 'Dry for 3 hours');
  assert.equal(read([0, 0, 10, 60, 80]).say, 'Rain likely from 7 pm');
  assert.equal(read([0, 0, 0, 0, 0, 0, 0, 0, 55]).say, 'Rain likely from 12 am');
  assert.equal(read([0, 70, 80]).say, 'Rain likely soon');
  assert.equal(read([0, 70, 80, 10], { weather_code: 63 }).say, 'Dry again from 7 pm');
  assert.equal(read([0, 70, 80], { weather_code: 63 }).say, 'Wet for 2 hours');
});

test('a place is checked, and kept no finer than about a kilometre', () => {
  assert.deepEqual(checkPlace(PLACE), { name: 'Little Harbour, Farland', latitude: 12.35, longitude: -45.68, country: 'FA' });
  for (const wrong of [undefined, {}, { ...PLACE, name: ' ' }, { ...PLACE, latitude: 91 }, { ...PLACE, longitude: '3' }]) assert.equal(checkPlace(wrong), undefined);
});

test('it asks only with a town and while the button is on the phone, every quarter of an hour', async () => {
  const asked = [];
  const looks = [];
  const lines = [];
  let time = 1_000_000;
  let works = true;
  const ask = async (address) => {
    asked.push(new URL(address));
    if (!works) throw new Error('no internet');
    return { ok: true, json: async () => answer([0, 0, 30]) };
  };
  const weather = createWeather({ file, ask, now: () => time });
  weather.start({ show: (look) => looks.push(look), log: (line) => lines.push(line) });
  await weather.follow(true);
  assert.equal(looks.at(-1).detail, 'No town yet');
  assert.equal(asked.length, 0);
  await weather.follow(false);
  assert.equal(weather.choose({ name: 'nowhere' }), false);
  assert.equal(weather.choose(PLACE), true);
  assert.equal(asked.length, 0, 'not on the phone');
  await weather.follow(true);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].host, 'api.open-meteo.com');
  assert.deepEqual([asked[0].searchParams.get('latitude'), asked[0].searchParams.get('longitude')], ['12.35', '-45.68']);
  assert.ok(!asked[0].href.includes('Harbour'));
  assert.equal(looks.at(-1).detail, 'Rain 30%');
  assert.equal(looks.at(-1).foot, 'Little Harbour', 'the short name of the town');
  time += 14 * 60_000;
  await weather.minute();
  assert.equal(asked.length, 1);
  works = false;
  time += 2 * 60_000;
  await weather.minute();
  assert.equal(asked.length, 2);
  assert.equal(looks.at(-1).detail, 'Rain 30%', 'the last one still counts');
  time += 2 * 3_600_000;
  await weather.minute();
  assert.equal(looks.at(-1).detail, 'No answer');
  assert.ok(!lines.join().includes('12.35'), 'the place never goes into the log');

  const later = createWeather({ file, ask });
  assert.equal(later.town(), PLACE.name, 'also after a restart');
});

test('Australian towns get the Bureau of Meteorology, until someone chooses otherwise', async () => {
  const asked = [];
  const own = `${file}.au`;
  const ask = async () => { asked.push('open-meteo'); return { ok: true, json: async () => answer([0, 0]) }; };
  const bom = async () => { asked.push('bom'); return { degrees: 21, kind: 'clear', day: true, wet: false, chance: 10, say: 'Sunny.' }; };
  const looks = [];
  const weather = createWeather({ file: own, ask, bom });
  weather.start({ show: (look) => looks.push(look), log() {} });
  assert.equal(weather.source(), undefined);
  weather.choose({ name: 'Little Harbour, Tasmania, Australia', latitude: -42, longitude: 147, country: 'AU' });
  await weather.follow(true);
  assert.deepEqual(asked, ['bom']);
  assert.deepEqual(looks.at(-1), { label: '21°', detail: 'Rain 10%', icon: 'sun', foot: 'Little Harbour' });
  assert.equal(weather.tell(), 'Sunny.');
  assert.deepEqual([weather.source().now, weather.source().all.length], ['bom', 2]);
  assert.equal(weather.from('elsewhere'), false);
  assert.equal(weather.from('open-meteo'), true);
  await weather.follow(true);
  assert.deepEqual(asked, ['bom', 'open-meteo']);
  weather.choose({ name: 'Other Harbour, Victoria, Australia', latitude: -38, longitude: 145, country: 'AU' });
  await weather.follow(true);
  assert.equal(createWeather({ file: own, ask, bom }).source().now, 'open-meteo', 'stays with another town, and after a restart');
  weather.from('bom');
  assert.equal(weather.source().now, 'bom');
  weather.choose(PLACE);
  assert.deepEqual(weather.source(), { now: 'open-meteo', all: [] }, 'elsewhere there is no choice');
});

test('the app on the PC finds towns through the deck', async () => {
  const PORT = 8494;
  const ask = async (address) => {
    if (new URL(address).searchParams.get('name') === 'broken') throw new Error('no internet');
    return { ok: true, json: async () => ({ results: [{ name: 'Harbour', admin1: 'Harbour', country: 'Farland', country_code: 'FA', latitude: 1, longitude: 2 }] }) };
  };
  const weather = createWeather({ file, ask });
  const ids = ACTIONS.map(({ id }) => id);
  const layout = createLayout({ file: `${file}.layout`, ids, standard: { columns: 3, rows: 2, buttons: [] }, log() {} });
  const server = createSetupServer({ port: PORT, actions: ACTIONS, layout, weather, setupDir: '', publicDir: '' });
  await new Promise((ready) => { server.listen(PORT, '127.0.0.1', ready); });
  const base = `http://localhost:${PORT}`;
  const post = async (route, body, Origin = base) => {
    const res = await fetch(base + route, { method: 'POST', headers: { Origin }, body: JSON.stringify(body) });
    return [res.status, await res.json()];
  };
  try {
    const [status, { towns }] = await post('/api/towns', { name: 'harb' });
    assert.equal(status, 200);
    assert.deepEqual(towns, [{ name: 'Harbour, Farland', latitude: 1, longitude: 2, country: 'FA' }]);
    assert.equal((await post('/api/towns', { name: 'h' }))[0], 400);
    assert.equal((await post('/api/towns', { name: 'broken' }))[0], 502);
    assert.equal((await post('/api/towns', { name: 'harb' }, 'http://example.com'))[0], 403);
    assert.equal((await post('/api/town', { name: 'x' }))[0], 400);
    assert.deepEqual(await post('/api/town', towns[0]), [200, { town: 'Harbour, Farland', source: { now: 'open-meteo', all: [] } }]);
    assert.equal((await (await fetch(`${base}/api/setup`)).json()).town, 'Harbour, Farland');
    assert.equal((await post('/api/source', { id: 'other' }))[0], 400);
    assert.equal((await post('/api/source', { id: 'bom' }))[1].source.now, 'open-meteo', 'not for a town elsewhere');
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
