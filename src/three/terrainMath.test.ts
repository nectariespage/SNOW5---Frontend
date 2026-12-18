import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TOWN_META, DEM_BBOX } from '../data/towns';
import { buildOfflinePreviewGrid } from '../utils/previewGenerator';
import {
  groundHeightAt,
  latLonToWorldXZ,
  sampleScalarField,
  worldXZToGridRC,
  worldXZToLatLon,
} from './terrainMath';

test('latLonToWorldXZ and worldXZToLatLon round-trip accurately inside Carpathian DEM domain', () => {
  const m = DEFAULT_TOWN_META['Starchiojd'];
  const { x, z } = latLonToWorldXZ(m.lat, m.lon, DEM_BBOX);
  const back = worldXZToLatLon(x, z, DEM_BBOX);
  assert.ok(Math.abs(back.lat - m.lat) < 1e-6);
  assert.ok(Math.abs(back.lon - m.lon) < 1e-6);
});

test('groundHeightAt samples smooth bicubic DEM heights preserving alpine vs lowland elevation ordering', () => {
  const grid = buildOfflinePreviewGrid('2026-01-15T12:00:00Z');
  const omu = DEFAULT_TOWN_META['Vf. Omu'];
  const ploiesti = DEFAULT_TOWN_META['Ploiesti'];
  const omuXZ = latLonToWorldXZ(omu.lat, omu.lon, DEM_BBOX);
  const plXZ = latLonToWorldXZ(ploiesti.lat, ploiesti.lon, DEM_BBOX);

  const yOmu = groundHeightAt(grid, omuXZ.x, omuXZ.z);
  const yPloiesti = groundHeightAt(grid, plXZ.x, plXZ.z);
  assert.ok(yOmu > yPloiesti + 5, `Expected Vf. Omu (${yOmu}) well above Ploiesti (${yPloiesti})`);

  const { r, c } = worldXZToGridRC(omuXZ.x, omuXZ.z, grid.H, grid.W);
  const pack = sampleScalarField(grid.snowpack_cm, r, c, grid.H, grid.W);
  assert.ok(pack >= 0);
});
