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

## Data Policy

Raw street-view imagery is temporary processing data. Derived indicators and exports are the persistent outputs.
