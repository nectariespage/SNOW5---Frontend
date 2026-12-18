#!/usr/bin/env node
/**
 * Snow5 Next-Gen Offline Map Asset Pipeline
 * Domain: Prahova & Brasov Carpathians (44.855-45.845 N, 25.155-26.345 E)
 *
 * Usage:
 *   node scripts/bake_osm_assets.mjs                # Live Overpass API fetch + synthetic fallback
 *   node scripts/bake_osm_assets.mjs --offline      # Deterministic synthetic fallback only
 */
import fs from 'fs';
import path from 'path';

const BBOX = { latMin: 44.855, latMax: 45.845, lonMin: 25.155, lonMax: 26.345 };
const OUT_PUBLIC_DIR = path.resolve(process.cwd(), 'public/map-data');
const OUT_SRC_FILE = path.resolve(process.cwd(), 'src/data/generatedMapData.ts');
const OFFLINE_ONLY = process.argv.includes('--offline');

const BASE_ROADS = [
  { name: 'DN1 / E60', kind: 'primary', shieldIdx: 3, pts: [[44.855,26.07],[44.956,25.987],[45.01,25.92],[45.05,25.86],[45.10,25.79],[45.144,25.733],[45.19,25.67],[45.251,25.635],[45.30,25.60],[45.350,25.551],[45.410,25.535],[45.445,25.555],[45.48,25.575],[45.505,25.575],[45.56,25.595],[45.62,25.605],[45.650,25.600],[45.697,25.445],[45.77,25.25]] },
  { name: 'A3', kind: 'motorway', shieldIdx: 1, pts: [[44.855,26.15],[44.92,26.08],[44.95,26.03]] },
  { name: 'DN1A', kind: 'primary', shieldIdx: 5, pts: [[44.956,25.987],[45.06,26.02],[45.147,26.031],[45.186,26.039],[45.223,26.013],[45.244,26.055],[45.319,25.999],[45.38,25.97],[45.461,25.938],[45.515,25.905],[45.555,25.81],[45.58,25.74],[45.618,25.688],[45.650,25.600]] },
  { name: 'DN73', kind: 'primary', shieldIdx: 3, pts: [[45.650,25.600],[45.62,25.53],[45.593,25.460],[45.55,25.41],[45.515,25.367],[45.464,25.336],[45.41,25.27]] },
  { name: 'DN73A', kind: 'secondary', shieldIdx: 2, pts: [[45.505,25.575],[45.53,25.51],[45.56,25.48],[45.593,25.460],[45.575,25.38],[45.561,25.317],[45.63,25.22]] },
  { name: 'DN1E', kind: 'secondary', shieldIdx: 1, pts: [[45.650,25.600],[45.60,25.57],[45.570,25.550],[45.58,25.50],[45.593,25.460]] },
  { name: 'DN10', kind: 'primary', shieldIdx: 2, pts: [[45.650,25.600],[45.70,25.74],[45.71,25.88],[45.673,26.034],[45.63,26.18],[45.56,26.32]] },
  { name: 'DN1B', kind: 'primary', shieldIdx: 2, pts: [[44.956,25.987],[44.98,26.10],[44.992,26.231],[45.03,26.345]] },
  { name: 'DN11', kind: 'secondary', shieldIdx: 1, pts: [[45.650,25.600],[45.74,25.72],[45.82,25.90]] },
  { name: 'DJ102', kind: 'secondary', shieldIdx: -1, pts: [[45.01,25.96],[45.083,25.925],[45.15,25.92],[45.233,25.939]] },
  { name: 'DJ102I', kind: 'secondary', shieldIdx: -1, pts: [[45.144,25.733],[45.22,25.73],[45.301,25.722],[45.38,25.74],[45.45,25.78],[45.56,25.76]] },
  { name: 'DJ102B', kind: 'secondary', shieldIdx: -1, pts: [[45.244,26.055],[45.29,26.12],[45.323,26.188],[45.35,26.28]] },
  { name: 'DJ713', kind: 'secondary', shieldIdx: -1, pts: [[45.31,25.54],[45.34,25.505],[45.389,25.438],[45.407,25.473]] },
];

