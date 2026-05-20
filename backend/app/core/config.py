from functools import lru_cache
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_env: str = "development"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000"
    temp_root: Path = BACKEND_ROOT / "tmp" / "urbansense"
    temp_ttl_minutes: int = 60
    max_radius_km: float = 1.2
    max_points_per_job: int = 200
    mapillary_api_key: str | None = None
    enable_kartaview: bool = True
    enable_google_streetview: bool = False
    default_zensvi_device: str = "cpu"
    mock_processing: bool = Field(default=True)

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
