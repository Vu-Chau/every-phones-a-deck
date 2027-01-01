// What is on the page in a window of YouTube Music's app: what plays, the songs that come next, and the playlists. It
// finds everything by its class, because the words depend on the language. When YouTube Music changes its page, this is
// the file to look at.
use crate::page::{Page, Part, BUTTON, LINK, TAB, TEXT};
use crate::programs::{about, apps_named, handle, last_used, registry_text, run, windows_of, Root, Window, SONGS, YOUTUBE_MUSIC};
use crate::recent::is_name;
use crate::server::Says;
use crate::util::clean;
use std::time::{Duration, Instant};
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};

/// A song on the page, or a playlist. `part` is the number of the part that plays it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Entry {
    pub part: usize,
    pub title: String,
    pub artist: String,
}
struct List {
    title: String,
    link: usize, // to its page
    does: String, // what its button says
}

fn starts(part: &Part, with: &str) -> bool {
    part.class.starts_with(with)
}
fn has(part: &Part, class: &str) -> bool {
    part.class.contains(class)
}

/// The title in the bar at the bottom. It is there on every page of the app.
fn plays_in(parts: &[Part]) -> String {
    parts.iter().find(|part| starts(part, "title ") && has(part, "ytmusic-player-bar")).map(|part| clean(&part.name)).unwrap_or_default()
}

/// Each song is a button with its picture, then its title and its artist as text, and then parts that belong to the queue
/// by their class.
fn songs_in(parts: &[Part]) -> Vec<Entry> {
    let (mut songs, mut song): (Vec<Entry>, Option<Entry>) = (vec![], None);
    for (i, part) in parts.iter().enumerate() {
        if part.kind == BUTTON && has(part, "ytmusic-item-thumbnail-overlay-renderer") {
            song = Some(Entry { part: i, ..Default::default() });
            continue;
        }
        let Some(one) = song.as_mut() else { continue };
        if part.kind == TEXT && one.title.is_empty() {
            one.title = clean(&part.name);
        } else if part.kind == TEXT && one.artist.is_empty() && !part.name.contains('•') {
            one.artist = clean(&part.name);
        } else if has(part, "ytmusic-player-queue-item") {
            songs.extend(song.take().filter(|song| !song.title.is_empty()));
        }
    }
    songs
}

/// What brings that list into view: the first of the tabs when another one is open, such as the words of the song.
/// Otherwise the button that opens the song's page.
fn opener_in(parts: &[Part]) -> Option<usize> {
    let after = |class: &str| (1..parts.len()).rev().find(|&i| parts[i].kind == BUTTON && has(&parts[i - 1], class));
    parts.iter().position(|part| part.kind == TAB && has(part, "tab-header")).or_else(|| after("toggle-player-page-button"))
}

/// "Playing from" and then the name of the list, right before the part for its header.
fn from_in(parts: &[Part]) -> String {
    (1..parts.len()).find(|&i| has(&parts[i], "ytmusic-queue-header-renderer")).map(|i| clean(&parts[i - 1].name)).unwrap_or_default()
}

/// The playlists in the menu on the left, each with a link to its page and a button that plays it. Home and Library are
/// entries of the same kind, but have no such button. Needs all parts, because the name is a text inside a link.
fn playlists_in(parts: &[Part]) -> Vec<List> {
    let (mut lists, mut list, mut reads): (Vec<List>, Option<List>, bool) = (vec![], None, false);
    for (i, part) in parts.iter().enumerate() {
        if part.kind == LINK && has(part, "ytmusic-guide-entry-renderer") {
            (list, reads) = (Some(List { title: String::new(), link: i, does: String::new() }), false);
            continue;
        }
        let Some(one) = list.as_mut() else { continue };
        if part.kind == TEXT && reads {
            one.title = clean(&(one.title.clone() + &part.name));
        } else if part.kind == BUTTON {
            one.does = clean(&part.name);
            // Library has another one, for a new playlist.
            lists.extend(list.take().filter(|list| has(part, "ytmusic-guide-entry-renderer") && !list.title.is_empty()));
        } else {
            reads = starts(part, "title ");
        }
    }
    lists
}

