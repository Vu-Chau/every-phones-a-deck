// The logos that someone can choose for a button instead of the program's own: our examples, which are in
// public/logos and free to publish, our line drawing, or a picture of their own.
use crate::layout::Profile;
use crate::util::{from_base64, is_hex, sha256};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

pub const DRAWN: &str = "drawn";
pub const LOGOS: [(&str, &str); 8] = [
    ("logo-sword", "Sword"), ("logo-screens", "Two screens"), ("logo-boat", "Boat"), ("logo-planet", "Planet"),
    ("logo-friends", "Friends"), ("logo-drawers", "Drawers"), ("logo-cassette", "Cassette"), ("logo-cat", "Cat"),
];
const LONGEST_SIDE: u32 = 256; // in pixels; the app makes a picture that small before it sends it
const MOST: usize = 40;

fn is_own(value: &str) -> bool {
    value.strip_prefix("own-").is_some_and(|id| is_hex(id, 16))
}
pub fn is_picture(value: &str) -> bool {
    value == DRAWN || is_own(value) || LOGOS.iter().any(|(id, _)| *id == value)
}

/// Someone's own picture in an address, such as /pictures/own-0123456789abcdef.png.
pub fn own_picture(path: &str, folder: &Path) -> Option<PathBuf> {
    let id = path.strip_prefix("/pictures/")?.strip_suffix(".png")?;
    is_own(id).then(|| folder.join(format!("{id}.png")))
}

// A picture has its size in the first part, right after its kind.
fn is_small_png(data: &[u8]) -> bool {
    let side = |at: usize| u32::from_be_bytes([data[at], data[at + 1], data[at + 2], data[at + 3]]);
    data.len() >= 33 && data.starts_with(b"\x89PNG\r\n\x1a\n") && &data[12..16] == b"IHDR" && [16, 20].iter().all(|&at| (1..=LONGEST_SIDE).contains(&side(at)))
}

/// Someone's own pictures. They stay in this folder, next to the icons of the programs.
pub struct Pictures(pub PathBuf);
impl Pictures {
    fn at(&self, id: &str) -> PathBuf {
        self.0.join(format!("{id}.png"))
    }
    /// The oldest first. Empty when there is no such folder yet.
    pub fn list(&self) -> Vec<String> {
        let Ok(all) = std::fs::read_dir(&self.0) else { return vec![] };
        let mut found: Vec<_> = all
            .flatten()
            .filter_map(|one| {
                let id = one.file_name().to_str()?.strip_suffix(".png")?.to_string();
                is_own(&id).then(|| (one.metadata().and_then(|about| about.modified()).ok(), id))
            })
            .collect();
        found.sort();
        found.into_iter().map(|(_, id)| id).collect()
    }
    /// The name comes from what is in it, so the same picture is there once. Gives nothing for anything else.
    pub fn add(&self, base64: &str) -> std::io::Result<Option<String>> {
        let data = from_base64(base64);
        if !is_small_png(&data) {
            return Ok(None);
        }
        let id = format!("own-{}", &sha256(&data)[..16]);
        let now = self.list();
        if now.contains(&id) {
            return Ok(Some(id));
        }
        if now.len() >= MOST {
            return Ok(None);
        }
        std::fs::create_dir_all(&self.0)?;
        std::fs::write(self.at(&id), data)?;
        Ok(Some(id))
    }
    /// Forgets the ones that no button has any more, also not in a default that someone saved. Until the next start they stay, so Undo works.
    pub fn tidy(&self, profiles: &[Profile]) {
        let used: HashSet<&str> = profiles.iter().flat_map(|one| std::iter::once(one).chain(one.default.as_deref())).flat_map(Profile::each).filter_map(|button| button.get("picture")?.as_str()).collect();
        for id in self.list() {
            if !used.contains(id.as_str()) {
                let _ = std::fs::remove_file(self.at(&id));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::util::base64;

    fn png(wide: u32, high: u32) -> Vec<u8> {
        let mut data = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        data.extend(wide.to_be_bytes());
        data.extend(high.to_be_bytes());
        data.extend([8, 6, 0, 0, 0, 0, 0, 0, 0]);
        data
    }

    #[test]
    fn only_small_pictures_get_in() {
        let folder = std::env::temp_dir().join(format!("deck-pictures-{}", std::process::id()));
        let pictures = Pictures(folder.join("new"));
        assert!(pictures.list().is_empty());
        let id = pictures.add(&base64(&png(100, 256))).unwrap().unwrap();
        assert!(is_picture(&id));
        assert_eq!(pictures.add(&base64(&png(100, 256))).unwrap().as_deref(), Some(id.as_str()), "the same one is there once");
        assert_eq!(pictures.list(), [id.clone()]);
        for wrong in [png(257, 10), png(0, 10), b"<svg onload=alert(1)>".to_vec(), vec![], png(10, 10)[..30].to_vec()] {
            assert_eq!(pictures.add(&base64(&wrong)).unwrap(), None);
        }
        assert!(own_picture(&format!("/pictures/{id}.png"), &folder).is_some());
        for wrong in ["/pictures/../secrets.png", "/pictures/own-123.png", "/pictures/own-0123456789ABCDEF.png", "/pictures/own-0123456789abcdef.png/x"] {
            assert!(own_picture(wrong, &folder).is_none(), "{wrong}");
        }
        pictures.tidy(&[]);
        assert!(pictures.list().is_empty());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
