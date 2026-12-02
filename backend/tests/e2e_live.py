"""Live end-to-end check against real services (Google Street View, Overpass, Geofabrik).

Not part of the pytest suite because it needs the network and takes minutes:

    URBANSENSE_DATA_DIR=/tmp/us-e2e .venv-core/bin/python tests/e2e_live.py --base http://127.0.0.1:8765 --token <token> \
        --geojson "../sample data/geojson_POI_sample.geojson"

Without --base it runs the app in-process.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def client_for(base: str | None, token: str | None):
    if base:
        import httpx

        return httpx.Client(base_url=base, headers={"X-UrbanSense-Token": token or ""}, timeout=900)
    import os

    os.environ.setdefault("MOCK_PROCESSING", "false")
    os.environ.setdefault("ENABLE_GOOGLE_STREETVIEW", "true")
    from fastapi.testclient import TestClient

    from app.main import app

    return TestClient(app)


def step(name: str, response) -> dict:
    ok = response.status_code == 200
    print(f"[{'ok' if ok else 'FAIL'}] {name} ({response.status_code})")
    if not ok:
        print("       ", response.text[:400])
        raise SystemExit(1)
    return response.json() if "json" in response.headers.get("content-type", "") else {}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base")
    parser.add_argument("--token")
    parser.add_argument("--geojson", type=Path, required=True)
    parser.add_argument("--max-points", type=int, default=40)
    parser.add_argument("--skip-geofabrik", action="store_true")
    parser.add_argument("--skip-osm", action="store_true")
    args = parser.parse_args()
    client = client_for(args.base, args.token)

    with args.geojson.open("rb") as file:
        points = step("upload GeoJSON points", client.post("/api/sampling/upload-geojson", files={"file": (args.geojson.name, file, "application/geo+json")}))
    print(f"        {points['feature_count']} points, layer type {points['layer_type']}")
    lons = [feature["geometry"]["coordinates"][0] for feature in points["geojson"]["features"]]
    lats = [feature["geometry"]["coordinates"][1] for feature in points["geojson"]["features"]]
    pad = 0.0005
    ring = [[min(lons) - pad, min(lats) - pad], [max(lons) + pad, min(lats) - pad], [max(lons) + pad, max(lats) + pad], [min(lons) - pad, max(lats) + pad], [min(lons) - pad, min(lats) - pad]]
    boundary = {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]}, "properties": {}}]}

    sources = [] if args.skip_osm else ["overpass", *([] if args.skip_geofabrik else ["geofabrik"])]
    for source in sources:
        for query in ["street", "building"]:
            started = time.time()
            response = client.post("/api/import/provider", json={
                "provider": "osm", "input_layer_id": "boundary", "input_layer_geojson": boundary, "query": query, "osm_source": source,
            })
            if source == "overpass" and response.status_code != 200:
                # Public Overpass servers are often overloaded; that is outside the app's control.
                print(f"[warn] OSM {query} via overpass ({response.status_code}): {response.json().get('detail', '')[:160]}")
                continue
            body = step(f"OSM {query} via {source}", response)
            print(f"        {body['feature_count']} features in {time.time() - started:.0f}s")

    for transform in ["left_right", "perspective"]:
        started = time.time()
        imagery = step(f"Google Street View ({transform})", client.post("/api/import/provider", json={
            "provider": "google_streetview", "input_layer_id": "points", "input_layer_geojson": points["geojson"],
            "transform": transform, "resolution": "low", "fov": "standard", "max_points": args.max_points,
        }))
        views = imagery["points_geojson"]["features"]
        print(f"        {len(views)} views from {imagery['point_count']} records, {imagery['failed_count']} points failed, {time.time() - started:.0f}s")
        sample = views[0]["properties"]
        print(f"        first view: {sample['sample_id']} side={sample.get('view')} heading={sample.get('heading')} date={sample.get('capture_date')}")
        preview = client.get(sample["preview_url"] + (f"?token={args.token}" if args.token else ""))
        print(f"[{'ok' if preview.status_code == 200 else 'FAIL'}] preview image ({preview.status_code}, {len(preview.content)} bytes)")

    job = {"job_id": imagery["job_id"], "input_layer_id": imagery["output_layer"]["layer_id"]}
    started = time.time()
    segmentation = step("segmentation GVI/BVI/SVI/RVI", client.post("/api/analysis/segmentation", json=job))
    print(f"        {json.dumps(segmentation['summary'])} in {time.time() - started:.0f}s")
    seg_preview = segmentation["results_geojson"]["features"][0]["properties"]["segmentation_preview_url"]
    overlay = client.get(seg_preview + (f"?token={args.token}" if args.token else ""))
    print(f"[{'ok' if overlay.status_code == 200 else 'FAIL'}] segmentation overlay ({overlay.status_code})")

    started = time.time()
    perception = step("perception (6 dimensions)", client.post("/api/analysis/perception", json={
        **job, "dimensions": ["safety", "lively", "beautiful", "wealthy", "boring", "depressing"],
    }))
    print(f"        {json.dumps(perception['summary'])} in {time.time() - started:.0f}s")

    step("export CSV", client.get(f"/api/export/{job['job_id']}.csv" + (f"?token={args.token}" if args.token else "")))
    print("all steps passed")


if __name__ == "__main__":
    main()