/// The page of a playlist: its name, and its songs with their play buttons. Each has a title, an artist and sometimes an
/// album. A song that YouTube Music can't play has no button. Below them are suggestions, which don't belong to it. Needs
/// all parts too.
fn one_playlist_in(parts: &[Part]) -> (String, Vec<Entry>) {
    #[derive(PartialEq)]
    enum Reads {
        Nothing,
        Title,
        Artist,
    }
    let (mut name, mut songs, mut reads): (String, Vec<Entry>, Reads) = (String::new(), vec![], Reads::Nothing);
    for (i, part) in parts.iter().enumerate() {
        if name.is_empty() {
            if part.kind == TEXT && has(part, "ytmusic-responsive-header-renderer") {
                name = clean(&part.name);
            }
            continue;
        }
        if has(part, "ytmusic-shelf-renderer") {
            break;
        }
        if part.kind == BUTTON && has(part, "ytmusic-item-thumbnail-overlay-renderer") {
            songs.push(Entry { part: i, ..Default::default() });
            reads = Reads::Nothing;
            continue;
        }
        let Some(song) = songs.last_mut() else { continue };
        if has(part, "ytmusic-responsive-list-item-renderer") {
            reads = if starts(part, "title ") { Reads::Title } else if has(part, "complex-string") && song.artist.is_empty() { Reads::Artist } else { Reads::Nothing };
        } else if part.kind == TEXT && reads != Reads::Nothing {
            if reads == Reads::Title { &mut song.title } else { &mut song.artist }.push_str(&part.name);
        }
    }
    for song in &mut songs {
        song.title = clean(&song.title);
        song.artist = clean(song.artist.trim_end().trim_end_matches('•'));
    }
    songs.retain(|song| !song.title.is_empty());
    (name, songs)
}

/// Whether this song of a playlist plays right now, so that its button would pause it. Then the button begins with another
/// word than those of the playlists in the menu, in any language. `now` is the title of what plays.
fn plays_already(song: &Entry, does: &str, lists: &[List], now: &str) -> bool {
    let word = clean(does.find(&song.title).map_or("", |at| &does[..at]));
    song.title == now && lists.iter().filter(|list| list.does == word).count() < 2 // one of them can be the one that plays
}

/// The button that opens this menu when the window is too narrow for it.
fn menu_in(parts: &[Part]) -> Option<usize> {
    (1..parts.len()).find(|&i| parts[i].kind == BUTTON && has(&parts[i - 1], "guide-button"))
}

/// The number of the one with this title. It can be there twice, and the list can have moved since someone read it, so it
/// takes the nearest one.
fn nearest<'a>(titles: impl Iterator<Item = &'a String>, number: usize, title: &str) -> Option<usize> {
    titles.enumerate().filter(|(_, one)| *one == title).map(|(i, _)| i).min_by_key(|i| i.abs_diff(number))
}
fn press_nearest(parts: &[Part], songs: &[Entry], number: usize, title: &str) -> bool {
    nearest(songs.iter().map(|song| &song.title), number, title).is_some_and(|i| parts[songs[i].part].press())
}
fn press(parts: &[Part], which: Option<usize>) -> bool {
    which.is_some_and(|i| parts[i].press())
}

const GONE: &str = "This song is gone";
fn sleep(ms: u64) {
    std::thread::sleep(Duration::from_millis(ms));
}
fn until(ms: u64) -> Instant {
    Instant::now() + Duration::from_millis(ms)
}

