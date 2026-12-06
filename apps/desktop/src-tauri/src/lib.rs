//! A thin native shell: encryption runs in the webview with WebCrypto (the extension's own core).
//! Rust opens a frameless window, gives the page an HTTP client free of CORS (WebDAV, self-hosted
//! GitLab), and runs the local sync server over a folder the user chooses.

mod server;
mod capture;
mod update;

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewWindow, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// The tray menu's items, so their labels can follow the app's language.
struct TrayItems(Vec<MenuItem<tauri::Wry>>);

#[tauri::command]
fn set_tray_labels(items: State<TrayItems>, labels: Vec<String>) {
    for (item, label) in items.0.iter().zip(labels) { let _ = item.set_text(label); }
}

#[derive(Serialize, Deserialize, Default)]
struct Settings {
    vault_dir: Option<String>,
    #[serde(default)]
    token: String,
    /// Closing the window hides it in the tray instead of quitting.
    #[serde(default = "yes")]
    close_to_tray: bool,
    #[serde(default)]
    server_enabled: bool,
}

fn yes() -> bool {
    true
}

fn settings_path(app: &AppHandle) -> PathBuf {
    app.path().app_config_dir().expect("config dir").join("settings.json")
}

fn load_settings(app: &AppHandle) -> Settings {
    fs::read_to_string(settings_path(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_settings(app: &AppHandle, s: &Settings) {
    let cfg = settings_path(app);
    if let Some(p) = cfg.parent() {
        let _ = fs::create_dir_all(p);
    }
    let _ = fs::write(cfg, serde_json::to_string(s).unwrap());
}

fn default_dir(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().expect("data dir").join("vault-folder")
}

#[derive(Serialize)]
struct ServerStatus {
    url: Option<String>,
    dir: String,
    default_dir: String,
    has_vault: bool,
    token: String,
    close_to_tray: bool,
    quick_save_shortcut: bool,
}

struct QuickSaveShortcut(bool);

#[tauri::command]
fn server_status(app: AppHandle, srv: State<server::SyncServer>) -> ServerStatus {
    let dir = srv.dir.read().unwrap().clone();
    ServerStatus {
        url: srv.running.read().unwrap().clone(),
        has_vault: dir.join("vault").join("meta.json").exists(),
        dir: dir.to_string_lossy().to_string(),
        default_dir: default_dir(&app).to_string_lossy().to_string(),
        token: srv.token.read().unwrap().clone(),
        close_to_tray: load_settings(&app).close_to_tray,
        quick_save_shortcut: app.try_state::<QuickSaveShortcut>().map(|s| s.0).unwrap_or(false),
    }
}

/// Points the sync server at another folder (for example on a USB stick). The folder is created if
/// needed and must be writable.
#[tauri::command]
fn set_vault_dir(app: AppHandle, srv: State<server::SyncServer>, dir: String) -> Result<ServerStatus, String> {
    let path = PathBuf::from(&dir);
    fs::create_dir_all(path.join("vault")).map_err(|e| format!("Cannot use that folder: {e}"))?;
    let probe = path.join("vault").join(".write-test");
    fs::write(&probe, b"ok").map_err(|e| format!("That folder is not writable: {e}"))?;
    let _ = fs::remove_file(probe);
    *srv.dir.write().unwrap() = path;
    let mut s = load_settings(&app);
    s.vault_dir = Some(dir);
    save_settings(&app, &s);
    Ok(server_status(app, srv))
}

/// Sets the pairing token the extension must send (empty turns auth off). The page generates it
/// with crypto.getRandomValues; it is stored in the app's config folder.
#[tauri::command]
fn set_token(app: AppHandle, srv: State<server::SyncServer>, token: String) -> Result<ServerStatus, String> {
    let token = token.trim().to_string();
    if !token.is_empty() && (token.len() < 24 || !token.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')) {
        return Err("The token must be at least 24 letters, digits, - or _.".into());
    }
    *srv.token.write().unwrap() = token.clone();
    let mut s = load_settings(&app);
    s.token = token;
    save_settings(&app, &s);
    Ok(server_status(app, srv))
}

#[tauri::command]
fn set_close_to_tray(app: AppHandle, srv: State<server::SyncServer>, on: bool) -> ServerStatus {
    let mut s = load_settings(&app);
    s.close_to_tray = on;
    save_settings(&app, &s);
    server_status(app, srv)
}

#[tauri::command]
fn set_server_enabled(app: AppHandle, srv: State<server::SyncServer>, on: bool) -> Result<ServerStatus, String> {
    srv.set_enabled(on)?;
    let mut settings = load_settings(&app);
    settings.server_enabled = on;
    save_settings(&app, &settings);
    Ok(server_status(app, srv))
}

#[tauri::command]
fn set_desktop_session(srv: State<server::SyncServer>, key: Option<String>) {
    *srv.session.write().unwrap() = key.filter(|k| !k.is_empty());
}

const MINI: (f64, f64) = (392.0, 640.0);

/// Compact quick access, kept within the current monitor's work area.
fn show_mini(w: &WebviewWindow, anchor: Option<(f64, f64)>) {
    show_panel(w, anchor, false);
}

fn show_panel(w: &WebviewWindow, anchor: Option<(f64, f64)>, save: bool) {
    if capture::active(w) { return; }
    let _ = w.set_shadow(false);
    let _ = w.set_min_size(None::<LogicalSize<f64>>);
    let _ = w.set_resizable(false);
    let _ = w.set_skip_taskbar(true);
    let _ = w.set_size(LogicalSize::new(MINI.0, MINI.1));
    let monitor = match anchor {
        Some((x, y)) => w.monitor_from_point(x, y),
        None => w.current_monitor(),
    };
    if let Ok(Some(m)) = monitor {
        let scale = m.scale_factor();
        let area = m.work_area();
        let left = area.position.x as f64 / scale;
        let top = area.position.y as f64 / scale;
        let right = left + area.size.width as f64 / scale;
        let bottom = top + area.size.height as f64 / scale;
        let h = MINI.1.min((bottom - top - 24.0).max(420.0));
        let _ = w.set_size(LogicalSize::new(MINI.0, h));
        let (ax, ay) = anchor.map(|(x, y)| (x / scale, y / scale)).unwrap_or((right, bottom));
        let x = if save { (right - MINI.0 - 12.0).max(left) } else { (ax - MINI.0 / 2.0).min(right - MINI.0 - 6.0).max(left + 6.0) };
        let y = if !save && ay < top + (bottom - top) / 2.0 { top + 6.0 } else { (bottom - h - 12.0).max(top + 6.0) };
        let _ = w.set_position(LogicalPosition::new(x, y));
    }
    let _ = w.set_always_on_top(true);
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
    let _ = w.emit("view-mode", if save { "save" } else { "mini" });
}

#[tauri::command]
fn open_quick_save(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let anchor = w.cursor_position().ok().map(|p| (p.x, p.y));
        show_panel(&w, anchor, true);
    }
}

#[tauri::command]
fn hide_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if capture::active(&w) { return; }
        let _ = w.hide();
    }
}

