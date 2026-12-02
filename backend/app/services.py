from __future__ import annotations

import csv
import json
import math
import shutil
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, UploadFile

from . import geofabrik
from .core.config import Settings
from .provider_adapters import (
    fetch_google_points,
    image_index,
    run_global_streetscape_download,
    run_onnx_perception,
    run_onnx_segmentation,
    run_zensvi_download,
    transform_google_images,
    legacy_view,
    write_points_csv,
)
from .progress import NO_PROGRESS, Progress
from .model_store import PERCEPTION_MODEL_IDS, SEGMENTATION_MODEL_ID, ModelStore
from .schemas import ImportFolderRequest, ImportProviderRequest, RadiusRequest


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class JobStore:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.root = settings.temp_root
        self.root.mkdir(parents=True, exist_ok=True)

    def create(self) -> tuple[str, Path]:
        self.delete_expired()
        job_id = f"job_{uuid4().hex[:12]}"
        job_dir = self.root / job_id
        (job_dir / "input" / "images").mkdir(parents=True)
        (job_dir / "output").mkdir(parents=True)
        self.write_job(job_id, {"job_id": job_id, "created_at": now_iso(), "layers": {}, "results": {}})
        return job_id, job_dir

    def dir(self, job_id: str) -> Path:
        if not job_id.startswith("job_") and not job_id.startswith("mock_"):
            raise HTTPException(status_code=400, detail="Invalid job_id")
        return self.root / job_id

    def read_job(self, job_id: str) -> dict[str, Any]:
        path = self.dir(job_id) / "job.json"
        if not path.exists():
            raise HTTPException(status_code=404, detail="Job not found")
        return json.loads(path.read_text())

    def write_job(self, job_id: str, payload: dict[str, Any]) -> None:
        job_dir = self.dir(job_id)
        job_dir.mkdir(parents=True, exist_ok=True)
        (job_dir / "job.json").write_text(json.dumps(payload, indent=2))

    def delete(self, job_id: str) -> None:
        job_dir = self.dir(job_id)
        if job_dir.exists():
            shutil.rmtree(job_dir)

    def delete_expired(self) -> None:
        cutoff = datetime.now(timezone.utc).timestamp() - self.settings.temp_ttl_minutes * 60
        for job_dir in self.root.glob("job_*"):
            try:
                if job_dir.is_dir() and job_dir.stat().st_mtime < cutoff:
                    shutil.rmtree(job_dir)
            except OSError:
                continue


def create_radius_boundary(request: RadiusRequest, settings: Settings) -> dict[str, Any]:
    if request.radius_km > settings.max_radius_km:
        raise HTTPException(status_code=400, detail=f"Radius exceeds {settings.max_radius_km} km")
    coordinates = circle_coordinates(request.center.lat, request.center.lon, request.radius_km)
    return {
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": [coordinates]},
        "properties": {"radius_km": request.radius_km, "status": "TEMP"},
    }


async def parse_points_csv(file: UploadFile, settings: Settings) -> dict[str, Any]:
    content = (await file.read()).decode("utf-8-sig")
    rows = list(csv.DictReader(content.splitlines()))
    if not rows or "id" not in rows[0] or "lat" not in rows[0] or "lon" not in rows[0]:
        raise HTTPException(status_code=400, detail="CSV must include id, lat, and lon columns")
    if len(rows) > settings.max_points_per_job:
        raise HTTPException(status_code=400, detail=f"CSV exceeds {settings.max_points_per_job} points")

    features = []
    for index, row in enumerate(rows):
        try:
            lat = float(row["lat"])
            lon = float(row["lon"])
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail=f"Invalid coordinate at row {index + 2}") from None
        if not -90 <= lat <= 90 or not -180 <= lon <= 180:
            raise HTTPException(status_code=400, detail=f"Coordinate out of range at row {index + 2}")
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {
                "sample_id": row.get("id") or f"P{index + 1:03d}",
                "heading": optional_float(row.get("heading")),
                "source": row.get("source") or "csv",
                "label": row.get("label"),
                "notes": row.get("notes"),
                "status": "TEMP",
            },
        })
    return {"type": "FeatureCollection", "features": features}


