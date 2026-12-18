import { DEM_BBOX } from '../data/towns';
import type { SpatialGridData } from '../types/weather';

/**
 * Unified Metric Scale:
 *   1 world unit = 10 meters  (0.1 world units = 1 meter)
 *   1 km = 100 world units
 * Domain: lat 44.855..45.845 (~110.02 km), lon 25.155..26.345 (~93.08 km at 45.35°N)
 */
export const METERS_TO_WORLD = 0.1;
export const ELEV_SCALE = 0.22; // 2.2x calibrated alpine exaggeration so Bucegi/Ciucas/Postavaru tower over Prahova plains

const CENTER_LAT_RAD = ((DEM_BBOX.latMin + DEM_BBOX.latMax) * 0.5 * Math.PI) / 180;
export const DOMAIN_WIDTH_M = (DEM_BBOX.lonMax - DEM_BBOX.lonMin) * 111320 * Math.cos(CENTER_LAT_RAD);
export const DOMAIN_DEPTH_M = (DEM_BBOX.latMax - DEM_BBOX.latMin) * 111132.92;

export const WORLD_WIDTH = DOMAIN_WIDTH_M * METERS_TO_WORLD; // ~9308.4 units
export const WORLD_DEPTH = DOMAIN_DEPTH_M * METERS_TO_WORLD; // ~11002.2 units
export const HALF_WORLD_W = WORLD_WIDTH * 0.5;
export const HALF_WORLD_D = WORLD_DEPTH * 0.5;

export const TERRAIN_TILES_X = 12;
export const TERRAIN_TILES_Z = 10;

export const DETAIL_CHUNKS_X = 24;
export const DETAIL_CHUNKS_Z = 20;

export interface DemBuffer {
  width: number;
  height: number;
  elevMeters: Float32Array;
  source: 'real_u16' | 'real_rgb' | 'synthetic';
}

export function clampLatLonToBbox(
  lat: number,
  lon: number,
  bbox: { latMin: number; latMax: number; lonMin: number; lonMax: number } = DEM_BBOX
): { lat: number; lon: number } {
  return {
    lat: Math.max(bbox.latMin, Math.min(bbox.latMax, lat)),
    lon: Math.max(bbox.lonMin, Math.min(bbox.lonMax, lon)),
  };
}

export function clampWorldXZToBounds(x: number, z: number, margin = 0): { x: number; z: number } {
  const maxW = Math.max(1, HALF_WORLD_W - margin);
  const maxD = Math.max(1, HALF_WORLD_D - margin);
  return {
    x: Math.max(-maxW, Math.min(maxW, x)),
    z: Math.max(-maxD, Math.min(maxD, z)),
  };
}

export function latLonToWorldXZ(
  lat: number,
  lon: number,
  bbox: { latMin: number; latMax: number; lonMin: number; lonMax: number } = DEM_BBOX,
  clampToDomain = true
): { x: number; z: number } {
  const uRaw = (lon - bbox.lonMin) / (bbox.lonMax - bbox.lonMin);
  const vRaw = (bbox.latMax - lat) / (bbox.latMax - bbox.latMin);
  const u = clampToDomain ? Math.max(0, Math.min(1, uRaw)) : uRaw;
  const v = clampToDomain ? Math.max(0, Math.min(1, vRaw)) : vRaw;
  return {
    x: (u - 0.5) * WORLD_WIDTH,
    z: (v - 0.5) * WORLD_DEPTH,
  };
}

export function worldXZToLatLon(
  x: number,
  z: number,
  bbox: { latMin: number; latMax: number; lonMin: number; lonMax: number } = DEM_BBOX
): { lat: number; lon: number } {
  const u = x / WORLD_WIDTH + 0.5;
  const v = z / WORLD_DEPTH + 0.5;
  return {
    lon: bbox.lonMin + u * (bbox.lonMax - bbox.lonMin),
    lat: bbox.latMax - v * (bbox.latMax - bbox.latMin),
  };
}

export function worldXZToUV(x: number, z: number): { u: number; v: number } {
  return {
    u: Math.max(0, Math.min(1, x / WORLD_WIDTH + 0.5)),
    v: Math.max(0, Math.min(1, z / WORLD_DEPTH + 0.5)),
  };
}

export function uvToWorldXZ(u: number, v: number): { x: number; z: number } {
  return {
    x: (u - 0.5) * WORLD_WIDTH,
    z: (v - 0.5) * WORLD_DEPTH,
  };
}