/// Where the app plays this song: the song and the list.
pub fn link_of(title: &str) -> Option<(String, String)> {
    windows_of(YOUTUBE_MUSIC).into_iter().find_map(|window| {
        let page = Page::read(window, false)?;
        (plays_in(&page.parts) == title).then(|| link_in(&page.address())).flatten() // otherwise another player has this song
    })
}
fn link_in(address: &str) -> Option<(String, String)> {
    let values = address.strip_prefix(SONGS)?;
    let value = |name: &str| values.split(['&', '#']).find_map(|part| part.strip_prefix(name)?.strip_prefix('='));
    let song = value("v").filter(|song| is_name(song, 11, 11))?;
    Some((song.into(), value("list").filter(|list| is_name(list, 1, 100)).unwrap_or_default().into()))
}

/// The app can have several windows. The right one has this title in the bar at its bottom.
fn find_queue(title: &str) -> Option<(Page, Vec<Entry>)> {
    for _ in 0..4 {
        for window in windows_of(YOUTUBE_MUSIC) {
            let Some(mut page) = Page::read(window, false).filter(|page| plays_in(&page.parts) == title) else { continue };
            let mut songs = songs_in(&page.parts);
            if songs.is_empty() && press(&page.parts, opener_in(&page.parts)) {
                // Its page with the list was closed.
                let latest = until(1500);
                while songs.is_empty() && Instant::now() < latest {
                    sleep(150);
                    page = Page::read(window, false).unwrap_or(page);
                    songs = songs_in(&page.parts);
                }
            }
            return (!songs.is_empty()).then_some((page, songs));
        }
        sleep(150);
    }
    None
}
/// What it plays next: the name of that list and the songs, or nothing when `title` doesn't play there.
pub fn read_queue(title: &str) -> Option<(String, Vec<Entry>)> {
    find_queue(title).map(|(page, songs)| (from_in(&page.parts), songs))
}
/// Plays the song with that number, if it still has that title.
pub fn play_in_queue(title: &str, number: usize, wanted: &str) -> Says {
    Ok(match find_queue(title) {
        None => "The list is gone",
        Some((page, songs)) if press_nearest(&page.parts, &songs, number, wanted) => "",
        _ => GONE,
    }.into())
}

/// A window with the playlists in its menu.
struct Menu {
    window: Window,
    page: Page,
    lists: Vec<List>,
}
/// Right after the app opened, its menu takes a moment to fill.
fn find_playlists() -> Option<Menu> {
    let (latest, mut opened) = (until(5000), false);
    while Instant::now() < latest {
        for window in windows_of(YOUTUBE_MUSIC) {
            let Some(page) = Page::read(window, true) else { continue };
            let lists = playlists_in(&page.parts);
            if !lists.is_empty() {
                return Some(Menu { window, page, lists });
            }
            if !opened && latest - Instant::now() < Duration::from_millis(2500) {
                opened = press(&page.parts, menu_in(&page.parts)); // still nothing, so it is probably closed
            }
        }
        sleep(200);
    }
    None
}
pub fn read_playlists() -> Vec<String> {
    find_playlists().map(|menu| menu.lists.into_iter().map(|list| list.title).collect()).unwrap_or_default()
}

