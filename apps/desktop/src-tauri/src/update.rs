//! Updates come from the project's GitHub releases. Nothing installs on its own: the app only
//! checks, and when the user asks, downloads the installer for this system and runs it. On Windows
//! the installer runs silently and the app starts again; download progress goes to the window as
//! `update-progress` events.
//!
//! Every release carries `SHA256SUMS`, signed in CI with the project's Ed25519 release key
//! (`SHA256SUMS.sig`). The installer runs only when that signature checks out against the public key
//! built into this app, the manifest names the release being installed, and the downloaded bytes
//! match the manifest's digest. A release without a valid signature is never installed.

use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_http::reqwest;

const LATEST: &str = "https://api.github.com/repos/voilabs/open-password/releases/latest";
/// Installers are only ever taken from this project's own releases.
const ASSETS: &str = "https://github.com/voilabs/open-password/releases/download/";
/// Public half of the release signing key (Ed25519). The private half is a GitHub Actions secret.
const RELEASE_KEY: [u8; 32] = hex_key("f58593620ea8f356ade5068848dce94946385f621060cc2096202a69a685cfea");
const MAX_MANIFEST: usize = 64 * 1024;
const MAX_INSTALLER: u64 = 512 * 1024 * 1024;

const fn hex_key(s: &str) -> [u8; 32] {
    const fn nib(c: u8) -> u8 {
        match c {
            b'0'..=b'9' => c - b'0',
            b'a'..=b'f' => c - b'a' + 10,
            _ => panic!("bad hex"),
        }
    }
    let b = s.as_bytes();
    assert!(b.len() == 64);
    let mut out = [0u8; 32];
    let mut i = 0;
    while i < 32 {
        out[i] = nib(b[2 * i]) << 4 | nib(b[2 * i + 1]);
        i += 1;
    }
    out
}

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: String,
    url: Option<String>,
    page: String,
}

/// The update found by the last check. `install_update` installs only this, never a URL from the page.
#[derive(Clone)]
struct Pending {
    tag: String,
    name: String,
    url: String,
}

#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Pending>>);

fn parts(v: &str) -> Vec<u64> {
    v.trim_start_matches('v').split(|c| c == '.' || c == '-' || c == '+').take(3).map(|x| x.parse().unwrap_or(0)).collect()
}

/// The release file for this system: the setup .exe, the .dmg for this Mac, or the AppImage or .deb.
fn fits(name: &str) -> bool {
    if cfg!(target_os = "windows") {
        name.ends_with("-setup.exe")
    } else if cfg!(target_os = "macos") {
        name.ends_with(if cfg!(target_arch = "aarch64") { "_aarch64.dmg" } else { "_x64.dmg" })
    } else if std::env::var_os("APPIMAGE").is_some() {
        name.ends_with(".AppImage")
    } else {
        name.ends_with(".deb")
    }
}

