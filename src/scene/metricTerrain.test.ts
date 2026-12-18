import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TOWN_META, DEM_BBOX } from '../data/towns';
import { buildOfflinePreviewGrid } from '../utils/previewGenerator';
import {
  DETAIL_CHUNKS_X,
  DETAIL_CHUNKS_Z,
  ELEV_SCALE,
  HALF_WORLD_D,
  HALF_WORLD_W,
  WORLD_DEPTH,
  WORLD_WIDTH,
  buildSyntheticHighResDem,
  clampWorldXZToBounds,
  computeProgressivePolarAngle,
  computeWeightedZoomFactor,
  decodeDemRgbPixels,
  decodeDemU16Buffer,
  groundHeightAt,
  latLonToWorldXZ,
  sampleScalarField,
  worldXZToChunk,
  worldXZToLatLon,
} from './metricTerrain';

test('latLonToWorldXZ and worldXZToLatLon round-trip inside unified metric scale (1 unit = 10 m)', () => {
  assert.ok(WORLD_WIDTH > 9000 && WORLD_WIDTH < 9600, `Expected ~9308 units, got ${WORLD_WIDTH}`);
  assert.ok(WORLD_DEPTH > 10800 && WORLD_DEPTH < 11200, `Expected ~11002 units, got ${WORLD_DEPTH}`);
  assert.equal(ELEV_SCALE, 0.22);

  const m = DEFAULT_TOWN_META['Starchiojd'];
  const { x, z } = latLonToWorldXZ(m.lat, m.lon, DEM_BBOX);
  const back = worldXZToLatLon(x, z, DEM_BBOX);
  assert.ok(Math.abs(back.lat - m.lat) < 1e-6);
  assert.ok(Math.abs(back.lon - m.lon) < 1e-6);

  const clamped = clampWorldXZToBounds(99999, -99999, 5);
  assert.ok(clamped.x <= HALF_WORLD_W - 5 && clamped.z >= -HALF_WORLD_D + 5);

  const chunk = worldXZToChunk(x, z);
  assert.ok(chunk.cx >= 0 && chunk.cx < DETAIL_CHUNKS_X);
  assert.ok(chunk.cz >= 0 && chunk.cz < DETAIL_CHUNKS_Z);
});

test('decodeDemU16Buffer and decodeDemRgbPixels preserve exact elevation decode formulas', () => {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setUint16(0, 30040, true);
  view.setUint16(2, 6770, true);
  const decodedU16 = decodeDemU16Buffer(buf);
  assert.ok(Math.abs(decodedU16[0] - 2504.0) < 1e-3);
  assert.ok(Math.abs(decodedU16[1] - 177.0) < 1e-3);

  const rgba = new Uint8ClampedArray([1, 232, 112, 255]);
  const decodedRgb = decodeDemRgbPixels(rgba, 1);
  assert.ok(Math.abs(decodedRgb[0] - 2504.0) < 1e-3);
});

test('buildSyntheticHighResDem and groundHeightAt rank Vf. Omu well above Ploiesti and sample scalar fields', () => {
  const grid = buildOfflinePreviewGrid('2026-01-15T12:00:00Z');
  const dem = buildSyntheticHighResDem(grid, 180, 150);

  const omu = DEFAULT_TOWN_META['Vf. Omu'];
  const pl = DEFAULT_TOWN_META['Ploiesti'];
  const omuXZ = latLonToWorldXZ(omu.lat, omu.lon);
  const plXZ = latLonToWorldXZ(pl.lat, pl.lon);

  const yOmu = groundHeightAt(dem, omuXZ.x, omuXZ.z);
  const yPl = groundHeightAt(dem, plXZ.x, plXZ.z);
  assert.ok(yOmu > yPl + 350, `Expected Vf. Omu metric height (${yOmu}) dramatically above Ploiesti (${yPl})`);

  const pack = sampleScalarField(grid.snowpack_cm, omuXZ.x, omuXZ.z, grid.H, grid.W);
  assert.ok(pack >= 0);
});

test('progressive camera polar angle & weighted zoom factor scale across macro/close ranges', () => {
  const polarClose = computeProgressivePolarAngle(12);
  const polarMacro = computeProgressivePolarAngle(5500);
  assert.ok(polarClose > polarMacro, 'Close zoom should tilt closer to scenic oblique angle than macro overview');

  const zoomOutMacro = computeWeightedZoomFactor(120, 6000);
  const zoomInMacro = computeWeightedZoomFactor(-120, 6000);
  const zoomInStreet = computeWeightedZoomFactor(-120, 20);
  assert.ok(zoomOutMacro > 1.0 && zoomInMacro < 1.0);
  assert.ok(zoomInMacro < zoomInStreet, 'High altitude zoom should travel faster per notch than street zoom');
});
