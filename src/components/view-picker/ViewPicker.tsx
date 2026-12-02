import type { MouseEvent } from "react";
import type { ViewAspect, ViewMetric, ViewSettings } from "../../features/layers/layers.types";
import "./ViewPicker.css";

type Preset = { id: string; label: string; hint: string; settings: Partial<ViewSettings> };

const EVEN = (count: number) => Array.from({ length: count }, (_, index) => (index * 360) / count);

// Presets follow the two reference studies so the common setups are one click away.
const PRESETS: Record<ViewMetric, Preset[]> = {
  view_index: [
    { id: "strip", label: "Projected panorama", hint: "4 flat 90° views joined into one strip, straight lines stay straight (Biljecki et al. 2023, Fig. 1C)", settings: { projection: "perspective", headings: EVEN(4), pitches: [0], include_zenith: false, stitch: true, fov: 90, aspect: "1:1", follow_road: false } },
    { id: "pano", label: "Raw 360°", hint: "The original stretched panorama, incl. sky and the road under the car", settings: { projection: "equirectangular", aspect: "2:1", stitch: false, width: 1024 } },
    { id: "five", label: "4 views + up", hint: "The 4 views as separate images plus one at the sky, averaged (Biljecki et al. 2023)", settings: { projection: "perspective", headings: EVEN(4), pitches: [0], include_zenith: true, stitch: false, fov: 90, aspect: "1:1", follow_road: false } },
    { id: "treepedia", label: "Treepedia 18", hint: "6 directions × pitch −45°, 0°, +45°, FOV 60°, averaged (Li et al. 2015)", settings: { projection: "perspective", headings: EVEN(6), pitches: [-45, 0, 45], include_zenith: false, stitch: false, fov: 60, aspect: "1:1", width: 400, follow_road: false } }
  ],
  view_factor: [
    { id: "fisheye", label: "Sky dome", hint: "Upper half of the panorama as a fisheye pointing up", settings: { projection: "fisheye", aspect: "1:1" } }
  ],
  limited_index: [
    { id: "front", label: "Front only", hint: "Like a dashcam or phone photo facing north", settings: { projection: "perspective", headings: [0], pitches: [0], include_zenith: false, stitch: false, follow_road: false, aspect: "4:3", fov: 80 } },
    { id: "sides", label: "Left & right of road", hint: "Two views perpendicular to the street at each point", settings: { projection: "perspective", follow_road: true, pitches: [0], include_zenith: false, stitch: false, aspect: "1:1", fov: 90 } },
    { id: "eight", label: "8 directions", hint: "Every 45°, each kept as its own sample (Biljecki et al. 2023)", settings: { projection: "perspective", headings: EVEN(8), pitches: [0], include_zenith: false, stitch: false, follow_road: false, aspect: "1:1", fov: 90 } }
  ]
};

const OUTPUTS: Array<{ value: ViewMetric; title: string; detail: string; names: string }> = [
  { value: "view_index", title: "All around the point", detail: "One value per point from the whole surroundings", names: "GVI · SVI · BVI" },
  { value: "view_factor", title: "Looking up at the sky", detail: "Share of the sky dome that is open, green or built", names: "SVF · GVF · BVF" },
  { value: "limited_index", title: "Single camera views", detail: "One value per photo, like a phone or dashcam", names: "Limited GVI · SVI · BVI" }
];

const PITCHES = [-45, -30, -15, 0, 15, 30, 45];
const ASPECTS: ViewAspect[] = ["1:1", "4:3", "16:9"];
const WIDTHS = [256, 400, 512, 768, 1024, 2048];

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

function aspectValue(aspect: ViewAspect) {
  return { "1:1": 1, "4:3": 4 / 3, "16:9": 16 / 9, "2:1": 2 }[aspect];
}

function verticalFov(view: ViewSettings) {
  const half = Math.atan(Math.tan((view.fov * Math.PI) / 360) / aspectValue(view.aspect));
  return (half * 360) / Math.PI;
}

function matchesPreset(view: ViewSettings, preset: Preset) {
  return Object.entries(preset.settings).every(([key, value]) => JSON.stringify(view[key as keyof ViewSettings]) === JSON.stringify(value));
}