async def parse_geojson_upload(file: UploadFile) -> dict[str, Any]:
    try:
        payload = json.loads((await file.read()).decode("utf-8"))
    except json.JSONDecodeError as error:
        raise HTTPException(status_code=400, detail="Invalid GeoJSON") from error

    collection = normalize_geojson(payload)
    geometry_types = {feature.get("geometry", {}).get("type") for feature in collection["features"]}
    if not geometry_types:
        raise HTTPException(status_code=400, detail="GeoJSON contains no features")
    allowed = {"Point", "MultiPoint", "Polygon", "MultiPolygon", "LineString", "MultiLineString"}
    if any(geometry_type not in allowed for geometry_type in geometry_types):
        raise HTTPException(status_code=400, detail="GeoJSON geometry must be point, line, or polygon")
    layer_type = "boundary" if geometry_types <= {"Polygon", "MultiPolygon"} else "point_sample" if geometry_types <= {"Point", "MultiPoint"} else "vector"
    for index, feature in enumerate(collection["features"]):
        validate_coordinates(feature.get("geometry", {}).get("coordinates"), index + 1)
        feature.setdefault("properties", {})
        feature["properties"].setdefault("status", "TEMP")
    return {"layer_type": layer_type, "geojson": collection}


def import_provider(request: ImportProviderRequest, settings: Settings, store: JobStore) -> dict[str, Any]:
    progress = Progress(request.task_id)
    if request.provider == "osm":
        if request.query not in {"building", "street"}:
            raise HTTPException(status_code=400, detail="OSM query must be building or street")
        if not request.input_layer_geojson:
            raise HTTPException(status_code=400, detail="OSM import requires boundary GeoJSON")
        boundary = normalize_geojson(request.input_layer_geojson)
        if not is_polygon_collection(boundary):
            raise HTTPException(status_code=400, detail="OSM import requires polygon boundary layer")
        job_id, _ = store.create()
        max_features = request.max_features or 5000
        osm_source = request.osm_source
        if osm_source == "geofabrik":
            geojson = fetch_geofabrik_features(boundary, request.query, max_features, settings, progress)
        else:
            try:
                geojson = fetch_osm_features(boundary, request.query, max_features, quick=osm_source == "auto", progress=progress)
                osm_source = "overpass"
            except HTTPException:
                if osm_source != "auto":
                    raise
                # Public Overpass servers are often overloaded; the Geofabrik extract always works.
                progress("Overpass servers are busy · switching to Geofabrik extract")
                geojson = fetch_geofabrik_features(boundary, request.query, max_features, settings, progress)
                osm_source = "geofabrik"
        payload = store.read_job(job_id)
        payload["layers"][f"layer_osm_{request.query}"] = geojson
        payload["results"][f"osm_{request.query}"] = geojson
        store.write_job(job_id, payload)
        return {
            "job_id": job_id,
            "provider": "osm",
            "status": "completed",
            "output_layer": {
                "layer_id": f"layer_osm_{request.query}",
                "name": f"OSM {'Buildings' if request.query == 'building' else 'Streets'}",
                "type": "vector",
                "status": "RESULT",
            },
            "feature_count": len(geojson["features"]),
            "osm_source": osm_source,
            "geojson": geojson,
        }

    if request.provider == "global_streetscape":
        job_id, job_dir = store.create()
        output_dir = job_dir / "input" / "global_streetscape"
        try:
            run_global_streetscape_download(request.gs_subset or "manual_labels", output_dir)
        except Exception as error:
            if not settings.mock_processing:
                if isinstance(error, HTTPException):
                    raise
                raise HTTPException(status_code=502, detail=f"Global Streetscapes download failed: {error}") from error
        geojson = {
            "type": "FeatureCollection",
            "features": [{
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [0, 0]},
                "properties": {
                    "source": "global_streetscape",
                    "subset": request.gs_subset or "manual_labels",
                    "local_dir": str(output_dir),
                    "status": "RESULT",
                },
            }],
        }
        payload = store.read_job(job_id)
        payload["results"]["global_streetscape"] = geojson
        store.write_job(job_id, payload)
        return {
            "job_id": job_id,
            "provider": request.provider,
            "status": "completed",
            "output_layer": {
                "layer_id": "layer_global_streetscape",
                "name": "Global Streetscapes",
                "type": "vector",
                "status": "RESULT",
            },
            "feature_count": 1,
            "geojson": geojson,
        }

    if request.max_points and request.max_points > settings.max_points_per_job:
        raise HTTPException(status_code=400, detail=f"max_points exceeds {settings.max_points_per_job}")
    if request.provider == "mapillary" and not (request.api_key or settings.mapillary_api_key or settings.mock_processing):
        raise HTTPException(status_code=400, detail="Mapillary API key is required")
    if request.provider == "google_streetview" and not settings.enable_google_streetview and not settings.mock_processing:
        raise HTTPException(status_code=400, detail="Google Street View is disabled")

    if not request.input_layer_geojson and settings.mock_processing:
        point_collection = {
            "type": "FeatureCollection",
            "features": [
                {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": {"sample_id": f"P{index + 1:03d}"}}
                for index, (lon, lat) in enumerate(sample_points())
            ],
        }
    elif not request.input_layer_geojson:
        raise HTTPException(status_code=400, detail="Street-view import requires point layer GeoJSON")
    else:
        point_collection = normalize_geojson(request.input_layer_geojson)
    points = points_from_geojson(point_collection, request.max_points or settings.max_points_per_job)
    if not points:
        raise HTTPException(status_code=400, detail="Street-view import requires point features")

    job_id, job_dir = store.create()
    output_dir = job_dir / "input" / "images" / request.provider
    try:
        if request.provider == "google_streetview":
            view = request.view.model_dump() if request.view else legacy_view(request.transform, request.resolution, request.fov)
            results = fetch_google_points(points, output_dir, settings.svi_search_radius_m, progress, zoom=view["zoom"])
            previews = transform_google_images(output_dir, view, results=results, progress=progress)
            geojson = imagery_results_to_geojson(
                request.provider,
                results,
                job_id,
                f"{view['width']}px",
                f"{view['fov']:g}",
                view["projection"],
                previews,
                metric=view["metric"],
            )
        else:
            csv_path = job_dir / "input" / "points.csv"
            write_points_csv(points, csv_path)
            progress(f"Downloading {provider_name(request.provider)} for {len(points)} points ")
            run_zensvi_download(request.provider, request.api_key or settings.mapillary_api_key, csv_path, output_dir)
            previews = image_index(output_dir)
            geojson = zensvi_results_to_geojson(
                request.provider,
                points,
                job_id,
                request.resolution or "low",
                request.fov or "standard",
                request.transform or "perspective",
                previews,
            )
    except Exception as error:
        if request.provider == "google_streetview" or not settings.mock_processing:
            if isinstance(error, HTTPException):
                raise
            raise HTTPException(status_code=502, detail=f"{request.provider} import failed: {error}") from error
        geojson = mock_imagery_points_from_points(
            request.provider,
            points,
            request.resolution or "low",
            request.fov or "standard",
            request.transform or "perspective",
        )

    payload = store.read_job(job_id)
    layer_id = f"layer_{request.provider}_imagery"
    payload["layers"][layer_id] = geojson
    store.write_job(job_id, payload)
    return {
        "job_id": job_id,
        "provider": request.provider,
        "status": "imagery_ready",
        "output_layer": {
            "layer_id": layer_id,
            "name": provider_name(request.provider),
            "type": "street_imagery",
            "status": "TEMP",
            "ttl_minutes": settings.temp_ttl_minutes,
        },
        "point_count": len(geojson["features"]),
        "failed_count": len([result for result in results if result.get("status") == "FAILED"]) if request.provider == "google_streetview" else 0,
        "points_geojson": geojson,
    }


PHOTO_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}


