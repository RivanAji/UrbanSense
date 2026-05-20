# Product Requirements Document (PRD)

# UrbanSense 1.0 — AI-Powered WebGIS for Street-Level Urban Sensing

**Document status:** Draft for development implementation  
**Prepared for:** UrbanSense / URBANESHA development workflow  
**Primary implementation target:** Continue from existing repository `RivanAji/UrbanSense-v1.0`  
**Primary development assistant target:** Codex CLI / developer implementation  
**Version:** PRD v1.1  
**Date:** 2026-05-03

**Revision note v1.1:** Clarifies the right-panel Import Data workflow, provider-specific imagery fetching, temporary imagery preview, and dependency of Segmentation/Perception analysis panels on a previously prepared temporary street-view imagery layer.

---

## 1. Executive Summary

UrbanSense 1.0 is a WebGIS-based urban analytics platform that extends the existing UrbanSense frontend prototype into an AI-powered spatial analysis application. The current UrbanSense project should **not be rebuilt from zero**. Development must continue from the existing React/Vite WebGIS prototype, while modifying the architecture to support a dedicated Python backend and Street View Imagery (SVI) analytics engine.

The new version of UrbanSense will retain the existing visual direction and map-first interaction model, but the analytical core will shift from simple OSM building-footprint exploration toward **street-level imagery acquisition, temporary image handling, segmentation-based urban indices, perception analysis, and map-based result visualization**. The system will integrate ZenSVI as the main open-source SVI analysis engine and a separate `streetlevel` Python library for Google Street View / Google street-level imagery support because ZenSVI does not directly provide Google Street View downloading.

The core product concept is:

> **User defines an area or sample points → system fetches street-level imagery temporarily → user runs selected analysis → UrbanSense stores and visualizes derived indicators, not raw imagery.**

This principle is critical:

> **Raw imagery is temporary. Derived analytical results are persistent or exportable.**

---

## 2. Product Vision

UrbanSense 1.0 aims to become an AI-powered WebGIS platform for urban planners, researchers, students, and policy analysts to evaluate street-level urban environments through visual indicators derived from street view imagery.

The application should allow users to:

1. Select or upload spatial sampling locations.
2. Download or fetch street-level imagery from supported providers.
3. View sampled SVI points as temporary spatial layers.
4. Run segmentation and perception analysis using ZenSVI.
5. Display analytical outputs as WebGIS layers, charts, and reports.
6. Export results for further analysis in GIS, statistics, or planning workflows.

UrbanSense should not expose ZenSVI as a raw technical toolbox. Instead, ZenSVI functions should be translated into planning-friendly analytical modules such as **Green View Index**, **Sky View Index**, **Building View Index**, **Road View Index**, and **Urban Perception Score**.

---

## 3. Relationship with Existing UrbanSense-v1.0 Project

### 3.1 Existing Project Direction

The current UrbanSense-v1.0 project is a frontend-heavy WebGIS prototype. It already contains useful design logic and UI foundations such as:

- React/Vite frontend structure.
- Map-first WebGIS interface.
- Radius/catchment interaction.
- Layer-style controls.
- Initial urban morphology concepts such as figure-ground and catchment area.
- Deployment direction toward Vercel.

The new implementation must **reuse and evolve** the existing frontend rather than discarding it.

### 3.2 Required Architectural Evolution

The existing project should evolve from:

```text
Frontend-only WebGIS prototype
```

to:

```text
Frontend WebGIS + Python Backend + SVI Analysis Engine
```

The intended architecture is:

```text
React/Vite WebGIS Frontend
        ↓ REST API
FastAPI Python Backend
        ↓
ZenSVI Engine + streetlevel Google Street View Adapter
        ↓
Temporary Processing Workspace
        ↓
Result Store / Export / WebGIS Layers
```

---

## 4. Product Scope

## 4.1 In Scope for UrbanSense 1.0 MVP

The MVP must include:

1. Existing UrbanSense visual style adapted from the Figma design.
2. Map-first WebGIS layout.
3. Radius-based area selection.
4. Layer management panel.
5. SVI download/fetch workflow.
6. Temporary SVI point layer.
7. Segmentation analysis:
   - Green View Index.
   - Building View Index.
   - Sky View Index.
   - Road View Index.
8. Perception analysis:
   - Safety.
   - Lively.
   - Beautiful.
   - Wealthy.
   - Boring.
   - Depressing.
9. Report panel with summary metrics.
10. Export results to CSV and GeoJSON.
11. Backend API using FastAPI.
12. ZenSVI integration.
13. Google Street View support through the provided `streetlevel` library.
14. Temporary file lifecycle for raw downloaded imagery.

## 4.2 Explicitly Out of Scope for MVP

The following should **not** be implemented in the first MVP unless explicitly requested later:

1. Custom model training.
2. Country-specific model selection, e.g., Singapore model / Indonesia model.
3. VoxCity integration.
4. 3D city simulation.
5. Scenario analysis.
6. Permanent storage of raw street view imagery.
7. Full user account system.
8. Payment/subscription system.
9. Large-scale public batch processing without quotas.
10. Real-time GPU-heavy processing for very large areas.
11. Full OSMnx-based network analysis.
12. Isochrone-based walkshed generation.
13. Full figure-ground redevelopment unless retained as legacy frontend-only feature.

## 4.3 Future Scope

Future development may include:

1. OSMnx road-based sampling.
2. Supabase PostgreSQL/PostGIS persistence.
3. User login and saved projects.
4. Batch pre-computation by grid.
5. VoxCity 3D model integration.
6. Scenario-based urban simulation.
7. Advanced object detection.
8. Depth estimation.
9. Point cloud generation.
10. Fine-tuned local models for Indonesian urban contexts.

---

## 5. Target Users

### 5.1 Primary Users

1. **Urban planners** who need rapid street-level environmental indicators.
2. **Urban researchers** working with SVI, urban morphology, and urban perception.
3. **GIS analysts** who need spatially referenced image-derived indicators.
4. **Students** learning urban informatics and WebGIS.
5. **Government analysts** who need evidence-based spatial diagnostics.

### 5.2 User Capability Assumptions

The target user may understand GIS concepts but should not be expected to understand Python, computer vision, or ZenSVI internals. The UI must therefore translate technical functions into urban analysis language.

---

## 6. Core Product Principles

1. **Map-first interaction**  
   The map is the primary workspace.

2. **Workflow-based UI**  
   The interface should follow: define area → get imagery → analyze → visualize → report/export.

3. **Temporary raw imagery**  
   Raw downloaded images are temporary processing assets and should be automatically deleted after processing or expiry.

4. **Persistent derived results**  
   Analytical outputs such as GVI, Sky View Index, and perception scores may be stored, visualized, or exported.

5. **Avoid exposing raw technical modules**  
   Users should see urban indicators, not low-level AI function names.

6. **Continue from existing project**  
   Do not create a disconnected new product unless necessary. Preserve useful components, layout logic, map behavior, and styling direction.

7. **Incremental backend integration**  
   Start with simple FastAPI endpoints and local temporary processing before adding queues, workers, or persistent cloud storage.

---

## 7. System Architecture

## 7.1 Recommended MVP Architecture

