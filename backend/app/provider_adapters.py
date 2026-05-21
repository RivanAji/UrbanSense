from __future__ import annotations

import json
from pathlib import Path
import shutil
import sys
import csv
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import cv2
from fastapi import HTTPException
import numpy as np


RESOLUTION_OPTIONS: dict[str, tuple[int, int]] = {
    "low": (512, 216),
    "medium": (1024, 512),
    "high": (2048, 1024),
}
FOV_OPTIONS = {
    "narrow": 60,
    "standard": 90,
    "wide": 110,
}
PERSPECTIVE_THETA_LIST = [0, 90, 180, 270]
_STREETLEVEL_FETCH_LEVEL = 3


def fetch_google_points(points: list[dict[str, Any]], output_dir: Path) -> list[dict[str, Any]]:
    ensure_local_libs()
    try:
        from streetlevel import streetview  # type: ignore
    except ImportError as error:
        raise HTTPException(status_code=501, detail="streetlevel library is unavailable") from error

    raw_dir = output_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    results = []
    for index, point in enumerate(points):
        pano = None
        used_radius = None
        for radius in [0, 50, 100, 200, 500, 1000]:
            pano = streetview.find_panorama(point["lat"], point["lon"], radius=radius)
            if pano is not None:
                used_radius = radius
                break
        if pano is None:
            results.append({"sample_id": point["sample_id"], "status": "FAILED", "reason": "No panorama found"})
            continue
        errors: list[str] = []
        try:
            panorama = streetview.get_panorama(pano, _STREETLEVEL_FETCH_LEVEL).convert("RGB")
        except Exception as error:
            errors.append(str(error))
            results.append({
                "sample_id": point["sample_id"],
                "provider": "google_streetview",
                "lat": point["lat"],
                "lon": point["lon"],
                "status": "FAILED",
                "reason": "; ".join(errors),
            })
            continue
        path = raw_dir / f"{point['sample_id']}.jpg"
        panorama.save(path, format="JPEG", quality=92)
        date = None
        if getattr(pano, "date", None):
            date = f"{pano.date.year:04d}-{pano.date.month:02d}"
        results.append({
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
            "status": "TEMP",
        })
    return results