function viewCount(view: ViewSettings) {
  if (view.projection !== "perspective") return 1;
  if (isStitched(view)) return 1 + (view.include_zenith ? 1 : 0);
  const headings = view.follow_road ? 2 : view.headings.length;
  return headings * view.pitches.length + (view.include_zenith ? 1 : 0);
}

function isStitched(view: ViewSettings) {
  return view.stitch && view.projection === "perspective" && !view.follow_road && view.headings.length > 1 && view.pitches.length === 1;
}

// Plain-language checks for views that leave parts of the scene out.
function coverageNotes(view: ViewSettings): string[] {
  if (view.projection !== "perspective") return [];
  const notes: string[] = [];
  const vfov = verticalFov(view);
  const headings = view.follow_road ? 2 : view.headings.length;
  const gap = 360 - headings * view.fov;
  if (view.metric === "view_index" && gap > 1) notes.push(`${Math.round(gap)}° of the surroundings fall between the views. Add directions or widen the field of view.`);
  if (view.metric === "view_index" && headings > 1 && gap < -1 && !isStitched(view)) notes.push(`Neighbouring views overlap by ${Math.round(-gap / headings)}° each, so those areas count twice.`);
  if (isStitched(view) && Math.abs(gap) > 1) notes.push("A seamless strip needs the directions × field of view to equal 360°.");
  const top = Math.max(...view.pitches) + vfov / 2;
  const bottom = Math.min(...view.pitches) - vfov / 2;
  notes.push(`Each view sees from ${Math.round(bottom)}° to +${Math.round(top)}° vertically${top < 44 && !view.include_zenith ? "; tree crowns and tall buildings above that are cut off" : ""}.`);
  return notes;
}

function outputSize(view: ViewSettings) {
  if (isStitched(view)) return `${view.width * view.headings.length} × ${Math.round(view.width / aspectValue(view.aspect))} (one strip)`;
  if (view.projection === "equirectangular") return `${view.width} × ${view.width / 2}`;
  if (view.projection === "fisheye") return `${view.width} × ${view.width}`;
  return `${view.width} × ${Math.round(view.width / aspectValue(view.aspect))}`;
}