```text
┌──────────────────────────────────────────────┐
│ Frontend                                     │
│ React + Vite + Mapbox/MapLibre/Cesium-ready  │
│ Hosting target: Vercel                       │
│                                              │
│ Responsibilities:                            │
│ - WebGIS UI                                  │
│ - User interaction                           │
│ - Radius and layer controls                  │
│ - API calls                                  │
│ - Result visualization                       │
└───────────────────────┬──────────────────────┘
                        │ REST API
                        ▼
┌──────────────────────────────────────────────┐
│ Backend                                      │
│ FastAPI Python                               │
│ Hosting target: Railway / Render / VPS       │
│                                              │
│ Responsibilities:                            │
│ - Receive analysis requests                  │
│ - Generate processing jobs                   │
│ - Call SVI provider adapters                 │
│ - Call ZenSVI                                │
│ - Manage temporary files                     │
│ - Return GeoJSON/JSON/CSV-ready outputs      │
└───────────────────────┬──────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────┐
│ Processing Engines                            │
│                                              │
│ 1. ZenSVI                                    │
│    - Mapillary download                      │
│    - KartaView download                      │
│    - Metadata analysis                       │
│    - Segmentation                            │
│    - Places365                               │
│    - PlacePulse / Global Streetscapes        │
│                                              │
│ 2. streetlevel library                       │
│    - Google Street View panorama search      │
│    - Google Street View metadata             │
│    - Google Street View panorama download    │
└───────────────────────┬──────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────┐
│ Temporary Workspace                           │
│ Local filesystem or ephemeral volume          │
│                                              │
│ Responsibilities:                            │
│ - Store raw images temporarily               │
│ - Store intermediate segmentation images      │
│ - Store per-job CSV/JSON outputs             │
│ - Auto-clean after TTL or job completion      │
└───────────────────────┬──────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────┐
│ Result Layer                                  │
│ MVP: in-memory response + downloadable files  │
│ Later: Supabase PostgreSQL/PostGIS            │
│                                              │
│ Responsibilities:                            │
│ - Derived indicators                          │
│ - Point GeoJSON                               │
│ - Result CSV                                  │
│ - Report summaries                            │
└──────────────────────────────────────────────┘
```

## 7.2 Future Production Architecture

For public deployment, the system should later evolve to:

```text
Frontend: Vercel
Backend API: Railway / Render / VPS
Worker: Celery/RQ/FastAPI BackgroundTasks
Queue: Redis
Database: Supabase PostgreSQL + PostGIS
Storage: Supabase Storage / S3-compatible storage for temporary files only
```

---

## 8. Technology Stack

## 8.1 Frontend

Recommended stack:

- Existing UrbanSense React project.
- Vite.
- TypeScript if already used.
- Mapbox GL JS or MapLibre GL JS depending on current implementation.
- Plain CSS / CSS modules / existing styling system.
- Do **not** introduce Tailwind unless the current project already uses it or the developer explicitly decides to migrate.
- Figma-derived visual design should be implemented using the existing styling approach.

### Important Frontend Instruction for Codex

The Figma context may export React + Tailwind-like code. Codex must **not blindly paste generated Tailwind code** unless the target project already uses Tailwind. Codex must inspect the existing project stack and convert the design into the existing styling system.

## 8.2 Backend

Recommended stack:

- Python 3.11+.
- FastAPI.
- Uvicorn.
- Pydantic.
- Pandas.
- GeoPandas where spatial file handling is required.
- Shapely / PyProj for geometry handling.
- ZenSVI.
- PyTorch / TorchVision as required by ZenSVI.
- Provided `streetlevel` library for Google Street View support.

## 8.3 Storage

MVP:

- Local temporary directory for backend job files.
- Auto-cleanup after job completion or TTL.
- No permanent image storage.

Future:

- Supabase PostgreSQL/PostGIS for derived results.
- Supabase Storage or S3-compatible storage for optional temporary artifacts.

---

## 9. Repository Structure

The existing UrbanSense repository should be reorganized carefully. Recommended structure:

```text
UrbanSense-v1.0/
├── frontend/                         # Existing React/Vite app moved here if needed
│   ├── src/
│   ├── public/
│   ├── package.json
│   ├── vite.config.ts
│   └── ...
│
├── backend/                          # New FastAPI backend
│   ├── app/
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── routes_health.py
│   │   │   ├── routes_sampling.py
│   │   │   ├── routes_download.py
│   │   │   ├── routes_analysis.py
│   │   │   └── routes_export.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── temp_storage.py
│   │   │   └── cleanup.py
│   │   ├── schemas/
│   │   │   ├── sampling.py
│   │   │   ├── imagery.py
│   │   │   ├── analysis.py
│   │   │   └── results.py
│   │   ├── services/
│   │   │   ├── sampling_service.py
│   │   │   ├── zensvi_service.py
│   │   │   ├── mapillary_service.py
│   │   │   ├── kartaview_service.py
│   │   │   ├── google_streetlevel_service.py
│   │   │   └── result_service.py
│   │   └── workers/
│   │       └── analysis_worker.py
│   ├── requirements.txt
│   ├── pyproject.toml
│   └── README.md
│
├── libs/
│   └── streetlevel/                  # Provided Google street-level library if vendored
│
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   └── API_SPEC.md
│
├── .gitignore
└── README.md
```

If moving the existing frontend into `/frontend` is too disruptive, keep the current structure and add `/backend`. However, for long-term maintainability, separating frontend and backend is recommended.

---

## 10. Figma Design Implementation Requirements

## 10.1 Primary Figma Frame

The visual basis is the UrbanSense Figma design provided by the owner. The design includes:

- Home Frame.
- Radius panel.
- Layers panel.
- Report panel.
- Download panel.
- OSM panel.
- Google Maps panel.
- Mapillary panel.
- KartaView panel.
- Segmentation panel.
- Perception panel.
- Figure Ground panel.
- Catchment Area panel.

## 10.2 Required UI Layout

The frontend should follow the Figma layout:

```text
Top Header
├── UrbanSense logo/title
├── Toolbar icons
├── Processing status bar

Main Area
├── Left panel / collapsible tool panel
├── Central map canvas
└── Right analysis panel
```

## 10.3 Main Toolbar Icons

The main toolbar should include:

1. Radius.
2. Layers.
3. Report.
4. Download.

Each icon opens or activates the corresponding panel.

## 10.4 Right Analysis Panel

The right panel should include:

1. Import Data.
2. Segmentation.
3. Perception.
4. Figure Ground.
5. Catchment Area.

For the MVP, **Segmentation** and **Perception** are the main ZenSVI-related features. Figure Ground and Catchment Area may remain as legacy or secondary features.

## 10.5 Visual Consistency Requirements

- Keep the clean, minimal, white-panel interface.
- Keep the blue accent color `#0080ff`.
- Preserve compact icon-driven controls.
- Use small labels and grouped analysis options as in Figma.
- Ensure map remains the visual focus.
- Avoid cluttering the map with too many default overlays.

---

## 11. Core User Workflows

## 11.1 Workflow A — Radius-Based SVI Sampling

### User Story

As a user, I want to click a location on the map and define a radius so that UrbanSense can collect street-level imagery points around that area.

### Flow

1. User opens UrbanSense.
2. User clicks the Radius icon.
3. Radius panel opens.
4. User selects distance in kilometers, e.g., 0.30–1.20 km.
5. User clicks the map to define center point.
6. Frontend displays a boundary circle.
7. Boundary appears in Layers panel as `Boundary` with status `TEMP`.
8. User selects imagery source from Download / Import Data panel.
9. User clicks `Fetch Imagery` or `Download SVI`.
10. Backend returns point GeoJSON of available imagery.
11. Frontend displays SVI points as `Point Sample Data` with status `TEMP`.

