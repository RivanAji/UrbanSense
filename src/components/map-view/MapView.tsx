import { useEffect, useRef, useState } from "react";
import maplibregl, {
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type StyleSpecification
} from "maplibre-gl";
import type { FeatureCollection, Geometry } from "geojson";
import { MAP_STYLE_URL, URBANSENSE_API_URL, withApiToken } from "../../lib/constants";
import type { LngLat } from "../../lib/geo";
import type { RadiusKilometers } from "../../features/catchment/catchment.types";
import type { UrbanSenseLayer } from "../../features/layers/layers.types";
import "./MapView.css";

const DEFAULT_MAP_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "OpenStreetMap"
    }
  },
  layers: [
    {
      id: "background",
      type: "background",
      paint: {
        "background-color": "#f7f7f7"
      }
    },
    {
      id: "osm-raster",
      type: "raster",
      source: "osm",
      paint: {
        "raster-opacity": 0.72,
        "raster-saturation": -0.65
      }
    }
  ]
};

// Free OpenMapTiles-schema vector tiles (no API key); only the building layer is used for 3D extrusion.
const BUILDING_TILES_URL = "https://tiles.openfreemap.org/planet";
const BUILDINGS_3D_LAYER = "buildings-3d";

function setThreeDimensional(map: MapLibreMap, enabled: boolean) {
  if (enabled) {
    if (!map.getSource("openfreemap")) {
      map.addSource("openfreemap", { type: "vector", url: BUILDING_TILES_URL });
    }
    if (!map.getLayer(BUILDINGS_3D_LAYER)) {
      // Insert under the UrbanSense data layers so analysis points stay visible above buildings.
      const firstDataLayer = map.getStyle().layers?.find((layer) => layer.id.startsWith("urbansense-"))?.id;
      map.addLayer(
        {
          id: BUILDINGS_3D_LAYER,
          type: "fill-extrusion",
          source: "openfreemap",
          "source-layer": "building",
          minzoom: 13,
          paint: {
            "fill-extrusion-color": "#d9d6cf",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.85
          }
        },
        firstDataLayer
      );
    }
    map.setLayoutProperty(BUILDINGS_3D_LAYER, "visibility", "visible");
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.easeTo({ pitch: 60, bearing: map.getBearing() || -20, duration: 600 });
  } else {
    if (map.getLayer(BUILDINGS_3D_LAYER)) {
      map.setLayoutProperty(BUILDINGS_3D_LAYER, "visibility", "none");
    }
    map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
  }
}

type MapViewProps = {
  center: LngLat;
  radiusKilometers: RadiusKilometers;
  layers: UrbanSenseLayer[];
  focusLayer?: { layerId: string; nonce: number } | null;
  onCenterChange: (center: LngLat) => void;
};

