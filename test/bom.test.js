import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';
import { createBom, isDay, readForecast, readPlaces, readStation, stateOf } from '../src/bom.js';
import { getFiles } from '../src/ftp.js';

const NOW = Date.parse('2026-01-05T03:00:00Z');
const TOWN = { name: 'Little Harbour, Tasmania, Australia', latitude: -42, longitude: 147, country: 'AU' };

const station = ({ id, lat = -42, lon = 147, at = '2026-01-05T02:50:00+00:00', degrees = '18.6', more = '' }) => `<station wmo-id="1" bom-id="${id}" lat="${lat}" lon="${lon}" description="Hill">
  <period index="0" time-utc="${at}"><level index="0" type="surface"><element units="Celsius" type="apparent_temp">9.0</element>
  ${degrees && `<element units="Celsius" type="air_temperature">${degrees}</element>`}${more}</level></period></station>`;
const rain = (type, mm) => `<element start-time-utc="2026-01-04T22:00:00+00:00" units="mm" type="${type}">${mm}</element>`;
const day = (n, icon, chance, words, warmest) => `<forecast-period index="${n}" start-time-utc="2026-01-0${4 + n}T13:00:00Z" end-time-utc="2026-01-0${5 + n}T13:00:00Z">
  <element type="forecast_icon_code">${icon}</element>${warmest ? `<element type="air_temperature_maximum" units="Celsius">${warmest}</element>` : ''}
  <text type="precis">${words}</text><text type="probability_of_precipitation">${chance}%</text></forecast-period>`;
const area = (id, type, ...days) => `<area aac="${id}" description="Somewhere" type="${type}" parent-aac="X">${days.join('')}</area>`;
const FORECAST = `<forecast>${area('TAS_PW1', 'public-district')}${area('TAS_PT1', 'location', day(0, 3, 20, 'Mostly sunny.'), day(1, 11, 60, 'Shower or two.', 17))}${area('TAS_PT2', 'location', day(0, 16, 90, 'Storm.'))}</forecast>`;

// The table of places, with one column that doesn't matter
function table(rows) {
  const columns = [['OFFICE', 4], ['AAC', 8], ['LON', 19], ['LAT', 19]];
  const width = 1 + columns.reduce((sum, [, size]) => sum + size, 0);
  const head = Buffer.alloc(32 + 32 * columns.length + 1);
  head.writeUInt32LE(rows.length, 4);
  head.writeUInt16LE(head.length, 8);
  head.writeUInt16LE(width, 10);
  columns.forEach(([name, size], i) => { head.write(name, 32 + 32 * i, 'latin1'); head[32 + 32 * i + 16] = size; });
  head[head.length - 1] = 13;
  return Buffer.concat([head, ...rows.map((row) => Buffer.from(` ${row.map((text, i) => text.padEnd(columns[i][1])).join('')}`, 'latin1'))]);
}
const PLACES = table([['TAS', 'TAS_PT2', '1.45000000000e+02', '-4.10000000000e+01'], ['TAS', 'TAS_PT1', '1.47010000000e+02', '-4.20100000000e+01'], ['TAS', 'TAS_PT9', '1.47000000000e+02', '-4.20000000000e+01']]);

test('only towns in an Australian state get this weather', () => {
  assert.equal(stateOf(TOWN), 'Tasmania');
  assert.equal(stateOf({ name: 'Victoria, British Columbia, Canada', country: 'CA' }), undefined);
  assert.equal(stateOf({ name: 'Somewhere, Australia', country: 'AU' }), undefined);
});

test('the nearest station that still measures counts', () => {
  const xml = [
    station({ id: 'silent', at: '2026-01-05T00:00:00+00:00' }), station({ id: 'cold', degrees: '' }),
    station({ id: 'near', lat: -42.1, more: rain('rainfall', '0.4') + rain('rain_ten', '0.0') }), station({ id: 'next', lat: -42.5 }),
  ].join('');
  const { id, degrees, fallen, lately } = readStation(xml, TOWN, NOW);
  assert.deepEqual({ id, degrees, fallen, lately }, { id: 'near', degrees: 18.6, fallen: 0.4, lately: 0 });
  assert.throws(() => readStation(station({ id: 'far', lat: -30 }), TOWN, NOW), /nothing near/);
});

