//! Updates come from the project's GitHub releases. Nothing installs on its own: the app only
//! checks, and when the user asks, downloads the installer for this system and runs it. On Windows
//! the installer runs silently and the app starts again; download progress goes to the window as
//! `update-progress` events.

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_http::reqwest;

const LATEST: &str = "https://api.github.com/repos/voilabs/open-password/releases/latest";
/// Installers are only ever taken from this project's own releases.
const ASSETS: &str = "https://github.com/voilabs/open-password/releases/download/";

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: String,
    url: Option<String>,
    page: String,
}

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

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent("OpenPassword-Desktop").build().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    let res = client()?.get(LATEST).header("Accept", "application/vnd.github+json").send().await.map_err(|e| e.to_string())?;
    // no published release at all is not "up to date": say so instead
    if res.status().as_u16() == 404 { return Err("No published release was found on GitHub.".into()); }
    if !res.status().is_success() { return Err(format!("GitHub answered {}", res.status())); }
    let release: serde_json::Value = serde_json::from_str(&res.text().await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let tag = release["tag_name"].as_str().unwrap_or_default();
    if parts(tag) <= parts(&app.package_info().version.to_string()) { return Ok(None); }
    let url = release["assets"].as_array().into_iter().flatten().find_map(|a| {
        let name = a["name"].as_str()?;
        let url = a["browser_download_url"].as_str()?;
        (fits(name) && url.starts_with(ASSETS)).then(|| url.to_string())
    });
    Ok(Some(UpdateInfo {
        version: tag.trim_start_matches('v').to_string(),
        notes: release["body"].as_str().unwrap_or_default().to_string(),
        url,
        page: release["html_url"].as_str().unwrap_or_default().to_string(),
    }))
}

#[derive(Serialize, Clone)]
struct Progress {
    done: u64,
    total: Option<u64>,
}

/// Downloads the installer and runs it. Returns "restart" when the app is about to quit so the
/// installer can replace it (Windows, AppImage), or "opened" when the user finishes by hand.
#[tauri::command]
pub async fn install_update(app: AppHandle, url: String) -> Result<String, String> {
    if !url.starts_with(ASSETS) { return Err("Not an Open Password release file.".into()); }
    let name = url.rsplit('/').next().filter(|n| !n.is_empty() && !n.contains("..")).ok_or("Bad file name.")?.to_string();
    let mut res = client()?.get(&url).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() { return Err(format!("Download failed: {}", res.status())); }
    let total = res.content_length();
    let mut bytes: Vec<u8> = Vec::with_capacity(total.unwrap_or(0) as usize);
    let mut last = 0u64;
    let _ = app.emit("update-progress", Progress { done: 0, total });
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        bytes.extend_from_slice(&chunk);
        let done = bytes.len() as u64;
        // about every 256 KB is plenty for a progress ring
        if done - last >= 256 * 1024 || Some(done) == total {
            last = done;
            let _ = app.emit("update-progress", Progress { done, total });
        }
    }
    let dir = std::env::temp_dir().join("open-password-update");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(&name);
    std::fs::write(&file, &bytes).map_err(|e| e.to_string())?;

    #[cfg(target_os = "windows")]
    {
        // A hidden helper waits for the app to quit, runs the installer silently (per-user install,
        // so no UAC prompt), then starts the updated app from the same place.
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let q = |p: &std::path::Path| p.display().to_string().replace('\'', "''");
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
