import { Fragment, useMemo, useState, type CSSProperties, type MouseEvent } from "react";
import type { Position } from "geojson";
import "./RouteProfile.css";

export type ProfileSample = {
  km: number;
  coordinate: Position;
  values: Record<string, number>;
};

export type ProfileRow = {
  key: string;
  /** Heading the row sits under, so the panel reads as the map's legend. */
  group?: string;
  label: string;
  color: string;
  /** Turns a raw value into 0–1 for the band thickness. */
  scale: (value: number) => number;
  format: (value: number) => string;
};

type RouteProfileProps = {
  lengthKm: number;
  samples: ProfileSample[];
  rows: ProfileRow[];
  onCursor: (coordinate: Position | null) => void;
};

const ROW_HEIGHT = 30;
const MIN_BAND = 2;

/** Bands along the route, A on the left and B on the right; thicker means a higher value there. */
export function RouteProfile({ lengthKm, samples, rows, onCursor }: RouteProfileProps) {
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState<ProfileSample | null>(null);
  const span = Math.max(lengthKm, 0.001);
  const ticks = useMemo(() => distanceTicks(span), [span]);

  function onMove(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const km = ((event.clientX - box.left) / box.width) * span;
    const nearest = samples.reduce<ProfileSample | null>(
      (best, sample) => (!best || Math.abs(sample.km - km) < Math.abs(best.km - km) ? sample : best),
      null
    );
    setActive(nearest);
    onCursor(nearest?.coordinate ?? null);
  }

  function onLeave() {
    setActive(null);
    onCursor(null);
  }

  return (
    <section className={`route-profile ${open ? "" : "route-profile--closed"}`} aria-label="Route profile">
      <header className="route-profile__header">
        <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <strong>Along the route</strong>
          <span>A → B · {lengthKm.toFixed(2)} km · {samples.length} points</span>
        </button>
        {open && active ? (
          <p className="route-profile__readout" role="status">
            <b>{(active.km * 1000).toFixed(0)} m</b>
            {rows.map((row) =>
              typeof active.values[row.key] === "number" ? (
                <span key={row.key} style={{ "--row-color": row.color } as CSSProperties}>
                  {row.label} {row.format(active.values[row.key])}
                </span>
              ) : null
            )}
          </p>
        ) : null}
      </header>
      {open ? (
        <div className="route-profile__body">
          {rows.map((row, index) => {
            const points = samples
              .filter((sample) => typeof sample.values[row.key] === "number")
              .map((sample) => ({ x: (sample.km / span) * 1000, v: row.scale(sample.values[row.key]) }));
            const mean = points.length
              ? samples.reduce((sum, sample) => sum + (sample.values[row.key] ?? 0), 0) / points.length
              : undefined;
            const heading = row.group && row.group !== rows[index - 1]?.group ? row.group : null;
            return (
              <Fragment key={row.key}>
                {heading ? <p className="route-profile__group">{heading}</p> : null}
              <div className="route-profile__row" style={{ "--row-color": row.color } as CSSProperties}>
                <span className="route-profile__label">{row.label}</span>
                <svg viewBox={`0 0 1000 ${ROW_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                  <line x1="0" x2="1000" y1={ROW_HEIGHT / 2} y2={ROW_HEIGHT / 2} className="route-profile__axis" />
                  <path d={bandPath(points)} />
                </svg>
                <span className="route-profile__mean" title="Mean along the route">
                  {mean === undefined ? "–" : row.format(mean)}
                </span>
              </div>
              </Fragment>
            );
          })}
          <div className="route-profile__ruler" aria-hidden="true">
            {ticks.map((km) => (
              <span key={km} style={{ left: `${(km / span) * 100}%` }}>{km === 0 ? "A" : `${km < 1 ? (km * 1000).toFixed(0) + " m" : km.toFixed(1) + " km"}`}</span>
            ))}
            <span className="route-profile__end">B</span>
          </div>
          {/* Hover layer spans the band column only, so x maps straight to distance. */}
          <div className="route-profile__hover" onMouseMove={onMove} onMouseLeave={onLeave}>
            {active ? <i style={{ left: `${(active.km / span) * 100}%` }} /> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** A band centred on the row, its thickness following the value at each sample (linear in between). */
function bandPath(points: Array<{ x: number; v: number }>): string {
  if (!points.length) return "";
  const mid = ROW_HEIGHT / 2;
  const half = (v: number) => (MIN_BAND + Math.max(0, Math.min(1, v)) * (ROW_HEIGHT - 2 - MIN_BAND)) / 2;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  // Stretch the first and last value to the route ends so the band runs A to B.
  const padded = [{ x: 0, v: sorted[0].v }, ...sorted, { x: 1000, v: sorted[sorted.length - 1].v }];
  const top = padded.map((p) => `${p.x.toFixed(1)},${(mid - half(p.v)).toFixed(2)}`);
  const bottom = [...padded].reverse().map((p) => `${p.x.toFixed(1)},${(mid + half(p.v)).toFixed(2)}`);
  return `M${top.join("L")}L${bottom.join("L")}Z`;
}

function distanceTicks(spanKm: number): number[] {
  const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10];
  const step = steps.find((value) => spanKm / value <= 6) ?? 10;
  const ticks: number[] = [];
  for (let km = 0; km < spanKm - step * 0.4; km += step) ticks.push(Number(km.toFixed(3)));
  return ticks;
}
