import type { IndicatorKey } from "../segmentation/indicators";
import type { FigureGroundMetrics } from "../figure-ground/figureGround.types";
import type { Feature, FeatureCollection, Geometry } from "geojson";

export type UrbanSenseLayerStatus = "TEMP" | "RESULT" | "EXPORT";

export type UrbanSenseLayerType =
  | "boundary"
  | "route"
  | "point_sample"
  | "street_imagery"
  | "vector"
  | "heatmap"
  | "segmentation_result"
  | "perception_result";

export type UrbanSenseLayerSource =
  | "csv"
  | "geojson"
  | "osm"
  | "mapillary"
  | "kartaview"
  | "google_streetview"
  | "global_streetscape"
  | "generated"
  | "analysis";

export type UrbanSenseLayer = {
  id: string;
  name: string;
  type: UrbanSenseLayerType;
  status: UrbanSenseLayerStatus;
  visible: boolean;
  source?: UrbanSenseLayerSource;
  geojson: FeatureCollection | Feature<Geometry> | null;
  createdAt: string;
  jobId?: string;
  visualizationMetric?: SegmentationMetric | PerceptionMetric | "cluster";
  /** Set on K-Means result layers: one entry per cluster, in cluster order. */
  clusterProfiles?: Array<{ label: string; size: number; means: Record<string, number> }>;
  /** Hide points whose value of visualizationMetric is below this. */
  minValue?: number;
  /** Indexes the user asked for; a segmentation result carries only these. */
  segmentationMetrics?: SegmentationMetric[];
  perceptionMetrics?: PerceptionMetric[];
  /** 0–1, multiplied into the layer's own paint opacity. */
  opacity?: number;
  heatmapWeightProperty?: string;
};

export type ProcessingStatus =
  | "Idle"
  | "Fetching imagery"
  | "Preparing temporary files"
  | "Running segmentation"
  | "Running perception"
  | "Completed"
  | "Failed";

export type ProviderId = "osm" | "google_streetview" | "mapillary" | "kartaview" | "global_streetscape";
export type TransformMode = "panorama" | "perspective" | "left_right" | "fisheye";
export type ResolutionMode = "low" | "medium" | "high";
export type FovMode = "narrow" | "standard" | "wide";

// Mirrors backend ViewSettings: how each Street View panorama is cut into analysis images.
export type ViewMetric = "view_index" | "view_factor" | "limited_index";
export type ViewAspect = "1:1" | "4:3" | "16:9" | "2:1";
export type ViewSettings = {
  metric: ViewMetric;
  zoom: number;
  projection: "equirectangular" | "perspective" | "fisheye";
  headings: number[];
  follow_road: boolean;
  pitches: number[];
  include_zenith: boolean;
  stitch: boolean;
  fov: number;
  aspect: ViewAspect;
  width: number;
};
export type SegmentationMetric = IndicatorKey;
export type PerceptionMetric = "safety" | "wealthy" | "lively" | "beautiful" | "boring" | "depressing";
export type SegmentationReportMetric = SegmentationMetric | "other";

/** Backend summary: count plus mean_<indicator> and mean_cls_<class> for every reported key. */
export type SegmentationSummary = {
  count: number;
  failed_count?: number;
  [meanKey: `mean_${string}`]: number | undefined;
};

export type PerceptionSummary = {
  count: number;
  failed_count?: number;
  mean_safety?: number;
  mean_lively?: number;
  mean_beautiful?: number;
  mean_wealthy?: number;
  mean_boring?: number;
  mean_depressing?: number;
};

export type PerceptionSample = {
  safety: number;
  lively: number;
  beautiful: number;
  wealthy: number;
  boring: number;
  depressing: number;
};

export type AnalysisReport = {
  jobId?: string;
  source?: string;
  osmQuery?: "building" | "street";
  pointCount: number;
  processedCount: number;
  failedCount: number;
  segmentation?: SegmentationSummary;
  segmentationMetrics?: SegmentationMetric[];
  perception?: PerceptionSummary;
  perceptionSamples?: PerceptionSample[];
  /** Per-point indicator values scaled to 0–1 by each indicator's max (feeds the density chart). */
  segmentationSamples?: Array<Record<string, number>>;
  figureGround?: FigureGroundMetrics;
};
