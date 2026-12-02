from __future__ import annotations

import csv
from io import StringIO

import secrets

from fastapi import Depends, FastAPI, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response

from .core.config import Settings, get_settings
from . import progress as progress_registry
from .model_store import ModelStore
from .progress import Progress
from .schemas import AnalysisRequest, ImportFolderRequest, ImportProviderRequest, RadiusRequest
from .services import (
    JobStore,
    create_radius_boundary,
    export_csv_rows,
    export_geojson,
    image_path,
    import_photo_folder,
    import_provider,
    parse_geojson_upload,
    parse_points_csv,
    report,
    run_perception,
    run_segmentation,
    segmentation_image_path,
)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="UrbanSense Backend", version="1.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def require_token(request: Request, call_next):
        # The desktop shell passes a per-launch token so other local web pages cannot call this API.
        token = settings.api_token
        if token and request.url.path.startswith("/api/") and request.method != "OPTIONS":
            supplied = request.headers.get("x-urbansense-token") or request.query_params.get("token") or ""
            if not secrets.compare_digest(supplied, token):
                return JSONResponse({"detail": "Invalid token"}, status_code=401)
        return await call_next(request)

    return app


app = create_app()


def get_store(settings: Settings = Depends(get_settings)) -> JobStore:
    return JobStore(settings)


def get_models(settings: Settings = Depends(get_settings)) -> ModelStore:
    return ModelStore(settings)


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse("http://127.0.0.1:5173/", status_code=307)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "urbansense-backend", "version": "1.0.0"}


@app.post("/api/sampling/radius")
def sampling_radius(request: RadiusRequest, settings: Settings = Depends(get_settings)) -> dict[str, object]:
    return {"boundary_geojson": create_radius_boundary(request, settings)}


@app.post("/api/sampling/upload-csv")
async def sampling_upload_csv(file: UploadFile, settings: Settings = Depends(get_settings)) -> dict[str, object]:
    points = await parse_points_csv(file, settings)
    return {"point_count": len(points["features"]), "points_geojson": points}


@app.post("/api/sampling/upload-geojson")
async def sampling_upload_geojson(file: UploadFile) -> dict[str, object]:
    layer = await parse_geojson_upload(file)
    return {
        "feature_count": len(layer["geojson"]["features"]),
        "layer_type": layer["layer_type"],
        "geojson": layer["geojson"],
    }


@app.post("/api/import/provider")
def import_provider_route(
    request: ImportProviderRequest,
    settings: Settings = Depends(get_settings),
    store: JobStore = Depends(get_store),
) -> dict[str, object]:
    return import_provider(request, settings, store)


@app.post("/api/import/folder")
def import_folder_route(
    request: ImportFolderRequest,
    settings: Settings = Depends(get_settings),
    store: JobStore = Depends(get_store),
) -> dict[str, object]:
    return import_photo_folder(request, settings, store)


@app.get("/api/imagery/preview/{job_id}/{sample_id}")
def imagery_preview(job_id: str, sample_id: str, store: JobStore = Depends(get_store)) -> FileResponse:
    return FileResponse(image_path(job_id, sample_id, store))


@app.get("/api/analysis/segmentation/preview/{job_id}/{sample_id}")
def segmentation_preview(job_id: str, sample_id: str, store: JobStore = Depends(get_store)) -> FileResponse:
    return FileResponse(segmentation_image_path(job_id, sample_id, store))


@app.post("/api/analysis/segmentation")
def analysis_segmentation(
    request: AnalysisRequest,
    store: JobStore = Depends(get_store),
    models: ModelStore = Depends(get_models),
) -> dict[str, object]:
    return run_segmentation(request.job_id, request.input_layer_id, store, models, Progress(request.task_id))


@app.post("/api/analysis/perception")
def analysis_perception(
    request: AnalysisRequest,
    store: JobStore = Depends(get_store),
    models: ModelStore = Depends(get_models),
) -> dict[str, object]:
    return run_perception(request.job_id, request.input_layer_id, store, models, request.dimensions, Progress(request.task_id))


@app.get("/api/report/{job_id}")
def report_route(job_id: str, store: JobStore = Depends(get_store)) -> dict[str, object]:
    return report(job_id, store)


@app.get("/api/export/{job_id}.geojson")
def export_geojson_route(job_id: str, store: JobStore = Depends(get_store)) -> dict[str, object]:
    return export_geojson(job_id, store)


@app.get("/api/export/{job_id}.csv")
def export_csv_route(job_id: str, store: JobStore = Depends(get_store)) -> Response:
    rows = export_csv_rows(job_id, store)
    output = StringIO()
    if rows:
        writer = csv.DictWriter(output, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    return Response(content=output.getvalue(), media_type="text/csv")


@app.delete("/api/jobs/{job_id}")
def delete_job_route(job_id: str, store: JobStore = Depends(get_store)) -> dict[str, str]:
    store.delete(job_id)
    return {"job_id": job_id, "status": "deleted"}


@app.get("/api/models")
def list_models(models: ModelStore = Depends(get_models)) -> dict[str, object]:
    return {"models": models.list()}


@app.post("/api/models/{model_id}/download")
def download_model(model_id: str, models: ModelStore = Depends(get_models)) -> dict[str, str]:
    models.download(model_id)
    return {"id": model_id, "status": "installed"}


@app.delete("/api/models/{model_id}")
def delete_model(model_id: str, models: ModelStore = Depends(get_models)) -> dict[str, str]:
    models.delete(model_id)
    return {"id": model_id, "status": "deleted"}


@app.get("/api/progress/{task_id}")
def task_progress(task_id: str) -> dict[str, object]:
    return progress_registry.get(task_id) or {"message": None, "done": None, "total": None}
