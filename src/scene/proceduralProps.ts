import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BakedLandmark } from '../data/generatedMapData';

/**
 * Unified Metric Scale: 1 world unit = 10 meters (0.1 unit = 1 m).
 * Props are scaled proportionally (with gentle visual readability boost at 15–120 m zoom).
 */

function safeMergeGeometries(geos: THREE.BufferGeometry[], keepUv = false): THREE.BufferGeometry {
  const normalized = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!keepUv) ni.deleteAttribute('uv');
    else if (!ni.attributes.uv) {
      const count = ni.attributes.position.count;
      ni.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!ni.attributes.normal) ni.computeVertexNormals();
    return ni;
  });
  const hasColor = normalized.every((g) => Boolean(g.attributes.color));
  if (!hasColor) {
    normalized.forEach((g) => g.deleteAttribute('color'));
  }
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  return merged || new THREE.BufferGeometry();
}

function colorizeGeo(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const count = nonIdx.attributes.position.count;
  const c = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIdx;
}

export function createConiferTreeGeometries(): { trunkGeo: THREE.BufferGeometry; crownGeo: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.032, 0.055, 0.42, 6);
  trunk.translate(0, 0.21, 0);

  const tier1 = new THREE.ConeGeometry(0.28, 0.48, 7);
  tier1.translate(0, 0.50, 0);
  const tier2 = new THREE.ConeGeometry(0.22, 0.44, 7);
  tier2.translate(0, 0.78, 0);
  const tier3 = new THREE.ConeGeometry(0.14, 0.38, 7);
  tier3.translate(0, 1.04, 0);

  const crownGeo = safeMergeGeometries([tier1, tier2, tier3], false);
  crownGeo.computeVertexNormals();
  trunk.computeVertexNormals();
  return { trunkGeo: trunk, crownGeo };
}

export function createDeciduousTreeGeometries(): { trunkGeo: THREE.BufferGeometry; crownGeo: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.035, 0.06, 0.46, 6);
  trunk.translate(0, 0.23, 0);

  const c1 = new THREE.IcosahedronGeometry(0.25, 1);
  c1.scale(1.1, 0.9, 1.0);
  c1.translate(0, 0.62, 0);
  const c2 = new THREE.IcosahedronGeometry(0.18, 1);
  c2.translate(0.13, 0.56, 0.07);
  const c3 = new THREE.IcosahedronGeometry(0.17, 1);
  c3.translate(-0.12, 0.66, -0.06);

  const crownGeo = safeMergeGeometries([c1, c2, c3], false);
  crownGeo.computeVertexNormals();
  trunk.computeVertexNormals();
  return { trunkGeo: trunk, crownGeo };
}

export function createHouseGeometries(): {
  wallGeo: THREE.BufferGeometry;
  roofGeo: THREE.BufferGeometry;
  windowGeo: THREE.BufferGeometry;
  doorGeo: THREE.BufferGeometry;
  tvWindowGeo: THREE.BufferGeometry;
} {
  // Prahova hillside house: body + stone plinth + pitched gable roof + chimney + front door + multi-paned windows
  const body = new THREE.BoxGeometry(0.72, 0.42, 0.56);
  body.translate(0, 0.24, 0);
  const plinth = new THREE.BoxGeometry(0.76, 0.32, 0.60);
  plinth.translate(0, -0.08, 0);
  const wallGeo = safeMergeGeometries([plinth, body], false);
  wallGeo.computeVertexNormals();

  // Pitched prism roof via ExtrudeGeometry
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.42, 0);
  roofShape.lineTo(0, 0.28);
  roofShape.lineTo(0.42, 0);
  roofShape.closePath();
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 0.64, bevelEnabled: false });
  roof.translate(0, 0.44, -0.32);

  const chimney = new THREE.BoxGeometry(0.08, 0.22, 0.08);
  chimney.translate(0.18, 0.63, 0.14);
  const roofGeo = safeMergeGeometries([roof, chimney], false);
  roofGeo.computeVertexNormals();

  // Multi-paned windows (front left, front right, back, left & right gables)
  const wFront1 = new THREE.BoxGeometry(0.12, 0.13, 0.02);
  wFront1.translate(-0.18, 0.27, 0.285);
  const wFront2 = new THREE.BoxGeometry(0.12, 0.13, 0.02);
  wFront2.translate(0.18, 0.27, 0.285);
  const wBack = new THREE.BoxGeometry(0.14, 0.13, 0.02);
  wBack.translate(0, 0.27, -0.285);
  const wSideL = new THREE.BoxGeometry(0.02, 0.12, 0.13);
  wSideL.translate(-0.365, 0.27, 0);
  const wSideR = new THREE.BoxGeometry(0.02, 0.12, 0.13);
  wSideR.translate(0.365, 0.27, 0);
  const windowGeo = safeMergeGeometries([wFront1, wFront2, wBack, wSideL, wSideR], false);

  // Recessed timber front door + stoop
  const door = new THREE.BoxGeometry(0.11, 0.21, 0.025);
  door.translate(0, 0.145, 0.286);
  const stoop = new THREE.BoxGeometry(0.18, 0.04, 0.10);
  stoop.translate(0, 0.02, 0.32);
  const doorGeo = safeMergeGeometries([door, stoop], false);

  // Dedicated living-room TV glow window (single front window pane)
  const tvWindowGeo = new THREE.BoxGeometry(0.115, 0.125, 0.024);
  tvWindowGeo.translate(-0.18, 0.27, 0.287);

  return { wallGeo, roofGeo, windowGeo, doorGeo, tvWindowGeo };
}