/// Tags and file names end up in URLs, paths and (on Windows) a PowerShell command: plain characters only.
fn plain(s: &str) -> bool {
    !s.is_empty() && s.len() <= 200 && !s.contains("..") && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent("OpenPassword-Desktop").build().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn check_update(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<Option<UpdateInfo>, String> {
    let res = client()?.get(LATEST).header("Accept", "application/vnd.github+json").send().await.map_err(|e| e.to_string())?;
    // no published release at all is not "up to date": say so instead
    if res.status().as_u16() == 404 { return Err("No published release was found on GitHub.".into()); }
    if !res.status().is_success() { return Err(format!("GitHub answered {}", res.status())); }
    let release: serde_json::Value = serde_json::from_str(&res.text().await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let tag = release["tag_name"].as_str().unwrap_or_default().to_string();
    *pending.0.lock().unwrap() = None;
    if !plain(&tag) || parts(&tag) <= parts(&app.package_info().version.to_string()) { return Ok(None); }
    let found = release["assets"].as_array().into_iter().flatten().find_map(|a| {
        let name = a["name"].as_str()?;
        let url = a["browser_download_url"].as_str()?;
        (fits(name) && plain(name) && url == format!("{ASSETS}{tag}/{name}")).then(|| Pending { tag: tag.clone(), name: name.to_string(), url: url.to_string() })
    });
    let url = found.as_ref().map(|p| p.url.clone());
    *pending.0.lock().unwrap() = found;
    Ok(Some(UpdateInfo {
        version: tag.trim_start_matches('v').to_string(),
        notes: release["body"].as_str().unwrap_or_default().to_string(),
        url,
        page: release["html_url"].as_str().unwrap_or_default().to_string(),
    }))
}

/// Checks the signed manifest and returns the SHA-256 (hex) it lists for `name`.
fn signed_digest(key: &[u8; 32], manifest: &[u8], sig: &[u8], tag: &str, name: &str) -> Result<String, String> {
    let key = VerifyingKey::from_bytes(key).map_err(|_| "Bad release key.")?;
    let sig: [u8; 64] = sig.try_into().map_err(|_| "The release signature is malformed.")?;
    key.verify(manifest, &Signature::from_bytes(&sig)).map_err(|_| "The release signature does not match. The update was not installed.")?;
    let text = std::str::from_utf8(manifest).map_err(|_| "The release manifest is not text.")?;
    let mut lines = text.lines();
    // binds the signature to this release, so an older signed manifest cannot be swapped in
    if lines.next() != Some(&format!("open-password-release {tag}")) {
        return Err("The signed manifest is for another release.".into());
    }
    lines
        .filter_map(|l| l.split_once("  "))
        .find(|(_, file)| *file == name)
        .map(|(digest, _)| digest.to_ascii_lowercase())
        .filter(|d| d.len() == 64 && d.chars().all(|c| c.is_ascii_hexdigit()))
        .ok_or_else(|| "The signed manifest does not list this installer.".into())
}

async fn fetch_small(url: &str) -> Result<Vec<u8>, String> {
    let mut res = client()?.get(url).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() { return Err("This release is not signed, so it was not installed.".into()); }
    let mut out = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        out.extend_from_slice(&chunk);
        if out.len() > MAX_MANIFEST { return Err("The release manifest is too large.".into()); }
    }
    Ok(out)
}

/// A new folder only this user can use, so nobody can swap the installer between writing and running it.
fn private_dir() -> Result<std::path::PathBuf, String> {
    let dir = std::env::temp_dir().join(format!("open-password-update-{}", uuid::Uuid::new_v4().simple()));
    #[allow(unused_mut)]
    let mut b = std::fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        b.mode(0o700);
    }
    b.create(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

#[derive(Serialize, Clone)]
struct Progress {
    done: u64,
    total: Option<u64>,
}

/// Downloads the installer found by the last check, verifies it and runs it. Returns "restart" when
/// the app is about to quit so the installer can replace it (Windows, AppImage), or "opened" when the
/// user finishes by hand.
#[tauri::command]
pub async fn install_update(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<String, String> {
    let Pending { tag, name, url } = pending.0.lock().unwrap().clone().ok_or("Check for updates first.")?;
    let manifest = fetch_small(&format!("{ASSETS}{tag}/SHA256SUMS")).await?;
    let sig = fetch_small(&format!("{ASSETS}{tag}/SHA256SUMS.sig")).await?;
    let want = signed_digest(&RELEASE_KEY, &manifest, &sig, &tag, &name)?;

    let mut res = client()?.get(&url).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() { return Err(format!("Download failed: {}", res.status())); }
    let total = res.content_length();
    if total.unwrap_or(0) > MAX_INSTALLER { return Err("The installer is too large.".into()); }
    let mut bytes: Vec<u8> = Vec::with_capacity(total.unwrap_or(0) as usize);
    let mut last = 0u64;
    let _ = app.emit("update-progress", Progress { done: 0, total });
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        bytes.extend_from_slice(&chunk);
        let done = bytes.len() as u64;
        if done > MAX_INSTALLER { return Err("The installer is too large.".into()); }
        // about every 256 KB is plenty for a progress ring
        if done - last >= 256 * 1024 || Some(done) == total {
            last = done;
            let _ = app.emit("update-progress", Progress { done, total });
        }
    }
    if hex::encode(Sha256::digest(&bytes)) != want {
        return Err("The downloaded installer does not match the signed release. It was not installed.".into());
    }
    let dir = private_dir()?;
    let file = dir.join(&name);
    {
        use std::io::Write;
        let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(&file).map_err(|e| e.to_string())?;
        f.write_all(&bytes).map_err(|e| e.to_string())?;
    }

    #[cfg(target_os = "windows")]
    {
        // A hidden helper waits for the app to quit, runs the installer silently (per-user install,
        // so no UAC prompt), then starts the updated app from the same place. The file name passed
        // `plain`, so it holds no quote of any kind.
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let q = |p: &std::path::Path| p.display().to_string().replace(['\'', '\u{2018}', '\u{2019}', '\u{201A}', '\u{201B}'], "''");
        let script = format!(
            "Start-Sleep -Seconds 2; Start-Process -FilePath '{}' -ArgumentList '/S' -Wait; Start-Process -FilePath '{}'",
            q(&file),
            q(&exe)
        );
        std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
        quit_soon(app);
        return Ok("restart".into());
    }
    #[cfg(target_os = "macos")]
    {
        let _ = app;
        std::process::Command::new("open").arg(&file).spawn().map_err(|e| e.to_string())?;
        return Ok("opened".into());
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Some(current) = std::env::var_os("APPIMAGE") {
            // swap the AppImage in place, then start the new one
            let current = std::path::PathBuf::from(current);
            let next = current.with_extension("new");
            std::fs::write(&next, &bytes).map_err(|e| e.to_string())?;
            std::fs::set_permissions(&next, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
            std::fs::rename(&next, &current).map_err(|e| e.to_string())?;
            std::process::Command::new(&current).spawn().map_err(|e| e.to_string())?;
            quit_soon(app);
            return Ok("restart".into());
        }
        let _ = app;
        std::process::Command::new("xdg-open").arg(&file).spawn().map_err(|e| e.to_string())?;
        return Ok("opened".into());
    }
    #[allow(unreachable_code)]
    Err("Updates are not supported on this system.".into())
}

#[cfg(any(target_os = "windows", target_os = "linux"))]
fn quit_soon(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(600));
        app.exit(0);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    // Made with OpenSSL exactly as the release workflow signs (`openssl pkeyutl -sign -rawin`),
    // with a throwaway key, so the CI format and this verifier stay in step.
    const TEST_KEY: [u8; 32] = hex_key("825e3ad3066bb9e54a50bbc69a92b37d02c3bc1f30d62763a5e5c32a78f07ced");
    const TEST_MANIFEST: &[u8] = b"open-password-release v9.9.9\nabc  file.exe\n";
    fn test_sig() -> Vec<u8> {
        hex::decode("c6bc6f353fac312abede9471eee2eb4064e28483c9d33bed2f39ce9b4c9e68e2cbbc319358dfe826b3f41525605f699d0456a5dc28938cdc2148480fb6185703").unwrap()
    }

    #[test]
    fn openssl_signature_verifies_and_binds_the_release() {
        // the digest "abc" is not 64 hex characters, so the lookup refuses it after the signature passes
        let err = signed_digest(&TEST_KEY, TEST_MANIFEST, &test_sig(), "v9.9.9", "file.exe").unwrap_err();
        assert!(err.contains("does not list"), "{err}");
        let err = signed_digest(&TEST_KEY, TEST_MANIFEST, &test_sig(), "v9.9.8", "file.exe").unwrap_err();
        assert!(err.contains("another release"), "{err}");
    }

    #[test]
    fn tampered_manifest_or_wrong_key_is_refused() {
        let mut m = TEST_MANIFEST.to_vec();
        m[30] ^= 1;
        assert!(signed_digest(&TEST_KEY, &m, &test_sig(), "v9.9.9", "file.exe").unwrap_err().contains("signature does not match"));
        assert!(signed_digest(&RELEASE_KEY, TEST_MANIFEST, &test_sig(), "v9.9.9", "file.exe").unwrap_err().contains("signature does not match"));
        assert!(signed_digest(&TEST_KEY, TEST_MANIFEST, &[0u8; 10], "v9.9.9", "file.exe").is_err());
    }

    #[test]
    fn signed_manifest_returns_the_listed_digest() {
        use ed25519_dalek::{Signer, SigningKey};
        let sk = SigningKey::from_bytes(&[7u8; 32]);
        let digest = "a".repeat(64);
        let manifest = format!("open-password-release v1.2.3\n{digest}  Open.Password_1.2.3_x64-setup.exe\n{}  other.deb\n", "b".repeat(64));
        let sig = sk.sign(manifest.as_bytes()).to_bytes();
        let key = sk.verifying_key().to_bytes();
        assert_eq!(signed_digest(&key, manifest.as_bytes(), &sig, "v1.2.3", "Open.Password_1.2.3_x64-setup.exe").unwrap(), digest);
        assert!(signed_digest(&key, manifest.as_bytes(), &sig, "v1.2.3", "missing.exe").is_err());
    }

    /// Signed with the real release key by the same commands the release workflow runs, so a key
    /// mismatch between the secret and the app fails here and not on users' machines.
    #[test]
    fn real_release_key_accepts_a_ci_signed_manifest() {
        let manifest = hex::decode("6f70656e2d70617373776f72642d72656c656173652076392e392e390a6235643534633339653636363731633937333162396634373165353835643832363263643466353439363366306339333038326438646366333334643463373820204f70656e2e50617373776f72645f392e392e395f7836342d73657475702e6578650a").unwrap();
        let sig = hex::decode("21944edef1bf77cbe470e63f444f2bca53218338d0669a5638292879380cc039ab5460163485a28622c54b2f25674b738b8e7540884859568c797e56fef11700").unwrap();
        let name = "Open.Password_9.9.9_x64-setup.exe";
        assert_eq!(signed_digest(&RELEASE_KEY, &manifest, &sig, "v9.9.9", name).unwrap(), hex::encode(Sha256::digest(b"fake")));
    }

    #[test]
    fn only_plain_names_pass() {
        assert!(plain("Open.Password_0.2.9_x64-setup.exe"));
        assert!(plain("v0.2.9"));
        assert!(!plain("a'b.exe"));
        assert!(!plain("a\u{2019}b.exe"));
        assert!(!plain("../x"));
        assert!(!plain("a b"));
        assert!(!plain(""));
    }
}
