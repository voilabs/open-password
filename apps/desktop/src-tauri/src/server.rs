//! Local sync server for the browser extension's "Desktop app" storage.
//!
//! Same protocol as `open-password serve` (apps/desktop/src/server.ts): it listens on 127.0.0.1 only
//! and keeps the encrypted `vault/meta.json` and `vault/{uuid}.enc` files in a folder the user picks
//! (a USB stick works). No key or plain text ever reaches it.

use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use std::thread;
use tiny_http::{Header, Method, Request, Response, Server};

pub const DEFAULT_PORT: u16 = 43110;

/// A fresh random pairing token (two v4 UUIDs, 244 random bits, hex only).
pub fn new_token() -> String {
    format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple())
}

/// Browsers send an Origin on cross-origin requests. Only the browser extension and this app's own
/// webview may talk to the server; any web page is refused before it reaches a route.
fn origin_allowed(origin: &str) -> bool {
    let o = origin.to_ascii_lowercase();
    ["chrome-extension://", "moz-extension://", "safari-web-extension://"].iter().any(|p| o.starts_with(p) && o.len() > p.len())
        || matches!(o.as_str(), "tauri://localhost" | "http://tauri.localhost" | "https://tauri.localhost")
        || (cfg!(debug_assertions) && o == "http://localhost:1420")
}

/// Refuses DNS-rebinding requests: the Host must name the loopback address the server listens on.
fn host_allowed(host: &str, port: u16) -> bool {
    let h = host.to_ascii_lowercase();
    [format!("127.0.0.1:{port}"), format!("localhost:{port}"), format!("[::1]:{port}")].iter().any(|ok| *ok == h)
}
const MAX_BODY: usize = 2 * 1024 * 1024;

pub struct SyncServer {
    pub dir: Arc<RwLock<PathBuf>>,
    pub token: Arc<RwLock<String>>,
    pub running: Arc<RwLock<Option<String>>>,
    /// In-memory unlocked vault key shared with the paired browser extension when unlocked.
    pub session: Arc<RwLock<Option<String>>>,
    worker: Mutex<Option<(Arc<AtomicBool>, thread::JoinHandle<()>)>>,
    port: u16,
}

impl SyncServer {
    pub fn new(dir: PathBuf, token: String, port: u16) -> Self {
        Self { dir: Arc::new(RwLock::new(dir)), token: Arc::new(RwLock::new(token)), running: Arc::new(RwLock::new(None)), session: Arc::new(RwLock::new(None)), worker: Mutex::new(None), port }
    }

    pub fn set_enabled(&self, enabled: bool) -> Result<(), String> {
        let mut worker = self.worker.lock().unwrap();
        if !enabled {
            if let Some((stop, handle)) = worker.take() {
                stop.store(true, Ordering::Release);
                handle.join().map_err(|_| "Sync server did not stop cleanly".to_string())?;
            }
            *self.running.write().unwrap() = None;
            return Ok(());
        }
        if worker.as_ref().map(|(_, handle)| !handle.is_finished()).unwrap_or(false) { return Ok(()); }
        if let Some((_, handle)) = worker.take() { let _ = handle.join(); }
        let server = Server::http(("127.0.0.1", self.port)).map_err(|e| format!("Cannot start sync server: {e}"))?;
        let stop = Arc::new(AtomicBool::new(false));
        let thread_stop = stop.clone();
        let dir = self.dir.clone();
        let token = self.token.clone();
        let running = self.running.clone();
        let session = self.session.clone();
        let port = self.port;
        *running.write().unwrap() = Some(format!("http://127.0.0.1:{}", self.port));
        let handle = thread::spawn(move || {
            while !thread_stop.load(Ordering::Acquire) {
                match server.recv_timeout(Duration::from_millis(100)) {
                    Ok(Some(req)) => {
                        let root = dir.read().unwrap().clone();
                        let tok = token.read().unwrap().clone();
                        let sess = session.read().unwrap().clone();
                        handle(req, &root, &tok, sess.as_deref(), port);
                    }
                    Ok(None) => {},
                    Err(_) => break,
                }
            }
            *running.write().unwrap() = None;
        });
        *worker = Some((stop, handle));
        Ok(())
    }
}

