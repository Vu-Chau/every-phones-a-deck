// Who may press a button. A code works once and only for a short time. It is swapped for a long-lived token,
// and only the hash of that token is kept on the PC.
use crate::util::{log, now, random_hex, sha256, write_whole, Locked};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

const CODE_LIFETIME_MS: i64 = 2 * 60 * 1000;

pub struct Pairing {
    file: PathBuf,
    codes: Mutex<HashMap<String, i64>>, // hash of the code -> time it expires
    tokens: Mutex<Vec<String>>,
}

impl Pairing {
    /// Stops when the file is there but can't be read, because then nobody knows who is paired.
    pub fn new(file: PathBuf) -> Result<Pairing, String> {
        let tokens = match std::fs::read_to_string(&file) {
            Ok(text) => serde_json::from_str(&text).map_err(|error| format!("paired.json can't be read: {error}"))?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => vec![],
            Err(error) => return Err(format!("paired.json can't be read: {error}")),
        };
        Ok(Pairing { file, codes: Mutex::default(), tokens: Mutex::new(tokens) })
    }
    pub fn new_code(&self) -> String {
        let code = random_hex::<16>();
        self.codes.hold().insert(sha256(code.as_bytes()), now() + CODE_LIFETIME_MS);
        code
    }
    pub fn use_code(&self, code: &str) -> bool {
        self.use_code_at(code, now())
    }
    fn use_code_at(&self, code: &str, now: i64) -> bool {
        self.codes.hold().remove(&sha256(code.as_bytes())).is_some_and(|expires| now < expires)
    }
    pub fn new_token(&self) -> String {
        let token = random_hex::<32>();
        let mut tokens = self.tokens.hold();
        tokens.push(sha256(token.as_bytes()));
        if let Err(error) = write_whole(&self.file, serde_json::to_string(&*tokens).unwrap_or_default().as_bytes()) {
            log(format!("The pairing can't be saved: {error}"));
        }
        token
    }
    pub fn is_paired(&self, token: Option<&str>) -> bool {
        token.is_some_and(|token| self.tokens.hold().contains(&sha256(token.as_bytes())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_works_once_and_not_for_long() {
        let file = std::env::temp_dir().join(format!("deck-paired-{}", std::process::id())).join("paired.json");
        let pairing = Pairing::new(file.clone()).unwrap();
        let code = pairing.new_code();
        assert!(pairing.use_code(&code) && !pairing.use_code(&code));
        let late = pairing.new_code();
        assert!(!pairing.use_code_at(&late, now() + CODE_LIFETIME_MS + 1));
        assert!(!pairing.use_code("") && !pairing.use_code("guess"));

        let token = pairing.new_token();
        assert!(pairing.is_paired(Some(&token)) && !pairing.is_paired(Some("x")) && !pairing.is_paired(None));
        let kept = std::fs::read_to_string(&file).unwrap();
        assert!(!kept.contains(&token), "only the hash is kept");
        assert!(Pairing::new(file.clone()).unwrap().is_paired(Some(&token)), "also after a restart");
        std::fs::write(&file, "broken").unwrap();
        assert!(Pairing::new(file.clone()).is_err());
        std::fs::remove_dir_all(file.parent().unwrap()).unwrap();
    }
}
