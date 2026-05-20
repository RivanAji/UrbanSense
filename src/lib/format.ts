import { SQUARE_METERS_PER_ACRE } from "./constants";

export function formatKilometers(value: number): string {
  return `${value.toFixed(2)} km`;
}

export function formatWalkTime(minutes: number): string {
  const totalSeconds = Math.round(minutes * 60);
  const wholeMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(wholeMinutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatAcres(squareMeters: number): string {
  return `${(squareMeters / SQUARE_METERS_PER_ACRE).toFixed(2)} ac`;
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}
