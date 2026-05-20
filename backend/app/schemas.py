from typing import Any, Literal
from pydantic import BaseModel, Field


Provider = Literal["osm", "mapillary", "kartaview", "google_streetview", "global_streetscape"]
LayerType = Literal["boundary", "point_sample", "street_imagery", "vector", "segmentation_result", "perception_result"]
LayerStatus = Literal["TEMP", "RESULT", "EXPORT"]
Transform = Literal["perspective", "panorama", "fisheye"]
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


class ImportProviderRequest(BaseModel):
    provider: Provider
    input_layer_id: str
    input_layer_geojson: dict[str, Any] | None = None
    query: Literal["building", "street"] | None = None
    gs_subset: Literal["all_data", "manual_labels", "train", "test", "img_tar"] | None = "manual_labels"
    api_key: str | None = None
    transform: Transform | None = "perspective"
    resolution: Resolution | None = "low"
    fov: FieldOfView | None = "standard"
    max_points: int | None = Field(default=100, ge=1)
    max_features: int | None = Field(default=5000, ge=1)


class AnalysisRequest(BaseModel):
    job_id: str
    input_layer_id: str
    indices: list[str] | None = None
    dimensions: list[str] | None = None
    dataset: str | None = "mapillary"
    task: str | None = "semantic"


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
