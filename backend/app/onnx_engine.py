from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np

# Cityscapes train-id colours, used for the segmentation overlay preview.
CITYSCAPES_PALETTE = np.array([
    [128, 64, 128], [244, 35, 232], [70, 70, 70], [102, 102, 156], [190, 153, 153],
    [153, 153, 153], [250, 170, 30], [220, 220, 0], [107, 142, 35], [152, 251, 152],
    [70, 130, 180], [220, 20, 60], [255, 0, 0], [0, 0, 142], [0, 0, 70],
    [0, 60, 100], [0, 80, 100], [0, 0, 230], [119, 11, 32],
], dtype=np.uint8)


class ModelPackage:
    def __init__(self, package_dir: Path):
        import onnxruntime as ort

        self.dir = package_dir
        self.manifest: dict[str, Any] = json.loads((package_dir / "manifest.json").read_text())
        options = ort.SessionOptions()
        options.log_severity_level = 3
        available = set(ort.get_available_providers())
        providers = [provider for provider in self.manifest.get("providers", ["CPUExecutionProvider"]) if provider in available]
        self.session = ort.InferenceSession(str(package_dir / "model.onnx"), options, providers=providers or ["CPUExecutionProvider"])
        # Accelerated providers compile for one input shape; keep batches a fixed size.
        self.fixed_batch_size: int | None = self.manifest.get("batch_size")
        self.input_name = self.session.get_inputs()[0].name


@lru_cache(maxsize=8)
def load_package(package_dir: str) -> ModelPackage:
    return ModelPackage(Path(package_dir))


def read_rgb(path: Path) -> np.ndarray:
    image = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"Cannot read image {path.name}")
    return cv2.cvtColor(image, cv2.COLOR_BGR2RGB)


def normalize(rgb: np.ndarray, mean: list[float], std: list[float]) -> np.ndarray:
    tensor = rgb.astype(np.float32) / 255.0
    tensor = (tensor - np.array(mean, dtype=np.float32)) / np.array(std, dtype=np.float32)
    return tensor.transpose(2, 0, 1)[np.newaxis]


def segment_image(package: ModelPackage, path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Return (label map at image resolution, original RGB image)."""
    spec = package.manifest["input"]
    rgb = read_rgb(path)
    height, width = rgb.shape[:2]
    # Never upscale: small views gain no detail and cost ~4x the time (GVI differs by <0.02 at native size).
    scale = min(1.0, spec["short_side"] / min(height, width), spec["max_long_side"] / max(height, width))
    # SegFormer downsamples by 32; keep both sides a multiple of it.
    resized_h = max(32, round(height * scale / 32) * 32)
    resized_w = max(32, round(width * scale / 32) * 32)
    resized = cv2.resize(rgb, (resized_w, resized_h), interpolation=cv2.INTER_AREA)
    logits = package.session.run(None, {package.input_name: normalize(resized, spec["mean"], spec["std"])})[0][0]
    labels = logits.argmax(axis=0).astype(np.uint8)
    return cv2.resize(labels, (width, height), interpolation=cv2.INTER_NEAREST), rgb


def pixel_ratios(label_map: np.ndarray, labels: list[str]) -> dict[str, float]:
    counts = np.bincount(label_map.ravel(), minlength=len(labels))
    total = counts.sum() or 1
    return {labels[index].lower(): float(count / total) for index, count in enumerate(counts) if count}


def overlay(label_map: np.ndarray, rgb: np.ndarray, alpha: float = 0.5) -> np.ndarray:
    colours = CITYSCAPES_PALETTE[np.clip(label_map, 0, len(CITYSCAPES_PALETTE) - 1)]
    blended = (rgb.astype(np.float32) * (1 - alpha) + colours.astype(np.float32) * alpha).astype(np.uint8)
    return cv2.cvtColor(blended, cv2.COLOR_RGB2BGR)


def perception_input(package: ModelPackage, path: Path) -> np.ndarray:
    spec = package.manifest["input"]
    rgb = cv2.resize(read_rgb(path), (spec["width"], spec["height"]), interpolation=cv2.INTER_AREA)
    return normalize(rgb, spec["mean"], spec["std"])


def perception_scores(package: ModelPackage, inputs: np.ndarray, batch_size: int = 16, on_batch=None) -> list[float]:
    """Score a stack of perception_input() tensors, batched for throughput."""
    batch_size = package.fixed_batch_size or batch_size
    scores: list[float] = []
    for start in range(0, len(inputs), batch_size):
        batch = inputs[start:start + batch_size]
        count = len(batch)
        if package.fixed_batch_size and count < batch_size:
            batch = np.concatenate([batch, np.zeros((batch_size - count, *batch.shape[1:]), dtype=batch.dtype)])
        if on_batch:
            on_batch(start, start + count)
        values = np.asarray(package.session.run(None, {package.input_name: batch})[0]).ravel()[:count]
        scores.extend(float(value) for value in values)
    return scores


def perception_score(package: ModelPackage, path: Path) -> float:
    return perception_scores(package, perception_input(package, path))[0]
