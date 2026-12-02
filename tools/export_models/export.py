"""Export UrbanSense analysis models to ONNX model packages.

Run once on a developer machine; the desktop app only needs onnxruntime.

    uv venv --python 3.12 .venv
    uv pip install --python .venv/bin/python "torch==2.6.*" "torchvision==0.21.*" onnxconverter-common \
        "transformers>=4.45,<5" onnx onnxruntime pillow numpy huggingface_hub
    .venv/bin/python export.py --out ../../dist-models
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path

import torch
from onnxruntime.quantization import QuantType, quantize_dynamic

REPO_ROOT = Path(__file__).resolve().parents[2]

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]

SEGFORMER_REPO = "nvidia/segformer-b2-finetuned-cityscapes-1024-1024"

# metric id -> checkpoint name in seshing/placepulse (same files ZenSVI ClassifierPerception uses)
PERCEPTION_STUDIES = {
    "safety": "safer",
    "lively": "livelier",
    "wealthy": "wealthier",
    "beautiful": "more beautiful",
    "boring": "more boring",
    "depressing": "more depressing",
}
# INT8 drifts too far from the PyTorch scores for these (validate.py: r < 0.9), so keep them at FP16.
FP16_PERCEPTION = {"boring", "depressing"}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_package(package_dir: Path, manifest: dict) -> None:
    model_path = package_dir / "model.onnx"
    manifest["size_bytes"] = model_path.stat().st_size
    manifest["sha256"] = sha256(model_path)
    (package_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"  {package_dir.name}: {manifest['size_bytes'] / 1e6:.1f} MB")


def quantize(fp32_path: Path, out_path: Path, precision: str = "int8") -> None:
    if precision == "fp16":
        import onnx
        from onnxconverter_common import float16

        model = float16.convert_float_to_float16(onnx.load(str(fp32_path)), keep_io_types=True)
        onnx.save(model, str(out_path))
    else:
        quantize_dynamic(str(fp32_path), str(out_path), weight_type=QuantType.QUInt8)
    fp32_path.unlink()


class SegformerLogits(torch.nn.Module):
    def __init__(self, model: torch.nn.Module):
        super().__init__()
        self.model = model

    def forward(self, pixel_values: torch.Tensor) -> torch.Tensor:
        return self.model(pixel_values=pixel_values).logits


def export_segformer(out_root: Path) -> None:
    from transformers import SegformerForSemanticSegmentation

    model = SegformerForSemanticSegmentation.from_pretrained(SEGFORMER_REPO).eval()
    package_dir = out_root / "segmentation-segformer-b2-cityscapes"
    package_dir.mkdir(parents=True, exist_ok=True)
    fp32_path = package_dir / "model.fp32.onnx"
    torch.onnx.export(
        SegformerLogits(model),
        torch.randn(1, 3, 512, 1024),
        str(fp32_path),
        input_names=["pixel_values"],
        output_names=["logits"],
        dynamic_axes={"pixel_values": {0: "batch", 2: "height", 3: "width"}, "logits": {0: "batch", 2: "h4", 3: "w4"}},
        opset_version=17,
    )
    quantize(fp32_path, package_dir / "model.onnx")
    labels = [model.config.id2label[index] for index in range(len(model.config.id2label))]
    write_package(package_dir, {
        "id": package_dir.name,
        "version": "1.0.0",
        "task": "segmentation",
        "dataset": "cityscapes",
        "labels": labels,
        "input": {"layout": "NCHW", "short_side": 512, "max_long_side": 1024, "mean": IMAGENET_MEAN, "std": IMAGENET_STD},
        "license": "NVIDIA SegFormer weights; Cityscapes non-commercial",
        "source": f"https://huggingface.co/{SEGFORMER_REPO}",
    })


def export_perception(out_root: Path) -> None:
    import importlib.util

    from huggingface_hub import hf_hub_download

    # Load the model class from its file directly; importing zensvi.cv pulls in every classifier's dependencies.
    module_path = REPO_ROOT / "libs/ZenSVI-main/src/zensvi/cv/classification/utils/place_pulse.py"
    spec = importlib.util.spec_from_file_location("place_pulse", module_path)
    place_pulse = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(place_pulse)
    PlacePulseClassificationModel = place_pulse.PlacePulseClassificationModel

    for metric, study in PERCEPTION_STUDIES.items():
        checkpoint = hf_hub_download(repo_id="seshing/placepulse", filename=f"{study}.pth")
        model = PlacePulseClassificationModel(num_classes=5)
        model.load_state_dict(torch.load(checkpoint, map_location="cpu", weights_only=False))
        model.eval()
        package_dir = out_root / f"perception-{metric}"
        package_dir.mkdir(parents=True, exist_ok=True)
        fp32_path = package_dir / "model.fp32.onnx"
        torch.onnx.export(
            model,
            torch.randn(1, 3, 224, 224),
            str(fp32_path),
            input_names=["image"],
            output_names=["score"],
            dynamic_axes={"image": {0: "batch"}, "score": {0: "batch"}},
            opset_version=17,
        )
        manifest = {
            "version": "1.0.0",
            "task": "perception",
            "outputs": [metric],
            "input": {"layout": "NCHW", "width": 224, "height": 224, "mean": IMAGENET_MEAN, "std": IMAGENET_STD},
            "license": "Place Pulse 2.0 derived weights; see source",
            "source": "https://huggingface.co/seshing/placepulse",
        }
        # macOS variant: full precision on the Neural Engine/GPU via CoreML (~2 ms/image vs ~45 ms INT8 on CPU).
        coreml_dir = out_root / f"perception-{metric}-coreml"
        coreml_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(fp32_path, coreml_dir / "model.onnx")
        write_package(coreml_dir, {"id": coreml_dir.name, **manifest, "providers": ["CoreMLExecutionProvider", "CPUExecutionProvider"], "batch_size": 16})
        quantize(fp32_path, package_dir / "model.onnx", "fp16" if metric in FP16_PERCEPTION else "int8")
        write_package(package_dir, {"id": package_dir.name, **manifest})


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=REPO_ROOT / "dist-models")
    parser.add_argument("--only", choices=["segmentation", "perception"])
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if args.only in (None, "segmentation"):
        export_segformer(args.out)
    if args.only in (None, "perception"):
        export_perception(args.out)


if __name__ == "__main__":
    main()