def import_photo_folder(request: ImportFolderRequest, settings: Settings, store: JobStore) -> dict[str, Any]:
    """Own street photos without coordinates: copy them into a job so segmentation/perception run as usual."""
    folder = Path(request.path).expanduser()
    if not folder.is_dir():
        raise HTTPException(status_code=400, detail=f"Folder not found: {folder}")
    pattern = "**/*" if request.recursive else "*"
    photos = sorted(path for path in folder.glob(pattern) if path.is_file() and path.suffix.lower() in PHOTO_SUFFIXES and not path.name.startswith("."))
    if not photos:
        raise HTTPException(status_code=400, detail="No .jpg, .png or .webp photos in this folder")
    if len(photos) > settings.max_photos_per_folder:
        raise HTTPException(status_code=400, detail=f"Folder has {len(photos)} photos; the limit is {settings.max_photos_per_folder}")

    job_id, job_dir = store.create()
    image_dir = job_dir / "input" / "images"
    features = []
    for index, photo in enumerate(photos):
        sample_id = f"F{index + 1:04d}"
        copied = image_dir / f"{sample_id}{photo.suffix.lower()}"
        shutil.copy2(photo, copied)
        features.append({
            "type": "Feature",
            "geometry": None,
            "properties": {
                "sample_id": sample_id,
                "provider": "local_folder",
                "file_name": str(photo.relative_to(folder)),
                "preview_url": f"/api/imagery/preview/{job_id}/{sample_id}",
                "image_path": str(copied),
                "status": "TEMP",
            },
        })
    geojson = {"type": "FeatureCollection", "features": features}
    layer_id = "layer_local_folder_imagery"
    payload = store.read_job(job_id)
    payload["layers"][layer_id] = geojson
    store.write_job(job_id, payload)
    return {
        "job_id": job_id,
        "layer_id": layer_id,
        "folder": str(folder),
        "photo_count": len(features),
        "points_geojson": geojson,
    }