fn sha(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    /// Tests that probe for a free port then bind it must not run at the same time.
    static PORTS: Mutex<()> = Mutex::new(());

    #[test]
    fn enable_disable_releases_port_and_can_restart() {
        let _ports = PORTS.lock().unwrap_or_else(|e| e.into_inner());
        let probe = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = probe.local_addr().unwrap().port();
        drop(probe);
        let srv = SyncServer::new(PathBuf::from("unused-test-folder"), String::new(), port);
        assert!(srv.running.read().unwrap().is_none());
        srv.set_enabled(true).unwrap();
        srv.set_enabled(true).unwrap();
        assert!(srv.running.read().unwrap().is_some());
        assert!(TcpListener::bind(("127.0.0.1", port)).is_err());
        srv.set_enabled(false).unwrap();
        srv.set_enabled(false).unwrap();
        assert!(srv.running.read().unwrap().is_none());
        let released = TcpListener::bind(("127.0.0.1", port)).unwrap();
        drop(released);
        srv.set_enabled(true).unwrap();
        srv.set_enabled(false).unwrap();
    }

    #[test]
    fn only_extensions_and_the_app_webview_are_allowed_origins() {
        for ok in ["chrome-extension://abcdefghijklmnop", "moz-extension://1234-5678", "safari-web-extension://x", "tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"] {
            assert!(origin_allowed(ok), "{ok}");
        }
        for bad in ["https://evil.example", "http://127.0.0.1:43110", "null", "chrome-extension://", "http://tauri.localhost.evil.example", "file://"] {
            assert!(!origin_allowed(bad), "{bad}");
        }
    }

    #[test]
    fn host_must_be_the_loopback_listener() {
        assert!(host_allowed("127.0.0.1:43110", 43110));
        assert!(host_allowed("LOCALHOST:43110", 43110));
        assert!(host_allowed("[::1]:43110", 43110));
        assert!(!host_allowed("evil.example:43110", 43110));
        assert!(!host_allowed("127.0.0.1:80", 43110));
        assert!(!host_allowed("127.0.0.1", 43110));
    }

    fn status_of(port: u16, raw: &str) -> String {
        use std::io::Write;
        let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.write_all(raw.as_bytes()).unwrap();
        let mut out = String::new();
        let _ = s.read_to_string(&mut out);
        out
    }

    #[test]
    fn requests_need_the_token_a_loopback_host_and_an_allowed_origin() {
        let _ports = PORTS.lock().unwrap_or_else(|e| e.into_inner());
        let probe = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = probe.local_addr().unwrap().port();
        drop(probe);
        let dir = std::env::temp_dir().join(format!("op-srv-test-{}", new_token()));
        let tok = new_token();
        let srv = SyncServer::new(dir.clone(), tok.clone(), port);
        srv.set_enabled(true).unwrap();
        let get = |path: &str, extra: &str| status_of(port, &format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{extra}Connection: close\r\n\r\n"));
        assert!(get("/vault/entries", "").starts_with("HTTP/1.1 401"));
        assert!(get("/vault/entries", "Authorization: Bearer wrong-token-wrong-token-xx\r\n").starts_with("HTTP/1.1 401"));
        assert!(get("/vault/entries", &format!("Authorization: Bearer {tok}\r\n")).starts_with("HTTP/1.1 200"));
        let page = get("/vault/entries", &format!("Authorization: Bearer {tok}\r\nOrigin: https://evil.example\r\n"));
        assert!(page.starts_with("HTTP/1.1 403"));
        assert!(!page.to_ascii_lowercase().contains("access-control-allow-origin"));
        let ext = get("/vault/entries", &format!("Authorization: Bearer {tok}\r\nOrigin: chrome-extension://abc\r\n"));
        assert!(ext.starts_with("HTTP/1.1 200") && ext.contains("chrome-extension://abc"));
        let rebound = status_of(port, &format!("GET /vault/entries HTTP/1.1\r\nHost: evil.example:{port}\r\nAuthorization: Bearer {tok}\r\nConnection: close\r\n\r\n"));
        assert!(rebound.starts_with("HTTP/1.1 421"));
        let health = get("/health", "");
        assert!(health.starts_with("HTTP/1.1 200") && !health.contains("op-srv-test"));
        let empty = SyncServer::new(dir.clone(), String::new(), port);
        srv.set_enabled(false).unwrap();
        empty.set_enabled(true).unwrap();
        assert!(get("/vault/session", "Authorization: Bearer \r\n").starts_with("HTTP/1.1 401"));
        empty.set_enabled(false).unwrap();
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn new_tokens_are_long_random_and_url_safe() {
        let a = new_token();
        assert_eq!(a.len(), 64);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, new_token());
    }

    #[test]
    fn occupied_port_is_reported_without_marking_server_running() {
        let _ports = PORTS.lock().unwrap_or_else(|e| e.into_inner());
        let busy = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let srv = SyncServer::new(PathBuf::from("unused-test-folder"), String::new(), busy.local_addr().unwrap().port());
        assert!(srv.set_enabled(true).is_err());
        assert!(srv.running.read().unwrap().is_none());
    }
}

fn is_uuid(id: &str) -> bool {
    uuid::Uuid::parse_str(id).is_ok() && id.len() == 36
}

fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name.as_bytes(), value.as_bytes()).unwrap()
}

