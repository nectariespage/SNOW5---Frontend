import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TOWN_META } from '../data/towns';
import { buildSyntheticHighResDem, latLonToWorldXZ, worldXZToChunk } from '../scene/metricTerrain';
import { buildOfflinePreviewGrid } from '../utils/previewGenerator';
import {
  generateChunkDetailsDeterministic,
  getOrGenerateChunkDetails,
  hashSeed,
  mulberry32,
} from './worldDetailCache';

test('mulberry32 and hashSeed produce identical deterministic streams for the same gen+chunkId', () => {
  const s1 = hashSeed(1, '19_10');
  const s2 = hashSeed(1, '19_10');
  const s3 = hashSeed(2, '19_10');
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);

  const rA = mulberry32(s1);
  const rB = mulberry32(s2);
  for (let i = 0; i < 8; i++) {
    assert.equal(rA(), rB());
  }
});

test('generateChunkDetailsDeterministic generates distinct deterministic props across Detail Gen #1 vs #2', async () => {
  const grid = buildOfflinePreviewGrid('2026-01-15T12:00:00Z');
  const dem = buildSyntheticHighResDem(grid, 120, 100);
  const lcData = new Uint8ClampedArray(60 * 50 * 4);
  for (let i = 0; i < 60 * 50; i++) {
    lcData[i * 4] = 175; // mixed forest
    lcData[i * 4 + 1] = 90;
    lcData[i * 4 + 3] = 255;
  }
  const landcover = { width: 60, height: 50, data: lcData };

  const st = DEFAULT_TOWN_META['Starchiojd'];
  const { x, z } = latLonToWorldXZ(st.lat, st.lon);
  const { cx, cz } = worldXZToChunk(x, z);

  const gen1A = generateChunkDetailsDeterministic({
    gen: 1,
    cx,
    cz,
    dem,
    landcover,
    bucket: {
      roadsMajor: [],
      roadsLocal: [
        {
          id: 'st-main',
          kind: 'residential',
          surface: 'asphalt',
          lanes: 2,
          maxspeed: 50,
          oneway: false,
          bridge: false,
          tunnel: false,
          ptsXZ: new Float32Array([x - 20, z, x + 20, z]),
        },
      ],
      railways: [],
      roadDetails: [{ x: x + 2, z: z + 1, kind: 'traffic_signals' }],
      water: [],
      pois: [{ x: x - 3, z: z - 2, kind: 'church', name: 'Biserica Starchiojd' }],
      buildings: [
        { x: x + 1, z: z + 2, kind: 0 },
        { x: x - 3, z: z - 2, kind: 1 },
      ],
    },
  });

  const gen1B = await getOrGenerateChunkDetails({
    gen: 1,
    cx,
    cz,
    dem,
    landcover,
  });

  const gen2 = generateChunkDetailsDeterministic({
    gen: 2,
    cx,
    cz,
    dem,
    landcover,
    bucket: {
      roadsMajor: [],
      roadsLocal: [
        {
          id: 'st-main',
          kind: 'residential',
          surface: 'asphalt',
          lanes: 2,
          maxspeed: 50,
          oneway: false,
          bridge: false,
          tunnel: false,
          ptsXZ: new Float32Array([x - 20, z, x + 20, z]),
        },
      ],
      railways: [],
      roadDetails: [{ x: x + 2, z: z + 1, kind: 'traffic_signals' }],
      water: [],
      pois: [{ x: x - 3, z: z - 2, kind: 'church', name: 'Biserica Starchiojd' }],
      buildings: [
        { x: x + 1, z: z + 2, kind: 0 },
        { x: x - 3, z: z - 2, kind: 1 },
      ],
    },
  });

  assert.ok(gen1A.houses.length >= 2, 'Expected village houses & church');
  assert.ok(gen1A.houses.some((h) => h.isChurch), 'Expected church structure');
  assert.ok(gen1A.trees.length > 0, 'Expected landcover-filtered forest trees');
  assert.ok(gen1A.props.some((p) => p.kind === 'traffic_signals'), 'Expected Semafor prop');
  assert.ok(gen1A.props.some((p) => p.kind === 'snow_chains'), 'Expected Starchiojd snow chains sign');
  assert.ok(gen1A.props.some((p) => p.kind === 'streetlamp'), 'Expected roadside streetlamps');
  assert.ok(gen1A.props.some((p) => p.kind === 'utility_pole'), 'Expected roadside utility poles');
  assert.ok(gen1A.wires.length > 0, 'Expected overhead wire spans between poles');
  assert.ok(gen1A.pedestrians.length > 0, 'Expected animated winter pedestrians');
  assert.notDeepEqual(gen1A.trees[0]?.x, gen2.trees[0]?.x, 'Expected Detail Gen #2 to shift deterministic tree placement');
  assert.ok(gen1B.key === `1:${cx}_${cz}`);

  // Urban core (Brasov) should generate 4-8 story apartment blocuri
  const bv = DEFAULT_TOWN_META['Brasov'];
  const bvXZ = latLonToWorldXZ(bv.lat, bv.lon);
  const bvChunk = worldXZToChunk(bvXZ.x, bvXZ.z);
  const bvGen = generateChunkDetailsDeterministic({
    gen: 1,
    cx: bvChunk.cx,
    cz: bvChunk.cz,
    dem,
    landcover,
    bucket: {
      roadsMajor: [
        {
          id: 'bv-dn1',
          kind: 'primary',
          surface: 'asphalt',
          lanes: 4,
          maxspeed: 50,
          oneway: false,
          bridge: false,
          tunnel: false,
          ptsXZ: new Float32Array([bvXZ.x - 40, bvXZ.z, bvXZ.x + 40, bvXZ.z]),
        },
      ],
      roadsLocal: [],
      railways: [],
      roadDetails: [],
      water: [],
      pois: [],
      buildings: [],
    },
  });
  assert.ok(bvGen.houses.some((h) => h.buildingType === 'bloc' && h.floors >= 4 && h.floors <= 8), 'Expected Brasov 4-8 floor blocuri');
});