### Acceptance Criteria

- Radius boundary updates when the slider changes.
- Center point updates when user clicks the map.
- Boundary layer appears in Layers panel.
- The boundary can be hidden, shown, or deleted.
- Generated SVI points are displayed on the map.
- SVI point layer is marked as temporary.

## 11.2 Workflow B — CSV-Based SVI Sampling

### User Story

As a user, I want to upload a CSV containing coordinates so that UrbanSense can analyze exactly the locations I provide.

### Input CSV Format

Required columns:

```csv
id,lat,lon
P001,-7.2801,112.7901
P002,-7.2810,112.7910
```

Optional columns:

```csv
heading,source,label,notes
```

### Flow

1. User opens Download or Import Data panel.
2. User selects `Upload CSV`.
3. User uploads CSV.
4. Frontend validates required columns.
5. Backend validates coordinate values.
6. Points appear as `Point Sample Data` layer.
7. User runs selected analysis.

### Acceptance Criteria

- CSV upload rejects files without `lat` and `lon`.
- Invalid coordinates are reported clearly.
- Uploaded points are displayed as point layer.
- Uploaded points can be used directly for ZenSVI analysis.

## 11.3 Workflow C — Import Data / Prepare Temporary Imagery Layer

### User Story

As a user, I want to choose a data provider from the right-side `Import Data` panel and prepare a temporary imagery or spatial layer before running segmentation or perception analysis.

### Design Intent

The `Import Data` panel is the mandatory bridge between spatial sampling and analysis. Segmentation and perception must **not** run directly from a radius boundary alone. They must run from an existing temporary street-level imagery layer generated by one of the supported providers.

The workflow should therefore be:

```text
Boundary / Point sample layer
        ↓
Import Data provider panel
        ↓
Temporary provider layer
        ↓
Temporary imagery preview
        ↓
Segmentation / Perception analysis
```

### Supported Import Data Providers

UrbanSense 1.0 must support or prepare UI hooks for the following provider panels, matching the Figma right-side analysis menus:

1. `OSM`
2. `Google Maps / Google Street View`
3. `Mapillary`
4. `KartaView`

Each provider panel must produce a clearly named layer in the Layers panel.

---

### 11.3.1 OSM Import Panel

#### Purpose

The OSM panel is for importing OpenStreetMap-derived spatial features, not street-view imagery.

#### Supported Data Types

For the MVP, OSM import should support query types:

1. `building`
2. `street`

#### Required Input Layer

OSM query must use a **boundary polygon layer** as its spatial extent. This can come from:

- Radius boundary polygon.
- Uploaded polygon GeoJSON/Shapefile in future.
- Existing boundary layer in the Layers panel.

OSM query must **not** run from a single point layer only.

#### UI Requirements

The OSM panel must include:

- Breadcrumb: `Analysis / OpenStreetMap`
- `Query` dropdown:
  - `building`
  - `street`
- `Layers` dropdown:
  - only polygon/boundary layers are selectable
- `Run` button

#### Backend Behavior

When user clicks `Run`, backend should:

1. Validate selected layer geometry is polygon or multipolygon.
2. Run OSM query within the boundary extent.
3. Return resulting feature layer.
4. Add result to Layers panel.

#### Output Layer Examples

```text
OSM Buildings — RESULT
OSM Streets — RESULT
```

#### Acceptance Criteria

- OSM panel rejects point-only layers.
- OSM panel requires a selected boundary polygon.
- OSM buildings and streets appear as selectable map layers.
- OSM output is not treated as an imagery layer.

---

### 11.3.2 Google Maps / Google Street View Import Panel

#### Purpose

The Google Maps panel is for preparing Google Street View imagery using the provided `streetlevel` library, because ZenSVI does not directly provide Google Street View downloading.

#### Required Input Layer

Google Street View import must read from an existing point sample layer. The sample layer may be created from:

- Radius-based generated points.
- Uploaded CSV points.
- Future road-based sampling.

The Google Street View import panel should not require polygon input directly. If the user only has a radius boundary, the system must first generate or request sample points.

#### UI Requirements

The Google Maps panel must include:

- Breadcrumb: `Analysis / Google Maps`
- `Layers` dropdown:
  - only point sample layers are selectable
- `Transformation` selector:
  - `Perspective View`
  - `360 Degree / Equirectangular`
  - `Fish Eye View`
- `Zoom` selector:
  - values `1`, `2`, `3`, `4`, `5`
- `Run` button

#### Transformation Meaning

- `360 Degree / Equirectangular`: download or assemble full panorama for each sample point.
- `Perspective View`: generate perspective crop from the panorama using heading/FOV parameters.
- `Fish Eye View`: transform panorama into fisheye projection for SVF/Sky View analysis.

Implementation note: Google Street View transformation may need a custom backend adapter because `streetlevel` primarily downloads panorama/metadata; perspective and fisheye transformation should be implemented in UrbanSense backend or bridged into ZenSVI transformation utilities where compatible.

#### Backend Behavior

When user clicks `Run`, backend should:

1. Read selected point sample layer.
2. For each point, use `streetlevel.streetview.find_panorama` or async equivalent.
3. Download panorama temporarily with selected zoom level.
4. Apply requested transformation.
5. Create a temporary street-view imagery layer.
6. Add image metadata and preview URL/path to point properties.

#### Output Layer

```text
Google Street View Imagery — TEMP
```

Each point feature should include:

```json
{
  "sample_id": "P001",
  "provider": "google_streetview",
  "pano_id": "...",
  "lat": -7.2801,
  "lon": 112.7901,
  "capture_date": "YYYY-MM or null",
  "zoom": 3,
  "transform": "perspective | panorama | fisheye",
  "image_path": "temporary server path",
  "preview_url": "temporary preview URL",
  "status": "TEMP"
}
```

#### Acceptance Criteria

- Google Street View import requires a point layer.
- User can select transformation and zoom before running.
- Output is a temporary imagery layer.
- Output layer can be selected by Segmentation and Perception panels.
- If panorama is unavailable at a point, the point is marked as failed instead of stopping the whole job.

---

### 11.3.3 Mapillary Import Panel

#### Purpose

The Mapillary panel is for preparing Mapillary imagery using ZenSVI `MLYDownloader`.

#### Required Input Layer

Mapillary import must read from an existing point sample layer or compatible geometry layer. For the MVP, prioritize point sample layers. Polygon-based Mapillary download may be supported later through backend-generated temporary CSV/shapefile input.

#### UI Requirements

The Mapillary panel must include:

- Breadcrumb: `Analysis / Mapillary`
- `Mapillary API` input field
  - may use backend environment variable by default
  - user-provided key may override session key if allowed
- `Layers` dropdown:
  - point sample layers selectable
- `Transformation` selector:
  - `Perspective View`
  - `360 Degree / Equirectangular`
  - `Fish Eye View`
- `Zoom` selector:
  - values `1`, `2`, `3`, `4`, `5`
- `Run` button

#### Backend Behavior

When user clicks `Run`, backend should:

