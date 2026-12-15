#[cfg(desktop)]
mod desktop;

use serde::Serialize;

#[derive(Serialize)]
struct EnvInfo {
    os: &'static str,
    arch: &'static str,
    /// XDG_SESSION_TYPE on Linux: "x11" or "wayland".
    session: Option<String>,
    /// WebView version: WebKitGTK, WebView2 or Android WebView, as Tauri reports it.
    webview: Option<String>,
}

// S0 spike: reports the platform facts the spike results need to record.
#[tauri::command]
fn env_info() -> EnvInfo {
    EnvInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        session: std::env::var("XDG_SESSION_TYPE").ok(),
        webview: tauri::webview_version().ok(),
    }
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_sql::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet, env_info]);

    // Tray-resident process (decision: closing the window hides it; Quit is in the tray menu).
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            desktop::setup_tray(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        });

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
