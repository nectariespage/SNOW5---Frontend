import type { DemBuffer } from './metricTerrain';

export interface RoadPolylineFeature {
  id: number | string;
  kind: 'motorway' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'unclassified' | 'residential' | 'service' | 'track' | 'living_street';
  surface: 'asphalt' | 'gravel' | 'dirt' | 'concrete';
  lanes: number;
  maxspeed: number;
  oneway: boolean;
  bridge: boolean;
  tunnel: boolean;
  name?: string;
  ref?: string;
  tracktype?: string;
  ptsXZ: Float32Array; // interleaved [x0, z0, x1, z1, ...]
}

export interface RailwayPolylineFeature {
  id: number | string;
  kind: 'rail' | 'narrow_gauge';
  electrified: boolean;
  ptsXZ: Float32Array;
}

export interface WaterFeature {
  id: number | string;
  kind: 'river' | 'dam' | 'lake' | 'reservoir';
  name?: string;
  ptsXZ: Float32Array; // centerline for river/dam, polygon ring for lake/reservoir
}

export interface RoadDetailNode {
  x: number;
  z: number;
  kind: 'traffic_signals' | 'stop' | 'give_way' | 'crossing' | 'speed_camera' | 'police' | 'fuel' | 'traffic_sign' | 'level_crossing' | 'station';
  maxspeed?: number;
  name?: string;
}

export interface SettlementPoiNode {
  x: number;
  z: number;
  kind: 'town' | 'village' | 'church' | 'castle' | 'alpine_hut' | 'viewpoint' | 'aerialway';
  name?: string;
  ele?: number;
}

export interface BuildingDot {
  x: number;
  z: number;
  kind: 0 | 1 | 2 | 3; // 0=house, 1=church, 2=industrial, 3=mountain_cabin
}

export interface ChunkGeoBucket {
  roadsMajor: RoadPolylineFeature[];
  roadsLocal: RoadPolylineFeature[];
  railways: RailwayPolylineFeature[];
  roadDetails: RoadDetailNode[];
  water: WaterFeature[];
  pois: SettlementPoiNode[];
  buildings: BuildingDot[];
}

export interface LandcoverBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA 4-byte pixels: R=forest(0/90/175/255), G=open(90 meadow/180 rock/255 urban), B=water(255)
}

export interface GeoWorldAssets {
  sourceMode: 'real_geo' | 'synthetic_fallback';
  dem: DemBuffer;
  landcover: LandcoverBuffer;
  chunks: Map<string, ChunkGeoBucket>;
  majorRoadsAll: RoadPolylineFeature[];
  railwaysAll: RailwayPolylineFeature[];
  waterAll: WaterFeature[];
  localRoadsLoaded: boolean;
  loadLocalRoadsNearChunk?: (cx: number, cz: number) => Promise<void>;
}
