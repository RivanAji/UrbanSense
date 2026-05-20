from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import cv2
import geopandas as gpd
import numpy as np

CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from streetlevel.streetview import find_panorama, get_panorama

from svi_config import SVIConfig


@dataclass(slots=True)
class GeoPoint:
    point_id: str
    lat: float
    lon: float


@dataclass(slots=True)
class PanoramaDownload:
    point_id: str
    pano_id: str
    point_lat: float
    point_lon: float
    pano_lat: float
    pano_lon: float
    used_radius: int
    image_bgr: np.ndarray

    def metadata_row(self) -> list[object]:
        return [
            self.point_id,
            self.pano_id,
            self.point_lat,
            self.point_lon,
            self.pano_lat,
            self.pano_lon,
            self.used_radius,
        ]


def read_geojson_points(input_geojson: str, id_field: str = "id") -> list[GeoPoint]:
    gdf = gpd.read_file(input_geojson)
    if gdf.crs is None:
        raise ValueError("GeoJSON tidak punya CRS. Gunakan EPSG:4326.")
    if gdf.crs.to_string() != "EPSG:4326":
        gdf = gdf.to_crs("EPSG:4326")

    points: list[GeoPoint] = []
    for idx, row in gdf.iterrows():
        geometry = row.geometry
        if geometry is None or geometry.geom_type != "Point":
            raise ValueError(f"Baris {idx} bukan geometri Point.")

        point_id = row.get(id_field, idx)
        points.append(
            GeoPoint(
                point_id=str(point_id),
                lat=float(geometry.y),
                lon=float(geometry.x),
            )
        )
    return points


def find_nearest_panorama_for_point(
    point: GeoPoint,
    radii: Iterable[int],
    locale: str = "en",
    search_third_party: bool = False,
):
    for radius in radii:
        pano = find_panorama(
            point.lat,
            point.lon,
            radius=radius,
            locale=locale,
            search_third_party=search_third_party,
        )
        if pano is not None:
            return pano, radius
    return None, None


def panorama_to_bgr_array(pano, zoom: int) -> np.ndarray:
    pil_image = get_panorama(pano, zoom=zoom).convert("RGB")
    rgb_image = np.array(pil_image)
    return cv2.cvtColor(rgb_image, cv2.COLOR_RGB2BGR)


def iter_downloaded_panoramas(config: SVIConfig):
    points = read_geojson_points(str(config.input_path), id_field=config.id_field)
    for point in points:
        pano, used_radius = find_nearest_panorama_for_point(
            point,
            config.search_radii,
            locale=config.locale,
            search_third_party=config.search_third_party,
        )
        if pano is None:
            print(f"[{point.point_id}] Panorama tidak ditemukan.")
            continue

        print(f"[{point.point_id}] Download panorama {pano.id}...")
        yield PanoramaDownload(
            point_id=point.point_id,
            pano_id=pano.id,
            point_lat=point.lat,
            point_lon=point.lon,
            pano_lat=float(pano.lat),
            pano_lon=float(pano.lon),
            used_radius=int(used_radius),
            image_bgr=panorama_to_bgr_array(pano, zoom=config.zoom),
        )
