import { DEFAULT_TOWN_META, TOWN_ORDER } from '../data/towns';
import type { BuildingDot, ChunkGeoBucket, LandcoverBuffer, RoadPolylineFeature } from '../scene/geoTypes';
import {
  ELEV_SCALE,
  WORLD_DEPTH,
  WORLD_WIDTH,
  chunkBoundsXZ,
  clampWorldXZToBounds,
  computeTerrainSlope,
  groundHeightAt,
  latLonToWorldXZ,
  worldXZToUV,
  type DemBuffer,
} from '../scene/metricTerrain';

export type BuildingKind = 'house' | 'bloc' | 'shop' | 'church' | 'cabin' | 'industrial';

export interface HouseLotInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  buildingType: BuildingKind;
  floors: number;
  isChurch: boolean;
  isIndustrial: boolean;
  isCabin: boolean;
  wallColorHex: number;
  roofColorHex: number;
  litSeed: number;
  windowTone: number; // 0=tungsten, 1=amber, 2=peach, 3=tv-blue, 4=unlit
  hasTvLight: boolean;
  hasGraffiti: boolean;
  shopKind: 0 | 1 | 2; // 0=MAGAZIN, 1=ALIMENTARA, 2=FARMACIE
  drivewayDirX: number;
  drivewayDirZ: number;
}

export interface TreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  species: 'conifer' | 'deciduous';
  tintHex: number;
}

export interface SignPropInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  kind:
    | 'traffic_signals'
    | 'stop'
    | 'speed_30'
    | 'speed_50'
    | 'speed_90'
    | 'curve_warn'
    | 'snow_chains'
    | 'delineator'
    | 'rail_150'
    | 'rail_100'
    | 'rail_50'
    | 'rail_crossbuck'
    | 'cone_v6'
    | 'roadwork_lamp'
    | 'police_patrol'
    | 'road_patch'
    | 'snow_fence'
    | 'streetlamp'
    | 'utility_pole'
    | 'elec_box';
  phase: number;
}

export interface WireSpanInstance {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}

export interface PedestrianSpec {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  speed: number;
  phase: number;
  coatColorHex: number;
}

export interface WildlifeInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  kind: 'bear' | 'deer';
  scale: number;
}

export interface ChunkDetailBundle {
  key: string; // `${gen}:${cx}_${cz}`
  gen: number;
  cx: number;
  cz: number;
  houses: HouseLotInstance[];
  trees: TreeInstance[];
  props: SignPropInstance[];
  wires: WireSpanInstance[];
  pedestrians: PedestrianSpec[];
  wildlife: WildlifeInstance[];
}

const DB_NAME = 'snow5-world-details';
const DB_VERSION = 2;
const STORE_CHUNKS = 'chunks';
const STORE_META = 'meta';

const URBAN_CORE_RADIUS: Record<string, number> = {
  Ploiesti: 115,
  Brasov: 115,
  Campina: 62,
  'Sinaia Oras': 54,
  Busteni: 48,
  Azuga: 42,
  Predeal: 44,
  Comarnic: 40,
  'Valenii de Munte': 46,
  Rasnov: 48,
  Zarnesti: 48,
  Sacele: 52,
  Codlea: 48,
  Baicoi: 44,
  Urlati: 40,
};

const TOWN_ANCHORS_XZ = TOWN_ORDER.map((tk) => {
  const m = DEFAULT_TOWN_META[tk];
  const xz = latLonToWorldXZ(m.lat, m.lon);
  return {
    key: tk,
    x: xz.x,
    z: xz.z,
    elevM: m.elev_m,
    urbanRadius: URBAN_CORE_RADIUS[tk] ?? 0,
  };
});

