import type { Position } from "geojson";
import { RadiusControl } from "../radius-control/RadiusControl";
import type { RadiusKilometers } from "../../features/catchment/catchment.types";
import type { UrbanSenseLayer } from "../../features/layers/layers.types";
import { MAX_CORRIDOR_METERS, MIN_CORRIDOR_METERS, routeLengthKm } from "../../features/route/route.utils";
import "./StudyAreaPanel.css";

export type AreaMode = "radius" | "route";

type StudyAreaPanelProps = {
  mode: AreaMode;
  onModeChange: (mode: AreaMode) => void;
  radiusKilometers: RadiusKilometers;
  onRadiusChange: (radiusKilometers: RadiusKilometers) => void;
  route: Position[];
  drawing: boolean;
  onDrawingChange: (drawing: boolean) => void;
  onUndoPoint: () => void;
  onClearRoute: () => void;
  corridorMeters: number;
  onCorridorChange: (meters: number) => void;
  spacingMeters: number;
  onSpacingChange: (meters: number) => void;
  onSamplePoints: () => void;
  lineLayers: UrbanSenseLayer[];
  onUseLineLayer: (layerId: string) => void;
};

export function StudyAreaPanel(props: StudyAreaPanelProps) {
  const { mode, onModeChange } = props;
  return (
    <section className="panel-page" aria-labelledby="area-heading">
      <h1 id="area-heading">Study area</h1>
      <div className="segmented" role="radiogroup" aria-label="Study area shape">
        {(["radius", "route"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => onModeChange(value)}
          >
            {value === "radius" ? "Radius" : "Route"}
          </button>
        ))}
      </div>
      {mode === "radius" ? (
        <>
          <p>Click the map to move the center and observe inside the circle.</p>
          <RadiusControl radiusKilometers={props.radiusKilometers} onRadiusChange={props.onRadiusChange} />
        </>
      ) : (
        <RouteControls {...props} />
      )}
    </section>
  );
}

function RouteControls({
  route,
  drawing,
  onDrawingChange,
  onUndoPoint,
  onClearRoute,
  corridorMeters,
  onCorridorChange,
  spacingMeters,
  onSpacingChange,
  onSamplePoints,
  lineLayers,
  onUseLineLayer
}: StudyAreaPanelProps) {
  const lengthKm = routeLengthKm(route);
  const hasRoute = route.length >= 2;
  const pointCount = hasRoute ? Math.floor((lengthKm * 1000) / spacingMeters) + 1 : 0;
  return (
    <div className="route-controls">
      <p>
        {drawing
          ? "Click the map to add points along the path. Double-click or press Finish to end it."
          : "Draw the path you want to observe, from start (A) to end (B)."}
      </p>
      <div className="route-controls__actions">
        <button
          className="button route-controls__icon"
          type="button"
          aria-pressed={drawing}
          aria-label={drawing ? "Finish route" : hasRoute ? "Continue drawing" : "Draw route"}
          title={drawing ? "Finish route" : hasRoute ? "Continue drawing" : "Draw route"}
          onClick={() => onDrawingChange(!drawing)}
        >
          <RouteIcon d={drawing ? "M5 12l5 5L20 7" : "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3"} />
        </button>
        <button className="button button--secondary route-controls__icon" type="button" aria-label="Undo point" title="Undo point" disabled={!route.length} onClick={onUndoPoint}>
          <RouteIcon d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3" />
        </button>
        <button className="button button--secondary route-controls__icon" type="button" aria-label="Clear route" title="Clear route" disabled={!route.length} onClick={onClearRoute}>
          <RouteIcon d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </button>
      </div>
      {lineLayers.length ? (
        <label className="field">
          <span>Or use a line layer</span>
          <select value="" onChange={(event) => event.target.value && onUseLineLayer(event.target.value)}>
            <option value="">Pick a line layer</option>
            {lineLayers.map((layer) => (
              <option key={layer.id} value={layer.id}>{layer.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      <dl className="route-controls__summary">
        <div><dt>Length</dt><dd>{hasRoute ? `${lengthKm.toFixed(2)} km` : "–"}</dd></div>
        <div><dt>Points</dt><dd>{route.length}</dd></div>
      </dl>

      <label className="field">
        <span>Corridor width each side: {corridorMeters} m</span>
        <input
          type="range"
          min={MIN_CORRIDOR_METERS}
          max={MAX_CORRIDOR_METERS}
          step={5}
          value={corridorMeters}
          onChange={(event) => onCorridorChange(Number(event.target.value))}
        />
      </label>

      <label className="field">
        <span>Sample every (meters)</span>
        <input
          type="number"
          min={5}
          step={5}
          value={spacingMeters}
          onChange={(event) => onSpacingChange(Math.max(5, Number(event.target.value) || 5))}
        />
      </label>
      <button className="button" type="button" disabled={!hasRoute || drawing} onClick={onSamplePoints}>
        Create {pointCount || ""} sample points
      </button>
    </div>
  );
}

function RouteIcon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
