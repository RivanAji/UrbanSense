import { area, circle } from "@turf/turf";
import { KILOMETERS_PER_MILE, METERS_PER_KILOMETER, WALKING_SPEED_MPH } from "../../lib/constants";
import type { LngLat } from "../../lib/geo";
import type { CatchmentCircle, CatchmentMetrics, RadiusKilometers } from "./catchment.types";

export function kilometersToMeters(radiusKilometers: RadiusKilometers): number {
  return radiusKilometers * METERS_PER_KILOMETER;
}

export function radiusToWalkTime(radiusKilometers: RadiusKilometers): number {
  const walkingSpeedKilometersPerHour = WALKING_SPEED_MPH * KILOMETERS_PER_MILE;
  return (radiusKilometers / walkingSpeedKilometersPerHour) * 60;
}

export function createCatchmentCircle(center: LngLat, radiusKilometers: RadiusKilometers): CatchmentCircle {
  return circle([center.lng, center.lat], radiusKilometers, {
    steps: 96,
    units: "kilometers",
    properties: { radiusKilometers }
  }) as CatchmentCircle;
}

export function calculateCatchmentMetrics(
  catchmentCircle: CatchmentCircle,
  radiusKilometers: RadiusKilometers
): CatchmentMetrics {
  return {
    radiusKilometers,
    walkTimeMinutes: radiusToWalkTime(radiusKilometers),
    catchmentAreaSqMeters: area(catchmentCircle)
  };
}