const SETTLEMENT_CENTERS = [
  { name: 'Ploiesti', lat: 44.9560, lon: 25.9870, count: 44, spread: 0.036 },
  { name: 'Brasov', lat: 45.6500, lon: 25.6000, count: 42, spread: 0.034 },
  { name: 'Campina', lat: 45.1440, lon: 25.7330, count: 22, spread: 0.022 },
  { name: 'Sinaia Oras', lat: 45.3500, lon: 25.5514, count: 18, spread: 0.015 },
  { name: 'Busteni', lat: 45.4100, lon: 25.5350, count: 14, spread: 0.012 },
  { name: 'Predeal', lat: 45.5050, lon: 25.5750, count: 14, spread: 0.014 },
  { name: 'Azuga', lat: 45.4450, lon: 25.5550, count: 12, spread: 0.011 },
  { name: 'Comarnic', lat: 45.2511, lon: 25.6353, count: 14, spread: 0.016 },
  { name: 'Breaza', lat: 45.1872, lon: 25.6622, count: 14, spread: 0.015 },
  { name: 'Valenii de Munte', lat: 45.1856, lon: 26.0394, count: 16, spread: 0.016 },
  { name: 'Starchiojd', lat: 45.3225, lon: 26.1881, count: 14, spread: 0.014 },
  { name: 'Slanic', lat: 45.2333, lon: 25.9392, count: 12, spread: 0.013 },
  { name: 'Rasnov', lat: 45.5931, lon: 25.4603, count: 16, spread: 0.016 },
  { name: 'Zarnesti', lat: 45.5611, lon: 25.3167, count: 16, spread: 0.018 },
  { name: 'Codlea', lat: 45.6975, lon: 25.4447, count: 16, spread: 0.017 },
  { name: 'Sacele', lat: 45.6175, lon: 25.6878, count: 18, spread: 0.018 },
  { name: 'Bran', lat: 45.5150, lon: 25.3672, count: 12, spread: 0.015 },
  { name: 'Moieciu', lat: 45.4639, lon: 25.3361, count: 10, spread: 0.014 },
  { name: 'Intorsura Buzaului', lat: 45.6728, lon: 26.0342, count: 14, spread: 0.016 },
  { name: 'Maneciu', lat: 45.3186, lon: 25.9989, count: 12, spread: 0.014 },
  { name: 'Valea Doftanei', lat: 45.3014, lon: 25.7219, count: 12, spread: 0.015 },
  { name: 'Urlati', lat: 44.9917, lon: 26.2306, count: 14, spread: 0.016 },
  { name: 'Baicoi', lat: 45.0439, lon: 25.8658, count: 14, spread: 0.015 },
];

