import { describe, expect, it } from "vitest";
import type { BuildingFeature } from "../buildings/buildings.types";
import { calculateFigureGroundMetrics } from "./figureGround.utils";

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
    expect(metrics.solidPercent + metrics.voidPercent).toBe(100);
  });
});
