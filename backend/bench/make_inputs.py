"""Write rust-anything inputs for filter_features_to_boundary: real-shaped GeoJSON plus edge cases."""
import json, random, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services import circle_coordinates

random.seed(11)
lat, lon = -6.2088, 106.8456
square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
def poly(ring): return {"type": "Polygon", "coordinates": [ring]}
def feat(geom, **props): return {"type": "Feature", "properties": props, "geometry": geom}
def fc(features, **extra): return {"type": "FeatureCollection", "features": features, **extra}
def bnd(*geoms): return {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": g} for g in geoms]}

edge = [
    feat({"type": "Point", "coordinates": [5, 5]}, name="inside"),
    feat({"type": "Point", "coordinates": [15, 5]}, name="outside"),
    feat({"type": "Point", "coordinates": [10, 5]}, name="on-edge"),
    feat({"type": "Point", "coordinates": [0, 0]}, name="on-vertex"),
    feat({"type": "Point", "coordinates": [5, 10.00000000001]}, name="within-eps"),
    feat({"type": "LineString", "coordinates": [[-5, 5], [-1, 5], [3, 5]]}, name="line-crosses"),
    feat({"type": "LineString", "coordinates": [[-5, -5], [-1, -1]]}, name="line-out"),
    feat(poly([[8, 8], [12, 8], [12, 12], [8, 12], [8, 8]]), name="poly-overlap"),
    feat({"type": "MultiPolygon", "coordinates": [[[[20, 20], [21, 20], [21, 21], [20, 20]]], [[[1, 1], [2, 1], [2, 2], [1, 1]]]]}, name="multi"),
    feat({"type": "Point", "coordinates": [5, 5, 12.5]}, name="3d"),
    feat({"type": "Point", "coordinates": [-0.0, 5]}, name="neg-zero"),
    {"type": "Feature", "properties": {"name": "no-geometry"}},
    feat({"type": "Polygon", "coordinates": None}, name="null-coords"),
]
cases = [
    [fc(edge), bnd(poly(square))],
    [fc(edge, name="keep-extra"), bnd()],
    [fc(edge), bnd({"type": "Point", "coordinates": [1, 1]})],
    [fc(edge), bnd({"type": "MultiPolygon", "coordinates": [[[[0, 0], [3, 0], [3, 3], [0, 0]]], [], [[[19, 19], [22, 19], [22, 22], [19, 22], [19, 19]]]]})],
    [fc(edge), bnd(poly([[0, 0], [10, 0], [5, 10]]), poly(square[::-1]))],
    [fc([]), bnd(poly(square))],
    [fc(edge), bnd({"type": "Polygon", "coordinates": [[[0, 0], [10, 0], [10, 10], [0, 0]], [[2, 2], [3, 2], [3, 3], [2, 2]]]})],
]
circle = circle_coordinates(lat, lon, 0.5)
for n in range(40):
    feats = []
    for i in range(random.randint(0, 25)):
        x, y = lon + random.uniform(-0.01, 0.01), lat + random.uniform(-0.01, 0.01)
        kind = random.choice(["Point", "Polygon", "LineString"])
        if kind == "Point":
            g = {"type": "Point", "coordinates": [x, y]}
        else:
            r = [[x + random.uniform(-3e-4, 3e-4), y + random.uniform(-3e-4, 3e-4)] for _ in range(random.randint(2, 7))]
            g = poly(r + [r[0]]) if kind == "Polygon" else {"type": "LineString", "coordinates": r}
        feats.append(feat(g, id=f"w{n}_{i}", levels=random.choice([None, 2, "3"])))
    cases.append([fc(feats), bnd(poly(circle))])
with open(sys.argv[1], "w") as f:
    for args in cases:
        f.write(json.dumps({"fn": "filter_features_to_boundary", "args": args}) + "\n")
print(len(cases))
