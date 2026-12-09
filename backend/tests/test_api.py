from pathlib import Path
import sys

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.main import app
from app import services


def override_settings(tmp_path: Path):
    settings = get_settings()
    settings.temp_root = tmp_path / "urbansense"
    settings.mock_processing = True
    return settings


def test_health():
    with TestClient(app) as client:
        response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["service"] == "urbansense-backend"


def test_radius_boundary(tmp_path):
    app.dependency_overrides[get_settings] = lambda: override_settings(tmp_path)
    with TestClient(app) as client:
        response = client.post(
            "/api/sampling/radius",
            json={"center": {"lat": -6.2088, "lon": 106.8456}, "radius_km": 0.3},
        )
    app.dependency_overrides.clear()
    assert response.status_code == 200
    boundary = response.json()["boundary_geojson"]
    assert boundary["geometry"]["type"] == "Polygon"
    assert boundary["properties"]["status"] == "TEMP"


def test_csv_validation(tmp_path):
    app.dependency_overrides[get_settings] = lambda: override_settings(tmp_path)
    with TestClient(app) as client:
        response = client.post(
            "/api/sampling/upload-csv",
            files={"file": ("points.csv", "id,lat,lon\nP001,-6.2,106.8\n", "text/csv")},
        )
    app.dependency_overrides.clear()
    assert response.status_code == 200
    assert response.json()["point_count"] == 1


def test_geojson_upload_validation(tmp_path):
    app.dependency_overrides[get_settings] = lambda: override_settings(tmp_path)
    payload = '{"type":"Feature","geometry":{"type":"Polygon","coordinates":[[[106.8,-6.2],[106.81,-6.2],[106.81,-6.21],[106.8,-6.2]]]},"properties":{}}'
    with TestClient(app) as client:
        response = client.post(
            "/api/sampling/upload-geojson",
            files={"file": ("boundary.geojson", payload, "application/geo+json")},
        )
    app.dependency_overrides.clear()
    assert response.status_code == 200
    assert response.json()["layer_type"] == "boundary"


def test_provider_and_analysis_flow(monkeypatch, tmp_path):
    app.dependency_overrides[get_settings] = lambda: override_settings(tmp_path)

    def fake_segmentation(source, _job_dir, _model_dir, _progress=None):
        features = []
        for feature in source["features"]:
            features.append({
                **feature,
                "properties": {
                    **feature.get("properties", {}),
                    "gvi": 0.4,
                    "bvi": 0.3,
                    "svi": 0.1,
                    "rvi": 0.15,
                    "other": 0.05,
                    "total": 1,
                    "status": "RESULT",
                },
            })
        return {"type": "FeatureCollection", "features": features, "properties": {"failed_count": 0}}

    monkeypatch.setattr(services, "run_onnx_segmentation", fake_segmentation)
    with TestClient(app) as client:
        import_response = client.post(
            "/api/import/provider",
            json={
                "provider": "mapillary",
                "input_layer_id": "point-sample",
                "transform": "perspective",
                "resolution": "low",
                "fov": "standard",
            },
        )
        assert import_response.status_code == 200
        imported = import_response.json()
        assert imported["output_layer"]["type"] == "street_imagery"

        segmentation_response = client.post(
            "/api/analysis/segmentation",
            json={
                "job_id": imported["job_id"],
                "input_layer_id": imported["output_layer"]["layer_id"],
                "indices": ["gvi", "bvi", "svi", "rvi"],
            },
        )
        assert segmentation_response.status_code == 200
        assert segmentation_response.json()["summary"]["mean_gvi"] > 0

        geojson_response = client.get(f"/api/export/{imported['job_id']}.geojson")
        csv_response = client.get(f"/api/export/{imported['job_id']}.csv")
        delete_response = client.delete(f"/api/jobs/{imported['job_id']}")
    app.dependency_overrides.clear()

    assert geojson_response.status_code == 200
    assert csv_response.status_code == 200
    assert "sample_id" in csv_response.text
    assert delete_response.json()["status"] == "deleted"


