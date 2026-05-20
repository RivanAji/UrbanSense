import { MetricCard } from "../metric-card/MetricCard";
import { RadiusControl } from "../radius-control/RadiusControl";
import type { RadiusKilometers } from "../../features/catchment/catchment.types";
import type { CatchmentMetrics } from "../../features/catchment/catchment.types";
import type { FigureGroundMetrics } from "../../features/figure-ground/figureGround.types";
import { formatAcres, formatInteger, formatKilometers, formatPercent, formatWalkTime } from "../../lib/format";
import "./AnalysisPanel.css";

type AnalysisPanelProps = {
  radiusKilometers: RadiusKilometers;
  onRadiusChange: (radiusKilometers: RadiusKilometers) => void;
  catchmentMetrics: CatchmentMetrics;
  figureGroundMetrics: FigureGroundMetrics;
  buildingSource: "osm" | "sample";
  loadingBuildings: boolean;
  buildingError: string | null;
};

export function AnalysisPanel({
  radiusKilometers,
  onRadiusChange,
  catchmentMetrics,
  figureGroundMetrics,
  buildingSource,
  loadingBuildings,
  buildingError
}: AnalysisPanelProps) {
  return (
    <aside className="analysis-panel" aria-label="Urban analysis panel">
      <header className="analysis-panel__brand">
        <span className="analysis-panel__brand-mark" aria-hidden="true" />
        <span>UrbanSense</span>
      </header>

      <section className="analysis-panel__section analysis-panel__intro">
        <h1>Pedestrian Shed</h1>
        <p>
          A pedshed represents the area within walking distance from a central point. It is often
          visualized as a circle with radius of 0.3 km, the equivalent of a 5-minute walk.{" "}
          <a href="https://www.mdpi.com/2071-1050/16/11/4813" target="_blank" rel="noreferrer">
            Reference
          </a>
        </p>
      </section>
      <RadiusControl radiusKilometers={radiusKilometers} onRadiusChange={onRadiusChange} />

      <section className="analysis-panel__section" aria-labelledby="catchment-title">
        <div className="analysis-panel__section-heading">
          <h2 id="catchment-title">Catchment Area</h2>
          <span
            className="analysis-panel__info"
            aria-label="Walking times are estimated based on an average walking speed of 3 mph"
            title="Walking times are estimated based on an average walking speed of 3 mph"
          >
            ?
          </span>
          {loadingBuildings ? <span>Loading buildings</span> : null}
        </div>
        <div className="analysis-panel__metrics analysis-panel__metrics--two">
          <MetricCard label="Distance" value={formatKilometers(catchmentMetrics.radiusKilometers)} />
          <MetricCard label="Walk Time" value={formatWalkTime(catchmentMetrics.walkTimeMinutes)} />
        </div>
      </section>

      <section className="analysis-panel__section" aria-labelledby="figure-ground-title">
        <h2 id="figure-ground-title">Figure Ground</h2>
        <p>
          A figure-ground map shows the relationship between built and unbuilt space. It conveys the
          grain of development and the overall morphology of the city.
        </p>
        {buildingError ? (
          <p className="analysis-panel__notice" role="status">
            {buildingError}
          </p>
        ) : null}
        <p className="analysis-panel__source">Source: {buildingSource === "osm" ? "OpenStreetMap" : "sample data"}</p>

        <h3>Overview</h3>
        <div className="analysis-panel__metrics analysis-panel__metrics--two">
          <MetricCard label="Buildings" value={formatInteger(figureGroundMetrics.buildingCount)} />
          <MetricCard label="Footprints Area" value={formatAcres(figureGroundMetrics.footprintAreaSqMeters)} />
        </div>

        <h3>Solid / Void</h3>
        <p className="analysis-panel__caption">Ratio between building footprints and open space</p>
        <div className="analysis-panel__solid-void">
          <MetricCard label="Solid" value={formatPercent(figureGroundMetrics.solidPercent)} />
          <div
            className="analysis-panel__donut"
            style={{
              background: `conic-gradient(var(--color-building) 0 ${figureGroundMetrics.solidPercent}%, var(--color-soft) ${figureGroundMetrics.solidPercent}% 100%)`
            }}
            aria-hidden="true"
          />
          <MetricCard label="Void" value={formatPercent(figureGroundMetrics.voidPercent)} />
        </div>
      </section>
    </aside>
  );
}
