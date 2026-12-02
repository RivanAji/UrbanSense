import {
  MAX_RADIUS_KILOMETERS,
  MIN_RADIUS_KILOMETERS,
  RADIUS_STEP_KILOMETERS
} from "../../lib/constants";
import type { RadiusKilometers } from "../../features/catchment/catchment.types";
import "./RadiusControl.css";

type RadiusControlProps = {
  radiusKilometers: RadiusKilometers;
  onRadiusChange: (radiusKilometers: RadiusKilometers) => void;
};

export function RadiusControl({ radiusKilometers, onRadiusChange }: RadiusControlProps) {
  return (
    <section className="radius-control" aria-labelledby="radius-control-title">
      <div className="radius-control__header">
        <h2 id="radius-control-title">Radius</h2>
        <p>Distance from the center in kilometers</p>
      </div>
      <output className="radius-control__value" htmlFor="radius-control-slider">
        {radiusKilometers.toFixed(2)} km
      </output>
      <div className="radius-control__row">
        <span>{MIN_RADIUS_KILOMETERS.toFixed(2)}</span>
        <input
          id="radius-control-slider"
          aria-label="Radius: Distance from the center in kilometers"
          className="radius-control__slider"
          max={MAX_RADIUS_KILOMETERS}
          min={MIN_RADIUS_KILOMETERS}
          step={RADIUS_STEP_KILOMETERS}
          type="range"
          value={radiusKilometers}
          onChange={(event) => {
            onRadiusChange(Number(event.target.value));
          }}
        />
        <span>{MAX_RADIUS_KILOMETERS.toFixed(2)}</span>
      </div>
    </section>
  );
}
