"""Workload: clip a dense synthetic OSM layer (1.5 km radius, Jakarta) to the radius boundary."""
import random, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services import circle_coordinates
from app.geometry import filter_features_to_boundary

random.seed(7)
lat, lon = -6.2088, 106.8456
boundary = {"features": [{"geometry": {"type": "Polygon", "coordinates": [circle_coordinates(lat, lon, 1.5)]}}]}
features = []
for _ in range(20000):
    x, y = lon + random.uniform(-0.02, 0.02), lat + random.uniform(-0.02, 0.02)
    ring = [[x + random.uniform(-2e-4, 2e-4), y + random.uniform(-2e-4, 2e-4)] for _ in range(8)]
    features.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring + [ring[0]]]}})
start = time.perf_counter()
for _ in range(3):
    kept = filter_features_to_boundary({"features": features}, boundary)
print(len(kept["features"]), f"{time.perf_counter() - start:.2f}s")