1. Validate Mapillary API token exists.
2. Read selected point sample layer.
3. Convert points to temporary CSV expected by ZenSVI.
4. Run ZenSVI Mapillary download into job temporary directory.
5. Apply requested transformation if selected.
6. Create temporary Mapillary imagery layer with preview metadata.

#### Output Layer

```text
Mapillary Imagery — TEMP
```

#### Acceptance Criteria

- Mapillary import requires an API token from environment or UI input.
- Mapillary import requires a selected layer.
- Output is a temporary imagery layer usable by segmentation/perception.
- Failed or unavailable points are reported in the layer metadata.

---

### 11.3.4 KartaView Import Panel

#### Purpose

The KartaView panel is for preparing KartaView imagery using ZenSVI `KVDownloader`.

#### Required Input Layer

KartaView import must read from an existing point sample layer or compatible geometry layer. For MVP, prioritize point sample layers.

#### UI Requirements

The KartaView panel must include:

- Breadcrumb: `Analysis / Karta View`
- `Karta View API` input field if needed by selected backend implementation
- `Layers` dropdown:
  - point sample layers selectable
- `Transformation` selector:
  - `Perspective View`
  - `360 Degree / Equirectangular`
  - `Fish Eye View`
- `Zoom` selector:
  - values `1`, `2`, `3`, `4`, `5`
- `Run` button

#### Backend Behavior

When user clicks `Run`, backend should:

1. Read selected point sample layer.
2. Convert points to temporary CSV expected by ZenSVI.
3. Run ZenSVI KartaView download into job temporary directory.
4. Apply requested transformation if selected.
5. Create temporary KartaView imagery layer with preview metadata.

#### Output Layer

```text
KartaView Imagery — TEMP
```

#### Acceptance Criteria

- KartaView import requires a selected point layer.
- Output is a temporary imagery layer.
- Output layer can be selected by Segmentation and Perception panels.

---

## 11.4 Workflow D — Temporary Imagery Preview

### User Story

As a user, I want to inspect the temporary street-view imagery layer before running analysis so that I can confirm the downloaded/fetched imagery is correct.

### Required Precondition

A temporary imagery layer must already exist from one of:

- `Google Street View Imagery — TEMP`
- `Mapillary Imagery — TEMP`
- `KartaView Imagery — TEMP`

### Flow

1. User runs an Import Data provider workflow.
2. The provider output appears in Layers panel as a `TEMP` imagery layer.
3. User toggles the layer on/off.
4. User clicks an SVI point.
5. Popup opens.
6. Popup shows:
   - Provider.
   - Image ID / pano ID.
   - Capture date if available.
   - Transformation type.
   - Zoom level.
   - Thumbnail or temporary image URL.
   - Status: `TEMP`.
7. User can choose:
   - `Run Segmentation for this layer`.
   - `Run Perception for this layer`.
   - `Remove Temporary Layer`.

### Acceptance Criteria

- Popup opens on imagery point click.
- Image preview loads where available.
- If temporary image has expired, UI shows `Preview expired. Fetch again.`
- UI clearly labels raw imagery as temporary.
- Temporary imagery layer is selectable in Segmentation and Perception panels.
- No permanent image persistence is implied in UI.

## 11.5 Workflow E — Segmentation Analysis

### User Story

As a user, I want to run segmentation analysis on a selected temporary street-view imagery layer so that I can obtain urban visual indices.

### Required Precondition

Segmentation analysis requires an existing temporary imagery layer. It must not run directly from a boundary, radius, or raw point sample layer unless imagery has already been fetched and attached.

Allowed input layers:

```text
Google Street View Imagery — TEMP
Mapillary Imagery — TEMP
KartaView Imagery — TEMP
```

### Available Segmentation Outputs

1. Green View Index.
2. Building View Index.
3. Sky View Index.
4. Road View Index.

### UI Requirements

The Segmentation panel must include:

- Breadcrumb: `Analysis / Segmentation`
- `Street Imagery Layers` dropdown:
  - only temporary imagery layers are selectable
- `Run` button

Optional later controls:

- segmentation dataset: `mapillary` or `cityscapes`
- task: `semantic` or `panoptic`
- selected indices checklist

### Flow

1. User prepares imagery from Google Street View, Mapillary, or KartaView.
2. User opens Segmentation panel.
3. User selects a layer from `Street Imagery Layers`.
4. User clicks `Run`.
5. Backend reads the selected temporary imagery layer and job directory.
6. Backend runs ZenSVI segmentation or provider-compatible segmentation pipeline.
7. Backend computes pixel-ratio indicators.
8. Frontend displays result layer.
9. Results appear in Layers panel as `RESULT`.
10. Report panel updates summary metrics.

### Acceptance Criteria

- Segmentation panel only lists imagery layers, not boundary-only or OSM layers.
- User can run segmentation on selected temporary imagery layer.
- Results return per point with coordinates and index values.
- Result layers can be toggled.
- Results can be exported to CSV and GeoJSON.
- Failed image points are reported, not silently ignored.

## 11.6 Workflow F — Perception Analysis

### User Story

As a user, I want to run perception analysis on a selected temporary street-view imagery layer so that I can evaluate subjective street quality indicators.

### Required Precondition

Perception analysis requires an existing temporary imagery layer. It must not run directly from a boundary, radius, OSM layer, or point sample layer without attached imagery.

Allowed input layers:

```text
Google Street View Imagery — TEMP
Mapillary Imagery — TEMP
KartaView Imagery — TEMP
```

### Available Perception Outputs

1. Safety.
2. Lively.
3. Beautiful.
4. Wealthy.
5. Boring.
6. Depressing.

### UI Requirements

The Perception panel must include:

- Breadcrumb: `Analysis / Perception`
- `Street Imagery Layers` dropdown:
  - only temporary imagery layers are selectable
- `Run` button

Optional later controls:

- dimensions checklist
- classifier type: PlacePulse / Global Streetscapes compatible output

### Flow

1. User prepares imagery from Google Street View, Mapillary, or KartaView.
2. User opens Perception panel.
3. User selects a layer from `Street Imagery Layers`.
4. User clicks `Run`.
5. Backend runs ZenSVI PlacePulse / perception classifiers where compatible.
6. Results appear as map layer and report summary.

### Acceptance Criteria

- Perception panel only lists imagery layers.
- User can choose or use default perception dimensions.
- Each analyzed point returns score values.
- The map can visualize selected perception score.
- Report panel summarizes mean, min, max, and count.

## 11.7 Workflow G — Report and Export

### User Story

As a user, I want to view a report and export results after analysis.

### Report Should Include

1. Analysis area.
2. Number of sampled points.
3. Number of successfully processed images.
4. Number of failed images.
5. Mean segmentation indicators.
6. Mean perception indicators.
7. Data source used.
8. Processing timestamp.
9. Export buttons.

### Export Formats

1. CSV.
2. GeoJSON.
3. Optional JSON.

### Acceptance Criteria

- Report updates after analysis.
- CSV export contains all point-level indicators.
- GeoJSON export contains geometry and properties.
- Export does not include raw images by default.

---

## 12. Frontend Feature Requirements

## 12.1 Map Canvas

The map must support:

- Base map display.
- Click-to-select center point.
- Radius boundary display.
- Point sample display.
- Result layer display.
- Layer toggling.
- Point popup preview.
- Color styling by selected variable.

## 12.2 Radius Panel

The Radius panel must include:

