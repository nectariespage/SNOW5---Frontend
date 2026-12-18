import * as THREE from 'three';
import type { BakedLandmark } from '../data/generatedMapData';

export function createMicroNormalTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const hAt = (x: number, y: number) => {
    const nx = (x / size) * Math.PI * 10;
    const ny = (y / size) * Math.PI * 10;
    return (
      Math.sin(nx) * Math.cos(ny) * 0.45 +
      Math.sin(nx * 2.3 + ny * 1.7) * 0.3 +
      Math.cos(nx * 4.1 - ny * 3.7) * 0.15
    );
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * 1.4;
      const dy = (hAt(x, y + 1) - hAt(x, y - 1)) * 1.4;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx / len;
      const ny = -dy / len;
      const nz = 1 / len;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 20);
  return tex;
}

export function createSoftParticleTexture(color = '#ffffff'): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, color);
  grad.addColorStop(0.45, color + 'cc');
  grad.addColorStop(1, color + '00');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloatingBadgeTexture(
  text: string,
  options: { bg?: string; border?: string; color?: string; glow?: string; font?: string } = {}
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const bg = options.bg || 'rgba(13, 21, 38, 0.86)';
  const border = options.border || 'rgba(255, 255, 255, 0.28)';
  const color = options.color || '#f8fafc';
  const glow = options.glow || 'rgba(255, 215, 115, 0.45)';

  ctx.save();
  ctx.shadowColor = glow;
  ctx.shadowBlur = 18;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(24, 18, 464, 76, 38);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(24, 18, 464, 76, 38);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = options.font || '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 57);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildLandmarkGroup(landmark: BakedLandmark): THREE.Group {
  const group = new THREE.Group();
  group.name = `landmark-${landmark.id}`;
  group.userData = { landmark };

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b95a5, roughness: 0.88, metalness: 0.06 });
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x6c4832, roughness: 0.84, metalness: 0.04 });
  const roofSlateMat = new THREE.MeshStandardMaterial({ color: 0x2c3c55, roughness: 0.62, metalness: 0.14 });
  const warmRoofMat = new THREE.MeshStandardMaterial({ color: 0xa64b3b, roughness: 0.72, metalness: 0.05 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.34, metalness: 0.72 });
  const creamWallMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.78, metalness: 0.02 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfcd34d,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.15,
    roughness: 0.3,
  });

  if (landmark.kind === 'station') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.25, 0.75), stoneMat);
    base.position.y = 0.125;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.34, 0.64), timberMat);
    cabin.position.y = 0.42;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.66, 0.36, 4), roofSlateMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 0.77;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.7, 8), metalMat);
    mast.position.set(0.32, 0.9, 0.16);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), beaconMat);
    beacon.position.set(0.32, 1.26, 0.16);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.04), beaconMat);
    win.position.set(0, 0.42, 0.33);
    group.add(base, cabin, roof, mast, beacon, win);
  } else if (landmark.kind === 'monument') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 0.46, 7), stoneMat);
    stem.position.set(-0.22, 0.23, 0);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.22, 0.22, 8), stoneMat);
    cap.position.set(-0.22, 0.56, 0);
    const crossStem = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.96, 0.09), metalMat);
    crossStem.position.set(0.34, 0.48, -0.08);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.08), metalMat);
    crossBar.position.set(0.34, 0.76, -0.08);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), beaconMat);
    light.position.set(0.34, 0.98, -0.08);
    group.add(stem, cap, crossStem, crossBar, light);
  } else if (landmark.kind === 'castle') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 0.8), stoneMat);
    plinth.position.y = 0.12;
    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.42, 0.56), creamWallMat);
    hall.position.y = 0.45;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.36, 4), roofSlateMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(-0.08, 0.84, 0);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.86, 8), creamWallMat);
    tower.position.set(0.34, 0.65, 0.1);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.45, 8), roofSlateMat);
    spire.position.set(0.34, 1.3, 0.1);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), beaconMat);
    lamp.position.set(0.34, 0.92, 0.27);
    group.add(plinth, hall, roof, tower, spire, lamp);
  } else if (landmark.kind === 'citadel') {
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, 0.34, 7), stoneMat);
    wall.position.y = 0.17;
    const keep = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.44), creamWallMat);
    keep.position.y = 0.45;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.32, 4), warmRoofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 0.86;
    group.add(wall, keep, roof);
  } else if (landmark.kind === 'city') {
    const nave = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.5), stoneMat);
    nave.position.y = 0.21;
    const naveRoof = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.34, 4), warmRoofMat);
    naveRoof.rotation.y = Math.PI / 4;
    naveRoof.position.set(0.12, 0.58, 0);
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.84, 0.28), stoneMat);
    belfry.position.set(-0.34, 0.42, 0);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 4), roofSlateMat);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(-0.34, 1.06, 0);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.54), beaconMat);
    glow.position.set(0.15, 0.24, 0);
    group.add(nave, naveRoof, belfry, spire, glow);
  } else if (landmark.kind === 'salt') {
    const saltMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.12 });
    const crystal1 = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.72, 6), saltMat);
    crystal1.position.set(-0.15, 0.36, 0);
    const crystal2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.52, 6), saltMat);
    crystal2.position.set(0.26, 0.26, 0.12);
    const arch = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.28, 0.28), timberMat);
    arch.position.set(0, 0.14, 0.28);
    group.add(crystal1, crystal2, arch);
  } else if (landmark.kind === 'dam') {
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.18,
      metalness: 0.35,
    });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.48, 0.22), stoneMat);
    wall.position.set(0, 0.24, 0.18);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 0.28), metalMat);
    crest.position.set(0, 0.5, 0.18);
    const lake = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.18, 0.75), waterMat);
    lake.position.set(0, 0.16, -0.26);
    group.add(wall, crest, lake);
  } else {
    // 'basin' (Starchiojd sheltered basin cottage)
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.12, 12), stoneMat);
    pad.position.y = 0.06;
    const cottage = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.28, 0.46), creamWallMat);
    cottage.position.y = 0.26;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.28, 4), warmRoofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 0.54;
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.1), stoneMat);
    chimney.position.set(0.16, 0.58, -0.08);
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.04), beaconMat);
    hearth.position.set(0, 0.25, 0.24);
    group.add(pad, cottage, roof, chimney, hearth);
  }

  return group;
}