/**
 * Modular 1-story Romanian Apartment Block ("bloc") geometry (stacked 4–8 floors high).
 * Each floor unit has concrete facade panels, projecting balcony slabs, window grid, and TV pane.
 */
export function createBlocGeometries(): {
  floorWallGeo: THREE.BufferGeometry;
  roofCapGeo: THREE.BufferGeometry;
  entranceDoorGeo: THREE.BufferGeometry;
  floorWinGeo: THREE.BufferGeometry;
  floorTvWinGeo: THREE.BufferGeometry;
} {
  const core = new THREE.BoxGeometry(1.48, 0.29, 0.88);
  core.translate(0, 0.145, 0);

  // Projecting concrete balconies front & back
  const balcF1 = new THREE.BoxGeometry(0.42, 0.09, 0.11);
  balcF1.translate(-0.34, 0.10, 0.48);
  const balcF2 = new THREE.BoxGeometry(0.42, 0.09, 0.11);
  balcF2.translate(0.34, 0.10, 0.48);
  const balcB1 = new THREE.BoxGeometry(0.42, 0.09, 0.11);
  balcB1.translate(-0.34, 0.10, -0.48);
  const balcB2 = new THREE.BoxGeometry(0.42, 0.09, 0.11);
  balcB2.translate(0.34, 0.10, -0.48);

  const floorWallGeo = safeMergeGeometries([core, balcF1, balcF2, balcB1, balcB2], false);
  floorWallGeo.computeVertexNormals();

  // Flat parapet roof + elevator penthouse + snow-catching slab
  const parapet = new THREE.BoxGeometry(1.54, 0.08, 0.94);
  parapet.translate(0, 0.04, 0);
  const penthouse = new THREE.BoxGeometry(0.42, 0.14, 0.34);
  penthouse.translate(0, 0.14, 0);
  const roofCapGeo = safeMergeGeometries([parapet, penthouse], false);
  roofCapGeo.computeVertexNormals();

  // Ground-floor stairwell entrance canopy + glass door
  const door = new THREE.BoxGeometry(0.16, 0.22, 0.04);
  door.translate(0, 0.11, 0.45);
  const canopy = new THREE.BoxGeometry(0.28, 0.03, 0.16);
  canopy.translate(0, 0.24, 0.51);
  const entranceDoorGeo = safeMergeGeometries([door, canopy], false);

  // Per-floor apartment windows (4 front, 4 back, 2 sides)
  const wins: THREE.BufferGeometry[] = [];
  for (const wx of [-0.52, -0.22, 0.22, 0.52]) {
    const wf = new THREE.BoxGeometry(0.14, 0.12, 0.02);
    wf.translate(wx, 0.16, 0.445);
    wins.push(wf);
    const wb = new THREE.BoxGeometry(0.14, 0.12, 0.02);
    wb.translate(wx, 0.16, -0.445);
    wins.push(wb);
  }
  for (const sx of [-0.745, 0.745]) {
    const ws = new THREE.BoxGeometry(0.02, 0.12, 0.22);
    ws.translate(sx, 0.16, 0);
    wins.push(ws);
  }
  const floorWinGeo = safeMergeGeometries(wins, false);

  const floorTvWinGeo = new THREE.BoxGeometry(0.14, 0.12, 0.024);
  floorTvWinGeo.translate(0.22, 0.16, 0.448);

  return { floorWallGeo, roofCapGeo, entranceDoorGeo, floorWinGeo, floorTvWinGeo };
}

