// Spacematrix indicators (Berghauser Pont & Haupt 2010) on top of the figure-ground split.
export type FigureGroundMetrics = {
  siteAreaSqMeters: number;
  buildingCount: number;
  footprintAreaSqMeters: number;
  grossFloorAreaSqMeters: number;
  // Shares of the site, 0–100.
  solidPercent: number;
  voidPercent: number;
  // GSI: footprint / site. FSI: floor area / site. OSR: open space per m² of floor area. L: average storeys.
  gsi: number;
  fsi: number;
  osr: number | null;
  layers: number | null;
  buildingsPerHectare: number;
  meanFootprintSqMeters: number;
  // Share of buildings whose storeys came from building:levels or height rather than the 1-storey fallback.
  levelsKnownPercent: number;
};
