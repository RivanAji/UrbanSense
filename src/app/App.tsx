import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { area } from "@turf/turf";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon, Position } from "geojson";
import {
  fetchProgress,
  importPhotoFolder,
  importProvider,
  runPerception,
  runSegmentation,
  uploadCsv,
  uploadGeoJson,
  type OsmSource
} from "../api/urbansenseApi";
import { MapView } from "../components/map-view/MapView";
import { LayerPanel, type LayerMove } from "../components/layer-panel/LayerPanel";
import { StudyAreaPanel, type AreaMode } from "../components/study-area/StudyAreaPanel";
import { DEFAULT_CORRIDOR_METERS, projectOntoRoute, routeCorridor, routeFeatures, routeLengthKm, routeLine } from "../features/route/route.utils";
import { RouteProfile, type ProfileRow, type ProfileSample } from "../components/route-profile/RouteProfile";
import type { RadiusKilometers } from "../features/catchment/catchment.types";
import { createCatchmentCircle } from "../features/catchment/catchment.utils";
import { calculateFigureGroundMetrics, clipToSite } from "../features/figure-ground/figureGround.utils";
import type { FigureGroundMetrics } from "../features/figure-ground/figureGround.types";
import type {
  AnalysisReport,
  PerceptionSample,
  PerceptionSummary,
  ProcessingStatus,
  ProviderId,
  PerceptionMetric,
  SegmentationMetric,
  SegmentationSample,
  SegmentationSummary,
  UrbanSenseLayer,
  ViewSettings
} from "../features/layers/layers.types";
import { DEFAULT_VIEW, ViewPicker } from "../components/view-picker/ViewPicker";
import { DEFAULT_CENTER, DEFAULT_RADIUS_KILOMETERS } from "../lib/constants";
import type { LngLat } from "../lib/geo";
import "./App.css";

type LeftTool = "radius" | "layers" | "report" | "download";
type AnalysisView =
  | "home"
  | "osm"
  | "google_streetview"
  | "mapillary"
  | "kartaview"
  | "global_streetscape"
  | "generate_points"
  | "heatmap"
  | "segmentation"
  | "perception"
  | "figure_ground"
  | "catchment_area"
  | "photo_folder";

type IconName =
  | "radius"
  | "layers"
  | "report"
  | "download"
  | "panel"
  | "plus"
  | "eye"
  | "eyeOff"
  | "trash"
  | "zoom"
  | "arrow"
  | "close"
  | "map"
  | "pin"
  | "leaf"
  | "building"
  | "sky"
  | "road"
  | "shield"
  | "coin"
  | "smile"
  | "spark"
  | "meh"
  | "sad"
  | "folder";

type ReportMetric = {
  key: string;
  label: string;
  value?: number;
  colors: [string, string];
};

const leftTools: Array<{ id: LeftTool; label: string; icon: IconName }> = [
  { id: "radius", label: "Study area", icon: "radius" },
  { id: "layers", label: "Layers", icon: "layers" },
  { id: "report", label: "Report", icon: "report" },
  { id: "download", label: "Download", icon: "download" }
];

// Matches the backend's max_points_per_job.
const MAX_POINTS_PER_JOB = 1000;

const perceptionOptions: Array<{ value: PerceptionMetric; label: string }> = [
  { value: "safety", label: "Safety" },
  { value: "wealthy", label: "Wealthy" },
  { value: "lively", label: "Lively" },
  { value: "beautiful", label: "Beautiful" },
  { value: "boring", label: "Boring" },
  { value: "depressing", label: "Depressing" }
];

