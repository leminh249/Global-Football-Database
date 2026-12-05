#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Set the WebView2 canvas color before its first frame, while Tauri is starting.
    #[cfg(target_os = "windows")]
    std::env::set_var("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF08110D");

    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