fn req_header(req: &Request, name: &str) -> Option<String> {
    req.headers()
        .iter()
        .find(|h| h.field.as_str().as_str().eq_ignore_ascii_case(name))
        .map(|h| h.value.as_str().to_string())
}

fn respond(req: Request, status: u16, body: String, etag: Option<&str>) {
    let origin = req_header(&req, "Origin");
    let mut res = Response::from_string(body)
        .with_status_code(status)
        .with_header(header("Content-Type", "application/json; charset=utf-8"))
        .with_header(header("Cache-Control", "no-store"))
        .with_header(header("Access-Control-Allow-Methods", "GET, PUT, DELETE, OPTIONS"))
        .with_header(header("Access-Control-Allow-Headers", "Authorization, Content-Type, If-Match, If-None-Match"))
        .with_header(header("Access-Control-Expose-Headers", "ETag"));
    if let Some(o) = origin.filter(|o| origin_allowed(o)) {
        res = res.with_header(header("Access-Control-Allow-Origin", &o)).with_header(header("Vary", "Origin"));
    }
    if let Some(t) = etag {
        res = res.with_header(header("ETag", &format!("\"{t}\"")));
    }
    let _ = req.respond(res);
}

fn err(req: Request, status: u16, msg: &str) {
    respond(req, status, format!("{{\"error\":\"{msg}\"}}"), None);
}

fn read_file(path: &Path) -> Option<(Vec<u8>, String)> {
    fs::read(path).ok().map(|b| {
        let s = sha(&b);
        (b, s)
    })
}

fn atomic_write(path: &Path, body: &[u8]) -> std::io::Result<String> {
    if let Some(p) = path.parent() {
        fs::create_dir_all(p)?;
    }
    let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, body)?;
    fs::rename(&tmp, path)?;
    Ok(sha(body))
}

fn put(mut req: Request, path: &Path) {
    let mut body = Vec::new();
    if req.as_reader().take(MAX_BODY as u64 + 1).read_to_end(&mut body).is_err() || body.len() > MAX_BODY {
        return err(req, 413, "too large");
    }
    if serde_json::from_slice::<serde_json::Value>(&body).is_err() {
        return err(req, 400, "invalid json");
    }
    let existing = read_file(path);
    if req_header(&req, "If-None-Match").as_deref() == Some("*") && existing.is_some() {
        return err(req, 409, "exists");
    }
    if let Some(m) = req_header(&req, "If-Match") {
        let m = m.trim_matches('"').to_string();
        if existing.as_ref().map(|e| e.1 != m).unwrap_or(true) {
            return err(req, 409, "conflict");
        }
    }
    match atomic_write(path, &body) {
        Ok(s) => respond(req, 200, format!("{{\"sha\":\"{s}\"}}"), Some(&s)),
        Err(_) => err(req, 500, "write failed"),
    }
}

