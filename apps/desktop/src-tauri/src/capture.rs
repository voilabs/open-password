//! User-triggered QR capture. Screenshots stay in memory and are never written to disk.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use std::{io::Cursor, sync::Mutex, time::Duration};
use tauri::{LogicalSize, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow};

pub struct CaptureState(pub Mutex<Option<Restore>>);
pub struct Restore {
    position: PhysicalPosition<i32>, size: PhysicalSize<u32>, resizable: bool, top: bool, maximized: bool,
}
#[derive(Serialize)]
pub struct CaptureScreen { id: u32, name: String }

#[tauri::command]
pub async fn capture_screens() -> Result<Vec<CaptureScreen>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        xcap::Monitor::all().map_err(|e| e.to_string())?.into_iter().map(|m| Ok(CaptureScreen { id: m.id().map_err(|e| e.to_string())?, name: m.friendly_name().map_err(|e| e.to_string())? })).collect()
    }).await.map_err(|e| e.to_string())?
}

pub fn active(window: &WebviewWindow) -> bool {
    window.app_handle().state::<CaptureState>().0.lock().unwrap().is_some()
}

#[tauri::command]
pub async fn begin_qr_capture(window: WebviewWindow, state: State<'_, CaptureState>, screen_id: u32) -> Result<String, String> {
    {
        let mut saved = state.0.lock().unwrap();
        if saved.is_some() { return Err("Screen capture is already open.".into()); }
        *saved = Some(Restore { position: window.outer_position().map_err(|e| e.to_string())?, size: window.inner_size().map_err(|e| e.to_string())?, resizable: window.is_resizable().unwrap_or(true), top: window.is_always_on_top().unwrap_or(false), maximized: window.is_maximized().unwrap_or(false) });
    }
    if let Err(error) = window.hide() {
        state.0.lock().unwrap().take(); return Err(error.to_string());
    }
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<_, String> {
        std::thread::sleep(Duration::from_millis(180));
        let monitor = xcap::Monitor::all().map_err(|e| e.to_string())?.into_iter().find(|m| m.id().ok() == Some(screen_id)).ok_or("Screen not found.")?;
        let image = monitor.capture_image().map_err(|e| format!("Screen capture permission is required: {e}"))?;
        if u64::from(image.width()) * u64::from(image.height()) > 40_000_000 { return Err("This display is too large to capture.".into()); }
        let mut bytes = Cursor::new(Vec::new());
        image.write_to(&mut bytes, xcap::image::ImageFormat::Png).map_err(|e| e.to_string())?;
        Ok((format!("data:image/png;base64,{}", STANDARD.encode(bytes.into_inner())), monitor.x().map_err(|e| e.to_string())?, monitor.y().map_err(|e| e.to_string())?, image.width(), image.height()))
    }).await.map_err(|e| e.to_string()).and_then(|r| r);
    match result {
        Ok((image, x, y, width, height)) => {
            if state.0.lock().unwrap().is_none() { return Err("Screen capture was cancelled.".into()); }
            let geometry = (|| -> tauri::Result<()> {
                window.unmaximize()?;
                window.set_min_size(None::<LogicalSize<f64>>)?;
                window.set_resizable(true)?;
                window.set_size(PhysicalSize::new(width, height))?;
                window.set_position(PhysicalPosition::new(x, y))?;
                window.set_resizable(false)?;
                window.set_always_on_top(true)?;
                window.set_shadow(false)?;
                Ok(())
            })();
            if let Err(error) = geometry { finish_qr_capture(window, state)?; return Err(error.to_string()); }
            Ok(image)
        }
        Err(error) => { finish_qr_capture(window, state)?; Err(error) }
    }
}

#[tauri::command]
pub fn show_qr_capture(window: WebviewWindow) -> Result<(), String> {
    if active(&window) { window.show().and_then(|_| window.set_focus()).map_err(|e| e.to_string())?; }
    Ok(())
}

#[tauri::command]
pub fn finish_qr_capture(window: WebviewWindow, state: State<'_, CaptureState>) -> Result<(), String> {
    let saved = state.0.lock().unwrap().take();
    if let Some(saved) = saved {
        let _ = window.hide();
        let _ = window.set_resizable(true);
        let _ = window.set_size(saved.size);
        let _ = window.set_position(saved.position);
        let _ = window.set_always_on_top(saved.top);
        let _ = window.set_resizable(saved.resizable);
        let _ = window.set_shadow(!saved.top);
        if saved.resizable { let _ = window.set_min_size(Some(LogicalSize::new(760.0, 520.0))); }
        if saved.maximized { let _ = window.maximize(); }
        window.show().and_then(|_| window.set_focus()).map_err(|e| e.to_string())?;
    }
    Ok(())
}