export function worldXZToChunk(x: number, z: number, chunksX = DETAIL_CHUNKS_X, chunksZ = DETAIL_CHUNKS_Z): { cx: number; cz: number; id: string } {
  const { u, v } = worldXZToUV(x, z);
  const cx = Math.max(0, Math.min(chunksX - 1, Math.floor(u * chunksX)));
  const cz = Math.max(0, Math.min(chunksZ - 1, Math.floor(v * chunksZ)));
  return { cx, cz, id: `${cx}_${cz}` };
}

export function chunkBoundsXZ(
  cx: number,
  cz: number,
  chunksX = DETAIL_CHUNKS_X,
  chunksZ = DETAIL_CHUNKS_Z
): { minX: number; maxX: number; minZ: number; maxZ: number; centerX: number; centerZ: number } {
  const u0 = cx / chunksX;
  const u1 = (cx + 1) / chunksX;
  const v0 = cz / chunksZ;
  const v1 = (cz + 1) / chunksZ;
  const minX = (u0 - 0.5) * WORLD_WIDTH;
  const maxX = (u1 - 0.5) * WORLD_WIDTH;
  const minZ = (v0 - 0.5) * WORLD_DEPTH;
  const maxZ = (v1 - 0.5) * WORLD_DEPTH;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: (minX + maxX) * 0.5,
    centerZ: (minZ + maxZ) * 0.5,
  };
}

export function decodeDemU16Buffer(buffer: ArrayBuffer, expectedLen?: number): Float32Array {
  const view = new DataView(buffer);
  const len = expectedLen ?? Math.floor(buffer.byteLength / 2);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const raw = view.getUint16(i * 2, true);
    out[i] = raw * 0.1 - 500.0;
  }
  return out;
}

export function decodeDemRgbPixels(rgba: Uint8ClampedArray, pixelCount: number): Float32Array {
  const out = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    out[i] = -10000.0 + (r * 65536 + g * 256 + b) * 0.1;
  }
  return out;
}

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

/**
 * Multi-octave ridged FBM micro-relief in meters so high peaks, ravines, and river hills
 * preserve natural rugged crags without low-poly triangle creases.
 */
export function ridgedFbmMeters(x: number, z: number, baseElevM: number): number {
  if (baseElevM < 260) return 0;
  const alpineFactor = Math.min(1, Math.max(0, (baseElevM - 260) / 1450));
  let sum = 0;
  let amp = 1.0;
  let freq = 0.0095;
  for (let o = 0; o < 4; o++) {
    const n = valueNoise2D(x * freq + o * 17.3, z * freq - o * 11.7);
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += ridge * ridge * amp;
    freq *= 2.18;
    amp *= 0.48;
  }
  return (sum - 0.55) * 44.0 * alpineFactor;
}

export function buildSyntheticHighResDem(grid: SpatialGridData, targetW = 360, targetH = 300): DemBuffer {
  const elevMeters = new Float32Array(targetW * targetH);
  const H = grid.H;
  const W = grid.W;
  const src = grid.elev_m;

  for (let iy = 0; iy < targetH; iy++) {
    const v = iy / (targetH - 1);
    const rFloat = v * (H - 1);
    const r0 = Math.floor(rFloat);
    const r1 = Math.min(H - 1, r0 + 1);
    const ty = rFloat - r0;
    const z = (v - 0.5) * WORLD_DEPTH;

    for (let ix = 0; ix < targetW; ix++) {
      const u = ix / (targetW - 1);
      const cFloat = u * (W - 1);
      const c0 = Math.floor(cFloat);
      const c1 = Math.min(W - 1, c0 + 1);
      const tx = cFloat - c0;
      const x = (u - 0.5) * WORLD_WIDTH;

      const e00 = src[r0]?.[c0] ?? 300;
      const e01 = src[r0]?.[c1] ?? 300;
      const e10 = src[r1]?.[c0] ?? 300;
      const e11 = src[r1]?.[c1] ?? 300;
      const base = (e00 * (1 - tx) + e01 * tx) * (1 - ty) + (e10 * (1 - tx) + e11 * tx) * ty;
      elevMeters[iy * targetW + ix] = Math.max(70, base + ridgedFbmMeters(x, z, base));
    }
  }

  return { width: targetW, height: targetH, elevMeters, source: 'synthetic' };
}