def test_osm_provider_uses_boundary(monkeypatch, tmp_path):
    app.dependency_overrides[get_settings] = lambda: override_settings(tmp_path)

    def fake_post_overpass(_query: str, quick: bool = False, progress=None):
        return {
            "elements": [
                {"type": "node", "id": 1, "lat": -6.2, "lon": 106.8},
                {"type": "node", "id": 2, "lat": -6.2, "lon": 106.81},
                {"type": "node", "id": 3, "lat": -6.21, "lon": 106.81},
                {"type": "node", "id": 4, "lat": -6.2, "lon": 106.8},
                {"type": "way", "id": 10, "nodes": [1, 2, 3, 4], "tags": {"building": "yes"}},
            ]
        }

    monkeypatch.setattr(services, "post_overpass", fake_post_overpass)
    boundary = {
        "type": "FeatureCollection",
        "features": [{
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [[[106.8, -6.2], [106.81, -6.2], [106.81, -6.21], [106.8, -6.2]]]},
            "properties": {},
        }],
    }
    with TestClient(app) as client:
        response = client.post(
            "/api/import/provider",
            json={"provider": "osm", "input_layer_id": "boundary", "input_layer_geojson": boundary, "query": "building"},
        )
    app.dependency_overrides.clear()
    assert response.status_code == 200
    body = response.json()
    assert body["output_layer"]["name"] == "OSM Buildings"
    assert body["feature_count"] == 1


def test_left_right_views_follow_road_bearing():
    from app.provider_adapters import left_right_headings

    # Road heading east (90°), camera car facing north (0°): look north and south, i.e. 0° and 180° relative to the pano.
    views = left_right_headings({"road_bearing": 90.0, "pano_heading": 0.0})
    assert [(side, compass, relative) for side, compass, relative in views] == [("left", 0.0, 0.0), ("right", 180.0, 180.0)]

    # Uploaded points have no road: fall back to the capture direction, i.e. ±90° from the pano centre.
    views = left_right_headings({"road_bearing": None, "pano_heading": 30.0})
    assert [(compass, relative) for _side, compass, relative in views] == [(300.0, 270.0), (120.0, 90.0)]


def test_progress_is_readable_while_task_runs():
    from app.progress import Progress

    progress = Progress("task-123")
    counter = progress.stage(4, "Segmenting")
    counter.step("Segmenting 1/4 · P001.jpg")
    with TestClient(app) as client:
        body = client.get("/api/progress/task-123").json()
        missing = client.get("/api/progress/unknown").json()
    assert body["message"] == "Segmenting 1/4 · P001.jpg"
    assert (body["done"], body["total"]) == (1, 4)
    assert missing["message"] is None


def test_photo_folder_import(tmp_path):
    folder = tmp_path / "photos"
    folder.mkdir()
    for name in ("a.jpg", "b.png", "notes.txt"):
        (folder / name).write_bytes(b"x")
    app.dependency_overrides[get_settings] = lambda: override_settings(tmp_path)
    with TestClient(app) as client:
        response = client.post("/api/import/folder", json={"path": str(folder)})
        missing = client.post("/api/import/folder", json={"path": str(tmp_path / "nope")})
    app.dependency_overrides.clear()
    assert response.status_code == 200
    body = response.json()
    assert body["photo_count"] == 2
    assert body["points_geojson"]["features"][0]["geometry"] is None
    assert missing.status_code == 400


def test_segmentation_indicators_and_view_average():
    from app.provider_adapters import segmentation_indicators

    out = segmentation_indicators({"vegetation": 0.3, "terrain": 0.1, "sky": 0.2, "road": 0.2, "sidewalk": 0.1, "fence": 0.1})
    assert out["gvi"] == 0.3 and "gvi_terrain" not in out and out["svi"] == 0.2
    assert out["walkability"] == 1.0
    assert out["enclosure"] == 0.4
    assert 2.2 < out["entropy"] < 2.5

    views = [{"properties": {"metric_type": "view_index", "view_count": 2, "source_sample_id": "p1", "sample_id": f"p1_{h}",
                             **segmentation_indicators(r)}} for h, r in enumerate([{"vegetation": 1.0}, {"road": 1.0}])]
    merged = services.aggregate_view_index({"type": "FeatureCollection", "features": views})["features"][0]["properties"]
    assert merged["gvi"] == 0.5 and merged["rvi"] == 0.5 and merged["walkability"] == 0.0
