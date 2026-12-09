"""Every ViewPicker filter must reach the cut images, not just the request body."""
from pathlib import Path
import sys

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.provider_adapters import transform_google_images

RESULT = {"sample_id": "P001", "lat": -6.2, "lon": 106.8, "pano_heading": 30.0, "status": "OK"}


def make_panorama(tmp_path: Path, width: int = 1024) -> Path:
    """A 2:1 panorama whose colour varies with heading, so a wrong cut is visible."""
    raw_dir = tmp_path / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    columns = np.linspace(0, 255, width, dtype=np.uint8)
    panorama = np.repeat(columns[None, :], width // 2, axis=0)
    cv2.imwrite(str(raw_dir / "P001.jpg"), cv2.cvtColor(panorama, cv2.COLOR_GRAY2BGR))
    return raw_dir


def run(tmp_path: Path, **view):
    make_panorama(tmp_path)
    base = {"metric": "view_index", "zoom": 1, "projection": "perspective", "headings": [0.0, 90.0, 180.0, 270.0],
            "follow_road": False, "pitches": [0.0], "include_zenith": False, "stitch": False,
            "fov": 90.0, "aspect": "1:1", "width": 128}
    previews = transform_google_images(tmp_path, {**base, **view}, results=[RESULT])
    return previews.get("P001", [])


def size_of(view: dict) -> tuple[int, int]:
    image = cv2.imread(view["path"])
    return image.shape[1], image.shape[0]


def test_directions_and_pitches_multiply(tmp_path):
    views = run(tmp_path, headings=[0.0, 120.0, 240.0], pitches=[-30.0, 0.0, 30.0])
    assert len(views) == 9
    assert {round(view["heading"]) for view in views} == {0, 120, 240}
    assert {view["pitch"] for view in views} == {-30.0, 0.0, 30.0}


def test_single_direction(tmp_path):
    views = run(tmp_path, headings=[0.0])
    assert len(views) == 1 and round(views[0]["heading"]) == 0


def test_follow_road_gives_both_sides(tmp_path):
    views = run(tmp_path, follow_road=True)
    assert len(views) == 2
    # 90° either side of the 30° panorama heading.
    assert {round(view["heading"]) for view in views} == {120, 300}


def test_zenith_adds_one_upward_view(tmp_path):
    views = run(tmp_path, include_zenith=True)
    assert len(views) == 5
    assert [view["pitch"] for view in views].count(90.0) == 1


def test_stitch_joins_into_one_strip(tmp_path):
    views = run(tmp_path, stitch=True, width=128)
    assert len(views) == 1 and views[0]["view"] == "projected_panorama"
    assert size_of(views[0]) == (512, 128)


def test_stitch_with_zenith_keeps_the_up_view_separate(tmp_path):
    views = run(tmp_path, stitch=True, include_zenith=True)
    assert [view["view"] for view in views] == ["projected_panorama", "perspective"]


def test_aspect_sets_the_image_shape(tmp_path):
    assert size_of(run(tmp_path, aspect="1:1", width=240)[0]) == (240, 240)
    assert size_of(run(tmp_path, aspect="4:3", width=240)[0]) == (240, 180)
    assert size_of(run(tmp_path, aspect="16:9", width=240)[0]) == (240, 135)


def test_width_sets_the_saved_size(tmp_path):
    assert size_of(run(tmp_path, width=256)[0]) == (256, 256)
    assert size_of(run(tmp_path, width=400)[0]) == (400, 400)


def test_fov_changes_what_is_inside_one_view(tmp_path):
    narrow = cv2.imread(run(tmp_path, headings=[90.0], fov=30.0, width=128)[0]["path"])
    wide = cv2.imread(run(tmp_path, headings=[90.0], fov=120.0, width=128)[0]["path"])
    # The panorama is a horizontal ramp, so a wider view spans a wider range of greys.
    assert np.ptp(wide[64]) > np.ptp(narrow[64]) * 2


def test_whole_panorama_keeps_two_to_one(tmp_path):
    views = run(tmp_path, projection="equirectangular", width=512, aspect="2:1")
    assert len(views) == 1 and views[0]["view"] == "panorama"
    assert size_of(views[0]) == (512, 256)


def test_fisheye_is_square(tmp_path):
    views = run(tmp_path, projection="fisheye", metric="view_factor", width=200)
    assert len(views) == 1 and views[0]["view"] == "fisheye"
    assert size_of(views[0]) == (200, 200)