/// A window with the page of a playlist.
struct Opened {
    menu: Menu,
    page: Option<Page>, // another one than the menu's
    songs: Vec<Entry>,
}
impl Opened {
    fn page(&self) -> &Page {
        self.page.as_ref().unwrap_or(&self.menu.page)
    }
    /// While something plays, the window goes back to the page of that song, see `show_song`.
    fn back_to_song(&self) {
        let parts = &self.page().parts;
        if !plays_in(parts).is_empty() {
            press(parts, opener_in(parts));
        }
    }
}
/// Opens the page of the playlist with that number, if it still has that name, and waits for its songs. For a moment, the
/// page can still have the songs of the one before. So it needs the right name, another address, and the same songs twice
/// in a row. When someone chooses a song, that page is mostly still open.
fn open_playlist(number: usize, name: &str, title: Option<&str>) -> Option<Opened> {
    let menu = find_playlists()?;
    let (now, songs) = one_playlist_in(&menu.page.parts);
    if title.is_some_and(|title| now == name && songs.iter().any(|song| song.title == title)) {
        return Some(Opened { menu, page: None, songs });
    }
    let before = if now.is_empty() { String::new() } else { menu.page.address() };
    let wanted = nearest(menu.lists.iter().map(|list| &list.title), number, name)?;
    if !menu.page.parts[menu.lists[wanted].link].press() {
        return None;
    }
    let (started, mut last) = (Instant::now(), vec![]);
    while started.elapsed() < Duration::from_secs(6) {
        sleep(200);
        let Some(page) = Page::read(menu.window, true) else { continue };
        let (now, songs) = one_playlist_in(&page.parts);
        let titles: Vec<String> = songs.iter().map(|song| song.title.clone()).collect();
        let same = !titles.is_empty() && titles == last;
        last = titles;
        if same && now == name && (page.address() != before || started.elapsed() > Duration::from_millis(1200)) {
            return Some(Opened { menu, page: Some(page), songs });
        }
    }
    None
}
/// The songs of one of them. For that, the app opens its page.
pub fn read_playlist(number: usize, name: &str) -> Vec<Entry> {
    let Some(opened) = open_playlist(number, name, None) else { return vec![] };
    opened.back_to_song();
    opened.songs
}
/// Plays the playlist from that song on.
pub fn play_in_playlist(number: usize, name: &str, song: usize, title: &str) -> Says {
    let Some(opened) = open_playlist(number, name, Some(title)) else { return Ok("This playlist is gone".into()) };
    let parts = &opened.page().parts;
    let done = nearest(opened.songs.iter().map(|song| &song.title), song, title).is_some_and(|i| {
        let song = &opened.songs[i];
        plays_already(song, &parts[song.part].name, &opened.menu.lists, &plays_in(parts)) || parts[song.part].press()
    });
    if !done {
        opened.back_to_song();
        return Ok(GONE.into());
    }
    show_song(opened.menu.window);
    Ok("".into())
}

/// Opens the page of the song that starts now, if the app doesn't do that. Only there, the window has the address of each
/// song, for the last songs on the phone. The phone doesn't wait for it.
fn show_song(window: Window) {
    crate::util::spawn("song", move || {
        let latest = until(4000);
        while Instant::now() < latest {
            sleep(400);
            if Page::read(window, false).is_none_or(|page| plays_in(&page.parts).is_empty()) {
                continue;
            }
            sleep(600); // for an app that does it by itself
            if let Some(page) = Page::read(window, false).filter(|page| songs_in(&page.parts).is_empty()) {
                press(&page.parts, opener_in(&page.parts));
            }
            return;
        }
    });
}

