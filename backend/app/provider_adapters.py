from __future__ import annotations

import json
import math
from pathlib import Path
import shutil
import sys
import csv
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import cv2
from fastapi import HTTPException
import numpy as np

from .progress import NO_PROGRESS, Progress


# Legacy request fields (transform/resolution/fov) map onto ViewSettings via legacy_view().
LEGACY_WIDTH = {"low": 512, "medium": 1024, "high": 2048}
LEGACY_FOV = {"narrow": 60.0, "standard": 90.0, "wide": 110.0}
ASPECT_RATIOS = {"1:1": 1.0, "4:3": 4 / 3, "16:9": 16 / 9, "2:1": 2.0}


def legacy_view(transform: str | None, resolution: str | None, fov: str | None) -> dict[str, Any]:
    width = LEGACY_WIDTH.get(resolution or "low", 512)
    base = {"zoom": 3, "headings": [0.0, 90.0, 180.0, 270.0], "follow_road": False, "pitches": [0.0],
            "include_zenith": False, "fov": LEGACY_FOV.get(fov or "standard", 90.0), "aspect": "1:1", "width": width}
    if transform == "panorama":
        return {**base, "metric": "view_index", "projection": "equirectangular", "aspect": "2:1"}
    if transform == "fisheye":
        return {**base, "metric": "view_factor", "projection": "fisheye"}
    if transform == "left_right":
        return {**base, "metric": "limited_index", "projection": "perspective", "follow_road": True}
    return {**base, "metric": "limited_index", "projection": "perspective"}


def fetch_google_points(
    points: list[dict[str, Any]], output_dir: Path, max_radius_m: int = 50, progress: Progress = NO_PROGRESS, zoom: int = 3
) -> list[dict[str, Any]]:
    ensure_local_libs()
    try:
        from streetlevel import streetview  # type: ignore
    except ImportError as error:
        raise HTTPException(status_code=501, detail="streetlevel library is unavailable") from error

    raw_dir = output_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)

    counter = progress.stage(len(points), f"Searching Street View panoramas for {len(points)} points")

    def fetch_one(point: dict[str, Any]) -> dict[str, Any]:
        result = fetch_panorama(point)
        status = "no panorama" if result.get("status") == "FAILED" else f"pano {result.get('pano_id', '')[:12]} {result.get('capture_date') or ''}"
        counter.step(f"Fetching panorama {counter.done + 1}/{len(points)} · {point['sample_id']} · {status}")
        return result

    def fetch_panorama(point: dict[str, Any]) -> dict[str, Any]:
        pano = None
        used_radius = None
        try:
            for radius in [radius for radius in (10, 25, 50, 100) if radius < max_radius_m] + [max_radius_m]:
                pano = streetview.find_panorama(point["lat"], point["lon"], radius=radius)
                if pano is not None:
                    used_radius = radius
                    break
        except Exception as error:
            return {"sample_id": point["sample_id"], "status": "FAILED", "reason": f"Panorama search failed: {error}"}
        if pano is None:
            return {"sample_id": point["sample_id"], "status": "FAILED", "reason": f"No panorama within {max_radius_m} m"}
        try:
            panorama = streetview.get_panorama(pano, min(zoom, len(pano.image_sizes) - 1) if getattr(pano, "image_sizes", None) else zoom).convert("RGB")
        except Exception as error:
            return {
                "sample_id": point["sample_id"],
                "provider": "google_streetview",
                "lat": point["lat"],
                "lon": point["lon"],
                "status": "FAILED",
                "reason": str(error),
            }
        path = raw_dir / f"{point['sample_id']}.jpg"
        panorama.save(path, format="JPEG", quality=92)
        date = None
        if getattr(pano, "date", None):
            date = f"{pano.date.year:04d}-{pano.date.month:02d}"
        pano_heading = math.degrees(pano.heading) % 360 if getattr(pano, "heading", None) is not None else None
        road_bearing = point.get("properties", {}).get("road_bearing")
        return {
            "sample_id": point["sample_id"],
            "provider": "google_streetview",
            "image_id": pano.id,
            "pano_id": pano.id,
            "lat": pano.lat,
            "lon": pano.lon,
            "capture_date": date,
            "image_path": str(path),
            "source": "streetlevel",
            "used_radius": used_radius,
            "pano_heading": pano_heading,
            "road_bearing": float(road_bearing) if isinstance(road_bearing, (int, float)) else None,
            "status": "TEMP",
        }

    with ThreadPoolExecutor(max_workers=4) as executor:
        results = list(executor.map(fetch_one, points))

    # Nearby sample points often snap to the same panorama; keep the first so it is not analysed twice.
    seen: dict[str, str] = {}
    for result in results:
        pano_id = result.get("pano_id")
        if result.get("status") == "FAILED" or not pano_id:
            continue
        if pano_id in seen:
            Path(result["image_path"]).unlink(missing_ok=True)
            result.update({"status": "FAILED", "reason": f"Same panorama as {seen[pano_id]}"})
        else:
            seen[pano_id] = result["sample_id"]
    return results


