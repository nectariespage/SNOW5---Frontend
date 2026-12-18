import { DETAIL_CHUNKS_X, DETAIL_CHUNKS_Z, latLonToWorldXZ, worldXZToChunk } from '../scene/metricTerrain';
import type {
  BuildingDot,
  ChunkGeoBucket,
  RailwayPolylineFeature,
  RoadDetailNode,
  RoadPolylineFeature,
  SettlementPoiNode,
  WaterFeature,
} from '../scene/geoTypes';

function createEmptyBucket(): ChunkGeoBucket {
  return {
    roadsMajor: [],
    roadsLocal: [],
    railways: [],
    roadDetails: [],
    water: [],
    pois: [],
    buildings: [],
  };
}

function getBucket(map: Map<string, ChunkGeoBucket>, id: string): ChunkGeoBucket {
  let b = map.get(id);
  if (!b) {
    b = createEmptyBucket();
    map.set(id, b);
  }
  return b;
}

function parseMaxspeed(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const s = String(raw || '').toLowerCase();
  if (s.includes('urban')) return 50;
  if (s.includes('rural')) return 90;
  const m = s.match(/\d+/);
  return m ? Number(m[0]) : 50;
}

function parseSurface(raw: unknown): RoadPolylineFeature['surface'] {
  const s = String(raw || '').toLowerCase();
  if (s.includes('dirt') || s.includes('ground') || s.includes('grass')) return 'dirt';
  if (s.includes('gravel') || s.includes('unpaved') || s.includes('pebble') || s.includes('compacted')) return 'gravel';
  if (s.includes('concrete')) return 'concrete';
  return 'asphalt';
}

function parseRoadKind(raw: unknown): RoadPolylineFeature['kind'] {
  const s = String(raw || '').toLowerCase();
  if (s.startsWith('motorway')) return 'motorway';
  if (s.startsWith('trunk')) return 'trunk';
  if (s.startsWith('primary')) return 'primary';
  if (s.startsWith('secondary')) return 'secondary';
  if (s.startsWith('tertiary')) return 'tertiary';
  if (s === 'unclassified') return 'unclassified';
  if (s === 'living_street') return 'living_street';
  if (s === 'service') return 'service';
  if (s === 'track') return 'track';
  return 'residential';
}

function coordsToPtsXZ(coords: [number, number][]): Float32Array {
  const out = new Float32Array(coords.length * 2);
  for (let i = 0; i < coords.length; i++) {
    const lon = coords[i][0];
    const lat = coords[i][1];
    const { x, z } = latLonToWorldXZ(lat, lon, undefined, true);
    out[i * 2] = x;
    out[i * 2 + 1] = z;
  }
  return out;
}

export interface GeoJsonFeatureCollection {
  features?: Array<{
    properties?: Record<string, unknown>;
    geometry?: {
      type?: string;
      coordinates?: unknown;
    };
  }>;
}

export function bucketizeRoads(
  geojson: GeoJsonFeatureCollection,
  isLocal: boolean,
  targetChunks: Map<string, ChunkGeoBucket>
): RoadPolylineFeature[] {
  const all: RoadPolylineFeature[] = [];
  const feats = geojson.features || [];
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    if (!f.geometry || f.geometry.type !== 'LineString') continue;
    const coords = f.geometry.coordinates as [number, number][];
    if (!coords || coords.length < 2) continue;
    const p = f.properties || {};
    const ptsXZ = coordsToPtsXZ(coords);
    const kind = parseRoadKind(p.highway);
    const defaultSpeed = kind === 'motorway' ? 130 : kind === 'trunk' ? 100 : kind === 'primary' || kind === 'secondary' ? 90 : 50;
    const road: RoadPolylineFeature = {
      id: (p._osm_id as string | number) ?? `${isLocal ? 'loc' : 'maj'}-${i}`,
      kind,
      surface: parseSurface(p.surface),
      lanes: Math.max(1, Math.min(6, Number(p.lanes) || (kind === 'motorway' || kind === 'trunk' ? 2 : 1))),
      maxspeed: parseMaxspeed(p.maxspeed) || defaultSpeed,
      oneway: String(p.oneway || '') === 'yes',
      bridge: Boolean(p.bridge),
      tunnel: Boolean(p.tunnel),
      name: p.name ? String(p.name) : undefined,
      ref: p.ref ? String(p.ref) : undefined,
      tracktype: p.tracktype ? String(p.tracktype) : undefined,
      ptsXZ,
    };
    if (!isLocal) all.push(road);

    const seen = new Set<string>();
    for (let k = 0; k < ptsXZ.length; k += 2) {
      const { id } = worldXZToChunk(ptsXZ[k], ptsXZ[k + 1], DETAIL_CHUNKS_X, DETAIL_CHUNKS_Z);
      if (seen.has(id)) continue;
      seen.add(id);
      const bucket = getBucket(targetChunks, id);
      if (isLocal) bucket.roadsLocal.push(road);
      else bucket.roadsMajor.push(road);
    }
  }
  return all;
}