/**
 * Roadside Romanian Shop ("Magazin / Alimentară / Farmacie") with striped awning, display window & sign board.
 */
export function createShopGeometries(): {
  wallGeo: THREE.BufferGeometry;
  roofGeo: THREE.BufferGeometry;
  awningGeo: THREE.BufferGeometry;
  displayWinGeo: THREE.BufferGeometry;
  signBoardGeo: THREE.BufferGeometry;
} {
  const body = new THREE.BoxGeometry(0.88, 0.42, 0.64);
  body.translate(0, 0.21, 0);
  const plinth = new THREE.BoxGeometry(0.92, 0.28, 0.68);
  plinth.translate(0, -0.10, 0);
  const wallGeo = safeMergeGeometries([plinth, body], false);
  wallGeo.computeVertexNormals();

  const roof = new THREE.BoxGeometry(0.94, 0.09, 0.70);
  roof.translate(0, 0.46, 0);
  const roofGeo = roof;
  roofGeo.computeVertexNormals();

  const awning = new THREE.BoxGeometry(0.82, 0.04, 0.18);
  awning.rotateX(0.22);
  awning.translate(0, 0.29, 0.39);
  const awningGeo = awning;

  const displayWinGeo = new THREE.BoxGeometry(0.64, 0.18, 0.025);
  displayWinGeo.translate(0, 0.14, 0.325);

  const signBoardGeo = new THREE.PlaneGeometry(0.70, 0.15);
  signBoardGeo.translate(0, 0.37, 0.335);

  return { wallGeo, roofGeo, awningGeo, displayWinGeo, signBoardGeo };
}

export function createShopSignTextures(anisotropy = 4): THREE.CanvasTexture[] {
  const labels: { text: string; bg: string; fg: string; border: string }[] = [
    { text: 'MAGAZIN MIXT', bg: '#1e3a8a', fg: '#fde047', border: '#93c5fd' },
    { text: 'ALIMENTARĂ', bg: '#065f46', fg: '#fef08a', border: '#6ee7b7' },
    { text: 'FARMACIE +', bg: '#f8fafc', fg: '#15803d', border: '#22c55e' },
  ];
  return labels.map((l) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = l.bg;
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = l.border;
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 250, 58);
    ctx.fillStyle = l.fg;
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(l.text, 128, 33);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  });
}

