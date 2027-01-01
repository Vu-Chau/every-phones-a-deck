// Builds the Android app in android/ and puts it on the connected phone. It uses Google's build tools directly, so there
// is no big build system to download.
use super::{output, stop};
use crate::clock::to_parts;
use crate::config::config;
use crate::local::ask;
use crate::phone::{ask_tool, pick_phone, start_tool};
use crate::util::{now, random_hex};
use std::fs;
use std::path::{Path, PathBuf};

const BUILD_TOOLS: &str = "37.0.0";
const PLATFORM: &str = "android-30"; // Android 11, as on the phone

fn files_in(folder: &Path, ending: &str) -> Vec<String> {
    let mut all = vec![];
    for one in fs::read_dir(folder).into_iter().flatten().flatten().map(|one| one.path()) {
        if one.is_dir() {
            all.extend(files_in(&one, ending));
        } else if one.to_string_lossy().ends_with(ending) {
            all.push(one.to_string_lossy().into_owned());
        }
    }
    all
}
/// The folder of the newest Java. Next to javac is the right java, even when an old one comes first.
pub fn java_folder() -> Option<PathBuf> {
    let found = output("where.exe", &["javac"], Path::new(".")).ok()?;
    Some(Path::new(found.lines().next()?).parent()?.into())
}

pub fn run(only_build: bool) {
    let config = config();
    let Some(java) = java_folder() else { stop("There is no Java JDK yet. Install it from https://adoptium.net, then open a new window and try again.") };
    let (tools, android) = (config.android.join("build-tools").join(BUILD_TOOLS), config.android.join("platforms").join(PLATFORM).join("android.jar"));
    if !tools.exists() || !android.exists() {
        stop("The Android build tools are not here yet. Get them with: powershell -ExecutionPolicy Bypass -File tools\\download.ps1 app-tools");
    }
    let root = &config.root;
    let app = match build(root, &java, &tools, &android) {
        Ok(app) => app,
        Err(problem) => stop(&problem),
    };
    println!("Built the app: {} ({} KB)", app.display(), fs::metadata(&app).map_or(0, |about| about.len().div_ceil(1024)));
    if only_build {
        return;
    }
    let _ = start_tool();
    // A phone is listed twice when it's on the cable and on Wi-Fi.
    let Some(serial) = ask_tool("host:devices").ok().and_then(|list| pick_phone(&list, None)) else { stop("The app is built, but no phone is connected.") };
    if let Err(problem) = output(&config.adb, &["-s", &serial, "install", "-r", &app.to_string_lossy()], root) {
        stop(if problem.contains("UPDATE_INCOMPATIBLE") { "The app on the phone was signed with another key. Remove \"Phone deck\" from the phone, then try again." } else { &problem });
    }
    println!("It is on the phone.");
    // Let the running deck open it, because only the deck can pair it.
    let opened = ask(config.port + 2, "POST /api/open").is_some_and(|says| says.contains("true"));
    println!("{}", if opened { "The deck opens it within about ten seconds." } else { "It opens by itself when the deck runs and the phone is connected." });
}

fn build(root: &Path, java: &Path, tools: &Path, android: &Path) -> Result<PathBuf, String> {
    let (source, out, secrets) = (root.join("android"), root.join("build").join("app"), root.join("secrets"));
    let text = |path: PathBuf| path.to_string_lossy().into_owned();
    let at = |name: &str| text(out.join(name));
    let run = |program: PathBuf, words: &[&str]| output(program, words, root);
    let _ = fs::remove_dir_all(&out);
    for folder in ["gen", "classes", "dex"] {
        fs::create_dir_all(out.join(folder)).map_err(|problem| problem.to_string())?;
    }
    let android = text(android.into());
    let today = to_parts(now());
    run(tools.join("aapt2.exe"), &["compile", "--dir", &text(source.join("res")), "-o", &at("res.zip")])?;
    run(tools.join("aapt2.exe"), &[
        "link", "-I", &android, "--manifest", &text(source.join("AndroidManifest.xml")), "--min-sdk-version", "30", "--target-sdk-version", "30",
        "--version-code", &(now() / 60_000).to_string(), "--version-name", &format!("{:04}-{:02}-{:02}", today.wYear, today.wMonth, today.wDay),
        "--java", &at("gen"), "-o", &at("plain.apk"), &at("res.zip"),
    ])?;
    let code: Vec<String> = [files_in(&source.join("src"), ".java"), files_in(&out.join("gen"), ".java")].concat();
    let words = [vec!["--release", "11", "-Xlint:-options", "-encoding", "UTF-8", "-classpath", &android, "-d"], vec![at("classes").leak()], code.iter().map(String::as_str).collect()].concat();
    run(java.join("javac.exe"), &words)?;
    let classes = files_in(&out.join("classes"), ".class");
    let d8 = text(tools.join("lib").join("d8.jar"));
    let words = [vec!["-cp", &d8, "com.android.tools.r8.D8", "--release", "--lib", &android, "--min-api", "30", "--output", at("dex").leak()], classes.iter().map(String::as_str).collect()].concat();
    run(java.join("java.exe"), &words)?;
    output(tools.join("aapt.exe"), &["add", &at("plain.apk"), "classes.dex"], &out.join("dex"))?;
    run(tools.join("zipalign.exe"), &["-p", "4", &at("plain.apk"), &at("phone-deck.apk")])?;

    // Android only updates an app that has the same key. So it is made once, and stays on this PC.
    let (key, word) = (secrets.join("app-key.p12"), text(secrets.join("app-key.txt")));
    if !key.exists() {
        fs::create_dir_all(&secrets).and_then(|()| fs::write(&word, random_hex::<24>())).map_err(|problem| problem.to_string())?;
        run(java.join("keytool.exe"), &[
            "-genkeypair", "-keystore", &text(key.clone()), "-storetype", "PKCS12", "-storepass:file", &word, "-alias", "deck",
            "-keyalg", "RSA", "-keysize", "3072", "-validity", "20000", "-dname", "CN=Phone deck",
        ])?;
    }
    let signer = text(tools.join("lib").join("apksigner.jar"));
    run(java.join("java.exe"), &["-jar", &signer, "sign", "--ks", &text(key), "--ks-pass", &format!("file:{word}"), &at("phone-deck.apk")])?;
    run(java.join("java.exe"), &["-jar", &signer, "verify", &at("phone-deck.apk")])?;
    Ok(out.join("phone-deck.apk"))
}
