import { getFiles } from './ftp.js';

// The weather in Australia, from the Bureau of Meteorology's free service for programs: the temperature
// that the nearest weather station measured, and the forecast for the nearest place that has one.
// The Bureau only sees which state it is about, not the town.
const HOST = 'ftp.bom.gov.au';
const FILES = '/anon/gen/fwo/';
const PLACES = '/anon/home/adfd/spatial/IDM00013.dbf'; // where the places in the forecasts are
const FORECAST_MS = 3_600_000; // a forecast changes a few times a day, the measurements every ten minutes
const OLD_MS = 90 * 60_000; // a station that has been silent for longer doesn't count
const FAR = 150; // kilometres

const NSW = ['IDN60920', 'IDN11060']; // the measurements, and the forecast
const STATES = {
  'New South Wales': NSW,
  'Australian Capital Territory': NSW,
  Victoria: ['IDV60920', 'IDV10753'],
  Queensland: ['IDQ60920', 'IDQ11295'],
  'South Australia': ['IDS60920', 'IDS10044'],
  'Western Australia': ['IDW60920', 'IDW14199'],
  Tasmania: ['IDT60920', 'IDT16710'],
  'Northern Territory': ['IDD60920', 'IDD10207'],
};
export const stateOf = ({ name, country }) => (country === 'AU' ? name.split(', ').find((part) => Object.hasOwn(STATES, part)) : undefined);

// The Bureau's numbers for its pictures
const KINDS = { 1: 'clear', 2: 'clear', 3: 'partly', 4: 'cloud', 6: 'fog', 8: 'rain', 9: 'cloud', 10: 'fog', 11: 'rain', 12: 'rain', 13: 'fog', 14: 'clear', 15: 'snow', 16: 'storm', 17: 'rain', 18: 'rain', 19: 'storm' };

const attribute = (tag, name) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
const valueOf = (text, type) => new RegExp(`<(?:element|text)[^>]* type="${type}"[^>]*>([^<]*)<`).exec(text)?.[1];
const numberOf = (text, type) => {
  const value = Number.parseFloat(valueOf(text, type));
  return Number.isFinite(value) ? value : undefined;
};
const kilometres = (a, b) => 111 * Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * Math.cos((a.latitude * Math.PI) / 180));
function nearest(place, list) {
  const [first] = list.map((one) => ({ ...one, away: kilometres(place, one) })).sort((a, b) => a.away - b.away);
  if (!first || first.away > FAR) throw new Error('there is nothing near this town');
  return first;
}

export function readStation(xml, place, now) {
  const stations = xml.split('<station ').slice(1).map((text) => ({
    id: attribute(` ${text}`, 'bom-id'),
    latitude: Number(attribute(` ${text}`, 'lat')),
    longitude: Number(attribute(` ${text}`, 'lon')),
    at: Date.parse(attribute(text, 'time-utc')),
    degrees: numberOf(text, 'air_temperature'),
    lately: numberOf(text, 'rain_ten'), // millimetres in ten minutes, which only some stations have
    fallen: numberOf(text, 'rainfall'), // since 9 in the morning
  }));
  return nearest(place, stations.filter(({ degrees, at }) => degrees !== undefined && now - at < OLD_MS));
}

// The list of places is an old kind of table: a line about each column, and then rows of fixed width.
export function readPlaces(table) {
  const [rows, start, width] = [table.readUInt32LE(4), table.readUInt16LE(8), table.readUInt16LE(10)];
  const columns = {};
  for (let at = 32, from = 1; table[at] !== 13 && at < start; at += 32) {
    columns[table.toString('latin1', at, at + 11).split('\0')[0]] = [from, from + table[at + 16]];
    from += table[at + 16];
  }
  return Array.from({ length: rows }, (_, i) => {
    const read = (name) => table.toString('latin1', ...columns[name].map((at) => start + i * width + at)).trim();
    return { area: read('AAC'), latitude: Number(read('LAT')), longitude: Number(read('LON')) };
  });
}

const areasOf = (xml) => new Map(xml.split('<area ').slice(1)
  .filter((text) => attribute(` ${text.slice(0, text.indexOf('>'))}`, 'type') === 'location')
  .map((text) => [attribute(` ${text}`, 'aac'), text]));

export function readForecast(text, now) {
  const days = text.split('<forecast-period ').slice(1).map((day) => ({
    from: Date.parse(attribute(` ${day}`, 'start-time-utc')),
    until: Date.parse(attribute(` ${day}`, 'end-time-utc')),
    kind: KINDS[numberOf(day, 'forecast_icon_code')] || 'cloud',
    chance: numberOf(day, 'probability_of_precipitation'),
    warmest: numberOf(day, 'air_temperature_maximum'),
    words: (valueOf(day, 'precis') || '').replaceAll('&amp;', '&').slice(0, 60),
  }));
  const i = days.findIndex(({ from, until }) => from <= now && now < until);
  if (i < 0) throw new Error('its forecast is too old');
  return { today: days[i], tomorrow: days[i + 1] };
}

function sayDays({ today, tomorrow }) {
  const next = [tomorrow?.warmest !== undefined && `${Math.round(tomorrow.warmest)}°`, tomorrow?.chance !== undefined && `rain ${tomorrow.chance}%`].filter(Boolean);
  return [today.words, next.length && `Tomorrow ${next.join(', ')}`].filter(Boolean).join(' ');
}

// Whether the sun is up, from its place in the sky
export function isDay({ latitude, longitude }, time) {
  const rad = Math.PI / 180;
  const days = time / 86_400_000 - 10_957.5; // since noon on 1 January 2000
  const mean = (357.529 + 0.98560028 * days) * rad;
  const along = (280.459 + 0.98564736 * days + 1.915 * Math.sin(mean) + 0.02 * Math.sin(2 * mean)) * rad;
  const tilt = 23.439 * rad;
  const up = Math.asin(Math.sin(tilt) * Math.sin(along));
  const across = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along));
  const turned = (280.46061837 + 360.98564737 * days + longitude) * rad - across;
  return Math.sin(latitude * rad) * Math.sin(up) + Math.cos(latitude * rad) * Math.cos(up) * Math.cos(turned) > Math.sin(-0.833 * rad);
}

export function createBom({ get = getFiles, now = Date.now } = {}) {
  let places; // of all forecasts, only asked for once
  let forecast = {}; // { file, areas, at }
  let before = {}; // the station the last time
  return async function ask(place) {
    const [measured, file] = STATES[stateOf(place)];
    const fresh = forecast.file === file && now() - forecast.at < FORECAST_MS;
    const wanted = [`${FILES}${measured}.xml`, ...(fresh ? [] : [`${FILES}${file}.xml`]), ...(places ? [] : [PLACES])];
    const got = await get({ host: HOST, files: wanted });
    const station = readStation(got.shift().toString('utf8'), place, now());
    if (!fresh) forecast = { file, areas: areasOf(got.shift().toString('utf8')), at: now() };
    if (!places) places = readPlaces(got.shift());
    const { area } = nearest(place, places.filter((one) => forecast.areas.has(one.area)));
    const days = readForecast(forecast.areas.get(area), now());
    const wet = station.lately > 0 || (station.id === before.id && station.fallen > before.fallen);
    before = station;
    return {
      degrees: Math.round(station.degrees) || 0,
      kind: wet && days.today.kind !== 'snow' ? 'rain' : days.today.kind,
      day: isDay(place, now()),
      wet,
      chance: days.today.chance,
      say: sayDays(days),
    };
  };
}
