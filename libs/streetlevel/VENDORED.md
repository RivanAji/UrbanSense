# Vendored streetlevel

Copy of [streetlevel](https://github.com/sk-zk/streetlevel) 0.12.13 (MIT, see LICENSE).

UrbanSense patches:
- `geo.py`: `bd09convertor` / `CoordinatesConverter` imported lazily (Baidu only).
- `exif.py`: `pyexiv2` imported lazily (only needed to write EXIF metadata).

Updated 2026-10-29 because Google decommissioned the `GeoPhotoService.SingleImageSearch`
endpoint used by older versions.