export function createConiferPrototypeGeometry(): THREE.BufferGeometry {
  // Single lightweight merged geometry with vertex colors for crisp InstancedMesh trees
  const cone1 = new THREE.ConeGeometry(0.22, 0.42, 6);
  cone1.translate(0, 0.42, 0);
  const cone2 = new THREE.ConeGeometry(0.17, 0.36, 6);
  cone2.translate(0, 0.64, 0);
  const trunk = new THREE.CylinderGeometry(0.04, 0.055, 0.24, 5);
  trunk.translate(0, 0.12, 0);

  const geos = [
    { geo: trunk, color: new THREE.Color(0x523929) },
    { geo: cone1, color: new THREE.Color(0x1f4e3d) },
    { geo: cone2, color: new THREE.Color(0x285f4b) },
  ];

  const nonIndexed = geos.map(({ geo, color }) => {
    const g = geo.toNonIndexed();
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });

  const totalVerts = nonIndexed.reduce((acc, g) => acc + g.attributes.position.count, 0);
  const mergedPos = new Float32Array(totalVerts * 3);
  const mergedNorm = new Float32Array(totalVerts * 3);
  const mergedCol = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position.array as Float32Array;
    const norm = g.attributes.normal.array as Float32Array;
    const col = g.attributes.color.array as Float32Array;
    mergedPos.set(pos, offset * 3);
    mergedNorm.set(norm, offset * 3);
    mergedCol.set(col, offset * 3);
    offset += g.attributes.position.count;
    g.dispose();
  }
  trunk.dispose();
  cone1.dispose();
  cone2.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(mergedCol, 3));
  return merged;
}

export function createVehicleChassisGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(0.18, 0.08, 0.34);
  body.translate(0, 0.055, 0);
  const cabin = new THREE.BoxGeometry(0.14, 0.065, 0.18);
  cabin.translate(0, 0.125, -0.02);

  const g1 = body.toNonIndexed();
  const g2 = cabin.toNonIndexed();
  const total = g1.attributes.position.count + g2.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  pos.set(g1.attributes.position.array as Float32Array, 0);
  pos.set(g2.attributes.position.array as Float32Array, g1.attributes.position.count * 3);
  norm.set(g1.attributes.normal.array as Float32Array, 0);
  norm.set(g2.attributes.normal.array as Float32Array, g1.attributes.normal.count * 3);
  body.dispose();
  cabin.dispose();
  g1.dispose();
  g2.dispose();

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return out;
}

export function createCarpathianBearGroup(): THREE.Group {
  const g = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: 0x4b3324, roughness: 0.9, metalness: 0.02 });
  const snoutMat = new THREE.MeshStandardMaterial({ color: 0x73523d, roughness: 0.88 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.36), fur);
  body.position.y = 0.15;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.16), fur);
  head.position.set(0, 0.21, 0.22);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.08), snoutMat);
  snout.position.set(0, 0.19, 0.31);
  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), fur);
  earL.position.set(-0.055, 0.29, 0.2);
  const earR = earL.clone();
  earR.position.x = 0.055;
  for (const [lx, lz] of [
    [-0.07, 0.11],
    [0.07, 0.11],
    [-0.07, -0.11],
    [0.07, -0.11],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.06), fur);
    leg.position.set(lx, 0.05, lz);
    g.add(leg);
  }
  g.add(body, head, snout, earL, earR);
  return g;
}

