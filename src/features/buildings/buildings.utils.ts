import { booleanIntersects, centerOfMass } from "@turf/turf";
import type { Feature, FeatureCollection, Point } from "geojson";
import type {
  BuildingFeature,
  BuildingFeatureCollection,
  OverpassResponse
} from "./buildings.types";
import type { CatchmentCircle } from "../catchment/catchment.types";

export function overpassToBuildingFeatures(response: OverpassResponse): BuildingFeature[] {
  const nodes = new Map<number, [number, number]>();
  const buildings: BuildingFeature[] = [];

  for (const element of response.elements) {
    if (element.type === "node" && typeof element.lon === "number" && typeof element.lat === "number") {
      nodes.set(element.id, [element.lon, element.lat]);
    }
  }

  for (const element of response.elements) {
    if (element.type !== "way" || !element.tags?.building || !element.nodes?.length) {
      continue;
    }

    const coordinates = element.nodes
      .map((nodeId) => nodes.get(nodeId))
      .filter((coordinate): coordinate is [number, number] => Boolean(coordinate));

    if (coordinates.length < 4) {
      continue;
    }

    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];
    const closedCoordinates =
      first[0] === last[0] && first[1] === last[1] ? coordinates : [...coordinates, first];

    buildings.push({
      type: "Feature",
      properties: {
        id: `osm-way-${element.id}`,
        source: "osm"
      },
      geometry: {
        type: "Polygon",
        coordinates: [closedCoordinates]
      }
    });
  }

  return buildings;
}

export function filterBuildingsInsideCatchment(
  buildings: BuildingFeature[],
  catchmentCircle: CatchmentCircle
): BuildingFeature[] {
  return buildings.filter((building) => {
    const representativePoint = centerOfMass(building) as Feature<Point>;
    return booleanIntersects(representativePoint, catchmentCircle);
  });
}

export function toBuildingFeatureCollection(buildings: BuildingFeature[]): BuildingFeatureCollection {
  return {
    type: "FeatureCollection",
    features: buildings
  };
}

export function toCatchmentFeatureCollection(catchmentCircle: CatchmentCircle): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [catchmentCircle]
  };
}

export function toCenterFeatureCollection(centerFeature: Feature<Point>): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [centerFeature]
  };
}