const LANDMARKS = [
  { id: 'omu', name: 'Cabana & Station Vf. Omu', nameRo: 'Cabana & Stația Meteo Vf. Omu', town: 'Vf. Omu', lat: 45.4460, lon: 25.4570, elev_m: 2504, kind: 'station', noteEn: 'Highest permanently staffed weather station in Romania (2,504 m), recording sub-zero temperatures even in midsummer.', noteRo: 'Cea mai înaltă stație meteorologică permanentă din România (2.504 m), cu îngheț chiar și în miezul verii.' },
  { id: 'babele', name: 'Babele, Sphinx & Heroes Cross', nameRo: 'Babele, Sfinxul & Crucea Caraiman', town: 'Babele', lat: 45.4069, lon: 25.4728, elev_m: 2292, kind: 'monument', noteEn: 'Wind-sculpted Bucegi plateau conglomerates overlooking the steep Caraiman precipice above Bușteni.', noteRo: 'Formațiuni megalitice modelate de viscole pe platoul Bucegi, deasupra abruptului Caraiman.' },
  { id: 'peles', name: 'Peleș Castle & Cota 2000 Gondola', nameRo: 'Castelul Peleș & Telegondola Cota 2000', town: 'Sinaia Oras', lat: 45.3600, lon: 25.5426, elev_m: 960, kind: 'castle', noteEn: 'Neo-Renaissance royal palace nestled in a sheltered Prahova Gorge conifer microclimate.', noteRo: 'Castel regal neo-renascentist protejat în microclimatul de conifere al Văii Prahovei.' },
  { id: 'bran', name: 'Bran Castle', nameRo: 'Castelul Bran', town: 'Bran', lat: 45.5150, lon: 25.3672, elev_m: 760, kind: 'castle', noteEn: 'Historic cliffside fortress guarding the Rucăr–Bran mountain corridor and cold-air drainage.', noteRo: 'Cetate medievală pe stâncă ce străjuiește culoarul Rucăr–Bran și scurgerea aerului rece.' },
  { id: 'rasnov', name: 'Râșnov Citadel', nameRo: 'Cetatea Râșnov', town: 'Rasnov', lat: 45.5906, lon: 25.4694, elev_m: 710, kind: 'citadel', noteEn: 'Limestone-ridge peasant fortress overlooking the Țara Bârsei cold-pool basin.', noteRo: 'Cetate țărănească pe culmea calcaroasă ce domină depresiunea cu inversiuni Țara Bârsei.' },
  { id: 'brasov', name: 'Tâmpa Crest & Black Church', nameRo: 'Masivul Tâmpa & Biserica Neagră', town: 'Brasov', lat: 45.6380, lon: 25.5920, elev_m: 960, kind: 'city', noteEn: 'Iconic limestone ridge rising above Brașov historic center, frequently marking the winter inversion ceiling.', noteRo: 'Culme calcaroasă deasupra centrului Brașovului, reper frecvent pentru plafonul inversiunilor termice.' },
  { id: 'slanic', name: 'Slănic Salt Mountain', nameRo: 'Muntele de Sare & Salina Slănic', town: 'Slanic', lat: 45.2333, lon: 25.9392, elev_m: 413, kind: 'salt', noteEn: 'Protected Subcarpathian salt-diapir hollow famous for trapped morning frost pockets.', noteRo: 'Depresiune subcarpatică cu masiv de sare, renumită pentru acumularea aerului rece matinal.' },
  { id: 'maneciu', name: 'Măneciu Dam & Bratocea Pass', nameRo: 'Barajul Măneciu & Pasul Bratocea', town: 'Maneciu', lat: 45.3290, lon: 25.9860, elev_m: 620, kind: 'dam', noteEn: 'Upper Teleajen reservoir below Ciucaș Massif where orographic upslope precipitation intensifies.', noteRo: 'Lac de acumulare pe Teleajen, sub masivul Ciucaș, unde precipitațiile orografice se amplifică.' },
  { id: 'starchiojd', name: 'Starchiojd Sheltered Basin', nameRo: 'Bazinul Adăpostit Starchiojd', town: 'Starchiojd', lat: 45.3225, lon: 26.1881, elev_m: 441, kind: 'basin', noteEn: 'Quiet Subcarpathian hill basin (TPI -132 m) where nocturnal radiation cooling creates sharp cold pools.', noteRo: 'Bazin subcarpatic liniștit (TPI -132 m) unde răcirea radiativă nocturnă creează pungi reci accentuate.' },
];

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSyntheticSettlements() {
  const rng = seededRand(20261218);
  const dots = [];
  for (const sc of SETTLEMENT_CENTERS) {
    for (let i = 0; i < sc.count; i++) {
      const angle = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.72) * sc.spread;
      const lat = +(sc.lat + Math.sin(angle) * rad * 0.75).toFixed(4);
      const lon = +(sc.lon + Math.cos(angle) * rad).toFixed(4);
      if (lat >= BBOX.latMin && lat <= BBOX.latMax && lon >= BBOX.lonMin && lon <= BBOX.lonMax) {
        dots.push([lat, lon, +(0.4 + rng() * 0.6).toFixed(2)]);
      }
    }
  }
  return dots;
}

function buildForestMask() {
  // Compact 50x60 forest biome grid (0=bare/urban, 1=deciduous foothills, 2=coniferous mountain)
  const rows = 50;
  const cols = 60;
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const lat = BBOX.latMax - (r / (rows - 1)) * (BBOX.latMax - BBOX.latMin);
    const row = [];
    for (let c = 0; c < cols; c++) {
      const lon = BBOX.lonMin + (c / (cols - 1)) * (BBOX.lonMax - BBOX.lonMin);
      const ridgeBucegi = 2150 * Math.exp(-((lat - 45.43) ** 2 / 0.015 + (lon - 25.47) ** 2 / 0.018));
      const ridgeBaiu = 1480 * Math.exp(-((lat - 45.42) ** 2 / 0.022 + (lon - 25.63) ** 2 / 0.022));
      const ridgeCiucas = 1520 * Math.exp(-((lat - 45.52) ** 2 / 0.018 + (lon - 25.92) ** 2 / 0.020));
      const ridgePostavaru = 1350 * Math.exp(-((lat - 45.56) ** 2 / 0.014 + (lon - 25.56) ** 2 / 0.016));
      const el = 210 + ridgeBucegi + ridgeBaiu + ridgeCiucas + ridgePostavaru;
      const patch = Math.sin(lat * 48) * Math.cos(lon * 42);
      if (el > 1780) row.push(0); // alpine bare rock/meadow
      else if (el > 820) row.push(patch > -0.45 ? 2 : 0); // coniferous spruce/pine
      else if (el > 310) row.push(patch > -0.15 ? 1 : 0); // deciduous hills
      else row.push(patch > 0.55 ? 1 : 0); // plains groves
    }
    grid.push(row);
  }
  return { rows, cols, bbox: BBOX, grid };
}