export function createGraffitiTextures(anisotropy = 4): THREE.CanvasTexture[] {
  const tags = [
    { bg: '#9ca3af', text: 'BRAȘOV 19', accent: '#ef4444', accent2: '#38bdf8' },
    { bg: '#a8a29e', text: 'CARPAȚI', accent: '#f59e0b', accent2: '#a855f7' },
    { bg: '#94a3b8', text: 'SNOW<5>', accent: '#22c55e', accent2: '#f43f5e' },
  ];
  return tags.map((t, idx) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.25)';
    ctx.fillRect(8, 18, 240, 92);

    // Spray paint splatters
    for (let s = 0; s < 14; s++) {
      ctx.fillStyle = s % 2 === 0 ? t.accent : t.accent2;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(28 + ((s * 37 + idx * 19) % 200), 34 + ((s * 23) % 60), 4 + (s % 6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.92;
    ctx.save();
    ctx.translate(128, 66);
    ctx.rotate((idx - 1) * 0.06);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 7;
    ctx.font = 'italic 900 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText(t.text, 0, 0);
    ctx.fillStyle = t.accent;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  });
}

export function createStreetFurnitureGeometries(): {
  lampPostGeo: THREE.BufferGeometry;
  lampBulbGeo: THREE.BufferGeometry;
  lampGlowGeo: THREE.BufferGeometry;
  utilityPoleGeo: THREE.BufferGeometry;
  elecBoxGeo: THREE.BufferGeometry;
  graffitiPlaneGeo: THREE.BufferGeometry;
} {
  // Curved Romanian town streetlamp (~6.5m tall = 0.65 units)
  const mast = new THREE.CylinderGeometry(0.015, 0.024, 0.62, 6);
  mast.translate(0, 0.31, 0);
  const arm = new THREE.BoxGeometry(0.024, 0.024, 0.16);
  arm.translate(0, 0.62, 0.07);
  const hood = new THREE.BoxGeometry(0.06, 0.025, 0.10);
  hood.translate(0, 0.625, 0.14);
  const lampPostGeo = safeMergeGeometries([mast, arm, hood], false);

  const lampBulbGeo = new THREE.SphereGeometry(0.028, 6, 6);
  lampBulbGeo.translate(0, 0.605, 0.14);

  const lampGlowGeo = new THREE.CircleGeometry(0.52, 14);
  lampGlowGeo.rotateX(-Math.PI / 2);
  lampGlowGeo.translate(0, 0.035, 0.14);

  // Concrete / timber electricity pole with double crossarm
  const pole = new THREE.CylinderGeometry(0.022, 0.032, 0.66, 6);
  pole.translate(0, 0.33, 0);
  const cross1 = new THREE.BoxGeometry(0.24, 0.022, 0.022);
  cross1.translate(0, 0.59, 0);
  const cross2 = new THREE.BoxGeometry(0.18, 0.02, 0.02);
  cross2.translate(0, 0.52, 0);
  const utilityPoleGeo = safeMergeGeometries([pole, cross1, cross2], false);

  // Green/grey roadside electricity distribution cabinet
  const cab = colorizeGeo(new THREE.BoxGeometry(0.14, 0.18, 0.09), 0x94a3b8);
  cab.translate(0, 0.09, 0);
  const cap = colorizeGeo(new THREE.BoxGeometry(0.15, 0.02, 0.10), 0x475569);
  cap.translate(0, 0.185, 0);
  const stripe = colorizeGeo(new THREE.BoxGeometry(0.035, 0.035, 0.094), 0xfacc15);
  stripe.translate(0, 0.12, 0);
  const elecBoxGeo = safeMergeGeometries([cab, cap, stripe], false);

  const graffitiPlaneGeo = new THREE.PlaneGeometry(0.52, 0.22);
  graffitiPlaneGeo.translate(0, 0.15, 0);

  return { lampPostGeo, lampBulbGeo, lampGlowGeo, utilityPoleGeo, elecBoxGeo, graffitiPlaneGeo };
}

export function createPedestrianGeometries(): {
  coatGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
} {
  // Winter-bundled person (~1.75 m = 0.175 world units tall, grounded at y = 0)
  const legL = colorizeGeo(new THREE.CylinderGeometry(0.015, 0.013, 0.075, 5), 0x1e293b);
  legL.translate(-0.018, 0.038, 0);
  const legR = colorizeGeo(new THREE.CylinderGeometry(0.015, 0.013, 0.075, 5), 0x1e293b);
  legR.translate(0.018, 0.038, 0);
  const torso = colorizeGeo(new THREE.CylinderGeometry(0.032, 0.038, 0.072, 7), 0xffffff);
  torso.translate(0, 0.108, 0);
  const coatGeo = safeMergeGeometries([legL, legR, torso], false);

  const head = colorizeGeo(new THREE.SphereGeometry(0.024, 7, 7), 0xf5d0b5);
  head.translate(0, 0.162, 0);
  const beanie = colorizeGeo(new THREE.SphereGeometry(0.025, 7, 6), 0x334155);
  beanie.scale(1.0, 0.72, 1.0);
  beanie.translate(0, 0.174, 0);
  const headGeo = safeMergeGeometries([head, beanie], false);

  return { coatGeo, headGeo };
}

export function createChurchGeometries(): {
  wallGeo: THREE.BufferGeometry;
  roofGeo: THREE.BufferGeometry;
} {
  // Romanian Orthodox / village church: nave + apse + tall belfry + spire + cross
  const nave = new THREE.BoxGeometry(0.75, 0.52, 1.15);
  nave.translate(0, 0.26, 0);
  const plinth = new THREE.BoxGeometry(0.80, 0.30, 1.20);
  plinth.translate(0, -0.11, 0);
  const apse = new THREE.CylinderGeometry(0.32, 0.34, 0.46, 8);
  apse.translate(0, 0.23, -0.62);
  const tower = new THREE.BoxGeometry(0.38, 1.05, 0.38);
  tower.translate(0, 0.525, 0.46);
  const wallGeo = safeMergeGeometries([plinth, nave, apse, tower], false);
  wallGeo.computeVertexNormals();

  const naveRoofShape = new THREE.Shape();
  naveRoofShape.moveTo(-0.42, 0);
  naveRoofShape.lineTo(0, 0.30);
  naveRoofShape.lineTo(0.42, 0);
  naveRoofShape.closePath();
  const naveRoof = new THREE.ExtrudeGeometry(naveRoofShape, { depth: 1.22, bevelEnabled: false });
  naveRoof.translate(0, 0.52, -0.61);

  const spire = new THREE.ConeGeometry(0.26, 0.62, 4);
  spire.rotateY(Math.PI / 4);
  spire.translate(0, 1.36, 0.46);

  const crossV = new THREE.BoxGeometry(0.03, 0.20, 0.03);
  crossV.translate(0, 1.72, 0.46);
  const crossH = new THREE.BoxGeometry(0.12, 0.03, 0.03);
  crossH.translate(0, 1.75, 0.46);

  const roofGeo = safeMergeGeometries([naveRoof, spire, crossV, crossH], false);
  roofGeo.computeVertexNormals();
  return { wallGeo, roofGeo };
}

export function createVehicleGeometries(): {
  carBodyGeo: THREE.BufferGeometry;
  carCabinGeo: THREE.BufferGeometry;
  snowplowGeo: THREE.BufferGeometry;
  headlightGeo: THREE.BufferGeometry;
  taillightGeo: THREE.BufferGeometry;
} {
  // European passenger car (~4.4 m long = 0.44 units)
  const hull = colorizeGeo(new THREE.BoxGeometry(0.19, 0.09, 0.44), 0xffffff);
  hull.translate(0, 0.075, 0);
  const w1 = colorizeGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.035, 8), 0x1e293b);
  w1.rotateZ(Math.PI / 2);
  w1.translate(-0.095, 0.038, 0.13);
  const w2 = w1.clone();
  w2.translate(0.19, 0, 0);
  const w3 = w1.clone();
  w3.translate(0, 0, -0.26);
  const w4 = w2.clone();
  w4.translate(0, 0, -0.26);
  const carBodyGeo = safeMergeGeometries([hull, w1, w2, w3, w4], false);

  const carCabinGeo = new THREE.BoxGeometry(0.16, 0.07, 0.22);
  carCabinGeo.translate(0, 0.15, -0.02);

  // CNAIR Orange Snowplow Truck (chassis + cab + salt spreader + angled front plow blade + beacon)
  const pChassis = colorizeGeo(new THREE.BoxGeometry(0.24, 0.11, 0.62), 0xea580c);
  pChassis.translate(0, 0.11, 0);
  const pCab = colorizeGeo(new THREE.BoxGeometry(0.23, 0.14, 0.19), 0xf97316);
  pCab.translate(0, 0.23, 0.16);
  const pHopper = colorizeGeo(new THREE.BoxGeometry(0.21, 0.11, 0.32), 0xc2410c);
  pHopper.translate(0, 0.21, -0.11);
  const pBlade = colorizeGeo(new THREE.BoxGeometry(0.32, 0.11, 0.05), 0xfacc15);
  pBlade.rotateY(0.24);
  pBlade.translate(0, 0.09, 0.35);
  const pBeacon = colorizeGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 8), 0xfbbf24);
  pBeacon.translate(0, 0.325, 0.18);
  const snowplowGeo = safeMergeGeometries([pChassis, pCab, pHopper, pBlade, pBeacon], false);

  // Dual headlight + taillight chips
  const hlL = new THREE.BoxGeometry(0.04, 0.025, 0.02);
  hlL.translate(-0.06, 0.08, 0.225);
  const hlR = new THREE.BoxGeometry(0.04, 0.025, 0.02);
  hlR.translate(0.06, 0.08, 0.225);
  const headlightGeo = safeMergeGeometries([hlL, hlR], false);

  const tlL = new THREE.BoxGeometry(0.04, 0.025, 0.02);
  tlL.translate(-0.06, 0.085, -0.225);
  const tlR = new THREE.BoxGeometry(0.04, 0.025, 0.02);
  tlR.translate(0.06, 0.085, -0.225);
  const taillightGeo = safeMergeGeometries([tlL, tlR], false);

  return { carBodyGeo, carCabinGeo, snowplowGeo, headlightGeo, taillightGeo };
}

