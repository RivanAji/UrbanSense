import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { ViewAspect, ViewSettings } from "../../features/layers/layers.types";
import "./ViewPicker.css";

const EVEN = (count: number) => Array.from({ length: count }, (_, index) => (index * 360) / count);

const PITCHES = [45, 30, 15, 0, -15, -30, -45];
const ASPECTS: ViewAspect[] = ["1:1", "4:3", "16:9"];
const WIDTHS = [256, 400, 512, 768, 1024, 2048];
const DIRECTION_PRESETS: Array<{ label: string; headings: number[]; follow_road: boolean }> = [
  { label: "1", headings: [0], follow_road: false },
  { label: "4", headings: EVEN(4), follow_road: false },
  { label: "6", headings: EVEN(6), follow_road: false },
  { label: "8", headings: EVEN(8), follow_road: false },
  { label: "Street", headings: [90, 270], follow_road: true }
];

export const DEFAULT_VIEW: ViewSettings = {
  metric: "view_index",
  zoom: 3,
  projection: "perspective",
  headings: EVEN(4),
  follow_road: false,
  pitches: [0],
  include_zenith: false,
  stitch: true,
  fov: 90,
  aspect: "1:1",
  width: 512
};

const SKY_VIEW: Partial<ViewSettings> = { metric: "view_factor", projection: "fisheye", aspect: "1:1", stitch: false };

function aspectValue(aspect: ViewAspect) {
  return { "1:1": 1, "4:3": 4 / 3, "16:9": 16 / 9, "2:1": 2 }[aspect];
}

function verticalFov(view: ViewSettings) {
  const half = Math.atan(Math.tan((view.fov * Math.PI) / 360) / aspectValue(view.aspect));
  return (half * 360) / Math.PI;
}

function headingsOf(view: ViewSettings) {
  return view.follow_road ? [90, 270] : view.headings;
}

function isStitched(view: ViewSettings) {
  return view.stitch && view.projection === "perspective" && !view.follow_road && view.headings.length > 1 && view.pitches.length === 1;
}

function viewCount(view: ViewSettings) {
  if (view.projection !== "perspective") return 1;
  if (isStitched(view)) return 1 + (view.include_zenith ? 1 : 0);
  return headingsOf(view).length * view.pitches.length + (view.include_zenith ? 1 : 0);
}

function outputSize(view: ViewSettings) {
  if (isStitched(view)) return `${view.width * view.headings.length} × ${Math.round(view.width / aspectValue(view.aspect))} px, one strip`;
  if (view.projection === "equirectangular") return `${view.width} × ${view.width / 2} px`;
  if (view.projection === "fisheye") return `${view.width} × ${view.width} px`;
  return `${view.width} × ${Math.round(view.width / aspectValue(view.aspect))} px`;
}

/** Only the gaps and overlaps the picture cannot show by itself. */
function coverageNotes(view: ViewSettings): string[] {
  if (view.projection !== "perspective" || view.metric === "limited_index") return [];
  const notes: string[] = [];
  const headings = headingsOf(view).length;
  const gap = 360 - headings * view.fov;
  if (gap > 1) notes.push(`${Math.round(gap)}° around the point is never seen.`);
  else if (headings > 1 && gap < -1 && !isStitched(view)) notes.push(`Views overlap by ${Math.round(-gap / headings)}°, so those parts count twice.`);
  if (isStitched(view) && Math.abs(gap) > 1) notes.push("A seamless strip needs directions × field of view to be exactly 360°.");
  const top = Math.max(...view.pitches) + verticalFov(view) / 2;
  if (top < 44 && !view.include_zenith) notes.push(`Nothing above +${Math.round(top)}° is seen, so tree crowns are cut off.`);
  return notes;
}

/** Pixels one saved image can carry at this download zoom; above it the cut is only upscaled. */
function nativeWidthOf(view: ViewSettings) {
  const panorama = 512 * 2 ** view.zoom;
  if (view.projection === "equirectangular") return panorama;
  if (view.projection === "fisheye") return Math.round(panorama / 2);
  return Math.round((panorama * view.fov) / 360);
}

/** Point on a circle for a compass bearing, 0° at the top. */
function onCircle(cx: number, cy: number, r: number, bearing: number) {
  const rad = (bearing * Math.PI) / 180;
  return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
}

