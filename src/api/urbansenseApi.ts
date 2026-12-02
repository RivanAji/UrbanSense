import type { FeatureCollection } from "geojson";
import { URBANSENSE_API_URL, apiHeaders, withApiToken } from "../lib/constants";
import type { FovMode, ProviderId, ResolutionMode, TransformMode, ViewSettings } from "../features/layers/layers.types";

export type OsmSource = "auto" | "overpass" | "geofabrik";

export type ImportProviderRequest = {
  provider: ProviderId;
  input_layer_id: string;
  input_layer_geojson?: FeatureCollection;
  query?: "building" | "street";
  osm_source?: OsmSource;
  gs_subset?: "all_data" | "manual_labels" | "train" | "test" | "img_tar";
  api_key?: string;
  transform?: TransformMode;
  resolution?: ResolutionMode;
  fov?: FovMode;
  view?: ViewSettings;
  max_points?: number;
  task_id?: string;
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
    headers: apiHeaders({ "Content-Type": "application/json" }),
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
    headers: apiHeaders(),
    body
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `UrbanSense backend responded with ${response.status}`);
  }

  return response.json() as Promise<TResponse>;
}

export type ImportFolderResponse = {
  job_id: string;
  layer_id: string;
  folder: string;
  photo_count: number;
  points_geojson: FeatureCollection;
};

export function importPhotoFolder(path: string, recursive: boolean): Promise<ImportFolderResponse> {
  return postJson<ImportFolderResponse>("/api/import/folder", { path, recursive });
}

export function uploadCsv(file: File): Promise<UploadCsvResponse> {
  return postFile<UploadCsvResponse>("/api/sampling/upload-csv", file);
}

export function uploadGeoJson(file: File): Promise<UploadGeoJsonResponse> {
  return postFile<UploadGeoJsonResponse>("/api/sampling/upload-geojson", file);
}

export function runSegmentation(jobId: string, inputLayerId: string, taskId?: string): Promise<AnalysisResponse> {
  return postJson<AnalysisResponse>("/api/analysis/segmentation", {
    job_id: jobId,
    input_layer_id: inputLayerId,
    task_id: taskId,
    indices: ["gvi", "bvi", "svi", "rvi"],
    dataset: "mapillary",
    task: "semantic"
  });
}

export function runPerception(jobId: string, inputLayerId: string, taskId?: string): Promise<AnalysisResponse> {
  return postJson<AnalysisResponse>("/api/analysis/perception", {
    job_id: jobId,
    input_layer_id: inputLayerId,
    task_id: taskId,
    dimensions: ["safety", "lively", "beautiful", "wealthy", "boring", "depressing"]
  });
}

export type TaskProgress = {
  message: string | null;
  done: number | null;
  total: number | null;
};

export async function fetchProgress(taskId: string): Promise<TaskProgress> {
  const response = await fetch(`${URBANSENSE_API_URL}/api/progress/${encodeURIComponent(taskId)}`, { headers: apiHeaders() });
  return response.json() as Promise<TaskProgress>;
}

export function exportUrl(jobId: string | undefined, format: "csv" | "geojson"): string {
  return jobId ? withApiToken(`${URBANSENSE_API_URL}/api/export/${jobId}.${format}`) : "#";
}
