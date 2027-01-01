// The two ways in which the deck asks for something on the internet. Only the weather uses them, and which addresses it
// asks is in bom.rs and open_meteo.rs.
use serde_json::Value;
use std::ffi::c_void;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Networking::WinHttp::*;

const MOST: u64 = 5_000_000; // bytes in one answer
const NO_ANSWER: &str = "no answer";

/// A part of an address, with everything that isn't a letter or a number written as its code.
fn code(text: &str) -> String {
    text.bytes().map(|c| if c.is_ascii_alphanumeric() || b"-_.".contains(&c) { (c as char).to_string() } else { format!("%{c:02X}") }).collect()
}

/// Asks for a page with JSON, always encrypted.
pub fn get_json(host: &str, path: &str, values: &[(&str, String)]) -> Result<Value, String> {
    struct Close(*mut c_void);
    impl Drop for Close {
        fn drop(&mut self) {
            if !self.0.is_null() {
                let _ = unsafe { WinHttpCloseHandle(self.0) };
            }
        }
    }
    let values: Vec<String> = values.iter().map(|(name, value)| format!("{name}={}", code(value))).collect();
    let address = format!("{path}?{}", values.join("&"));
    let data = (|| unsafe {
        let session = Close(WinHttpOpen(w!("Phone deck"), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, PCWSTR::null(), PCWSTR::null(), 0));
        let _ = WinHttpSetTimeouts(session.0, 10_000, 10_000, 10_000, 10_000);
        let connection = Close(WinHttpConnect(session.0, &HSTRING::from(host), 443, 0));
        let request = Close(WinHttpOpenRequest(connection.0, w!("GET"), &HSTRING::from(address), PCWSTR::null(), PCWSTR::null(), std::ptr::null(), WINHTTP_FLAG_SECURE));
        WinHttpSendRequest(request.0, None, None, 0, 0, 0)?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut())?;
        let (mut status, mut length) = (0u32, 4u32);
        WinHttpQueryHeaders(request.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, PCWSTR::null(), Some(&mut status as *mut u32 as *mut c_void), &mut length, std::ptr::null_mut())?;
        let mut data = vec![];
        loop {
            let (mut part, mut got) = ([0u8; 8192], 0u32);
            WinHttpReadData(request.0, part.as_mut_ptr() as *mut c_void, part.len() as u32, &mut got)?;
            if got == 0 || data.len() as u64 > MOST {
                return Ok::<_, windows::core::Error>((status, data));
            }
            data.extend(&part[..got as usize]);
        }
    })();
    match data {
        Ok((200, data)) => serde_json::from_slice(&data).map_err(|problem| problem.to_string()),
        Ok((status, _)) => Err(format!("it answered with {status}")),
        Err(problem) => Err(if problem.code().0 as u32 & 0xffff == 12002 { NO_ANSWER.into() } else { problem.message() }),
    }
}

/// Gets files from a public FTP server. That is how the Bureau of Meteorology gives its data to programs.
pub fn get_files(host: &str, port: u16, files: &[String]) -> Result<Vec<Vec<u8>>, String> {
    get(host, port, files, Duration::from_secs(20))
}
fn get(host: &str, port: u16, files: &[String], patience: Duration) -> Result<Vec<Vec<u8>>, String> {
    let words = |problem: std::io::Error| match problem.kind() {
        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut => NO_ANSWER.to_string(),
        _ => problem.to_string(),
    };
    let connect = |place: &std::net::SocketAddr| -> std::io::Result<TcpStream> {
        let stream = TcpStream::connect_timeout(place, patience)?;
        stream.set_read_timeout(Some(patience))?;
        stream.set_write_timeout(Some(patience))?;
        Ok(stream)
    };
    let places: Vec<_> = (host, port).to_socket_addrs().map_err(words)?.collect();
    let mut output = places.iter().find_map(|place| connect(place).ok()).ok_or(NO_ANSWER)?;
    let server = output.peer_addr().map_err(words)?;
    let mut input = BufReader::new(output.try_clone().map_err(words)?);

    // An answer can have many lines. Its last one is the number, a space and some text.
    let mut ask = |text: Option<&str>, wanted: &str| -> Result<String, String> {
        if let Some(text) = text {
            output.write_all(format!("{text}\r\n").as_bytes()).map_err(words)?;
        }
        for _ in 0..1000 {
            let mut line = String::new();
            if input.by_ref().take(4096).read_line(&mut line).map_err(words)? == 0 {
                return Err("it hung up".into());
            }
            let number = line.as_bytes();
            if number.len() > 3 && number[..3].iter().all(u8::is_ascii_digit) && number[3] == b' ' {
                return if wanted.contains(number[0] as char) { Ok(line) } else { Err(format!("it answered with {}", &line[..3])) };
            }
        }
        Err("it says too much".into())
    };
    ask(None, "2")?;
    if ask(Some("USER anonymous"), "23")?.starts_with('3') {
        ask(Some("PASS guest"), "2")?;
    }
    ask(Some("TYPE I"), "2")?;
    let mut got = vec![];
    for file in files {
        let answer = ask(Some("EPSV"), "2")?;
        let port = answer.split_once("(|||").and_then(|(_, rest)| rest.split_once("|)")).and_then(|(port, _)| port.parse().ok()).ok_or("it gave no port")?;
        let data = connect(&(server.ip(), port).into()).map_err(words)?; // always the same computer
        ask(Some(&format!("RETR {file}")), "1")?;
        let mut whole = vec![];
        data.take(MOST + 1).read_to_end(&mut whole).map_err(words)?;
        if whole.len() as u64 > MOST {
            return Err("a file is too large".into());
        }
        ask(None, "2")?;
        got.push(whole);
    }
    Ok(got)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    // A small FTP server that gives each file its own name as its text.
    fn server(breaks: bool) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        crate::util::spawn("test", move || {
            let (mut stream, _) = listener.accept().unwrap();
            stream.write_all(b"220-Welcome\r\n220 here\r\n").unwrap();
            let mut data: Option<TcpListener> = None;
            for line in BufReader::new(stream.try_clone().unwrap()).lines() {
                let line = line.unwrap();
                let answer = match line.split(' ').next().unwrap() {
                    "USER" => "331 and your password?\r\n".into(),
                    "PASS" | "TYPE" => "230 good\r\n".into(),
                    "EPSV" => {
                        data = TcpListener::bind("127.0.0.1:0").ok();
                        format!("229 Entering (|||{}|)\r\n", data.as_ref().unwrap().local_addr().unwrap().port())
                    }
                    _ if breaks => "550 no such file\r\n".into(),
                    _ => {
                        let (mut out, _) = data.take().unwrap().accept().unwrap();
                        out.write_all(line[5..].as_bytes()).unwrap();
                        "150 here it comes\r\n226 done\r\n".into()
                    }
                };
                stream.write_all(answer.as_bytes()).unwrap();
            }
        });
        port
    }

    #[test]
    fn it_gets_files() {
        let files = ["/a.xml".to_string(), "/b.xml".to_string()];
        assert_eq!(get_files("127.0.0.1", server(false), &files).unwrap(), [b"/a.xml", b"/b.xml"]);
        assert_eq!(get_files("127.0.0.1", server(true), &files).unwrap_err(), "it answered with 550");
        assert!(get("127.0.0.1", 9, &files, Duration::from_millis(300)).is_err());
    }

    #[test]
    fn an_address_has_only_safe_letters() {
        assert_eq!(code("Alice Springs & co/ä"), "Alice%20Springs%20%26%20co%2F%C3%A4");
    }
}
