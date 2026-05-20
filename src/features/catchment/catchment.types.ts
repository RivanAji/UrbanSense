import type { Feature, Polygon } from "geojson";

export type RadiusKilometers = number;

export type CatchmentMetrics = {
  radiusKilometers: RadiusKilometers;
  walkTimeMinutes: number;
  catchmentAreaSqMeters: number;
};

export type CatchmentCircle = Feature<Polygon>;
