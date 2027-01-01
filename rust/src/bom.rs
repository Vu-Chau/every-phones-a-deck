// The weather in Australia, from the Bureau of Meteorology's free service for programs: the temperature that the nearest
// weather station measured, and the forecast for the nearest place that has one. The Bureau only sees which state it is
// about, not the town.
use crate::clock::from_parts;
use crate::internet::get_files;
use crate::weather::{round, Kind, Place, Weather};
use std::collections::HashMap;
use windows::Win32::Foundation::SYSTEMTIME;

const HOST: &str = "ftp.bom.gov.au";
const FILES: &str = "/anon/gen/fwo/";
const PLACES: &str = "/anon/home/adfd/spatial/IDM00013.dbf"; // where the places in the forecasts are
const FORECAST: i64 = 3_600_000; // a forecast changes a few times a day, the measurements every ten minutes
const OLD: i64 = 90 * 60_000; // a station that has been silent for longer doesn't count
const FAR: f64 = 150.0; // kilometres

// The measurements, and the forecast
const STATES: [(&str, &str, &str); 8] = [
    ("New South Wales", "IDN60920", "IDN11060"), ("Australian Capital Territory", "IDN60920", "IDN11060"), ("Victoria", "IDV60920", "IDV10753"), ("Queensland", "IDQ60920", "IDQ11295"),
    ("South Australia", "IDS60920", "IDS10044"), ("Western Australia", "IDW60920", "IDW14199"), ("Tasmania", "IDT60920", "IDT16710"), ("Northern Territory", "IDD60920", "IDD10207"),
];
fn files_of(place: &Place) -> Option<(&'static str, &'static str)> {
    if place.country.as_deref() != Some("AU") {
        return None;
    }
    place.name.split(", ").find_map(|part| STATES.iter().find(|(state, ..)| *state == part)).map(|(_, measured, forecast)| (*measured, *forecast))
}
pub fn knows(place: &Place) -> bool {
    files_of(place).is_some()
}

/// The Bureau's numbers for its pictures
fn kind_of(code: f64) -> Kind {
    match code as i64 {
        1 | 2 | 14 => Kind::Clear,
        3 => Kind::Partly,
        6 | 10 | 13 => Kind::Fog,
        8 | 11 | 12 | 17 | 18 => Kind::Rain,
        15 => Kind::Snow,
        16 | 19 => Kind::Storm,
        _ => Kind::Cloud,
    }
}

// ---- Just enough to read these files. They are always written the same way.
fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let (_, rest) = tag.split_once(&format!(" {name}=\""))?;
    rest.split('"').next()
}
/// The text in the first <element> or <text> of this type.
fn value<'a>(text: &'a str, kind: &str) -> Option<&'a str> {
    let wanted = format!(" type=\"{kind}\"");
    text.split('<').find_map(|part| {
        let (tag, value) = part.split_once('>')?;
        ((tag.starts_with("element") || tag.starts_with("text")) && tag.contains(&wanted)).then_some(value)
    })
}
fn number(text: &str, kind: &str) -> Option<f64> {
    let value = value(text, kind)?.trim();
    let end = value.find(|c: char| !(c.is_ascii_digit() || ".-+".contains(c))).unwrap_or(value.len());
    value[..end].parse().ok()
}
/// "2025-01-01T03:30:00+00:00", or with a Z at its end
fn moment(text: Option<&str>) -> Option<i64> {
    let text = text?;
    let part = |from: usize, to: usize| text.get(from..to)?.parse::<u16>().ok();
    let parts = SYSTEMTIME { wYear: part(0, 4)?, wMonth: part(5, 7)?, wDay: part(8, 10)?, wHour: part(11, 13)?, wMinute: part(14, 16)?, wSecond: part(17, 19)?, ..Default::default() };
    let away = match text.get(19..).unwrap_or_default() {
        "" | "Z" => 0,
        zone => (i64::from(part(20, 22)?) * 60 + i64::from(part(23, 25)?)) * if zone.starts_with('-') { -60_000 } else { 60_000 },
    };
    Some(from_parts(&parts) - away)
}