def run_segmentation(
    job_id: str, input_layer_id: str, store: JobStore, models: ModelStore, progress: Progress = NO_PROGRESS
) -> dict[str, Any]:
    job = store.read_job(job_id)
    source = job["layers"].get(input_layer_id) or first_imagery_layer(job)
    result = aggregate_view_index(run_onnx_segmentation(source, store.dir(job_id), models.require(SEGMENTATION_MODEL_ID), progress))
    summary = summarize(result, ["gvi", "bvi", "svi", "rvi", "other", "total"])
    failed_count = int(result.get("properties", {}).get("failed_count", 0))
    job["results"]["segmentation"] = result
    store.write_job(job_id, job)
    return {
        "job_id": job_id,
        "status": "completed",
        "result_layer_name": "Segmentation Result",
        "results_geojson": result,
        "summary": {"count": len(result["features"]), "failed_count": failed_count, **summary},
    }


SEGMENTATION_KEYS = ["gvi", "bvi", "svi", "rvi", "other", "total"]


def aggregate_view_index(result: dict[str, Any]) -> dict[str, Any]:
    """Average the views of one point into a single View Index (Li et al. 2015 Eq. 1; Biljecki et al. 2023).

    All views of a point share one size, so the mean of per-view ratios equals total class pixels / total pixels.
    Limited indexes and view factors are left per view.
    """
    groups: dict[str, list[dict[str, Any]]] = {}
    passthrough = []
    for feature in result["features"]:
        properties = feature["properties"]
        if properties.get("metric_type") == "view_index" and (properties.get("view_count") or 1) > 1:
            groups.setdefault(str(properties.get("source_sample_id")), []).append(feature)
        else:
            passthrough.append(feature)
    merged = []
    for source_id, features in groups.items():
        first = features[0]
        properties = {
            key: value for key, value in first["properties"].items()
            if key not in {"heading", "pitch", "view_index"}
        }
        for key in SEGMENTATION_KEYS:
            values = [feature["properties"].get(key) for feature in features if isinstance(feature["properties"].get(key), (int, float))]
            if values:
                properties[key] = round(sum(values) / len(values), 4)
        properties.update({
            "sample_id": source_id,
            "views_used": len(features),
            "view_samples": ",".join(str(feature["properties"]["sample_id"]) for feature in features),
            "segmentation_preview_url": str(first["properties"].get("segmentation_preview_url", "")).rsplit("/", 1)[0] + f"/{source_id}",
        })
        merged.append({**first, "properties": properties})
    return {**result, "features": passthrough + merged}


def run_perception(
    job_id: str,
    input_layer_id: str,
    store: JobStore,
    models: ModelStore,
    dimensions: list[str] | None = None,
    progress: Progress = NO_PROGRESS,
) -> dict[str, Any]:
    job = store.read_job(job_id)
    source = job["layers"].get(input_layer_id) or first_imagery_layer(job)
    keys = [key for key in (dimensions or PERCEPTION_MODEL_IDS) if key in PERCEPTION_MODEL_IDS]
    if not keys:
        raise HTTPException(status_code=400, detail="Choose at least one perception dimension")
    model_dirs = {}
    for key in keys:
        progress(f"Checking model perception-{key}")
        model_dirs[key] = models.require(PERCEPTION_MODEL_IDS[key])
    result = run_onnx_perception(source, store.dir(job_id), model_dirs, progress)
    summary = summarize(result, keys)
    failed_count = int(result.get("properties", {}).get("failed_count", 0))
    job["results"]["perception"] = result
    store.write_job(job_id, job)
    return {
        "job_id": job_id,
        "status": "completed",
        "result_layer_name": "Perception Result",
        "results_geojson": result,
        "summary": {"count": len(result["features"]), "failed_count": failed_count, **summary},
    }


def report(job_id: str, store: JobStore) -> dict[str, Any]:
    job = store.read_job(job_id)
    imagery = first_imagery_layer(job, required=False)
    segmentation = job["results"].get("segmentation")
    perception = job["results"].get("perception")
    return {
        "job_id": job_id,
        "source": imagery["features"][0]["properties"].get("provider") if imagery else None,
        "temporary_files": True,
        "point_count": len(imagery["features"]) if imagery else 0,
        "processed_count": len((segmentation or perception or {"features": []})["features"]),
        "failed_count": 0,
        "segmentation_summary": summarize(segmentation, ["gvi", "bvi", "svi", "rvi", "other", "total"]) if segmentation else {},
        "perception_summary": summarize(perception, ["safety", "lively", "beautiful", "wealthy", "boring", "depressing"]) if perception else {},
        "exports": {"csv": f"/api/export/{job_id}.csv", "geojson": f"/api/export/{job_id}.geojson"},
    }