export function createSignTexture(
  kind:
    | 'stop'
    | 'speed_30'
    | 'speed_50'
    | 'speed_90'
    | 'curve_warn'
    | 'snow_chains'
    | 'rail_150'
    | 'rail_100'
    | 'rail_50'
    | 'rail_crossbuck',
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  if (kind === 'stop') {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = 64 + Math.cos(a) * 56;
      const py = 64 + Math.sin(a) * 56;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STOP', 64, 66);
  } else if (kind.startsWith('speed_')) {
    const val = kind.split('_')[1];
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(val, 64, 67);
  } else if (kind === 'curve_warn') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(64, 12);
    ctx.lineTo(116, 108);
    ctx.lineTo(12, 108);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(52, 92);
    ctx.quadraticCurveTo(50, 66, 76, 54);
    ctx.stroke();
  } else if (kind === 'snow_chains') {
    ctx.fillStyle = '#1d4ed8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(64, 64, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(64, 64, 21, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'rail_150' || kind === 'rail_100' || kind === 'rail_50') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(34, 8, 60, 112);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(34, 8, 60, 112);
    const stripes = kind === 'rail_150' ? 3 : kind === 'rail_100' ? 2 : 1;
    ctx.fillStyle = '#dc2626';
    for (let s = 0; s < stripes; s++) {
      const y0 = 20 + s * 28;
      ctx.beginPath();
      ctx.moveTo(36, y0 + 14);
      ctx.lineTo(92, y0);
      ctx.lineTo(92, y0 + 14);
      ctx.lineTo(36, y0 + 28);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 5;
    ctx.save();
    ctx.translate(64, 64);
    for (const ang of [Math.PI / 4, -Math.PI / 4]) {
      ctx.save();
      ctx.rotate(ang);
      ctx.fillRect(-52, -10, 104, 20);
      ctx.strokeRect(-52, -10, 104, 20);
      ctx.restore();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function buildLandmarkCompositeGroup(landmark: BakedLandmark): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.62, metalness: 0.15 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });

  if (landmark.kind === 'station') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 0.9), stoneMat);
    base.position.y = 0.225;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.5, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 0.70;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.95, 6), accentMat);
    mast.position.set(0.5, 0.475, 0.35);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), accentMat);
    dome.position.set(0.5, 0.98, 0.35);
    g.add(base, roof, mast, dome);
  } else if (landmark.kind === 'castle' || landmark.kind === 'citadel') {
    const keep = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 1.0), stoneMat);
    keep.position.y = 0.425;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 6), roofMat);
    spire.position.set(-0.35, 1.15, 0.25);
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 1.05, 8), stoneMat);
    turret.position.set(0.45, 0.525, -0.2);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.03), accentMat);
    flag.position.set(-0.35, 1.62, 0.25);
    g.add(keep, spire, turret, flag);
  } else if (landmark.kind === 'monument') {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), stoneMat);
    rock.position.y = 0.45;
    const crossPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), accentMat);
    crossPost.position.set(0.5, 0.7, 0);
    const crossArm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.12), accentMat);
    crossArm.position.set(0.5, 1.08, 0);
    g.add(rock, crossPost, crossArm);
  } else if (landmark.kind === 'dam') {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 0.45), stoneMat);
    wall.position.y = 0.375;
    const crest = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.52), roofMat);
    crest.position.y = 0.78;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), accentMat);
    lamp.position.set(0, 0.94, 0);
    g.add(wall, crest, lamp);
  } else {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.65, 8), stoneMat);
    body.position.y = 0.325;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.48, 8), roofMat);
    cap.position.y = 0.89;
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), accentMat);
    beacon.position.y = 1.25;
    g.add(body, cap, beacon);
  }

  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.landmark = landmark;
  return g;
}