function wedgePath(cx: number, cy: number, r: number, bearing: number, spread: number) {
  if (spread >= 360) return `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z`;
  const [x1, y1] = onCircle(cx, cy, r, bearing - spread / 2);
  const [x2, y2] = onCircle(cx, cy, r, bearing + spread / 2);
  return `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${spread > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

/** Shortest signed angle from b to a, in degrees. */
function angleDiff(a: number, b: number) {
  return ((a - b + 540) % 360) - 180;
}

function PersonFromAbove({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g className="vp-person">
      <rect className="vp-person-fill" x={cx - 5} y={cy - 1.5} width="10" height="3" rx="1.5" />
      <circle className="vp-person-fill" cx={cx} cy={cy} r="3" />
    </g>
  );
}

function PersonFromSide({ x, y }: { x: number; y: number }) {
  return (
    <g className="vp-person">
      <circle className="vp-person-fill" cx={x} cy={y - 20} r="3.4" />
      <path className="vp-person-line" d={`M ${x} ${y - 16.5} L ${x} ${y - 8} M ${x} ${y - 8} L ${x - 3.5} ${y} M ${x} ${y - 8} L ${x + 3.5} ${y} M ${x} ${y - 14} L ${x + 5} ${y - 12}`} />
    </g>
  );
}

export function ViewPicker({ view, onChange, pointCount }: { view: ViewSettings; onChange: (view: ViewSettings) => void; pointCount: number }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const dragged = useRef(false);
  // Width follows the source unless the user picks one by hand, which may upscale on purpose.
  const update = (patch: Partial<ViewSettings>) => {
    const next = { ...view, ...patch };
    if (patch.width !== undefined) return onChange(next);
    const native = nativeWidthOf(next);
    const fitting = WIDTHS.filter((width) => width <= native).pop() ?? WIDTHS[0];
    onChange(next.width > native ? { ...next, width: fitting } : next);
  };
  const sky = view.metric === "view_factor";
  const perspective = view.projection === "perspective";
  const whole360 = view.projection === "equirectangular";
  const panoramaWidth = 512 * 2 ** view.zoom;
  const tiles = 2 ** view.zoom * Math.max(1, 2 ** (view.zoom - 1));
  const images = viewCount(view);
  // Street View JPEG tiles average roughly 0.12 bytes per pixel.
  const panoramaMb = (panoramaWidth * (panoramaWidth / 2) * 0.12) / 1e6;
  const vfov = verticalFov(view);
  const nativeWidth = nativeWidthOf(view);
  const notes = coverageNotes(view);
  const dialLive = view.follow_road || !perspective;

  function bearingAt(event: ReactPointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 200 - 100;
    const y = ((event.clientY - box.top) / box.height) * 200 - 100;
    return (((Math.atan2(x, -y) * 180) / Math.PI) + 360) % 360;
  }

  function toggleHeading(bearing: number) {
    const rounded = (((Math.round(bearing / 15) * 15) % 360) + 360) % 360;
    const exists = view.headings.some((value) => Math.abs(value - rounded) < 1);
    const headings = exists ? view.headings.filter((value) => Math.abs(value - rounded) >= 1) : [...view.headings, rounded].sort((a, b) => a - b);
    if (headings.length) update({ headings, follow_road: false });
  }

  function handleDialDown(event: ReactPointerEvent<SVGSVGElement>) {
    dragged.current = false;
    if (dragging === null || dialLive) return;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleDialMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragging === null) return;
    dragged.current = true;
    const spread = Math.abs(angleDiff(bearingAt(event), dragging)) * 2;
    update({ fov: Math.min(180, Math.max(20, Math.round(spread / 5) * 5)) });
  }

  function handleDialUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragging !== null) {
      setDragging(null);
      return;
    }
    if (dialLive || dragged.current) return;
    toggleHeading(bearingAt(event));
  }

  function togglePitch(pitch: number) {
    const pitches = view.pitches.includes(pitch) ? view.pitches.filter((value) => value !== pitch) : [...view.pitches, pitch].sort((a, b) => a - b);
    if (pitches.length) update({ pitches });
  }

  return (
    <div className="view-picker">
      <div className="view-picker__modes" role="radiogroup" aria-label="What do you want to measure?">
        <button type="button" role="radio" aria-checked={!sky} onClick={() => onChange({ ...DEFAULT_VIEW, zoom: view.zoom, width: view.width })}>
          <svg viewBox="0 0 48 36" aria-hidden="true">
            <rect className="vp-icon-tile" x="18" y="7" width="9" height="13" />
            <rect className="vp-icon-tile" x="28" y="7" width="9" height="13" />
            <rect className="vp-icon-tile" x="38" y="7" width="8" height="13" />
            <rect className="vp-icon-tile is-ground" x="18" y="21" width="28" height="8" />
            <PersonFromSide x={8} y={29} />
          </svg>
          <strong>Street level</strong>
          <span>GVI · SVF · BVI</span>
        </button>
        <button type="button" role="radio" aria-checked={sky} onClick={() => update(SKY_VIEW)}>
          <svg viewBox="0 0 48 36" aria-hidden="true">
            <circle className="vp-icon-tile" cx="24" cy="18" r="15" />
            <circle className="vp-icon-ring" cx="24" cy="18" r="10" />
            <circle className="vp-icon-ring" cx="24" cy="18" r="5" />
            <PersonFromAbove cx={24} cy={18} />
          </svg>
          <strong>Sky above</strong>
          <span>SVF · GVF · BVF</span>
        </button>
      </div>

      {sky ? (
        <svg viewBox="0 0 200 200" className="vp-stage vp-stage--square" role="img" aria-label="Fisheye of the sky dome">
          <circle cx="100" cy="100" r="92" className="vp-sky" />
          {[30, 60].map((ring) => <circle key={ring} cx="100" cy="100" r={92 - (ring / 90) * 92} className="vp-ring" />)}
          <text x="100" y="16" className="vp-label" textAnchor="middle">N</text>
          <PersonFromAbove cx={100} cy={100} />
        </svg>
      ) : (
        <>
          <svg
            viewBox="0 0 200 200"
            className={`vp-stage vp-stage--square${dialLive ? "" : " is-clickable"}`}
            role="img"
            aria-label="Directions taken from each panorama, seen from above"
            onPointerDown={handleDialDown}
            onPointerMove={handleDialMove}
            onPointerUp={handleDialUp}
          >
            <circle cx="100" cy="100" r="92" className="vp-dial" />
            {[0, 90, 180, 270].map((bearing) => {
              const [x1, y1] = onCircle(100, 100, 92, bearing);
              const [x2, y2] = onCircle(100, 100, 85, bearing);
              return <line key={bearing} x1={x1} y1={y1} x2={x2} y2={y2} className="vp-ring" />;
            })}
            {whole360
              ? <path d={wedgePath(100, 100, 92, 0, 360)} className="vp-view" />
              : headingsOf(view).map((bearing, index) => <path key={index} d={wedgePath(100, 100, 92, bearing, view.fov)} className="vp-view" />)}
            {view.follow_road ? <line x1="100" y1="8" x2="100" y2="192" className="vp-street" /> : null}
            {!dialLive && !whole360
              ? headingsOf(view).map((bearing, index) => {
                  const [hx, hy] = onCircle(100, 100, 92, bearing + view.fov / 2);
                  return (
                    <circle
                      key={`h${index}`}
                      cx={hx}
                      cy={hy}
                      r="6"
                      className="vp-handle"
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        setDragging(bearing);
                        event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                      }}
                    />
                  );
                })
              : null}
            <PersonFromAbove cx={100} cy={100} />
            {["N", "E", "S", "W"].map((label, index) => {
              const [x, y] = onCircle(100, 100, 74, index * 90);
              return <text key={label} x={x} y={y + 4} className="vp-label" textAnchor="middle">{label}</text>;
            })}
            <text x="6" y="14" className="vp-readout">
              {whole360 ? "360°" : `${headingsOf(view).length} × ${view.fov}°`}
            </text>
          </svg>

          <div className="view-picker__chips">
            {DIRECTION_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={whole360}
                aria-pressed={!whole360 && view.follow_road === preset.follow_road && JSON.stringify(headingsOf(view)) === JSON.stringify(preset.headings)}
                onClick={() => update({ headings: preset.headings, follow_road: preset.follow_road, projection: "perspective" })}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <svg viewBox="0 0 200 120" className="vp-stage" role="img" aria-label="Vertical reach of each view, seen from the side">
            <rect x="0" y="0" width="172" height="68" className="vp-sky" />
            <rect x="0" y="68" width="172" height="52" className="vp-ground" />
            {view.include_zenith ? <path d="M 40 68 L -22 -40 L 102 -40 Z" className="vp-view" /> : null}
            {view.pitches.map((pitch) => {
              const spread = whole360 ? 160 : vfov;
              const at = (angle: number) => [40 + 180 * Math.cos((-angle * Math.PI) / 180), 68 + 180 * Math.sin((-angle * Math.PI) / 180)];
              const [x1, y1] = at(pitch - spread / 2);
              const [x2, y2] = at(pitch + spread / 2);
              return <path key={pitch} d={`M 40 68 L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Z`} className="vp-view" />;
            })}
            <line x1="0" y1="68" x2="172" y2="68" className="vp-horizon" />
            <PersonFromSide x={40} y={68} />
            <g className="vp-ruler">
              <rect
                x="176"
                y="2"
                width="22"
                height="12"
                rx="2"
                className={view.include_zenith ? "is-on" : undefined}
                role="button"
                aria-label="Straight up"
                onClick={() => !whole360 && update({ include_zenith: !view.include_zenith })}
              />
              <text x="187" y="11" textAnchor="middle">↑</text>
              {PITCHES.map((pitch) => {
                const y = 68 - pitch * 0.95 - 6;
                const on = view.pitches.includes(pitch);
                return (
                  <g key={pitch}>
                    <rect
                      x="176"
                      y={y}
                      width="22"
                      height="12"
                      rx="2"
                      className={on ? "is-on" : undefined}
                      role="button"
                      aria-label={`Pitch ${pitch}`}
                      onClick={() => !whole360 && togglePitch(pitch)}
                    />
                    <text x="187" y={y + 9} textAnchor="middle">{pitch > 0 ? `+${pitch}` : pitch}</text>
                  </g>
                );
              })}
            </g>
          </svg>

          <div className="view-picker__row">
            <span>Image</span>
            <div className="view-picker__chips">
              <button type="button" aria-pressed={perspective && !isStitched(view)} onClick={() => update({ projection: "perspective", stitch: false })}>Cuts</button>
              <button type="button" aria-pressed={isStitched(view)} onClick={() => update({ projection: "perspective", stitch: true, follow_road: false })}>Strip</button>
              <button type="button" aria-pressed={whole360} onClick={() => update({ projection: "equirectangular", stitch: false, aspect: "2:1", metric: "view_index" })}>360°</button>
            </div>
          </div>

          <div className="view-picker__row">
            <span>Value per</span>
            <div className="view-picker__chips">
              <button type="button" aria-pressed={view.metric === "view_index"} onClick={() => update({ metric: "view_index" })}>Point</button>
              <button type="button" disabled={whole360} aria-pressed={view.metric === "limited_index"} onClick={() => update({ metric: "limited_index" })}>Photo</button>
            </div>
          </div>
        </>
      )}

      {perspective ? (
        <div className="view-picker__row">
          <span>Shape</span>
          <div className="view-picker__chips">
            {ASPECTS.map((aspect) => (
              <button key={aspect} type="button" aria-pressed={view.aspect === aspect} onClick={() => update({ aspect })}>{aspect}</button>
            ))}
          </div>
        </div>
      ) : null}

      <label className="view-picker__slider">
        <span>Detail</span>
        <output>{panoramaWidth.toLocaleString()} × {(panoramaWidth / 2).toLocaleString()} px</output>
        <input type="range" min={0} max={5} step={1} value={view.zoom} onChange={(event) => update({ zoom: Number(event.target.value) })} />
      </label>

      <label className="field">
        <span>Saved width <small>source gives {nativeWidth.toLocaleString()} px</small></span>
        <select value={view.width} onChange={(event) => update({ width: Number(event.target.value) })}>
          {WIDTHS.map((width) => (
            <option key={width} value={width}>{width} px{width > nativeWidth ? " · upscaled" : ""}</option>
          ))}
        </select>
      </label>

      {notes.length ? (
        <ul className="view-picker__notes">
          {notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      ) : null}

      <dl className="view-picker__summary">
        <div><dt>Per point</dt><dd>{images} image{images === 1 ? "" : "s"} of {outputSize(view)}</dd></div>
        <div><dt>Download</dt><dd>{tiles} tiles · ≈{panoramaMb < 1 ? panoramaMb.toFixed(2) : panoramaMb.toFixed(1)} MB per point</dd></div>
        <div><dt>For {pointCount} point{pointCount === 1 ? "" : "s"}</dt><dd>{(images * pointCount).toLocaleString()} images · ≈{(panoramaMb * pointCount).toFixed(0)} MB</dd></div>
        <div>
          <dt>Result</dt>
          <dd>
            {sky
              ? "SVF · GVF · BVF per point"
              : view.metric === "limited_index"
              ? `Limited GVI · SVI · BVI, one value for each of the ${images} photos`
              : `GVI · SVI · BVI per point${images > 1 ? `, averaged over ${images} views` : ""}`}
          </dd>
        </div>
      </dl>
    </div>
  );
}
