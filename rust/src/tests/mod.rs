// Tests that need more than one part, or look at the whole project.
mod looks;
mod server;
mod whole;

use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};

/// The project's folder
pub fn project() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().into()
}
/// An empty folder, which is gone after the test.
pub struct Folder(pub PathBuf);
impl Folder {
    pub fn new() -> Folder {
        static NUMBER: AtomicU32 = AtomicU32::new(0);
        let folder = std::env::temp_dir().join(format!("deck-test-{}-{}", std::process::id(), NUMBER.fetch_add(1, SeqCst)));
        std::fs::create_dir_all(&folder).unwrap();
        Folder(folder)
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