export function buildWildlifePrototype(kind: 'bear' | 'deer'): THREE.Group {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({
    color: kind === 'bear' ? 0x4a3222 : 0x9c6e46,
    roughness: 0.85,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1610, roughness: 0.7 });

  if (kind === 'bear') {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.22), coatMat);
    torso.position.y = 0.11;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.10), coatMat);
    head.position.set(0, 0.14, 0.14);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.05), darkMat);
    snout.position.set(0, 0.12, 0.20);
    g.add(torso, head, snout);
    for (const [lx, lz] of [[-0.045, 0.07], [0.045, 0.07], [-0.045, -0.07], [0.045, -0.07]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.08, 6), coatMat);
      leg.position.set(lx, 0.04, lz);
      g.add(leg);
    }
  } else {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.18), coatMat);
    torso.position.y = 0.12;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.10, 6), coatMat);
    neck.rotation.x = 0.35;
    neck.position.set(0, 0.18, 0.09);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, 0.08), coatMat);
    head.position.set(0, 0.23, 0.13);
    const antlerL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.012), darkMat);
    antlerL.position.set(-0.025, 0.27, 0.12);
    const antlerR = antlerL.clone();
    antlerR.position.x = 0.025;
    g.add(torso, neck, head, antlerL, antlerR);
    for (const [lx, lz] of [[-0.03, 0.06], [0.03, 0.06], [-0.03, -0.06], [0.03, -0.06]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.10, 5), coatMat);
      leg.position.set(lx, 0.05, lz);
      g.add(leg);
    }
  }
  return g;
}

