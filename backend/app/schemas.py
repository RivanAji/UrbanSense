from typing import Any, Literal
from pydantic import BaseModel, Field


Provider = Literal["osm", "mapillary", "kartaview", "google_streetview", "global_streetscape"]
LayerType = Literal["boundary", "point_sample", "street_imagery", "vector", "segmentation_result", "perception_result"]
LayerStatus = Literal["TEMP", "RESULT", "EXPORT"]
Transform = Literal["perspective", "left_right", "panorama", "fisheye"]
Resolution = Literal["low", "medium", "high"]
FieldOfView = Literal["narrow", "standard", "wide"]


class Center(BaseModel):
    lat: float
    lon: float


class RadiusRequest(BaseModel):
    center: Center
    radius_km: float = Field(gt=0)


class LayerInfo(BaseModel):
    layer_id: str
    name: str
    type: LayerType
    status: LayerStatus
    ttl_minutes: int | None = None


class ViewSettings(BaseModel):
    """How each Street View panorama is cut into analysis images (Biljecki et al. 2023 terminology)."""
    # view_index: one panorama or a set of views averaged per point (Treepedia, 4/5-image panoramas).
    # view_factor: fisheye pointing to the zenith. limited_index: every view kept as its own sample.
    metric: Literal["view_index", "view_factor", "limited_index"] = "view_index"
    # Google tile zoom of the downloaded panorama: 0 = 512 px wide ... 5 = 16384 px wide.
    zoom: int = Field(default=3, ge=0, le=5)
    projection: Literal["equirectangular", "perspective", "fisheye"] = "perspective"
    headings: list[float] = Field(default_factory=lambda: [0.0, 90.0, 180.0, 270.0])
    follow_road: bool = False
    pitches: list[float] = Field(default_factory=lambda: [0.0])
    include_zenith: bool = False
    # Join eye-level views side by side into one flat strip (Biljecki et al. 2023 Fig. 1C) instead of separate images.
    stitch: bool = False
    fov: float = Field(default=90.0, ge=20.0, le=150.0)
    aspect: Literal["1:1", "4:3", "16:9", "2:1"] = "1:1"
    width: int = Field(default=512, ge=128, le=4096)


class ImportProviderRequest(BaseModel):
    provider: Provider
    input_layer_id: str
    input_layer_geojson: dict[str, Any] | None = None
    query: Literal["building", "street"] | None = None
    osm_source: Literal["auto", "overpass", "geofabrik"] = "auto"
    gs_subset: Literal["all_data", "manual_labels", "train", "test", "img_tar"] | None = "manual_labels"
    api_key: str | None = None
    transform: Transform | None = "perspective"
    resolution: Resolution | None = "low"
    fov: FieldOfView | None = "standard"
    view: ViewSettings | None = None
    max_points: int | None = Field(default=100, ge=1)
    max_features: int | None = Field(default=5000, ge=1)
    # Client-chosen id; progress is readable at GET /api/progress/{task_id} while the request runs.
    task_id: str | None = None


class ImportFolderRequest(BaseModel):
    path: str
    recursive: bool = False


class AnalysisRequest(BaseModel):
    job_id: str
    input_layer_id: str
    indices: list[str] | None = None
    dimensions: list[str] | None = None
    dataset: str | None = "mapillary"
    task: str | None = "semantic"
    task_id: str | None = None


class ImportProviderResponse(BaseModel):
    job_id: str
    provider: Provider
    status: str
    output_layer: LayerInfo
    point_count: int | None = None
    failed_count: int | None = None
    feature_count: int | None = None
    points_geojson: dict[str, Any] | None = None
    geojson: dict[str, Any] | None = None


class AnalysisResponse(BaseModel):
    job_id: str
    status: str
    result_layer_name: str
    results_geojson: dict[str, Any]
    summary: dict[str, Any]