def export_geojson(job_id: str, store: JobStore) -> dict[str, Any]:
    job = store.read_job(job_id)
    return (
        job["results"].get("segmentation")
        or job["results"].get("perception")
        or job["results"].get("osm_building")
        or job["results"].get("osm_street")
        or job["results"].get("global_streetscape")
        or first_imagery_layer(job)
    )


def image_path(job_id: str, sample_id: str, store: JobStore) -> Path:
    job = store.read_job(job_id)
    for layer in job["layers"].values():
        for feature in layer.get("features", []):
            properties = feature.get("properties", {})
            if str(properties.get("sample_id")) == sample_id and properties.get("image_path"):
                path = Path(properties["image_path"])
                if path.exists() and store.dir(job_id).resolve() in path.resolve().parents:
                    return path
    raise HTTPException(status_code=404, detail="Preview image not found")


def segmentation_image_path(job_id: str, sample_id: str, store: JobStore) -> Path:
    job = store.read_job(job_id)
    segmentation = job["results"].get("segmentation")
    for feature in (segmentation or {}).get("features", []):
        properties = feature.get("properties", {})
        if str(properties.get("sample_id")) == sample_id and properties.get("segmentation_image_path"):
            path = Path(properties["segmentation_image_path"])
            if path.exists() and store.dir(job_id).resolve() in path.resolve().parents:
                return path
    raise HTTPException(status_code=404, detail="Segmentation preview image not found")


def export_csv_rows(job_id: str, store: JobStore) -> list[dict[str, Any]]:
    geojson = export_geojson(job_id, store)
    rows = []
    for feature in geojson["features"]:
        points = flatten_coordinates(feature["geometry"]["coordinates"]) if feature.get("geometry") else []
        lon, lat = points[0] if points else (None, None)
        rows.append({"lon": lon, "lat": lat, **feature.get("properties", {})})
    return rows


def first_imagery_layer(job: dict[str, Any], required: bool = True) -> dict[str, Any] | None:
    for layer in job["layers"].values():
        if layer["features"] and layer["features"][0]["properties"].get("provider"):
            return layer
    if required:
        raise HTTPException(status_code=400, detail="Temporary imagery layer is required")
    return None


def points_from_geojson(collection: dict[str, Any], max_points: int) -> list[dict[str, Any]]:
    points = []
    for index, feature in enumerate(collection["features"]):
        geometry = feature.get("geometry", {})
        if geometry.get("type") != "Point":
            continue
        coordinates = geometry.get("coordinates") or []
        if len(coordinates) < 2:
            continue
        lon = float(coordinates[0])
        lat = float(coordinates[1])
        properties = feature.get("properties", {})
        points.append({
            "sample_id": str(properties.get("sample_id") or properties.get("id") or f"P{index + 1:03d}"),
            "lat": lat,
            "lon": lon,
            "properties": properties,
        })
        if len(points) >= max_points:
            break
    return points


def imagery_results_to_geojson(
    provider: str,
    results: list[dict[str, Any]],
    job_id: str,
    resolution: str,
    fov: str,
    transform: str,
    transformed_previews: dict[str, list[dict[str, Any]]] | None = None,
    metric: str = "limited_index",
) -> dict[str, Any]:
    features = []
    for result in results:
        if result.get("status") == "FAILED":
            continue
        sample_id = str(result["sample_id"])
        views = (transformed_previews or {}).get(sample_id) or [{
            "path": result.get("image_path"),
            "view": transform,
            "heading": None,
            "fov": None,
        }]
        for view_index, view in enumerate(views):
            if len(views) == 1:
                derived_sample_id = sample_id
            elif view.get("suffix"):
                derived_sample_id = f"{sample_id}_{view['suffix']}"
            else:
                derived_sample_id = f"{sample_id}_theta{int(view.get('heading') or 0):03d}"
            features.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [result["lon"], result["lat"]]},
                "properties": {
                    "sample_id": derived_sample_id,
                    "source_sample_id": sample_id,
                    "provider": provider,
                    "image_id": result.get("image_id"),
                    "pano_id": result.get("pano_id"),
                    "capture_date": result.get("capture_date"),
                    "source": result.get("source"),
                    "resolution": resolution,
                    "fov": fov,
                    "fov_degrees": view.get("fov"),
                    "heading": view.get("heading"),
                    "pitch": view.get("pitch"),
                    "metric_type": metric,
                    "view_index": view_index,
                    "view_count": len(views),
                    "transform": transform,
                    "view": view.get("view"),
                    "road_bearing": result.get("road_bearing"),
                    "preview_url": f"/api/imagery/preview/{job_id}/{derived_sample_id}",
                    "image_path": view.get("path"),
                    "status": "TEMP",
                },
            })
    return {"type": "FeatureCollection", "features": features}