test('the forecast is the one for today', () => {
  const { today, tomorrow } = readForecast(FORECAST.slice(FORECAST.indexOf('TAS_PT1')), NOW);
  assert.deepEqual([today.kind, today.chance, tomorrow.kind, tomorrow.chance, tomorrow.warmest], ['partly', 20, 'rain', 60, 17]);
  assert.throws(() => readForecast(FORECAST, NOW + 9 * 86_400_000), /too old/);
});

test('the table of places is read', () => {
  assert.deepEqual(readPlaces(PLACES)[1], { area: 'TAS_PT1', latitude: -42.01, longitude: 147.01 });
});

test('the sun is up at the right time', () => {
  const hobart = { latitude: -42.88, longitude: 147.33 };
  const up = (time) => isDay(hobart, Date.parse(`2026-12-30T${time}:00+11:00`));
  assert.deepEqual(['05:20', '05:45', '20:40', '21:05'].map(up), [false, true, true, false]);
});

test('it puts all of that together, and asks for no more than it needs', async () => {
  let time = NOW;
  let more = rain('rainfall', '1.0');
  const asked = [];
  const bom = createBom({
    now: () => time,
    get: async ({ files }) => {
      asked.push(files.map((file) => file.split('/').at(-1)));
      return files.map((file) => (file.endsWith('.dbf') ? PLACES : Buffer.from(file.includes('60920') ? station({ id: 'near', more }) : FORECAST)));
    },
  });
  assert.deepEqual(await bom(TOWN), { degrees: 19, kind: 'partly', day: true, wet: false, chance: 20, say: 'Mostly sunny. Tomorrow 17°, rain 60%' });
  time += 15 * 60_000;
  more = rain('rainfall', '1.4'); // more than a quarter of an hour ago
  assert.deepEqual([(await bom(TOWN)).wet, (await bom(TOWN)).wet], [true, false]);
  more += rain('rain_ten', '0.2');
  assert.equal((await bom(TOWN)).kind, 'rain');
  assert.deepEqual(asked.slice(0, 2), [['IDT60920.xml', 'IDT16710.xml', 'IDM00013.dbf'], ['IDT60920.xml']]);
  assert.ok(!JSON.stringify(asked).includes('Harbour'), 'the Bureau never gets the town');
  time += 2 * 3_600_000;
  await assert.rejects(bom(TOWN), /nothing near/, 'the station is silent');
  assert.deepEqual(asked.at(-1), ['IDT60920.xml', 'IDT16710.xml']);
});

test('files come over FTP, also in small pieces', async () => {
  const heard = [];
  const FILES = { '/one.xml': 'x'.repeat(200_000), '/two.xml': 'two' };
  const server = net.createServer((control) => {
    let give;
    control.on('error', () => {});
    control.write('220-Welcome\r\n220 with 2 lines\r\n');
    control.on('data', (text) => {
      const [word, name] = text.toString().trim().split(' ');
      heard.push(word);
      if (word === 'USER') control.write('331 password\r\n');
      else if (word === 'PASS' || word === 'TYPE') control.write('230 ok\r\n');
      else if (word === 'EPSV') {
        const data = net.createServer((to) => { data.close(); give = to; });
        data.listen(0, '127.0.0.1', () => control.write(`229 go (|||${data.address().port}|)\r\n`));
      } else if (FILES[name] === undefined) control.write('550 not here\r\n');
      else {
        control.write('150 coming\r\n');
        const when = setInterval(() => { if (give) { clearInterval(when); give.end(FILES[name]); give = undefined; control.write('226 done\r\n'); } }, 5);
      }
    });
  });
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  const where = { host: '127.0.0.1', port: server.address().port };
  try {
    const got = await getFiles({ ...where, files: ['/one.xml', '/two.xml'] });
    assert.deepEqual(got.map(String), Object.values(FILES));
    await assert.rejects(getFiles({ ...where, files: ['/three.xml'] }), /550/);
    assert.deepEqual(heard.slice(0, 3), ['USER', 'PASS', 'TYPE']);
  } finally {
    server.close();
  }
  await assert.rejects(getFiles({ ...where, files: ['/one.xml'] }), /ECONNREFUSED/);
  const silent = net.createServer((control) => control.on('error', () => {}));
  await new Promise((ready) => { silent.listen(0, '127.0.0.1', ready); });
  await assert.rejects(getFiles({ host: '127.0.0.1', port: silent.address().port, files: [], timeout: 100 }), /no answer/);
  silent.close();
});