export interface CatRigHandles {
  root: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  earL: THREE.Mesh;
  earR: THREE.Mesh;
  torso: THREE.Mesh;
  badgeSprite: THREE.Sprite;
}

/**
 * High-zoom Starchiojd secret: articulated tuxedo cat ("catloverfroggie") with a floating golden
 * name badge. Metric-scaled (~1.1 units long at 0.35m/unit visual charm boost) and ONLY visible on close zoom.
 */
export function buildStarchiojdCatRig(anisotropy = 4): CatRigHandles {
  const root = new THREE.Group();
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.65 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x84cc16,
    emissive: 0x65a30d,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.4 });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.4,
    roughness: 0.3,
    metalness: 0.4,
  });

  const porchMat = new THREE.MeshStandardMaterial({ color: 0x7c5338, roughness: 0.85 });
  const porch = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.62), porchMat);
  porch.position.y = 0.04;
  root.add(porch);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.14, 6, 10), blackMat);
  torso.rotation.x = Math.PI * 0.32;
  torso.position.set(0, 0.18, 0);
  root.add(torso);

  const bib = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), whiteMat);
  bib.scale.set(0.95, 1.15, 0.65);
  bib.position.set(0, 0.21, 0.07);
  root.add(bib);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.014, 6, 12), collarMat);
  collar.rotation.x = Math.PI * 0.42;
  collar.position.set(0, 0.255, 0.045);
  root.add(collar);

  for (const px of [-0.045, 0.045]) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.028, 7, 7), whiteMat);
    paw.scale.set(1, 0.7, 1.3);
    paw.position.set(px, 0.095, 0.11);
    root.add(paw);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.31, 0.06);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), blackMat);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), whiteMat);
  muzzle.scale.set(1.2, 0.85, 0.9);
  muzzle.position.set(0, -0.022, 0.065);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), noseMat);
  nose.position.set(0, -0.01, 0.098);
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), eyeMat);
  eyeL.position.set(-0.032, 0.015, 0.072);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.032;

  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.065, 4), blackMat);
  earL.position.set(-0.048, 0.075, 0);
  earL.rotation.z = 0.25;
  const earR = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.065, 4), blackMat);
  earR.position.set(0.048, 0.075, 0);
  earR.rotation.z = -0.25;
  head.add(skull, muzzle, nose, eyeL, eyeR, earL, earR);
  root.add(head);

  const tail = new THREE.Group();
  tail.position.set(0, 0.14, -0.10);
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 6), blackMat);
  t1.rotation.x = -0.75;
  t1.position.set(0, 0.05, -0.05);
  const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.12, 6), whiteMat);
  t2.rotation.x = -0.25;
  t2.position.set(0, 0.14, -0.11);
  tail.add(t1, t2);
  root.add(tail);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 128;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  bCtx.strokeStyle = '#fbbf24';
  bCtx.lineWidth = 6;
  bCtx.beginPath();
  bCtx.roundRect(12, 18, 488, 92, 24);
  bCtx.fill();
  bCtx.stroke();
  bCtx.fillStyle = '#fde68a';
  bCtx.font = 'bold 40px sans-serif';
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('🐾 catloverfroggie', 256, 65);

  const bTex = new THREE.CanvasTexture(bCanvas);
  bTex.colorSpace = THREE.SRGBColorSpace;
  bTex.anisotropy = anisotropy;
  const spriteMat = new THREE.SpriteMaterial({ map: bTex, transparent: true, depthTest: false });
  const badgeSprite = new THREE.Sprite(spriteMat);
  badgeSprite.position.set(0, 0.66, 0);
  badgeSprite.scale.set(1.35, 0.34, 1);
  root.add(badgeSprite);

  root.visible = false;
  return { root, head, tail, earL, earR, torso, badgeSprite };
}
