// How large the buttons are, and where. The same rules as public/spans.js, which the app on the PC uses.
use crate::layout::{number, Profile};

pub const MOST_WIDE: usize = 6;
pub const MOST_HIGH: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area {
    pub spot: usize,
    pub wide: usize,
    pub high: usize,
}

/// For each spot which area covers it. A button only has its own spot in the layout. The others that it
/// covers are empty there: to its right and below, as far as it likes and there is space. `usual_wide` has
/// how many spots a function covers that nobody changed.
pub fn areas_of(layout: &Profile, usual_wide: impl Fn(&str) -> usize) -> Vec<Area> {
    let (columns, rows) = (layout.columns, layout.rows);
    let mut areas: Vec<Option<Area>> = vec![None; columns * rows];
    for spot in 0..areas.len() {
        if areas[spot].is_some() {
            continue;
        }
        let (likes_wide, likes_high) = match &layout.buttons[spot] {
            Some(button) => {
                let id = button["id"].as_str().unwrap_or_default();
                let size = |name| number(button.get(name)).map(|size| size as usize);
                (size("wide").unwrap_or_else(|| usual_wide(id)).min(columns), size("high").unwrap_or(1).min(rows))
            }
            None => (1, 1),
        };
        let is_free = |areas: &[Option<Area>], i: usize| areas[i].is_none() && layout.buttons[i].is_none();
        let mut area = Area { spot, wide: 1, high: 1 };
        while area.wide < likes_wide.min(columns - spot % columns) && is_free(&areas, spot + area.wide) {
            area.wide += 1;
        }
        while area.high < likes_high.min(rows - spot / columns) && (0..area.wide).all(|i| is_free(&areas, spot + area.high * columns + i)) {
            area.high += 1;
        }
        for row in 0..area.high {
            for i in 0..area.wide {
                areas[spot + row * columns + i] = Some(area);
            }
        }
    }
    areas.into_iter().flatten().collect()
}