async function fetchOverpassRoads() {
  if (OFFLINE_ONLY) return null;
  const query = `[out:json][timeout:18];(way["highway"~"motorway|trunk|primary|secondary"](${BBOX.latMin},${BBOX.lonMin},${BBOX.latMax},${BBOX.lonMax}););out geom;`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const ways = (data.elements || []).filter((e) => e.type === 'way' && Array.isArray(e.geometry) && e.geometry.length >= 2);
    if (!ways.length) return null;
    // Merge/simplify into compact polylines
    return ways.slice(0, 180).map((w) => ({
      name: w.tags?.ref || w.tags?.name || 'Road',
      kind: w.tags?.highway === 'motorway' ? 'motorway' : w.tags?.highway === 'secondary' ? 'secondary' : 'primary',
      shieldIdx: -1,
      pts: w.geometry.filter((_, idx) => idx % 2 === 0 || idx === w.geometry.length - 1).map((p) => [+p.lat.toFixed(4), +p.lon.toFixed(4)]),
    }));
  } catch (err) {
    console.warn('[bake_osm_assets] Overpass API unavailable, using curated Carpathian fallback:', err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const liveRoads = await fetchOverpassRoads();
  const roads = liveRoads ? [...BASE_ROADS, ...liveRoads.slice(0, 60)] : BASE_ROADS;
  const settlements = buildSyntheticSettlements();
  const forestMask = buildForestMask();

  fs.mkdirSync(OUT_PUBLIC_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_PUBLIC_DIR, 'roads.json'), JSON.stringify({ source: liveRoads ? 'overpass+curated' : 'curated-carpathian', roads }));
  fs.writeFileSync(path.join(OUT_PUBLIC_DIR, 'forest_mask.json'), JSON.stringify(forestMask));
  fs.writeFileSync(path.join(OUT_PUBLIC_DIR, 'settlement_dots.json'), JSON.stringify({ dots: settlements }));
  fs.writeFileSync(path.join(OUT_PUBLIC_DIR, 'landmarks.json'), JSON.stringify({ landmarks: LANDMARKS }));

  const tsContent = `// Auto-generated by scripts/bake_osm_assets.mjs — static offline-ready Carpathian map bundles
export interface BakedRoad {
  name: string;
  kind: 'motorway' | 'primary' | 'secondary';
  shieldIdx: number;
  pts: [number, number][];
}

export interface BakedLandmark {
  id: string;
  name: string;
  nameRo: string;
  town: string;
  lat: number;
  lon: number;
  elev_m: number;
  kind: 'station' | 'monument' | 'castle' | 'citadel' | 'city' | 'salt' | 'dam' | 'basin';
  noteEn: string;
  noteRo: string;
}

export interface ForestMaskData {
  rows: number;
  cols: number;
  bbox: { latMin: number; latMax: number; lonMin: number; lonMax: number };
  grid: number[][];
}

export const BAKED_ROADS: BakedRoad[] = ${JSON.stringify(roads)};
export const BAKED_SETTLEMENT_DOTS: [number, number, number][] = ${JSON.stringify(settlements)};
export const BAKED_FOREST_MASK: ForestMaskData = ${JSON.stringify(forestMask)};
export const BAKED_LANDMARKS: BakedLandmark[] = ${JSON.stringify(LANDMARKS)};
`;

  fs.mkdirSync(path.dirname(OUT_SRC_FILE), { recursive: true });
  fs.writeFileSync(OUT_SRC_FILE, tsContent);
  console.log(`Baked ${roads.length} roads, ${settlements.length} settlement dots, ${forestMask.rows}x${forestMask.cols} forest mask, and ${LANDMARKS.length} landmarks.`);
}

main();
