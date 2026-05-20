# read version from installed package
from importlib.metadata import PackageNotFoundError, version

try:
    __version__ = version("zensvi")
except PackageNotFoundError:
    __version__ = "local"