export function bucketizeRailways(
  geojson: GeoJsonFeatureCollection,
  targetChunks: Map<string, ChunkGeoBucket>
): RailwayPolylineFeature[] {
  const all: RailwayPolylineFeature[] = [];
  const feats = geojson.features || [];
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    if (!f.geometry) continue;
    const p = f.properties || {};
    if (f.geometry.type === 'LineString') {
      const coords = f.geometry.coordinates as [number, number][];
      if (!coords || coords.length < 2) continue;
      const ptsXZ = coordsToPtsXZ(coords);
      const rail: RailwayPolylineFeature = {
        id: (p._osm_id as string | number) ?? `rail-${i}`,
        kind: String(p.railway) === 'narrow_gauge' ? 'narrow_gauge' : 'rail',
        electrified: String(p.electrified || '') === 'contact_line',
        ptsXZ,
      };
      all.push(rail);
      const seen = new Set<string>();
      for (let k = 0; k < ptsXZ.length; k += 2) {
        const { id } = worldXZToChunk(ptsXZ[k], ptsXZ[k + 1]);
        if (!seen.has(id)) {
          seen.add(id);
          getBucket(targetChunks, id).railways.push(rail);
        }
      }
    } else if (f.geometry.type === 'Point') {
      const [lon, lat] = f.geometry.coordinates as [number, number];
      const { x, z } = latLonToWorldXZ(lat, lon);
      const { id } = worldXZToChunk(x, z);
      const rw = String(p.railway || '');
      getBucket(targetChunks, id).roadDetails.push({
        x,
        z,
        kind: rw === 'station' || rw === 'halt' ? 'station' : 'level_crossing',
        name: p.name ? String(p.name) : undefined,
      });
    }
  }
  return all;
}

export function bucketizeRoadDetails(geojson: GeoJsonFeatureCollection, targetChunks: Map<string, ChunkGeoBucket>): void {
  const feats = geojson.features || [];
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    if (!f.geometry || f.geometry.type !== 'Point') continue;
    const [lon, lat] = f.geometry.coordinates as [number, number];
    const { x, z } = latLonToWorldXZ(lat, lon);
    const { id } = worldXZToChunk(x, z);
    const p = f.properties || {};
    const hw = String(p.highway || '');
    const am = String(p.amenity || '');
    let kind: RoadDetailNode['kind'] = 'crossing';
    if (hw === 'traffic_signals') kind = 'traffic_signals';
    else if (hw === 'stop') kind = 'stop';
    else if (hw === 'give_way') kind = 'give_way';
    else if (hw === 'speed_camera') kind = 'speed_camera';
    else if (am === 'police') kind = 'police';
    else if (am === 'fuel') kind = 'fuel';
    else if (p.traffic_sign) kind = 'traffic_sign';

    getBucket(targetChunks, id).roadDetails.push({
      x,
      z,
      kind,
      maxspeed: p.maxspeed ? parseMaxspeed(p.maxspeed) : undefined,
      name: p.name ? String(p.name) : undefined,
    });
  }
}

