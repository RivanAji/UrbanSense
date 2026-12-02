import os
import sys
from functools import lru_cache
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]
# PyInstaller unpacks bundled data next to the executable (sys._MEIPASS); in dev the repo root holds dist-models/.
BUNDLE_ROOT = Path(getattr(sys, "_MEIPASS", BACKEND_ROOT.parent))


def default_data_root() -> Path:
    if os.environ.get("URBANSENSE_DATA_DIR"):
        return Path(os.environ["URBANSENSE_DATA_DIR"])
    return BACKEND_ROOT / "tmp"


class Settings(BaseSettings):
    app_env: str = "development"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000"
    data_root: Path = Field(default_factory=default_data_root)
    temp_root: Path | None = None
    models_root: Path | None = None
    bundled_models_root: Path | None = BUNDLE_ROOT / "dist-models"
    model_base_url: str = "https://github.com/RivanAji/UrbanSense/releases/download/models-v1"
    auto_download_models: bool = True
    # Set by the desktop shell; when present every /api request must send it as X-UrbanSense-Token.
    api_token: str | None = None
    temp_ttl_minutes: int = 60
    max_radius_km: float = 1.2
    max_points_per_job: int = 1000
    max_photos_per_folder: int = 5000
    # Street View: only accept a panorama this close to the sample point; farther ones show a different street.
    svi_search_radius_m: int = 50
    mapillary_api_key: str | None = None
    enable_kartaview: bool = True
    enable_google_streetview: bool = False
    default_zensvi_device: str = "cpu"
    mock_processing: bool = Field(default=True)

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    def model_post_init(self, __context) -> None:
        if self.temp_root is None:
            self.temp_root = self.data_root / "urbansense"
        if self.models_root is None:
            self.models_root = self.data_root / "models"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