def left_right_headings(result: dict[str, Any]) -> list[tuple[str, float, float]]:
    """(side, compass heading, heading relative to the panorama centre) for views perpendicular to the street.

    Uses the OSM road bearing when the point came from a road; otherwise the capture car's direction.
    """
    pano_heading = result.get("pano_heading") or 0.0
    forward = result.get("road_bearing")
    if forward is None:
        forward = pano_heading
    views = []
    for side, offset in (("left", -90.0), ("right", 90.0)):
        compass = (forward + offset) % 360
        views.append((side, compass, (compass - pano_heading) % 360))
    return views


def view_headings(view: dict[str, Any], result: dict[str, Any]) -> list[tuple[str, float]]:
    """(suffix, compass heading) for each horizontal direction. follow_road gives the two sides of the street."""
    if view.get("follow_road"):
        return [(side[0].upper(), compass) for side, compass, _relative in left_right_headings(result)]
    return [(f"h{int(round(heading)) % 360:03d}", float(heading) % 360) for heading in view.get("headings") or [0.0]]


def transform_google_images(
    output_dir: Path,
    view: dict[str, Any],
    delete_raw: bool = True,
    results: list[dict[str, Any]] | None = None,
    progress: Progress = NO_PROGRESS,
) -> dict[str, list[dict[str, Any]]]:
    raw_dir = output_dir / "raw"
    transformed_dir = output_dir / "transformed"
    transformed_dir.mkdir(parents=True, exist_ok=True)
    projection = view.get("projection", "perspective")
    width = int(view.get("width") or 512)
    height = max(32, round(width / ASPECT_RATIOS.get(view.get("aspect") or "1:1", 1.0)))
    fov = float(view.get("fov") or 90.0)
    pitches = [float(pitch) for pitch in view.get("pitches") or [0.0]]
    image_paths = sorted(raw_dir.glob("*.jpg"))
    result_by_sample = {str(result["sample_id"]): result for result in results or [] if result.get("status") != "FAILED"}

    counter = progress.stage(len(image_paths), f"Cutting {len(image_paths)} panoramas ({projection})")

    def transform_one(image_path: Path) -> tuple[str, list[dict[str, Any]]]:
        sample_id, views = transform_panorama(image_path)
        counter.step(f"Cutting {counter.done + 1}/{len(image_paths)} · {image_path.name} → {len(views)} view{'s' if len(views) != 1 else ''}")
        return sample_id, views

    def write(sample_id: str, suffix: str, image: np.ndarray, **meta: Any) -> dict[str, Any]:
        output_path = transformed_dir / f"{sample_id}_{suffix}.jpg"
        cv2.imwrite(str(output_path), image)
        return {"path": str(output_path), "suffix": suffix, **meta}

    def transform_panorama(image_path: Path) -> tuple[str, list[dict[str, Any]]]:
        sample_id = image_path.stem
        panorama = cv2.imread(str(image_path))
        if panorama is None:
            return sample_id, []
        result = result_by_sample.get(sample_id, {})
        pano_heading = result.get("pano_heading") or 0.0
        views: list[dict[str, Any]] = []
        if projection == "equirectangular":
            # Equirectangular panoramas are always 2:1; keep that ratio whatever the chosen width.
            output = cv2.resize(panorama, (width, width // 2), interpolation=cv2.INTER_AREA)
            views.append(write(sample_id, "pano", output, view="panorama", heading=None, pitch=None, fov=360.0))
        elif projection == "fisheye":
            output = equirectangular_to_bird_eye(panorama, output_size=width, hemisphere="upper", north_offset=pano_heading)
            views.append(write(sample_id, "fisheye", output, view="fisheye", heading=None, pitch=90.0, fov=180.0))
        else:
            for suffix, compass in view_headings(view, result):
                relative = (compass - pano_heading) % 360
                for pitch in pitches:
                    output = panorama_to_perspective(panorama, fov=fov, theta=relative, phi=pitch, width=width, height=height)
                    pitch_suffix = "" if len(pitches) == 1 and pitch == 0 else f"_p{int(pitch):+03d}"
                    views.append(write(sample_id, f"{suffix}{pitch_suffix}", output, view="perspective", heading=round(compass, 1), pitch=pitch, fov=fov))
            if view.get("stitch") and len(views) > 1:
                parts = [cv2.imread(item["path"]) for item in views]
                for item in views:
                    Path(item["path"]).unlink(missing_ok=True)
                views = [write(sample_id, "strip", np.hstack(parts), view="projected_panorama", heading=None, pitch=pitches[0], fov=fov * len(parts))]
            if view.get("include_zenith"):
                output = panorama_to_perspective(panorama, fov=fov, theta=0.0, phi=90.0, width=width, height=width)
                views.append(write(sample_id, "up", output, view="perspective", heading=None, pitch=90.0, fov=fov))
        if delete_raw:
            image_path.unlink(missing_ok=True)
        return sample_id, views

    previews: dict[str, list[dict[str, Any]]] = {}
    max_workers = min(4, max(1, len(image_paths)))
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        for sample_id, views in executor.map(transform_one, image_paths):
            if views:
                previews[sample_id] = views
    if delete_raw:
        try:
            raw_dir.rmdir()
        except OSError:
            pass
    return previews


def _rotation_matrix(heading: float, pitch: float, roll: float) -> np.ndarray:
    yaw = np.deg2rad(heading)
    pitch_rad = np.deg2rad(pitch)
    roll_rad = np.deg2rad(roll)
    rot_yaw = np.array([[np.cos(yaw), 0.0, np.sin(yaw)], [0.0, 1.0, 0.0], [-np.sin(yaw), 0.0, np.cos(yaw)]])
    rot_pitch = np.array([[1.0, 0.0, 0.0], [0.0, np.cos(pitch_rad), -np.sin(pitch_rad)], [0.0, np.sin(pitch_rad), np.cos(pitch_rad)]])
    rot_roll = np.array([[np.cos(roll_rad), -np.sin(roll_rad), 0.0], [np.sin(roll_rad), np.cos(roll_rad), 0.0], [0.0, 0.0, 1.0]])
    return rot_yaw @ rot_pitch @ rot_roll


def equirectangular_to_perspective(
    img: np.ndarray,
    hfov: float,
    vfov: float,
    heading: float,
    out_hw: tuple[int, int],
    pitch: float = 0.0,
    roll: float = 0.0,
) -> np.ndarray:
    src_h, src_w = img.shape[:2]
    out_h, out_w = out_hw
    hfov_rad = np.deg2rad(hfov)
    vfov_rad = np.deg2rad(vfov)
    x = np.linspace(-np.tan(hfov_rad / 2), np.tan(hfov_rad / 2), out_w, dtype=np.float32)
    y = np.linspace(np.tan(vfov_rad / 2), -np.tan(vfov_rad / 2), out_h, dtype=np.float32)
    grid_x, grid_y = np.meshgrid(x, y)
    grid_z = np.ones_like(grid_x)
    rays = np.stack((grid_x, grid_y, grid_z), axis=-1)
    rays /= np.linalg.norm(rays, axis=-1, keepdims=True)
    rotated = rays @ _rotation_matrix(heading=heading, pitch=pitch, roll=roll).T
    lon = np.arctan2(rotated[..., 0], rotated[..., 2])
    lat = np.arcsin(np.clip(rotated[..., 1], -1.0, 1.0))
    map_x = ((lon / (2 * np.pi)) + 0.5) * (src_w - 1)
    map_y = (0.5 - (lat / np.pi)) * (src_h - 1)
    return cv2.remap(img, map_x.astype(np.float32), map_y.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def panorama_to_perspective(image: np.ndarray, fov: float, theta: float, phi: float, width: int, height: int) -> np.ndarray:
    # Derive the vertical FOV from the output aspect ratio so non-square outputs are not stretched.
    vfov = float(np.rad2deg(2 * np.arctan(np.tan(np.deg2rad(fov) / 2) * height / width)))
    return equirectangular_to_perspective(
        image,
        hfov=fov,
        vfov=vfov,
        heading=theta,
        # _rotation_matrix tilts down for positive pitch; callers use the Street View convention (+ looks up).
        pitch=-phi,
        out_hw=(height, width),
    )


def fisheye_mask(height: int, width: int) -> np.ndarray:
    grid_y, grid_x = np.ogrid[:height, :width]
    cy, cx = (height - 1) / 2, (width - 1) / 2
    return ((grid_x - cx) / (width / 2)) ** 2 + ((grid_y - cy) / (height / 2)) ** 2 <= 1.0


def equirectangular_to_bird_eye(img: np.ndarray, output_size: int = 1024, hemisphere: str = "lower", north_offset: float = 0.0) -> np.ndarray:
    """Polar (equidistant) projection of one hemisphere. north_offset is the panorama heading, so north ends up at the top."""
    src_h, src_w = img.shape[:2]
    coords = np.linspace(-1.0, 1.0, output_size, dtype=np.float32)
    grid_x, grid_y = np.meshgrid(coords, coords)
    radius = np.sqrt(grid_x**2 + grid_y**2)
    azimuth = np.arctan2(grid_x, -grid_y) - np.deg2rad(north_offset)
    # Looking up, east is on the left (as on a sky chart).
    if hemisphere == "upper":
        azimuth = -np.arctan2(grid_x, -grid_y) - np.deg2rad(north_offset)
    polar = np.clip(radius, 0.0, 1.0) * (np.pi / 2.0)
    lat = (-np.pi / 2.0 + polar) if hemisphere == "lower" else (np.pi / 2.0 - polar)
    azimuth = (azimuth + np.pi) % (2 * np.pi) - np.pi
    map_x = (((azimuth / (2 * np.pi)) + 0.5) * (src_w - 1)).astype(np.float32)
    map_y = ((0.5 - (lat / np.pi)) * (src_h - 1)).astype(np.float32)
    warped = cv2.remap(img, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    mask = (radius <= 1.0).astype(np.uint8)
    return cv2.bitwise_and(warped, warped, mask=mask)


def run_zensvi_download(provider: str, api_key: str | None, input_csv: Path, output_dir: Path) -> None:
    ensure_local_libs()
    try:
        from zensvi.download import KVDownloader, MLYDownloader  # type: ignore
    except Exception as error:
        raise HTTPException(status_code=503, detail=f"Downloader module failed to load ({type(error).__name__}: {error})") from error

    output_dir.mkdir(parents=True, exist_ok=True)
    if provider == "mapillary":
        if not api_key:
            raise HTTPException(status_code=400, detail="Mapillary API key is required")
        MLYDownloader(mly_api_key=api_key).download_svi(str(output_dir), input_csv_file=str(input_csv))
        return
    if provider == "kartaview":
        KVDownloader().download_svi(str(output_dir), input_csv_file=str(input_csv))
        return
    raise HTTPException(status_code=400, detail=f"Unsupported ZenSVI provider: {provider}")


def run_global_streetscape_download(subset: str, output_dir: Path) -> None:
    ensure_local_libs()
    try:
        from zensvi.download import GSDownloader  # type: ignore
    except Exception as error:
        raise HTTPException(status_code=503, detail=f"Global Streetscapes module failed to load ({type(error).__name__}: {error})") from error
    output_dir.mkdir(parents=True, exist_ok=True)
    downloader = GSDownloader()
    match subset:
        case "all_data":
            downloader.download_all_data(local_dir=str(output_dir / "data"))
        case "train":
            downloader.download_train(local_dir=str(output_dir / "manual_labels" / "train"))
        case "test":
            downloader.download_test(local_dir=str(output_dir / "manual_labels" / "test"))
        case "img_tar":
            downloader.download_img_tar(local_dir=str(output_dir / "manual_labels" / "img"))
        case _:
            downloader.download_manual_labels(local_dir=str(output_dir / "manual_labels"))


def collect_analysis_images(source: dict[str, Any], input_dir: Path) -> dict[str, tuple[dict[str, Any], Path]]:
    if input_dir.exists():
        shutil.rmtree(input_dir)
    input_dir.mkdir(parents=True, exist_ok=True)
    images: dict[str, tuple[dict[str, Any], Path]] = {}
    for index, feature in enumerate(source.get("features", [])):
        properties = feature.get("properties", {})
        sample_id = str(properties.get("sample_id") or f"P{index + 1:03d}")
        image_path = properties.get("image_path")
        if not image_path:
            continue
        path = Path(str(image_path))
        if not path.exists() or path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            continue
        copied_path = input_dir / f"{sample_id}{path.suffix.lower()}"
        shutil.copy2(path, copied_path)
        images[sample_id] = (feature, copied_path)
    return images


def run_onnx_segmentation(
    source: dict[str, Any], job_dir: Path, model_dir: Path, progress: Progress = NO_PROGRESS
) -> dict[str, Any]:
    from . import onnx_engine

    image_output_dir = job_dir / "analysis" / "segmentation" / "images"
    image_output_dir.mkdir(parents=True, exist_ok=True)
    images = collect_analysis_images(source, job_dir / "analysis" / "segmentation" / "input")
    if not images:
        raise HTTPException(status_code=400, detail="Segmentation requires street-view imagery with local preview image files")

    progress(f"Loading segmentation model {model_dir.name}", 0, len(images))
    package = onnx_engine.load_package(str(model_dir))
    labels = package.manifest["labels"]
    features = []
    failed_count = 0
    for index, (sample_id, (feature, path)) in enumerate(images.items()):
        progress(f"Segmenting {index + 1}/{len(images)} · {path.name}", index, len(images))
        try:
            label_map, rgb = onnx_engine.segment_image(package, path)
        except Exception:
            failed_count += 1
            continue
        pixels = label_map
        if feature.get("properties", {}).get("view") == "fisheye":
            # View factors count only the sky hemisphere disc, not the black corners (Biljecki et al. 2023).
            pixels = label_map[fisheye_mask(*label_map.shape[:2])]
        grouped = segmentation_indicators(onnx_engine.pixel_ratios(pixels, labels))
        if not grouped:
            failed_count += 1
            continue
        preview_path = image_output_dir / f"{sample_id}_blend.png"
        cv2.imwrite(str(preview_path), onnx_engine.overlay(label_map, rgb))
        features.append({
            **feature,
            "properties": {
                **feature.get("properties", {}),
                **grouped,
                "sample_id": sample_id,
                "segmentation_dataset": package.manifest.get("dataset", "cityscapes"),
                "segmentation_task": "semantic",
                "segmentation_model": package.manifest["id"],
                "segmentation_image_path": str(preview_path),
                "segmentation_preview_url": f"/api/analysis/segmentation/preview/{job_dir.name}/{sample_id}",
                "status": "RESULT",
            },
        })
    if not features:
        raise HTTPException(status_code=502, detail="Segmentation produced no usable pixel ratios")
    return {"type": "FeatureCollection", "features": features, "properties": {"failed_count": failed_count}}


def run_onnx_perception(
    source: dict[str, Any], job_dir: Path, model_dirs: dict[str, Path], progress: Progress = NO_PROGRESS
) -> dict[str, Any]:
    from . import onnx_engine

    images = collect_analysis_images(source, job_dir / "analysis" / "perception" / "input")
    if not images:
        raise HTTPException(status_code=400, detail="Perception requires street-view imagery with local preview image files")

    scores_by_sample: dict[str, dict[str, float]] = {sample_id: {} for sample_id in images}
    # The six Place Pulse models share one input spec, so each image is decoded once and reused.
    progress(f"Loading {len(model_dirs)} perception models", 0, len(images))
    packages = {metric: onnx_engine.load_package(str(model_dir)) for metric, model_dir in model_dirs.items()}
    first = next(iter(packages.values()))
    readable: list[str] = []
    tensors = []
    for index, (sample_id, (_feature, path)) in enumerate(images.items()):
        progress(f"Reading image {index + 1}/{len(images)} · {path.name}", index, len(images))
        try:
            tensors.append(onnx_engine.perception_input(first, path)[0])
            readable.append(sample_id)
        except Exception:
            continue
    if readable:
        stacked = np.stack(tensors)
        total = len(readable) * len(packages)
        for model_index, (metric, package) in enumerate(packages.items()):
            offset = model_index * len(readable)

            def on_batch(start: int, end: int, metric: str = metric, offset: int = offset, model_index: int = model_index) -> None:
                progress(
                    f"{metric.capitalize()} ({model_index + 1}/{len(packages)}) · images {start + 1}–{end} of {len(readable)} · {readable[start]}",
                    offset + end,
                    total,
                )

            for sample_id, score in zip(readable, onnx_engine.perception_scores(package, stacked, on_batch=on_batch)):
                scores_by_sample[sample_id][metric] = round(score, 4)

    features = []
    failed_count = 0
    for sample_id, (feature, _path) in images.items():
        scores = scores_by_sample[sample_id]
        if len(scores) != len(model_dirs):
            failed_count += 1
            continue
        features.append({
            **feature,
            "properties": {
                **feature.get("properties", {}),
                **scores,
                "sample_id": sample_id,
                "perception_model": "placepulse-onnx",
                "perception_studies": ",".join(model_dirs),
                "status": "RESULT",
            },
        })
    if not features:
        raise HTTPException(status_code=502, detail="Perception produced no usable scores")
    return {"type": "FeatureCollection", "features": features, "properties": {"failed_count": failed_count}}


# Cityscapes classes reported per point (train excluded: it is noise for street scenes).
SEGMENTATION_CLASSES = [
    "vegetation", "terrain", "sky", "building", "wall", "fence", "road", "sidewalk", "person", "rider",
    "car", "truck", "bus", "bicycle", "motorcycle", "pole", "traffic light", "traffic sign",
]


def class_key(label: str) -> str:
    return "cls_" + label.replace(" ", "_")


def segmentation_indicators(ratios: dict[str, float]) -> dict[str, float]:
    """Class proportions (piksel kelas / piksel valid) -> cls_* keys plus derived indicators.

    ratios must already be shares of all valid pixels and sum to ~1.
    """
    if not ratios or sum(ratios.values()) <= 0:
        return {}
    p = lambda label: float(ratios.get(label, 0.0))
    out = {class_key(label): round(p(label), 4) for label in SEGMENTATION_CLASSES}
    out["gvi"] = round(p("vegetation"), 4)
    out["svi"] = round(p("sky"), 4)  # Sky View Factor proxy
    out["bvi"] = round(p("building"), 4)
    out["rvi"] = round(p("road"), 4)
    out["enclosure"] = round(sum(p(label) for label in (
        "building", "wall", "fence", "pole", "traffic light", "traffic sign", "vegetation")), 4)
    if p("road") > 0:
        out["walkability"] = round((p("fence") + p("sidewalk")) / p("road"), 4)
    out["entropy"] = round(float(-sum(p(l) * np.log2(p(l)) for l in SEGMENTATION_CLASSES if p(l) > 0)), 4)
    return out


def write_points_csv(points: list[dict[str, Any]], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=["id", "lat", "lon"])
        writer.writeheader()
        for point in points:
            writer.writerow({"id": point["sample_id"], "lat": point["lat"], "lon": point["lon"]})


def image_index(output_dir: Path) -> dict[str, str]:
    images = sorted([
        path
        for path in output_dir.rglob("*")
        if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    ])
    return {path.stem: str(path) for path in images}


def ensure_local_libs() -> None:
    # Use the nearest libs/ folder only; a checkout nested inside another (git worktrees) must not
    # pick up the outer copy. Frozen builds bundle these packages, so nothing is found or needed there.
    current_file = Path(__file__).resolve()
    for root in [*current_file.parents, Path.cwd(), *Path.cwd().parents]:
        libs = root / "libs"
        if (libs / "streetlevel").exists() or (libs / "ZenSVI-main").exists():
            for path in reversed([libs, libs / "ZenSVI-main" / "src"]):
                if path.exists() and str(path) not in sys.path:
                    sys.path.insert(0, str(path))
            return
