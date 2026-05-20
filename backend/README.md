# UrbanSense Backend

FastAPI backend for UrbanSense 1.0. It exposes PRD-aligned endpoints for sampling, provider import, temporary imagery preview, segmentation, perception, report, export, and cleanup.

## Local Setup

```bash
cd backend
python3.12 -m venv .venv312
source .venv312/bin/activate
pip install -r requirements.txt
pip install -r requirements-zensvi.txt
pip install -r requirements-streetlevel.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

`MOCK_PROCESSING=true` keeps provider and analysis routes deterministic while ZenSVI model dependencies are not installed. Raw imagery belongs in `backend/tmp/urbansense/` and is excluded from source control.

Real segmentation uses `from zensvi.cv import Segmenter` from `libs/ZenSVI-main`. Install the ZenSVI CV stack in a Python version supported by PyTorch, then run:

```bash
python - <<'PY'
import sys
sys.path.insert(0, "../libs/ZenSVI-main/src")
from zensvi.cv import Segmenter
print("Segmenter import ok")
PY
```

If `torch`, `torchvision`, or `transformers` are missing, `/api/analysis/segmentation` returns a clear error instead of mock index values.

## Provider Notes

- Mapillary and KartaView service wrappers are API-compatible with the PRD and ready to connect to ZenSVI downloaders.
- Google Street View uses local `libs/streetlevel` only. It searches panoramas by point, downloads panorama tiles without a Google API key, then creates perspective, 360 flat, or bird-eye outputs in `backend/tmp/urbansense/`.
- Exports return derived CSV/GeoJSON only; raw images are not exported.