trait Somewhere {
    fn place(&self) -> (f64, f64);
}
fn nearest<'a, T: Somewhere>(place: &Place, list: impl Iterator<Item = &'a T>) -> Result<&'a T, String> {
    let away = |one: &T| {
        let (latitude, longitude) = one.place();
        111.0 * (place.latitude - latitude).hypot((place.longitude - longitude) * place.latitude.to_radians().cos())
    };
    list.map(|one| (away(one), one)).filter(|(away, _)| *away <= FAR).min_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, one)| one).ok_or("there is nothing near this town".into())
}

#[derive(Clone, Debug)]
pub struct Station {
    id: String,
    place: (f64, f64),
    degrees: f64,
    lately: Option<f64>, // millimetres in ten minutes, which only some stations have
    fallen: Option<f64>, // since 9 in the morning
}
impl Somewhere for Station {
    fn place(&self) -> (f64, f64) {
        self.place
    }
}
fn read_station(xml: &str, place: &Place, now: i64) -> Result<Station, String> {
    let stations: Vec<Station> = xml.split("<station ").skip(1).filter_map(|text| {
        let tag = format!(" {}", text.split('>').next()?);
        if now - moment(attribute(text, "time-utc"))? >= OLD {
            return None;
        }
        Some(Station {
            id: attribute(&tag, "bom-id")?.into(),
            place: (attribute(&tag, "lat")?.parse().ok()?, attribute(&tag, "lon")?.parse().ok()?),
            degrees: number(text, "air_temperature")?,
            lately: number(text, "rain_ten"),
            fallen: number(text, "rainfall"),
        })
    }).collect();
    nearest(place, stations.iter()).cloned()
}

/// A place that has a forecast
struct Area {
    id: String,
    place: (f64, f64),
}
impl Somewhere for Area {
    fn place(&self) -> (f64, f64) {
        self.place
    }
}
/// The list of places is an old kind of table: a line about each column, and then rows of fixed width.
fn read_places(table: &[u8]) -> Option<Vec<Area>> {
    let pair = |at: usize| Some(u16::from_le_bytes(table.get(at..at + 2)?.try_into().ok()?) as usize);
    let (rows, start, width) = (pair(4)? | pair(6)? << 16, pair(8)?, pair(10)?);
    let mut columns: HashMap<String, (usize, usize)> = HashMap::new();
    let (mut at, mut from) = (32, 1);
    while at < start && *table.get(at)? != 13 {
        let name = table.get(at..at + 11)?.split(|c| *c == 0).next()?;
        let long = *table.get(at + 16)? as usize;
        columns.insert(String::from_utf8_lossy(name).into(), (from, from + long));
        (at, from) = (at + 32, from + long);
    }
    let read = |row: usize, name: &str| {
        let (from, to) = columns.get(name)?;
        let first = start + row * width;
        Some(String::from_utf8_lossy(table.get(first + from..first + to)?).trim().to_string())
    };
    (0..rows).map(|row| Some(Area { id: read(row, "AAC")?, place: (read(row, "LAT")?.parse().ok()?, read(row, "LON")?.parse().ok()?) })).collect()
}
/// The forecast of each place, still as text
fn areas_of(xml: &str) -> HashMap<String, String> {
    xml.split("<area ").skip(1).filter_map(|text| {
        let tag = format!(" {}", text.split('>').next()?);
        (attribute(&tag, "type")? == "location").then(|| Some((attribute(&tag, "aac")?.into(), text.into())))?
    }).collect()
}

