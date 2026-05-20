import type { FeatureCollection } from "geojson";
import { URBANSENSE_API_URL } from "../lib/constants";
import type { FovMode, ProviderId, ResolutionMode, TransformMode } from "../features/layers/layers.types";

export type ImportProviderRequest = {
  provider: ProviderId;
  input_layer_id: string;
  input_layer_geojson?: FeatureCollection;
  query?: "building" | "street";
  gs_subset?: "all_data" | "manual_labels" | "train" | "test" | "img_tar";
  api_key?: string;
  transform?: TransformMode;
  resolution?: ResolutionMode;
  fov?: FovMode;
  max_points?: number;
};

export type UploadGeoJsonResponse = {
  feature_count: number;
  layer_type: "boundary" | "point_sample" | "vector";
  geojson: FeatureCollection;
};

export type UploadCsvResponse = {
  point_count: number;
  points_geojson: FeatureCollection;
};

export type ImportProviderResponse = {
  job_id: string;
  provider: ProviderId;
  status: string;
  output_layer: {
    layer_id: string;
    name: string;
    type: "street_imagery" | "vector";
    status: "TEMP" | "RESULT";
    ttl_minutes?: number;
  };
  point_count?: number;
  failed_count?: number;
  feature_count?: number;
  points_geojson?: FeatureCollection;
  geojson?: FeatureCollection;
};

export type AnalysisResponse = {
  job_id: string;
  status: string;
  result_layer_name: string;
  results_geojson: FeatureCollection;
  summary: Record<string, number>;
};

async function postJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  const response = await fetch(`${URBANSENSE_API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const message = await response.text();
    let detail: string | undefined;
    try {
      const parsed = JSON.parse(message) as { detail?: unknown };
      detail = typeof parsed.detail === "string" ? parsed.detail : undefined;
    } catch {
      detail = undefined;
    }
    throw new Error(detail || message || `UrbanSense backend responded with ${response.status}`);
  }

  return response.json() as Promise<TResponse>;
}

export function importProvider(request: ImportProviderRequest): Promise<ImportProviderResponse> {
  return postJson<ImportProviderResponse>("/api/import/provider", request);
}

async function postFile<TResponse>(path: string, file: File): Promise<TResponse> {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch(`${URBANSENSE_API_URL}${path}`, {
    method: "POST",
    body
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `UrbanSense backend responded with ${response.status}`);
  }

  return response.json() as Promise<TResponse>;
}

export function uploadCsv(file: File): Promise<UploadCsvResponse> {
  return postFile<UploadCsvResponse>("/api/sampling/upload-csv", file);
}

export function uploadGeoJson(file: File): Promise<UploadGeoJsonResponse> {
  return postFile<UploadGeoJsonResponse>("/api/sampling/upload-geojson", file);
}

export function runSegmentation(jobId: string, inputLayerId: string): Promise<AnalysisResponse> {
  return postJson<AnalysisResponse>("/api/analysis/segmentation", {
    job_id: jobId,
    input_layer_id: inputLayerId,
    indices: ["gvi", "bvi", "svi", "rvi"],
    dataset: "mapillary",
    task: "semantic"
  });
}

export function runPerception(jobId: string, inputLayerId: string): Promise<AnalysisResponse> {
  return postJson<AnalysisResponse>("/api/analysis/perception", {
    job_id: jobId,
    input_layer_id: inputLayerId,
    dimensions: ["safety", "lively", "beautiful", "wealthy", "boring", "depressing"]
  });
}

export function exportUrl(jobId: string | undefined, format: "csv" | "geojson"): string {
  return jobId ? `${URBANSENSE_API_URL}/api/export/${jobId}.${format}` : "#";
}
