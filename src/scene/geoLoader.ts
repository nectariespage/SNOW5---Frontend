import { BAKED_FOREST_MASK, BAKED_ROADS, BAKED_SETTLEMENT_DOTS } from '../data/generatedMapData';
import { DEFAULT_TOWN_META, DEM_BBOX, TOWN_ORDER } from '../data/towns';
import type { SpatialGridData } from '../types/weather';
import {
  bucketizeBuildingDots,
  bucketizePois,
  bucketizeRailways,
  bucketizeRoadDetails,
  bucketizeRoads,
  bucketizeWater,
  type GeoJsonFeatureCollection,
} from '../workers/geoChunkWorker';
import type {
  BuildingDot,
  ChunkGeoBucket,
  GeoWorldAssets,
  LandcoverBuffer,
  RailwayPolylineFeature,
  RoadPolylineFeature,
  WaterFeature,
} from './geoTypes';
import {
  buildSyntheticHighResDem,
  decodeDemRgbPixels,
  decodeDemU16Buffer,
  latLonToWorldXZ,
  sampleDemElevMeters,
  worldXZToChunk,
  type DemBuffer,
} from './metricTerrain';

function ensureBucket(chunks: Map<string, ChunkGeoBucket>, id: string): ChunkGeoBucket {
  let b = chunks.get(id);
  if (!b) {
    b = {
      roadsMajor: [],
      roadsLocal: [],
      railways: [],
      roadDetails: [],
      water: [],
      pois: [],
      buildings: [],
    };
    chunks.set(id, b);
  }
  return b;
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null; // Vite SPA fallback means file isn't present
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function loadImagePixels(url: string): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, img.width, img.height);
        resolve({ width: img.width, height: img.height, data: imgData.data });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function buildSyntheticLandcover(dem: DemBuffer): LandcoverBuffer {
  const w = 360;
  const h = 300;
  const data = new Uint8ClampedArray(w * h * 4);
  const { rows: fRows, cols: fCols, grid: fGrid } = BAKED_FOREST_MASK;

  // River/Reservoir anchors (Prahova, Teleajen, Ialomita, Maneciu, Paltinu, Bolboci)
  const lakes: { lat: number; lon: number; radSq: number }[] = [
    { lat: 45.329, lon: 25.986, radSq: 0.00011 }, // Maneciu
    { lat: 45.249, lon: 25.736, radSq: 0.00009 }, // Paltinu
    { lat: 45.347, lon: 25.431, radSq: 0.00008 }, // Bolboci
  ];

  for (let iy = 0; iy < h; iy++) {
    const v = iy / (h - 1);
    const lat = DEM_BBOX.latMax - v * (DEM_BBOX.latMax - DEM_BBOX.latMin);
    const fr = Math.min(fRows - 1, Math.floor(v * fRows));
    for (let ix = 0; ix < w; ix++) {
      const u = ix / (w - 1);
      const lon = DEM_BBOX.lonMin + u * (DEM_BBOX.lonMax - DEM_BBOX.lonMin);
      const fc = Math.min(fCols - 1, Math.floor(u * fCols));
      const { x, z } = latLonToWorldXZ(lat, lon);
      const elev = sampleDemElevMeters(dem, x, z);

      let R = 0; // Forest: 90 broadleaved, 175 mixed, 255 conifer
      let G = 90; // Open: 90 meadow, 180 bare_rock, 255 urban
      let B = 0; // Water: 255 water

      const rF = v * (fRows - 1);
      const cF = u * (fCols - 1);
      const r0 = Math.floor(rF);
      const c0 = Math.floor(cF);
      const r1 = Math.min(fRows - 1, r0 + 1);
      const c1 = Math.min(fCols - 1, c0 + 1);
      const tr = rF - r0;
      const tc = cF - c0;
      const fSmooth =
        ((fGrid[r0]?.[c0] ?? 0) * (1 - tc) + (fGrid[r0]?.[c1] ?? 0) * tc) * (1 - tr) +
        ((fGrid[r1]?.[c0] ?? 0) * (1 - tc) + (fGrid[r1]?.[c1] ?? 0) * tc) * tr;

      if (elev > 1760) {
        G = 180; // Alpine bare rock / scree
      } else if (fSmooth >= 1.35 || elev > 1120) {
        R = 255; // Conifer belt
      } else if (fSmooth >= 0.45 || (elev > 395 && elev <= 1120)) {
        R = elev > 840 ? 175 : 95; // Mixed or broadleaved Carpathian foothill forest
      }

      // Check lakes & Prahova/Teleajen rivers
      for (const lk of lakes) {
        const dSq = (lat - lk.lat) ** 2 + (lon - lk.lon) ** 2;
        if (dSq < lk.radSq) B = 255;
      }
      // Prahova river thread along DN1 valley
      const prahovaLon = 25.555 + (45.42 - lat) * 0.62;
      if (lat >= 44.88 && lat <= 45.46 && Math.abs(lon - prahovaLon) < 0.0045) {
        B = 255;
      }

      // Keep urban footprints realistic so surrounding village hills keep trees & pastures
      for (let ti = 0; ti < TOWN_ORDER.length; ti++) {
        const m = DEFAULT_TOWN_META[TOWN_ORDER[ti]];
        if (m.elev_m > 1400) continue;
        const rad = m.name === 'Ploiesti' || m.name === 'Brasov' ? 0.00038 : 0.000045;
        if ((lat - m.lat) ** 2 + (lon - m.lon) ** 2 < rad) {
          G = 255;
          R = 0;
        }
      }

      const idx = (iy * w + ix) * 4;
      data[idx] = R;
      data[idx + 1] = G;
      data[idx + 2] = B;
      data[idx + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

function buildSyntheticVectorAssets(): {
  chunks: Map<string, ChunkGeoBucket>;
  majorRoadsAll: RoadPolylineFeature[];
  railwaysAll: RailwayPolylineFeature[];
  waterAll: WaterFeature[];
} {
  const chunks = new Map<string, ChunkGeoBucket>();
  const majorRoadsAll: RoadPolylineFeature[] = [];
  const railwaysAll: RailwayPolylineFeature[] = [];
  const waterAll: WaterFeature[] = [];

  const registerRoad = (road: RoadPolylineFeature, isLocal: boolean) => {
    if (!isLocal) majorRoadsAll.push(road);
    const seen = new Set<string>();
    for (let i = 0; i < road.ptsXZ.length; i += 2) {
      const { id } = worldXZToChunk(road.ptsXZ[i], road.ptsXZ[i + 1]);
      if (seen.has(id)) continue;
      seen.add(id);
      const b = ensureBucket(chunks, id);
      if (isLocal) b.roadsLocal.push(road);
      else b.roadsMajor.push(road);
    }
  };

  // Convert BAKED_ROADS to metric RoadPolylineFeature
  BAKED_ROADS.forEach((br, idx) => {
    const ptsXZ = new Float32Array(br.pts.length * 2);
    for (let i = 0; i < br.pts.length; i++) {
      const { x, z } = latLonToWorldXZ(br.pts[i][0], br.pts[i][1]);
      ptsXZ[i * 2] = x;
      ptsXZ[i * 2 + 1] = z;
    }
    const kind = br.kind === 'motorway' ? 'motorway' : br.kind === 'primary' ? 'primary' : 'secondary';
    registerRoad(
      {
        id: `baked-${idx}`,
        kind,
        surface: br.name === 'DJ713' ? 'gravel' : 'asphalt',
        lanes: kind === 'motorway' ? 4 : kind === 'primary' ? 2 : 2,
        maxspeed: kind === 'motorway' ? 130 : kind === 'primary' ? 90 : 70,
        oneway: kind === 'motorway',
        bridge: false,
        tunnel: false,
        name: br.name,
        ref: br.name.split(' ')[0],
        ptsXZ,
      },
      false
    );
  });

  // Add realistic local streets, dirt tracks & signals around every town so close zoom reveals rich Romanian village roads & houses
  for (const tk of TOWN_ORDER) {
    const m = DEFAULT_TOWN_META[tk];
    if (m.elev_m > 1600) continue;
    const { x: cx, z: cz } = latLonToWorldXZ(m.lat, m.lon);
    const { id: chunkId } = worldXZToChunk(cx, cz);
    const bucket = ensureBucket(chunks, chunkId);

    // Local village street cross + winding mountain dirt lane
    const span = m.name === 'Brasov' || m.name === 'Ploiesti' ? 78 : m.elev_m > 1050 ? 28 : 44;
    const clampPt = (x: number, z: number): [number, number] => [
      Math.max(-4640, Math.min(4640, x)),
      Math.max(-5490, Math.min(5490, z)),
    ];
    const p1 = clampPt(cx - span, cz - span * 0.14);
    const p2 = clampPt(cx + span, cz + span * 0.16);
    const s1 = clampPt(cx - span * 0.24, cz + span * 0.68);
    const s2 = clampPt(cx + span * 0.22, cz - span * 0.68);
    const d1 = clampPt(cx + span * 0.38, cz + span * 0.2);
    const d2 = clampPt(cx + span * 0.78, cz + span * 0.48);
    const d3 = clampPt(cx + span * 1.15, cz + span * 0.32);

    const mainStreet = new Float32Array([p1[0], p1[1], cx, cz, p2[0], p2[1]]);
    const sideStreet = new Float32Array([s1[0], s1[1], cx, cz, s2[0], s2[1]]);
    const dirtTrack = new Float32Array([d1[0], d1[1], d2[0], d2[1], d3[0], d3[1]]);

    registerRoad(
      {
        id: `loc-main-${tk}`,
        kind: 'residential',
        surface: 'asphalt',
        lanes: 2,
        maxspeed: 50,
        oneway: false,
        bridge: false,
        tunnel: false,
        name: `Strada Principală (${m.displayName})`,
        ptsXZ: mainStreet,
      },
      true
    );
    registerRoad(
      {
        id: `loc-side-${tk}`,
        kind: 'residential',
        surface: 'asphalt',
        lanes: 2,
        maxspeed: 30,
        oneway: false,
        bridge: false,
        tunnel: false,
        name: `Strada Bisericii`,
        ptsXZ: sideStreet,
      },
      true
    );
    registerRoad(
      {
        id: `loc-track-${tk}`,
        kind: 'track',
        surface: 'dirt',
        lanes: 1,
        maxspeed: 20,
        oneway: false,
        bridge: false,
        tunnel: false,
        tracktype: 'grade3',
        ptsXZ: dirtTrack,
      },
      true
    );

    // Romanian road details (signals, STOP, speed limit, fuel, crossing)
    bucket.roadDetails.push(
      { x: cx + 2.5, z: cz + 1.2, kind: m.elev_m < 850 ? 'traffic_signals' : 'stop', maxspeed: 50 },
      { x: cx - 5.5, z: cz - 1.5, kind: 'traffic_sign', maxspeed: 50, name: m.displayName },
      { x: cx + 1.4, z: cz - 2.6, kind: 'crossing' }
    );
    if (tk === 'Brasov' || tk === 'Sinaia Oras' || tk === 'Busteni' || tk === 'Predeal' || tk === 'Campina' || tk === 'Ploiesti') {
      bucket.roadDetails.push({ x: cx - 2.2, z: cz + 3.4, kind: 'station', name: `Gara ${m.displayName}` });
    }
    if (tk === 'Busteni' || tk === 'Predeal' || tk === 'Cheia' || tk === 'Starchiojd') {
      bucket.roadDetails.push({ x: cx + 7.2, z: cz + 2.1, kind: 'police', name: 'Poliția Rutieră' });
    }

    // Church POI + village house footprints aligned beside roads
    bucket.pois.push({ x: cx - 3.2, z: cz - 3.5, kind: 'church', name: `Biserica ${m.displayName}` });
    bucket.buildings.push({ x: cx - 3.2, z: cz - 3.5, kind: 1 });
    for (let h = 0; h < 28; h++) {
      const ang = (h / 28) * Math.PI * 2;
      const r = 3.2 + ((h * 7) % 21) * 1.4;
      const bx = cx + Math.cos(ang) * r;
      const bz = cz + Math.sin(ang) * r;
      const bKind: BuildingDot['kind'] = m.elev_m > 1050 ? 3 : h % 9 === 0 ? 2 : 0;
      bucket.buildings.push({ x: bx, z: bz, kind: bKind });
    }
  }

  // Add BAKED_SETTLEMENT_DOTS
  for (const [lat, lon] of BAKED_SETTLEMENT_DOTS) {
    const { x, z } = latLonToWorldXZ(lat, lon);
    const { id } = worldXZToChunk(x, z);
    ensureBucket(chunks, id).buildings.push({ x, z, kind: 0 });
  }

  // Main CFR Line 300 Railway (Ploiesti -> Campina -> Sinaia -> Predeal -> Brasov)
  const cfrLatLon: [number, number][] = [
    [44.94, 25.99],
    [45.14, 25.73],
    [45.25, 25.63],
    [45.35, 25.55],
    [45.41, 25.535],
    [45.505, 25.575],
    [45.65, 25.61],
  ];
  const cfrXZ = new Float32Array(cfrLatLon.length * 2);
  cfrLatLon.forEach(([lat, lon], i) => {
    const { x, z } = latLonToWorldXZ(lat, lon);
    cfrXZ[i * 2] = x;
    cfrXZ[i * 2 + 1] = z;
  });
  const cfrRail: RailwayPolylineFeature = { id: 'cfr-300', kind: 'rail', electrified: true, ptsXZ: cfrXZ };
  railwaysAll.push(cfrRail);
  for (let i = 0; i < cfrXZ.length; i += 2) {
    const { id } = worldXZToChunk(cfrXZ[i], cfrXZ[i + 1]);
    ensureBucket(chunks, id).railways.push(cfrRail);
  }
  for (const [lat, lon] of [[44.99, 25.93], [45.15, 25.72]] as [number, number][]) {
    const { x, z } = latLonToWorldXZ(lat, lon);
    const { id } = worldXZToChunk(x, z);
    ensureBucket(chunks, id).roadDetails.push({ x, z, kind: 'level_crossing' });
  }

  // Water bodies (valley-hugging Prahova & Teleajen river threads + Maneciu, Paltinu, Bolboci reservoirs)
  const prahovaRiverPts: [number, number][] = [
    [45.49, 25.572],
    [45.445, 25.562],
    [45.41, 25.542],
    [45.35, 25.558],
    [45.25, 25.642],
    [45.14, 25.742],
    [44.96, 25.975],
  ];
  const prXZ = new Float32Array(prahovaRiverPts.length * 2);
  prahovaRiverPts.forEach(([lat, lon], i) => {
    const { x, z } = latLonToWorldXZ(lat, lon);
    prXZ[i * 2] = x;
    prXZ[i * 2 + 1] = z;
  });
  waterAll.push({ id: 'river-prahova', kind: 'river', name: 'Râul Prahova', ptsXZ: prXZ });

  const teleajenRiverPts: [number, number][] = [
    [45.46, 25.942],
    [45.329, 25.986],
    [45.244, 26.058],
    [45.185, 26.042],
    [45.05, 26.025],
  ];
  const tlXZ = new Float32Array(teleajenRiverPts.length * 2);
  teleajenRiverPts.forEach(([lat, lon], i) => {
    const { x, z } = latLonToWorldXZ(lat, lon);
    tlXZ[i * 2] = x;
    tlXZ[i * 2 + 1] = z;
  });
  waterAll.push({ id: 'river-teleajen', kind: 'river', name: 'Râul Teleajen', ptsXZ: tlXZ });

  for (const res of [
    { id: 'maneciu', name: 'Lacul Măneciu', lat: 45.329, lon: 25.986, rx: 7.5, rz: 10.5 },
    { id: 'paltinu', name: 'Lacul Paltinu', lat: 45.249, lon: 25.736, rx: 6.5, rz: 9.5 },
    { id: 'bolboci', name: 'Lacul Bolboci', lat: 45.347, lon: 25.431, rx: 5.5, rz: 8.5 },
  ]) {
    const { x, z } = latLonToWorldXZ(res.lat, res.lon);
    const poly = new Float32Array(12 * 2);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      poly[k * 2] = x + Math.cos(a) * res.rx;
      poly[k * 2 + 1] = z + Math.sin(a) * res.rz;
    }
    const wf: WaterFeature = { id: res.id, kind: 'reservoir', name: res.name, ptsXZ: poly };
    waterAll.push(wf);
    const { id } = worldXZToChunk(x, z);
    ensureBucket(chunks, id).water.push(wf);
  }

  return { chunks, majorRoadsAll, railwaysAll, waterAll };
}

function runWorkerChunkParse(
  type: 'parse_local_roads' | 'parse_building_dots',
  payload: unknown
): Promise<{ localRoadsByChunk?: [string, RoadPolylineFeature[]][]; buildingsByChunk?: [string, BuildingDot[]][] } | null> {
  return new Promise((resolve) => {
    try {
      const worker = new Worker(new URL('../workers/geoChunkWorker.ts', import.meta.url), { type: 'module' });
      const timer = window.setTimeout(() => {
        worker.terminate();
        resolve(null);
      }, 25000);
      worker.onmessage = (e: MessageEvent) => {
        window.clearTimeout(timer);
        worker.terminate();
        resolve(e.data?.ok ? e.data : null);
      };
      worker.onerror = () => {
        window.clearTimeout(timer);
        worker.terminate();
        resolve(null);
      };
      worker.postMessage({ taskId: 1, type, payload });
    } catch {
      resolve(null);
    }
  });
}

export async function loadGeoWorldAssets(fallbackGrid: SpatialGridData): Promise<GeoWorldAssets> {
  const meta = await fetchJsonSafe<{
    width: number;
    height: number;
    u16_decode?: string;
  }>('/geo/dem_meta.json');

  if (!meta) {
    const dem = buildSyntheticHighResDem(fallbackGrid);
    const landcover = buildSyntheticLandcover(dem);
    const vectors = buildSyntheticVectorAssets();
    return {
      sourceMode: 'synthetic_fallback',
      dem,
      landcover,
      chunks: vectors.chunks,
      majorRoadsAll: vectors.majorRoadsAll,
      railwaysAll: vectors.railwaysAll,
      waterAll: vectors.waterAll,
      localRoadsLoaded: true,
    };
  }

  // Real /geo/* DEM & landcover present! Load binary DEM + landcover + optional GeoJSONs in parallel
  let dem: DemBuffer | null = null;
  try {
    const binRes = await fetch('/geo/dem_visual_u16.bin');
    if (binRes.ok && !(binRes.headers.get('content-type') || '').includes('text/html')) {
      const buf = await binRes.arrayBuffer();
      dem = {
        width: meta.width,
        height: meta.height,
        elevMeters: decodeDemU16Buffer(buf, meta.width * meta.height),
        source: 'real_u16',
      };
    }
  } catch {}

  if (!dem) {
    const rgb = await loadImagePixels('/geo/dem_visual_rgb.png');
    if (rgb) {
      dem = {
        width: rgb.width,
        height: rgb.height,
        elevMeters: decodeDemRgbPixels(rgb.data, rgb.width * rgb.height),
        source: 'real_rgb',
      };
    } else {
      dem = buildSyntheticHighResDem(fallbackGrid);
    }
  }

  const lcPixels = await loadImagePixels('/geo/landcover_mask.png');
  const landcover: LandcoverBuffer = lcPixels || buildSyntheticLandcover(dem);

  const chunks = new Map<string, ChunkGeoBucket>();
  const [roadsMajorJson, railwaysJson, waterJson, roadDetailsJson, poisJson] = await Promise.all([
    fetchJsonSafe<GeoJsonFeatureCollection>('/geo/osm_roads_major.geojson'),
    fetchJsonSafe<GeoJsonFeatureCollection>('/geo/osm_railways.geojson'),
    fetchJsonSafe<GeoJsonFeatureCollection>('/geo/osm_water.geojson'),
    fetchJsonSafe<GeoJsonFeatureCollection>('/geo/osm_road_details.geojson'),
    fetchJsonSafe<GeoJsonFeatureCollection>('/geo/osm_settlements_pois.geojson'),
  ]);

  const needSyntheticFallback = !roadsMajorJson || !railwaysJson || !waterJson || !roadDetailsJson || !poisJson;
  const syn = needSyntheticFallback ? buildSyntheticVectorAssets() : null;

  const majorRoadsAll = roadsMajorJson ? bucketizeRoads(roadsMajorJson, false, chunks) : syn!.majorRoadsAll;
  const railwaysAll = railwaysJson ? bucketizeRailways(railwaysJson, chunks) : syn!.railwaysAll;
  const waterAll = waterJson ? bucketizeWater(waterJson, chunks) : syn!.waterAll;
  if (roadDetailsJson) bucketizeRoadDetails(roadDetailsJson, chunks);
  if (poisJson) bucketizePois(poisJson, chunks);

  // Merge synthetic bucket vectors for any chunk data not supplied by GeoJSON files
  if (syn) {
    syn.chunks.forEach((sb, id) => {
      const b = ensureBucket(chunks, id);
      if (!roadsMajorJson) b.roadsMajor.push(...sb.roadsMajor);
      if (!railwaysJson) b.railways.push(...sb.railways);
      if (!waterJson) b.water.push(...sb.water);
      if (!roadDetailsJson) b.roadDetails.push(...sb.roadDetails);
      if (!poisJson) b.pois.push(...sb.pois);
      // Seed local roads & baseline dots cleanly until/unless real local GeoJSON loads
      b.roadsLocal.push(...sb.roadsLocal);
      b.buildings.push(...sb.buildings);
    });
  }

  const assets: GeoWorldAssets = {
    sourceMode: dem.source === 'real_u16' || dem.source === 'real_rgb' ? 'real_geo' : 'synthetic_fallback',
    dem,
    landcover,
    chunks,
    majorRoadsAll,
    railwaysAll,
    waterAll,
    localRoadsLoaded: false,
  };

  let loadingLocalPromise: Promise<void> | null = null;
  assets.loadLocalRoadsNearChunk = async () => {
    if (assets.localRoadsLoaded) return;
    if (loadingLocalPromise) return loadingLocalPromise;
    loadingLocalPromise = (async () => {
      const [localJson, dotsJson] = await Promise.all([
        fetchJsonSafe<GeoJsonFeatureCollection>('/geo/osm_roads_local.geojson'),
        fetchJsonSafe<{ points?: [number, number, number][] }>('/geo/osm_building_dots.json'),
      ]);
      if (localJson) {
        const res = await runWorkerChunkParse('parse_local_roads', localJson);
        if (res?.localRoadsByChunk) {
          for (const [k, list] of res.localRoadsByChunk) {
            ensureBucket(chunks, k).roadsLocal.push(...list);
          }
        } else {
          bucketizeRoads(localJson, true, chunks);
        }
      }
      if (dotsJson?.points) {
        const res = await runWorkerChunkParse('parse_building_dots', dotsJson.points);
        if (res?.buildingsByChunk) {
          for (const [k, list] of res.buildingsByChunk) {
            ensureBucket(chunks, k).buildings.push(...list);
          }
        } else {
          bucketizeBuildingDots(dotsJson.points, chunks);
        }
      }
      assets.localRoadsLoaded = true;
    })();
    return loadingLocalPromise;
  };

  return assets;
}
