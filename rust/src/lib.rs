// Phone deck: an old phone as a control panel for this PC. docs/architecture.md says how the parts fit together.
#![allow(non_snake_case, non_upper_case_globals)]

mod actions;
mod audio;
mod board;
mod bom;
mod clock;
mod config;
pub mod deck;
mod doing;
mod internet;
mod keep_off;
mod layout;
mod local;
mod music;
mod network_cards;
mod notice;
mod open_meteo;
mod page;
mod pairing;
mod phone;
mod pictures;
mod power;
mod programs;
mod queue;
mod recent;
mod screen;
mod server;
mod setup_server;
mod spans;
mod speakers;
pub mod starter;
mod timer;
pub mod tools;
mod ui;
mod unikey;
mod util;
mod volume_bar;
mod watch_music;
mod weather;
mod web;
mod wifi;
mod youtube;

#[cfg(test)]
mod tests;
