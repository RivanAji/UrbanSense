import { useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import type { PerceptionMetric, SegmentationMetric, UrbanSenseLayer } from "../../features/layers/layers.types";
import { CLUSTER_COLORS } from "../../features/cluster/kmeans";
import { formatIndicator, INDICATORS } from "../../features/segmentation/indicators";
import "./LayerPanel.css";

export type LayerMove = "up" | "down" | "top" | "bottom";

type LayerPanelProps = {
  /** Top-most first, the order they draw on the map. */
  layers: UrbanSenseLayer[];
  legendFor: (layer: UrbanSenseLayer) => { kind: "point" | "line" | "polygon"; color: string; fill: string };
  onToggle: (layerId: string) => void;
  onDelete: (layerId: string) => void;
  onZoom: (layerId: string) => void;
  onOpacity: (layerId: string, opacity: number) => void;
  onMove: (layerId: string, move: LayerMove) => void;
  onReorder: (layerId: string, beforeLayerId: string | null) => void;
  onStyleMetric: (layerId: string, metric: SegmentationMetric | PerceptionMetric | "cluster") => void;
  /** Hide points below this value of the colour metric; undefined shows all. */
  onMinValue: (layerId: string, value: number | undefined) => void;
  onUploadCsv: (file: File) => void;
  onUploadGeoJson: (file: File) => void;
  icons: { zoom: ReactNode; eye: ReactNode; eyeOff: ReactNode; trash: ReactNode; plus: ReactNode };
};

const TYPE_LABELS: Record<UrbanSenseLayer["type"], string> = {
  boundary: "Study area",
  route: "Route",
  point_sample: "Points",
  street_imagery: "Imagery",
  vector: "Vector",
  heatmap: "Heatmap",
  segmentation_result: "Segmentation",
  perception_result: "Perception"
};

const SEGMENTATION_STYLE: Array<[SegmentationMetric, string]> = INDICATORS.map((item) => [item.key, item.label]);

const PERCEPTION_STYLE: PerceptionMetric[] = ["safety", "lively", "wealthy", "beautiful", "boring", "depressing"];

export function LayerPanel(props: LayerPanelProps) {
  const { layers, onUploadCsv, onUploadGeoJson, icons } = props;
  const [showAdd, setShowAdd] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const geoJsonInputRef = useRef<HTMLInputElement | null>(null);

  function takeFile(file: File) {
    if (/\.csv$/i.test(file.name)) onUploadCsv(file);
    else onUploadGeoJson(file);
    setShowAdd(false);
  }

  function onFileDrop(event: DragEvent) {
    const file = event.dataTransfer.files?.[0];
    setDropActive(false);
    if (file) {
      event.preventDefault();
      takeFile(file);
    }
  }

  return (
    <section
      className={`panel-page layer-panel ${dropActive ? "layer-panel--drop" : ""}`}
      aria-labelledby="layers-heading"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setDropActive(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropActive(false);
      }}
      onDrop={onFileDrop}
    >
      <div className="panel-page__heading">
        <h1 id="layers-heading">Layers</h1>
        <button className="button button--small" type="button" aria-expanded={showAdd} onClick={() => setShowAdd((value) => !value)}>
          {icons.plus} Add data
        </button>
      </div>
      {showAdd ? (
        <div className="upload-menu" role="group" aria-label="Add data">
          <button className="upload-menu__button" type="button" onClick={() => geoJsonInputRef.current?.click()}>
            GeoJSON
          </button>
          <button className="upload-menu__button" type="button" onClick={() => csvInputRef.current?.click()}>
            CSV points
          </button>
          <p className="layer-panel__hint">or drop a .geojson or .csv file here</p>
          <input
            ref={geoJsonInputRef}
            accept=".geojson,.json,application/geo+json,application/json"
            type="file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) takeFile(file);
              event.target.value = "";
            }}
          />
          <input
            ref={csvInputRef}
            accept=".csv,text/csv"
            type="file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) takeFile(file);
              event.target.value = "";
            }}
          />
        </div>
      ) : null}
      {dropActive ? <div className="layer-panel__dropzone">Drop to add as a layer</div> : null}

      <ol className="layer-cards" aria-label="Map layers, top layer first">
        {layers.map((layer, index) => (
          <LayerCard
            key={layer.id}
            {...props}
            layer={layer}
            isFirst={index === 0}
            isLast={index === layers.length - 1}
            dragging={dragging}
            setDragging={setDragging}
          />
        ))}
      </ol>
    </section>
  );
}

