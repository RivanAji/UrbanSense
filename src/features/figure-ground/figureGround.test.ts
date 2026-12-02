import { describe, expect, it } from "vitest";
import type { BuildingFeature } from "../buildings/buildings.types";
import { area } from "@turf/turf";
import { calculateFigureGroundMetrics, clipToSite } from "./figureGround.utils";

const building: BuildingFeature = {
  type: "Feature",
  properties: { source: "sample" },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [-73.99, 40.74],
        [-73.989, 40.74],
        [-73.989, 40.739],
        [-73.99, 40.739],
        [-73.99, 40.74]
      ]
    ]
  }
};

describe("figure-ground utilities", () => {
  it("handles empty building arrays", () => {
    const metrics = calculateFigureGroundMetrics([], 1000);

    expect(metrics.buildingCount).toBe(0);
    expect(metrics.footprintAreaSqMeters).toBe(0);
    expect(metrics.solidPercent).toBe(0);
    expect(metrics.voidPercent).toBe(100);
  });

  it("calculates normal building arrays", () => {
    const metrics = calculateFigureGroundMetrics([building], 100_000);

    expect(metrics.buildingCount).toBe(1);
    expect(metrics.footprintAreaSqMeters).toBeGreaterThan(0);
    expect(metrics.solidPercent + metrics.voidPercent).toBeCloseTo(100);
  });

  it("uses building:levels for floor space and layers", () => {
    const tall = { ...building, properties: { "building:levels": "4" } } as unknown as BuildingFeature;
    const metrics = calculateFigureGroundMetrics([tall], 100_000);

    expect(metrics.fsi).toBeCloseTo(metrics.gsi * 4);
    expect(metrics.layers).toBeCloseTo(4);
    expect(metrics.levelsKnownPercent).toBe(100);
  });

  it("clips buildings to the site", () => {
    const site: BuildingFeature = {
      ...building,
      geometry: { type: "Polygon", coordinates: [[[-73.99, 40.74], [-73.9895, 40.74], [-73.9895, 40.739], [-73.99, 40.739], [-73.99, 40.74]]] }
    };
    const [clipped] = clipToSite([building], site);

    expect(area(clipped)).toBeCloseTo(area(building) / 2, -1);
  });
});
