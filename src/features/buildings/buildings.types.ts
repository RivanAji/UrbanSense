import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";

export type BuildingFeature = Feature<
  Polygon | MultiPolygon,
  {
    id?: string;
    source?: "osm" | "sample";
  }
>;

export type BuildingFeatureCollection = FeatureCollection<
  Polygon | MultiPolygon,
  BuildingFeature["properties"]
>;

export type BuildingSource = "osm" | "sample";

export type OverpassElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  tags?: Record<string, string>;
};

export type OverpassResponse = {
  elements: OverpassElement[];
};
