#!/usr/bin/env bash
# Flatten dist-models/<id>/{model.onnx,manifest.json} into <id>.onnx / <id>.json,
# the layout the app (backend/app/model_store.py) and CI download from the models-v1 release.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SRC="${1:-$REPO_ROOT/dist-models}"
OUT="${2:-$REPO_ROOT/release-models}"

mkdir -p "$OUT"
for package in "$SRC"/*/; do
  id="$(basename "$package")"
  cp "$package/model.onnx" "$OUT/$id.onnx"
  cp "$package/manifest.json" "$OUT/$id.json"
done
ls -lh "$OUT"
echo
echo "Upload with:"
echo "  gh release create models-v1 --title 'UrbanSense model packages v1' --notes 'ONNX model packages' $OUT/*"
