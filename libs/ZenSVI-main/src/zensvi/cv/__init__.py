from .segmentation import Segmenter

try:
    from .classification import (
        ClassifierGlare,
        ClassifierLighting,
        ClassifierPanorama,
        ClassifierPerception,
        ClassifierPerceptionViT,
        ClassifierPlaces365,
        ClassifierPlatform,
        ClassifierQuality,
        ClassifierReflection,
        ClassifierViewDirection,
        ClassifierWeather,
    )
except ImportError:
    ClassifierGlare = None
    ClassifierLighting = None
    ClassifierPanorama = None
    ClassifierPerception = None
    ClassifierPerceptionViT = None
    ClassifierPlaces365 = None
    ClassifierPlatform = None
    ClassifierQuality = None
    ClassifierReflection = None
    ClassifierViewDirection = None
    ClassifierWeather = None

try:
    from .depth_estimation import DepthEstimator
except ImportError:
    DepthEstimator = None

try:
    from .embeddings import Embeddings
except ImportError:
    Embeddings = None

try:
    from .low_level import get_low_level_features
except ImportError:
    get_low_level_features = None

try:
    from .object_detection import ObjectDetector
except ImportError:
    ObjectDetector = None

__all__ = [
    # Classification models
    "ClassifierGlare",
    "ClassifierLighting",
    "ClassifierPanorama",
    "ClassifierPerception",
    "ClassifierPerceptionViT",
    "ClassifierPlaces365",
    "ClassifierPlatform",
    "ClassifierQuality",
    "ClassifierReflection",
    "ClassifierViewDirection",
    "ClassifierWeather",
    # Depth estimation
    "DepthEstimator",
    # Embeddings
    "Embeddings",
    # Low level features
    "get_low_level_features",
    # Segmentation
    "Segmenter",
    "ObjectDetector",
]