export function hashSeed(worldSeedGen: number, chunkId: string): number {
  let h = (2166136261 ^ Math.imul(worldSeedGen, 16777619)) >>> 0;
  for (let i = 0; i < chunkId.length; i++) {
    h ^= chunkId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleLandcoverAtXZ(lc: LandcoverBuffer, x: number, z: number): { r: number; g: number; b: number } {
  const { u, v } = worldXZToUV(x, z);
  const px = Math.max(0, Math.min(lc.width - 1, Math.floor(u * (lc.width - 1))));
  const py = Math.max(0, Math.min(lc.height - 1, Math.floor(v * (lc.height - 1))));
  const idx = (py * lc.width + px) * 4;
  return {
    r: lc.data[idx] ?? 0,
    g: lc.data[idx + 1] ?? 0,
    b: lc.data[idx + 2] ?? 0,
  };
}

function nearestRoadSegment(
  x: number,
  z: number,
  roads: RoadPolylineFeature[]
): { distSq: number; yaw: number; nx: number; nz: number; kind: RoadPolylineFeature['kind'] } | null {
  let bestDistSq = Infinity;
  let bestYaw = 0;
  let bestNx = 1;
  let bestNz = 0;
  let bestKind: RoadPolylineFeature['kind'] = 'residential';

  for (let r = 0; r < roads.length; r++) {
    const pts = roads[r].ptsXZ;
    for (let i = 0; i < pts.length - 2; i += 2) {
      const ax = pts[i];
      const az = pts[i + 1];
      const bx = pts[i + 2];
      const bz = pts[i + 3];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const px = ax + dx * t;
      const pz = az + dz * t;
      const dSq = (x - px) ** 2 + (z - pz) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestYaw = Math.atan2(dx, dz);
        const d = Math.sqrt(dSq) || 1;
        bestNx = (px - x) / d;
        bestNz = (pz - z) / d;
        bestKind = roads[r].kind;
      }
    }
  }
  return bestDistSq < Infinity ? { distSq: bestDistSq, yaw: bestYaw, nx: bestNx, nz: bestNz, kind: bestKind } : null;
}

function getUrbanIntensityAtXZ(x: number, z: number): number {
  let best = 0;
  for (let i = 0; i < TOWN_ANCHORS_XZ.length; i++) {
    const t = TOWN_ANCHORS_XZ[i];
    if (t.urbanRadius <= 0) continue;
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.urbanRadius) {
      best = Math.max(best, 1 - d / t.urbanRadius);
    }
  }
  return best;
}

function isNearAnySettlementXZ(x: number, z: number): boolean {
  for (let i = 0; i < TOWN_ANCHORS_XZ.length; i++) {
    const t = TOWN_ANCHORS_XZ[i];
    const r = Math.max(32, t.urbanRadius);
    if (Math.hypot(x - t.x, z - t.z) < r) return true;
  }
  return false;
}

const WALL_PALETTE = [0xf2ece1, 0xe8dfd1, 0xdfd3bf, 0xd8c3a5, 0xc9b49a, 0xe2e4e6];
const BLOC_PALETTE = [0xcfd5dc, 0xdcd7cc, 0xc7c2b6, 0xb8c0c8, 0xd9cfc1, 0xc4b9a8];
const ROOF_PALETTE = [0x9e3e2f, 0x873427, 0x475569, 0x3f4a59, 0x6b3a2e, 0x525866];
const COAT_PALETTE = [0xdc2626, 0x2563eb, 0xeab308, 0x0f766e, 0x475569, 0x9333ea, 0xea580c, 0x1e293b];

