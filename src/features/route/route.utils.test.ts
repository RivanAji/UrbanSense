import { describe, expect, it } from "vitest";
import { projectOntoRoute, routeLine } from "./route.utils";

describe("projectOntoRoute", () => {
  it("returns distance along the route in km and offset in meters", () => {
    // About 1.11 km along the equator.
    const line = routeLine([[0, 0], [0.01, 0]])!;
    const start = projectOntoRoute(line, [0, 0]);
    const middle = projectOntoRoute(line, [0.005, 0.0001]);
    const end = projectOntoRoute(line, [0.01, 0]);
    expect(start.km).toBeCloseTo(0, 3);
    expect(middle.km).toBeCloseTo(0.556, 2);
    expect(middle.offsetMeters).toBeGreaterThan(5);
    expect(middle.offsetMeters).toBeLessThan(20);
    expect(end.km).toBeCloseTo(1.112, 2);
  });
});
