// The deck. The startup app starts it with the word "deck".
#![windows_subsystem = "windows"]

fn main() {
    let words: Vec<String> = std::env::args().skip(1).collect();
    match words.first().map(String::as_str) {
        Some("deck") => phone_deck::deck::run(words.iter().any(|word| word == "--preview")),
        _ => std::process::exit(2),
    }
}
