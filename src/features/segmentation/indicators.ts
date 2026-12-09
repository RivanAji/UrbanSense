// Indicators derived from SegFormer (Cityscapes) pixel shares: P_class = class pixels / valid pixels,
// averaged over the four headings of a sampling point. Backend: provider_adapters.segmentation_indicators.

export type IndicatorKey = "gvi" | "svi" | "bvi" | "rvi" | "enclosure" | "walkability" | "entropy";
// Segmentation Analysis = one class share each; Composite Index = formulas over several classes.
export type IndicatorGroup = "Segmentation Analysis" | "Composite Index";

export type Indicator = {
  key: IndicatorKey;
  label: string;
  short: string;
  group: IndicatorGroup;
  unit: "%" | "ratio" | "bits";
  /** Upper end of the colour ramp and filter slider. */
  max: number;
  proxy?: boolean;
  formula: string;
  meaning: string;
};

export const INDICATORS: Indicator[] = [
  { key: "gvi", label: "Green View Index", short: "GVI", group: "Segmentation Analysis", unit: "%", max: 1, formula: "P_vegetation", meaning: "Higher means more visible trees and shrubs at eye level." },
  { key: "svi", label: "Sky View Factor", short: "SVF", group: "Segmentation Analysis", unit: "%", max: 1, formula: "P_sky", meaning: "Higher means a more open sky above the street." },
  { key: "bvi", label: "Building View Index", short: "BVI", group: "Segmentation Analysis", unit: "%", max: 1, formula: "P_building", meaning: "Higher means building facades dominate the view." },
  { key: "rvi", label: "Road View Index", short: "RVI", group: "Segmentation Analysis", unit: "%", max: 1, formula: "P_road", meaning: "Higher means the carriageway dominates the view." },
  { key: "enclosure", label: "Enclosure", short: "Encl.", group: "Composite Index", unit: "%", max: 1, proxy: true, formula: "P_building + P_wall + P_fence + P_pole + P_traffic light + P_traffic sign + P_vegetation", meaning: "Visual proxy: higher means vertical elements close the corridor in. Contains P_vegetation, so it correlates with GVI: check multicollinearity before using both in one model." },
  { key: "walkability", label: "Visual Walkability", short: "Walk.", group: "Composite Index", unit: "ratio", max: 2, proxy: true, formula: "(P_fence + P_sidewalk) / P_road", meaning: "Image-based proxy, not pedestrian network accessibility. Higher means more sidewalk and edge relative to road." },
  { key: "entropy", label: "Visual Entropy", short: "Entropy", group: "Composite Index", unit: "bits", max: 4, formula: "−Σ p_k · log2(p_k)", meaning: "Higher means a more varied, information-rich scene." }
];

export const INDICATOR_GROUPS: IndicatorGroup[] = ["Segmentation Analysis", "Composite Index"];

/** 24x24 filled glyphs (one path each) for the indicator chips. */
export const INDICATOR_ICONS: Record<IndicatorKey, string> = {
  gvi: "M12 2c-3.3 0-6 2.6-6 5.8 0 .9.2 1.7.6 2.4A5 5 0 0 0 9 19h2v3h2v-3h2a5 5 0 0 0 2.4-8.8c.4-.7.6-1.5.6-2.4C18 4.6 15.3 2 12 2Z",
  svi: "M2 20a10 10 0 0 1 20 0h-3a7 7 0 0 0-14 0Zm9-16h2v4h-2Zm-6.6 2.2 1.4-1.4 2.8 2.8-1.4 1.4Zm13.2 0-2.8 2.8-1.4-1.4 2.8-2.8Z",
  bvi: "M4 22V6l8-4v20Zm10 0V9h6v13ZM6 8v2h2V8Zm0 4v2h2v-2Zm0 4v2h2v-2Zm10-5v2h2v-2Zm0 4v2h2v-2Z",
  rvi: "M9 2h2l-1 20H4Zm4 0h2l5 20h-6Zm-1.5 3h1v3h-1Zm0 5h1v4h-1Zm0 6h1v4h-1Z",
  enclosure: "M2 22V4h5v18Zm15 0V4h5v18ZM9 22V12l3-3 3 3v10Z",
  walkability: "M13 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm-2.5 5h3l2.2 4 2.8 1-.6 1.8-3.6-1.3-.9-1.6-.9 3.4 2.5 3.2V22h-2v-3.8l-2.2-2.7L9.6 22H7.5l2.1-8.2-1.6.8V18H6v-4.6Z",
  entropy: "M3 3h8v8H3Zm10 0h8v4h-8Zm0 6h4v4h-4Zm6 0h2v12h-8v-6h6ZM3 13h8v8H3Z"
};

export const CLASS_GROUPS: Array<{ title: string; classes: Array<[string, string]> }> = [
  { title: "Nature", classes: [["vegetation", "Vegetation"], ["terrain", "Terrain"], ["sky", "Sky"]] },
  { title: "Built", classes: [["building", "Building"], ["wall", "Wall"], ["fence", "Fence"]] },
  { title: "Street surface", classes: [["road", "Road"], ["sidewalk", "Sidewalk"]] },
  { title: "People", classes: [["person", "Person"], ["rider", "Rider"]] },
  { title: "Vehicles", classes: [["car", "Car"], ["truck", "Truck"], ["bus", "Bus"], ["bicycle", "Bicycle"], ["motorcycle", "Motorcycle"]] },
  { title: "Street furniture", classes: [["pole", "Pole"], ["traffic_light", "Traffic light"], ["traffic_sign", "Traffic sign"]] }
];

export function indicatorTooltip(indicator: Indicator): string {
  return `${indicator.label} = ${indicator.formula}. ${indicator.meaning}`;
}

export function formatIndicator(key: string, value: number | undefined | null): string {
  if (value == null || !Number.isFinite(value)) return "–";
  const unit = INDICATORS.find((item) => item.key === key)?.unit ?? "%";
  if (unit === "%") return `${(value * 100).toFixed(1)}%`;
  if (unit === "bits") return `${value.toFixed(2)} bits`;
  return value.toFixed(2);
}
