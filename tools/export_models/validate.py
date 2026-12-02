"""Compare exported ONNX packages against the PyTorch models the prototype used.

    .venv/bin/python validate.py --images <folder of street-view jpgs> --models ../../dist-models
"""
from __future__ import annotations

import argparse
import importlib.util
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from app import onnx_engine  # noqa: E402
from app.provider_adapters import group_segmentation_ratios  # noqa: E402

from export import PERCEPTION_STUDIES, SEGFORMER_REPO  # noqa: E402

INDICES = ["gvi", "bvi", "svi", "rvi"]


def report(name: str, reference: np.ndarray, candidate: np.ndarray) -> None:
    mae = np.abs(reference - candidate).mean()
    corr = np.corrcoef(reference, candidate)[0, 1] if reference.std() > 0 and candidate.std() > 0 else float("nan")
    print(f"  {name:<28} mean abs diff {mae:.4f}   pearson r {corr:.3f}")


def torch_grouped(model, processor, image: Image.Image, labels: list[str]) -> dict[str, float]:
    inputs = processor(images=image, return_tensors="pt")
    with torch.no_grad():
        outputs = model(**inputs)
    label_map = processor.post_process_semantic_segmentation(outputs, target_sizes=[image.size[::-1]])[0].numpy()
    return group_segmentation_ratios(onnx_engine.pixel_ratios(label_map.astype(np.uint8), labels))


def validate_segmentation(images: list[Path], models: Path) -> None:
    from transformers import AutoImageProcessor, Mask2FormerForUniversalSegmentation, SegformerForSemanticSegmentation

    package = onnx_engine.load_package(str(models / "segmentation-segformer-b2-cityscapes"))
    labels = package.manifest["labels"]
    references = {
        "SegFormer-B2 torch fp32": (
            SegformerForSemanticSegmentation.from_pretrained(SEGFORMER_REPO).eval(),
            AutoImageProcessor.from_pretrained(SEGFORMER_REPO),
        ),
        "Mask2Former (prototype)": (
            Mask2FormerForUniversalSegmentation.from_pretrained("facebook/mask2former-swin-tiny-cityscapes-semantic").eval(),
            AutoImageProcessor.from_pretrained("facebook/mask2former-swin-tiny-cityscapes-semantic"),
        ),
    }
    onnx_rows = []
    reference_rows: dict[str, list[dict[str, float]]] = {name: [] for name in references}
    for path in images:
        label_map, _ = onnx_engine.segment_image(package, path)
        onnx_rows.append(group_segmentation_ratios(onnx_engine.pixel_ratios(label_map, labels)))
        image = Image.open(path).convert("RGB")
        for name, (model, processor) in references.items():
            reference_rows[name].append(torch_grouped(model, processor, image, labels))

    for name, rows in reference_rows.items():
        print(f"\nSegmentation: ONNX INT8 SegFormer-B2 vs {name}")
        for index in INDICES:
            report(index, np.array([row[index] for row in rows]), np.array([row[index] for row in onnx_rows]))


def validate_perception(images: list[Path], models: Path) -> None:
    from huggingface_hub import hf_hub_download
    from torchvision import transforms

    spec = importlib.util.spec_from_file_location(
        "place_pulse", REPO_ROOT / "libs/ZenSVI-main/src/zensvi/cv/classification/utils/place_pulse.py"
    )
    place_pulse = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(place_pulse)
    transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    print("\nPerception: ONNX INT8 vs ZenSVI torch fp32 (score scale 1-9)")
    for metric, study in PERCEPTION_STUDIES.items():
        model = place_pulse.PlacePulseClassificationModel(num_classes=5)
        checkpoint = hf_hub_download(repo_id="seshing/placepulse", filename=f"{study}.pth")
        model.load_state_dict(torch.load(checkpoint, map_location="cpu", weights_only=False))
        model.eval()
        package = onnx_engine.load_package(str(models / f"perception-{metric}"))
        reference, candidate = [], []
        for path in images:
            with torch.no_grad():
                reference.append(float(model(transform(Image.open(path).convert("RGB")).unsqueeze(0))[0]))
            candidate.append(onnx_engine.perception_score(package, path))
        report(metric, np.array(reference), np.array(candidate))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--models", type=Path, default=REPO_ROOT / "dist-models")
    parser.add_argument("--limit", type=int, default=20)
    args = parser.parse_args()
    images = sorted(path for path in args.images.iterdir() if path.suffix.lower() in {".jpg", ".jpeg", ".png"})[: args.limit]
    print(f"{len(images)} images from {args.images}")
    validate_segmentation(images, args.models)
    validate_perception(images, args.models)


if __name__ == "__main__":
    main()