/// Plays a song in the app, or a list when there is no song. The app always opens another window for it. The ones before
/// are closed then: this is only used while nothing plays in them.
pub fn play_song(song: Option<&str>, list: &str, title: Option<&str>) -> Says {
    if song.is_some_and(|song| !is_name(song, 1, 100)) || !is_name(list, 0, 100) {
        return Ok(GONE.into());
    }
    let apps = apps_named(YOUTUBE_MUSIC);
    if apps.is_empty() {
        return Ok(format!("{YOUTUBE_MUSIC} isn't on this PC").into());
    }
    let before = windows_of(YOUTUBE_MUSIC);
    let values: Vec<String> = [("v", song.unwrap_or_default()), ("list", list)].into_iter().filter(|(_, value)| !value.is_empty()).map(|(name, value)| format!("{name}={value}")).collect();
    let (browser, how) = browser_of(&last_used(&apps)).ok_or("this app doesn't say which browser it belongs to")?;
    if !run(&browser, &format!(r#"{how} "--app-launch-url-for-shortcuts-menu-item={SONGS}{}""#, values.join("&")), None) {
        return Err("its browser didn't start".into());
    }
    let latest = until(7000);
    while Instant::now() < latest {
        sleep(50);
        let Some(window) = windows_of(YOUTUBE_MUSIC).into_iter().find(|window| !before.contains(window)) else { continue };
        for old in &before {
            let _ = unsafe { PostMessageW(Some(handle(*old)), WM_CLOSE, WPARAM(0), LPARAM(0)) };
        }
        return Ok(if title.is_none_or(|title| is_right(window, title)) { "" } else { GONE }.into());
    }
    if before.is_empty() { Err("it didn't open".into()) } else { Ok("".into()) } // another browser may use the same window again
}
/// Whether the song with this title plays there. Its address was noted from the window, so it can be the one of another
/// song. Then this presses the right one in the list that is open now.
fn is_right(window: Window, title: &str) -> bool {
    let (mut latest, mut pressed) = (until(12_000), false);
    while Instant::now() < latest {
        sleep(250);
        let Some(page) = Page::read(window, false) else { continue };
        let plays = plays_in(&page.parts);
        if plays == title {
            return true;
        }
        if !plays.is_empty() && !pressed && press_nearest(&page.parts, &songs_in(&page.parts), 0, title) {
            (pressed, latest) = (true, latest.min(until(4000)));
        }
    }
    pressed
}

/// The browser that an app belongs to, with its profile and the app's own number, as the start menu has them: Chrome in the
/// shortcut, Edge in the description of the app.
fn browser_of(app: &str) -> Option<(String, String)> {
    let mut how = about(app, "System.Link.Arguments");
    let mut browser = about(app, "System.Link.TargetParsingPath");
    if !how.contains("--app-id=") {
        how = std::fs::read_to_string(format!(r"{}\AppxManifest.xml", about(app, "System.AppUserModel.PackageInstallPath"))).ok()?;
        browser = registry_text(Root::Machine, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe", "");
        if browser.is_empty() {
            browser = "msedge.exe".into();
        }
    }
    let (number, profile) = read_how(&how)?;
    Some((browser, format!(r#""--profile-directory={profile}" --app-id={number}"#)))
}
fn read_how(how: &str) -> Option<(String, String)> {
    let number: String = how.split("--app-id=").nth(1)?.chars().take_while(|c| ('a'..='p').contains(c)).collect();
    let rest = how.split("profile-directory").nth(1)?;
    let rest = rest.strip_prefix(['=', '?'])?.trim_start_matches('"');
    let profile = rest.split(['"', ';']).next()?.split(" --").next()?;
    (number.len() == 32 && !profile.is_empty()).then(|| (number, profile.into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ENTRY: &str = "style-scope ytmusic-guide-entry-renderer";
    const ROW: &str = "ytmusic-responsive-list-item-renderer";
    fn part(kind: i32, name: &str, class: &str) -> Part {
        Part::new(kind, name, class)
    }
    fn song(title: &str, artist: &str) -> [Part; 4] {
        [part(BUTTON, "Play", "x ytmusic-item-thumbnail-overlay-renderer"), part(TEXT, title, ""), part(TEXT, artist, ""), part(0, "", "ytmusic-player-queue-item")]
    }

    #[test]
    fn it_finds_what_plays_and_what_comes_next() {
        let mut parts = vec![part(0, "", "toggle-player-page-button"), part(BUTTON, "Open", ""), part(TEXT, " One \n song ", "title style-scope ytmusic-player-bar")];
        assert_eq!((plays_in(&parts).as_str(), opener_in(&parts), from_in(&parts).as_str()), ("One song", Some(1), ""));
        parts.extend([part(TEXT, "Quiet  evening", ""), part(0, "", "ytmusic-queue-header-renderer"), part(TAB, "Up next", "tab-header x")]);
        parts.extend(song("One", "Someone"));
        parts.extend(song("Two", "3:45 • x"));
        parts.extend(song("One", "Another"));
        assert_eq!((from_in(&parts).as_str(), opener_in(&parts)), ("Quiet evening", Some(5)));
        let songs = songs_in(&parts);
        assert_eq!(songs.iter().map(|song| format!("{} {}", song.title, song.artist)).collect::<Vec<_>>(), ["One Someone", "Two ", "One Another"]);
        let titles = || songs.iter().map(|song| &song.title);
        assert_eq!((nearest(titles(), 0, "One"), nearest(titles(), 2, "One"), nearest(titles(), 1, "Three")), (Some(0), Some(2), None));
    }

    #[test]
    fn it_finds_the_playlists_and_their_songs() {
        let menu = |name: &str, button: &str, class: &str| vec![part(LINK, "", ENTRY), part(0, "", "title style-scope ytmusic-guide-entry-renderer"), part(TEXT, name, ""), part(BUTTON, button, class)];
        let mut parts: Vec<Part> = [menu("Home", "New playlist", "other"), menu("Morning", "Play", ENTRY), menu("Evening", "Play", ENTRY)].into_iter().flatten().collect();
        let lists = playlists_in(&parts);
        assert_eq!(lists.iter().map(|list| (list.title.as_str(), list.link)).collect::<Vec<_>>(), [("Morning", 4), ("Evening", 8)]);

        let row = |title: &str, artist: &str| vec![part(BUTTON, &format!("Play {title}"), "ytmusic-item-thumbnail-overlay-renderer"), part(0, "", &format!("title {ROW}")), part(TEXT, title, ""), part(0, "", &format!("complex-string {ROW}")), part(TEXT, artist, ""), part(TEXT, " • ", ""), part(0, "", &format!("complex-string {ROW}")), part(TEXT, "An album", "")];
        parts.push(part(TEXT, "Evening", "x ytmusic-responsive-header-renderer"));
        parts.extend(row("One", "Someone"));
        parts.extend(row("Two", "Another"));
        parts.push(part(0, "", "ytmusic-shelf-renderer"));
        parts.extend(row("Only suggested", "x"));
        let (name, songs) = one_playlist_in(&parts);
        assert_eq!((name.as_str(), songs.len(), songs[1].title.as_str(), songs[1].artist.as_str()), ("Evening", 2, "Two", "Another"));
        assert!(!plays_already(&songs[0], "Play One", &lists, "One") && plays_already(&songs[0], "Pause One", &lists, "One") && !plays_already(&songs[0], "Pause One", &lists, "Two"));
    }

    #[test]
    fn it_reads_addresses() {
        let link = |address: &str| link_in(address).map(|(song, list)| format!("{song} {list}"));
        assert_eq!(link("https://music.youtube.com/watch?v=abc-EFGH_12&list=LM").unwrap(), "abc-EFGH_12 LM");
        assert_eq!(link("https://music.youtube.com/watch?list=LM&v=abcdefghijk").unwrap(), "abcdefghijk LM");
        assert_eq!(link("https://music.youtube.com/watch?v=abcdefghijk").unwrap(), "abcdefghijk ");
        for wrong in ["https://music.youtube.com/watch?v=short", "https://elsewhere.example/watch?v=abcdefghijk", "https://music.youtube.com/playlist?list=LM", ""] {
            assert_eq!(link(wrong), None);
        }
        let id = "abcdefghijklmnopabcdefghijklmnop";
        assert_eq!(read_how(&format!(r#""--profile-directory=Profile 2" --app-id={id}"#)).unwrap(), (id.into(), "Profile 2".into()));
        assert_eq!(read_how(&format!("--profile-directory=Default --app-id={id}")).unwrap().1, "Default");
        assert_eq!(read_how(&format!("x?profile-directory?Default;--app-id={id};")).unwrap().1, "Default");
        assert!(read_how("--app-id=abc --profile-directory=Default").is_none());
    }
}
