from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path


def build_headings(step_degrees: int) -> list[int]:
    if step_degrees <= 0 or 360 % step_degrees != 0:
        raise ValueError("step_degrees harus positif dan membagi 360 dengan tepat.")
    return list(range(0, 360, step_degrees))


@dataclass(slots=True)
class SVIConfig:
    input_geojson: str
    output_dir: str
    zoom: int = 3
    view_width: int = 512
    view_height: int = 1024
    hfov: int = 30
    vfov: int = 75
    headings: list[int] = field(default_factory=lambda: build_headings(30))
    search_radii: list[int] = field(default_factory=lambda: [0, 50, 100, 200, 500, 1000])
    locale: str = "en"
    search_third_party: bool = False
    id_field: str = "id"

    @property
    def output_path(self) -> Path:
        return Path(self.output_dir)

    @property
    def input_path(self) -> Path:
        return Path(self.input_geojson)

    @property
    def perspective_shape(self) -> tuple[int, int]:
        return self.view_height, self.view_width


@dataclass(slots=True)
class TransformOutputs:
    save_panorama: bool = False
    save_flat360: bool = True
    save_bird_eye: bool = False
    save_perspectives: bool = False
    bird_eye_size: int = 1024
