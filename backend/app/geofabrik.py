"""OSM buildings/streets from Geofabrik region extracts, as an offline-friendly alternative to Overpass.

The smallest Geofabrik region that contains the boundary is downloaded once (e.g. Java: ~900 MB)
and cached in <data>/osm/. Each query then scans that file for ways inside the boundary's bbox.
"""
from __future__ import annotations

import json
import shutil
import time
import urllib.request
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from .progress import NO_PROGRESS, Progress

INDEX_URL = "https://download.geofabrik.de/index-v1.json"
INDEX_MAX_AGE_SECONDS = 7 * 24 * 3600
# Re-download a region file after this long so data stays reasonably current.
EXTRACT_MAX_AGE_SECONDS = 30 * 24 * 3600


def cache_dir(data_root: Path) -> Path:
    path = data_root / "osm"
    path.mkdir(parents=True, exist_ok=True)
    return path


def load_index(data_root: Path) -> dict[str, Any]:
    path = cache_dir(data_root) / "geofabrik-index.json"
    if not path.exists() or time.time() - path.stat().st_mtime > INDEX_MAX_AGE_SECONDS:
        download(INDEX_URL, path)
    return json.loads(path.read_text())


def find_region(index: dict[str, Any], bounds: tuple[float, float, float, float]) -> dict[str, Any]:
    """Smallest region (by bbox area) whose polygon contains all four corners of the boundary bbox."""
    from shapely.geometry import box, shape

    south, west, north, east = bounds
    target = box(west, south, east, north)
    best = None
    best_area = float("inf")
    for feature in index["features"]:
        properties = feature["properties"]
        if not feature.get("geometry") or "pbf" not in properties.get("urls", {}):
            continue
        region = shape(feature["geometry"])
        minx, miny, maxx, maxy = region.bounds
        if not (minx <= west and miny <= south and maxx >= east and maxy >= north):
            continue
        area = (maxx - minx) * (maxy - miny)
        if area < best_area and region.contains(target):
            best, best_area = properties, area
    if not best:
        raise HTTPException(status_code=404, detail="No Geofabrik region covers this boundary")
    return best


def region_file(data_root: Path, region: dict[str, Any], progress: Progress = NO_PROGRESS) -> Path:
    path = cache_dir(data_root) / f"{region['id']}-latest.osm.pbf"
    if not path.exists() or time.time() - path.stat().st_mtime > EXTRACT_MAX_AGE_SECONDS:
        download(region["urls"]["pbf"], path, progress, f"Downloading Geofabrik {region['id']} extract")
    return path


def download(url: str, path: Path, progress: Progress = NO_PROGRESS, label: str = "Downloading") -> None:
    partial = path.with_suffix(path.suffix + ".partial")
    request = urllib.request.Request(url, headers={"User-Agent": "UrbanSense/1.0 (local urban analytics tool)"})
    try:
        with urllib.request.urlopen(request, timeout=60) as response, partial.open("wb") as file:
            total = int(response.headers.get("Content-Length") or 0)
            written = 0
            while chunk := response.read(1 << 20):
                file.write(chunk)
                written += len(chunk)
                progress(f"{label} · {written / 1e6:.0f} / {total / 1e6:.0f} MB", written, total or None)
    except Exception as error:
        partial.unlink(missing_ok=True)
        raise HTTPException(status_code=502, detail=f"Geofabrik download failed: {error}") from error
    partial.replace(path)


def extract_ways(
    pbf_path: Path, bounds: tuple[float, float, float, float], query: str, data_root: Path, progress: Progress = NO_PROGRESS
) -> dict[str, Any]:
    """Ways tagged building=* or highway=* with at least one node inside the bbox, as GeoJSON."""
    import osmium

    south, west, north, east = bounds
    key = "building" if query == "building" else "highway"
    # A disk-backed node index keeps memory flat even for country-sized extracts.
    index_path = cache_dir(data_root) / "node-locations.idx"
    index_path.unlink(missing_ok=True)
    locations = osmium.index.create_map(f"sparse_file_array,{index_path}")
    processor = (
        osmium.FileProcessor(str(pbf_path), osmium.osm.NODE | osmium.osm.WAY)
        .with_locations(locations)
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter(key))
    )
    # Buildings are tiny, so their first node decides; streets can cross the bbox, so check every node.
    margin = 0.002
    quick_west, quick_east, quick_south, quick_north = west - margin, east + margin, south - margin, north + margin
    features = []
    scanned = 0
    progress(f"Scanning {pbf_path.name} for {key} ways (first scan of an area takes 1–2 min)")
    try:
        for way in processor:
            scanned += 1
            if scanned % 200_000 == 0:
                progress(f"Scanning {pbf_path.name} · {scanned / 1e6:.1f} M {key} ways checked · {len(features)} in your area")
            if query == "building":
                first = way.nodes[0].location
                if not first.valid() or not (quick_west <= first.lon <= quick_east and quick_south <= first.lat <= quick_north):
                    continue
            coordinates = []
            inside = False
            for node in way.nodes:
                location = node.location
                if not location.valid():
                    continue
                lon, lat = location.lon, location.lat
                coordinates.append([lon, lat])
                if not inside and west <= lon <= east and south <= lat <= north:
                    inside = True
            if not inside or len(coordinates) < 2:
                continue
            tags = {tag.k: tag.v for tag in way.tags}
            properties = {"id": f"osm-way-{way.id}", "source": "osm_geofabrik", "query": query, "status": "RESULT", **tags}
            if query == "building":
                if len(coordinates) < 4:
                    continue
                if coordinates[0] != coordinates[-1]:
                    coordinates.append(coordinates[0])
                geometry = {"type": "Polygon", "coordinates": [coordinates]}
            else:
                geometry = {"type": "LineString", "coordinates": coordinates}
            features.append({"type": "Feature", "geometry": geometry, "properties": properties})
    finally:
        del processor, locations
        index_path.unlink(missing_ok=True)
    return {"type": "FeatureCollection", "features": features}