export function createCarpathianDeerGroup(): THREE.Group {
  const g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x8f623d, roughness: 0.85, metalness: 0.02 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xd6c4af, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.32), coat);
  body.position.y = 0.18;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.18, 6), coat);
  neck.position.set(0, 0.28, 0.14);
  neck.rotation.x = 0.28;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.13), coat);
  head.position.set(0, 0.36, 0.2);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.04), belly);
  tail.position.set(0, 0.22, -0.16);
  for (const [lx, lz] of [
    [-0.045, 0.11],
    [0.045, 0.11],
    [-0.045, -0.11],
    [0.045, -0.11],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.032), coat);
    leg.position.set(lx, 0.07, lz);
    g.add(leg);
  }
  g.add(body, neck, head, tail);
  return g;
}

export interface StarchiojdCatRig {
  group: THREE.Group;
  tailPivot: THREE.Group;
  earLeft: THREE.Mesh;
  earRight: THREE.Mesh;
  labelSprite: THREE.Sprite;
}

export function createStarchiojdCatRig(): StarchiojdCatRig {
  const group = new THREE.Group();
  group.name = 'starchiojd-catloverfroggie';
  group.userData = { isStarchiojdCat: true };

  const blackFur = new THREE.MeshStandardMaterial({ color: 0x171b24, roughness: 0.72, metalness: 0.06 });
  const whiteFur = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78, metalness: 0.02 });
  const pinkInner = new THREE.MeshStandardMaterial({ color: 0xf4a2b8, roughness: 0.7 });
  const eyeGlow = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  // Sitting tuxedo torso
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), blackFur);
  body.scale.set(0.9, 1.15, 0.95);
  body.position.set(0, 0.26, 0);

  // White tuxedo bib
  const bib = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), whiteFur);
  bib.scale.set(0.85, 1.05, 0.55);
  bib.position.set(0, 0.26, 0.14);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), blackFur);
  head.position.set(0, 0.55, 0.08);

  // White muzzle & nose
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), whiteFur);
  muzzle.scale.set(1.25, 0.8, 0.9);
  muzzle.position.set(0, 0.5, 0.22);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), pinkInner);
  nose.position.set(0, 0.53, 0.27);

  // Pointed ears
  const earGeo = new THREE.ConeGeometry(0.06, 0.13, 4);
  const earLeft = new THREE.Mesh(earGeo, blackFur);
  earLeft.position.set(-0.095, 0.7, 0.06);
  earLeft.rotation.z = 0.22;
  const earRight = new THREE.Mesh(earGeo, blackFur);
  earRight.position.set(0.095, 0.7, 0.06);
  earRight.rotation.z = -0.22;

  // Glowing amber eyes
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), eyeGlow);
  eyeL.position.set(-0.06, 0.57, 0.23);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.06;

  // Front white-gloved paws
  const pawGeo = new THREE.SphereGeometry(0.058, 10, 8);
  const pawL = new THREE.Mesh(pawGeo, whiteFur);
  pawL.scale.set(1, 0.7, 1.3);
  pawL.position.set(-0.08, 0.05, 0.19);
  const pawR = pawL.clone();
  pawR.position.x = 0.08;

  // Articulated curved tail for idle sway
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.14, -0.18);
  const tailSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.26, 8), blackFur);
  tailSeg1.rotation.x = -0.8;
  tailSeg1.position.set(0, 0.08, -0.1);
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), whiteFur);
  tailTip.position.set(0, 0.19, -0.21);
  tailPivot.add(tailSeg1, tailTip);

  // Floating golden subtitle sprite "catloverfroggie"
  const badgeTex = createFloatingBadgeTexture('catloverfroggie', {
    bg: 'rgba(14, 18, 28, 0.88)',
    border: 'rgba(251, 191, 36, 0.85)',
    color: '#fde68a',
    glow: 'rgba(251, 191, 36, 0.65)',
    font: '700 38px "Cormorant Garamond", Georgia, serif',
  });
  const spriteMat = new THREE.SpriteMaterial({
    map: badgeTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.position.set(0, 1.05, 0);
  labelSprite.scale.set(1.9, 0.42, 1);
  labelSprite.userData = { isStarchiojdCat: true };

  group.add(body, bib, head, muzzle, nose, earLeft, earRight, eyeL, eyeR, pawL, pawR, tailPivot, labelSprite);

  return { group, tailPivot, earLeft, earRight, labelSprite };
}