export function sampleDemElevMeters(dem: DemBuffer, x: number, z: number): number {
  const { u, v } = worldXZToUV(x, z);
  const fx = u * (dem.width - 1);
  const fy = v * (dem.height - 1);
  const x0 = Math.max(0, Math.min(dem.width - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(dem.height - 1, Math.floor(fy)));
  const x1 = Math.min(dem.width - 1, x0 + 1);
  const y1 = Math.min(dem.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const w = dem.width;
  const e00 = dem.elevMeters[y0 * w + x0];
  const e01 = dem.elevMeters[y0 * w + x1];
  const e10 = dem.elevMeters[y1 * w + x0];
  const e11 = dem.elevMeters[y1 * w + x1];
  return (e00 * (1 - tx) + e01 * tx) * (1 - ty) + (e10 * (1 - tx) + e11 * tx) * ty;
}

export function groundHeightAt(dem: DemBuffer, x: number, z: number): number {
  return sampleDemElevMeters(dem, x, z) * ELEV_SCALE;
}

export function sampleScalarField(
  field: number[][] | Float32Array | undefined,
  x: number,
  z: number,
  H: number,
  W: number
): number {
  if (!field) return 0;
  const { u, v } = worldXZToUV(x, z);
  const rFloat = v * (H - 1);
  const cFloat = u * (W - 1);
  const r0 = Math.max(0, Math.min(H - 1, Math.floor(rFloat)));
  const c0 = Math.max(0, Math.min(W - 1, Math.floor(cFloat)));
  const r1 = Math.min(H - 1, r0 + 1);
  const c1 = Math.min(W - 1, c0 + 1);
  const ty = rFloat - r0;
  const tx = cFloat - c0;

  const readAt = (rr: number, cc: number) => {
    if (Array.isArray(field)) return Number(field[rr]?.[cc] ?? 0);
    return Number(field[rr * W + cc] ?? 0);
  };

  const v00 = readAt(r0, c0);
  const v01 = readAt(r0, c1);
  const v10 = readAt(r1, c0);
  const v11 = readAt(r1, c1);
  return (v00 * (1 - tx) + v01 * tx) * (1 - ty) + (v10 * (1 - tx) + v11 * tx) * ty;
}

export function computeTerrainSlope(dem: DemBuffer, x: number, z: number): number {
  const eps = 2.5; // 25 m finite diff
  const hL = groundHeightAt(dem, x - eps, z);
  const hR = groundHeightAt(dem, x + eps, z);
  const hD = groundHeightAt(dem, x, z - eps);
  const hU = groundHeightAt(dem, x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  return Math.sqrt(dx * dx + dz * dz);
}

/**
 * Progressive polar pitch curve from horizon (radians from vertical Y-axis):
 *  - High macro clearance (>= 2500 units = 25 km): ~34 deg from vertical (synoptic aerial tilt)
 *  - Mid regional clearance (~300 units = 3 km): ~55 deg from vertical
 *  - Close street/valley clearance (<= 15 units = 150 m): ~68 deg from vertical (scenic low-angle oblique)
 */
export function computeProgressivePolarAngle(distUnits: number): number {
  const clamped = Math.max(2.0, Math.min(11500, distUnits));
  const logT = (Math.log(clamped) - Math.log(2.0)) / (Math.log(11500) - Math.log(2.0));
  const minPolar = (52 * Math.PI) / 180; // close scenic oblique clear of steep canyon walls
  const maxPolar = (34 * Math.PI) / 180; // macro synoptic tilt
  return minPolar + (maxPolar - minPolar) * logT;
}

/**
 * Fast, altitude-weighted exponential zoom factor:
 * ~6-7 wheel notches transition from Carpathian overview (11200 units) down to street level (~20-30 units),
 * while low-altitude scrolling scales smoothly with ground distance.
 */
export function computeWeightedZoomFactor(wheelDeltaY: number, currentDist: number): number {
  const dir = Math.sign(wheelDeltaY);
  if (dir === 0) return 1;
  const mag = Math.max(0.65, Math.min(2.2, Math.abs(wheelDeltaY) / 100));
  const altRatio = Math.min(1, Math.max(0, (Math.log10(Math.max(4, currentDist)) - 0.6) / 3.5));
  const speedScale = 0.48 + 0.92 * altRatio;
  return dir > 0 ? 1 + speedScale * mag : 1 / (1 + speedScale * mag);
}