export function ViewPicker({ view, onChange, pointCount }: { view: ViewSettings; onChange: (view: ViewSettings) => void; pointCount: number }) {
  const presets = PRESETS[view.metric];
  const activePreset = presets.find((preset) => matchesPreset(view, preset));
  const update = (patch: Partial<ViewSettings>) => onChange({ ...view, ...patch });
  const perspective = view.projection === "perspective";
  const panoramaWidth = 512 * 2 ** view.zoom;
  const tileCols = 2 ** view.zoom;
  const tileRows = Math.max(1, 2 ** (view.zoom - 1));
  const images = viewCount(view);
  // Street View JPEG tiles average roughly 0.12 bytes per pixel.
  const panoramaMb = (panoramaWidth * (panoramaWidth / 2) * 0.12) / 1e6;

  function selectOutput(metric: ViewMetric) {
    onChange({ ...view, metric, ...PRESETS[metric][0].settings });
  }

  function toggleHeading(heading: number) {
    const rounded = ((Math.round(heading / 15) * 15) % 360 + 360) % 360;
    const exists = view.headings.some((value) => Math.abs(value - rounded) < 1);
    const headings = exists ? view.headings.filter((value) => Math.abs(value - rounded) >= 1) : [...view.headings, rounded].sort((a, b) => a - b);
    if (headings.length) update({ headings, follow_road: false });
  }

  function togglePitch(pitch: number) {
    const pitches = view.pitches.includes(pitch) ? view.pitches.filter((value) => value !== pitch) : [...view.pitches, pitch].sort((a, b) => a - b);
    if (pitches.length) update({ pitches });
  }

  function handleStripClick(event: MouseEvent<SVGSVGElement>) {
    if (!perspective || view.follow_road) return;
    const box = event.currentTarget.getBoundingClientRect();
    toggleHeading(((event.clientX - box.left) / box.width) * 360);
  }

  const vfov = verticalFov(view);
  const footprints = perspective
    ? [
        ...(view.follow_road ? [90, 270] : view.headings).flatMap((heading) =>
          view.pitches.map((pitch) => ({ heading, pitch, w: view.fov, h: vfov, label: view.follow_road ? (heading === 90 ? "R" : "L") : undefined }))
        ),
        ...(view.include_zenith ? [{ heading: 180, pitch: 90, w: 360, h: view.fov, label: "up" }] : [])
      ]
    : [];

  return (
    <div className="view-picker">
      <fieldset className="view-picker__group">
        <legend>What do you want to measure?</legend>
        <div className="view-picker__outputs" role="radiogroup">
          {OUTPUTS.map((output) => (
            <button key={output.value} type="button" role="radio" aria-checked={view.metric === output.value} onClick={() => selectOutput(output.value)}>
              <strong>{output.title}</strong>
              <span>{output.detail}</span>
              <em>{output.names}</em>
            </button>
          ))}
        </div>
      </fieldset>

      {presets.length > 1 ? (
        <fieldset className="view-picker__group">
          <legend>Views per point</legend>
          <div className="view-picker__chips">
            {presets.map((preset) => (
              <button key={preset.id} type="button" aria-pressed={activePreset?.id === preset.id} title={preset.hint} onClick={() => update(preset.settings)}>
                {preset.label}
              </button>
            ))}
            <span className="view-picker__custom" aria-hidden={Boolean(activePreset)}>{activePreset ? "" : "Custom"}</span>
          </div>
          <p className="view-picker__hint">{activePreset?.hint ?? "Adjusted by hand below."}</p>
        </fieldset>
      ) : null}

      <figure className="view-picker__preview">
        {view.projection === "fisheye" ? (
          <svg viewBox="0 0 200 200" role="img" aria-label="Fisheye of the sky dome">
            <circle cx="100" cy="100" r="96" className="vp-sky" />
            {[30, 60].map((ring) => <circle key={ring} cx="100" cy="100" r={96 - (ring / 90) * 96} className="vp-ring" />)}
            <text x="100" y="12" className="vp-label" textAnchor="middle">N</text>
            <text x="100" y="104" className="vp-label" textAnchor="middle">zenith</text>
          </svg>
        ) : (
          <svg viewBox="0 0 360 180" preserveAspectRatio="none" role="img" aria-label="Panorama with the views that will be cut from it" className={perspective && !view.follow_road ? "is-clickable" : undefined} onClick={handleStripClick}>
            <rect x="0" y="0" width="360" height="90" className="vp-sky" />
            <rect x="0" y="90" width="360" height="90" className="vp-ground" />
            {Array.from({ length: tileCols - 1 }, (_, index) => <line key={`c${index}`} x1={((index + 1) * 360) / tileCols} x2={((index + 1) * 360) / tileCols} y1="0" y2="180" className="vp-tile" />)}
            {Array.from({ length: tileRows - 1 }, (_, index) => <line key={`r${index}`} y1={((index + 1) * 180) / tileRows} y2={((index + 1) * 180) / tileRows} x1="0" x2="360" className="vp-tile" />)}
            <line x1="0" x2="360" y1="90" y2="90" className="vp-horizon" />
            {view.projection === "equirectangular" ? <rect x="1" y="1" width="358" height="178" className="vp-view" /> : null}
            {footprints.map((footprint, index) => {
              const top = Math.max(0, 90 - footprint.pitch - footprint.h / 2);
              const bottom = Math.min(180, 90 - footprint.pitch + footprint.h / 2);
              const left = footprint.heading - footprint.w / 2;
              const parts = footprint.w >= 360 ? [[0, 360]] : left < 0 ? [[left + 360, 360], [0, left + footprint.w]] : left + footprint.w > 360 ? [[left, 360], [0, left + footprint.w - 360]] : [[left, left + footprint.w]];
              return (
                <g key={index}>
                  {parts.map(([x1, x2], part) => <rect key={part} x={x1} y={top} width={x2 - x1} height={bottom - top} className="vp-view" />)}
                  {footprint.label ? <text x={footprint.w >= 360 ? 180 : footprint.heading} y={(top + bottom) / 2 + 4} className="vp-label" textAnchor="middle">{footprint.label}</text> : null}
                </g>
              );
            })}
          </svg>
        )}
        <figcaption>
          {view.projection === "fisheye"
            ? "Rings at 30° and 60° above the horizon. Only pixels inside the circle are counted."
            : view.follow_road
            ? "L and R turn with the street at each point."
            : perspective
            ? "Boxes are the views cut from each panorama. Click the strip to add or remove a direction."
            : "The whole panorama is analysed."}
          {" "}Grid lines are the {tileCols * tileRows} tile{tileCols * tileRows === 1 ? "" : "s"} downloaded per point.
        </figcaption>
      </figure>

      {perspective ? (
        <>
          <fieldset className="view-picker__group">
            <legend>Look up or down <small>(pitch)</small></legend>
            <div className="view-picker__chips">
              {PITCHES.map((pitch) => (
                <button key={pitch} type="button" aria-pressed={view.pitches.includes(pitch)} onClick={() => togglePitch(pitch)}>
                  {pitch > 0 ? `+${pitch}°` : `${pitch}°`}
                </button>
              ))}
              <button type="button" aria-pressed={view.include_zenith} onClick={() => update({ include_zenith: !view.include_zenith })}>Straight up</button>
            </div>
          </fieldset>
          {!view.follow_road ? (
            <fieldset className="view-picker__group">
              <legend>Directions</legend>
              <div className="view-picker__chips">
                {[1, 4, 6, 8].map((count) => (
                  <button key={count} type="button" aria-pressed={JSON.stringify(view.headings) === JSON.stringify(EVEN(count))} onClick={() => update({ headings: EVEN(count) })}>
                    {count === 1 ? "North only" : `${count} evenly`}
                  </button>
                ))}
                {view.metric === "view_index" ? (
                  <button type="button" aria-pressed={view.stitch} onClick={() => update({ stitch: !view.stitch })} title="Join eye-level views into one flat strip image">
                    Join into one strip
                  </button>
                ) : null}
              </div>
            </fieldset>
          ) : null}
          <label className="view-picker__slider">
            <span>How wide each view is <small>(field of view)</small></span>
            <output>{view.fov}°</output>
            <input type="range" min={30} max={150} step={5} value={view.fov} onChange={(event) => update({ fov: Number(event.target.value) })} list="vp-fov-marks" />
            <datalist id="vp-fov-marks"><option value="60" /><option value="90" /><option value="120" /></datalist>
            <small>60° Treepedia · 70–90° phone · 120° dashcam / ultrawide</small>
          </label>
          <fieldset className="view-picker__group">
            <legend>Image shape</legend>
            <div className="view-picker__chips">
              {ASPECTS.map((aspect) => (
                <button key={aspect} type="button" aria-pressed={view.aspect === aspect} onClick={() => update({ aspect })}>{aspect}</button>
              ))}
            </div>
          </fieldset>
        </>
      ) : null}

      <label className="view-picker__slider">
        <span>Panorama detail <small>(download zoom)</small></span>
        <output>{panoramaWidth.toLocaleString()} × {(panoramaWidth / 2).toLocaleString()} px</output>
        <input type="range" min={0} max={5} step={1} value={view.zoom} onChange={(event) => update({ zoom: Number(event.target.value) })} />
        <small>Higher detail downloads more tiles. Old panoramas may top out at a lower level.</small>
      </label>

      <label className="field">
        <span>Saved image width</span>
        <select value={view.width} onChange={(event) => update({ width: Number(event.target.value) })}>
          {WIDTHS.map((width) => <option key={width} value={width}>{width} px</option>)}
        </select>
      </label>

      {coverageNotes(view).length ? (
        <ul className="view-picker__notes">
          {coverageNotes(view).map((note) => <li key={note}>{note}</li>)}
        </ul>
      ) : null}

      <dl className="view-picker__summary">
        <div><dt>Per point</dt><dd>{images} image{images === 1 ? "" : "s"} of {outputSize(view)}</dd></div>
        <div><dt>Download</dt><dd>{tileCols * tileRows} tiles · ≈{panoramaMb < 1 ? panoramaMb.toFixed(2) : panoramaMb.toFixed(1)} MB per point</dd></div>
        <div><dt>For {pointCount} point{pointCount === 1 ? "" : "s"}</dt><dd>{(images * pointCount).toLocaleString()} images · ≈{(panoramaMb * pointCount).toFixed(0)} MB</dd></div>
        <div><dt>Result</dt><dd>{OUTPUTS.find((output) => output.value === view.metric)?.names}{view.metric === "view_index" && images > 1 ? `, averaged over ${images} views` : ""}</dd></div>
      </dl>
    </div>
  );
}
