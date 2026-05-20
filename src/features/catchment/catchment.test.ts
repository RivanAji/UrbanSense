import { describe, expect, it } from "vitest";
import {
  calculateCatchmentMetrics,
  createCatchmentCircle,
  kilometersToMeters,
  radiusToWalkTime
} from "./catchment.utils";

describe("catchment utilities", () => {
  it("converts kilometers to meters", () => {
    expect(kilometersToMeters(0.3)).toBe(300);
  });

  it("converts kilometer radius to walk time at 3mph", () => {
    expect(radiusToWalkTime(0.3)).toBeCloseTo(3.73, 2);
    expect(radiusToWalkTime(1.2)).toBeCloseTo(14.91, 2);
  });

  it("creates catchment metrics with positive area", () => {
    const circle = createCatchmentCircle({ lng: -73.99, lat: 40.74 }, 0.3);
    const metrics = calculateCatchmentMetrics(circle, 0.3);

    expect(metrics.catchmentAreaSqMeters).toBeGreaterThan(0);
    expect(metrics.walkTimeMinutes).toBeCloseTo(3.73, 2);
  });
});
