import bbox from "@turf/bbox";
import sampleBuildingsText from "../../data/sample-buildings.geojson?raw";
import { ENABLE_SAMPLE_DATA_FALLBACK, OVERPASS_API_URL } from "../../lib/constants";
import { bboxToOverpassBounds } from "../../lib/geo";
import type { CatchmentCircle } from "../catchment/catchment.types";
import type { BuildingFeature } from "./buildings.types";
import { overpassToBuildingFeatures } from "./buildings.utils";

const buildingCache = new Map<string, BuildingFeature[]>();
const sampleBuildings = JSON.parse(sampleBuildingsText) as { features: BuildingFeature[] };
const BUILDING_REQUEST_TIMEOUT_MS = 25_000;

export type BuildingFetchResult = {
  buildings: BuildingFeature[];
  source: "osm" | "sample";
  error: string | null;
};

export async function fetchBuildingsForCatchment(
  catchmentCircle: CatchmentCircle,
  signal: AbortSignal
): Promise<BuildingFetchResult> {
  const bounds = bbox(catchmentCircle);
  const cacheKey = bounds.map((value) => value.toFixed(3)).join(",");

  if (buildingCache.has(cacheKey)) {
    return {
      buildings: buildingCache.get(cacheKey) ?? [],
      source: "osm",
      error: null
    };
  }

  try {
    const query = buildOverpassBuildingQuery(bboxToOverpassBounds(bounds));
    const response = await fetchWithTimeout(
      OVERPASS_API_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: new URLSearchParams({ data: query }),
        signal
      },
      BUILDING_REQUEST_TIMEOUT_MS
    );

    if (!response.ok) {
      throw new Error(`Overpass responded with ${response.status}`);
    }

    const data = await response.json();
    const buildings = overpassToBuildingFeatures(data);
    buildingCache.set(cacheKey, buildings);

    return {
      buildings,
      source: "osm",
      error: null
    };
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }

    if (!ENABLE_SAMPLE_DATA_FALLBACK) {
      return {
        buildings: [],
        source: "osm",
        error: error instanceof Error ? error.message : "Building data failed to load"
      };
    }

    return {
      buildings: sampleBuildings.features as BuildingFeature[],
      source: "sample",
      error: "Using sample building data"
    };
  }
}

function buildOverpassBuildingQuery(bounds: string): string {
  return `
    [out:json][timeout:25];
    (
      way["building"](${bounds});
    );
    out body;
    >;
    out skel qt;
  `;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  let timeoutId: number | undefined;

  try {
    return await Promise.race([
      fetch(input, init),
      new Promise<Response>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          reject(new Error("Building data request timed out"));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }
}
