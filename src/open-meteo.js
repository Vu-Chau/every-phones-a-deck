// The weather from Open-Meteo, for the whole world. It needs no account, and gets nothing but the place
// of the town.
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const PLACES = 'https://geocoding-api.open-meteo.com/v1/search';
const SOON = 6; // hours for the chance of rain on the button
const LIKELY = 50; // percent
const FAHRENHEIT = new Set(['US', 'BS', 'BZ', 'FM', 'KY', 'LR', 'MH', 'PW']);
const WET = new Set(['rain', 'snow', 'storm']);

// What the numbers of the World Meteorological Organization mean, as far as a button needs it
function kindOf(code) {
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code < 51) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return code >= 95 ? 'storm' : 'rain';
}

const oClock = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`;

// When it starts, or when it stops
function sayHours(wet, hours) {
  const known = hours.filter(({ chance }) => Number.isFinite(chance));
  const change = known.findIndex(({ chance }) => (chance >= LIKELY) !== wet);
  if (!known.length) return '';
  if (change < 0) return wet ? `Wet for ${known.length} hours` : `Dry for ${known.length} hours`;
  if (change === 0) return wet ? 'Dry again soon' : 'Rain likely soon';
  return `${wet ? 'Dry again' : 'Rain likely'} from ${oClock(known[change].from)}`;
}

// Turns the answer into { degrees, kind, day, wet, chance, say }.
export function readWeather({ current, hourly }) {
  const kind = kindOf(current.weather_code);
  const wet = current.precipitation > 0 || WET.has(kind);
  // A number belongs to the hour before its time, so the first one is over already.
  const hours = hourly.time.map((time, i) => ({ from: (Number(time.slice(11, 13)) + 23) % 24, chance: hourly.precipitation_probability[i] })).slice(1);
  const chances = hours.slice(0, SOON).map(({ chance }) => chance).filter(Number.isFinite);
  return {
    degrees: Math.round(current.temperature_2m) || 0,
    kind: wet && !WET.has(kind) ? 'rain' : kind,
    day: Boolean(current.is_day),
    wet,
    chance: chances.length ? Math.max(...chances) : undefined,
    say: sayHours(wet, hours),
  };
}

async function get(ask, address, values) {
  const answer = await ask(`${address}?${new URLSearchParams(values)}`, { signal: AbortSignal.timeout(10_000) });
  if (!answer.ok) throw new Error(`it answered with ${answer.status}`);
  return answer.json();
}

export const createOpenMeteo = (ask = fetch) => async ({ latitude, longitude, country }) => readWeather(await get(ask, FORECAST, {
  latitude,
  longitude,
  current: 'temperature_2m,precipitation,weather_code,is_day',
  hourly: 'precipitation_probability',
  forecast_hours: 13,
  timezone: 'auto',
  temperature_unit: FAHRENHEIT.has(country) ? 'fahrenheit' : 'celsius',
}));

// All towns with that name, also for the weather from elsewhere
export async function searchTowns(name, ask = fetch) {
  const { results = [] } = await get(ask, PLACES, { name, count: 6, language: 'en', format: 'json' });
  return results.map(({ name: town, admin1, country, country_code: code, latitude, longitude }) => ({
    name: [...new Set([town, admin1, country].filter(Boolean))].join(', '), latitude, longitude, country: code,
  }));
}