export function bucketizeWater(
  geojson: GeoJsonFeatureCollection,
  targetChunks: Map<string, ChunkGeoBucket>
): WaterFeature[] {
  const all: WaterFeature[] = [];
  const feats = geojson.features || [];
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    if (!f.geometry) continue;
    const p = f.properties || {};
    let coords: [number, number][] | null = null;
    if (f.geometry.type === 'LineString') {
      coords = f.geometry.coordinates as [number, number][];
    } else if (f.geometry.type === 'Polygon') {
      coords = (f.geometry.coordinates as [number, number][][])[0];
    } else if (f.geometry.type === 'MultiPolygon') {
      coords = (f.geometry.coordinates as [number, number][][][])[0]?.[0];
    }
    if (!coords || coords.length < 2) continue;
    const ptsXZ = coordsToPtsXZ(coords);
    const kind: WaterFeature['kind'] =
      p.waterway === 'dam'
        ? 'dam'
        : p.water === 'reservoir'
          ? 'reservoir'
          : f.geometry.type === 'LineString'
            ? 'river'
            : 'lake';
    const wf: WaterFeature = {
      id: (p._osm_id as string | number) ?? `water-${i}`,
      kind,
      name: p.name ? String(p.name) : undefined,
      ptsXZ,
    };
    all.push(wf);
    const { id } = worldXZToChunk(ptsXZ[0], ptsXZ[1]);
    getBucket(targetChunks, id).water.push(wf);
  }
  return all;
}

export function bucketizePois(geojson: GeoJsonFeatureCollection, targetChunks: Map<string, ChunkGeoBucket>): void {
  const feats = geojson.features || [];
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    if (!f.geometry) continue;
    const coords =
      f.geometry.type === 'Point'
        ? (f.geometry.coordinates as [number, number])
        : ((f.geometry.coordinates as [number, number][])[0] || null);
    if (!coords) continue;
    const { x, z } = latLonToWorldXZ(coords[1], coords[0]);
    const { id } = worldXZToChunk(x, z);
    const p = f.properties || {};
    let kind: SettlementPoiNode['kind'] = 'village';
    if (p.amenity === 'place_of_worship' || p.historic === 'church') kind = 'church';
    else if (p.historic === 'castle' || p.historic === 'fortress') kind = 'castle';
    else if (p.tourism === 'alpine_hut' || p.amenity === 'shelter') kind = 'alpine_hut';
    else if (p.tourism === 'viewpoint') kind = 'viewpoint';
    else if (p.aerialway) kind = 'aerialway';
    else if (p.place === 'city' || p.place === 'town') kind = 'town';

    getBucket(targetChunks, id).pois.push({
      x,
      z,
      kind,
      name: p.name ? String(p.name) : undefined,
      ele: p.ele ? Number(p.ele) : undefined,
    });
  }
}

export function bucketizeBuildingDots(points: [number, number, number][], targetChunks: Map<string, ChunkGeoBucket>): void {
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const { x, z } = latLonToWorldXZ(pt[1], pt[0]);
    const { id } = worldXZToChunk(x, z);
    const kind = (pt[2] === 1 ? 1 : pt[2] === 2 ? 2 : pt[2] === 3 ? 3 : 0) as BuildingDot['kind'];
    getBucket(targetChunks, id).buildings.push({ x, z, kind });
  }
}

// Worker listener if launched as Web Worker
if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.addEventListener('message', (e: MessageEvent) => {
    const { taskId, type, payload } = e.data || {};
    try {
      const chunks = new Map<string, ChunkGeoBucket>();
      if (type === 'parse_local_roads') {
        bucketizeRoads(payload as GeoJsonFeatureCollection, true, chunks);
        const serialized: [string, RoadPolylineFeature[]][] = [];
        chunks.forEach((b, k) => {
          if (b.roadsLocal.length) serialized.push([k, b.roadsLocal]);
        });
        self.postMessage({ taskId, ok: true, localRoadsByChunk: serialized });
      } else if (type === 'parse_building_dots') {
        bucketizeBuildingDots(payload as [number, number, number][], chunks);
        const serialized: [string, BuildingDot[]][] = [];
        chunks.forEach((b, k) => {
          if (b.buildings.length) serialized.push([k, b.buildings]);
        });
        self.postMessage({ taskId, ok: true, buildingsByChunk: serialized });
      }
    } catch (err) {
      self.postMessage({ taskId, ok: false, error: String(err) });
    }
  });
}
