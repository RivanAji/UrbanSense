import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnalysisPanel } from "./AnalysisPanel";

const catchmentMetrics = {
  radiusKilometers: 0.3,
  walkTimeMinutes: 3.728,
  catchmentAreaSqMeters: 500_000
};

const figureGroundMetrics = {
  buildingCount: 12,
  footprintAreaSqMeters: 75_000,
  solidPercent: 15,
  voidPercent: 85,
  siteAreaSqMeters: 500_000,
  grossFloorAreaSqMeters: 150_000,
  gsi: 0.15,
  fsi: 0.3,
  osr: 2.83,
  layers: 2,
  buildingsPerHectare: 0.24,
  meanFootprintSqMeters: 6250,
  levelsKnownPercent: 50
};

describe("AnalysisPanel", () => {
  it("renders catchment and figure-ground metrics", () => {
    render(
      <AnalysisPanel
        radiusKilometers={0.3}
        onRadiusChange={() => undefined}
        catchmentMetrics={catchmentMetrics}
        figureGroundMetrics={figureGroundMetrics}
        buildingSource="osm"
        loadingBuildings={false}
        buildingError={null}
      />
    );

    expect(screen.getAllByText("0.30 km")).toHaveLength(2);
    expect(screen.getByText("03:44")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("15%")).toBeInTheDocument();
    expect(screen.getByText("85%")).toBeInTheDocument();
  });

  it("renders loading and fallback messages", () => {
    render(
      <AnalysisPanel
        radiusKilometers={0.3}
        onRadiusChange={() => undefined}
        catchmentMetrics={catchmentMetrics}
        figureGroundMetrics={figureGroundMetrics}
        buildingSource="sample"
        loadingBuildings={true}
        buildingError="Using sample building data"
      />
    );

    expect(screen.getByText("Loading buildings")).toBeInTheDocument();
    expect(screen.getByText("Using sample building data")).toBeInTheDocument();
    expect(screen.getByText("Source: sample data")).toBeInTheDocument();
  });
});
