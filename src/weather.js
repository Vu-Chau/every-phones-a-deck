import fs from 'node:fs';

// The weather comes from Open-Meteo, which needs no account. It is only asked while the button is on
// the phone and someone has chosen a town, and it gets nothing but the place of that town.
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const PLACES = 'https://geocoding-api.open-meteo.com/v1/search';
const REFRESH_MS = 15 * 60_000; // new values come every quarter of an hour
const RETRY_MS = 2 * 60_000;
const TOO_OLD_MS = 2 * 3_600_000; // then no weather is better than the old one
const SOON = 6; // hours for the chance of rain on the button
const LIKELY = 50; // percent
const FAHRENHEIT = new Set(['US', 'BS', 'BZ', 'FM', 'KY', 'LR', 'MH', 'PW']);

// What the numbers of the World Meteorological Organization mean, as far as a button needs it
function kindOf(code) {
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code < 51) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return code >= 95 ? 'storm' : 'rain';
}
const NOW = { rain: 'Raining now', snow: 'Snowing now', storm: 'Storm now' };
const ICONS = { clear: ['moon', 'sun'], partly: ['cloud', 'sun-cloud'] }; // at night, by day

// Turns the answer into { degrees, kind, day, wet, hours: [{ from, chance }] }, the running hour first.
export function readWeather({ current, hourly }) {
  const kind = kindOf(current.weather_code);
  const wet = current.precipitation > 0 || kind in NOW;
  // A number belongs to the hour before its time, so the first one is over already.
  const hours = hourly.time.map((time, i) => ({ from: (Number(time.slice(11, 13)) + 23) % 24, chance: hourly.precipitation_probability[i] })).slice(1);
  return { degrees: Math.round(current.temperature_2m) || 0, kind: wet && !(kind in NOW) ? 'rain' : kind, day: Boolean(current.is_day), wet, hours };
}

const oClock = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`;

export function lookOfWeather({ degrees, kind, day, wet, hours }) {
  const chances = hours.slice(0, SOON).map(({ chance }) => chance).filter(Number.isFinite);
  const chance = chances.length ? `Rain ${Math.max(...chances)}%` : '';
  return { label: `${degrees}°`, detail: wet ? NOW[kind] : chance, icon: ICONS[kind]?.[Number(day)] || kind };
}

// What a tap says: when it starts, or when it stops
export function sayWeather({ wet, hours }) {
  const known = hours.filter(({ chance }) => Number.isFinite(chance));
  const change = known.findIndex(({ chance }) => (chance >= LIKELY) !== wet);
  if (!known.length) return '';
  if (change < 0) return wet ? `Wet for ${known.length} hours` : `Dry for ${known.length} hours`;
  if (change === 0) return wet ? 'Dry again soon' : 'Rain likely soon';
  return `${wet ? 'Dry again' : 'Rain likely'} from ${oClock(known[change].from)}`;
}

// Returns a clean copy of a place, or undefined when something in it isn't right.
export function checkPlace(place) {
  const { name, latitude, longitude, country } = place || {};
  const right = typeof name === 'string' && name.trim() && name.length <= 100
    && Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
  if (!right) return undefined;
  const round = (number) => Math.round(number * 100) / 100; // about a kilometre, finer than the forecast
  return { name: name.trim(), latitude: round(latitude), longitude: round(longitude), ...(/^[A-Z]{2}$/.test(country) && { country }) };
}

export function createWeather({ file, ask = fetch, now = Date.now }) {
  let show = () => {};
  let log = () => {};
  let shown; // the look that `show` got last
  let place;
  let weather;
  let got = 0; // when that weather came
  let next = 0; // when to ask again
  let following = false;
  let asking;
  try {
    place = checkPlace(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch { /* no town yet */ }

  async function get(address, values) {
    const answer = await ask(`${address}?${new URLSearchParams(values)}`, { signal: AbortSignal.timeout(10_000) });
    if (!answer.ok) throw new Error(`it answered with ${answer.status}`);
    return answer.json();
  }

  function lookNow() {
    if (!place) return { state: 'off', label: 'Weather', detail: 'No town yet' };
    return weather ? { ...lookOfWeather(weather), foot: place.name.split(',')[0] } : { state: 'off', label: 'Weather', detail: next ? 'No answer' : '' };
  }
  function draw() {
    if (weather && now() - got > TOO_OLD_MS) weather = undefined;
    const look = JSON.stringify(lookNow());
    if (look !== shown) show(JSON.parse(look));
    shown = look;
  }

  async function refresh() {
    const { latitude, longitude, country } = place;
    const asked = place;
    try {
      const answer = readWeather(await get(FORECAST, {
        latitude,
        longitude,
        current: 'temperature_2m,precipitation,weather_code,is_day',
        hourly: 'precipitation_probability',
        forecast_hours: 13,
        timezone: 'auto',
        temperature_unit: FAHRENHEIT.has(country) ? 'fahrenheit' : 'celsius',
      }));
      if (asked !== place) return; // another town was chosen in the meantime
      weather = answer;
      got = now();
      next = got + REFRESH_MS;
    } catch (error) {
      if (asked !== place) return;
      if (!next) log(`The weather service can't be reached: ${error.name === 'TimeoutError' ? 'no answer' : error.message}`);
      next = now() + RETRY_MS;
    }
    draw();
  }

  // Asks when it is time to. A clock that only looks each minute also comes right after the PC slept.
  function look() {
    if (!following || !place || now() < next) return asking;
    asking ||= refresh().finally(() => { asking = undefined; });
    return asking;
  }
  const minute = () => { draw(); return look(); };
  setInterval(minute, 60_000).unref();

  return {
    minute,
    town: () => place?.name,
    start(tools) {
      ({ show, log } = tools);
      draw();
    },
    // Only while the button is on the phone
    follow(on) {
      following = on;
      return look();
    },
    tell() {
      if (!place) return 'Choose your town in the app on the PC';
      return weather ? sayWeather(weather) : 'No weather right now';
    },
    async search(name) {
      const { results = [] } = await get(PLACES, { name, count: 6, language: 'en', format: 'json' });
      return results.map(({ name: town, admin1, country, country_code: code, latitude, longitude }) => checkPlace({
        name: [...new Set([town, admin1, country].filter(Boolean))].join(', '), latitude, longitude, country: code,
      })).filter(Boolean);
    },
    // Returns whether that was possible.
    choose(wanted) {
      const clean = checkPlace(wanted);
      if (!clean) return false;
      fs.writeFileSync(file, JSON.stringify(clean));
      [place, weather, next, asking] = [clean, undefined, 0, undefined];
      draw();
      look();
      return true;
    },
  };
}