def zensvi_results_to_geojson(
    provider: str,
    points: list[dict[str, Any]],
    job_id: str,
    resolution: str,
    fov: str,
    transform: str,
    previews: dict[str, str],
) -> dict[str, Any]:
    features = []
    preview_values = list(previews.values())
    for index, point in enumerate(points):
        sample_id = point["sample_id"]
        image_path = previews.get(sample_id) or (preview_values[index] if index < len(preview_values) else None)
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [point["lon"], point["lat"]]},
            "properties": {
                **point.get("properties", {}),
                "sample_id": sample_id,
                "provider": provider,
                "image_id": Path(image_path).stem if image_path else None,
                "resolution": resolution,
                "fov": fov,
                "transform": transform,
                "preview_url": f"/api/imagery/preview/{job_id}/{sample_id}" if image_path else None,
                "image_path": image_path,
                "status": "TEMP",
            },
        })
    return {"type": "FeatureCollection", "features": features}


def circle_coordinates(lat: float, lon: float, radius_km: float, steps: int = 96) -> list[list[float]]:
    earth_radius_km = 6371.0088
    lat_rad = math.radians(lat)
    lon_rad = math.radians(lon)
    distance = radius_km / earth_radius_km
    coordinates = []
    for index in range(steps + 1):
        bearing = 2 * math.pi * index / steps
        point_lat = math.asin(
            math.sin(lat_rad) * math.cos(distance)
            + math.cos(lat_rad) * math.sin(distance) * math.cos(bearing)
        )
        point_lon = lon_rad + math.atan2(
            math.sin(bearing) * math.sin(distance) * math.cos(lat_rad),
            math.cos(distance) - math.sin(lat_rad) * math.sin(point_lat),
        )
        coordinates.append([math.degrees(point_lon), math.degrees(point_lat)])
    return coordinates


def normalize_geojson(payload: dict[str, Any]) -> dict[str, Any]:
    if payload.get("type") == "FeatureCollection":
        features = payload.get("features", [])
    elif payload.get("type") == "Feature":
        features = [payload]
    elif payload.get("type") in {"Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"}:
        features = [{"type": "Feature", "geometry": payload, "properties": {}}]
    else:
        raise HTTPException(status_code=400, detail="Invalid GeoJSON type")
    if not isinstance(features, list) or not features:
        raise HTTPException(status_code=400, detail="GeoJSON contains no features")
    return {"type": "FeatureCollection", "features": features}


def validate_coordinates(coordinates: Any, feature_index: int) -> None:
    flat = flatten_coordinates(coordinates)
    if not flat:
        raise HTTPException(status_code=400, detail=f"Feature {feature_index} has no coordinates")
    for lon, lat in flat:
        if not -180 <= lon <= 180 or not -90 <= lat <= 90:
            raise HTTPException(status_code=400, detail=f"Feature {feature_index} has coordinate out of range")


def flatten_coordinates(coordinates: Any) -> list[tuple[float, float]]:
    if not isinstance(coordinates, list):
        return []
    if len(coordinates) >= 2 and all(isinstance(value, (int, float)) for value in coordinates[:2]):
        return [(float(coordinates[0]), float(coordinates[1]))]
    values: list[tuple[float, float]] = []
    for item in coordinates:
        values.extend(flatten_coordinates(item))
    return values


def is_polygon_collection(collection: dict[str, Any]) -> bool:
    return all(
        feature.get("geometry", {}).get("type") in {"Polygon", "MultiPolygon"}
        for feature in collection["features"]
    )


def bounds_for(collection: dict[str, Any]) -> tuple[float, float, float, float]:
    points: list[tuple[float, float]] = []
    for feature in collection["features"]:
        points.extend(flatten_coordinates(feature.get("geometry", {}).get("coordinates")))
    if not points:
        raise HTTPException(status_code=400, detail="Boundary has no coordinates")
    lons = [point[0] for point in points]
    lats = [point[1] for point in points]
    return min(lats), min(lons), max(lats), max(lons)


def fetch_osm_features(
    boundary: dict[str, Any], query: str, max_features: int, quick: bool = False, progress: Progress = NO_PROGRESS
) -> dict[str, Any]:
    south, west, north, east = bounds_for(boundary)
    selector = 'way["building"]' if query == "building" else 'way["highway"]'
    overpass_query = f"""
    [out:json][timeout:90];
    (
      {selector}({south},{west},{north},{east});
    );
    out body;
    >;
    out skel qt;
    """
    data = post_overpass(overpass_query, quick=quick, progress=progress)
    progress(f"Converting {len(data.get('elements', []))} OSM elements")
    geojson = overpass_to_geojson(data, query)
    filtered = filter_features_to_boundary(geojson, boundary)
    return {"type": "FeatureCollection", "features": filtered["features"][:max_features]}


OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]


def fetch_geofabrik_features(
    boundary: dict[str, Any], query: str, max_features: int, settings: Settings, progress: Progress = NO_PROGRESS
) -> dict[str, Any]:
    bounds = bounds_for(boundary)
    progress("Finding the Geofabrik region for this area")
    region = geofabrik.find_region(geofabrik.load_index(settings.data_root), bounds)
    pbf_path = geofabrik.region_file(settings.data_root, region, progress)
    key = "_".join(f"{value:.5f}" for value in bounds)
    cache_path = geofabrik.cache_dir(settings.data_root) / f"{region['id']}_{query}_{key}_{int(pbf_path.stat().st_mtime)}.geojson"
    if cache_path.exists():
        geojson = json.loads(cache_path.read_text())
    else:
        geojson = geofabrik.extract_ways(pbf_path, bounds, query, settings.data_root, progress)
        cache_path.write_text(json.dumps(geojson))
    filtered = filter_features_to_boundary(geojson, boundary)
    return {"type": "FeatureCollection", "features": filtered["features"][:max_features], "properties": {"geofabrik_region": region["id"]}}


def post_overpass(query: str, quick: bool = False, progress: Progress = NO_PROGRESS) -> dict[str, Any]:
    # Public Overpass servers are often overloaded (502/504/429); try the next mirror instead of failing.
    encoded = urllib.parse.urlencode({"data": query}).encode("utf-8")
    errors = []
    # quick: used by the "auto" source, which falls back to Geofabrik rather than waiting on slow servers.
    endpoints = OVERPASS_ENDPOINTS[:2] if quick else [*OVERPASS_ENDPOINTS, OVERPASS_ENDPOINTS[0]]
    timeout = 30 if quick else 100
    for attempt, endpoint in enumerate(endpoints):
        if attempt == len(OVERPASS_ENDPOINTS):
            time.sleep(5)
        progress(f"Querying OSM Overpass · {urllib.parse.urlparse(endpoint).netloc} (server {attempt + 1}/{len(endpoints)})")
        request = urllib.request.Request(
            endpoint,
            data=encoded,
            headers={
                "Accept": "application/json",
                "Content-Type": "application/x-www-form-urlencoded",
                "User-Agent": "UrbanSense/1.0 (local urban analytics tool)",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as error:
            errors.append(f"{urllib.parse.urlparse(endpoint).netloc}: {error}")
    raise HTTPException(
        status_code=502,
        detail="All OSM Overpass servers failed. Try again in a minute or use the Geofabrik source. " + "; ".join(errors),
    )


def overpass_to_geojson(data: dict[str, Any], query: str) -> dict[str, Any]:
    nodes: dict[int, tuple[float, float]] = {}
    features: list[dict[str, Any]] = []
    for element in data.get("elements", []):
        if element.get("type") == "node" and "lon" in element and "lat" in element:
            nodes[int(element["id"])] = (float(element["lon"]), float(element["lat"]))
    for element in data.get("elements", []):
        if element.get("type") != "way" or not element.get("nodes"):
            continue
        coordinates = [nodes[node_id] for node_id in element["nodes"] if node_id in nodes]
        if len(coordinates) < 2:
            continue
        tags = element.get("tags", {})
        properties = {"id": f"osm-way-{element['id']}", "source": "osm", "query": query, "status": "RESULT", **tags}
        if query == "building" and len(coordinates) >= 4:
            if coordinates[0] != coordinates[-1]:
                coordinates.append(coordinates[0])
            features.append({
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [[list(point) for point in coordinates]]},
                "properties": properties,
            })
        elif query == "street":
            features.append({
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": [list(point) for point in coordinates]},
                "properties": properties,
            })
    return {"type": "FeatureCollection", "features": features}


def filter_features_to_boundary(geojson: dict[str, Any], boundary: dict[str, Any]) -> dict[str, Any]:
    boundary_rings = [
        ring
        for feature in boundary["features"]
        for ring in polygon_rings(feature.get("geometry", {}))
    ]
    if not boundary_rings:
        return geojson
    features = [
        feature
        for feature in geojson["features"]
        if feature_intersects_rings(feature, boundary_rings)
    ]
    return {"type": "FeatureCollection", "features": features}


def polygon_rings(geometry: dict[str, Any]) -> list[list[list[float]]]:
    coordinates = geometry.get("coordinates") or []
    if geometry.get("type") == "Polygon":
        return coordinates[:1]
    if geometry.get("type") == "MultiPolygon":
        return [polygon[0] for polygon in coordinates if polygon]
    return []


def feature_intersects_rings(feature: dict[str, Any], boundary_rings: list[list[list[float]]]) -> bool:
    points = flatten_coordinates(feature.get("geometry", {}).get("coordinates"))
    return any(
        point_in_ring_or_on_edge(point, ring)
        for point in points
        for ring in boundary_rings
    )


def point_in_ring_or_on_edge(point: tuple[float, float], ring: list[list[float]]) -> bool:
    lon, lat = point
    inside = False
    previous = ring[-1]
    for current in ring:
        lon1, lat1 = previous
        lon2, lat2 = current
        if point_on_segment(lon, lat, lon1, lat1, lon2, lat2):
            return True
        crosses = (lat1 > lat) != (lat2 > lat)
        if crosses:
            x_at_lat = (lon2 - lon1) * (lat - lat1) / (lat2 - lat1) + lon1
            if lon <= x_at_lat:
                inside = not inside
        previous = current
    return inside


def point_on_segment(lon: float, lat: float, lon1: float, lat1: float, lon2: float, lat2: float) -> bool:
    cross = (lat - lat1) * (lon2 - lon1) - (lon - lon1) * (lat2 - lat1)
    if abs(cross) > 1e-10:
        return False
    return (
        min(lon1, lon2) - 1e-10 <= lon <= max(lon1, lon2) + 1e-10
        and min(lat1, lat2) - 1e-10 <= lat <= max(lat1, lat2) + 1e-10
    )


def sample_points() -> list[tuple[float, float]]:
    return [
        (106.8456, -6.2088),
        (106.8467, -6.2079),
        (106.8472, -6.2092),
        (106.8444, -6.2095),
        (106.8439, -6.2077),
        (106.8461, -6.2101),
    ]


def mock_imagery_points(provider: str, resolution: str, fov: str, transform: str) -> dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": {
                    "sample_id": f"P{index + 1:03d}",
                    "provider": provider,
                    "image_id": f"{provider}_{index + 1}",
                    "pano_id": f"{provider}_{index + 1}",
                    "capture_date": "2026-05",
                    "resolution": resolution,
                    "fov": fov,
                    "transform": transform,
                    "preview_url": None,
                    "status": "TEMP",
                },
            }
            for index, (lon, lat) in enumerate(sample_points())
        ],
    }


