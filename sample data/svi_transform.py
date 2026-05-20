from __future__ import annotations

import cv2
import numpy as np


def resize_panorama(img: np.ndarray, width: int | None = None, height: int | None = None) -> np.ndarray:
    if width is None and height is None:
        raise ValueError("width atau height harus diisi.")

    src_h, src_w = img.shape[:2]
    if width is None:
        scale = height / src_h
        width = int(src_w * scale)
    elif height is None:
        scale = width / src_w
        height = int(src_h * scale)

    return cv2.resize(img, (int(width), int(height)), interpolation=cv2.INTER_LINEAR)


def _rotation_matrix(heading: float, pitch: float, roll: float) -> np.ndarray:
    yaw = np.deg2rad(heading)
    pitch_rad = np.deg2rad(pitch)
    roll_rad = np.deg2rad(roll)

    rot_yaw = np.array(
        [
            [np.cos(yaw), 0.0, np.sin(yaw)],
            [0.0, 1.0, 0.0],
            [-np.sin(yaw), 0.0, np.cos(yaw)],
        ]
    )
    rot_pitch = np.array(
        [
            [1.0, 0.0, 0.0],
            [0.0, np.cos(pitch_rad), -np.sin(pitch_rad)],
            [0.0, np.sin(pitch_rad), np.cos(pitch_rad)],
        ]
    )
    rot_roll = np.array(
        [
            [np.cos(roll_rad), -np.sin(roll_rad), 0.0],
            [np.sin(roll_rad), np.cos(roll_rad), 0.0],
            [0.0, 0.0, 1.0],
        ]
    )
    return rot_yaw @ rot_pitch @ rot_roll


def equirectangular_to_perspective(
    img: np.ndarray,
    hfov: float,
    vfov: float,
    heading: float,
    out_hw: tuple[int, int],
    pitch: float = 0.0,
    roll: float = 0.0,
) -> np.ndarray:
    src_h, src_w = img.shape[:2]
    out_h, out_w = out_hw

    hfov_rad = np.deg2rad(hfov)
    vfov_rad = np.deg2rad(vfov)

    x = np.linspace(-np.tan(hfov_rad / 2), np.tan(hfov_rad / 2), out_w, dtype=np.float32)
    y = np.linspace(np.tan(vfov_rad / 2), -np.tan(vfov_rad / 2), out_h, dtype=np.float32)
    grid_x, grid_y = np.meshgrid(x, y)
    grid_z = np.ones_like(grid_x)

    rays = np.stack((grid_x, grid_y, grid_z), axis=-1)
    rays /= np.linalg.norm(rays, axis=-1, keepdims=True)

    rotation = _rotation_matrix(heading=heading, pitch=pitch, roll=roll)
    rotated = rays @ rotation.T

    lon = np.arctan2(rotated[..., 0], rotated[..., 2])
    lat = np.arcsin(np.clip(rotated[..., 1], -1.0, 1.0))

    map_x = ((lon / (2 * np.pi)) + 0.5) * (src_w - 1)
    map_y = (0.5 - (lat / np.pi)) * (src_h - 1)

    return cv2.remap(
        img,
        map_x.astype(np.float32),
        map_y.astype(np.float32),
        cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_WRAP,
    )


def create_flat_360(
    img: np.ndarray,
    hfov: float,
    vfov: float,
    headings: list[int],
    out_hw: tuple[int, int],
) -> np.ndarray:
    views = [
        equirectangular_to_perspective(
            img,
            hfov=hfov,
            vfov=vfov,
            heading=heading,
            out_hw=out_hw,
        )
        for heading in headings
    ]
    return np.hstack(views)


def create_perspective_views(
    img: np.ndarray,
    hfov: float,
    vfov: float,
    headings: list[int],
    out_hw: tuple[int, int],
    pitch: float = 0.0,
    roll: float = 0.0,
) -> dict[int, np.ndarray]:
    return {
        heading: equirectangular_to_perspective(
            img,
            hfov=hfov,
            vfov=vfov,
            heading=heading,
            pitch=pitch,
            roll=roll,
            out_hw=out_hw,
        )
        for heading in headings
    }


def equirectangular_to_bird_eye(
    img: np.ndarray,
    output_size: int = 1024,
    hemisphere: str = "lower",
) -> np.ndarray:
    if hemisphere not in {"lower", "upper"}:
        raise ValueError("hemisphere harus 'lower' atau 'upper'.")

    src_h, src_w = img.shape[:2]
    coords = np.linspace(-1.0, 1.0, output_size, dtype=np.float32)
    grid_x, grid_y = np.meshgrid(coords, coords)

    radius = np.sqrt(grid_x**2 + grid_y**2)
    azimuth = np.arctan2(grid_x, -grid_y)

    polar = np.clip(radius, 0.0, 1.0) * (np.pi / 2.0)
    if hemisphere == "lower":
        lat = -np.pi / 2.0 + polar
    else:
        lat = np.pi / 2.0 - polar

    lon = azimuth
    map_x = ((lon / (2 * np.pi)) + 0.5) * (src_w - 1)
    map_y = (0.5 - (lat / np.pi)) * (src_h - 1)

    warped = cv2.remap(
        img,
        map_x.astype(np.float32),
        map_y.astype(np.float32),
        cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_WRAP,
    )

    mask = (radius <= 1.0).astype(np.uint8)
    return cv2.bitwise_and(warped, warped, mask=mask)
