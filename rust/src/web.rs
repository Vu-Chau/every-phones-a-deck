// A small web server for the two pages, and the rules for every request. It only listens on this PC itself.
// Each connection has a part of its own, which sleeps until something comes.
use crate::pictures::LOGOS;
use crate::util::spawn;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
use std::sync::Arc;
use std::time::Duration;

const MOST_CONNECTIONS: usize = 64;
const MOST_HEAD: u64 = 16 * 1024; // bytes, for the first line and the headers
const MOST_IGNORED: u64 = 2_000_000; // bytes that someone sends although they are too many
/// A connection stays open for so long. The phone can then use it for the next tap, without the way there and back
/// that a new one needs. The tests don't wait that long.
pub const IDLE: Duration = Duration::from_secs(if cfg!(test) { 2 } else { 15 * 60 });

pub struct Request {
    pub method: String,
    pub path: String,
    pub query: String,
    headers: Vec<(String, String)>,
    length: Option<usize>,
    input: BufReader<TcpStream>,
}
impl Request {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(one, _)| one == name).map(|(_, value)| value.as_str())
    }
    /// A value from the address, after the "?".
    pub fn value(&self, name: &str) -> Option<String> {
        self.query.split('&').filter_map(|part| part.split_once('=')).find(|(one, _)| *one == name).map(|(_, value)| decode(value))
    }
    /// What was sent along, as JSON. Nothing when it is too long or something else.
    pub fn json(&mut self, most: usize) -> Option<Value> {
        let length = self.length.filter(|length| *length <= most)?;
        let mut body = vec![0; length];
        self.length = None;
        self.input.read_exact(&mut body).ok()?;
        serde_json::from_slice(&body).ok()
    }
    /// A cookie with this name, when it has only these letters.
    pub fn cookie(&self, name: &str) -> Option<&str> {
        self.header("cookie")?.split(';').find_map(|part| part.trim_start().strip_prefix(name)?.strip_prefix('='))
    }
}

fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let (mut out, mut i) = (Vec::with_capacity(bytes.len()), 0);
    while i < bytes.len() {
        let code = text.get(i + 1..i + 3).and_then(|code| u8::from_str_radix(code, 16).ok());
        match (bytes[i], code) {
            (b'%', Some(byte)) => {
                out.push(byte);
                i += 2;
            }
            (b'+', _) => out.push(b' '),
            (byte, _) => out.push(byte),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub struct Answer {
    pub status: u16,
    pub headers: Vec<(&'static str, String)>,
    pub body: Vec<u8>,
}
impl Answer {
    pub fn new(status: u16, kind: &str, body: impl Into<Vec<u8>>) -> Answer {
        Answer { status, headers: vec![("Content-Type", kind.into())], body: body.into() }
    }
    pub fn json(status: u16, data: impl Into<Value>) -> Answer {
        Answer::new(status, "application/json; charset=utf-8", data.into().to_string())
    }
    /// Something to say.
    pub fn says(status: u16, message: &str) -> Answer {
        Answer::json(status, json!({ "message": message }))
    }
    pub fn file(file: &Path) -> Answer {
        let kind = match file.extension().and_then(|kind| kind.to_str()) {
            Some("html") => "text/html; charset=utf-8",
            Some("css") => "text/css; charset=utf-8",
            Some("js") => "text/javascript; charset=utf-8",
            Some("svg") => "image/svg+xml",
            Some("png") => "image/png",
            Some("webmanifest") => "application/manifest+json",
            _ => "application/octet-stream",
        };
        std::fs::read(file).map_or_else(|_| Answer::says(404, "Not found"), |data| Answer::new(200, kind, data))
    }
    pub fn with(mut self, name: &'static str, value: String) -> Answer {
        self.headers.push((name, value));
        self
    }
}

/// What a page does with a request that was let in.
pub enum Done {
    Answer(Answer),
    /// It stays open, and the page writes to it itself. Called when that begins, with what to do at its end.
    Stream(Box<dyn FnOnce(TcpStream) -> Box<dyn FnOnce()> + Send>),
}
impl From<Answer> for Done {
    fn from(answer: Answer) -> Done {
        Done::Answer(answer)
    }
}

const RULES: &str = "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'self'; frame-ancestors 'none'; base-uri 'none'\r\n";

fn words(status: u16) -> &'static str {
    match status {
        200 => "OK",
        303 => "See Other",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        409 => "Conflict",
        502 => "Bad Gateway",
        _ => "Internal Server Error",
    }
}

/// Whether someone may ask this. Other websites must not reach this server through a name that points at this
/// PC, and a page from anywhere else can't change or press anything. Nor may it look for pictures or files here,
/// which would tell it what is on this PC. A browser says so in these headers. Opening the page itself stays
/// possible, because that is what the PC does.
fn may_enter(request: &Request, port: u16) -> bool {
    let Some(host) = request.header("host") else { return false };
    let known = host == format!("localhost:{port}") || host == format!("127.0.0.1:{port}");
    let from = request.header("sec-fetch-site");
    let looking_in = from.is_some_and(|from| from != "same-origin" && from != "none") && request.header("sec-fetch-dest") != Some("document");
    let own = request.method == "GET" || request.header("origin") == Some(&format!("http://{host}"));
    known && !looking_in && own
}

fn read_head(mut input: BufReader<TcpStream>) -> Option<Request> {
    let mut head = vec![];
    let mut limited = input.by_ref().take(MOST_HEAD);
    while !head.ends_with(b"\r\n\r\n") {
        if limited.read_until(b'\n', &mut head).ok()? == 0 {
            return None; // the other side is gone, or this is too long
        }
    }
    let text = String::from_utf8_lossy(&head);
    let mut lines = text.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let (method, address) = (first.next()?.to_string(), first.next()?);
    let (path, query) = address.split_once('?').unwrap_or((address, ""));
    let headers: Vec<(String, String)> = lines.filter_map(|line| line.split_once(':')).map(|(name, value)| (name.to_ascii_lowercase(), value.trim().to_string())).collect();
    let length = headers.iter().find(|(name, _)| name == "content-length").map(|(_, value)| value.parse().unwrap_or(usize::MAX));
    Some(Request { method, path: path.into(), query: query.into(), length, headers, input })
}

fn serve(stream: TcpStream, port: u16, work: &dyn Fn(&mut Request) -> Done) -> Option<()> {
    stream.set_nodelay(true).ok()?;
    stream.set_read_timeout(Some(IDLE)).ok()?;
    stream.set_write_timeout(Some(Duration::from_secs(10))).ok()?;
    let mut output = stream.try_clone().ok()?;
    let mut input = BufReader::new(stream);
    loop {
        let mut request = read_head(input)?;
        let done = if may_enter(&request, port) { work(&mut request) } else { Answer::says(403, "Not allowed").into() };
        match done {
            Done::Stream(begin) => {
                output.write_all(format!("HTTP/1.1 200 OK\r\n{RULES}Content-Type: text/event-stream\r\nConnection: close\r\n\r\n: connected\n\n").as_bytes()).ok()?;
                // On Windows, `output` has a patience of its own, so this has to change the one that reads.
                request.input.get_ref().set_read_timeout(None).ok()?;
                let end = begin(output.try_clone().ok()?);
                let _ = request.input.read(&mut [0; 16]); // it comes back when the other side closes it
                end();
                return None;
            }
            Done::Answer(Answer { status, headers, body }) => {
                // What was sent along and nobody read would look like the next request.
                let goes_on = request.length.unwrap_or(0) == 0 && request.header("transfer-encoding").is_none() && request.header("connection") != Some("close");
                let mut text = format!("HTTP/1.1 {status} {}\r\n{RULES}", words(status));
                for (name, value) in headers {
                    text += &format!("{name}: {value}\r\n");
                }
                text += &format!("Content-Length: {}\r\nConnection: {}\r\n\r\n", body.len(), if goes_on { "keep-alive" } else { "close" });
                let mut all = text.into_bytes();
                all.extend(body); // in one go, or the other side would wait for the second part
                output.write_all(&all).ok()?;
                if !goes_on {
                    // While something still comes in, closing would throw the answer away. So this listens to its end.
                    output.shutdown(Shutdown::Write).ok()?;
                    request.input.get_ref().set_read_timeout(Some(Duration::from_secs(2))).ok()?;
                    std::io::copy(&mut request.input.take(MOST_IGNORED), &mut std::io::sink()).ok()?;
                    return None;
                }
            }
        }
        input = request.input;
    }
}

/// Starts to listen, and returns the port. 127.0.0.1 means: only this PC, and a phone connected through the phone tool, over the
/// cable or over Wi-Fi. Nothing else on the network can reach it.
pub fn listen(port: u16, work: impl Fn(&mut Request) -> Done + Send + Sync + 'static) -> std::io::Result<u16> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))?;
    let port = listener.local_addr()?.port();
    let work = Arc::new(work);
    let open = Arc::new(AtomicUsize::new(0));
    spawn("listener", move || {
        for stream in listener.incoming().flatten() {
            if open.load(SeqCst) >= MOST_CONNECTIONS {
                continue;
            }
            open.fetch_add(1, SeqCst);
            let (work, open) = (work.clone(), open.clone());
            spawn("connection", move || {
                struct Leave(Arc<AtomicUsize>);
                impl Drop for Leave {
                    fn drop(&mut self) {
                        self.0.fetch_sub(1, SeqCst);
                    }
                }
                let _leave = Leave(open);
                serve(stream, port, &*work);
            });
        }
    });
    Ok(port)
}

/// The files that a page may have, by their address.
pub fn files_of<'a>(folders: &[(&Path, &[&str])], pictures: impl Iterator<Item = &'a str>, picture_folder: &Path, public: &Path) -> HashMap<String, PathBuf> {
    let mut all = HashMap::new();
    for (folder, names) in folders {
        all.extend(names.iter().map(|name| (format!("/{name}"), folder.join(name))));
    }
    if let Some(page) = all.remove("/index.html") {
        all.insert("/".into(), page);
    }
    // All icons that come from programs on this PC
    all.extend(pictures.map(|name| (format!("/pictures/{name}.png"), picture_folder.join(format!("{name}.png")))));
    all.extend(LOGOS.iter().map(|(id, _)| format!("/logos/{}.svg", &id["logo-".len()..])).map(|name| (name.clone(), public.join(&name[1..]))));
    all
}
