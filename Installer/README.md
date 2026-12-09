# Installer

Finished UrbanSense installers. The files themselves are not in git (see `.gitignore`); this folder is where they land.

| File | For |
| --- | --- |
| `UrbanSense_<version>_aarch64.dmg` | macOS, Apple Silicon |
| `UrbanSense_<version>_x64.dmg` | macOS, Intel |
| `UrbanSense_<version>_x64-setup.exe` | Windows 10/11, 64-bit |

The shell is Tauri (Rust) and uses the system webview, so it needs far less memory than the old Electron build. The analysis engine is still the Python sidecar (`urbansense-core`), bundled inside the app.

## Build on this machine (macOS only)

```bash
npm run installer:mac
```

The result is copied here. It needs `backend/dist/urbansense-core` to exist already; rebuild it with `npm run build:sidecar`.

## Windows

A Windows installer cannot be produced on macOS: PyInstaller freezes the Python engine against the OS it runs on, and NSIS packaging needs Windows. Build it on a Windows machine with the same command, or let CI do both:

```bash
gh workflow run installer.yml
gh run watch
gh run download --dir Installer
```

## Not signed

Neither installer is code-signed. macOS shows "unidentified developer" on first launch — open it from the right-click menu once. Windows SmartScreen shows "More info → Run anyway".
