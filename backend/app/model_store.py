from __future__ import annotations

import hashlib
import json
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from .core.config import Settings

SEGMENTATION_MODEL_ID = "segmentation-segformer-b2-cityscapes"
PERCEPTION_METRICS = ["safety", "lively", "wealthy", "beautiful", "boring", "depressing"]


def coreml_available() -> bool:
    if sys.platform != "darwin":
        return False
    import onnxruntime as ort

    return "CoreMLExecutionProvider" in ort.get_available_providers()


# On macOS use the full-precision CoreML packages (about 20x faster than INT8 on CPU); elsewhere INT8.
PERCEPTION_MODEL_IDS = {
    metric: f"perception-{metric}-coreml" if coreml_available() else f"perception-{metric}"
    for metric in PERCEPTION_METRICS
}
KNOWN_MODEL_IDS = [SEGMENTATION_MODEL_ID, *PERCEPTION_MODEL_IDS.values()]


class ModelStore:
    """Model packages live in the user data folder; the default segmentation package also ships with the app."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.root = settings.models_root
        self.root.mkdir(parents=True, exist_ok=True)

    def find(self, model_id: str) -> Path | None:
        for base in (self.root, self.settings.bundled_models_root):
            if base and (base / model_id / "manifest.json").exists() and (base / model_id / "model.onnx").exists():
                return base / model_id
        return None

    def require(self, model_id: str) -> Path:
        path = self.find(model_id)
        if path:
            return path
        if not self.settings.auto_download_models:
            raise HTTPException(status_code=409, detail=f"Model {model_id} is not installed. Download it from Settings.")
        return self.download(model_id)

    def list(self) -> list[dict[str, Any]]:
        models = []
        for model_id in KNOWN_MODEL_IDS:
            path = self.find(model_id)
            manifest = json.loads((path / "manifest.json").read_text()) if path else {}
            models.append({
                "id": model_id,
                "task": manifest.get("task") or model_id.split("-")[0],
                "installed": path is not None,
                "bundled": bool(path and self.settings.bundled_models_root and path.parent == self.settings.bundled_models_root),
                "size_bytes": manifest.get("size_bytes"),
                "license": manifest.get("license"),
            })
        return models

    def download(self, model_id: str) -> Path:
        if model_id not in KNOWN_MODEL_IDS:
            raise HTTPException(status_code=404, detail=f"Unknown model {model_id}")
        base_url = self.settings.model_base_url.rstrip("/")
        self.root.mkdir(parents=True, exist_ok=True)
        staging = Path(tempfile.mkdtemp(prefix=f".{model_id}.", suffix=".partial", dir=self.root))
        try:
            manifest_bytes = fetch(f"{base_url}/{model_id}.json")
            manifest = json.loads(manifest_bytes)
            model_path = staging / "model.onnx"
            with urllib.request.urlopen(f"{base_url}/{model_id}.onnx", timeout=60) as response, model_path.open("wb") as file:
                shutil.copyfileobj(response, file, length=1 << 20)
            expected = manifest.get("size_bytes")
            written = model_path.stat().st_size
            if expected and written != expected:
                raise HTTPException(
                    status_code=502,
                    detail=f"Model {model_id} stopped at {written / 1e6:.0f} MB of {expected / 1e6:.0f} MB. Check the connection and try again.",
                )
            if manifest.get("sha256") and file_sha256(model_path) != manifest["sha256"]:
                raise HTTPException(status_code=502, detail=f"Model {model_id} download is corrupted. Try again.")
            (staging / "manifest.json").write_bytes(manifest_bytes)
        except HTTPException:
            shutil.rmtree(staging, ignore_errors=True)
            raise
        except Exception as error:
            shutil.rmtree(staging, ignore_errors=True)
            raise HTTPException(status_code=502, detail=f"Model {model_id} download failed: {error}") from error
        target = self.root / model_id
        if target.exists():
            shutil.rmtree(target)
        staging.rename(target)
        return target

    def delete(self, model_id: str) -> None:
        target = self.root / model_id
        if target.exists():
            shutil.rmtree(target)


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "UrbanSense/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()
