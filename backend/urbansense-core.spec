# PyInstaller spec for the desktop sidecar.  Build from backend/:
#     pyinstaller --noconfirm urbansense-core.spec
# Output: backend/dist/urbansense-core/ (onedir: faster start, fewer antivirus false positives).
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules, copy_metadata

backend = Path(SPECPATH)
repo = backend.parent
zensvi_src = repo / "libs" / "ZenSVI-main" / "src"
libs = repo / "libs"
default_model = "segmentation-segformer-b2-cityscapes"
# Rust ports built by `rust-anything build`; app/geometry falls back to Python when one is missing.
rust_ports = [path.parent for path in sorted((backend / "rust").glob("*/python/*/_native*"))]

hiddenimports = (
    collect_submodules("app")
    + collect_submodules("uvicorn")
    + collect_submodules("streetlevel.streetview")
    + ["streetlevel", "streetlevel.geo", "streetlevel.exif", "zensvi", "zensvi.utils", "zensvi.utils.log", "scipy.spatial.transform"]
    + collect_submodules("osmium")
    + collect_submodules("zensvi.download")
    + [f"{port.name}{suffix}" for port in rust_ports for suffix in ("", "._native")]
)

datas = [
    (str(repo / "dist-models" / default_model), f"dist-models/{default_model}"),
    *collect_data_files("pyproj"),
    *collect_data_files("osmnx"),
    # Read with importlib.metadata.version() at import time by osmnx / the downloaders.
    *[entry for name in ("osmnx", "geopandas", "requests", "tqdm", "huggingface_hub") for entry in copy_metadata(name)],
]

# Training / CV stacks are not part of the core; the optional engine brings them.
excludes = [
    "torch", "torchvision", "torchaudio", "transformers", "pytorch_lightning", "lightning",
    "tensorflow", "jax", "sklearn", "matplotlib", "IPython", "jupyter", "notebook",
    "zensvi.cv", "zensvi.transform", "zensvi.visualization", "tkinter", "pytest",
    "hf_xet",
]

a = Analysis(
    [str(backend / "sidecar.py")],
    pathex=[str(backend), str(zensvi_src), str(libs), *(str(port.parent) for port in rust_ports)],
    hiddenimports=hiddenimports,
    datas=datas,
    excludes=excludes,
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="urbansense-core", console=True, upx=False)
coll = COLLECT(exe, a.binaries, a.datas, name="urbansense-core", upx=False)