export function generateChunkDetailsDeterministic(params: {
  gen: number;
  cx: number;
  cz: number;
  bucket?: ChunkGeoBucket;
  majorRoads?: RoadPolylineFeature[];
  dem: DemBuffer;
  landcover: LandcoverBuffer;
}): ChunkDetailBundle {
  const { gen, cx, cz, bucket, majorRoads = [], dem, landcover } = params;
  const chunkId = `${cx}_${cz}`;
  const rng = mulberry32(hashSeed(gen, chunkId));
  const bounds = chunkBoundsXZ(cx, cz);

  const houses: HouseLotInstance[] = [];
  const trees: TreeInstance[] = [];
  const props: SignPropInstance[] = [];
  const wires: WireSpanInstance[] = [];
  const pedestrians: PedestrianSpec[] = [];
  const wildlife: WildlifeInstance[] = [];

  const roadsInChunk = [...(bucket?.roadsMajor || []), ...(bucket?.roadsLocal || [])];
  const refRoads = roadsInChunk.length > 0 ? roadsInChunk : majorRoads;

  const isOccupied = (x: number, z: number, minDistSq: number): boolean => {
    for (let i = 0; i < houses.length; i++) {
      const dx = houses[i].x - x;
      const dz = houses[i].z - z;
      if (dx * dx + dz * dz < minDistSq) return true;
    }
    return false;
  };

  const pushLot = (rawX: number, rawZ: number, kindHint: BuildingKind | 'auto', preferredYaw?: number, nx = 0, nz = 1) => {
    const clamped = clampWorldXZToBounds(rawX, rawZ, 1.5);
    const hx = clamped.x;
    const hz = clamped.z;
    if (hx < bounds.minX || hx > bounds.maxX || hz < bounds.minZ || hz > bounds.maxZ) return;

    const lc = sampleLandcoverAtXZ(landcover, hx, hz);
    if (lc.b > 120) return; // never build inside lakes/rivers
    const slope = computeTerrainSlope(dem, hx, hz);
    if (slope > 0.72) return;

    const hy = groundHeightAt(dem, hx, hz);
    const elevM = hy / ELEV_SCALE;
    const urban = getUrbanIntensityAtXZ(hx, hz);

    let bType: BuildingKind;
    if (kindHint !== 'auto') {
      bType = kindHint;
    } else if (elevM > 1100) {
      bType = rng() < 0.14 && urban > 0.15 ? 'shop' : 'cabin';
    } else if (urban > 0.28 && rng() < 0.26 * urban + 0.08) {
      bType = 'bloc';
    } else if (urban > 0.15 && rng() < 0.14) {
      bType = 'shop';
    } else if (rng() < 0.07) {
      bType = 'shop';
    } else {
      bType = 'house';
    }

    const minSpacing = bType === 'bloc' ? 2.15 : bType === 'church' ? 2.4 : 1.05;
    if (isOccupied(hx, hz, minSpacing * minSpacing)) return;

    // Keep building footprints clear of road pavement centerlines
    const near = nearestRoadSegment(hx, hz, refRoads);
    const roadClear = bType === 'bloc' ? 1.15 : 0.78;
    if (near && near.distSq < roadClear * roadClear) return;

    const yaw = preferredYaw ?? (near && near.distSq < 120 * 120 ? near.yaw + (rng() < 0.5 ? 0 : Math.PI) : rng() * Math.PI * 2);
    const dX = near ? near.nx : nx;
    const dZ = near ? near.nz : nz;

    const floors = bType === 'bloc' ? 4 + Math.floor(rng() * 5) : bType === 'shop' ? 1 + (rng() < 0.35 ? 1 : 0) : 1;
    const toneRoll = rng();
    const windowTone = toneRoll < 0.38 ? 0 : toneRoll < 0.65 ? 1 : toneRoll < 0.78 ? 2 : toneRoll < 0.91 ? 3 : 4;
    const hasTvLight = windowTone === 3 || rng() < 0.22;
    const hasGraffiti = (bType === 'bloc' || bType === 'industrial' || (bType === 'shop' && rng() < 0.3)) && rng() < 0.55;

    houses.push({
      x: hx,
      y: hy,
      z: hz,
      yaw,
      scale: bType === 'church' ? 1.18 : bType === 'bloc' ? 0.92 + rng() * 0.22 : bType === 'industrial' ? 1.18 : 0.85 + rng() * 0.32,
      buildingType: bType,
      floors,
      isChurch: bType === 'church',
      isIndustrial: bType === 'industrial',
      isCabin: bType === 'cabin',
      wallColorHex:
        bType === 'cabin'
          ? 0x8b5e3c
          : bType === 'bloc'
            ? BLOC_PALETTE[Math.floor(rng() * BLOC_PALETTE.length)]
            : WALL_PALETTE[Math.floor(rng() * WALL_PALETTE.length)],
      roofColorHex: bType === 'church' ? 0x64748b : bType === 'bloc' ? 0x475569 : ROOF_PALETTE[Math.floor(rng() * ROOF_PALETTE.length)],
      litSeed: rng(),
      windowTone,
      hasTvLight,
      hasGraffiti,
      shopKind: (Math.floor(rng() * 3) as 0 | 1 | 2),
      drivewayDirX: dX,
      drivewayDirZ: dZ,
    });
  };

  // 1. Existing OSM / Baked Building Dots (up to 420 per chunk)
  const buildings: BuildingDot[] = bucket?.buildings || [];
  const pois = bucket?.pois || [];
  const stride = buildings.length > 420 ? Math.ceil(buildings.length / 420) : 1;
  const startOffset = stride > 1 ? Math.floor(rng() * stride) : 0;

  for (let i = startOffset; i < buildings.length; i += stride) {
    const b = buildings[i];
    const kindHint: BuildingKind | 'auto' =
      b.kind === 1 ? 'church' : b.kind === 2 ? 'industrial' : b.kind === 3 ? 'cabin' : 'auto';
    pushLot(b.x + (rng() - 0.5) * 1.4, b.z + (rng() - 0.5) * 1.4, kindHint);
  }

  for (let i = 0; i < pois.length; i++) {
    const p = pois[i];
    if (p.kind !== 'church') continue;
    pushLot(p.x, p.z, 'church');
  }

  // 2. Dense Procedural Roadside Infill + Streetlamps + Utility Poles + Electricity Boxes + Sidewalk Pedestrians
  const localAndTownRoads = [...(bucket?.roadsLocal || []), ...(bucket?.roadsMajor || [])];
  for (let rIdx = 0; rIdx < Math.min(18, localAndTownRoads.length); rIdx++) {
    const road = localAndTownRoads[rIdx];
    const pts = road.ptsXZ;
    if (pts.length < 4) continue;
    const isTrack = road.kind === 'track' || road.surface === 'dirt';
    const isHighway = road.kind === 'motorway';
    const shoulderOffset = isHighway ? 1.55 : road.kind === 'primary' || road.kind === 'secondary' ? 1.15 : 0.85;

    let prevPolePos: { x: number; y: number; z: number } | null = null;

    for (let seg = 0; seg < pts.length - 2; seg += 2) {
      const ax = pts[seg];
      const az = pts[seg + 1];
      const bx = pts[seg + 2];
      const bz = pts[seg + 3];
      const dx = bx - ax;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1.2) continue;
      const yaw = Math.atan2(dx, dz);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      // Step along road inside chunk for dense roadside houses, blocuri, shops, streetlamps & poles
      const lotStep = isTrack ? 6.5 : 2.15;
      const nSteps = Math.min(34, Math.max(1, Math.floor(segLen / lotStep)));
      for (let s = 0; s < nSteps; s++) {
        const t = (s + 0.5) / nSteps;
        const px = ax + dx * t;
        const pz = az + dz * t;
        if (px < bounds.minX || px > bounds.maxX || pz < bounds.minZ || pz > bounds.maxZ) continue;

        const urban = getUrbanIntensityAtXZ(px, pz);
        const nearTown = urban > 0 || isNearAnySettlementXZ(px, pz) || (bucket?.buildings.length ?? 0) > 1;

        // Roadside house / bloc / shop infill on both sides in towns & villages
        if (!isHighway && !isTrack && nearTown && houses.length < 420) {
          for (const side of [-1, 1] as const) {
            if (rng() < (urban > 0.25 ? 0.72 : 0.45)) {
              const lateral = shoulderOffset + 0.55 + rng() * 0.85;
              const lx = px + rx * lateral * side;
              const lz = pz + rz * lateral * side;
              pushLot(lx, lz, 'auto', yaw + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5), -rx * side, -rz * side);
            }
          }
        }

        // Streetlamps along paved streets near towns
        if (!isTrack && nearTown && s % 2 === 0 && props.length < 460) {
          const lampSide = s % 4 === 0 ? 1 : -1;
          const lx = px + rx * (shoulderOffset * 0.72) * lampSide;
          const lz = pz + rz * (shoulderOffset * 0.72) * lampSide;
          props.push({
            x: lx,
            y: groundHeightAt(dem, lx, lz),
            z: lz,
            yaw: yaw + (lampSide > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
            kind: 'streetlamp',
            phase: rng() * 6,
          });
        }

        // Concrete/wood utility poles with wire spans + electricity boxes
        if (!isHighway && (nearTown || rng() < 0.35) && s % 3 === 1 && props.length < 520) {
          const ux = px - rx * (shoulderOffset * 0.82);
          const uz = pz - rz * (shoulderOffset * 0.82);
          const uy = groundHeightAt(dem, ux, uz);
          props.push({ x: ux, y: uy, z: uz, yaw, kind: 'utility_pole', phase: 0 });
          if (prevPolePos && Math.hypot(ux - prevPolePos.x, uz - prevPolePos.z) < 12) {
            wires.push({
              ax: prevPolePos.x,
              ay: prevPolePos.y + 0.58,
              az: prevPolePos.z,
              bx: ux,
              by: uy + 0.58,
              bz: uz,
            });
          }
          prevPolePos = { x: ux, y: uy, z: uz };

          if (rng() < 0.24) {
            const ex = ux + (rng() - 0.5) * 0.35;
            const ez = uz + (rng() - 0.5) * 0.35;
            props.push({
              x: ex,
              y: groundHeightAt(dem, ex, ez),
              z: ez,
              yaw: yaw + Math.PI * 0.5,
              kind: 'elec_box',
              phase: 0,
            });
          }
        }

        // Sidewalk pedestrians strolling near urban shops & village streets
        if (!isHighway && !isTrack && nearTown && pedestrians.length < 36 && rng() < (urban > 0.2 ? 0.35 : 0.16)) {
          const pSide = rng() < 0.5 ? 1 : -1;
          const swOff = (shoulderOffset * 0.62) * pSide;
          const pAx = px + rx * swOff;
          const pAz = pz + rz * swOff;
          const walkLen = 2.5 + rng() * 5.0;
          const pBx = pAx + (dx / segLen) * walkLen;
          const pBz = pAz + (dz / segLen) * walkLen;
          pedestrians.push({
            ax: pAx,
            az: pAz,
            bx: pBx,
            bz: pBz,
            speed: 0.14 + rng() * 0.08,
            phase: rng() * 10,
            coatColorHex: COAT_PALETTE[Math.floor(rng() * COAT_PALETTE.length)],
          });
        }
      }
    }
  }

  // 3. Forest Trees strictly guided by landcover_mask.png R channel + hillside/yard foliage
  const treeCandidates = 680;
  for (let i = 0; i < treeCandidates; i++) {
    const tx = bounds.minX + rng() * (bounds.maxX - bounds.minX);
    const tz = bounds.minZ + rng() * (bounds.maxZ - bounds.minZ);
    const lc = sampleLandcoverAtXZ(landcover, tx, tz);
    const elevM = groundHeightAt(dem, tx, tz) / ELEV_SCALE;

    const urban = getUrbanIntensityAtXZ(tx, tz);
    const hasForestMask = lc.r >= 24 || (elevM > 320 && elevM < 1850 && lc.g < 220 && rng() < 0.42);
    if (!hasForestMask || lc.b > 110 || urban > 0.90) continue;
    if (elevM > 1920) continue;

    const slope = computeTerrainSlope(dem, tx, tz);
    if (slope > 0.96) continue;

    const near = nearestRoadSegment(tx, tz, refRoads);
    if (near && near.distSq < 1.25 * 1.25) continue;
    if (isOccupied(tx, tz, 0.9 * 0.9)) continue;

    const species: TreeInstance['species'] =
      lc.r >= 200 || elevM > 1100 ? 'conifer' : lc.r >= 120 ? (rng() < 0.65 ? 'conifer' : 'deciduous') : 'deciduous';
    const coniferPalette = [0x1c4532, 0x1f4e37, 0x24563d, 0x173c2b];
    const decidPalette = [0x4c5d36, 0x5c683a, 0x6a5b3c, 0x445432];
    const palette = species === 'conifer' ? coniferPalette : decidPalette;

    trees.push({
      x: tx,
      y: groundHeightAt(dem, tx, tz),
      z: tz,
      scale: 0.78 + rng() * 0.62,
      yaw: rng() * Math.PI * 2,
      species,
      tintHex: palette[Math.floor(rng() * palette.length)],
    });
  }

  // 4. Romanian Road Signage, Railway Crossings, Delineators, V6 Roadworks & Upwind Snow Fences
  const details = bucket?.roadDetails || [];
  for (let i = 0; i < details.length; i++) {
    const d = details[i];
    if (d.x < bounds.minX || d.x > bounds.maxX || d.z < bounds.minZ || d.z > bounds.maxZ) continue;
    const near = nearestRoadSegment(d.x, d.z, refRoads);
    const yaw = near ? near.yaw : rng() * Math.PI * 2;
    const y = groundHeightAt(dem, d.x, d.z);
    if (d.kind === 'traffic_signals') {
      props.push({ x: d.x, y, z: d.z, yaw, kind: 'traffic_signals', phase: rng() * 10 });
    } else if (d.kind === 'stop') {
      props.push({ x: d.x, y, z: d.z, yaw, kind: 'stop', phase: 0 });
    } else if (d.kind === 'police') {
      props.push({ x: d.x, y, z: d.z, yaw, kind: 'police_patrol', phase: rng() * 6 });
    } else if (d.kind === 'level_crossing') {
      props.push({ x: d.x, y, z: d.z, yaw, kind: 'rail_crossbuck', phase: 0 });
      const nx = Math.cos(yaw);
      const nz = -Math.sin(yaw);
      props.push({ x: d.x + nx * 1.4, y: groundHeightAt(dem, d.x + nx * 1.4, d.z + nz * 1.4), z: d.z + nz * 1.4, yaw, kind: 'rail_50', phase: 0 });
      props.push({ x: d.x + nx * 3.0, y: groundHeightAt(dem, d.x + nx * 3.0, d.z + nz * 3.0), z: d.z + nz * 3.0, yaw, kind: 'rail_100', phase: 0 });
      props.push({ x: d.x + nx * 4.8, y: groundHeightAt(dem, d.x + nx * 4.8, d.z + nz * 4.8), z: d.z + nz * 4.8, yaw, kind: 'rail_150', phase: 0 });
    } else if (d.kind === 'traffic_sign' || d.kind === 'speed_camera') {
      const spd = d.maxspeed || 50;
      props.push({
        x: d.x,
        y,
        z: d.z,
        yaw,
        kind: spd <= 35 ? 'speed_30' : spd >= 85 ? 'speed_90' : 'speed_50',
        phase: 0,
      });
    }
  }

  for (let i = 0; i < Math.min(8, roadsInChunk.length); i++) {
    const road = roadsInChunk[i];
    const pts = road.ptsXZ;
    if (pts.length < 4) continue;

    for (let seg = 0; seg < pts.length - 2; seg += 2) {
      const mx = (pts[seg] + pts[seg + 2]) * 0.5;
      const mz = (pts[seg + 1] + pts[seg + 3]) * 0.5;
      if (mx < bounds.minX || mx > bounds.maxX || mz < bounds.minZ || mz > bounds.maxZ) continue;
      const dx = pts[seg + 2] - pts[seg];
      const dz = pts[seg + 3] - pts[seg + 1];
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1.0) continue;
      const yaw = Math.atan2(dx, dz);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const side = rng() < 0.5 ? 1 : -1;
      const offset = (road.kind === 'motorway' ? 1.15 : 0.72) * side;
      const sx = mx + rx * offset;
      const sz = mz + rz * offset;
      const sy = groundHeightAt(dem, sx, sz);
      const elevM = sy / ELEV_SCALE;

      if (road.kind === 'motorway' || road.kind === 'trunk' || road.kind === 'primary' || road.kind === 'secondary') {
        const steps = Math.min(6, Math.max(1, Math.floor(segLen / 4.0)));
        for (let sIdx = 0; sIdx < steps; sIdx++) {
          const t = (sIdx + 0.5) / steps;
          const px = pts[seg] + dx * t + rx * offset;
          const pz = pts[seg + 1] + dz * t + rz * offset;
          if (px >= bounds.minX && px <= bounds.maxX && pz >= bounds.minZ && pz <= bounds.maxZ) {
            props.push({ x: px, y: groundHeightAt(dem, px, pz), z: pz, yaw, kind: 'delineator', phase: 0 });
          }
        }
      }

      if (elevM > 680 && rng() < 0.35) {
        props.push({ x: sx, y: sy, z: sz, yaw, kind: rng() < 0.5 ? 'snow_chains' : 'curve_warn', phase: 0 });
      }

      if (rng() < 0.16) {
        for (let c = 0; c < 3; c++) {
          const cxPos = mx + (dx / segLen) * (c - 1) * 0.65 + rx * (offset * 0.6);
          const czPos = mz + (dz / segLen) * (c - 1) * 0.65 + rz * (offset * 0.6);
          props.push({ x: cxPos, y: groundHeightAt(dem, cxPos, czPos), z: czPos, yaw, kind: 'cone_v6', phase: c });
        }
        props.push({ x: sx, y: sy, z: sz, yaw, kind: 'roadwork_lamp', phase: rng() * 6 });
      } else if (rng() < 0.22) {
        props.push({ x: mx, y: groundHeightAt(dem, mx, mz), z: mz, yaw, kind: 'road_patch', phase: rng() });
      }

      const lc = sampleLandcoverAtXZ(landcover, sx + rx * 2.5 * side, sz + rz * 2.5 * side);
      if ((elevM > 780 || (lc.r === 0 && lc.g <= 100)) && rng() < 0.25) {
        const fx = mx + rx * (2.2 * side);
        const fz = mz + rz * (2.2 * side);
        props.push({ x: fx, y: groundHeightAt(dem, fx, fz), z: fz, yaw, kind: 'snow_fence', phase: 0 });
      }
    }
  }

  // 5. Carpathian Bears & Deer
  const chunkElevM = groundHeightAt(dem, bounds.centerX, bounds.centerZ) / ELEV_SCALE;
  if (trees.length > 8 && rng() < 0.55) {
    const tSample = trees[Math.floor(rng() * trees.length)];
    wildlife.push({
      x: tSample.x + (rng() - 0.5) * 1.8,
      y: groundHeightAt(dem, tSample.x, tSample.z),
      z: tSample.z + (rng() - 0.5) * 1.8,
      yaw: rng() * Math.PI * 2,
      kind: chunkElevM > 720 && rng() < 0.55 ? 'bear' : 'deer',
      scale: 0.9 + rng() * 0.25,
    });
  }

  // Guaranteed welcoming Starchiojd cluster around the tuxedo cat
  const starchiojd = DEFAULT_TOWN_META['Starchiojd'];
  const stXZ = latLonToWorldXZ(starchiojd.lat, starchiojd.lon);
  if (stXZ.x >= bounds.minX && stXZ.x <= bounds.maxX && stXZ.z >= bounds.minZ && stXZ.z <= bounds.maxZ) {
    if (!props.some((p) => p.kind === 'speed_50')) {
      props.push({
        x: stXZ.x + 1.4,
        y: groundHeightAt(dem, stXZ.x + 1.4, stXZ.z + 0.8),
        z: stXZ.z + 0.8,
        yaw: 0.35,
        kind: 'speed_50',
        phase: 0,
      });
    }
    if (!props.some((p) => p.kind === 'snow_chains')) {
      props.push({
        x: stXZ.x - 2.2,
        y: groundHeightAt(dem, stXZ.x - 2.2, stXZ.z + 1.5),
        z: stXZ.z + 1.5,
        yaw: -0.4,
        kind: 'snow_chains',
        phase: 0,
      });
    }
    if (pedestrians.length < 4) {
      pedestrians.push({
        ax: stXZ.x - 1.2,
        az: stXZ.z + 0.9,
        bx: stXZ.x + 3.2,
        bz: stXZ.z + 1.2,
        speed: 0.16,
        phase: 1.2,
        coatColorHex: 0xdc2626,
      });
    }
  }

  void WORLD_WIDTH;
  void WORLD_DEPTH;

  return {
    key: `${gen}:${chunkId}`,
    gen,
    cx,
    cz,
    houses,
    trees,
    props,
    wires,
    pedestrians,
    wildlife,
  };
}

