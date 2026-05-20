import type { Feature, FeatureCollection, Geometry } from "geojson";

export type UrbanSenseLayerStatus = "TEMP" | "RESULT" | "EXPORT";

export type UrbanSenseLayerType =
  | "boundary"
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
  visualizationMetric?: SegmentationMetric;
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
export type TransformMode = "panorama" | "perspective" | "fisheye";
export type ResolutionMode = "low" | "medium" | "high";
export type FovMode = "narrow" | "standard" | "wide";
export type SegmentationMetric = "gvi" | "bvi" | "svi" | "rvi";
export type SegmentationReportMetric = SegmentationMetric | "other";

export type SegmentationSummary = {
  count: number;
  failed_count?: number;
  mean_gvi?: number;
  mean_bvi?: number;
  mean_svi?: number;
  mean_rvi?: number;
  mean_other?: number;
  mean_total?: number;
};

export type SegmentationSample = {
  gvi: number;
  bvi: number;
  svi: number;
  rvi: number;
  other: number;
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
  segmentationSamples?: SegmentationSample[];
  perception?: PerceptionSummary;
  perceptionSamples?: PerceptionSample[];
};
