import { DEM_BBOX } from '../data/towns';
import type { SpatialGridData } from '../types/weather';

export const WORLD_WIDTH = 120;
export const WORLD_DEPTH = 100;
export const ELEV_SCALE = 0.0082;

export function latLonToWorldXZ(
  lat: number,
  lon: number,
  bbox: { latMin: number; latMax: number; lonMin: number; lonMax: number } = DEM_BBOX
): { x: number; z: number } {
  const u = (lon - bbox.lonMin) / (bbox.lonMax - bbox.lonMin);
  const v = (bbox.latMax - lat) / (bbox.latMax - bbox.latMin);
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

export function worldXZToGridRC(x: number, z: number, H: number, W: number): { r: number; c: number } {
  const u = Math.max(0, Math.min(1, x / WORLD_WIDTH + 0.5));
  const v = Math.max(0, Math.min(1, z / WORLD_DEPTH + 0.5));
  return {
    r: v * (H - 1),
    c: u * (W - 1),
  };
}

function cubicHermite(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
  const b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
  const c = -0.5 * p0 + 0.5 * p2;
  const d = p1;
  return ((a * t + b) * t + c) * t + d;
}

export function sampleBicubicElev(elevGrid: number[][], rFloat: number, cFloat: number, H: number, W: number): number {
  const r1 = Math.max(0, Math.min(H - 1, Math.floor(rFloat)));
  const c1 = Math.max(0, Math.min(W - 1, Math.floor(cFloat)));
  const ty = Math.max(0, Math.min(1, rFloat - r1));
  const tx = Math.max(0, Math.min(1, cFloat - c1));

  const clampR = (r: number) => Math.max(0, Math.min(H - 1, r));
  const clampC = (c: number) => Math.max(0, Math.min(W - 1, c));

  let rowVals0 = 0;
  let rowVals1 = 0;
  let rowVals2 = 0;
  let rowVals3 = 0;

  for (let dr = -1; dr <= 2; dr++) {
    const rr = clampR(r1 + dr);
    const row = elevGrid[rr];
    const v = cubicHermite(
      Number(row[clampC(c1 - 1)]),
      Number(row[clampC(c1)]),
      Number(row[clampC(c1 + 1)]),
      Number(row[clampC(c1 + 2)]),
      tx
    );
    if (dr === -1) rowVals0 = v;
    else if (dr === 0) rowVals1 = v;
    else if (dr === 1) rowVals2 = v;
    else rowVals3 = v;
  }

  return Math.max(80, cubicHermite(rowVals0, rowVals1, rowVals2, rowVals3, ty));
}

export function microRidgeNoise(x: number, z: number, elevM: number): number {
  if (elevM < 420) return 0;
  const highFactor = Math.min(1, Math.max(0, (elevM - 420) / 1400));
  const r1 = Math.sin(x * 1.37 + z * 0.91) * Math.cos(x * 0.63 - z * 1.44);
  const r2 = Math.sin(x * 3.1 - z * 2.7) * 0.4;
  return (r1 * 28 + r2 * 14) * highFactor;
}

export function groundElevMetersAt(grid: SpatialGridData, x: number, z: number): number {
  const { r, c } = worldXZToGridRC(x, z, grid.H, grid.W);
  const base = sampleBicubicElev(grid.elev_m, r, c, grid.H, grid.W);
  return base + microRidgeNoise(x, z, base);
}

export function groundHeightAt(grid: SpatialGridData, x: number, z: number): number {
  return groundElevMetersAt(grid, x, z) * ELEV_SCALE;
}

export function sampleScalarField(
  field: number[][] | Float32Array | undefined,
  rFloat: number,
  cFloat: number,
  H: number,
  W: number
): number {
  if (!field) return 0;
  const r0 = Math.max(0, Math.min(H - 1, Math.floor(rFloat)));
  const c0 = Math.max(0, Math.min(W - 1, Math.floor(cFloat)));
  const r1 = Math.min(H - 1, r0 + 1);
  const c1 = Math.min(W - 1, c0 + 1);
  const ty = Math.max(0, Math.min(1, rFloat - r0));
  const tx = Math.max(0, Math.min(1, cFloat - c0));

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

export function computeTerrainSlope(grid: SpatialGridData, x: number, z: number): number {
  const eps = 0.6;
  const hL = groundHeightAt(grid, x - eps, z);
  const hR = groundHeightAt(grid, x + eps, z);
  const hD = groundHeightAt(grid, x, z - eps);
  const hU = groundHeightAt(grid, x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  return Math.sqrt(dx * dx + dz * dz);
}