def mock_imagery_points_from_points(provider: str, points: list[dict[str, Any]], resolution: str, fov: str, transform: str) -> dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [point["lon"], point["lat"]]},
                "properties": {
                    **point.get("properties", {}),
                    "sample_id": point["sample_id"],
                    "provider": provider,
                    "image_id": f"{provider}_{index + 1}",
                    "pano_id": f"{provider}_{index + 1}",
                    "capture_date": "mock",
                    "resolution": resolution,
                    "fov": fov,
                    "transform": transform,
                    "preview_url": None,
                    "status": "TEMP",
                },
            }
            for index, point in enumerate(points)
        ],
    }


def mock_osm_features(query: str) -> dict[str, Any]:
    if query == "street":
        features = [
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": sample_points()[:4]},
                "properties": {"source": "osm", "query": "street", "status": "RESULT"},
            }
        ]
    else:
        features = []
        for index, (lon, lat) in enumerate(sample_points()[:4]):
            delta = 0.00025
            features.append({
                "type": "Feature",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[
                        [lon - delta, lat - delta],
                        [lon + delta, lat - delta],
                        [lon + delta, lat + delta],
                        [lon - delta, lat + delta],
                        [lon - delta, lat - delta],
                    ]],
                },
                "properties": {"id": f"osm-building-{index + 1}", "source": "osm", "status": "RESULT"},
            })
    return {"type": "FeatureCollection", "features": features}


def summarize(geojson: dict[str, Any] | None, keys: list[str]) -> dict[str, float]:
    if not geojson:
        return {}
    summary = {}
    for key in keys:
        values = [
            feature.get("properties", {}).get(key)
            for feature in geojson["features"]
            if isinstance(feature.get("properties", {}).get(key), (int, float))
        ]
        if values:
            summary[f"mean_{key}"] = round(sum(values) / len(values), 3)
    return summary


def provider_name(provider: str) -> str:
    return {
        "mapillary": "Mapillary Imagery",
        "kartaview": "KartaView Imagery",
        "google_streetview": "Google Street View Imagery",
    }.get(provider, provider)


def optional_float(value: str | None) -> float | None:
    if value in (None, ""):
        return None
    try:
        return float(value)
    except ValueError:
        return None
