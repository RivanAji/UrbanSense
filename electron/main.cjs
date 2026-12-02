// UrbanSense desktop shell: starts the Python sidecar (urbansense-core), then loads the React app.
const { app, BrowserWindow, dialog, ipcMain, nativeTheme, safeStorage, shell } = require("electron");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const REPO_ROOT = path.join(__dirname, "..");
// First launch of an unsigned build is slow while macOS/antivirus scan the bundled libraries.
const SIDECAR_START_TIMEOUT_MS = 180_000;

let mainWindow = null;
let sidecar = null;
let quitting = false;
const backend = { port: 0, token: crypto.randomBytes(24).toString("hex") };

function sidecarCommand() {
  const exe = process.platform === "win32" ? "urbansense-core.exe" : "urbansense-core";
  if (app.isPackaged) {
    return { command: path.join(process.resourcesPath, "urbansense-core", exe), args: [] };
  }
  const frozen = path.join(REPO_ROOT, "backend", "dist", "urbansense-core", exe);
  if (fs.existsSync(frozen) && !process.env.URBANSENSE_SIDECAR_PYTHON) {
    return { command: frozen, args: [] };
  }
  // Dev fallback: run the backend source with the core virtualenv.
  const python = process.env.URBANSENSE_SIDECAR_PYTHON
    || path.join(REPO_ROOT, "backend", ".venv-core", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  return { command: python, args: [path.join(REPO_ROOT, "backend", "sidecar.py")], cwd: path.join(REPO_ROOT, "backend") };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function startSidecar() {
  backend.port = await freePort();
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const { command, args, cwd } = sidecarCommand();
  sidecar = spawn(command, [...args, "--port", String(backend.port)], {
    cwd: cwd ?? path.dirname(command),
    env: {
      ...process.env,
      URBANSENSE_DATA_DIR: dataDir,
      API_TOKEN: backend.token,
      MOCK_PROCESSING: "false",
      ENABLE_GOOGLE_STREETVIEW: "true",
      // Pages loaded from file:// send Origin "null".
      CORS_ORIGINS: "null,file://,http://localhost:5173,http://127.0.0.1:5173",
      APP_ENV: "desktop",
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const logPath = path.join(app.getPath("userData"), "sidecar.log");
  const log = fs.createWriteStream(logPath, { flags: "w" });
  sidecar.stdout.pipe(log);
  sidecar.stderr.pipe(log);
  sidecar.on("exit", (code) => {
    sidecar = null;
    if (!quitting) {
      onSidecarStopped(code, logPath);
    }
  });
  await waitForHealth();
}

async function waitForHealth() {
  const deadline = Date.now() + SIDECAR_START_TIMEOUT_MS;
  const url = `http://127.0.0.1:${backend.port}/api/health`;
  while (Date.now() < deadline) {
    if (!sidecar) {
      throw new Error("Mesin analisis berhenti saat dinyalakan.");
    }
    try {
      const response = await fetch(url, { headers: { "X-UrbanSense-Token": backend.token } });
      if (response.ok) {
        return;
      }
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Mesin analisis tidak merespons dalam 3 menit.");
}

async function onSidecarStopped(code, logPath) {
  const { response } = await dialog.showMessageBox({
    type: "error",
    message: "Mesin analisis berhenti. Data Anda aman.",
    detail: `Kode keluar ${code}. Log: ${logPath}`,
    buttons: ["Mulai ulang mesin", "Tutup UrbanSense"],
    defaultId: 0,
  });
  if (response === 1) {
    app.quit();
    return;
  }
  await bootBackend();
}

function stopSidecar() {
  if (sidecar) {
    sidecar.kill();
    sidecar = null;
  }
}

function loadingPage(message) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    :root { color-scheme: light dark; }
    body { margin: 0; height: 100vh; display: grid; place-items: center; font: 14px system-ui, -apple-system, "Segoe UI", sans-serif;
      background: #F3F4F2; color: #1B1E1D; }
    @media (prefers-color-scheme: dark) { body { background: #0F1112; color: #E8EAE8; } }
    p { margin: 0; }
  </style></head><body><p>${message}</p></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: "UrbanSense",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0F1112" : "#F3F4F2",
    // Title bar merges into the app header: macOS keeps its traffic lights, Windows/Linux draw window buttons over it.
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "hidden",
    ...(process.platform === "darwin"
      ? { trafficLightPosition: { x: 14, y: 14 } }
      : {
          titleBarOverlay: nativeTheme.shouldUseDarkColors
            ? { color: "#17191A", symbolColor: "#E8EAE8", height: 44 }
            : { color: "#FFFFFF", symbolColor: "#1B1E1D", height: 44 },
        }),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });
  mainWindow.loadURL(loadingPage("Menyiapkan mesin analisis…"));
}

async function bootBackend() {
  try {
    await startSidecar();
  } catch (error) {
    stopSidecar();
    const { response } = await dialog.showMessageBox({
      type: "error",
      message: "Mesin analisis gagal dinyalakan.",
      detail: `${error.message}\nLog: ${path.join(app.getPath("userData"), "sidecar.log")}`,
      buttons: ["Coba lagi", "Tutup UrbanSense"],
      defaultId: 0,
    });
    if (response === 0) {
      return bootBackend();
    }
    app.quit();
    return;
  }
  const query = { api: `http://127.0.0.1:${backend.port}`, token: backend.token };
  if (process.env.URBANSENSE_DEV_URL) {
    const url = new URL(process.env.URBANSENSE_DEV_URL);
    url.hash = new URLSearchParams(query).toString();
    mainWindow.loadURL(url.toString());
  } else {
    mainWindow.loadFile(path.join(REPO_ROOT, "dist", "index.html"), { hash: new URLSearchParams(query).toString() });
  }
  if (SMOKE_TEST) {
    mainWindow.webContents.once("did-finish-load", runSmokeTest);
  }
}

// `UrbanSense --smoke-test=<out.png>`: used by CI to prove the packaged app can reach its backend from the UI.
const SMOKE_TEST = process.argv.find((arg) => arg.startsWith("--smoke-test"))?.split("=")[1] ?? (process.argv.includes("--smoke-test") ? "smoke.png" : null);

async function runSmokeTest() {
  let exitCode = 1;
  try {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    const result = await mainWindow.webContents.executeJavaScript(`(async () => {
      const desktop = window.urbansenseDesktop;
      if (!desktop) return { ok: false, reason: "preload did not expose urbansenseDesktop" };
      const response = await fetch(desktop.apiUrl + "/api/models", { headers: { "X-UrbanSense-Token": desktop.token } });
      const body = await response.json();
      const segmentation = body.models.find((model) => model.task === "segmentation");
      return { ok: response.ok && Boolean(segmentation && segmentation.installed), status: response.status, models: body.models.length };
    })()`);
    const image = await mainWindow.webContents.capturePage();
    fs.writeFileSync(path.resolve(SMOKE_TEST), image.toPNG());
    console.log(`[smoke-test] ${JSON.stringify(result)}`);
    exitCode = result.ok ? 0 : 1;
  } catch (error) {
    console.error(`[smoke-test] failed: ${error.message}`);
  }
  quitting = true;
  stopSidecar();
  app.exit(exitCode);
}

app.setName("UrbanSense");

// API keys are encrypted with the OS keychain (Keychain / DPAPI / libsecret) and stored as ciphertext in userData.
function secretsFile() {
  return path.join(app.getPath("userData"), "secrets.json");
}

function readSecrets() {
  try {
    return JSON.parse(fs.readFileSync(secretsFile(), "utf8"));
  } catch {
    return {};
  }
}

function registerSecretHandlers() {
  ipcMain.handle("dialog:pick-folder", async () => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"] });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle("secret:get", (_event, name) => {
    const stored = readSecrets()[name];
    if (!stored || !safeStorage.isEncryptionAvailable()) return null;
    try {
      return safeStorage.decryptString(Buffer.from(stored, "base64"));
    } catch {
      return null;
    }
  });
  ipcMain.handle("secret:set", (_event, name, value) => {
    if (!safeStorage.isEncryptionAvailable()) return false;
    const secrets = readSecrets();
    if (value) secrets[name] = safeStorage.encryptString(value).toString("base64");
    else delete secrets[name];
    fs.writeFileSync(secretsFile(), JSON.stringify(secrets), { mode: 0o600 });
    return true;
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerSecretHandlers();
    createWindow();
    bootBackend();
  });

  app.on("before-quit", () => {
    quitting = true;
    stopSidecar();
  });

  app.on("window-all-closed", () => app.quit());
}
