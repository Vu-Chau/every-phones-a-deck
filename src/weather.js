import fs from 'node:fs';
import { createBom, stateOf } from './bom.js';
import { createOpenMeteo, searchTowns } from './open-meteo.js';

// The weather for one town. The deck only asks for it while the button is on the phone and a town is
// chosen. In Australia it asks the Bureau of Meteorology, unless someone chooses Open-Meteo.
// Each source gives { degrees, kind, day, wet, chance, say }.
export const SOURCES = [{ id: 'bom', name: 'Bureau of Meteorology' }, { id: 'open-meteo', name: 'Open-Meteo' }];
const REFRESH_MS = 15 * 60_000; // new values come every quarter of an hour
const RETRY_MS = 2 * 60_000;
const TOO_OLD_MS = 2 * 3_600_000; // then no weather is better than the old one

const NOW = { rain: 'Raining now', snow: 'Snowing now', storm: 'Storm now' };
const ICONS = { clear: ['moon', 'sun'], partly: ['cloud', 'sun-cloud'] }; // at night, by day

// `kind` is the sky: clear, partly, cloud, fog, rain, snow or storm. `wet` means that it falls right now.
export function lookOfWeather({ degrees, kind, day, wet, chance }) {
  const rain = chance === undefined ? '' : `Rain ${chance}%`;
  return { label: `${degrees}°`, detail: wet ? NOW[kind] : rain, icon: ICONS[kind]?.[Number(day)] || kind };
}

// Returns a clean copy of a place, or undefined when something in it isn't right.
export function checkPlace(place) {
  const { name, latitude, longitude, country, from } = place || {};
  const right = typeof name === 'string' && name.trim() && name.length <= 100
    && Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
  if (!right) return undefined;
  const round = (number) => Math.round(number * 100) / 100; // about a kilometre, finer than the forecast
  return { name: name.trim(), latitude: round(latitude), longitude: round(longitude), ...(/^[A-Z]{2}$/.test(country) && { country }), ...(from === 'open-meteo' && { from }) };
}

const sourceOf = (place) => (stateOf(place) && !place.from ? 'bom' : 'open-meteo');

export function createWeather({ file, ask = fetch, now = Date.now, bom = createBom({ now }) }) {
  const sources = { bom, 'open-meteo': createOpenMeteo(ask) };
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
    const asked = place;
    try {
      const answer = await sources[sourceOf(place)](place);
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
      return weather ? weather.say : 'No weather right now';
    },
    search: async (name) => (await searchTowns(name, ask)).map(checkPlace).filter(Boolean),
    // Where it comes from, and what else is possible for this town
    source: () => place && { now: sourceOf(place), all: stateOf(place) ? SOURCES : [] },
    from(id) {
      if (!place || !SOURCES.some((one) => one.id === id)) return false;
      return this.choose({ ...place, from: id });
    },
    // Returns whether that was possible.
    choose(wanted) {
      const clean = checkPlace({ from: place?.from, ...wanted }); // the choice stays with another town
      if (!clean) return false;
      fs.writeFileSync(file, JSON.stringify(clean));
      [place, weather, next, asking] = [clean, undefined, 0, undefined];
      draw();
      look();
      return true;
    },
  };
}
