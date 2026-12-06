import { buffer, length, lineString, nearestPointOnLine, point } from "@turf/turf";
import type { Feature, FeatureCollection, LineString, MultiPolygon, Polygon, Position } from "geojson";

export const DEFAULT_CORRIDOR_METERS = 50;
export const MIN_CORRIDOR_METERS = 10;
export const MAX_CORRIDOR_METERS = 300;

export function routeLine(coordinates: Position[]): Feature<LineString> | null {
  return coordinates.length >= 2 ? lineString(coordinates, { name: "Route" }) : null;
}

export function routeLengthKm(coordinates: Position[]): number {
  const line = routeLine(coordinates);
  return line ? length(line, { units: "kilometers" }) : 0;
}

/** The study area of a route: a corridor `corridorMeters` wide on each side of the line. */
export function routeCorridor(coordinates: Position[], corridorMeters: number): Feature<Polygon | MultiPolygon> | null {
  const line = routeLine(coordinates);
  if (!line) return null;
  const corridor = buffer(line, corridorMeters, { units: "meters", steps: 8 });
  return corridor ? (corridor as Feature<Polygon | MultiPolygon>) : null;
}

/** The route as map features: the line, its vertices, and labelled start (A) and end (B) points. */
export function routeFeatures(coordinates: Position[]): FeatureCollection {
  const features: FeatureCollection["features"] = [];
  const line = routeLine(coordinates);
  if (line) features.push({ ...line, properties: { role: "line", length_km: Number(routeLengthKm(coordinates).toFixed(3)) } });
  coordinates.forEach((coordinate, index) => {
    const role = index === 0 ? "start" : index === coordinates.length - 1 && index > 0 ? "end" : "vertex";
    features.push(point(coordinate, { role, label: role === "start" ? "A" : role === "end" ? "B" : "" }));
  });
  return { type: "FeatureCollection", features };
}

/** Kilometres from the start of the route to where `coordinate` projects onto it. */
export function distanceAlongRoute(coordinates: Position[], coordinate: Position): number | null {
  const line = routeLine(coordinates);
  if (!line) return null;
  const nearest = nearestPointOnLine(line, point(coordinate), { units: "kilometers" });
  return nearest.properties.totalDistance ?? null;
}

/** Where `coordinate` falls along the route: km from the start, and metres off the line. */
export function projectOntoRoute(line: Feature<LineString>, coordinate: Position): { km: number; offsetMeters: number } {
  const nearest = nearestPointOnLine(line, point(coordinate), { units: "kilometers" });
  return { km: nearest.properties.totalDistance, offsetMeters: nearest.properties.pointDistance * 1000 };
}
