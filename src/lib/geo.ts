import type { BBox, Feature, Point } from "geojson";

export type LngLat = {
  lng: number;
  lat: number;
};

export function bboxToOverpassBounds(bbox: BBox): string {
  const [west, south, east, north] = bbox;
  return `${south},${west},${north},${east}`;
}

export function pointFeature(center: LngLat): Feature<Point> {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Point",
      coordinates: [center.lng, center.lat]
    }
  };
}
