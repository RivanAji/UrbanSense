use std::fs;
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

const SERVICE: &str = "id.urbansense.desktop";
/// First launch of an unsigned build is slow while macOS/antivirus scan the bundled libraries.
const SIDECAR_START_TIMEOUT: Duration = Duration::from_secs(180);

struct Sidecar(Mutex<Option<Child>>);

fn free_port() -> std::io::Result<u16> {
    Ok(TcpListener::bind("127.0.0.1:0")?.local_addr()?.port())
}

fn random_token() -> String {
    let mut bytes = [0u8; 24];
    getrandom::getrandom(&mut bytes).expect("system randomness");
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn executable_name() -> &'static str {
    if cfg!(windows) {
        "urbansense-core.exe"
    } else {
        "urbansense-core"
    }
}

/// Packaged: the PyInstaller folder shipped as a resource. Dev: the same folder in the repo.
fn sidecar_path(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(resources) = app.path().resource_dir() {
        let bundled = resources.join("urbansense-core").join(executable_name());
        if bundled.exists() {
            return bundled;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../backend/dist/urbansense-core")
        .join(executable_name())
}

fn start_sidecar(app: &tauri::AppHandle, port: u16, token: &str) -> Result<Child, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("data");
    fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    let command = sidecar_path(app);
    if !command.exists() {
        return Err(format!("Mesin analisis tidak ditemukan di {}", command.display()));
    }
    let log = fs::File::create(log_path(app)).map_err(|error| error.to_string())?;
    let errors = log.try_clone().map_err(|error| error.to_string())?;
    let mut builder = Command::new(&command);
    builder
        .arg("--port")
        .arg(port.to_string())
        .current_dir(command.parent().unwrap_or(&data_dir))
        .env("URBANSENSE_DATA_DIR", &data_dir)
        .env("API_TOKEN", token)
        .env("MOCK_PROCESSING", "false")
        .env("ENABLE_GOOGLE_STREETVIEW", "true")
        .env("CORS_ORIGINS", "tauri://localhost,http://tauri.localhost,https://tauri.localhost,http://localhost:5173")
        .env("APP_ENV", "desktop")
        .stdin(Stdio::null())
        .stdout(Stdio::from(log))
        .stderr(Stdio::from(errors));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        builder.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    builder.spawn().map_err(|error| error.to_string())
}

fn log_path(app: &tauri::AppHandle) -> PathBuf {
    let dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir());
    let _ = fs::create_dir_all(&dir);
    dir.join("sidecar.log")
}

fn wait_for_health(port: u16, token: &str, child: &mut Child) -> Result<(), String> {
    let url = format!("http://127.0.0.1:{port}/api/health");
    let deadline = Instant::now() + SIDECAR_START_TIMEOUT;
    while Instant::now() < deadline {
        if let Ok(Some(status)) = child.try_wait() {
            return Err(format!("Mesin analisis berhenti saat dinyalakan ({status})."));
        }
        let response = ureq::get(&url)
            .set("X-UrbanSense-Token", token)
            .timeout(Duration::from_secs(5))
            .call();
        if response.is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    Err("Mesin analisis tidak merespons dalam 3 menit.".into())
}

/// Hands the local backend address and per-launch token to the React app, the way the Electron preload did.
fn bridge_script(port: u16, token: &str) -> String {
    let platform = if cfg!(target_os = "macos") {
        "darwin"
    } else if cfg!(windows) {
        "win32"
    } else {
        "linux"
    };
    format!(
        r#"
window.urbansenseDesktop = {{
  apiUrl: "http://127.0.0.1:{port}",
  token: "{token}",
  platform: "{platform}",
  getSecret: (name) => window.__TAURI__.core.invoke("get_secret", {{ name }}),
  setSecret: (name, value) => window.__TAURI__.core.invoke("set_secret", {{ name, value }}),
  pickFolder: () => window.__TAURI__.core.invoke("pick_folder"),
}};
// The webview has no tabs, so target=_blank links go to the real browser.
document.addEventListener("click", (event) => {{
  const link = event.target.closest && event.target.closest('a[target="_blank"]');
  if (link && /^https?:/.test(link.href)) {{
    event.preventDefault();
    window.__TAURI__.opener.openUrl(link.href);
  }}
}}, true);
"#
    )
}

#[tauri::command]
fn get_secret(name: String) -> Option<String> {
    keyring::Entry::new(SERVICE, &name).ok()?.get_password().ok()
}

#[tauri::command]
fn set_secret(name: String, value: String) -> bool {
    let Ok(entry) = keyring::Entry::new(SERVICE, &name) else {
        return false;
    };
    if value.is_empty() {
        // Clearing a key that was never stored is still success for the caller.
        let _ = entry.delete_credential();
        return true;
    }
    entry.set_password(&value).is_ok()
}

#[tauri::command]
async fn pick_folder(app: tauri::AppHandle) -> Option<String> {
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog().file().pick_folder(move |folder| {
        let _ = sender.send(folder);
    });
    receiver
        .recv()
        .ok()
        .flatten()
        .and_then(|path| path.into_path().ok())
        .map(|path| path.display().to_string())
}

pub fn run() {
    let port = free_port().expect("a free local port");
    let token = random_token();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Sidecar(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![get_secret, set_secret, pick_folder])
        .setup(move |app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "splash", WebviewUrl::App("splash.html".into()))
                .title("UrbanSense")
                .inner_size(420.0, 200.0)
                .resizable(false)
                .center()
                .decorations(false)
                .build()?;

            let mut main = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("UrbanSense")
                .inner_size(1440.0, 900.0)
                .min_inner_size(1024.0, 680.0)
                .visible(false)
                .initialization_script(&bridge_script(port, &token));
            #[cfg(target_os = "macos")]
            {
                main = main
                    .title_bar_style(tauri::TitleBarStyle::Overlay)
                    .hidden_title(true);
            }
            main.build()?;

            let token = token.clone();
            std::thread::spawn(move || {
                let started = start_sidecar(&handle, port, &token)
                    .and_then(|mut child| match wait_for_health(port, &token, &mut child) {
                        Ok(()) => Ok(child),
                        Err(error) => {
                            let _ = child.kill();
                            Err(error)
                        }
                    });
                match started {
                    Ok(child) => {
                        *handle.state::<Sidecar>().0.lock().unwrap() = Some(child);
                        if let Some(splash) = handle.get_webview_window("splash") {
                            let _ = splash.close();
                        }
                        if let Some(window) = handle.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                            let _ = window.emit("sidecar-ready", port);
                        }
                    }
                    Err(error) => {
                        let log = log_path(&handle);
                        handle
                            .dialog()
                            .message(format!("{error}\nLog: {}", log.display()))
                            .kind(MessageDialogKind::Error)
                            .title("Mesin analisis gagal dinyalakan")
                            .blocking_show();
                        handle.exit(1);
                    }
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if window.label() == "main" {
                    if let Some(mut child) = window.state::<Sidecar>().0.lock().unwrap().take() {
                        let _ = child.kill();
                    }
                    window.app_handle().exit(0);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running UrbanSense");
}