/// "GitHub ile giriş yap": kod girme sayfasını varsayılan tarayıcıda açar. Yalnızca bu sabit adres.
#[tauri::command]
fn open_github_device() -> Result<(), String> {
    const URL: &str = "https://github.com/login/device";
    #[cfg(target_os = "windows")]
    let r = {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", URL]).creation_flags(0x0800_0000).spawn()
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(URL).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(URL).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
        .setup(|app| {
            app.manage(capture::CaptureState(std::sync::Mutex::new(None)));
            let shortcut = app.global_shortcut().on_shortcut("CommandOrControl+Shift+S", |app, _, event| {
                if event.state() == ShortcutState::Pressed { open_quick_save(app.clone()); }
            });
            app.manage(QuickSaveShortcut(shortcut.is_ok()));
            if let Err(error) = shortcut { eprintln!("Quick save shortcut unavailable: {error}"); }
            let handle = app.handle();
            let settings = load_settings(handle);
            let dir = settings.vault_dir.map(PathBuf::from).unwrap_or_else(|| default_dir(handle));
            let _ = fs::create_dir_all(dir.join("vault"));
            let srv = server::SyncServer::new(dir, settings.token, server::DEFAULT_PORT);
            if settings.server_enabled {
                if let Err(error) = srv.set_enabled(true) { eprintln!("{error}"); }
            }
            app.manage(srv);
            // Keep the app in the tray on startup; the sync server still runs in the background.
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }

            // Native context menu also works on Linux, where tray click events may be absent.
            let quick = MenuItem::with_id(app, "quick", "Quick access", true, None::<&str>)?;
            let save = MenuItem::with_id(app, "save", "Save a login…", true, None::<&str>)?;
            let lock = MenuItem::with_id(app, "lock", "Lock vault", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let exit = MenuItem::with_id(app, "quit", "Quit Open Password", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&quick, &save, &lock, &separator, &exit])?;
            app.manage(TrayItems(vec![quick.clone(), save.clone(), lock.clone(), exit.clone()]));
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Open Password")
                .menu(&menu)
                .show_menu_on_left_click(false)
                // Linux tray implementations may only support native context menus.
                .show_menu_on_right_click(cfg!(target_os = "linux"))
                .on_menu_event(|app, event| {
                    match event.id.as_ref() {
                        "quick" => if let Some(w) = app.get_webview_window("main") { show_mini(&w, None); },
                        "save" => open_quick_save(app.clone()),
                        "lock" => { let _ = app.emit("lock-vault", ()); },
                        "quit" => app.exit(0),
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button, position, button_state: MouseButtonState::Up, .. } = e {
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            match button {
                                MouseButton::Left | MouseButton::Right => show_mini(&w, Some((position.x, position.y))),
                                _ => {}
                            }
                        }
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if load_settings(window.app_handle()).close_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![capture::capture_screens, capture::begin_qr_capture, capture::show_qr_capture, capture::finish_qr_capture, server_status, set_server_enabled, set_desktop_session, set_vault_dir, set_token, set_close_to_tray, open_quick_save, hide_window, open_github_device, quit, set_tray_labels, update::check_update, update::install_update])
        .run(tauri::generate_context!())
        .expect("error while running Open Password");
}
