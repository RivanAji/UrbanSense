import io
import json
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import model_store
from app.core.config import get_settings

MODEL_ID = model_store.PERCEPTION_MODEL_IDS["lively"]


def build_store(tmp_path: Path) -> model_store.ModelStore:
    settings = get_settings()
    settings.models_root = tmp_path / "models"
    return model_store.ModelStore(settings)


def serve(monkeypatch, manifest: dict, body: bytes) -> None:
    monkeypatch.setattr(model_store, "fetch", lambda url: json.dumps(manifest).encode())
    monkeypatch.setattr(
        model_store.urllib.request,
        "urlopen",
        lambda url, timeout=0: io.BytesIO(body),
    )


def test_truncated_download_is_reported(tmp_path, monkeypatch):
    store = build_store(tmp_path)
    serve(monkeypatch, {"size_bytes": 1000, "task": "perception"}, b"x" * 400)
    with pytest.raises(HTTPException) as error:
        store.download(MODEL_ID)
    assert error.value.status_code == 502
    assert "stopped at" in error.value.detail
    assert not list(store.root.glob(".*partial")), "the failed attempt left files behind"


def test_complete_download_is_installed(tmp_path, monkeypatch):
    store = build_store(tmp_path)
    body = b"y" * 128
    serve(monkeypatch, {"size_bytes": len(body), "sha256": model_store.hashlib.sha256(body).hexdigest()}, body)
    target = store.download(MODEL_ID)
    assert (target / "model.onnx").read_bytes() == body
    assert json.loads((target / "manifest.json").read_text())["size_bytes"] == len(body)