def transform_google_images(
    output_dir: Path,
    transform: str,
    resolution: str = "low",
    fov: str = "standard",
    delete_raw: bool = True,
) -> dict[str, list[dict[str, Any]]]:
    raw_dir = output_dir / "raw"
    transformed_dir = output_dir / "transformed"
    transformed_dir.mkdir(parents=True, exist_ok=True)
    width, height = RESOLUTION_OPTIONS.get(resolution or "low", RESOLUTION_OPTIONS["low"])
    fov_degrees = FOV_OPTIONS.get(fov or "standard", FOV_OPTIONS["standard"])
    image_paths = sorted(raw_dir.glob("*.jpg"))

    def transform_one(image_path: Path) -> tuple[str, list[dict[str, Any]]]:
        sample_id = image_path.stem
        panorama = cv2.imread(str(image_path))
        if panorama is None:
            return sample_id, []
        views: list[dict[str, Any]] = []
        if transform == "panorama":
            output = cv2.resize(panorama, (width, height), interpolation=cv2.INTER_AREA)
            output_path = transformed_dir / f"{sample_id}_panorama.jpg"
            cv2.imwrite(str(output_path), output)
            views.append({"path": str(output_path), "view": "panorama", "heading": None, "fov": None})
        elif transform == "fisheye":
            output_size = max(height, width // 2)
            output = equirectangular_to_bird_eye(panorama, output_size=output_size, hemisphere="upper")
            output_path = transformed_dir / f"{sample_id}_fisheye.jpg"
            cv2.imwrite(str(output_path), output)
            views.append({"path": str(output_path), "view": "fisheye", "heading": None, "fov": fov_degrees})
        else:
            for theta in PERSPECTIVE_THETA_LIST:
                output = panorama_to_perspective(panorama, fov=fov_degrees, theta=theta, phi=0, width=width, height=height)
                output_path = transformed_dir / f"{sample_id}_theta{theta:03d}.jpg"
                cv2.imwrite(str(output_path), output)
                views.append({"path": str(output_path), "view": "perspective", "heading": theta, "fov": fov_degrees})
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
    return equirectangular_to_perspective(
        image,
        hfov=fov,
        vfov=fov,
        heading=theta,
        pitch=phi,
        out_hw=(height, width),
    )


def equirectangular_to_bird_eye(img: np.ndarray, output_size: int = 1024, hemisphere: str = "lower") -> np.ndarray:
    src_h, src_w = img.shape[:2]
    coords = np.linspace(-1.0, 1.0, output_size, dtype=np.float32)
    grid_x, grid_y = np.meshgrid(coords, coords)
    radius = np.sqrt(grid_x**2 + grid_y**2)
    azimuth = np.arctan2(grid_x, -grid_y)
    polar = np.clip(radius, 0.0, 1.0) * (np.pi / 2.0)
    lat = (-np.pi / 2.0 + polar) if hemisphere == "lower" else (np.pi / 2.0 - polar)
    map_x = (((azimuth / (2 * np.pi)) + 0.5) * (src_w - 1)).astype(np.float32)
    map_y = ((0.5 - (lat / np.pi)) * (src_h - 1)).astype(np.float32)
    warped = cv2.remap(img, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    mask = (radius <= 1.0).astype(np.uint8)
    return cv2.bitwise_and(warped, warped, mask=mask)


def run_zensvi_download(provider: str, api_key: str | None, input_csv: Path, output_dir: Path) -> None:
    ensure_local_libs()
    try:
        from zensvi.download import KVDownloader, MLYDownloader  # type: ignore
    except ImportError as error:
        raise HTTPException(status_code=501, detail="ZenSVI is unavailable") from error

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
    except ImportError as error:
        raise HTTPException(status_code=501, detail="ZenSVI Global Streetscapes downloader is unavailable") from error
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


def run_zensvi_segmentation(source: dict[str, Any], job_dir: Path) -> dict[str, Any]:
    ensure_local_libs()
    try:
        from zensvi.cv import Segmenter  # type: ignore
    except ImportError as error:
        raise HTTPException(
            status_code=501,
            detail="ZenSVI Segmenter is unavailable. Install ZenSVI CV dependencies, including torch, torchvision, and transformers.",
        ) from error

    input_dir = job_dir / "analysis" / "segmentation" / "input"
    image_output_dir = job_dir / "analysis" / "segmentation" / "images"
    summary_output_dir = job_dir / "analysis" / "segmentation" / "summary"
    if input_dir.exists():
        shutil.rmtree(input_dir)
    input_dir.mkdir(parents=True, exist_ok=True)
    image_output_dir.mkdir(parents=True, exist_ok=True)
    summary_output_dir.mkdir(parents=True, exist_ok=True)

    feature_by_sample: dict[str, dict[str, Any]] = {}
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
        feature_by_sample[sample_id] = feature

    if not feature_by_sample:
        raise HTTPException(status_code=400, detail="Segmentation requires street-view imagery with local preview image files")

    try:
        segmenter = Segmenter(dataset="cityscapes", task="semantic", verbosity=0)
        segmenter.segment(
            str(input_dir),
            dir_image_output=str(image_output_dir),
            dir_summary_output=str(summary_output_dir),
            save_format="json csv",
            csv_format="wide",
        )
    except Exception as error:
        raise HTTPException(status_code=502, detail=f"ZenSVI segmentation failed: {error}") from error

    ratios_by_sample = read_pixel_ratios(summary_output_dir / "pixel_ratios.json")
    features = []
    failed_count = 0
    for sample_id, feature in feature_by_sample.items():
        grouped = group_segmentation_ratios(ratios_by_sample.get(sample_id, {}))
        if not grouped:
            failed_count += 1
            continue
        features.append({
            **feature,
            "properties": {
                **feature.get("properties", {}),
                **grouped,
                "sample_id": sample_id,
                "segmentation_dataset": "cityscapes",
                "segmentation_task": "semantic",
                "segmentation_image_path": str(segmentation_preview_path(image_output_dir, sample_id)),
                "segmentation_preview_url": f"/api/analysis/segmentation/preview/{job_dir.name}/{sample_id}",
                "segmentation_summary_path": str(summary_output_dir),
                "status": "RESULT",
            },
        })
    if not features:
        raise HTTPException(status_code=502, detail="ZenSVI segmentation produced no usable pixel ratios")
    return {"type": "FeatureCollection", "features": features, "properties": {"failed_count": failed_count}}


def run_zensvi_perception(source: dict[str, Any], job_dir: Path, device: str | None = None) -> dict[str, Any]:
    ensure_local_libs()
    try:
        from zensvi.cv import ClassifierPerception  # type: ignore
    except ImportError as error:
        raise HTTPException(
            status_code=501,
            detail="ZenSVI perception classifier is unavailable. Install ZenSVI CV classification dependencies.",
        ) from error

    if ClassifierPerception is None:
        raise HTTPException(
            status_code=501,
            detail="ZenSVI perception classifier is unavailable. Install ZenSVI CV classification dependencies.",
        )

    input_dir = job_dir / "analysis" / "perception" / "input"
    summary_output_dir = job_dir / "analysis" / "perception" / "summary"
    if input_dir.exists():
        shutil.rmtree(input_dir)
    if summary_output_dir.exists():
        shutil.rmtree(summary_output_dir)
    input_dir.mkdir(parents=True, exist_ok=True)
    summary_output_dir.mkdir(parents=True, exist_ok=True)

    feature_by_sample: dict[str, dict[str, Any]] = {}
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
        feature_by_sample[sample_id] = feature

    if not feature_by_sample:
        raise HTTPException(status_code=400, detail="Perception requires street-view imagery with local preview image files")

    study_map = {
        "safety": "safer",
        "lively": "livelier",
        "wealthy": "wealthier",
        "beautiful": "more beautiful",
        "boring": "more boring",
        "depressing": "more depressing",
    }
    scores_by_sample: dict[str, dict[str, float]] = {sample_id: {} for sample_id in feature_by_sample}
    try:
        for metric, study in study_map.items():
            classifier = ClassifierPerception(perception_study=study, device=device, verbosity=0)
            metric_results = classifier.classify(
                str(input_dir),
                str(summary_output_dir / metric),
                batch_size=1,
                save_format="json csv",
                verbosity=0,
            )
            for row in metric_results:
                sample_id = str(row.get("filename_key"))
                value = row.get(study)
                if sample_id in scores_by_sample and isinstance(value, (int, float)):
                    scores_by_sample[sample_id][metric] = round(float(value), 4)
    except Exception as error:
        raise HTTPException(status_code=502, detail=f"ZenSVI perception failed: {error}") from error

    features = []
    failed_count = 0
    for sample_id, feature in feature_by_sample.items():
        scores = scores_by_sample.get(sample_id, {})
        if len(scores) != len(study_map):
            failed_count += 1
            continue
        features.append({
            **feature,
            "properties": {
                **feature.get("properties", {}),
                **scores,
                "sample_id": sample_id,
                "perception_model": "zensvi.ClassifierPerception",
                "perception_studies": ",".join(study_map.values()),
                "perception_summary_path": str(summary_output_dir),
                "status": "RESULT",
            },
        })
    if not features:
        raise HTTPException(status_code=502, detail="ZenSVI perception produced no usable scores")
    return {"type": "FeatureCollection", "features": features, "properties": {"failed_count": failed_count}}


def segmentation_preview_path(image_output_dir: Path, sample_id: str) -> Path:
    candidates = [
        image_output_dir / f"{sample_id}_blend.png",
        image_output_dir / f"{sample_id}_colored_segmented.png",
        image_output_dir / f"{sample_id}.png",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    matches = sorted(image_output_dir.glob(f"{sample_id}*.png"))
    if matches:
        return matches[0]
    return candidates[1]


def read_pixel_ratios(path: Path) -> dict[str, dict[str, float]]:
    if not path.exists():
        raise HTTPException(status_code=502, detail="ZenSVI segmentation did not write pixel_ratios.json")
    payload = json.loads(path.read_text())
    ratios: dict[str, dict[str, float]] = {}
    for filename_key, values in payload.items():
        sample_id = Path(str(filename_key)).stem
        if isinstance(values, dict):
            ratios[sample_id] = {
                str(label).lower(): float(value)
                for label, value in values.items()
                if isinstance(value, (int, float))
            }
    return ratios


def group_segmentation_ratios(values: dict[str, float]) -> dict[str, float]:
    if not values:
        return {}
    groups = {
        "gvi": {"vegetation", "terrain"},
        "bvi": {"building", "wall", "fence"},
        "svi": {"sky"},
        "rvi": {"road", "sidewalk", "parking", "rail track"},
    }
    total = sum(max(value, 0.0) for value in values.values())
    if total <= 0:
        return {}
    normalized = {key: max(value, 0.0) / total for key, value in values.items()}
    grouped = {
        metric: sum(value for label, value in normalized.items() if label in labels)
        for metric, labels in groups.items()
    }
    grouped["other"] = max(0.0, 1.0 - sum(grouped.values()))
    grouped_total = sum(grouped.values()) or 1.0
    grouped = {key: round(value / grouped_total, 4) for key, value in grouped.items()}
    grouped["total"] = round(sum(grouped.values()), 4)
    return grouped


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
    current_file = Path(__file__).resolve()
    candidate_roots = [*current_file.parents, Path.cwd(), *Path.cwd().parents]
    paths: list[Path] = []
    for root in candidate_roots:
        paths.extend([
            root / "libs",
            root / "libs" / "ZenSVI-main" / "src",
            root.parent / "libs",
            root.parent / "libs" / "ZenSVI-main" / "src",
        ])
    for path in paths:
        if path.exists() and str(path) not in sys.path:
            sys.path.insert(0, str(path))