- Title: `Radius`.
- Description text based on existing Figma copy, but broadened from pedestrian shed to sampling area.
- Slider for distance from center in kilometers.
- Minimum: 0.30 km.
- Maximum: 1.20 km.
- Default: 0.45 km or current Figma value.
- Live map update.

Recommended text:

> Radius defines the analysis area around a selected center point. UrbanSense uses this area to search for available street-level imagery and generate temporary sample points for analysis.

## 12.3 Layers Panel

The Layers panel must include:

- Add button.
- List of active layers.
- Visibility toggle.
- Delete button.
- Zoom-to-layer action.
- Layer status badge.

Layer status values:

- `TEMP` — temporary session layer.
- `RESULT` — derived analytical layer.
- `EXPORT` — export-ready result.

Default layers after sampling:

```text
Boundary — TEMP
Point Sample Data — TEMP
```

After analysis:

```text
Green View Index — RESULT
Sky View Index — RESULT
Safety Score — RESULT
```

## 12.4 Download / Import Data Panels

The right-side `Import Data` section is not a passive icon group. Each import data icon must open a provider-specific panel based on the Figma components:

1. `OSM`
2. `Google Maps / Google Street View`
3. `Mapillary`
4. `KartaView`

These panels are used to create the required input layers for subsequent analysis.

### Shared Provider Panel Requirements

Each provider panel should include:

- Breadcrumb label, e.g. `Analysis / Mapillary`.
- Required input controls.
- `Layers` dropdown filtered by valid layer type.
- `Run` button.
- Loading/progress state.
- Clear error state.
- Output layer creation in Layers panel.

### Temporary File Notice

Provider panels that fetch imagery must display or imply the following rule:

> Downloaded street-view images are temporary processing files. UrbanSense stores derived analytical results, not raw imagery.

## 12.5 Import Data Provider Requirements

### OSM Provider Panel

Role: import OpenStreetMap-derived vector features.

Supported query types for MVP:

- `building`
- `street`

Required input:

- polygon/boundary layer only

OSM must not run from a point-only layer. OSM output should produce vector result layers such as `OSM Buildings — RESULT` or `OSM Streets — RESULT`. These layers are not valid input for segmentation/perception unless converted into sampling points by a future workflow.

### Google Maps / Google Street View Provider Panel

Role: prepare Google Street View imagery through the backend `streetlevel` adapter.

Required input:

- point sample layer

Controls:

- `Layers` dropdown: point sample layers only.
- `Transformation`:
  - Perspective View
  - 360 Degree / Equirectangular
  - Fish Eye View
- `Zoom`:
  - 1
  - 2
  - 3
  - 4
  - 5
- `Run` button.

Output:

```text
Google Street View Imagery — TEMP
```

### Mapillary Provider Panel

Role: prepare Mapillary imagery through ZenSVI `MLYDownloader`.

Required input:

- point sample layer for MVP

Controls:

- `Mapillary API` input field.
- `Layers` dropdown: point sample layers only.
- `Transformation`:
  - Perspective View
  - 360 Degree / Equirectangular
  - Fish Eye View
- `Zoom`:
  - 1
  - 2
  - 3
  - 4
  - 5
- `Run` button.

Output:

```text
Mapillary Imagery — TEMP
```

### KartaView Provider Panel

Role: prepare KartaView imagery through ZenSVI `KVDownloader`.

Required input:

- point sample layer for MVP

Controls:

- `Karta View API` input field if required by backend implementation.
- `Layers` dropdown: point sample layers only.
- `Transformation`:
  - Perspective View
  - 360 Degree / Equirectangular
  - Fish Eye View
- `Zoom`:
  - 1
  - 2
  - 3
  - 4
  - 5
- `Run` button.

Output:

```text
KartaView Imagery — TEMP
```

## 12.6 Segmentation Panel

The Segmentation panel must be connected to existing temporary street-view imagery layers. It must not accept plain boundary, OSM, or raw point sample layers.

Required control:

- `Street Imagery Layers` dropdown:
  - Google Street View Imagery — TEMP
  - Mapillary Imagery — TEMP
  - KartaView Imagery — TEMP

Default output indices:

- Green View Index.
- Building View Index.
- Sky View Index.
- Road View Index.

Each output should map to backend analysis output and appear as a result layer.

## 12.7 Perception Panel

The Perception panel must be connected to existing temporary street-view imagery layers. It must not accept plain boundary, OSM, or raw point sample layers.

Required control:

- `Street Imagery Layers` dropdown:
  - Google Street View Imagery — TEMP
  - Mapillary Imagery — TEMP
  - KartaView Imagery — TEMP

Default perception outputs:

- Safety.
- Lively.
- Beautiful.
- Wealthy.
- Boring.
- Depressing.

Each output should map to ZenSVI perception classifiers or compatible backend output.

## 12.8 Processing Status Bar

The top status bar should reflect:

- Idle.
- Fetching imagery.
- Preparing temporary files.
- Running segmentation.
- Running perception.
- Completed.
- Failed.

Progress may be approximate for MVP.

---

## 13. Backend Requirements

## 13.1 Backend Responsibilities

The backend must:

1. Accept spatial sampling requests.
2. Fetch imagery metadata and/or images.
3. Create temporary job directories.
4. Run ZenSVI modules.
5. Run Google streetlevel adapter when Google Street View source is selected.
6. Clean up temporary image files.
7. Return JSON / GeoJSON / CSV-compatible results.
8. Report errors clearly.

## 13.2 Environment Variables

Recommended backend `.env` values:

```env
APP_ENV=development
CORS_ORIGINS=http://localhost:5173,http://localhost:3000
TEMP_ROOT=./tmp/urbansense
TEMP_TTL_MINUTES=60
MAX_RADIUS_KM=1.2
MAX_POINTS_PER_JOB=200

MAPILLARY_API_KEY=your_mapillary_key
ENABLE_KARTAVIEW=true
ENABLE_GOOGLE_STREETVIEW=false

DEFAULT_ZENSVI_DEVICE=cpu
DEFAULT_SEGMENTATION_DATASET=mapillary
DEFAULT_SEGMENTATION_TASK=semantic
```

## 13.3 Temporary Directory Structure

Each job should create a unique temporary directory:

```text
tmp/urbansense/
└── job_<uuid>/
    ├── input/
    │   ├── points.csv
    │   └── images/
    ├── output/
    │   ├── segmentation/
    │   ├── perception/
    │   ├── metadata/
    │   ├── result.csv
    │   └── result.geojson
    └── job.json
```

The backend must delete or expire this directory after:

- job completion if configured, or
- TTL expiry, or
- explicit user cleanup request.

---

## 14. Backend API Specification

## 14.1 Health Check

### `GET /api/health`

Response:

```json
{
  "status": "ok",
  "service": "urbansense-backend",
  "version": "1.0.0"
}
```

## 14.2 Create Radius Boundary

### `POST /api/sampling/radius`

Request:

```json
{
  "center": {
    "lat": -7.2801,
    "lon": 112.7901
  },
  "radius_km": 0.45
}
```

Response:

```json
{
  "boundary_geojson": {
    "type": "Feature",
    "geometry": {
      "type": "Polygon",
      "coordinates": []
    },
    "properties": {
      "radius_km": 0.45,
      "status": "TEMP"
    }
  }
}
```

## 14.3 Upload CSV Points

### `POST /api/sampling/upload-csv`

Request:

- Multipart file upload.

Response:

