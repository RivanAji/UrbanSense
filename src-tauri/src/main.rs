// UrbanSense desktop shell in Rust: starts the Python sidecar (urbansense-core), then shows the React app.
// Replaces the Electron shell; the system webview keeps memory far below a bundled Chromium.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    urbansense_lib::run();
}