export function MapView({ center, radiusKilometers, layers, focusLayer, onCenterChange }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const latestCenterChange = useRef(onCenterChange);
  const latestLayers = useRef(layers);
  const initialCenter = useRef(center);
  const hoverPopup = useRef<maplibregl.Popup | null>(null);
  const [mode, setMode] = useState<"2d" | "3d">("2d");

  latestCenterChange.current = onCenterChange;
  latestLayers.current = layers;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE_URL || DEFAULT_MAP_STYLE,
      center: [initialCenter.current.lng, initialCenter.current.lat],
      zoom: 15,
      maxPitch: 75,
      dragRotate: false,
      attributionControl: false
    });
    map.touchZoomRotate.disableRotation();

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), "bottom-right");
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: "UrbanSense"
      }),
      "bottom-left"
    );

    map.on("load", () => {
      syncLayers(map, latestLayers.current, radiusKilometers);
    });

    map.on("click", (event) => {
      const queryLayers = renderedLayerIds(map, latestLayers.current);
      const features = queryLayers.length
        ? map.queryRenderedFeatures(event.point, { layers: queryLayers })
        : [];

      const popupFeature = features.find((feature) => isSegmentationFeature(feature.properties ?? {}) || isPerceptionFeature(feature.properties ?? {}))
        ?? features.find((feature) => feature.properties?.provider || feature.properties?.segmentation_preview_url);
      if (popupFeature) {
        const properties = popupFeature.properties ?? {};
        const html = isSegmentationFeature(properties)
          ? buildSegmentationPopupHtml(properties, absolutePreviewUrl(properties.segmentation_preview_url as string | undefined))
          : isPerceptionFeature(properties)
          ? buildPerceptionPopupHtml(properties)
          : buildPopupHtml(properties, absolutePreviewUrl(properties.preview_url as string | undefined));
        new maplibregl.Popup()
          .setLngLat(event.lngLat)
          .setHTML(html)
          .addTo(map);
        return;
      }

      latestCenterChange.current({ lng: event.lngLat.lng, lat: event.lngLat.lat });
    });

    map.on("mousemove", (event) => {
      const queryLayers = renderedLayerIds(map, latestLayers.current);
      if (!queryLayers.length) {
        map.getCanvas().style.cursor = "crosshair";
        return;
      }
      const features = map.queryRenderedFeatures(event.point, {
        layers: queryLayers
      });
      const feature = features.find((item) => item.properties && (isSegmentationFeature(item.properties) || isPerceptionFeature(item.properties)))
        ?? features.find((item) => item.properties && !item.properties.radius_km);
      if (!feature) {
        map.getCanvas().style.cursor = "crosshair";
        hoverPopup.current?.remove();
        hoverPopup.current = null;
        return;
      }
      map.getCanvas().style.cursor = "pointer";
      const properties = feature.properties ?? {};
      const html = isSegmentationFeature(properties)
        ? buildSegmentationPopupHtml(properties, absolutePreviewUrl(properties.segmentation_preview_url as string | undefined))
        : isPerceptionFeature(properties)
        ? buildPerceptionPopupHtml(properties)
        : properties.provider
        ? buildPopupHtml(properties, absolutePreviewUrl(properties.preview_url as string | undefined))
        : buildAttributePopupHtml(properties);
      if (!hoverPopup.current) {
        hoverPopup.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
      }
      hoverPopup.current.setLngLat(event.lngLat).setHTML(html).addTo(map);
    });

    map.on("mouseleave", () => {
      map.getCanvas().style.cursor = "crosshair";
      hoverPopup.current?.remove();
      hoverPopup.current = null;
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.isStyleLoaded()) {
      return;
    }

    syncLayers(map, layers, radiusKilometers);
  }, [layers, radiusKilometers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    map.easeTo({
      center: [center.lng, center.lat],
      duration: 350
    });
  }, [center]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusLayer) {
      return;
    }

    const layer = latestLayers.current.find((item) => item.id === focusLayer.layerId);
    if (!layer?.geojson) {
      return;
    }

    const bounds = boundsFor(toFeatureCollection(layer.geojson as FeatureCollection));
    if (!bounds) {
      return;
    }

    map.fitBounds(bounds, {
      padding: 72,
      duration: 650,
      essential: true,
      maxZoom: layer.type === "point_sample" ? 16 : 17
    });
  }, [focusLayer?.layerId, focusLayer?.nonce]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (map.isStyleLoaded()) {
      setThreeDimensional(map, mode === "3d");
    } else {
      map.once("load", () => setThreeDimensional(map, mode === "3d"));
    }
  }, [mode]);

  return (
    <div className="map-view">
      <div className="map-view__canvas" ref={containerRef} aria-label="Interactive urban sensing map" />
      <div className="map-view__mode" role="radiogroup" aria-label="Map view">
        {(["2d", "3d"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            className={mode === value ? "is-active" : ""}
            onClick={() => setMode(value)}
          >
            {value.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );
}

function boundsFor(collection: FeatureCollection): maplibregl.LngLatBoundsLike | null {
  const points = collection.features.flatMap((feature) =>
    "coordinates" in feature.geometry ? flattenCoordinates(feature.geometry.coordinates) : []
  );
  if (!points.length) {
    return null;
  }
  const bounds = new maplibregl.LngLatBounds(points[0], points[0]);
  for (const point of points.slice(1)) {
    bounds.extend(point);
  }
  return bounds;
}

function flattenCoordinates(coordinates: unknown): [number, number][] {
  if (!Array.isArray(coordinates)) {
    return [];
  }
  if (
    coordinates.length >= 2 &&
    typeof coordinates[0] === "number" &&
    typeof coordinates[1] === "number"
  ) {
    return [[coordinates[0], coordinates[1]]];
  }
  return coordinates.flatMap((item) => flattenCoordinates(item));
}

function syncLayers(map: MapLibreMap, layers: UrbanSenseLayer[], radiusKilometers: RadiusKilometers) {
  removeStaleLayers(map, layers);

  for (const layer of layers) {
    if (!layer.geojson) {
      continue;
    }

    const sourceId = sourceIdFor(layer);
    const data = toFeatureCollection(layer.geojson as FeatureCollection);
    const source = map.getSource(sourceId) as GeoJSONSource | undefined;

    if (source) {
      source.setData(data);
      if (layer.type === "boundary" && map.getLayer(`${sourceId}-label`)) {
        map.setLayoutProperty(`${sourceId}-label`, "text-field", `${radiusKilometers.toFixed(2)} km`);
      }
      continue;
    }

    map.addSource(sourceId, {
      type: "geojson",
      data
    });

    addLayerStyle(map, layer, radiusKilometers);
  }
}

function removeStaleLayers(map: MapLibreMap, layers: UrbanSenseLayer[]) {
  const activeSources = new Set(layers.map(sourceIdFor));
  const style = map.getStyle();
  const staleSources = Object.keys(style.sources).filter(
    (sourceId) => sourceId.startsWith("urbansense-") && !activeSources.has(sourceId)
  );

  for (const styleLayer of [...style.layers].reverse()) {
    const source = "source" in styleLayer ? styleLayer.source : undefined;
    if (typeof source === "string" && staleSources.includes(source) && map.getLayer(styleLayer.id)) {
      map.removeLayer(styleLayer.id);
    }
  }

  for (const sourceId of staleSources) {
    if (map.getSource(sourceId)) {
      map.removeSource(sourceId);
    }
  }
}

function addLayerStyle(map: MapLibreMap, layer: UrbanSenseLayer, radiusKilometers: RadiusKilometers) {
  const source = sourceIdFor(layer);
  const data = toFeatureCollection(layer.geojson as FeatureCollection);

  if (layer.type === "boundary") {
    map.addLayer({
      id: `${source}-fill`,
      type: "fill",
      source,
      paint: {
        "fill-color": "#1b1e1d",
        "fill-opacity": 0.04
      }
    });
    map.addLayer({
      id: `${source}-outline`,
      type: "line",
      source,
      paint: {
        "line-color": "#1b1e1d",
        "line-width": 2,
        "line-dasharray": [1.2, 2.2]
      }
    });
    map.addLayer({
      id: `${source}-label`,
      type: "symbol",
      source,
      layout: {
        "text-field": `${radiusKilometers.toFixed(2)} km`,
        "text-anchor": "center"
      },
      paint: {
        "text-color": "#071118",
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.4
      }
    });
    return;
  }

  if (layer.type === "vector") {
    const isIsochrone = data.features.some((feature) =>
      feature.properties?.analysis === "isochrone" || feature.properties?.analysis === "isochrone_network"
    );
    const isFigureGround = data.features.some((feature) => feature.properties?.analysis === "figure_ground");
    map.addLayer({
      id: `${source}-fill`,
      type: "fill",
      source,
      paint: {
        "fill-color": isIsochrone ? "#7c3cff" : isFigureGround ? "#111111" : "#d8d8d8",
        "fill-opacity": isIsochrone ? 0.16 : isFigureGround ? 0.68 : 0.42
      }
    });
    map.addLayer({
      id: `${source}-line`,
      type: "line",
      source,
      paint: {
        "line-color": isIsochrone ? "#7c3cff" : "#202020",
        "line-width": isIsochrone ? 2.4 : 1.4,
        "line-opacity": isIsochrone ? 0.9 : 0.72
      }
    });
    return;
  }

  if (layer.type === "heatmap") {
    const weightProperty = layer.heatmapWeightProperty ?? "weight";
    map.addLayer({
      id: `${source}-heat`,
      type: "heatmap",
      source,
      paint: {
        "heatmap-weight": ["interpolate", ["linear"], ["coalesce", ["get", weightProperty], 0], 0, 0, 1, 1],
        "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 0.8, 16, 1.8],
        "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 11, 12, 16, 34],
        "heatmap-opacity": 0.78,
        "heatmap-color": [
          "interpolate",
          ["linear"],
          ["heatmap-density"],
          0,
          "rgba(0, 128, 255, 0)",
          0.25,
          "#9fe6ff",
          0.5,
          "#31c18f",
          0.75,
          "#ffd84d",
          1,
          "#d92323"
        ]
      }
    });
    return;
  }

  const color = layer.type === "street_imagery"
    ? "#ff1f1f"
    : layer.type === "perception_result"
      ? perceptionColorExpression(layer.visualizationMetric ?? "safety")
      : layer.type === "segmentation_result"
        ? segmentationColorExpression(layer.visualizationMetric ?? "gvi")
        : "#00d53f";

  map.addLayer({
    id: `${source}-circle`,
    type: "circle",
    source,
    paint: {
      "circle-radius": layer.type === "point_sample" ? 4 : 5,
      "circle-color": color,
      "circle-opacity": 0.88,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1
    }
  });
}

function sourceIdFor(layer: UrbanSenseLayer): string {
  return `urbansense-${layer.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function layerLayerIds(layer: UrbanSenseLayer): string[] {
  const source = sourceIdFor(layer);
  if (layer.type === "boundary") {
    return [`${source}-fill`, `${source}-outline`, `${source}-label`];
  }
  if (layer.type === "vector") {
    return [`${source}-line`, `${source}-fill`];
  }
  if (layer.type === "heatmap") {
    return [`${source}-heat`];
  }
  return [`${source}-circle`];
}

function segmentationColorExpression(metric: string): ExpressionSpecification {
  const ramps: Record<string, [string, string, string]> = {
    gvi: ["#e4efe5", "#4c8c55", "#1f4425"],
    svi: ["#e6f0f8", "#6ea6cf", "#24506f"],
    bvi: ["#f3e9e3", "#a0715a", "#4f3122"],
    rvi: ["#eeeef0", "#7c7f86", "#2e3034"]
  };
  const [low, mid, high] = ramps[metric] ?? ramps.gvi;
  return ["interpolate", ["linear"], ["coalesce", ["get", metric], 0], 0, low, 0.5, mid, 1, high];
}

// Perception scores run 1 (low) to 9 (high).
function perceptionColorExpression(metric: string): ExpressionSpecification {
  return ["interpolate", ["linear"], ["coalesce", ["get", metric], 5], 1, "#b5533c", 5, "#edede8", 9, "#3e7ca8"];
}

function renderedLayerIds(map: MapLibreMap, layers: UrbanSenseLayer[]): string[] {
  return layers.flatMap((layer) => layerLayerIds(layer)).filter((layerId) => Boolean(map.getLayer(layerId)));
}

function toFeatureCollection(geojson: FeatureCollection | { type: string; geometry?: Geometry }): FeatureCollection {
  if (geojson.type === "FeatureCollection") {
    return geojson as FeatureCollection;
  }
  return {
    type: "FeatureCollection",
    features: [geojson as FeatureCollection["features"][number]]
  };
}

function buildPopupHtml(properties: Record<string, unknown>, previewUrl: string | undefined): string {
  const imageHtml = previewUrl
    ? `<img src="${escapeHtml(previewUrl)}" alt="" />`
    : `<p class="map-popup__expired">Preview expired. Fetch again.</p>`;

  return `
    <div class="map-popup">
      <strong>${escapeHtml(String(properties.provider ?? "Street imagery"))}</strong>
      <dl>
        <dt>Image ID</dt><dd>${escapeHtml(String(properties.image_id ?? properties.pano_id ?? "-"))}</dd>
        <dt>Capture date</dt><dd>${escapeHtml(String(properties.capture_date ?? "-"))}</dd>
        <dt>Transform</dt><dd>${escapeHtml(displayTransform(properties.transform))}</dd>
        <dt>Resolution</dt><dd>${escapeHtml(displayResolution(properties.resolution))}</dd>
        <dt>FoV</dt><dd>${escapeHtml(displayFov(properties.fov, properties.fov_degrees))}</dd>
        <dt>Heading</dt><dd>${escapeHtml(displayHeading(properties.heading))}</dd>
        <dt>Status</dt><dd>TEMP</dd>
      </dl>
      ${imageHtml}
    </div>
  `;
}

function buildSegmentationPopupHtml(properties: Record<string, unknown>, previewUrl: string | undefined): string {
  const rows = ["sample_id", "gvi", "bvi", "svi", "rvi", "other", "status"]
    .filter((key) => properties[key] !== null && properties[key] !== undefined)
    .map((key) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(formatPopupValue(properties[key]))}</dd>`)
    .join("");
  const imageHtml = previewUrl
    ? `<img src="${escapeHtml(previewUrl)}" alt="Segmentation result preview" />`
    : "";
  return `<div class="map-popup map-popup--attributes"><strong>Feature Attributes</strong><dl>${rows}</dl>${imageHtml}</div>`;
}

function buildPerceptionPopupHtml(properties: Record<string, unknown>): string {
  const rows = ["sample_id", "safety", "lively", "wealthy", "beautiful", "boring", "depressing", "perception_model", "status"]
    .filter((key) => properties[key] !== null && properties[key] !== undefined)
    .map((key) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(formatPopupValue(properties[key]))}</dd>`)
    .join("");
  return `<div class="map-popup map-popup--attributes"><strong>PlacePulse Perception</strong><dl>${rows}</dl></div>`;
}

function isSegmentationFeature(properties: Record<string, unknown>): boolean {
  return ["gvi", "bvi", "svi", "rvi"].some((key) => typeof properties[key] === "number");
}

function isPerceptionFeature(properties: Record<string, unknown>): boolean {
  return ["safety", "lively", "wealthy", "beautiful", "boring", "depressing"].some((key) => typeof properties[key] === "number");
}

function formatPopupValue(value: unknown): string {
  return typeof value === "number" ? Number(value.toFixed(3)).toString() : String(value);
}

function displayTransform(transform: unknown): string {
  if (transform === "fisheye") {
    return "Bird Eye View";
  }
  if (transform === "panorama") {
    return "360 Degree";
  }
  if (transform === "perspective") {
    return "Perspective View";
  }
  return String(transform ?? "-");
}

function displayResolution(resolution: unknown): string {
  if (resolution === "medium") {
    return "medium (1024 x 512)";
  }
  if (resolution === "high") {
    return "high (2048 x 1024)";
  }
  return "low (512 x 216)";
}

function displayFov(fov: unknown, degrees: unknown): string {
  if (typeof degrees === "number") {
    return `${String(fov ?? "standard")} (${degrees}°)`;
  }
  if (fov === "narrow") {
    return "narrow (60°)";
  }
  if (fov === "wide") {
    return "wide (110°)";
  }
  return "standard (90°)";
}

function displayHeading(heading: unknown): string {
  return typeof heading === "number" ? `${heading}°` : "-";
}

function buildAttributePopupHtml(properties: Record<string, unknown>): string {
  const entries = Object.entries(properties)
    .filter(([key, value]) => value !== null && value !== undefined && key !== "image_path")
    .slice(0, 8);
  const rows = entries.length
    ? entries.map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(String(value))}</dd>`).join("")
    : "<dt>Layer</dt><dd>No attributes</dd>";
  return `<div class="map-popup map-popup--attributes"><strong>Feature Attributes</strong><dl>${rows}</dl></div>`;
}

function absolutePreviewUrl(previewUrl: string | undefined): string | undefined {
  if (!previewUrl) {
    return undefined;
  }
  if (/^https?:\/\//.test(previewUrl)) {
    return previewUrl;
  }
  return withApiToken(`${URBANSENSE_API_URL}${previewUrl}`);
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
