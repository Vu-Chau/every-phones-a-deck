// The weather from Open-Meteo, for the whole world. It needs no account, and gets nothing but the place of the town.
use crate::internet::get_json;
use crate::weather::{check_place, round, Kind, Place, Weather};
use serde_json::{json, Value};

const SOON: usize = 6; // hours for the chance of rain on the button
const LIKELY: f64 = 50.0; // percent
const FAHRENHEIT: [&str; 8] = ["US", "BS", "BZ", "FM", "KY", "LR", "MH", "PW"];

/// What the numbers of the World Meteorological Organization mean, as far as a button needs it
fn kind_of(code: i64) -> Kind {
    match code {
        ..=1 => Kind::Clear,
        2 => Kind::Partly,
        3 => Kind::Cloud,
        4..=50 => Kind::Fog,
        71..=77 | 85 | 86 => Kind::Snow,
        95.. => Kind::Storm,
        _ => Kind::Rain,
    }
}

/// When it starts, or when it stops. Each hour has its beginning and its chance of rain.
fn say_hours(wet: bool, hours: &[(u32, f64)]) -> String {
    let count = hours.len();
    match hours.iter().position(|(_, chance)| (*chance >= LIKELY) != wet) {
        _ if count == 0 => String::new(),
        None => format!("{} for {count} hours", if wet { "Wet" } else { "Dry" }),
        Some(0) => if wet { "Dry again soon" } else { "Rain likely soon" }.into(),
        Some(at) => {
            let hour = hours[at].0;
            format!("{} from {} {}", if wet { "Dry again" } else { "Rain likely" }, if hour % 12 == 0 { 12 } else { hour % 12 }, if hour < 12 { "am" } else { "pm" })
        }
    }
}

pub fn read_weather(answer: &Value) -> Option<Weather> {
    let (current, hourly) = (answer.get("current")?, answer.get("hourly")?);
    let kind = kind_of(current["weather_code"].as_f64()? as i64);
    let falls = matches!(kind, Kind::Rain | Kind::Snow | Kind::Storm);
    let wet = falls || current["precipitation"].as_f64().unwrap_or(0.0) > 0.0;
    // A number belongs to the hour before its time, so the first one is over already.
    let hours: Vec<(u32, Option<f64>)> = hourly["time"].as_array()?.iter().zip(hourly["precipitation_probability"].as_array()?).skip(1)
        .filter_map(|(time, chance)| Some(((time.as_str()?.get(11..13)?.parse::<u32>().ok()? + 23) % 24, chance.as_f64()))).collect();
    let known: Vec<(u32, f64)> = hours.iter().filter_map(|(from, chance)| Some((*from, (*chance)?))).collect();
    let chance = hours.iter().take(SOON).filter_map(|(_, chance)| *chance).reduce(f64::max);
    Some(Weather {
        degrees: round(current["temperature_2m"].as_f64()?),
        kind: if wet && !falls { Kind::Rain } else { kind },
        day: current["is_day"].as_f64().unwrap_or(0.0) > 0.0,
        wet,
        chance: chance.map(round),
        say: say_hours(wet, &known),
    })
}

pub fn ask(place: &Place) -> Result<Weather, String> {
    let fahrenheit = place.country.as_deref().is_some_and(|country| FAHRENHEIT.contains(&country));
    let answer = get_json("api.open-meteo.com", "/v1/forecast", &[
        ("latitude", place.latitude.to_string()),
        ("longitude", place.longitude.to_string()),
        ("current", "temperature_2m,precipitation,weather_code,is_day".into()),
        ("hourly", "precipitation_probability".into()),
        ("forecast_hours", "13".into()),
        ("timezone", "auto".into()),
        ("temperature_unit", if fahrenheit { "fahrenheit" } else { "celsius" }.into()),
    ])?;
    read_weather(&answer).ok_or("it said something else".into())
}

/// All towns with that name, also for the weather from elsewhere
pub fn search_towns(name: &str) -> Result<Vec<Value>, String> {
    let answer = get_json("geocoding-api.open-meteo.com", "/v1/search", &[("name", name.into()), ("count", "6".into()), ("language", "en".into()), ("format", "json".into())])?;
    Ok(read_towns(&answer))
}
fn read_towns(answer: &Value) -> Vec<Value> {
    let towns = answer["results"].as_array().into_iter().flatten().map(|one| {
        let mut words: Vec<&str> = vec![];
        for word in ["name", "admin1", "country"].into_iter().filter_map(|part| one[part].as_str()) {
            if !word.is_empty() && !words.contains(&word) {
                words.push(word);
            }
        }
        json!({ "name": words.join(", "), "latitude": one["latitude"], "longitude": one["longitude"], "country": one["country_code"] })
    });
    towns.filter_map(|town| check_place(&town)).map(|town| town.to_json()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(code: i64, rain: f64, chances: Vec<Value>) -> Value {
        let times: Vec<String> = (0..chances.len()).map(|i| format!("2025-01-01T{:02}:00", (21 + i) % 24)).collect();
        json!({ "current": { "temperature_2m": 21.6, "precipitation": rain, "weather_code": code, "is_day": 1 }, "hourly": { "time": times, "precipitation_probability": chances } })
    }

    #[test]
    fn it_reads_the_weather() {
        let one = read_weather(&answer(2, 0.0, vec![json!(90), json!(10), json!(20), json!(60), json!(null)])).unwrap();
        assert_eq!((one.degrees, one.kind, one.wet, one.chance, one.say.as_str()), (22, Kind::Partly, false, Some(60), "Rain likely from 11 pm"));
        let wet = read_weather(&answer(3, 0.4, vec![json!(0), json!(80), json!(70)])).unwrap();
        assert_eq!((wet.kind, wet.say.as_str()), (Kind::Rain, "Wet for 2 hours"));
        let soon = read_weather(&answer(95, 0.0, vec![json!(0), json!(10)])).unwrap();
        assert_eq!((soon.kind, soon.say.as_str()), (Kind::Storm, "Dry again soon"));
        let none = read_weather(&answer(0, 0.0, vec![json!(0), json!(null)])).unwrap();
        assert_eq!((none.chance, none.say.as_str()), (None, ""));
        assert!(read_weather(&json!({ "error": true })).is_none());
    }

    #[test]
    fn it_reads_towns() {
        let towns = read_towns(&json!({ "results": [
            { "name": "Singapore", "country": "Singapore", "country_code": "SG", "latitude": 1.28967, "longitude": 103.85007 },
            { "name": "Nowhere", "latitude": 99, "longitude": 0 },
        ] }));
        assert_eq!(towns, [json!({ "name": "Singapore", "latitude": 1.29, "longitude": 103.85, "country": "SG" })]);
        assert!(read_towns(&json!({})).is_empty());
    }
}