function LayerCard({
  layer,
  legendFor,
  isFirst,
  isLast,
  dragging,
  setDragging,
  onToggle,
  onDelete,
  onZoom,
  onOpacity,
  onMove,
  onReorder,
  onStyleMetric,
  onMinValue,
  icons
}: LayerPanelProps & {
  layer: UrbanSenseLayer;
  isFirst: boolean;
  isLast: boolean;
  dragging: string | null;
  setDragging: (layerId: string | null) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const legend = legendFor(layer);
  const opacity = layer.opacity ?? 1;
  const canDelete = layer.type !== "boundary" && layer.type !== "route";
  const styleOptions: Array<[string, string]> =
    layer.type === "segmentation_result"
      ? [
          ...(layer.clusterProfiles ? [["cluster", "Cluster"] as [string, string]] : []),
          ...SEGMENTATION_STYLE.filter(([metric]) => !layer.segmentationMetrics || layer.segmentationMetrics.includes(metric))
        ]
      : layer.type === "perception_result"
        ? PERCEPTION_STYLE.filter((metric) => !layer.perceptionMetrics || layer.perceptionMetrics.includes(metric)).map((metric) => [metric, metric[0].toUpperCase() + metric.slice(1)])
        : [];

  const filterIndicator = layer.type === "segmentation_result" ? INDICATORS.find((item) => item.key === (layer.visualizationMetric ?? "gvi")) : undefined;

  const act = (run: () => void) => () => {
    run();
    setMenuOpen(false);
  };

  return (
    <li
      className={`layer-card ${layer.visible ? "" : "layer-card--hidden"} ${dragging === layer.id ? "layer-card--dragging" : ""}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/x-urbansense-layer", layer.id);
        setDragging(layer.id);
      }}
      onDragEnd={() => setDragging(null)}
      onDragOver={(event) => {
        if (dragging && dragging !== layer.id) event.preventDefault();
      }}
      onDrop={(event) => {
        const moved = event.dataTransfer.getData("text/x-urbansense-layer");
        if (!moved || moved === layer.id) return;
        event.preventDefault();
        event.stopPropagation();
        onReorder(moved, layer.id);
        setDragging(null);
      }}
    >
      <div className="layer-card__row">
        <span className="layer-card__grip" aria-hidden="true" title="Drag to reorder">⋮⋮</span>
        <button
          className="layer-card__icon"
          type="button"
          aria-label={`${layer.visible ? "Hide" : "Show"} ${layer.name}`}
          aria-pressed={layer.visible}
          onClick={() => onToggle(layer.id)}
        >
          {layer.visible ? icons.eye : icons.eyeOff}
        </button>
        <span
          className={`layer-row__symbol layer-row__symbol--${legend.kind}`}
          style={{ "--layer-color": legend.color, "--layer-fill": legend.fill } as CSSProperties}
          aria-hidden="true"
        />
        <span className="layer-card__name" title={layer.name}>{layer.name}</span>
        <span className="layer-card__tag">{TYPE_LABELS[layer.type]}</span>
        <button className="layer-card__icon" type="button" aria-label={`Zoom to ${layer.name}`} onClick={() => onZoom(layer.id)}>
          {icons.zoom}
        </button>
        <button
          className="layer-card__icon"
          type="button"
          aria-label={`More for ${layer.name}`}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
        >
          •••
        </button>
      </div>
      <label className="layer-card__opacity">
        <span>Opacity</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={opacity}
          aria-label={`Opacity of ${layer.name}`}
          onChange={(event) => onOpacity(layer.id, Number(event.target.value))}
        />
        <output>{opacity.toFixed(2)}</output>
      </label>
      {styleOptions.length ? (
        <label className="layer-card__style">
          <span>Colour by</span>
          <select
            value={layer.visualizationMetric ?? styleOptions[0][0]}
            onChange={(event) => {
              onStyleMetric(layer.id, event.target.value as SegmentationMetric | PerceptionMetric | "cluster");
              onMinValue(layer.id, undefined);
            }}
          >
            {styleOptions.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      ) : null}
      {filterIndicator ? (
        <label className="layer-card__opacity">
          <span>Min {filterIndicator.short}</span>
          <input
            type="range"
            min={0}
            max={filterIndicator.max}
            step={filterIndicator.max / 100}
            value={layer.minValue ?? 0}
            aria-label={`Minimum ${filterIndicator.label} shown for ${layer.name}`}
            onChange={(event) => onMinValue(layer.id, Number(event.target.value) || undefined)}
          />
          <output>{formatIndicator(filterIndicator.key, layer.minValue ?? 0)}</output>
        </label>
      ) : null}
      {layer.clusterProfiles && layer.visualizationMetric === "cluster" ? (
        <ul className="layer-card__legend">
          {layer.clusterProfiles.map((profile, index) => (
            <li key={index}>
              <span style={{ background: CLUSTER_COLORS[index % CLUSTER_COLORS.length] }} />
              {index + 1} · {profile.label} ({profile.size})
            </li>
          ))}
        </ul>
      ) : null}
      {menuOpen ? (
        <div className="layer-card__menu" role="menu">
          <button type="button" role="menuitem" disabled={isFirst} onClick={act(() => onMove(layer.id, "top"))}>Bring to top</button>
          <button type="button" role="menuitem" disabled={isFirst} onClick={act(() => onMove(layer.id, "up"))}>Move up</button>
          <button type="button" role="menuitem" disabled={isLast} onClick={act(() => onMove(layer.id, "down"))}>Move down</button>
          <button type="button" role="menuitem" disabled={isLast} onClick={act(() => onMove(layer.id, "bottom"))}>Send to bottom</button>
          {canDelete ? (
            <button className="layer-card__danger" type="button" role="menuitem" onClick={act(() => onDelete(layer.id))}>
              {icons.trash} Remove layer
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