```json
{
  "point_count": 120,
  "points_geojson": {
    "type": "FeatureCollection",
    "features": []
  }
}
```

## 14.4 Import Data / Fetch Provider Layer

### `POST /api/import/provider`

This endpoint prepares provider-specific layers from an existing input layer. It replaces any vague direct imagery fetch logic. The frontend must call this endpoint when user clicks `Run` in OSM, Google Maps, Mapillary, or KartaView provider panels.

Generic request:

```json
{
  "provider": "mapillary",
  "input_layer_id": "layer_point_sample_001",
  "query": null,
  "api_key": "optional_session_key",
  "transform": "perspective",
  "zoom": 3,
  "max_points": 100
}
```

Allowed `provider` values:

```text
osm
mapillary
kartaview
google_streetview
```

Allowed `transform` values for imagery providers:

```text
perspective
panorama
fisheye
```

Allowed `zoom` values:

```text
1
2
3
4
5
```

### OSM Request Example

```json
{
  "provider": "osm",
  "input_layer_id": "layer_boundary_001",
  "query": "building",
  "max_features": 5000
}
```

OSM request validation:

- `input_layer_id` must reference polygon/multipolygon layer.
- `query` must be `building` or `street`.

### Google Street View Request Example

```json
{
  "provider": "google_streetview",
  "input_layer_id": "layer_point_sample_001",
  "transform": "panorama",
  "zoom": 3,
  "max_points": 100
}
```

Google request validation:

- `input_layer_id` must reference point sample layer.
- backend must use `streetlevel` adapter.
- output must be temporary imagery layer.

### Mapillary Request Example

```json
{
  "provider": "mapillary",
  "input_layer_id": "layer_point_sample_001",
  "api_key": "optional_user_mapillary_key",
  "transform": "fisheye",
  "zoom": 3,
  "max_points": 100
}
```

Mapillary request validation:

- `input_layer_id` must reference point sample layer for MVP.
- Mapillary API key must be available from environment or request.
- output must be temporary imagery layer.

### KartaView Request Example

```json
{
  "provider": "kartaview",
  "input_layer_id": "layer_point_sample_001",
  "api_key": "optional_user_kartaview_key",
  "transform": "perspective",
  "zoom": 3,
  "max_points": 100
}
```

KartaView request validation:

- `input_layer_id` must reference point sample layer for MVP.
- output must be temporary imagery layer.

### Imagery Response Example

```json
{
  "job_id": "job_123",
  "provider": "mapillary",
  "status": "imagery_ready",
  "output_layer": {
    "layer_id": "layer_mapillary_imagery_001",
    "name": "Mapillary Imagery",
    "type": "street_imagery",
    "status": "TEMP",
    "ttl_minutes": 60
  },
  "point_count": 85,
  "failed_count": 4,
  "points_geojson": {
    "type": "FeatureCollection",
    "features": [
      {
        "type": "Feature",
        "geometry": {
          "type": "Point",
          "coordinates": [112.7901, -7.2801]
        },
        "properties": {
          "sample_id": "P001",
          "provider": "mapillary",
          "image_id": "abc123",
          "image_path": "tmp/urbansense/job_123/input/images/P001.jpg",
          "preview_url": "/api/imagery/preview/job_123/P001",
          "transform": "fisheye",
          "zoom": 3,
          "status": "TEMP"
        }
      }
    ]
  }
}
```

### Vector Response Example for OSM

```json
{
  "job_id": "job_124",
  "provider": "osm",
  "status": "completed",
  "output_layer": {
    "layer_id": "layer_osm_buildings_001",
    "name": "OSM Buildings",
    "type": "vector",
    "status": "RESULT"
  },
  "feature_count": 1200,
  "geojson": {
    "type": "FeatureCollection",
    "features": []
  }
}
```

### `GET /api/imagery/preview/{job_id}/{sample_id}`

Returns temporary image preview for a point in a temporary imagery layer.

Rules:

- Must return image if temporary file exists and TTL is valid.
- Must return `410 Gone` if preview expired.
- Must not imply permanent image storage.

## 14.5 Run Segmentation

### `POST /api/analysis/segmentation`

Request:

```json
{
  "job_id": "job_123",
  "input_layer_id": "layer_mapillary_imagery_001",
  "indices": ["gvi", "bvi", "svi", "rvi"],
  "dataset": "mapillary",
  "task": "semantic"
}
```

Response:

```json
{
  "job_id": "job_123",
  "status": "completed",
  "result_layer_name": "Segmentation Result",
  "results_geojson": {
    "type": "FeatureCollection",
    "features": [
      {
        "type": "Feature",
        "geometry": {
          "type": "Point",
          "coordinates": [112.7901, -7.2801]
        },
        "properties": {
          "sample_id": "P001",
          "gvi": 0.31,
          "bvi": 0.22,
          "svi": 0.41,
          "rvi": 0.18,
          "status": "RESULT"
        }
      }
    ]
  },
  "summary": {
    "count": 85,
    "mean_gvi": 0.31,
    "mean_bvi": 0.22,
    "mean_svi": 0.41,
    "mean_rvi": 0.18
  }
}
```

## 14.6 Run Perception

### `POST /api/analysis/perception`

Request:

```json
{
  "job_id": "job_123",
  "input_layer_id": "layer_mapillary_imagery_001",
  "dimensions": ["safety", "lively", "beautiful", "wealthy", "boring", "depressing"]
}
```

Response:

```json
{
  "job_id": "job_123",
  "status": "completed",
  "result_layer_name": "Perception Result",
  "results_geojson": {
    "type": "FeatureCollection",
    "features": []
  },
  "summary": {
    "count": 85,
    "mean_safety": 6.7,
    "mean_lively": 5.9,
    "mean_beautiful": 6.1,
    "mean_wealthy": 5.3,
    "mean_boring": 3.2,
    "mean_depressing": 2.8
  }
}
```

## 14.7 Get Report

### `GET /api/report/{job_id}`

Response:

```json
{
  "job_id": "job_123",
  "source": "mapillary",
  "temporary_files": true,
  "point_count": 85,
  "processed_count": 82,
  "failed_count": 3,
  "segmentation_summary": {},
  "perception_summary": {},
  "exports": {
    "csv": "/api/export/job_123.csv",
    "geojson": "/api/export/job_123.geojson"
  }
}
```

## 14.8 Cleanup Job

### `DELETE /api/jobs/{job_id}`

Response:

```json
{
  "job_id": "job_123",
  "status": "deleted"
}
```

---

## 15. ZenSVI Integration Requirements

## 15.1 Supported ZenSVI Functions in MVP

The backend should support these ZenSVI capabilities:

1. Downloading SVI from Mapillary.
2. Downloading SVI from KartaView.
3. Metadata analysis for Mapillary imagery.
4. Semantic segmentation.
5. Places365 scene classification, optional for MVP but useful for report.
6. PlacePulse / perception prediction.
7. Global Streetscapes classifiers, especially quality and platform filters.

## 15.2 ZenSVI Functions Not Exposed in MVP UI

These may be implemented later but should not clutter the MVP UI:

1. Grounding object detection.
2. Depth estimation.
3. Embeddings.
4. Low-level feature extraction.
5. Image transformation.
6. Point cloud generation.

These can remain backend/internal or future advanced features.

## 15.3 Mapping ZenSVI Outputs to UrbanSense Indicators