// =========================================================================
// IndexedDB Persistence Layer (with LRU Memory Cache + Node Safe Guard)
// =========================================================================

const memoryCache = new Map<string, ChunkDetailBundle>();
const MAX_MEMORY_CHUNKS = 180;
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDetailsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (db.objectStoreNames.contains(STORE_CHUNKS)) {
          db.deleteObjectStore(STORE_CHUNKS);
        }
        db.createObjectStore(STORE_CHUNKS, { keyPath: 'key' });
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function setMemoryLru(key: string, bundle: ChunkDetailBundle): void {
  if (memoryCache.has(key)) memoryCache.delete(key);
  memoryCache.set(key, bundle);
  if (memoryCache.size > MAX_MEMORY_CHUNKS) {
    const oldest = memoryCache.keys().next().value;
    if (oldest !== undefined) memoryCache.delete(oldest);
  }
}

export async function getActiveDetailGen(): Promise<number> {
  const db = await openDetailsDb();
  if (!db) return 1;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('activeGen');
      req.onsuccess = () => resolve(typeof req.result?.value === 'number' ? req.result.value : 1);
      req.onerror = () => resolve(1);
    } catch {
      resolve(1);
    }
  });
}

export async function saveActiveDetailGen(gen: number): Promise<void> {
  const db = await openDetailsDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ id: 'activeGen', value: gen, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getOrGenerateChunkDetails(params: {
  gen: number;
  cx: number;
  cz: number;
  bucket?: ChunkGeoBucket;
  majorRoads?: RoadPolylineFeature[];
  dem: DemBuffer;
  landcover: LandcoverBuffer;
}): Promise<ChunkDetailBundle> {
  const key = `${params.gen}:${params.cx}_${params.cz}`;
  const mem = memoryCache.get(key);
  if (mem) return mem;

  const db = await openDetailsDb();
  if (db) {
    const cached = await new Promise<ChunkDetailBundle | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_CHUNKS, 'readonly');
        const req = tx.objectStore(STORE_CHUNKS).get(key);
        req.onsuccess = () => resolve((req.result as ChunkDetailBundle) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (cached && Array.isArray(cached.wires) && Array.isArray(cached.pedestrians)) {
      setMemoryLru(key, cached);
      return cached;
    }
  }

  const generated = generateChunkDetailsDeterministic(params);
  setMemoryLru(key, generated);

  if (db) {
    try {
      const tx = db.transaction(STORE_CHUNKS, 'readwrite');
      tx.objectStore(STORE_CHUNKS).put(generated);
    } catch {}
  }
  return generated;
}

export async function clearWorldDetailCache(): Promise<void> {
  memoryCache.clear();
  const db = await openDetailsDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_CHUNKS, STORE_META], 'readwrite');
      tx.objectStore(STORE_CHUNKS).clear();
      tx.objectStore(STORE_META).put({ id: 'activeGen', value: 1, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
