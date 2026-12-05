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
        *running.write().unwrap() = Some(format!("http://127.0.0.1:{}", self.port));
        let handle = thread::spawn(move || {
            while !thread_stop.load(Ordering::Acquire) {
                match server.recv_timeout(Duration::from_millis(100)) {
                    Ok(Some(req)) => {
                        let root = dir.read().unwrap().clone();
                        let tok = token.read().unwrap().clone();
                        let sess = session.read().unwrap().clone();
                        handle(req, &root, &tok, sess.as_deref());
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

    #[test]
    fn enable_disable_releases_port_and_can_restart() {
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
    fn occupied_port_is_reported_without_marking_server_running() {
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
    if let Some(o) = origin {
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

fn handle(req: Request, root: &Path, token: &str, session_key: Option<&str>) {
    let vault = root.join("vault");
    if *req.method() == Method::Options {
        return respond(req, 204, String::new(), None);
    }
    let path = req.url().split('?').next().unwrap_or("/").to_string();
    let method = req.method().clone();

    if method == Method::Get && path == "/health" {
        let body = format!(
            "{{\"ok\":true,\"service\":\"open-password-desktop\",\"version\":\"0.2.1\",\"authRequired\":{},\"dir\":{}}}",
            !token.is_empty(),
            serde_json::to_string(&root.to_string_lossy()).unwrap()
        );
        return respond(req, 200, body, None);
    }
    if !token.is_empty() {
        let given = req_header(&req, "Authorization").unwrap_or_default();
        let ok = given.strip_prefix("Bearer ").map(|g| same(g.trim(), token)).unwrap_or(false);
        if !ok {
            return err(req, 401, "unauthorized");
        }
    }
    if method == Method::Get && path == "/vault/session" {
        if token.is_empty() {
            return respond(req, 200, "{\"unlocked\":false}".to_string(), None);
        }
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