| UrbanSense UI Indicator | Backend Source | Description |
|---|---|---|
| Green View Index | ZenSVI segmentation | Vegetation pixel ratio |
| Building View Index | ZenSVI segmentation | Building pixel ratio |
| Sky View Index | ZenSVI segmentation | Sky pixel ratio |
| Road View Index | ZenSVI segmentation | Road pixel ratio |
| Safety | ZenSVI perception | Perceived safety score |
| Lively | ZenSVI perception | Perceived liveliness score |
| Beautiful | ZenSVI perception | Perceived beauty score |
| Wealthy | ZenSVI perception | Perceived wealth score |
| Boring | ZenSVI perception | Perceived boringness score |
| Depressing | ZenSVI perception | Perceived depressingness score |

---

## 16. Google Street View / streetlevel Library Requirements

## 16.1 Purpose

ZenSVI does not directly provide Google Street View downloading. UrbanSense will use the provided Python `streetlevel` library as a separate adapter for Google street-level imagery.

## 16.2 Observed Library Capabilities

From the provided `streetlevel.zip`, the library includes modules for:

- `streetlevel.streetview` — Google Street View support.
- `streetlevel.lookaround` — Apple Look Around support.
- `streetlevel.streetside` — Bing Streetside support.
- `streetlevel.kakao`.
- `streetlevel.naver`.
- `streetlevel.mapy`.
- `streetlevel.yandex`.

For UrbanSense MVP, only `streetlevel.streetview` is required.

Key available Google Street View functions include:

- `find_panorama(lat, lon, radius=50, locale="en", search_third_party=False)`.
- `find_panorama_async(...)`.
- `find_panorama_by_id(panoid, download_depth=False, locale="en")`.
- `get_coverage_tile_by_latlon(lat, lon)`.
- `download_panorama(pano, path, zoom=5)`.
- `get_panorama(pano, zoom=5)`.

The `StreetViewPanorama` object includes:

- `id`.
- `lat`.
- `lon`.
- `heading`.
- `pitch`.
- `roll`.
- `depth`.
- `image_sizes`.
- `neighbors`.
- `historical`.
- `date`.
- `country_code`.
- `street_name`.
- `address`.
- `source`.
- `copyright_message`.
- `uploader`.

## 16.3 Google Street View Adapter Design

Create a backend service:

```text
backend/app/services/google_streetlevel_service.py
```

Required functions:

```python
def find_google_pano(lat: float, lon: float, radius_m: int = 50) -> dict:
    """Find nearest Google Street View panorama and return normalized metadata."""


def download_google_pano(pano_id: str, output_dir: str, zoom: int = 3) -> dict:
    """Download panorama temporarily and return local temp path + metadata."""


def fetch_google_points(points: list[dict], radius_m: int = 50) -> list[dict]:
    """Batch-fetch available Google Street View panoramas for input points."""
```

## 16.4 Normalized Provider Output

All providers must normalize to the same structure:

```json
{
  "sample_id": "P001",
  "source": "google_streetview",
  "image_id": "panoid",
  "lat": -7.2801,
  "lon": 112.7901,
  "capture_date": "2024-05",
  "image_path": "tmp/urbansense/job_123/input/images/P001.jpg",
  "image_url": null,
  "provider_metadata": {}
}
```

## 16.5 Legal and Usage Constraint

Google Street View handling must be implemented carefully. The MVP must avoid presenting the system as a bulk Google imagery downloader. Default provider should be Mapillary or KartaView. Google Street View should be optional and configurable through backend settings.

---

## 17. Data Model

## 17.1 Layer Object

```ts
type UrbanSenseLayer = {
  id: string;
  name: string;
  type: "boundary" | "svi_points" | "segmentation_result" | "perception_result" | "report";
  status: "TEMP" | "RESULT" | "EXPORT";
  visible: boolean;
  source?: "mapillary" | "kartaview" | "google_streetview" | "csv" | "osm";
  geojson: GeoJSON.FeatureCollection | GeoJSON.Feature | null;
  createdAt: string;
};
```

## 17.2 SVI Point Feature

```ts
type SviPointProperties = {
  sample_id: string;
  source: "mapillary" | "kartaview" | "google_streetview";
  image_id?: string;
  image_url?: string;
  capture_date?: string;
  heading?: number;
  status: "TEMP";
};
```

## 17.3 Segmentation Result Properties

```ts
type SegmentationResultProperties = {
  sample_id: string;
  gvi?: number;
  bvi?: number;
  svi?: number;
  rvi?: number;
  source: string;
  status: "RESULT";
};
```

## 17.4 Perception Result Properties

```ts
type PerceptionResultProperties = {
  sample_id: string;
  safety?: number;
  lively?: number;
  beautiful?: number;
  wealthy?: number;
  boring?: number;
  depressing?: number;
  source: string;
  status: "RESULT";
};
```

---

## 18. Temporary File Policy

## 18.1 Principle

Raw imagery must be treated as temporary processing data.

## 18.2 Required Behavior

1. Images are downloaded into a job-specific temporary folder.
2. Images are used for ZenSVI analysis.
3. Derived results are extracted.
4. Raw images are deleted after:
   - analysis completion, or
   - TTL expiry, or
   - explicit user cleanup.
5. The UI must indicate temporary status.

## 18.3 Data to Keep

UrbanSense may keep:

- Sample point coordinates.
- Provider image ID.
- Capture date metadata.
- Derived analysis values.
- Exported CSV/GeoJSON.

## 18.4 Data Not Kept by Default

UrbanSense should not keep:

- Raw image files.
- Full panoramas.
- Large segmentation image outputs.
- Point clouds.
- Depth maps.

---

## 19. Performance and Quota Requirements

## 19.1 MVP Limits

Recommended MVP limits:

- Maximum radius: 1.20 km.
- Maximum points per job: 100–200.
- Maximum concurrent jobs: 1 per user session.
- Default device: CPU unless CUDA available.
- Processing should be job-based, not instant real-time.

## 19.2 User Feedback

The UI must show:

- Current processing stage.
- Estimated or approximate progress.
- Number of processed points.
- Number of failed points.
- Completion message.

---

## 20. Error Handling Requirements

The system must handle:

1. No imagery found.
2. API key missing.
3. Provider request failed.
4. Image URL expired.
5. ZenSVI model missing.
6. PyTorch device unavailable.
7. Invalid CSV.
8. Radius too large.
9. Too many sample points.
10. Temporary file cleanup failure.

Error messages should be user-friendly but developer logs should be detailed.

Example user message:

```text
No Mapillary imagery was found inside the selected radius. Try increasing the radius or using CSV input.
```

Example developer log:

```text
Mapillary fetch failed: HTTP 401. Check MAPILLARY_API_KEY.
```

---

## 21. Security and Privacy Requirements

1. API keys must never be exposed in frontend code.
2. Provider keys must be stored as backend environment variables.
3. Uploaded CSV files must be validated.
4. Temporary files must be deleted automatically.
5. Raw images should not be publicly accessible unless intentionally served through a short-lived preview endpoint.
6. CORS must be restricted to allowed frontend origins.
7. File paths must not be exposed directly if avoidable.

---

## 22. Testing Requirements

## 22.1 Frontend Tests

Test:

1. App loads.
2. Map renders.
3. Radius panel opens.
4. Radius slider updates boundary.
5. Layers panel displays boundary and point sample data.
6. Download panel triggers API request.
7. Segmentation result layer renders.
8. Perception result layer renders.
9. Report panel displays summary.
10. Export buttons work.

