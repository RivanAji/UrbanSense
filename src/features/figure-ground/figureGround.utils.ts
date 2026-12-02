import { area, booleanContains, booleanDisjoint, featureCollection, intersect } from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { FigureGroundMetrics } from "./figureGround.types";

const STOREY_HEIGHT_METERS = 3;

type Footprint = Feature<Polygon | MultiPolygon>;

// building:levels first, then height / 3 m; null when OSM has neither.
export function buildingLevels(properties: Record<string, unknown> | null | undefined): number | null {
  const levels = Number.parseFloat(String(properties?.["building:levels"] ?? ""));
  if (Number.isFinite(levels) && levels > 0) return levels;
  const height = Number.parseFloat(String(properties?.height ?? ""));
  if (Number.isFinite(height) && height > 0) return Math.max(1, Math.round(height / STOREY_HEIGHT_METERS));
  return null;
}

// Buildings are cut to the site so a block straddling the edge only counts the part inside.
export function clipToSite(buildings: Footprint[], site: Feature<Polygon | MultiPolygon>): Footprint[] {
  const clipped: Footprint[] = [];
  for (const building of buildings) {
    if (!building.geometry || !["Polygon", "MultiPolygon"].includes(building.geometry.type)) continue;
    if (booleanDisjoint(building, site)) continue;
    if (building.geometry.type === "Polygon" && booleanContains(site, building)) {
      clipped.push(building);
      continue;
    }
    const part = intersect(featureCollection([site, building]));
    if (part) clipped.push({ ...part, properties: building.properties });
  }
  return clipped;
}

export function calculateFigureGroundMetrics(buildings: Footprint[], siteAreaSqMeters: number): FigureGroundMetrics {
  let footprintAreaSqMeters = 0;
  let grossFloorAreaSqMeters = 0;
  let levelsKnown = 0;
  for (const building of buildings) {
    const footprint = area(building);
    const levels = buildingLevels(building.properties);
    if (levels !== null) levelsKnown += 1;
    footprintAreaSqMeters += footprint;
    grossFloorAreaSqMeters += footprint * (levels ?? 1);
  }
  const gsi = siteAreaSqMeters > 0 ? Math.min(footprintAreaSqMeters / siteAreaSqMeters, 1) : 0;
  const fsi = siteAreaSqMeters > 0 ? grossFloorAreaSqMeters / siteAreaSqMeters : 0;
  const solidPercent = Math.round(gsi * 1000) / 10;
  return {
    siteAreaSqMeters,
    buildingCount: buildings.length,
    footprintAreaSqMeters,
    grossFloorAreaSqMeters,
    solidPercent,
    voidPercent: Math.round((100 - solidPercent) * 10) / 10,
    gsi,
    fsi,
    osr: fsi > 0 ? (1 - gsi) / fsi : null,
    layers: gsi > 0 ? fsi / gsi : null,
    buildingsPerHectare: siteAreaSqMeters > 0 ? buildings.length / (siteAreaSqMeters / 10_000) : 0,
    meanFootprintSqMeters: buildings.length ? footprintAreaSqMeters / buildings.length : 0,
    levelsKnownPercent: buildings.length ? (levelsKnown / buildings.length) * 100 : 0
  };
}