#[derive(Debug)]
struct Day {
    from: i64,
    until: i64,
    kind: Kind,
    chance: Option<i64>,
    warmest: Option<f64>,
    words: String,
}
fn read_days(text: &str, now: i64) -> Result<(Day, Option<Day>), String> {
    let mut days = text.split("<forecast-period ").skip(1).filter_map(|day| {
        let tag = format!(" {}", day.split('>').next()?);
        Some(Day {
            from: moment(attribute(&tag, "start-time-utc"))?,
            until: moment(attribute(&tag, "end-time-utc"))?,
            kind: number(day, "forecast_icon_code").map_or(Kind::Cloud, kind_of),
            chance: number(day, "probability_of_precipitation").map(round),
            warmest: number(day, "air_temperature_maximum"),
            words: value(day, "precis").unwrap_or_default().replace("&amp;", "&").chars().take(60).collect(),
        })
    }).skip_while(|day| !(day.from <= now && now < day.until));
    days.next().map(|today| (today, days.next())).ok_or("its forecast is too old".into())
}
fn say_days(today: &Day, tomorrow: Option<&Day>) -> String {
    let next: Vec<String> = tomorrow.into_iter().flat_map(|day| [day.warmest.map(|warmest| format!("{}°", round(warmest))), day.chance.map(|chance| format!("rain {chance}%"))]).flatten().collect();
    let next = if next.is_empty() { String::new() } else { format!("Tomorrow {}", next.join(", ")) };
    [today.words.clone(), next].into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(" ")
}

/// Whether the sun is up, from its place in the sky
fn is_day(place: &Place, time: i64) -> bool {
    let days = time as f64 / 86_400_000.0 - 10_957.5; // since noon on 1 January 2000
    let mean = (357.529 + 0.98560028 * days).to_radians();
    let along = (280.459 + 0.98564736 * days + 1.915 * mean.sin() + 0.02 * (2.0 * mean).sin()).to_radians();
    let tilt = 23.439f64.to_radians();
    let up = (tilt.sin() * along.sin()).asin();
    let across = (tilt.cos() * along.sin()).atan2(along.cos());
    let turned = (280.46061837 + 360.98564737 * days + place.longitude).to_radians() - across;
    let latitude = place.latitude.to_radians();
    latitude.sin() * up.sin() + latitude.cos() * up.cos() * turned.cos() > (-0.833f64).to_radians().sin()
}

