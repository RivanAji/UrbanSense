# UrbanSense 1.0

UrbanSense is a map-first WebGIS prototype for street-level urban sensing. The frontend is React/Vite/MapLibre. The backend is FastAPI with PRD-aligned endpoints for temporary SVI provider layers, segmentation/perception analysis, report, export, and cleanup.

## Frontend

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

The frontend defaults to `http://localhost:8000` for API calls. Set `VITE_URBANSENSE_API_URL` to override.

## Desktop app (Windows, macOS, Linux)

The desktop build wraps the same frontend in a Tauri shell written in Rust (`src-tauri/`) and runs the backend as a frozen sidecar (`urbansense-core`) with ONNX models instead of PyTorch. Tauri uses the system webview, so it needs far less memory than a bundled Chromium. The older Electron shell is still in `electron/` and still built by `.github/workflows/desktop.yml`. Plan and decisions: [docs/PRD-UrbanSense-Desktop.md](docs/PRD-UrbanSense-Desktop.md). End-user install guide: [docs/INSTALL.md](docs/INSTALL.md).

```bash
# 1. Export models once (needs torch; see tools/export_models/export.py)
cd tools/export_models && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python "torch==2.6.*" "torchvision==0.21.*" onnxconverter-common "transformers>=4.45,<5" onnx onnxruntime pillow numpy huggingface_hub opencv-python-headless pandas tqdm fastapi pydantic-settings python-multipart
.venv/bin/python export.py            # writes dist-models/
cd ../..

# 2. Freeze the backend
cd backend && uv venv --python 3.12 .venv-core && uv pip install --python .venv-core/bin/python -r requirements-core.txt pyinstaller
.venv-core/bin/pyinstaller --noconfirm urbansense-core.spec
cd ..

# 3. Run, or build an installer for this OS into Installer/
npm run desktop:tauri
npm run installer:mac
```

`.github/workflows/installer.yml` builds the Tauri installers for macOS (Apple Silicon and Intel) and Windows; `.github/workflows/desktop.yml` still builds the Electron ones for all three OSes (manual run, or push a `v*` tag). It downloads the bundled segmentation model from the `models-v1` release, which `tools/export_models/prepare_release_assets.sh` prepares.

## Data Policy

Raw street-view imagery is temporary processing data. Derived indicators and exports are the persistent outputs.
