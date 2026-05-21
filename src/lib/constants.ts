import type { RadiusKilometers } from "../features/catchment/catchment.types";

export const DEFAULT_CENTER = {
  lng: Number(import.meta.env.VITE_DEFAULT_CENTER_LNG ?? 106.8456),
  lat: Number(import.meta.env.VITE_DEFAULT_CENTER_LAT ?? -6.2088)
};

export const DEFAULT_RADIUS_KILOMETERS: RadiusKilometers = 0.3;
export const MIN_RADIUS_KILOMETERS = 0.3;
export const MAX_RADIUS_KILOMETERS = 1.2;
export const RADIUS_STEP_KILOMETERS = 0.01;
export const WALKING_SPEED_MPH = 3;
export const KILOMETERS_PER_MILE = 1.609344;
export const METERS_PER_KILOMETER = 1000;
export const SQUARE_METERS_PER_ACRE = 4046.8564224;
export const OVERPASS_API_URL =
  import.meta.env.VITE_OVERPASS_API_URL ?? "https://lz4.overpass-api.de/api/interpreter";
export const URBANSENSE_API_URL =
  import.meta.env.VITE_URBANSENSE_API_URL ??
  import.meta.env.VITE_API_BASE_URL ??
  "http://127.0.0.1:8000";
export const MAP_STYLE_URL =
  import.meta.env.VITE_MAP_STYLE_URL ||
  "https://api.maptiler.com/maps/dataviz-v4/style.json?key=EZAnTALl4hggAeXvDP0X";
export const ENABLE_SAMPLE_DATA_FALLBACK =
  import.meta.env.VITE_ENABLE_SAMPLE_DATA_FALLBACK !== "false";