/// Constant-time comparison so the token cannot be guessed byte by byte.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn handle(req: Request, root: &Path, token: &str, session_key: Option<&str>, port: u16) {
    let vault = root.join("vault");
    if !req_header(&req, "Host").map(|h| host_allowed(&h, port)).unwrap_or(false) {
        return err(req, 421, "wrong host");
    }
    if let Some(o) = req_header(&req, "Origin") {
        if !origin_allowed(&o) {
            return err(req, 403, "origin not allowed");
        }
    }
    if *req.method() == Method::Options {
        return respond(req, 204, String::new(), None);
    }
    let path = req.url().split('?').next().unwrap_or("/").to_string();
    let method = req.method().clone();

    if method == Method::Get && path == "/health" {
        let body = "{\"ok\":true,\"service\":\"open-password-desktop\",\"version\":\"0.3.0\",\"authRequired\":true}".to_string();
        return respond(req, 200, body, None);
    }
    // A server without a token refuses everything: the app always generates one at start-up.
    let given = req_header(&req, "Authorization").unwrap_or_default();
    let ok = !token.is_empty() && given.strip_prefix("Bearer ").map(|g| same(g.trim(), token)).unwrap_or(false);
    if !ok {
        return err(req, 401, "unauthorized");
    }
    if method == Method::Get && path == "/vault/session" {
        return match session_key {
            Some(k) if !k.is_empty() => respond(req, 200, serde_json::json!({ "unlocked": true, "key": k }).to_string(), None),
            _ => respond(req, 200, "{\"unlocked\":false}".to_string(), None),
        };
    }
    if method == Method::Get && path == "/vault/entries" {
        let _ = fs::create_dir_all(&vault);
        let mut map = serde_json::Map::new();
        if let Ok(rd) = fs::read_dir(&vault) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if let Some(id) = name.strip_suffix(".enc") {
                    if is_uuid(id) {
                        if let Some((_, s)) = read_file(&e.path()) {
                            map.insert(id.to_lowercase(), serde_json::Value::String(s));
                        }
                    }
                }
            }
        }
        return respond(req, 200, serde_json::json!({ "entries": map }).to_string(), None);
    }
    if path == "/vault/meta" {
        let p = vault.join("meta.json");
        return match method {
            Method::Get => match read_file(&p) {
                Some((b, s)) => respond(req, 200, String::from_utf8_lossy(&b).to_string(), Some(&s)),
                None => err(req, 404, "not found"),
            },
            Method::Put => put(req, &p),
            _ => err(req, 405, "method"),
        };
    }
    if let Some(id) = path.strip_prefix("/vault/entries/") {
        if !is_uuid(id) {
            return err(req, 400, "invalid id");
        }
        let p = vault.join(format!("{}.enc", id.to_lowercase()));
        return match method {
            Method::Get => match read_file(&p) {
                Some((b, s)) => respond(req, 200, String::from_utf8_lossy(&b).to_string(), Some(&s)),
                None => err(req, 404, "not found"),
            },
            Method::Put => put(req, &p),
            Method::Delete => {
                let existing = read_file(&p);
                match existing {
                    None => err(req, 404, "not found"),
                    Some((_, s)) => {
                        if let Some(m) = req_header(&req, "If-Match") {
                            if m.trim_matches('"') != s {
                                return err(req, 409, "conflict");
                            }
                        }
                        match fs::remove_file(&p) {
                            Ok(_) => respond(req, 204, String::new(), None),
                            Err(_) => err(req, 500, "delete failed"),
                        }
                    }
                }
            }
            _ => err(req, 405, "method"),
        };
    }
    err(req, 404, "unknown endpoint")
}
