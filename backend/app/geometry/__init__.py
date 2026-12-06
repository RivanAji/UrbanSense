"""Pure geometry helpers for clipping GeoJSON to a boundary (no I/O, no FastAPI)."""
from typing import Any


def flatten_coordinates(coordinates: Any) -> list[tuple[float, float]]:
    if not isinstance(coordinates, list):
        return []
    if len(coordinates) >= 2 and all(isinstance(value, (int, float)) for value in coordinates[:2]):
        return [(float(coordinates[0]), float(coordinates[1]))]
    values: list[tuple[float, float]] = []
    for item in coordinates:
        values.extend(flatten_coordinates(item))
    return values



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
# >>> rust-anything: filter-features-to-boundary-rs is on. `rust-anything disable ../../rust/filter-features-to-boundary-rs` removes this block.
def _rust_anything_filter_features_to_boundary_rs():
    import importlib, os, sys
    mode = os.environ.get("RUST_ANYTHING_MODE")
    if mode == "old" or os.environ.get("RUST_ANYTHING_UNIT_FILTER_FEATURES_TO_BOUNDARY") == "original":
        return
    at = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../rust/filter-features-to-boundary-rs/python"))
    sys.path.insert(0, at)
    try:
        native = importlib.import_module("filter_features_to_boundary_rs")
    except ImportError:
        if mode == "new":
            raise
        return
    finally:
        sys.path.remove(at)
    globals().update({name: getattr(native, name) for name in ["filter_features_to_boundary"]})


_rust_anything_filter_features_to_boundary_rs()
del _rust_anything_filter_features_to_boundary_rs
# <<< rust-anything: filter-features-to-boundary-rs