function App() {
  const [center, setCenter] = useState<LngLat>(DEFAULT_CENTER);
  const [radiusKilometers, setRadiusKilometers] = useState<RadiusKilometers>(DEFAULT_RADIUS_KILOMETERS);
  const [areaMode, setAreaMode] = useState<AreaMode>("radius");
  const [route, setRoute] = useState<Position[]>([]);
  const [drawingRoute, setDrawingRoute] = useState(false);
  const [corridorMeters, setCorridorMeters] = useState(DEFAULT_CORRIDOR_METERS);
  const [profileCursor, setProfileCursor] = useState<Position | null>(null);
  const [leftTool, setLeftTool] = useState<LeftTool>("radius");
  const [analysisView, setAnalysisView] = useState<AnalysisView>("home");
  const [analysisOpen, setAnalysisOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(true);
  // Layer ids top-most first; a layer not listed yet (just added) goes on top.
  const [layerOrder, setLayerOrder] = useState<string[]>(["route", "boundary"]);
  const [processingStatus, setProcessingStatus] = useState<ProcessingStatus>("Idle");
  const [progressPercent, setProgressPercent] = useState(0);
  const [processingDetail, setProcessingDetail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState("boundary");
  const [query, setQuery] = useState<"building" | "street">("building");
  const [osmSource, setOsmSource] = useState<OsmSource>("auto");
  const [gsSubset, setGsSubset] = useState<"all_data" | "manual_labels" | "train" | "test" | "img_tar">("manual_labels");
  const [pointSpacingMeters, setPointSpacingMeters] = useState(50);
  const [walkingMinutes, setWalkingMinutes] = useState(5);
  const [walkingSpeedKmh, setWalkingSpeedKmh] = useState(4);
  const [heatmapAttribute, setHeatmapAttribute] = useState("gvi");
  const [apiKey, setApiKey] = useState("");
  const [rememberApiKey, setRememberApiKey] = useState(false);
  const [viewSettings, setViewSettings] = useState<ViewSettings>(DEFAULT_VIEW);
  const [segmentationMetrics, setSegmentationMetrics] = useState<SegmentationMetric[]>([...SEGMENTATION_METRICS]);
  const [perceptionMetric, setPerceptionMetric] = useState<PerceptionMetric>("safety");
  useEffect(() => {
    window.urbansenseDesktop?.getSecret("mapillary_api_key").then((saved) => {
      if (saved) {
        setApiKey(saved);
        setRememberApiKey(true);
      }
    });
  }, []);
  const [photoFolder, setPhotoFolder] = useState<PhotoFolderState | null>(null);
  const [focusLayer, setFocusLayer] = useState<{ layerId: string; nonce: number } | null>(null);
  const [report, setReport] = useState<AnalysisReport>({
    pointCount: 0,
    processedCount: 0,
    failedCount: 0
  });

  const catchmentCircle = useMemo(
    () => createCatchmentCircle(center, radiusKilometers),
    [center, radiusKilometers]
  );
  // The study area every OSM download and the solid / void analysis use: the circle, or the route corridor.
  const studyArea = useMemo<Feature<Polygon | MultiPolygon>>(() => {
    const corridor = areaMode === "route" ? routeCorridor(route, corridorMeters) : null;
    if (corridor) {
      return { ...corridor, properties: { label: `${routeLengthKm(route).toFixed(2)} km route`, corridor_m: corridorMeters } };
    }
    return { ...catchmentCircle, properties: { ...catchmentCircle.properties, label: `${radiusKilometers.toFixed(2)} km` } };
  }, [areaMode, route, corridorMeters, catchmentCircle, radiusKilometers]);
  const [layerOverrides, setLayerOverrides] = useState<Record<string, Partial<UrbanSenseLayer>>>({});
  const [dynamicLayers, setDynamicLayers] = useState<UrbanSenseLayer[]>([]);

  const baseLayers = useMemo<UrbanSenseLayer[]>(
    () => [
      {
        id: "boundary",
        name: "Boundary",
        type: "boundary",
        status: "TEMP",
        visible: true,
        source: "generated",
        geojson: { type: "FeatureCollection", features: [studyArea] },
        createdAt: new Date(0).toISOString()
      },
      ...(areaMode === "route" && route.length
        ? [{
            id: "route",
            name: "Route",
            type: "route" as const,
            status: "TEMP" as const,
            visible: true,
            source: "generated" as const,
            geojson: routeFeatures(route),
            createdAt: new Date(0).toISOString()
          }]
        : [])
    ],
    [studyArea, areaMode, route]
  );

  const layers = useMemo<UrbanSenseLayer[]>(() => {
    const rank = (id: string) => layerOrder.indexOf(id);
    return [...dynamicLayers, ...baseLayers]
      .filter((layer) => layerOverrides[layer.id]?.geojson !== null)
      .map((layer, index) => ({ layer: { ...layer, ...layerOverrides[layer.id] }, index }))
      .sort((a, b) => rank(a.layer.id) - rank(b.layer.id) || a.index - b.index)
      .map(({ layer }) => layer);
  }, [baseLayers, dynamicLayers, layerOverrides, layerOrder]);

  const visibleLayers = useMemo(() => layers.filter((layer) => layer.visible), [layers]);
  const boundaryLayers = layers.filter((layer) => layer.type === "boundary");
  const pointLayers = layers.filter((layer) => layer.type === "point_sample");
  const lineLayers = layers.filter((layer) => hasLineGeometry(layer.geojson) && !isIsochroneLayer(layer));
  const imageryLayers = layers.filter((layer) => layer.type === "street_imagery");
  // Route profile: result points near the route, ordered A to B.
  const routeProfile = useMemo(() => {
    const line = areaMode === "route" ? routeLine(route) : null;
    if (!line) return null;
    const segLayer = layers.find((layer) => layer.type === "segmentation_result");
    const perLayer = layers.find((layer) => layer.type === "perception_result");
    if (!segLayer && !perLayer) return null;
    const rows: ProfileRow[] = [];
    const byKey = new Map<string, ProfileSample>();
    const maxOffset = Math.max(corridorMeters * 1.5, 25);
    const collect = (layer: UrbanSenseLayer | undefined, keys: string[]) => {
      for (const feature of toFeatureCollection(layer?.geojson ?? null).features) {
        if (feature.geometry?.type !== "Point") continue;
        const coordinate = feature.geometry.coordinates;
        const { km, offsetMeters } = projectOntoRoute(line, coordinate);
        if (offsetMeters > maxOffset) continue;
        const id = coordinate.map((value) => value.toFixed(6)).join(",");
        const sample = byKey.get(id) ?? { km, coordinate, values: {} };
        for (const key of keys) {
          const value = Number(feature.properties?.[key]);
          if (feature.properties?.[key] != null && Number.isFinite(value)) sample.values[key] = value;
        }
        byKey.set(id, sample);
      }
    };
    if (segLayer) {
      const metrics = segLayer.segmentationMetrics ?? SEGMENTATION_METRICS;
      collect(segLayer, metrics);
      for (const chip of SEGMENTATION_CHIPS.filter((item) => metrics.includes(item.metric))) {
        rows.push({ key: chip.metric, label: chip.label, color: chip.color, scale: (v) => v, format: (v) => `${(v * 100).toFixed(0)}%` });
      }
    }
    if (perLayer) {
      collect(perLayer, PERCEPTION_ROWS.map((row) => row.key));
      // Perception scores run 1 to 9.
      for (const row of PERCEPTION_ROWS) rows.push({ ...row, scale: (v) => (v - 1) / 8, format: (v) => v.toFixed(1) });
    }
    const samples = [...byKey.values()].sort((a, b) => a.km - b.km);
    return samples.length ? { lengthKm: routeLengthKm(route), samples, rows } : null;
  }, [areaMode, route, layers, corridorMeters]);

  const heatmapInputLayers = layers.filter((layer) => layer.type === "segmentation_result" || layer.type === "perception_result");
  const buildingLayers = layers.filter((layer) => isBuildingLayer(layer));
  const resultLayers = layers.filter(
    (layer) => layer.type === "segmentation_result" || layer.type === "perception_result" || layer.type === "heatmap" || layer.status === "RESULT"
  );
  const isProcessing = !["Idle", "Completed", "Failed"].includes(processingStatus);

  function beginProcessing(status: ProcessingStatus, detail = "") {
    setProcessingStatus(status);
    setProcessingDetail(detail);
    setProgressPercent(0);
    window.requestAnimationFrame(() => setProgressPercent(8));
  }

  // Polls the backend while a long request runs so the status line shows each step, like terminal output.
  async function withLiveProgress<T>(run: (taskId: string) => Promise<T>): Promise<T> {
    const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    let polling = true;
    const poll = async () => {
      while (polling) {
        try {
          const progress = await fetchProgress(taskId);
          if (polling && progress.message) {
            setProcessingDetail(progress.message);
            if (progress.total) {
              setProgressPercent(Math.max(8, Math.min(97, ((progress.done ?? 0) / progress.total) * 100)));
            }
          }
        } catch {
          // Progress is cosmetic; the request itself reports errors.
        }
        await new Promise((resolve) => window.setTimeout(resolve, 400));
      }
    };
    void poll();
    try {
      return await run(taskId);
    } finally {
      polling = false;
    }
  }

  function finishProcessing(status: "Completed" | "Failed" = "Completed") {
    setProgressPercent(100);
    window.setTimeout(() => {
      setProcessingStatus(status);
      setProcessingDetail("");
      setProgressPercent(0);
    }, 320);
  }

  function upsertLayer(layer: UrbanSenseLayer) {
    setDynamicLayers((current) => [layer, ...current.filter((item) => item.id !== layer.id)]);
    setLayerOverrides((current) => {
      const next = { ...current };
      delete next[layer.id];
      return next;
    });
  }

  function toggleLayer(layerId: string) {
    setLayerOverrides((current) => ({
      ...current,
      [layerId]: {
        ...current[layerId],
        visible: current[layerId]?.visible === false
      }
    }));
  }

  function overrideLayer(layerId: string, patch: Partial<UrbanSenseLayer>) {
    setLayerOverrides((current) => ({ ...current, [layerId]: { ...current[layerId], ...patch } }));
  }

  function moveLayer(layerId: string, move: LayerMove) {
    const ids = layers.map((layer) => layer.id).filter((id) => id !== layerId);
    const from = layers.findIndex((layer) => layer.id === layerId);
    const to = move === "top" ? 0 : move === "bottom" ? ids.length : move === "up" ? Math.max(0, from - 1) : Math.min(ids.length, from + 1);
    ids.splice(to, 0, layerId);
    setLayerOrder(ids);
  }

  function reorderLayer(layerId: string, beforeLayerId: string | null) {
    const ids = layers.map((layer) => layer.id).filter((id) => id !== layerId);
    const target = beforeLayerId ? ids.indexOf(beforeLayerId) : -1;
    const from = layers.findIndex((layer) => layer.id === layerId);
    // Dragging down drops below the target, dragging up drops above it.
    const to = target < 0 ? ids.length : target + (from <= target ? 1 : 0);
    ids.splice(to, 0, layerId);
    setLayerOrder(ids);
  }

  function zoomToLayer(layerId: string) {
    setFocusLayer({ layerId, nonce: Date.now() });
  }

  function deleteLayer(layerId: string) {
    setDynamicLayers((current) => current.filter((layer) => layer.id !== layerId));
    setLayerOverrides((current) => ({
      ...current,
      [layerId]: {
        ...current[layerId],
        visible: false,
        geojson: null
      }
    }));
  }

  async function handleUploadCsv(file: File) {
    setError(null);
    beginProcessing("Preparing temporary files", `Reading ${file.name}`);
    try {
      await validateCsvFile(file);
      const response = await uploadCsv(file);
      const layerId = `point_sample_${Date.now()}`;
      upsertLayer({
        id: layerId,
        name: "Point Sample Data",
        type: "point_sample",
        status: "TEMP",
        visible: true,
        source: "csv",
        geojson: response.points_geojson,
        createdAt: new Date().toISOString()
      });
      setSelectedLayerId(layerId);
      setReport((current) => ({ ...current, pointCount: response.point_count }));
      finishProcessing();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "CSV upload failed");
      finishProcessing("Failed");
    }
  }

  async function handleUploadGeoJson(file: File) {
    setError(null);
    beginProcessing("Preparing temporary files", `Validating ${file.name}`);
    try {
      const response = await uploadGeoJson(file);
      const layerId = `uploaded_${Date.now()}`;
      const fileName = file.name.replace(/\.[^/.]+$/, "") || "Uploaded GeoJSON";
      upsertLayer({
        id: layerId,
        name: fileName,
        type: response.layer_type,
        status: "TEMP",
        visible: true,
        source: "geojson",
        geojson: response.geojson,
        createdAt: new Date().toISOString()
      });
      setSelectedLayerId(layerId);
      if (response.layer_type === "point_sample") {
        setReport((current) => ({ ...current, pointCount: response.feature_count }));
      }
      finishProcessing();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "GeoJSON upload failed");
      finishProcessing("Failed");
    }
  }

  async function handleImport(provider: ProviderId) {
    setError(null);
    const validLayers = provider === "osm" ? boundaryLayers : provider === "global_streetscape" ? [] : pointLayers;
    const inputLayer = validLayers.find((layer) => layer.id === selectedLayerId) ?? validLayers[0];
    const inputCount = inputLayer?.geojson?.type === "FeatureCollection" ? inputLayer.geojson.features.length : 0;
    beginProcessing(
      provider === "osm" ? "Preparing temporary files" : "Fetching imagery",
      provider === "osm" && osmSource === "geofabrik"
        ? "Geofabrik: first use downloads the region file (Java ≈ 900 MB), then extracts your area"
        : provider === "google_streetview"
        ? `Streetlevel queue: ${Math.max(inputCount, 1)} point${inputCount === 1 ? "" : "s"} · zoom ${viewSettings.zoom} · ${viewSettings.width} px`
        : `${providerLabel(provider)} job running`
    );
    if (!inputLayer && provider !== "global_streetscape") {
      setError(provider === "osm" ? "Select boundary layer first." : "Upload point sample data first.");
      finishProcessing("Failed");
      return;
    }

    try {
      const response = await withLiveProgress((taskId) => importProvider({
        task_id: taskId,
        provider,
        input_layer_id: inputLayer?.id ?? "global_streetscape",
        input_layer_geojson: inputLayer?.geojson?.type === "FeatureCollection" ? inputLayer.geojson : undefined,
        query: provider === "osm" ? query : undefined,
        osm_source: provider === "osm" ? osmSource : undefined,
        gs_subset: provider === "global_streetscape" ? gsSubset : undefined,
        api_key: provider === "mapillary" ? apiKey || undefined : undefined,
        view: provider === "google_streetview" ? viewSettings : undefined,
        max_points: Math.min(Math.max(inputCount, 1), MAX_POINTS_PER_JOB)
      }));
      const geojson = response.points_geojson ?? response.geojson ?? createMockProviderLayer(provider, inputLayer?.geojson as FeatureCollection);
      const layer: UrbanSenseLayer = {
        id: response.output_layer.layer_id,
        name: response.output_layer.name,
        type: response.output_layer.type,
        status: response.output_layer.status,
        visible: true,
        source: provider,
        geojson,
        createdAt: new Date().toISOString(),
        jobId: response.job_id
      };
      upsertLayer(layer);
      setSelectedLayerId(provider === "osm" && inputLayer ? inputLayer.id : layer.id);
      const firstImageId = geojson.features?.[0]?.properties?.image_id ?? geojson.features?.[0]?.properties?.pano_id;
      if (firstImageId) {
        setProcessingDetail(`Image ${String(firstImageId).slice(0, 22)} ready`);
      }
      setReport((current) => ({
        ...current,
        jobId: response.job_id,
        source: provider,
        pointCount: response.point_count ?? response.feature_count ?? current.pointCount,
        failedCount: response.failed_count ?? current.failedCount,
        osmQuery: provider === "osm" ? query : current.osmQuery
      }));
      finishProcessing();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : `${providerLabel(provider)} import failed`);
      finishProcessing("Failed");
    }
  }

  function handleGeneratePoints() {
    const inputLayer = lineLayers.find((layer) => layer.id === selectedLayerId) ?? lineLayers[0];
    if (!inputLayer?.geojson) {
      setError("Select a line layer first.");
      return;
    }
    setError(null);
    beginProcessing("Preparing temporary files", `Spacing ${pointSpacingMeters} m`);
    const geojson = generatePointsAlongLines(inputLayer.geojson as FeatureCollection, pointSpacingMeters);
    const layerId = `generated_points_${Date.now()}`;
    upsertLayer({
      id: layerId,
      name: "Generated Points Along Lines",
      type: "point_sample",
      status: "TEMP",
      visible: true,
      source: "analysis",
      geojson,
      createdAt: new Date().toISOString()
    });
    setSelectedLayerId(layerId);
    setReport((current) => ({ ...current, pointCount: geojson.features.length }));
    finishProcessing();
  }

  function handleRouteSamplePoints() {
    const line = routeLine(route);
    if (!line) {
      setError("Draw a route with at least two points first.");
      return;
    }
    setError(null);
    const geojson = generatePointsAlongLines({ type: "FeatureCollection", features: [line] }, pointSpacingMeters);
    for (const feature of geojson.features) {
      feature.properties = { ...feature.properties, sample_id: String(feature.properties?.sample_id).replace("GL", "RT"), source_layer: "route" };
    }
    const layerId = `route_points_${Date.now()}`;
    upsertLayer({
      id: layerId,
      name: `Route Sample Points (${pointSpacingMeters} m)`,
      type: "point_sample",
      status: "TEMP",
      visible: true,
      source: "analysis",
      geojson,
      createdAt: new Date().toISOString()
    });
    setSelectedLayerId(layerId);
    setReport((current) => ({ ...current, pointCount: geojson.features.length }));
  }

  function adoptLineLayerAsRoute(layerId: string) {
    const layer = lineLayers.find((item) => item.id === layerId);
    const geometry = layer ? toFeatureCollection(layer.geojson).features.find((feature) => feature.geometry?.type.endsWith("LineString"))?.geometry : undefined;
    const coordinates = geometry?.type === "LineString" ? geometry.coordinates : geometry?.type === "MultiLineString" ? geometry.coordinates[0] : undefined;
    if (!coordinates || coordinates.length < 2) {
      setError("That layer has no line to follow.");
      return;
    }
    setError(null);
    setDrawingRoute(false);
    setRoute(coordinates);
    zoomToLayer("route");
  }

  function handleGenerateHeatmap() {
    const inputLayer = heatmapInputLayers.find((layer) => layer.id === selectedLayerId) ?? heatmapInputLayers[0];
    if (!inputLayer?.geojson) {
      setError("Run segmentation or perception first, then select a result layer.");
      return;
    }
    const attributes = numericAttributes(inputLayer.geojson as FeatureCollection);
    const attribute = attributes.includes(heatmapAttribute) ? heatmapAttribute : attributes[0];
    if (!attribute) {
      setError("Selected result layer has no numeric attributes for heatmap weighting.");
      return;
    }
    setError(null);
    beginProcessing("Preparing temporary files", `KDE heatmap from ${attribute}`);
    const geojson = heatmapPoints(inputLayer.geojson as FeatureCollection, attribute);
    const layerId = `heatmap_${attribute}_${Date.now()}`;
    upsertLayer({
      id: layerId,
      name: `Heatmap — ${attribute}`,
      type: "heatmap",
      status: "RESULT",
      visible: true,
      source: "analysis",
      geojson,
      createdAt: new Date().toISOString(),
      heatmapWeightProperty: "weight"
    });
    setSelectedLayerId(layerId);
    finishProcessing();
  }

  async function handleGenerateIsochrone() {
    setError(null);
    const inputLayer = lineLayers.find((layer) => layer.id === selectedLayerId) ?? lineLayers[0];
    if (!inputLayer?.geojson) {
      setError("Select an OSM street or uploaded line network first.");
      return;
    }
    const minutes = Math.max(1, walkingMinutes);
    const speedKmh = Math.max(0.5, walkingSpeedKmh);
    const distanceKm = (speedKmh * minutes) / 60;
    beginProcessing("Preparing temporary files", `${minutes} min · ${speedKmh} km/h network isochrone`);
    try {
      await waitForPaint();
      const geojson = generateNetworkIsochrone(toFeatureCollection(inputLayer.geojson), center, distanceKm, minutes, speedKmh);
      const layerId = `isochrone_${Date.now()}`;
      upsertLayer({
        id: layerId,
        name: `${minutes} min Network Isochrone`,
        type: "vector",
        status: "RESULT",
        visible: true,
        source: "analysis",
        geojson,
        createdAt: new Date().toISOString()
      });
      setSelectedLayerId(layerId);
      finishProcessing();
    } catch (isochroneError) {
      setError(isochroneError instanceof Error ? isochroneError.message : "Isochrone failed");
      finishProcessing("Failed");
    }
  }

  function handleFigureGround() {
    const inputLayer = buildingLayers.find((layer) => layer.id === selectedLayerId) ?? buildingLayers[0];
    if (!inputLayer?.geojson) {
      setError("Download OSM Buildings first, then select that building layer.");
      return;
    }
    setError(null);
    beginProcessing("Preparing temporary files", "Solid / void from OSM buildings");
    const buildingCollection = toFeatureCollection(inputLayer.geojson);
    const clipped = clipToSite(buildingCollection.features as Feature<Polygon | MultiPolygon>[], studyArea);
    const metrics = calculateFigureGroundMetrics(clipped, area(studyArea));
    const solidPercent = metrics.solidPercent;
    const features = clipped.map((feature) => ({
      ...feature,
      properties: {
        ...(feature.properties ?? {}),
        analysis: "figure_ground",
        status: "RESULT",
        solid_percent: metrics.solidPercent,
        void_percent: metrics.voidPercent,
        gsi: Number(metrics.gsi.toFixed(3)),
        fsi: Number(metrics.fsi.toFixed(3)),
        building_count: metrics.buildingCount
      }
    }));
    const layerId = `figure_ground_${Date.now()}`;
    upsertLayer({
      id: layerId,
      name: `Solid Void — ${Math.round(solidPercent)}% solid`,
      type: "vector",
      status: "RESULT",
      visible: true,
      source: "analysis",
      geojson: { type: "FeatureCollection", features },
      createdAt: new Date().toISOString()
    });
    setSelectedLayerId(layerId);
    setReport((current) => ({ ...current, processedCount: features.length, figureGround: metrics }));
    setLeftTool("report");
    finishProcessing();
  }

  async function handleSegmentation() {
    const inputLayer = imageryLayers.find((layer) => layer.id === selectedLayerId) ?? imageryLayers[0];
    if (!inputLayer) {
      setError("Prepare a temporary street-view imagery layer before running segmentation.");
      return;
    }

    setError(null);
    beginProcessing("Running segmentation", `${segmentationMetrics.map((metric) => metric.toUpperCase()).join(" + ")} from ${inputLayer.name}`);
    try {
      const response = await withLiveProgress((taskId) => runSegmentation(inputLayer.jobId ?? "mock_job", inputLayer.id, taskId));
      addSegmentationLayer(response.results_geojson, response.summary as SegmentationSummary, response.job_id);
    } catch (segmentationError) {
      const message = segmentationError instanceof Error ? segmentationError.message : "Segmentation failed";
      setError(message);
      finishProcessing("Failed");
    }
  }

  function addSegmentationLayer(result: FeatureCollection, summary: SegmentationSummary, jobId?: string) {
    // One model pass labels every class; keep only the indexes the user asked for.
    const metrics = segmentationMetrics;
    const all = metrics.length === SEGMENTATION_METRICS.length;
    const dropped = SEGMENTATION_METRICS.filter((metric) => !metrics.includes(metric));
    const geojson: FeatureCollection = {
      ...result,
      features: result.features.map((feature) => {
        const properties = { ...feature.properties };
        for (const metric of dropped) delete properties[metric];
        if (!all) delete properties.other;
        return { ...feature, properties };
      })
    };
    const metricType = geojson.features[0]?.properties?.metric_type;
    upsertLayer({
      id: `segmentation_${Date.now()}`,
      name: all
        ? "All View Indexes Result"
        : metrics.length === 1
          ? `${segmentationLabel(metrics[0], metricType)} Result`
          : `${metrics.map((metric) => metric.toUpperCase()).join(" + ")} Result`,
      type: "segmentation_result",
      status: "RESULT",
      visible: true,
      source: "analysis",
      geojson,
      createdAt: new Date().toISOString(),
      jobId,
      visualizationMetric: metrics[0],
      segmentationMetrics: metrics
    });
    setReport((current) => ({
      ...current,
      jobId: jobId ?? current.jobId,
      processedCount: summary.count,
      failedCount: summary.failed_count ?? current.failedCount,
      segmentation: normalizeSegmentationSummary(summary),
      segmentationMetrics: metrics,
      segmentationSamples: extractSegmentationSamples(geojson)
    }));
    finishProcessing();
  }

  async function handlePerception() {
    const inputLayer = imageryLayers.find((layer) => layer.id === selectedLayerId) ?? imageryLayers[0];
    if (!inputLayer) {
      setError("Prepare a temporary street-view imagery layer before running perception.");
      return;
    }

    setError(null);
    beginProcessing("Running perception", `Perception model on ${inputLayer.name}`);
    try {
      const response = await withLiveProgress((taskId) => runPerception(inputLayer.jobId ?? "mock_job", inputLayer.id, taskId));
      addPerceptionLayer(response.results_geojson, response.summary as PerceptionSummary, response.job_id);
    } catch (perceptionError) {
      setError(perceptionError instanceof Error ? perceptionError.message : "Perception analysis failed");
      finishProcessing("Failed");
    }
  }

  function addPerceptionLayer(geojson: FeatureCollection, summary: PerceptionSummary, jobId?: string) {
    upsertLayer({
      id: `perception_${Date.now()}`,
      name: `${perceptionLabel(perceptionMetric)} Perception`,
      type: "perception_result",
      status: "RESULT",
      visible: true,
      source: "analysis",
      geojson,
      createdAt: new Date().toISOString(),
      jobId,
      visualizationMetric: perceptionMetric
    });
    setReport((current) => ({
      ...current,
      jobId: jobId ?? current.jobId,
      processedCount: summary.count,
      failedCount: summary.failed_count ?? current.failedCount,
      perception: summary,
      perceptionSamples: extractPerceptionSamples(geojson)
    }));
    finishProcessing();
  }

  async function handleLoadPhotoFolder(path: string, recursive: boolean) {
    setError(null);
    beginProcessing("Preparing temporary files", `Copying photos from ${path}`);
    try {
      const response = await importPhotoFolder(path, recursive);
      setPhotoFolder({ jobId: response.job_id, layerId: response.layer_id, folder: response.folder, count: response.photo_count, rows: {} });
      finishProcessing();
    } catch (folderError) {
      setError(folderError instanceof Error ? folderError.message : "Could not read the folder");
      finishProcessing("Failed");
    }
  }

  async function handleAnalyzePhotoFolder(kind: "segmentation" | "perception") {
    if (!photoFolder) return;
    setError(null);
    beginProcessing(kind === "segmentation" ? "Running segmentation" : "Running perception", `${photoFolder.count} photos`);
    try {
      const response = await withLiveProgress((taskId) =>
        kind === "segmentation"
          ? runSegmentation(photoFolder.jobId, photoFolder.layerId, taskId)
          : runPerception(photoFolder.jobId, photoFolder.layerId, taskId)
      );
      setPhotoFolder((current) => {
        if (!current) return current;
        const rows = { ...current.rows };
        for (const feature of response.results_geojson.features) {
          const properties = feature.properties ?? {};
          const sampleId = String(properties.sample_id);
          rows[sampleId] = { ...rows[sampleId], ...properties };
        }
        return { ...current, rows };
      });
      finishProcessing();
    } catch (analysisError) {
      setError(analysisError instanceof Error ? analysisError.message : "Analysis failed");
      finishProcessing("Failed");
    }
  }

  return (
    <main className={`app-shell ${analysisOpen ? "" : "app-shell--analysis-collapsed"} ${toolsOpen ? "" : "app-shell--tools-collapsed"}`}>
      <header className={`app-header app-header--${window.urbansenseDesktop?.platform ?? "web"}`}>
        <div className="app-header__brand">
          <span className="app-header__mark" aria-hidden="true" />
          <span>UrbanSense</span>
        </div>
      </header>

      <section className="app-workspace">
        <aside className="left-panel" aria-label="UrbanSense tools">
          <ToolTabs activeTool={leftTool} onChange={setLeftTool} onHide={() => setToolsOpen(false)} />
          <div className="left-panel__content">
            {leftTool === "radius" ? (
              <StudyAreaPanel
                mode={areaMode}
                onModeChange={(mode) => {
                  setAreaMode(mode);
                  if (mode === "radius") setDrawingRoute(false);
                }}
                radiusKilometers={radiusKilometers}
                onRadiusChange={setRadiusKilometers}
                route={route}
                drawing={drawingRoute}
                onDrawingChange={setDrawingRoute}
                onUndoPoint={() => setRoute((current) => current.slice(0, -1))}
                onClearRoute={() => {
                  setRoute([]);
                  setDrawingRoute(false);
                }}
                corridorMeters={corridorMeters}
                onCorridorChange={setCorridorMeters}
                spacingMeters={pointSpacingMeters}
                onSpacingChange={setPointSpacingMeters}
                onSamplePoints={handleRouteSamplePoints}
                lineLayers={lineLayers.filter((layer) => layer.type !== "route")}
                onUseLineLayer={adoptLineLayerAsRoute}
              />
            ) : null}
            {leftTool === "layers" ? (
              <LayerPanel
                layers={layers}
                legendFor={layerLegend}
                onToggle={toggleLayer}
                onDelete={deleteLayer}
                onZoom={zoomToLayer}
                onOpacity={(layerId, opacity) => overrideLayer(layerId, { opacity })}
                onMove={moveLayer}
                onReorder={reorderLayer}
                onStyleMetric={(layerId, metric) => overrideLayer(layerId, { visualizationMetric: metric })}
                onUploadCsv={(file) => void handleUploadCsv(file)}
                onUploadGeoJson={(file) => void handleUploadGeoJson(file)}
                icons={{ zoom: <Icon name="zoom" />, eye: <Icon name="eye" />, eyeOff: <Icon name="eyeOff" />, trash: <Icon name="trash" />, plus: <Icon name="plus" /> }}
              />
            ) : null}
            {leftTool === "report" ? <ReportPanel report={report} /> : null}
            {leftTool === "download" ? <DownloadPanel resultLayers={resultLayers} /> : null}
          </div>
        </aside>

        <div className="map-column">
        <MapView
          center={center}
          radiusKilometers={radiusKilometers}
          layers={visibleLayers}
          focusLayer={focusLayer}
          onCenterChange={setCenter}
          drawingRoute={areaMode === "route" && drawingRoute}
          onRoutePoint={(point) => setRoute((current) => [...current, point])}
          onRouteFinish={() => setDrawingRoute(false)}
          cursor={profileCursor}
        />
        {routeProfile ? <RouteProfile {...routeProfile} onCursor={setProfileCursor} /> : null}
        </div>

        <aside className={`analysis-panel ${analysisOpen ? "" : "analysis-panel--collapsed"}`} aria-label="Analysis panel">
          <div className="analysis-panel__title">
            <button
              className="analysis-panel__toggle"
              type="button"
              aria-label={analysisOpen ? "Hide analysis panel" : "Show analysis panel"}
              onClick={() => setAnalysisOpen((value) => !value)}
            >
              <Icon name="panel" />
              {analysisOpen ? <span>Analysis</span> : null}
            </button>
          </div>
          {analysisOpen && error ? <p className="analysis-panel__error" role="status">{error}</p> : null}
            {analysisOpen && analysisView === "home" ? <AnalysisHome onNavigate={setAnalysisView} onSegmentationMetric={(metric) => setSegmentationMetrics([metric])} onPerceptionMetric={setPerceptionMetric} /> : null}
          {analysisOpen && analysisView === "osm" ? (
            <ProviderPanel
              title="OpenStreetMap"
              provider="osm"
              query={query}
              setQuery={setQuery}
              osmSource={osmSource}
              setOsmSource={setOsmSource}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              layers={boundaryLayers}
              onRun={() => void handleImport("osm")}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && (analysisView === "google_streetview" || analysisView === "mapillary" || analysisView === "kartaview") ? (
            <ProviderPanel
              title={
                analysisView === "google_streetview"
                  ? "Google Maps"
                  : analysisView === "mapillary"
                    ? "Mapillary"
                    : "Karta View"
              }
              provider={analysisView}
              apiKey={apiKey}
              setApiKey={setApiKey}
              rememberApiKey={rememberApiKey}
              setRememberApiKey={(remember: boolean) => {
                setRememberApiKey(remember);
                void window.urbansenseDesktop?.setSecret("mapillary_api_key", remember ? apiKey : "");
              }}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              layers={pointLayers}
              viewSettings={viewSettings}
              setViewSettings={setViewSettings}
              onRun={() => void handleImport(analysisView)}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "global_streetscape" ? (
            <GlobalStreetscapePanel
              subset={gsSubset}
              setSubset={setGsSubset}
              onRun={() => void handleImport("global_streetscape")}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "generate_points" ? (
            <GeneratePointsPanel
              layers={lineLayers}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              spacingMeters={pointSpacingMeters}
              setSpacingMeters={setPointSpacingMeters}
              onRun={handleGeneratePoints}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "heatmap" ? (
            <HeatmapPanel
              layers={heatmapInputLayers}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              attribute={heatmapAttribute}
              setAttribute={setHeatmapAttribute}
              onRun={handleGenerateHeatmap}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "segmentation" ? (
            <AnalysisRunPanel
              title="Segmentation"
              label="Street Imagery Layers"
              layers={imageryLayers}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              segmentationMetrics={segmentationMetrics}
              setSegmentationMetrics={setSegmentationMetrics}
              onRun={() => void handleSegmentation()}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "perception" ? (
            <AnalysisRunPanel
              title="Perception"
              label="Street Imagery Layers"
              layers={imageryLayers}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              perceptionMetric={perceptionMetric}
              setPerceptionMetric={setPerceptionMetric}
              onRun={() => void handlePerception()}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "figure_ground" ? (
            <FigureGroundPanel
              layers={buildingLayers}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              onRun={handleFigureGround}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "photo_folder" ? (
            <PhotoFolderPanel
              state={photoFolder}
              busy={isProcessing}
              onLoad={(path, recursive) => void handleLoadPhotoFolder(path, recursive)}
              onAnalyze={(kind) => void handleAnalyzePhotoFolder(kind)}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
          {analysisOpen && analysisView === "catchment_area" ? (
            <CatchmentPanel
              layers={lineLayers}
              selectedLayerId={selectedLayerId}
              setSelectedLayerId={setSelectedLayerId}
              walkingMinutes={walkingMinutes}
              setWalkingMinutes={setWalkingMinutes}
              walkingSpeedKmh={walkingSpeedKmh}
              setWalkingSpeedKmh={setWalkingSpeedKmh}
              onRun={handleGenerateIsochrone}
              onBack={() => setAnalysisView("home")}
            />
          ) : null}
        </aside>
        {!toolsOpen ? (
          <button
            className="tools-panel__floating-toggle"
            type="button"
            aria-label="Show tools panel"
            onClick={() => setToolsOpen(true)}
          >
            <Icon name="layers" />
          </button>
        ) : null}
        {!analysisOpen ? (
          <button
            className="analysis-panel__floating-toggle"
            type="button"
            aria-label="Show analysis panel"
            onClick={() => setAnalysisOpen(true)}
          >
            <Icon name="panel" />
          </button>
        ) : null}
      </section>

      <footer className="status-bar">
        <span className={`status-bar__dot ${isProcessing ? "status-bar__dot--busy" : processingStatus === "Failed" ? "status-bar__dot--failed" : ""}`} aria-hidden="true" />
        <span className="status-bar__text" title={processingDetail || processingStatus} role="status">
          {isProcessing ? <><Spinner /> {processingDetail || processingStatus}</> : processingStatus === "Failed" ? "Last task failed" : "Ready"}
        </span>
        {isProcessing ? (
          <span className="status-bar__progress" aria-hidden="true">
            <span style={{ width: `${progressPercent}%` }} />
          </span>
        ) : null}
        <span className="status-bar__meta">Results are temporary for 60 min. Export to keep them.</span>
      </footer>
    </main>
  );
}

function ToolTabs({ activeTool, onChange, onHide }: { activeTool: LeftTool; onChange: (tool: LeftTool) => void; onHide: () => void }) {
  return (
    <nav className="tool-tabs" aria-label="Primary tools">
      {leftTools.map((tool) => (
        <button
          key={tool.id}
          className="tool-tabs__button"
          type="button"
          aria-label={tool.label}
          aria-pressed={activeTool === tool.id}
          onClick={() => onChange(tool.id)}
        >
          <Icon name={tool.icon} />
        </button>
      ))}
      <button className="tool-tabs__button" type="button" aria-label="Hide tools panel" title="Hide panel" onClick={onHide}>
        <Icon name="panel" />
      </button>
    </nav>
  );
}

function ReportPanel({ report }: { report: AnalysisReport }) {
  const segmentation = report.segmentation ? normalizeSegmentationSummary(report.segmentation) : undefined;
  return (
    <section className="panel-page" aria-labelledby="report-heading">
      <h1 id="report-heading">Report</h1>
      <p>These descriptive statistics are displayed based on the results of the selected analysis.</p>
      <dl className="report-grid">
        <Metric label="Sampled points" value={report.pointCount} />
        <Metric label="Processed images" value={report.processedCount} />
        <Metric label="Failed images" value={report.failedCount} />
        <Metric label="Data source" value={report.source ?? "Not prepared"} />
      </dl>
      {report.figureGround ? <FigureGroundReport metrics={report.figureGround} /> : null}
      {segmentation ? (
        <>
          <h2>Segmentation</h2>
          <ResultInfographics
            defaultMetric={report.segmentationMetrics?.[0] ?? "gvi"}
            metrics={segmentationReportMetrics(segmentation).filter(
              (metric) => !report.segmentationMetrics || report.segmentationMetrics.length === SEGMENTATION_METRICS.length || report.segmentationMetrics.includes(metric.key as SegmentationMetric)
            )}
            samples={report.segmentationSamples ?? []}
            unitLabel="images"
          />
        </>
      ) : null}
      {report.perception ? (
        <>
          <h2>Perception</h2>
          <ResultInfographics
            defaultMetric="safety"
            metrics={perceptionReportMetrics(report.perception)}
            samples={report.perceptionSamples ?? []}
            unitLabel="images"
          />
        </>
      ) : null}
    </section>
  );
}

function FigureGroundReport({ metrics }: { metrics: FigureGroundMetrics }) {
  const hectares = metrics.siteAreaSqMeters / 10_000;
  const format = (value: number | null, digits = 2) => (value === null ? "–" : value.toFixed(digits));
  return (
    <>
      <h2>Solid / void</h2>
      <div className="figure-ground-report">
        <div
          className="figure-ground-report__pie"
          role="img"
          aria-label={`${metrics.solidPercent}% solid, ${metrics.voidPercent}% void`}
          style={{ "--solid": `${metrics.solidPercent}%` } as CSSProperties}
        />
        <ul className="figure-ground-report__legend">
          <li><i className="is-solid" /> Solid (buildings) <b>{metrics.solidPercent.toFixed(1)}%</b></li>
          <li><i className="is-void" /> Void (open space) <b>{metrics.voidPercent.toFixed(1)}%</b></li>
        </ul>
      </div>
      <dl className="report-grid">
        <Metric label="Site area" value={`${hectares.toFixed(2)} ha`} />
        <Metric label="Buildings" value={`${metrics.buildingCount} (${metrics.buildingsPerHectare.toFixed(1)}/ha)`} />
        <Metric label="Coverage GSI" value={format(metrics.gsi)} />
        <Metric label="Floor space FSI" value={format(metrics.fsi)} />
        <Metric label="Open space OSR" value={format(metrics.osr)} />
        <Metric label="Avg storeys L" value={format(metrics.layers, 1)} />
        <Metric label="Mean footprint" value={`${Math.round(metrics.meanFootprintSqMeters)} m²`} />
        <Metric label="Storeys from OSM" value={`${Math.round(metrics.levelsKnownPercent)}% of buildings`} />
      </dl>
      <p className="panel-page__caption">
        Buildings are cut at the site edge. GSI, FSI, OSR and L follow Spacematrix (Berghauser Pont &amp; Haupt 2010).
        {metrics.levelsKnownPercent < 100 ? " Buildings without building:levels or height count as one storey, so FSI and L are a lower bound." : ""}
      </p>
    </>
  );
}

function ResultInfographics({
  defaultMetric,
  metrics,
  samples,
  unitLabel
}: {
  defaultMetric: string;
  metrics: ReportMetric[];
  samples: Array<Record<string, number>>;
  unitLabel: string;
}) {
  const [selectedMetric, setSelectedMetric] = useState(defaultMetric);
  const selected = metrics.find((metric) => metric.key === selectedMetric) ?? metrics[0];
  const selectedValues = samples.length ? samples.map((sample) => sample[selected.key] ?? 0) : [selected.value ?? 0];
  const densityPoints = densityPolyline(selectedValues);
  return (
    <div className="segmentation-infographic">
      <button
        className="segmentation-infographic__radial"
        type="button"
        style={{ "--value": `${Math.round((selected.value ?? 0) * 100)}%`, "--tone": selected.colors[0] } as CSSProperties}
        onClick={() => setSelectedMetric(selected.key)}
      >
        <strong>{formatRatio(selected.value)}</strong>
        <span>{selected.label}</span>
      </button>
      <div className="segmentation-density" aria-label={`${selected.label} value density`}>
        <div>
          <strong>{selected.label} density</strong>
          <span>{samples.length || 1} {unitLabel}</span>
        </div>
        <svg viewBox="0 0 140 68" role="img" aria-label={`${selected.label} density by value`}>
          <line x1="14" y1="6" x2="14" y2="48" stroke="#b9c5cc" strokeWidth="1" />
          <line x1="14" y1="48" x2="134" y2="48" stroke="#b9c5cc" strokeWidth="1" />
          <polyline points={densityPoints} fill="none" stroke={selected.colors[0]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <text x="74" y="64" textAnchor="middle">X: value</text>
          <text x="2" y="30" transform="rotate(-90 2 30)" textAnchor="middle">Y: density</text>
        </svg>
      </div>
      <div className="segmentation-infographic__bars">
        {metrics.map((metric) => (
          <button
            className="segmentation-bar"
            key={metric.key}
            type="button"
            aria-pressed={selectedMetric === metric.key}
            onClick={() => setSelectedMetric(metric.key)}
          >
            <span>{metric.label}</span>
            <i style={{ "--value": `${Math.round((metric.value ?? 0) * 100)}%`, "--from": metric.colors[0], "--to": metric.colors[1] } as CSSProperties} />
            <b>{formatRatio(metric.value)}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

function DownloadPanel({ resultLayers }: { resultLayers: UrbanSenseLayer[] }) {
  const exportableLayers = resultLayers.filter((layer) => layer.geojson);
  const canExport = Boolean(exportableLayers.length);
  return (
    <section className="panel-page" aria-labelledby="download-heading">
      <h1 id="download-heading">Download</h1>
      {exportableLayers.map((layer) => (
        <button
          className={`download-row ${canExport ? "" : "download-row--disabled"}`}
          type="button"
          key={layer.id}
          disabled={!layer.geojson}
          onClick={() => downloadGeoJsonLayer(layer)}
        >
          <span>{layer.name}.geojson</span>
          <Icon name="download" />
        </button>
      ))}
      <button
        className={`download-row ${canExport ? "" : "download-row--disabled"}`}
        type="button"
        disabled={!canExport}
        onClick={() => downloadCsvLayers(exportableLayers)}
      >
        <span>CSV Results</span>
        <Icon name="download" />
      </button>
      {!canExport ? <p className="panel-page__caption">Run an analysis or download OSM data first.</p> : null}
      <p className="panel-page__caption">Exports include derived results only. Raw imagery stays temporary.</p>
    </section>
  );
}

function AnalysisHome({
  onNavigate,
  onSegmentationMetric,
  onPerceptionMetric
}: {
  onNavigate: (view: AnalysisView) => void;
  onSegmentationMetric: (metric: SegmentationMetric) => void;
  onPerceptionMetric: (metric: PerceptionMetric) => void;
}) {
  const openSegmentation = (metric: SegmentationMetric) => {
    onSegmentationMetric(metric);
    onNavigate("segmentation");
  };
  const openPerception = (metric: PerceptionMetric) => {
    onPerceptionMetric(metric);
    onNavigate("perception");
  };
  return (
    <div className="analysis-home">
      <AnalysisSection title="Import Data">
        <ActionTile icon="map" label="OpenStreetMap" onClick={() => onNavigate("osm")} />
        <ActionTile icon="pin" label="Google Maps" onClick={() => onNavigate("google_streetview")} />
        <ActionTile icon="leaf" label="Mapillary" onClick={() => onNavigate("mapillary")} />
        <ActionTile icon="pin" label="Karta View" onClick={() => onNavigate("kartaview")} />
        <ActionTile icon="map" label="Global Streetscapes" onClick={() => onNavigate("global_streetscape")} />
        <ActionTile icon="folder" label="Photo Folder" onClick={() => onNavigate("photo_folder")} />
      </AnalysisSection>
      <AnalysisSection title="Generate">
        <ActionTile icon="road" label="Point Along Line" onClick={() => onNavigate("generate_points")} />
        <ActionTile icon="spark" label="Heatmap" onClick={() => onNavigate("heatmap")} />
        <ActionTile icon="radius" label="Isochrone" onClick={() => onNavigate("catchment_area")} />
      </AnalysisSection>
      <AnalysisSection title="Segmentation" action={() => onNavigate("segmentation")}>
        <ActionTile icon="leaf" label="Green View Index" onClick={() => openSegmentation("gvi")} />
        <ActionTile icon="building" label="Building View Index" onClick={() => openSegmentation("bvi")} />
        <ActionTile icon="sky" label="Sky View Index" onClick={() => openSegmentation("svi")} />
        <ActionTile icon="road" label="Road View Index" onClick={() => openSegmentation("rvi")} />
      </AnalysisSection>
      <AnalysisSection title="Perception" action={() => onNavigate("perception")}>
        <ActionTile icon="shield" label="Safety" onClick={() => openPerception("safety")} />
        <ActionTile icon="coin" label="Wealthy" onClick={() => openPerception("wealthy")} />
        <ActionTile icon="smile" label="Lively" onClick={() => openPerception("lively")} />
        <ActionTile icon="spark" label="Beautiful" onClick={() => openPerception("beautiful")} />
        <ActionTile icon="meh" label="Boring" onClick={() => openPerception("boring")} />
        <ActionTile icon="sad" label="Depressing" onClick={() => openPerception("depressing")} />
      </AnalysisSection>
      <AnalysisSection title="Figure Ground">
        <ActionTile icon="panel" label="Solid Void" onClick={() => onNavigate("figure_ground")} />
      </AnalysisSection>
    </div>
  );
}

function AnalysisSection({
  title,
  action,
  children
}: {
  title: string;
  action?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="analysis-section">
      <div className="analysis-section__heading">
        <h2>{title}</h2>
        {action ? (
          <button type="button" aria-label={`Open ${title}`} onClick={action}>
            <Icon name="arrow" />
          </button>
        ) : null}
      </div>
      <div className="analysis-section__grid">{children}</div>
    </section>
  );
}

function ActionTile({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button className="action-tile" type="button" onClick={onClick}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

function ProviderPanel({
  title,
  provider,
  apiKey,
  setApiKey,
  rememberApiKey,
  setRememberApiKey,
  query,
  setQuery,
  osmSource,
  setOsmSource,
  selectedLayerId,
  setSelectedLayerId,
  layers,
  viewSettings,
  setViewSettings,
  onRun,
  onBack
}: {
  title: string;
  provider: ProviderId;
  apiKey?: string;
  setApiKey?: (apiKey: string) => void;
  rememberApiKey?: boolean;
  setRememberApiKey?: (remember: boolean) => void;
  query?: "building" | "street";
  setQuery?: (query: "building" | "street") => void;
  osmSource?: OsmSource;
  setOsmSource?: (source: OsmSource) => void;
  selectedLayerId: string;
  setSelectedLayerId: (layerId: string) => void;
  layers: UrbanSenseLayer[];
  viewSettings?: ViewSettings;
  setViewSettings?: (view: ViewSettings) => void;
  onRun: () => void;
  onBack: () => void;
}) {
  return (
    <div className="analysis-detail">
      <DetailHeader title={title} onBack={onBack} />
      <div className="analysis-detail__body">
        {provider === "osm" ? (
          <label className="field">
            <span>Download Data</span>
            <select value={query} onChange={(event) => setQuery?.(event.target.value as "building" | "street")}>
              <option value="building">Download building</option>
              <option value="street">Download street</option>
            </select>
          </label>
        ) : null}
        {provider === "osm" ? (
          <label className="field">
            <span>Source</span>
            <select value={osmSource} onChange={(event) => setOsmSource?.(event.target.value as OsmSource)}>
              <option value="auto">Auto (Overpass, Geofabrik if it fails)</option>
              <option value="overpass">Overpass API (online query)</option>
              <option value="geofabrik">Geofabrik extract (downloads region once)</option>
            </select>
          </label>
        ) : null}
        {provider === "mapillary" ? (
          <label className="field">
            <span>Mapillary access token</span>
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(event) => {
                setApiKey?.(event.target.value);
                if (rememberApiKey) void window.urbansenseDesktop?.setSecret("mapillary_api_key", event.target.value);
              }}
            />
          </label>
        ) : null}
        {provider === "mapillary" && window.urbansenseDesktop ? (
          <label className="check-field">
            <input type="checkbox" checked={rememberApiKey ?? false} onChange={(event) => setRememberApiKey?.(event.target.checked)} />
            <span>Remember on this computer (encrypted by the OS keychain)</span>
          </label>
        ) : null}
        <LayerSelect layers={layers} selectedLayerId={selectedLayerId} setSelectedLayerId={setSelectedLayerId} />
        {provider === "google_streetview" && viewSettings && setViewSettings ? (
          <ViewPicker
            view={viewSettings}
            onChange={setViewSettings}
            pointCount={(() => {
              const layer = layers.find((item) => item.id === selectedLayerId) ?? layers[0];
              return layer?.geojson?.type === "FeatureCollection" ? layer.geojson.features.length : 0;
            })()}
          />
        ) : null}
        {provider === "mapillary" || provider === "kartaview" ? (
          <p className="field-note">Photos are kept as the contributor took them, so results are limited indexes (single views). View settings apply to Google Street View, which downloads full panoramas.</p>
        ) : null}
        <button className="button" type="button" disabled={!layers.length} onClick={onRun}>
          {provider === "osm" ? "Download" : "Run"}
        </button>
      </div>
    </div>
  );
}

const SPINNER_FRAMES = ["|", "/", "-", "\\"];

// Terminal-style spinner so a long step still looks alive between progress updates.
function Spinner() {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setFrame((current) => (current + 1) % SPINNER_FRAMES.length), 120);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="spinner" aria-hidden="true">{SPINNER_FRAMES[frame]}</span>;
}

function DetailHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="breadcrumb">
      <span>
        <button className="breadcrumb__home" type="button" onClick={onBack}>Analysis</button>
        <span aria-hidden="true"> / </span>
        <span>{title}</span>
      </span>
      <button className="breadcrumb__close" type="button" aria-label="Close analysis detail" onClick={onBack}>
        <Icon name="close" />
      </button>
    </div>
  );
}

type PhotoFolderState = {
  jobId: string;
  layerId: string;
  folder: string;
  count: number;
  rows: Record<string, Record<string, unknown>>;
};

const PHOTO_COLUMNS = ["gvi", "bvi", "svi", "rvi", "safety", "lively", "wealthy", "beautiful", "boring", "depressing"];

function PhotoFolderPanel({
  state,
  busy,
  onLoad,
  onAnalyze,
  onBack
}: {
  state: PhotoFolderState | null;
  busy: boolean;
  onLoad: (path: string, recursive: boolean) => void;
  onAnalyze: (kind: "segmentation" | "perception") => void;
  onBack: () => void;
}) {
  const [path, setPath] = useState(state?.folder ?? "");
  const [recursive, setRecursive] = useState(false);
  const rows = state ? Object.entries(state.rows).sort(([a], [b]) => a.localeCompare(b)) : [];
  const columns = PHOTO_COLUMNS.filter((column) => rows.some(([, row]) => typeof row[column] === "number"));

  async function pickFolder() {
    const picked = await window.urbansenseDesktop?.pickFolder();
    if (picked) setPath(picked);
  }

  function exportCsv() {
    const header = ["file_name", ...columns];
    const lines = rows.map(([, row]) => header.map((column) => csvEscape(row[column] ?? "")).join(","));
    downloadTextFile("urbansense-photo-folder.csv", [header.join(","), ...lines].join("\n"), "text/csv");
  }

  return (
    <div className="analysis-detail">
      <DetailHeader title="Photo Folder" onBack={onBack} />
      <p className="panel-note">Analyse your own street photos. No coordinates needed; results appear as a table instead of on the map.</p>
      <div className="form-stack">
        <label className="field">
          <span>Folder</span>
          <div className="field__inline">
            <input value={path} placeholder="/path/to/photos" onChange={(event) => setPath(event.target.value)} />
            {window.urbansenseDesktop ? (
              <button className="button button--secondary" type="button" onClick={() => void pickFolder()}>Browse</button>
            ) : null}
          </div>
        </label>
        <label className="check-field">
          <input type="checkbox" checked={recursive} onChange={(event) => setRecursive(event.target.checked)} />
          <span>Include subfolders</span>
        </label>
        <button className="button" type="button" disabled={!path || busy} onClick={() => onLoad(path, recursive)}>Load photos</button>
      </div>
      {state ? (
        <>
          <p className="panel-note">{state.count} photos loaded.</p>
          <div className="button-row">
            <button className="button button--secondary" type="button" disabled={busy} onClick={() => onAnalyze("segmentation")}>Run segmentation</button>
            <button className="button button--secondary" type="button" disabled={busy} onClick={() => onAnalyze("perception")}>Run perception</button>
          </div>
          {rows.length ? (
            <>
              <div className="photo-table" role="region" aria-label="Photo results" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>Photo</th>
                      {columns.map((column) => <th key={column}>{column.toUpperCase()}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([sampleId, row]) => (
                      <tr key={sampleId}>
                        <td title={String(row.file_name ?? sampleId)}>{String(row.file_name ?? sampleId)}</td>
                        {columns.map((column) => (
                          <td key={column}>{typeof row[column] === "number" ? (row[column] as number).toFixed(column.endsWith("vi") ? 3 : 2) : ""}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button className="button" type="button" onClick={exportCsv}>Export CSV</button>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function GlobalStreetscapePanel({
  subset,
  setSubset,
  onRun,
  onBack
}: {
  subset: "all_data" | "manual_labels" | "train" | "test" | "img_tar";
  setSubset: (subset: "all_data" | "manual_labels" | "train" | "test" | "img_tar") => void;
  onRun: () => void;
  onBack: () => void;
}) {
  return (
    <div className="analysis-detail">
      <DetailHeader title="Global Streetscapes" onBack={onBack} />
      <div className="analysis-detail__body">
        <label className="field">
          <span>Dataset</span>
          <select value={subset} onChange={(event) => setSubset(event.target.value as typeof subset)}>
            <option value="manual_labels">Manual labels</option>
            <option value="train">Train labels</option>
            <option value="test">Test labels</option>
            <option value="img_tar">Image tar</option>
            <option value="all_data">All data</option>
          </select>
        </label>
        <button className="button" type="button" onClick={onRun}>Download</button>
      </div>
    </div>
  );
}

function GeneratePointsPanel({
  layers,
  selectedLayerId,
  setSelectedLayerId,
  spacingMeters,
  setSpacingMeters,
  onRun,
  onBack
}: {
  layers: UrbanSenseLayer[];
  selectedLayerId: string;
  setSelectedLayerId: (layerId: string) => void;
  spacingMeters: number;
  setSpacingMeters: (spacingMeters: number) => void;
  onRun: () => void;
  onBack: () => void;
}) {
  return (
    <div className="analysis-detail">
      <DetailHeader title="Generate Point Along Line" onBack={onBack} />
      <div className="analysis-detail__body">
        <LayerSelect label="Line Layers" layers={layers} selectedLayerId={selectedLayerId} setSelectedLayerId={setSelectedLayerId} />
        <label className="field">
          <span>Distance Each Point (meters)</span>
          <input
            min={5}
            step={5}
            type="number"
            value={spacingMeters}
            onChange={(event) => setSpacingMeters(Math.max(5, Number(event.target.value) || 5))}
          />
        </label>
        <button className="button" type="button" disabled={!layers.length} onClick={onRun}>Run</button>
        {!layers.length ? <p className="panel-page__caption">Download or upload a line layer first.</p> : null}
      </div>
    </div>
  );
}

function HeatmapPanel({
  layers,
  selectedLayerId,
  setSelectedLayerId,
  attribute,
  setAttribute,
  onRun,
  onBack
}: {
  layers: UrbanSenseLayer[];
  selectedLayerId: string;
  setSelectedLayerId: (layerId: string) => void;
  attribute: string;
  setAttribute: (attribute: string) => void;
  onRun: () => void;
  onBack: () => void;
}) {
  const selectedLayer = layers.find((layer) => layer.id === selectedLayerId) ?? layers[0];
  const attributes = selectedLayer?.geojson ? numericAttributes(selectedLayer.geojson as FeatureCollection) : [];
  const selectedAttribute = attributes.includes(attribute) ? attribute : attributes[0] ?? "";
  return (
    <div className="analysis-detail">
      <DetailHeader title="Heatmap" onBack={onBack} />
      <div className="analysis-detail__body">
        <LayerSelect label="Result Layers" layers={layers} selectedLayerId={selectedLayerId} setSelectedLayerId={setSelectedLayerId} />
        <label className="field">
          <span>Attribute Weight</span>
          <select value={selectedAttribute} onChange={(event) => setAttribute(event.target.value)} disabled={!attributes.length}>
            <option value="" disabled>{attributes.length ? "Select attribute" : "No numeric attributes"}</option>
            {attributes.map((item) => (
              <option value={item} key={item}>{item}</option>
            ))}
          </select>
        </label>
        <button className="button" type="button" disabled={!layers.length || !attributes.length} onClick={onRun}>Run</button>
        {!layers.length ? <p className="panel-page__caption">Run segmentation or perception first.</p> : null}
      </div>
    </div>
  );
}

function AnalysisRunPanel({
  title,
  label,
  layers,
  selectedLayerId,
  setSelectedLayerId,
  segmentationMetrics,
  setSegmentationMetrics,
  perceptionMetric,
  setPerceptionMetric,
  onRun,
  onBack
}: {
  title: string;
  label: string;
  layers: UrbanSenseLayer[];
  selectedLayerId: string;
  setSelectedLayerId: (layerId: string) => void;
  segmentationMetrics?: SegmentationMetric[];
  setSegmentationMetrics?: (metrics: SegmentationMetric[]) => void;
  perceptionMetric?: PerceptionMetric;
  setPerceptionMetric?: (metric: PerceptionMetric) => void;
  onRun: () => void;
  onBack: () => void;
}) {
  return (
    <div className="analysis-detail">
      <DetailHeader title={title} onBack={onBack} />
      <div className="analysis-detail__body">
        <LayerSelect label={label} layers={layers} selectedLayerId={selectedLayerId} setSelectedLayerId={setSelectedLayerId} />
        {segmentationMetrics && setSegmentationMetrics ? (
          <SegmentationMetricPicker value={segmentationMetrics} onChange={setSegmentationMetrics} />
        ) : null}
        {perceptionMetric && setPerceptionMetric ? (
          <label className="field">
            <span>Show on map</span>
            <select value={perceptionMetric} onChange={(event) => setPerceptionMetric(event.target.value as PerceptionMetric)}>
              {perceptionOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        ) : null}
        <button className="button" type="button" disabled={!layers.length} onClick={onRun}>Run</button>
        {perceptionMetric ? <p className="panel-page__caption">All six dimensions are scored in one run (1 = low, 9 = high).</p> : null}
        {!layers.length ? <p className="panel-page__caption">Prepare a temporary street-view imagery layer first.</p> : null}
      </div>
    </div>
  );
}

const SEGMENTATION_METRICS: SegmentationMetric[] = ["gvi", "svi", "bvi", "rvi"];
const PERCEPTION_ROWS: Array<{ key: PerceptionMetric; label: string; color: string }> = [
  { key: "safety", label: "Safety", color: "#5b6bb0" },
  { key: "lively", label: "Lively", color: "#c27b2c" },
  { key: "wealthy", label: "Wealthy", color: "#8a6a2f" },
  { key: "beautiful", label: "Beautiful", color: "#a0527a" },
  { key: "boring", label: "Boring", color: "#7d7f84" },
  { key: "depressing", label: "Depressing", color: "#4a4d55" }
];
const SEGMENTATION_CHIPS: Array<{ metric: SegmentationMetric; label: string; color: string }> = [
  { metric: "gvi", label: "Green", color: "#4c8c55" },
  { metric: "svi", label: "Sky", color: "#3f7fae" },
  { metric: "bvi", label: "Building", color: "#a0715a" },
  { metric: "rvi", label: "Road", color: "#62656c" }
];

function SegmentationMetricPicker({ value, onChange }: { value: SegmentationMetric[]; onChange: (metrics: SegmentationMetric[]) => void }) {
  const all = value.length === SEGMENTATION_METRICS.length;
  const toggle = (metric: SegmentationMetric) => {
    const next = value.includes(metric) ? value.filter((item) => item !== metric) : [...value, metric];
    // Keep at least one index, in a fixed order.
    if (next.length) onChange(SEGMENTATION_METRICS.filter((item) => next.includes(item)));
  };
  return (
    <fieldset className="choice-field">
      <legend>Indexes to keep</legend>
      <div className="chip-group">
        <button className="chip" type="button" aria-pressed={all} onClick={() => onChange([...SEGMENTATION_METRICS])}>
          All
        </button>
        {SEGMENTATION_CHIPS.map(({ metric, label, color }) => (
          <button
            key={metric}
            className="chip"
            type="button"
            aria-pressed={!all && value.includes(metric)}
            style={{ "--chip-color": color } as CSSProperties}
            onClick={() => (all ? onChange([metric]) : toggle(metric))}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="panel-page__caption">
        {all
          ? "Green, sky, building and road view indexes, plus everything else."
          : `Keeps ${value.map((metric) => metric.toUpperCase()).join(", ")} only. The model reads each image once either way, so picking fewer is not faster; it keeps the result and export focused.`}
      </p>
    </fieldset>
  );
}

function FigureGroundPanel({
  layers,
  selectedLayerId,
  setSelectedLayerId,
  onRun,
  onBack
}: {
  layers: UrbanSenseLayer[];
  selectedLayerId: string;
  setSelectedLayerId: (layerId: string) => void;
  onRun: () => void;
  onBack: () => void;
}) {
  return (
    <div className="analysis-detail">
      <DetailHeader title="Figure Ground" onBack={onBack} />
      <div className="analysis-detail__body">
        <LayerSelect label="OSM Building Layers" layers={layers} selectedLayerId={selectedLayerId} setSelectedLayerId={setSelectedLayerId} />
        <button className="button" type="button" disabled={!layers.length} onClick={onRun}>Run</button>
        {!layers.length ? <p className="panel-page__caption">Download OSM Buildings first.</p> : null}
      </div>
    </div>
  );
}

function CatchmentPanel({
  layers,
  selectedLayerId,
  setSelectedLayerId,
  walkingMinutes,
  setWalkingMinutes,
  walkingSpeedKmh,
  setWalkingSpeedKmh,
  onRun,
  onBack
}: {
  layers: UrbanSenseLayer[];
  selectedLayerId: string;
  setSelectedLayerId: (layerId: string) => void;
  walkingMinutes: number;
  setWalkingMinutes: (minutes: number) => void;
  walkingSpeedKmh: number;
  setWalkingSpeedKmh: (speedKmh: number) => void;
  onRun: () => void;
  onBack: () => void;
}) {
  return (
    <div className="analysis-detail">
      <DetailHeader title="Isochrone" onBack={onBack} />
      <div className="analysis-detail__body">
        <LayerSelect label="Network Layers" layers={layers} selectedLayerId={selectedLayerId} setSelectedLayerId={setSelectedLayerId} />
        <label className="field field--inline">
          <span>Walking</span>
          <input
            inputMode="numeric"
            type="number"
            min={1}
            max={60}
            value={walkingMinutes}
            onChange={(event) => setWalkingMinutes(Math.max(1, Number(event.target.value) || 1))}
          />
          <em>minutes</em>
        </label>
        <label className="field field--inline">
          <span>Speed</span>
          <input
            inputMode="decimal"
            type="number"
            min={0.5}
            max={12}
            step={0.1}
            value={walkingSpeedKmh}
            onChange={(event) => setWalkingSpeedKmh(Math.max(0.5, Number(event.target.value) || 4))}
          />
          <em>km/h</em>
        </label>
        <button className="button" type="button" disabled={!layers.length} onClick={onRun}>Run</button>
        <p className="panel-page__caption">Uses the current radius center, then follows the selected street or line network. Default walking speed is 4 km/h.</p>
        {!layers.length ? <p className="panel-page__caption">Download OSM streets or upload a line GeoJSON first.</p> : null}
      </div>
    </div>
  );
}

function LayerSelect({
  label = "Layers",
  layers,
  selectedLayerId,
  setSelectedLayerId
}: {
  label?: string;
  layers: UrbanSenseLayer[];
  selectedLayerId: string;
  setSelectedLayerId: (layerId: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={layers.some((layer) => layer.id === selectedLayerId) ? selectedLayerId : ""} onChange={(event) => setSelectedLayerId(event.target.value)}>
        <option value="" disabled>{layers.length ? "Select layer" : "No valid layers"}</option>
        {layers.map((layer) => (
          <option value={layer.id} key={layer.id}>{layer.name}</option>
        ))}
      </select>
    </label>
  );
}

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {iconPath(name)}
    </svg>
  );
}

function iconPath(name: IconName) {
  switch (name) {
    case "radius":
      return <><circle cx="11" cy="11" r="7" /><circle cx="11" cy="11" r="2" /><path d="m17 17 4 4" /></>;
    case "layers":
      return <><path d="m12 3 9 4-9 4-9-4 9-4Z" /><path d="m3 12 9 4 9-4" /><path d="m3 17 9 4 9-4" /></>;
    case "report":
      return <><path d="M4 19V5h16v14H4Z" /><path d="M8 16V9" /><path d="M12 16v-5" /><path d="M16 16V7" /></>;
    case "download":
      return <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></>;
    case "panel":
      return <><rect x="4" y="4" width="16" height="16" rx="3.2" /><path d="M10 4v16" /></>;
    case "folder":
      return <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z" />;
    case "plus":
      return <><path d="M12 5v14" /><path d="M5 12h14" /></>;
    case "eye":
      return <><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2" /></>;
    case "eyeOff":
      return <><path d="M3 3l18 18" /><path d="M10.6 10.6A2 2 0 0 0 13.4 13.4" /><path d="M9.9 5.2A10.5 10.5 0 0 1 12 5c6 0 10 7 10 7a18.6 18.6 0 0 1-2.4 3.2" /><path d="M6.1 6.8C3.6 8.5 2 12 2 12s4 7 10 7c1.2 0 2.4-.3 3.4-.8" /></>;
    case "trash":
      return <><path d="M5 7h14" /><path d="M9 7V5h6v2" /><path d="m9 11 .5 8" /><path d="m15 11-.5 8" /><path d="M7 7l1 14h8l1-14" /></>;
    case "zoom":
      return <><path d="M8 3H3v5" /><path d="M16 3h5v5" /><path d="M8 21H3v-5" /><path d="M16 21h5v-5" /></>;
    case "arrow":
      return <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>;
    case "close":
      return <><path d="M6 6l12 12" /><path d="M18 6 6 18" /></>;
    case "map":
      return <><path d="M9 18 3 21V6l6-3 6 3 6-3v15l-6 3-6-3Z" /><path d="M9 3v15" /><path d="M15 6v15" /></>;
    case "pin":
      return <><path d="M12 21s7-5.2 7-12A7 7 0 0 0 5 9c0 6.8 7 12 7 12Z" /><circle cx="12" cy="9" r="2" /></>;
    case "leaf":
      return <><path d="M5 19C7 9 14 4 21 4c0 7-5 14-15 16" /><path d="M5 19c4-4 7-7 11-9" /></>;
    case "building":
      return <><path d="M4 21V7l8-4 8 4v14" /><path d="M9 21v-6h6v6" /><path d="M8 9h.01M12 9h.01M16 9h.01M8 13h.01M16 13h.01" /></>;
    case "sky":
      return <><path d="M4 17h16" /><path d="M7 17a5 5 0 0 1 10 0" /><path d="M12 5v3" /></>;
    case "road":
      return <><path d="M7 21 11 3" /><path d="m13 3 4 18" /><path d="M12 8v2" /><path d="M12 14v2" /></>;
    case "shield":
      return <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="M9 12h6" /></>;
    case "coin":
      return <><circle cx="12" cy="12" r="8" /><path d="M12 7v10" /><path d="M15 9.5c-.5-1-1.5-1.5-3-1.5-2 0-3 1-3 2.4 0 3.1 6 1.6 6 4.4 0 1.3-1 2.2-3 2.2-1.6 0-2.7-.6-3.2-1.7" /></>;
    case "smile":
      return <><circle cx="12" cy="12" r="8" /><path d="M8 10h.01M16 10h.01" /><path d="M8.5 14c1 1.3 2.1 2 3.5 2s2.5-.7 3.5-2" /></>;
    case "spark":
      return <><path d="M12 3 9.5 9.5 3 12l6.5 2.5L12 21l2.5-6.5L21 12l-6.5-2.5L12 3Z" /></>;
    case "meh":
      return <><circle cx="12" cy="12" r="8" /><path d="M8 10h.01M16 10h.01" /><path d="M8 15h8" /></>;
    case "sad":
      return <><circle cx="12" cy="12" r="8" /><path d="M8 10h.01M16 10h.01" /><path d="M8.5 16c1-1.3 2.1-2 3.5-2s2.5.7 3.5 2" /></>;
  }
}

function createMockProviderLayer(provider: ProviderId, points: FeatureCollection): FeatureCollection {
  if (provider === "osm") {
    return points;
  }
  return {
    type: "FeatureCollection",
    features: points.features.map((feature, index) => ({
      ...feature,
      properties: {
        ...feature.properties,
        sample_id: feature.properties?.sample_id ?? `P${String(index + 1).padStart(3, "0")}`,
        provider,
        image_id: `${provider}_${index + 1}`,
        capture_date: "2026-05",
        preview_url: null,
        transform: "perspective",
        resolution: "low",
        fov: "standard",
        status: "TEMP"
      }
    }))
  };
}

function hasLineGeometry(geojson: UrbanSenseLayer["geojson"]): boolean {
  if (!geojson) {
    return false;
  }
  const collection = geojson.type === "FeatureCollection" ? geojson : { type: "FeatureCollection", features: [geojson] };
  return collection.features.some((feature) => ["LineString", "MultiLineString"].includes(feature.geometry?.type ?? ""));
}

function isBuildingLayer(layer: UrbanSenseLayer): boolean {
  if (!layer.geojson || layer.type !== "vector") {
    return false;
  }
  const name = layer.name.toLowerCase();
  const collection = toFeatureCollection(layer.geojson);
  return (
    name.includes("building") ||
    collection.features.some((feature) =>
      ["Polygon", "MultiPolygon"].includes(feature.geometry?.type ?? "") &&
      (feature.properties?.building !== undefined || feature.properties?.query === "building")
    )
  );
}

function isIsochroneLayer(layer: UrbanSenseLayer): boolean {
  return toFeatureCollection(layer.geojson).features.some((feature) => feature.properties?.analysis === "isochrone_network");
}

function toFeatureCollection(geojson: UrbanSenseLayer["geojson"]): FeatureCollection {
  if (!geojson) {
    return { type: "FeatureCollection", features: [] };
  }
  if (geojson.type === "FeatureCollection") {
    return geojson as FeatureCollection;
  }
  return { type: "FeatureCollection", features: [geojson as Feature<Geometry>] };
}

type LayerGeometryKind = "point" | "line" | "polygon";

function layerLegend(layer: UrbanSenseLayer): { kind: LayerGeometryKind; color: string; fill: string } {
  const kind = layerGeometryKind(layer);
  if (layer.type === "boundary") {
    return { kind: "polygon", color: "#1b1e1d", fill: "transparent" };
  }
  if (layer.type === "street_imagery") {
    return { kind: "point", color: "#ff2b2b", fill: "#ff2b2b" };
  }
  if (layer.type === "point_sample") {
    return { kind: "point", color: "#00c853", fill: "#00c853" };
  }
  if (layer.type === "segmentation_result") {
    return { kind: "point", color: "#19a974", fill: "#19a974" };
  }
  if (layer.type === "perception_result") {
    return { kind: "point", color: "#8a5cf6", fill: "#8a5cf6" };
  }
  if (layer.type === "heatmap") {
    return { kind: "point", color: "#ff8a00", fill: "#ff8a00" };
  }
  const collection = toFeatureCollection(layer.geojson);
  const isIsochrone = collection.features.some((feature) => feature.properties?.analysis === "isochrone_network");
  const isFigureGround = collection.features.some((feature) => feature.properties?.analysis === "figure_ground");
  if (isIsochrone) {
    return { kind: "line", color: "#7c3cff", fill: "#eadfff" };
  }
  if (isFigureGround) {
    return { kind: "polygon", color: "#111111", fill: "#111111" };
  }
  if (kind === "polygon") {
    return { kind, color: "#202020", fill: "#d8d8d8" };
  }
  if (kind === "line") {
    return { kind, color: "#202020", fill: "#202020" };
  }
  return { kind, color: "#00c853", fill: "#00c853" };
}

function layerGeometryKind(layer: UrbanSenseLayer): LayerGeometryKind {
  const collection = toFeatureCollection(layer.geojson);
  const geometryTypes = collection.features.map((feature) => feature.geometry?.type);
  if (geometryTypes.some((type) => type === "Point" || type === "MultiPoint")) {
    return "point";
  }
  if (geometryTypes.some((type) => type === "LineString" || type === "MultiLineString")) {
    return "line";
  }
  return "polygon";
}

function numericAttributes(collection: FeatureCollection): string[] {
  const excluded = new Set(["view_index", "view_count", "heading", "total"]);
  const keys = new Set<string>();
  for (const feature of collection.features) {
    for (const [key, value] of Object.entries(feature.properties ?? {})) {
      if (!excluded.has(key) && typeof value === "number" && Number.isFinite(value)) {
        keys.add(key);
      }
    }
  }
  return [...keys].sort();
}

function heatmapPoints(collection: FeatureCollection, attribute: string): FeatureCollection {
  const pointFeatures = collection.features.filter((feature) => feature.geometry?.type === "Point");
  const maxValue = Math.max(...pointFeatures.map((feature) => numberProperty(feature.properties?.[attribute])), 1);
  return {
    type: "FeatureCollection",
    features: pointFeatures.map((feature, index) => {
      const rawValue = numberProperty(feature.properties?.[attribute]);
      return {
        type: "Feature",
        geometry: feature.geometry,
        properties: {
          sample_id: feature.properties?.sample_id ?? `H${String(index + 1).padStart(3, "0")}`,
          attribute,
          raw_value: rawValue,
          weight: rawValue / maxValue,
          status: "RESULT"
        }
      };
    })
  };
}

function downloadGeoJsonLayer(layer: UrbanSenseLayer) {
  if (!layer.geojson) {
    return;
  }
  downloadTextFile(`${safeFileName(layer.name)}.geojson`, JSON.stringify(layer.geojson, null, 2), "application/geo+json");
}

function downloadCsvLayers(layers: UrbanSenseLayer[]) {
  downloadTextFile("urbansense_results.csv", layersToCsv(layers), "text/csv;charset=utf-8");
}

function downloadTextFile(filename: string, text: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function layersToCsv(layers: UrbanSenseLayer[]): string {
  const rows = layers.flatMap((layer) =>
    toFeatureCollection(layer.geojson).features.map((feature, index) => ({
      layer: layer.name,
      feature_id: feature.id ?? feature.properties?.id ?? feature.properties?.sample_id ?? index + 1,
      geometry_type: feature.geometry?.type ?? "",
      geometry: JSON.stringify(feature.geometry ?? null),
      ...(feature.properties ?? {})
    }))
  );
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return [
    headers.join(","),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header as keyof typeof row])).join(","))
  ].join("\n");
}

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function safeFileName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "urbansense_layer";
}

function generateNetworkIsochrone(
  collection: FeatureCollection,
  center: LngLat,
  maxDistanceKm: number,
  minutes: number,
  speedKmh: number
): FeatureCollection {
  const graph = buildLineGraph(collection);
  if (!graph.nodes.size || maxDistanceKm <= 0) {
    return networkIsochroneFallback(center, maxDistanceKm, minutes, speedKmh);
  }
  const startKey = nearestNodeKey(graph.nodes, [center.lng, center.lat]);
  if (!startKey) {
    return networkIsochroneFallback(center, maxDistanceKm, minutes, speedKmh);
  }
  const distances = dijkstraWithin(graph, startKey, maxDistanceKm);
  const reachableLines: Feature<Geometry>[] = [];

  for (const segment of graph.segments) {
    const startDistance = distances.get(segment.startKey);
    const endDistance = distances.get(segment.endKey);
    if (startDistance === undefined && endDistance === undefined) {
      continue;
    }
    let coordinates: number[][] | null = null;
    if ((startDistance ?? Infinity) <= maxDistanceKm && (endDistance ?? Infinity) <= maxDistanceKm) {
      coordinates = [segment.start, segment.end];
    } else if (startDistance !== undefined && startDistance <= maxDistanceKm) {
      const remaining = maxDistanceKm - startDistance;
      coordinates = [segment.start, interpolateSegment(segment.start, segment.end, remaining / segment.distanceKm)];
    } else if (endDistance !== undefined && endDistance <= maxDistanceKm) {
      const remaining = maxDistanceKm - endDistance;
      coordinates = [interpolateSegment(segment.end, segment.start, remaining / segment.distanceKm), segment.end];
    }
    if (!coordinates) {
      continue;
    }
    reachableLines.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates },
      properties: {
        analysis: "isochrone_network",
        status: "RESULT",
        walking_minutes: minutes,
        walking_speed_kmh: speedKmh,
        distance_km: Number(maxDistanceKm.toFixed(3))
      }
    });
  }

  return { type: "FeatureCollection", features: mergeReachableLines(reachableLines, minutes, speedKmh, maxDistanceKm) };
}

type NetworkSegment = {
  startKey: string;
  endKey: string;
  start: number[];
  end: number[];
  distanceKm: number;
};

type LineGraph = {
  nodes: Map<string, number[]>;
  adjacency: Map<string, Array<{ key: string; distanceKm: number }>>;
  segments: NetworkSegment[];
};

function buildLineGraph(collection: FeatureCollection): LineGraph {
  const nodes = new Map<string, number[]>();
  const adjacency = new Map<string, Array<{ key: string; distanceKm: number }>>();
  const segments: NetworkSegment[] = [];
  for (const feature of collection.features) {
    const geometry = feature.geometry;
    const lines = geometry?.type === "LineString"
      ? [geometry.coordinates]
      : geometry?.type === "MultiLineString"
        ? geometry.coordinates
        : [];
    for (const line of lines) {
      for (let index = 1; index < line.length; index += 1) {
        const start = line[index - 1];
        const end = line[index];
        const distanceKm = haversineKm(start, end);
        if (!distanceKm) {
          continue;
        }
        const startKey = coordinateKey(start);
        const endKey = coordinateKey(end);
        nodes.set(startKey, start);
        nodes.set(endKey, end);
        addEdge(adjacency, startKey, endKey, distanceKm);
        addEdge(adjacency, endKey, startKey, distanceKm);
        segments.push({ startKey, endKey, start, end, distanceKm });
      }
    }
  }
  return { nodes, adjacency, segments };
}

function addEdge(adjacency: LineGraph["adjacency"], from: string, to: string, distanceKm: number) {
  const edges = adjacency.get(from) ?? [];
  edges.push({ key: to, distanceKm });
  adjacency.set(from, edges);
}

function dijkstraWithin(graph: LineGraph, startKey: string, maxDistanceKm: number): Map<string, number> {
  const distances = new Map<string, number>([[startKey, 0]]);
  const queue: Array<{ key: string; distanceKm: number }> = [{ key: startKey, distanceKm: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.distanceKm - b.distanceKm);
    const current = queue.shift();
    if (!current || current.distanceKm > (distances.get(current.key) ?? Infinity)) {
      continue;
    }
    for (const edge of graph.adjacency.get(current.key) ?? []) {
      const nextDistance = current.distanceKm + edge.distanceKm;
      if (nextDistance > maxDistanceKm || nextDistance >= (distances.get(edge.key) ?? Infinity)) {
        continue;
      }
      distances.set(edge.key, nextDistance);
      queue.push({ key: edge.key, distanceKm: nextDistance });
    }
  }
  return distances;
}

function nearestNodeKey(nodes: Map<string, number[]>, coordinate: number[]): string | null {
  let bestKey: string | null = null;
  let bestDistance = Infinity;
  for (const [key, node] of nodes) {
    const distanceKm = haversineKm(coordinate, node);
    if (distanceKm < bestDistance) {
      bestDistance = distanceKm;
      bestKey = key;
    }
  }
  return bestKey;
}

function networkIsochroneFallback(center: LngLat, distanceKm: number, minutes: number, speedKmh: number): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [center.lng, center.lat] },
        properties: {
          analysis: "isochrone_network",
          method: "empty_network",
          status: "RESULT",
          walking_minutes: minutes,
          walking_speed_kmh: speedKmh,
          distance_km: Number(distanceKm.toFixed(3))
        }
      }
    ]
  };
}

function coordinateKey(coordinate: number[]): string {
  return `${coordinate[0].toFixed(6)},${coordinate[1].toFixed(6)}`;
}

function interpolateSegment(start: number[], end: number[], ratio: number): number[] {
  const bounded = Math.max(0, Math.min(1, ratio));
  return [
    start[0] + (end[0] - start[0]) * bounded,
    start[1] + (end[1] - start[1]) * bounded
  ];
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
  });
}

function mergeReachableLines(
  reachableLines: Feature<Geometry>[],
  minutes: number,
  speedKmh: number,
  distanceKm: number
): Feature<Geometry>[] {
  const coordinates = reachableLines
    .map((feature) => feature.geometry)
    .filter((geometry): geometry is { type: "LineString"; coordinates: number[][] } => geometry?.type === "LineString")
    .map((geometry) => geometry.coordinates);
  if (!coordinates.length) {
    return [];
  }
  return [
    {
      type: "Feature",
      geometry: { type: "MultiLineString", coordinates },
      properties: {
        analysis: "isochrone_network",
        method: "network_lines",
        status: "RESULT",
        walking_minutes: minutes,
        walking_speed_kmh: speedKmh,
        distance_km: Number(distanceKm.toFixed(3)),
        reachable_segments: coordinates.length
      }
    }
  ];
}

function generatePointsAlongLines(collection: FeatureCollection, spacingMeters: number): FeatureCollection {
  const spacingKm = spacingMeters / 1000;
  const features: FeatureCollection["features"] = [];
  let index = 1;
  for (const feature of collection.features) {
    const geometry = feature.geometry;
    const lines = geometry.type === "LineString"
      ? [geometry.coordinates]
      : geometry.type === "MultiLineString"
        ? geometry.coordinates
        : [];
    for (const line of lines) {
      const cumulative = cumulativeDistances(line);
      const total = cumulative[cumulative.length - 1] ?? 0;
      if (!total) {
        continue;
      }
      for (let distance = 0; distance <= total; distance += spacingKm) {
        const coordinate = interpolateLine(line, cumulative, distance);
        if (!coordinate) {
          continue;
        }
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: coordinate },
          properties: {
            sample_id: `GL${String(index).padStart(4, "0")}`,
            source_layer: feature.properties?.name ?? feature.properties?.id ?? "line",
            distance_m: Math.round(distance * 1000),
            spacing_m: spacingMeters,
            road_bearing: Math.round(lineBearing(line, cumulative, distance) * 10) / 10,
            status: "TEMP"
          }
        });
        index += 1;
      }
    }
  }
  return { type: "FeatureCollection", features };
}

function cumulativeDistances(line: number[][]): number[] {
  const distances = [0];
  for (let index = 1; index < line.length; index += 1) {
    distances.push(distances[index - 1] + haversineKm(line[index - 1], line[index]));
  }
  return distances;
}

// Compass bearing (0 = north, clockwise) of the line segment at this distance; Street View uses it to look left/right of the road.
function lineBearing(line: number[][], cumulative: number[], distanceKm: number): number {
  let index = cumulative.findIndex((value) => value >= distanceKm);
  index = Math.min(Math.max(index, 1), line.length - 1);
  const [lon1, lat1] = line[index - 1].map(toRadians);
  const [lon2, lat2] = line[index].map(toRadians);
  const y = Math.sin(lon2 - lon1) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function interpolateLine(line: number[][], cumulative: number[], distanceKm: number): number[] | null {
  if (!line.length) {
    return null;
  }
  if (distanceKm <= 0) {
    return line[0];
  }
  for (let index = 1; index < cumulative.length; index += 1) {
    if (distanceKm <= cumulative[index]) {
      const startDistance = cumulative[index - 1];
      const segmentDistance = cumulative[index] - startDistance;
      const ratio = segmentDistance ? (distanceKm - startDistance) / segmentDistance : 0;
      return [
        line[index - 1][0] + (line[index][0] - line[index - 1][0]) * ratio,
        line[index - 1][1] + (line[index][1] - line[index - 1][1]) * ratio
      ];
    }
  }
  return line[line.length - 1];
}

function haversineKm(a: number[], b: number[]): number {
  const earthRadiusKm = 6371.0088;
  const lat1 = toRadians(a[1]);
  const lat2 = toRadians(b[1]);
  const deltaLat = toRadians(b[1] - a[1]);
  const deltaLon = toRadians(b[0] - a[0]);
  const value = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function toRadians(degrees: number): number {
  return degrees * Math.PI / 180;
}

function formatRatio(value?: number): string {
  return typeof value === "number" ? `${Math.round(value * 100)}%` : "-";
}

function normalizeSegmentationSummary(summary: SegmentationSummary): SegmentationSummary {
  const values = {
    mean_gvi: summary.mean_gvi ?? 0,
    mean_bvi: summary.mean_bvi ?? 0,
    mean_svi: summary.mean_svi ?? 0,
    mean_rvi: summary.mean_rvi ?? 0,
    mean_other: summary.mean_other ?? 0
  };
  const total = Object.values(values).reduce((sum, value) => sum + Math.max(value, 0), 0);
  const denominator = total > 0 ? total : 1;
  return {
    ...summary,
    mean_gvi: roundRatio(values.mean_gvi / denominator),
    mean_bvi: roundRatio(values.mean_bvi / denominator),
    mean_svi: roundRatio(values.mean_svi / denominator),
    mean_rvi: roundRatio(values.mean_rvi / denominator),
    mean_other: roundRatio(values.mean_other / denominator),
    mean_total: 1
  };
}

function roundRatio(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function extractSegmentationSamples(collection: FeatureCollection): SegmentationSample[] {
  return collection.features
    .map((feature) => {
      const properties = feature.properties ?? {};
      const sample = {
        gvi: numberProperty(properties.gvi),
        bvi: numberProperty(properties.bvi),
        svi: numberProperty(properties.svi),
        rvi: numberProperty(properties.rvi),
        other: numberProperty(properties.other)
      };
      const total = sample.gvi + sample.bvi + sample.svi + sample.rvi + sample.other;
      return total > 0
        ? {
            gvi: sample.gvi / total,
            bvi: sample.bvi / total,
            svi: sample.svi / total,
            rvi: sample.rvi / total,
            other: sample.other / total
          }
        : null;
    })
    .filter((sample): sample is SegmentationSample => Boolean(sample));
}

function extractPerceptionSamples(collection: FeatureCollection): PerceptionSample[] {
  return collection.features.map((feature) => {
    const properties = feature.properties ?? {};
    return {
      safety: normalizePerceptionScore(numberProperty(properties.safety)),
      lively: normalizePerceptionScore(numberProperty(properties.lively)),
      beautiful: normalizePerceptionScore(numberProperty(properties.beautiful)),
      wealthy: normalizePerceptionScore(numberProperty(properties.wealthy)),
      boring: normalizePerceptionScore(numberProperty(properties.boring)),
      depressing: normalizePerceptionScore(numberProperty(properties.depressing))
    };
  });
}

function numberProperty(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function perceptionLabel(metric: PerceptionMetric): string {
  return perceptionOptions.find((option) => option.value === metric)?.label ?? metric;
}

// Perception scores are 1-9 (weighted over five Place Pulse classes).
function normalizePerceptionScore(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, (value - 1) / 8));
}

function segmentationReportMetrics(summary: SegmentationSummary): ReportMetric[] {
  return [
    { key: "gvi", label: "Green", value: summary.mean_gvi, colors: ["#4c8c55", "#a9cdae"] },
    { key: "svi", label: "Sky", value: summary.mean_svi, colors: ["#6ea6cf", "#bcd7ea"] },
    { key: "bvi", label: "Building", value: summary.mean_bvi, colors: ["#a0715a", "#d6bcae"] },
    { key: "rvi", label: "Road", value: summary.mean_rvi, colors: ["#7c7f86", "#c3c5c9"] },
    { key: "other", label: "Other", value: summary.mean_other, colors: ["#b4b4ad", "#e2e2dd"] }
  ];
}

function perceptionReportMetrics(summary: PerceptionSummary): ReportMetric[] {
  return [
    { key: "safety", label: "Safety", value: normalizePerceptionScore(summary.mean_safety), colors: ["#2b59c3", "#d9e6ff"] },
    { key: "lively", label: "Lively", value: normalizePerceptionScore(summary.mean_lively), colors: ["#00866d", "#d5fff5"] },
    { key: "wealthy", label: "Wealthy", value: normalizePerceptionScore(summary.mean_wealthy), colors: ["#8b6500", "#fff1b8"] },
    { key: "beautiful", label: "Beautiful", value: normalizePerceptionScore(summary.mean_beautiful), colors: ["#8f3fd1", "#efdfff"] },
    { key: "boring", label: "Boring", value: normalizePerceptionScore(summary.mean_boring), colors: ["#4e5961", "#e5ebef"] },
    { key: "depressing", label: "Depressing", value: normalizePerceptionScore(summary.mean_depressing), colors: ["#7b3340", "#ffe0e5"] }
  ];
}

function densityPolyline(values: number[]): string {
  const bins = Array.from({ length: 12 }, () => 0);
  for (const value of values) {
    const index = Math.min(bins.length - 1, Math.max(0, Math.floor(value * bins.length)));
    bins[index] += 1;
  }
  const smoothed = bins.map((value, index) => value + (bins[index - 1] ?? 0) * 0.45 + (bins[index + 1] ?? 0) * 0.45);
  const max = Math.max(...smoothed, 1);
  return smoothed
    .map((value, index) => {
      const x = 14 + (index / (smoothed.length - 1)) * 120;
      const y = 48 - (value / max) * 40;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

// Biljecki et al. (2023): fisheye to the zenith gives View Factors, single views give limited indexes.
function segmentationLabel(metric: SegmentationMetric, metricType?: string): string {
  const subject = { gvi: "Green", bvi: "Building", svi: "Sky", rvi: "Road" }[metric];
  if (metricType === "view_factor") return `${subject} View Factor`;
  if (metricType === "limited_index") return `Limited ${subject} View Index`;
  return `${subject} View Index`;
}

function providerLabel(provider: ProviderId): string {
  switch (provider) {
    case "google_streetview":
      return "Google Street View Imagery";
    case "mapillary":
      return "Mapillary Imagery";
    case "kartaview":
      return "KartaView Imagery";
    case "global_streetscape":
      return "Global Streetscapes";
    case "osm":
      return "OSM";
  }
}

async function validateCsvFile(file: File): Promise<void> {
  const firstLine = (await file.text()).split(/\r?\n/)[0] ?? "";
  const headers = firstLine.split(",").map((header) => header.trim().toLowerCase());
  if (!headers.includes("id") || !headers.includes("lat") || !headers.includes("lon")) {
    throw new Error("CSV must include id, lat, and lon columns.");
  }
}

export default App;