## 22.2 Backend Tests

Test:

1. Health endpoint.
2. Radius boundary generation.
3. CSV validation.
4. Imagery fetch request validation.
5. Mapillary adapter with mocked response.
6. KartaView adapter with mocked response.
7. Google Street View adapter with mocked `streetlevel` calls.
8. Temporary directory creation.
9. Temporary cleanup.
10. Segmentation service with small sample image.
11. Perception service with small sample image.
12. Export generation.

## 22.3 Integration Tests

Test full flow:

```text
User selects radius → fetch imagery → display points → run segmentation → display result → export CSV
```

---

## 23. Codex CLI Implementation Guidance

## 23.1 Can Codex Implement This?

Yes, Codex CLI can assist with this implementation if the task is split into clear phases and the repository is under version control. Codex should be asked to inspect the existing project before editing and should work in incremental commits.

## 23.2 Required Codex Behavior

Codex must:

1. Inspect the existing UrbanSense-v1.0 codebase first.
2. Identify whether the project uses JavaScript or TypeScript.
3. Identify current styling approach.
4. Avoid blindly pasting Tailwind output from Figma if Tailwind is not installed.
5. Preserve the existing UI where useful.
6. Create backend in a separate folder.
7. Add clear `.env.example` files.
8. Add setup instructions.
9. Add tests where practical.
10. Avoid committing `node_modules`, `dist`, temporary files, or downloaded imagery.

## 23.3 Suggested Codex Task Order

### Phase 1 — Clean Repository

Ask Codex:

```text
Inspect this repository. Clean unnecessary generated files from git tracking if any, verify .gitignore, and summarize the current frontend stack. Do not change UI yet.
```

### Phase 2 — Frontend Layout Alignment

Ask Codex:

```text
Update the existing UrbanSense frontend to match the Figma layout: top toolbar, central map, left layer panel, right analysis panel, and toolbar icons for Radius, Layers, Report, and Download. Use the existing styling system; do not install Tailwind unless already present.
```

### Phase 3 — Layer State System

Ask Codex:

```text
Implement a frontend layer state model supporting TEMP, RESULT, and EXPORT layers. Add Boundary and Point Sample Data as default layer types with visibility and delete controls.
```

### Phase 4 — Backend Skeleton

Ask Codex:

```text
Create a FastAPI backend in /backend with health, sampling, imagery, analysis, report, export, and cleanup route modules. Add CORS and .env.example.
```

### Phase 5 — Radius and CSV Sampling

Ask Codex:

```text
Implement radius boundary generation and CSV upload validation. Return GeoJSON FeatureCollections compatible with the frontend map.
```

### Phase 6 — SVI Provider Adapters

Ask Codex:

```text
Implement provider adapter interfaces for Mapillary, KartaView, and Google Street View. Use ZenSVI for Mapillary/KartaView and the provided streetlevel library for Google Street View. Normalize all provider outputs to a shared SVI point schema.
```

### Phase 7 — ZenSVI Segmentation

Ask Codex:

```text
Implement a ZenSVI segmentation service that accepts a job_id and selected indices, runs segmentation on temporary images, computes GVI, BVI, Sky View Index, and Road View Index, and returns GeoJSON + summary JSON.
```

### Phase 8 — ZenSVI Perception

Ask Codex:

```text
Implement perception analysis using ZenSVI classifiers for safety, lively, beautiful, wealthy, boring, and depressing. Return point-level scores and summary metrics.
```

### Phase 9 — Report and Export

Ask Codex:

```text
Implement report and export endpoints for CSV and GeoJSON. Ensure raw images are not exported by default.
```

### Phase 10 — Temporary File Cleanup

Ask Codex:

```text
Implement TTL-based cleanup for job directories and add a manual cleanup endpoint. Ensure downloaded images are temporary.
```

---

## 24. Acceptance Criteria for MVP Completion

The MVP is complete when:

1. The app runs locally from the existing UrbanSense project.
2. Frontend visually follows the Figma design.
3. User can define a radius on the map.
4. Boundary appears as a layer.
5. User can fetch SVI points from at least one provider.
6. Point Sample Data appears as a temporary layer.
7. User can run segmentation analysis on sample points.
8. User can run perception analysis on sample points.
9. Results appear as map layers.
10. Report panel shows summary values.
11. User can export CSV and GeoJSON.
12. Raw imagery is stored only temporarily.
13. Backend has clear API endpoints.
14. API keys are not exposed to frontend.
15. `.gitignore` excludes node_modules, dist, test results, temp files, and imagery outputs.

---

## 25. Recommended `.gitignore`

```gitignore
# Node
node_modules/
dist/
.vite/

# Tests
coverage/
test-results/
playwright-report/

# Python
__pycache__/
*.pyc
.venv/
venv/
.env

# Temporary UrbanSense jobs
tmp/
backend/tmp/
**/tmp/urbansense/

# Downloaded imagery
*.jpg
*.jpeg
*.png
*.webp
*.tif
*.tiff
*.ply
*.pcd
*.npz

# OS files
.DS_Store
__MACOSX/

# Reports not meant for source control
*.key
*.pdf
```

Important: If the project includes UI image assets that must be committed, place them in a specific allowed folder such as `frontend/public/assets/` and override ignore rules as needed.

---

## 26. Development Milestones

## Milestone 1 — Frontend Refactor and UI Alignment

Deliverables:

- Figma-aligned layout.
- Toolbar panels.
- Layer state model.
- Radius boundary interaction.

## Milestone 2 — Backend Skeleton

Deliverables:

- FastAPI app.
- Health endpoint.
- Sampling endpoints.
- Temporary storage service.
- CORS.

## Milestone 3 — Imagery Fetching

Deliverables:

- Mapillary/KartaView adapter.
- Google Street View adapter using streetlevel.
- Temporary point sample layer.

## Milestone 4 — Segmentation Analysis

Deliverables:

- ZenSVI segmentation service.
- GVI/BVI/Sky/Road indices.
- Result GeoJSON.

## Milestone 5 — Perception Analysis

Deliverables:

- ZenSVI perception service.
- Safety/lively/beautiful/wealthy/boring/depressing outputs.
- Result layer visualization.

## Milestone 6 — Report and Export

Deliverables:

- Report panel.
- CSV export.
- GeoJSON export.
- Cleanup behavior.

---

## 27. Final Implementation Notes

1. UrbanSense should be treated as a WebGIS product, not merely a ZenSVI wrapper.
2. ZenSVI is the backend analysis engine.
3. The frontend should communicate in terms of urban indicators.
4. Raw imagery must remain temporary.
5. Derived metrics should be the main output.
6. The Figma design should guide layout and interaction, but implementation must follow the existing project’s frontend stack.
7. Backend should be modular enough to replace or extend providers later.
8. Google Street View should be optional and separated through `streetlevel` provider adapter.
9. For public deployment, apply quotas and job limits early.
10. Do not attempt to implement all advanced ZenSVI features in MVP.

---

## 28. One-Sentence Product Definition

UrbanSense 1.0 is a map-first AI WebGIS platform that lets users define street-level sampling areas, temporarily fetch imagery from supported providers, run ZenSVI-powered segmentation and perception analysis, and visualize/export derived urban indicators as spatial layers.
