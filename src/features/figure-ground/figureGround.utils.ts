import { area } from "@turf/turf";
import type { BuildingFeature } from "../buildings/buildings.types";
import type { FigureGroundMetrics } from "./figureGround.types";

export function calculateFigureGroundMetrics(
  buildings: BuildingFeature[],
  catchmentAreaSqMeters: number
): FigureGroundMetrics {
  const footprintAreaSqMeters = buildings.reduce((total, building) => total + area(building), 0);
  const solidPercent =
    catchmentAreaSqMeters > 0 ? Math.min((footprintAreaSqMeters / catchmentAreaSqMeters) * 100, 100) : 0;
  const roundedSolid = Math.round(solidPercent);

  return {
    buildingCount: buildings.length,
    footprintAreaSqMeters,
    solidPercent: roundedSolid,
    voidPercent: 100 - roundedSolid
  };
}
