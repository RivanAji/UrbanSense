import { describe, expect, it } from "vitest";
import { createCatchmentCircle } from "../catchment/catchment.utils";
import type { BuildingFeature } from "./buildings.types";
import { filterBuildingsInsideCatchment } from "./buildings.utils";

const insideBuilding: BuildingFeature = {
  type: "Feature",
  properties: { source: "sample" },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [-73.9901, 40.7401],
        [-73.9899, 40.7401],
        [-73.9899, 40.7399],
        [-73.9901, 40.7399],
        [-73.9901, 40.7401]
      ]
    ]
  }
};

const outsideBuilding: BuildingFeature = {
  type: "Feature",
  properties: { source: "sample" },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [-74.02, 40.77],
        [-74.019, 40.77],
        [-74.019, 40.769],
        [-74.02, 40.769],
        [-74.02, 40.77]
      ]
    ]
  }
};

describe("building utilities", () => {
  it("filters buildings outside catchment", () => {
    const catchment = createCatchmentCircle({ lng: -73.99, lat: 40.74 }, 0.3);
    const result = filterBuildingsInsideCatchment([insideBuilding, outsideBuilding], catchment);

    expect(result).toEqual([insideBuilding]);
  });
});