type Get = fn(&[String]) -> Result<Vec<Vec<u8>>, String>;
/// What it remembers between two times
pub struct Bom {
    get: Get,
    places: Vec<Area>, // of all forecasts, only asked for once
    forecast: Option<(&'static str, HashMap<String, String>, i64)>,
    before: Option<Station>,
}
impl Default for Bom {
    fn default() -> Bom {
        Bom { get: |files| get_files(HOST, 21, files), places: vec![], forecast: None, before: None }
    }
}
impl Bom {
    pub fn ask(&mut self, place: &Place, now: i64) -> Result<Weather, String> {
        let (measured, file) = files_of(place).ok_or("this town isn't in Australia")?;
        let fresh = self.forecast.as_ref().is_some_and(|(of, _, at)| *of == file && now - at < FORECAST);
        let mut wanted = vec![format!("{FILES}{measured}.xml")];
        if !fresh {
            wanted.push(format!("{FILES}{file}.xml"));
        }
        if self.places.is_empty() {
            wanted.push(PLACES.into());
        }
        let mut got = (self.get)(&wanted)?.into_iter();
        let mut next = || got.next().unwrap_or_default();
        let station = read_station(&String::from_utf8_lossy(&next()), place, now)?;
        if !fresh {
            self.forecast = Some((file, areas_of(&String::from_utf8_lossy(&next())), now));
        }
        if self.places.is_empty() {
            self.places = read_places(&next()).ok_or("its list of places can't be read")?;
        }
        let areas = self.forecast.as_ref().map(|(_, areas, _)| areas).ok_or("there is no forecast")?;
        let area = nearest(place, self.places.iter().filter(|area| areas.contains_key(&area.id)))?;
        let (today, tomorrow) = read_days(&areas[&area.id], now)?;
        let more = self.before.as_ref().is_some_and(|before| before.id == station.id && station.fallen > before.fallen && before.fallen.is_some());
        let wet = more || station.lately.is_some_and(|lately| lately > 0.0);
        let weather = Weather {
            degrees: round(station.degrees),
            kind: if wet && today.kind != Kind::Snow { Kind::Rain } else { today.kind },
            day: is_day(place, now),
            wet,
            chance: today.chance,
            say: say_days(&today, tomorrow.as_ref()),
        };
        self.before = Some(station);
        Ok(weather)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn town(name: &str) -> Place {
        Place { name: name.into(), latitude: -33.87, longitude: 151.21, country: Some("AU".into()), from: None }
    }
    const NOON: i64 = 1_735_696_800_000; // 2025-01-01 02:00 in Greenwich

    fn table() -> Vec<u8> {
        let rows = ["NSW_PT001  -33.90  151.20", "NSW_PT002  -30.00  151.20"];
        let columns = [("AAC", 11), ("LAT", 7), ("LON", 7)];
        let start = 32 + 32 * columns.len() + 1;
        let mut table = vec![3, 0, 0, 0];
        table.extend((rows.len() as u32).to_le_bytes());
        table.extend((start as u16).to_le_bytes());
        table.extend(26u16.to_le_bytes());
        table.resize(32, 0);
        for (name, long) in columns {
            let mut column = name.as_bytes().to_vec();
            column.resize(32, 0);
            column[16] = long;
            table.extend(column);
        }
        table.push(13);
        for row in rows {
            table.extend(format!(" {row}").as_bytes());
        }
        table
    }
    fn files(fallen: &str) -> String {
        let station = |id: &str, lat: &str, time: &str, degrees: &str| format!(r#"<station wmo-id="9" bom-id="{id}" lat="{lat}" lon="151.2"><period index="0" time-utc="{time}"><level><element units="Celsius" type="air_temperature">{degrees}</element><element type="rainfall" units="mm">{fallen}</element></level></period></station>"#);
        station("1", "-33.86", "2025-01-01T01:50:00+00:00", "24.5") + &station("2", "-33.87", "2024-12-31T20:50:00+00:00", "3.0") + &station("3", "-34.5", "2025-01-01T01:50:00+00:00", "19.0")
    }
    const FORECAST_FILE: &str = r#"<area aac="NSW_FA001" type="region"></area><area aac="NSW_PT001" description="Here" type="location">
        <forecast-period index="0" start-time-utc="2024-12-31T13:00:00Z" end-time-utc="2025-01-01T13:00:00Z"><element type="forecast_icon_code">3</element><text type="precis">Warm &amp; dry.</text><text type="probability_of_precipitation">20%</text></forecast-period>
        <forecast-period index="1" start-time-utc="2025-01-01T13:00:00Z" end-time-utc="2025-01-02T13:00:00Z"><element type="air_temperature_maximum" units="Celsius">31</element><text type="probability_of_precipitation">5%</text></forecast-period></area>"#;

    #[test]
    fn it_reads_the_nearest_station_and_forecast() {
        fn get(wanted: &[String]) -> Result<Vec<Vec<u8>>, String> {
            static ASKED: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
            let again = ASKED.fetch_add(1, std::sync::atomic::Ordering::SeqCst) > 0;
            assert_eq!(wanted.len(), if again { 1 } else { 3 }, "the forecast and the places are kept");
            Ok([files(if again { "1.2" } else { "0.2" }).into_bytes(), FORECAST_FILE.into(), table()].into_iter().take(wanted.len()).collect())
        }
        let mut bom = Bom { get, ..Default::default() };
        let place = town("Somewhere, New South Wales, Australia");
        let one = bom.ask(&place, NOON).unwrap();
        assert_eq!((one.degrees, one.kind, one.day, one.wet, one.chance, one.say.as_str()), (25, Kind::Partly, true, false, Some(20), "Warm & dry. Tomorrow 31°, rain 5%"));
        let rain = bom.ask(&place, NOON + 600_000).unwrap();
        assert!(rain.wet && rain.kind == Kind::Rain, "more has fallen since the last time");
    }

    #[test]
    fn it_only_knows_australia() {
        assert!(knows(&town("Hobart, Tasmania, Australia")) && !knows(&town("Hobart")));
        assert!(!knows(&Place { country: Some("US".into()), ..town("Victoria") }));
    }

    #[test]
    fn it_knows_when_the_sun_is_up() {
        let place = town("x");
        assert!(is_day(&place, NOON) && !is_day(&place, NOON + 12 * 3_600_000));
        assert!(is_day(&Place { latitude: 69.6, longitude: 18.9, ..town("x") }, 1_750_464_000_000), "midnight sun");
        assert_eq!(moment(Some("2025-01-01T13:00:00+11:00")), Some(NOON));
        assert_eq!(moment(Some("soon")), None);
    }
}
