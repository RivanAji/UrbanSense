from __future__ import annotations

import csv
from pathlib import Path

import cv2

from svi_config import SVIConfig, TransformOutputs
from svi_download import PanoramaDownload, iter_downloaded_panoramas
from svi_transform import create_flat_360, create_perspective_views, equirectangular_to_bird_eye


def _save_image(path: Path, image) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), image)


def _save_outputs(download: PanoramaDownload, config: SVIConfig, outputs: TransformOutputs) -> None:
    base_name = download.pano_id
    output_dir = config.output_path

    if outputs.save_panorama:
        _save_image(output_dir / f"{base_name}_panorama.jpg", download.image_bgr)

    if outputs.save_flat360:
        flat_360 = create_flat_360(
            download.image_bgr,
            hfov=config.hfov,
            vfov=config.vfov,
            headings=config.headings,
            out_hw=config.perspective_shape,
        )
        _save_image(output_dir / f"{base_name}_flat360.jpg", flat_360)

    if outputs.save_bird_eye:
        bird_eye = equirectangular_to_bird_eye(
            download.image_bgr,
            output_size=outputs.bird_eye_size,
        )
        _save_image(output_dir / f"{base_name}_bird_eye.jpg", bird_eye)

    if outputs.save_perspectives:
        for heading, image in create_perspective_views(
            download.image_bgr,
            hfov=config.hfov,
            vfov=config.vfov,
            headings=config.headings,
            out_hw=config.perspective_shape,
        ).items():
            _save_image(output_dir / f"{base_name}_heading_{heading:03d}.jpg", image)


def _write_metadata_csv(rows: list[list[object]], output_dir: Path) -> Path:
    metadata_path = output_dir / "panorama_metadata.csv"
    with metadata_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "id",
                "pano_id",
                "point_lat",
                "point_lon",
                "pano_lat",
                "pano_lon",
                "used_radius",
            ]
        )
        writer.writerows(rows)
    return metadata_path


def process_geojson(config: SVIConfig, outputs: TransformOutputs | None = None) -> Path:
    outputs = outputs or TransformOutputs()
    config.output_path.mkdir(parents=True, exist_ok=True)

    metadata_rows: list[list[object]] = []
    for download in iter_downloaded_panoramas(config):
        _save_outputs(download, config, outputs)
        metadata_rows.append(download.metadata_row())
        print(f"[{download.point_id}] Output tersimpan.")

    metadata_path = _write_metadata_csv(metadata_rows, config.output_path)
    print("\nSELESAI.")
    print("CSV:", metadata_path)
    return metadata_path
