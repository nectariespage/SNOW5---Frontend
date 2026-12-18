import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BAKED_LANDMARKS, type BakedLandmark } from '../data/generatedMapData';
import { DEFAULT_TOWN_META, PRIMARY_MAP_LABELS, TOWN_ORDER, getTownDisplayName } from '../data/towns';
import {
  getOrGenerateChunkDetails,
  type ChunkDetailBundle,
  type PedestrianSpec,
} from '../db/worldDetailCache';
import type {
  Language,
  MeteorologySnapshot,
  SpatialGridData,
  TerrainLayerMode,
  TimelineFrame,
} from '../types/weather';
import { WeightedTerrainCameraController } from './cameraController';
import { loadGeoWorldAssets } from './geoLoader';
import type { GeoWorldAssets, RoadPolylineFeature } from './geoTypes';
import {
  DETAIL_CHUNKS_X,
  DETAIL_CHUNKS_Z,
  ELEV_SCALE,
  TERRAIN_TILES_X,
  TERRAIN_TILES_Z,
  WORLD_DEPTH,
  WORLD_WIDTH,
  groundHeightAt,
  latLonToWorldXZ,
  sampleScalarField,
  worldXZToChunk,
  type DemBuffer,
} from './metricTerrain';
import {
  buildLandmarkCompositeGroup,
  buildStarchiojdCatRig,
  buildWildlifePrototype,
  createBlocGeometries,
  createChurchGeometries,
  createConiferTreeGeometries,
  createDeciduousTreeGeometries,
  createGraffitiTextures,
  createHouseGeometries,
  createPedestrianGeometries,
  createShopGeometries,
  createShopSignTextures,
  createSignTexture,
  createStreetFurnitureGeometries,
  createVehicleGeometries,
} from './proceduralProps';
import {
  createLandcoverDataTexture,
  createRoadMaterial,
  createTerrainMaterial,
  createWeatherDataTexture,
  injectSnowCoverShader,
  type SharedSnowUniforms,
} from './shaders';

export interface CameraActionRequest {
  type: 'reset' | 'town' | 'starchiojd' | 'zoomIn' | 'zoomOut' | 'panorama';
  townKey?: string;
  nonce: number;
}

export interface CarpathianSceneProps {
  grid: SpatialGridData | null;
  timelineFrame: TimelineFrame | null;
  terrainLayer: TerrainLayerMode;
  selectedTown: string;
  lang: Language;
  snapshot: MeteorologySnapshot;
  activeTimeUtc?: string;
  chaletMode: boolean;
  showContours: boolean;
  townSnowByKey: Record<string, number>;
  detailGen: number;
  cameraAction: CameraActionRequest | null;
  onSelectTown: (townKey: string) => void;
  onSelectLandmark: (landmark: BakedLandmark) => void;
  onCatClick: () => void;
  onLodChange?: (lod: 'macro' | 'mid' | 'close', catVisible: boolean) => void;
}

interface TownScreenPin {
  key: string;
  label: string;
  elev: number;
  snowVal: number;
  x: number;
  y: number;
  primary: boolean;
  visible: boolean;
}

interface MovingVehicle {
  roadPts: Float32Array;
  segIdx: number;
  segT: number;
  dir: 1 | -1;
  speed: number;
  isPlow: boolean;
  isPolice: boolean;
  colorHex: number;
  laneOffset: number;
  stopHoldSec: number;
  isLocal?: boolean;
}

const _v3a = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _v3c = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();
const _cTop = new THREE.Color();
const _cHor = new THREE.Color();
const _cFog = new THREE.Color();
const _cSun = new THREE.Color();

function readFieldCell(
  field: number[][] | Float32Array | undefined,
  r: number,
  c: number,
  W: number
): number {
  if (!field) return 0;
  if (Array.isArray(field)) return Number(field[r]?.[c] ?? 0);
  return Number(field[r * W + c] ?? 0);
}

function getBucharestDecimalHour(utcIso?: string): number {
  const dt = utcIso ? new Date(utcIso) : new Date();
  if (Number.isNaN(dt.getTime())) return 13.0;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Bucharest',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '13');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return h + m / 60;
  } catch {
    return 13.0;
  }
}

function buildTerrainTileGeometry(
  dem: DemBuffer,
  tx: number,
  tz: number,
  segX: number,
  segZ: number,
  stitchStep = 1
): THREE.BufferGeometry {
  const tileW = WORLD_WIDTH / TERRAIN_TILES_X;
  const tileD = WORLD_DEPTH / TERRAIN_TILES_Z;
  const x0 = (tx / TERRAIN_TILES_X - 0.5) * WORLD_WIDTH;
  const z0 = (tz / TERRAIN_TILES_Z - 0.5) * WORLD_DEPTH;

  const cols = segX + 1;
  const rows = segZ + 1;
  const pos = new Float32Array(cols * rows * 3);

  for (let iz = 0; iz < rows; iz++) {
    const fz = iz / segZ;
    const wz = z0 + fz * tileD;
    for (let ix = 0; ix < cols; ix++) {
      const fx = ix / segX;
      const wx = x0 + fx * tileW;
      const y = groundHeightAt(dem, wx, wz);
      const idx = (iz * cols + ix) * 3;
      pos[idx] = wx;
      pos[idx + 1] = y;
      pos[idx + 2] = wz;
    }
  }

  if (stitchStep > 1) {
    for (let ix = 0; ix < cols; ix++) {
      if (ix % stitchStep !== 0) {
        const i0 = Math.floor(ix / stitchStep) * stitchStep;
        const i1 = Math.min(segX, i0 + stitchStep);
        const t = (ix - i0) / Math.max(1, i1 - i0);
        for (const iz of [0, segZ]) {
          const y0 = pos[(iz * cols + i0) * 3 + 1];
          const y1 = pos[(iz * cols + i1) * 3 + 1];
          pos[(iz * cols + ix) * 3 + 1] = y0 * (1 - t) + y1 * t;
        }
      }
    }
    for (let iz = 0; iz < rows; iz++) {
      if (iz % stitchStep !== 0) {
        const j0 = Math.floor(iz / stitchStep) * stitchStep;
        const j1 = Math.min(segZ, j0 + stitchStep);
        const t = (iz - j0) / Math.max(1, j1 - j0);
        for (const ix of [0, segX]) {
          const y0 = pos[(j0 * cols + ix) * 3 + 1];
          const y1 = pos[(j1 * cols + ix) * 3 + 1];
          pos[(iz * cols + ix) * 3 + 1] = y0 * (1 - t) + y1 * t;
        }
      }
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = (iz + 1) * cols + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildDrapedRibbonGeometry(
  polylines: { ptsXZ: Float32Array; halfWidth: number; yOffset: number; colorHex?: number }[],
  dem: DemBuffer,
  maxSegLen = 5.5
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  for (let pIdx = 0; pIdx < polylines.length; pIdx++) {
    const poly = polylines[pIdx];
    const pts = poly.ptsXZ;
    if (pts.length < 4) continue;
    _col.setHex(poly.colorHex ?? 0xffffff);

    const denseXZ: number[] = [];
    for (let i = 0; i < pts.length - 2; i += 2) {
      const ax = pts[i];
      const az = pts[i + 1];
      const bx = pts[i + 2];
      const bz = pts[i + 3];
      const dist = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.min(240, Math.ceil(dist / maxSegLen)));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        denseXZ.push(ax + (bx - ax) * t, az + (bz - az) * t);
      }
    }
    denseXZ.push(pts[pts.length - 2], pts[pts.length - 1]);

    const nPts = denseXZ.length / 2;
    if (nPts < 2) continue;
    let distAccum = 0;

    for (let i = 0; i < nPts; i++) {
      const x = denseXZ[i * 2];
      const z = denseXZ[i * 2 + 1];
      if (i > 0) {
        distAccum += Math.hypot(x - denseXZ[(i - 1) * 2], z - denseXZ[(i - 1) * 2 + 1]);
      }
      const prevIdx = Math.max(0, i - 1);
      const nextIdx = Math.min(nPts - 1, i + 1);
      const tx = denseXZ[nextIdx * 2] - denseXZ[prevIdx * 2];
      const tz = denseXZ[nextIdx * 2 + 1] - denseXZ[prevIdx * 2 + 1];
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      const lx = x + nx * poly.halfWidth;
      const lz = z + nz * poly.halfWidth;
      const rx = x - nx * poly.halfWidth;
      const rz = z - nz * poly.halfWidth;
      const ly = groundHeightAt(dem, lx, lz) + poly.yOffset;
      const ry = groundHeightAt(dem, rx, rz) + poly.yOffset;

      positions.push(lx, ly, lz, rx, ry, rz);
      colors.push(_col.r, _col.g, _col.b, _col.r, _col.g, _col.b);
      uvs.push(0, distAccum * 0.4, 1, distAccum * 0.4);

      if (i > 0) {
        const a = vertBase + (i - 1) * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }
    vertBase += nPts * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWaterBodiesGeometry(assets: GeoWorldAssets, dem: DemBuffer): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const wf of assets.waterAll) {
    if (wf.kind === 'river' || wf.kind === 'dam') {
      parts.push(
        buildDrapedRibbonGeometry(
          [{ ptsXZ: wf.ptsXZ, halfWidth: wf.kind === 'dam' ? 0.36 : 0.25, yOffset: 0.028, colorHex: 0x164e73 }],
          dem,
          6
        )
      );
    } else if (wf.ptsXZ.length >= 6) {
      const shape = new THREE.Shape();
      let cx = 0;
      let cz = 0;
      const count = wf.ptsXZ.length / 2;
      for (let i = 0; i < count; i++) {
        const px = wf.ptsXZ[i * 2];
        const pz = wf.ptsXZ[i * 2 + 1];
        cx += px;
        cz += pz;
        if (i === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      }
      shape.closePath();
      cx /= count;
      cz /= count;
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      const y = groundHeightAt(dem, cx, cz) + 0.04;
      g.translate(0, y, 0);
      const nonIdx = g.index ? g.toNonIndexed() : g;
      const vCount = nonIdx.attributes.position.count;
      const cols = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        cols[i * 3] = 0.08;
        cols[i * 3 + 1] = 0.30;
        cols[i * 3 + 2] = 0.46;
      }
      nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      parts.push(nonIdx);
    }
  }
  if (!parts.length) return new THREE.BufferGeometry();
  const norm = parts.map((p) => {
    const ni = p.index ? p.toNonIndexed() : p;
    ni.deleteAttribute('uv');
    if (!ni.attributes.normal) ni.computeVertexNormals();
    return ni;
  });
  const merged = mergeGeometries(norm, false) || new THREE.BufferGeometry();
  parts.forEach((p) => p.dispose());
  norm.forEach((p) => p.dispose());
  return merged;
}

export function CarpathianScene(props: CarpathianSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [lodLabel, setLodLabel] = useState<'macro' | 'mid' | 'close'>('macro');
  const [catVisible, setCatVisible] = useState(false);
  const [cameraDist, setCameraDist] = useState(6200);
  const [geoSource, setGeoSource] = useState<'real_geo' | 'synthetic_fallback'>('synthetic_fallback');
  const [screenPins, setScreenPins] = useState<TownScreenPin[]>([]);

  const syncWeatherTexRef = useRef<(() => void) | null>(null);
  const syncCameraRef = useRef<((req: CameraActionRequest) => void) | null>(null);
  const rebuildDetailsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth || 800);
    const height = Math.max(240, container.clientHeight || 480);

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.38;
    roomEnv.dispose();
    pmrem.dispose();

    const fog = new THREE.FogExp2(0xcbd9ea, 0.000024);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(42, width / height, 1.5, 55000);
    const demRef: { current: DemBuffer | null } = { current: null };

    let disposed = false;
    let frameId = 0;
    let renderLoopActive = true;
    let userMovedCamera = false;

    const wakeRender = () => {
      renderLoopActive = true;
    };

    const camCtrl = new WeightedTerrainCameraController(camera, renderer.domElement, demRef, isSoftwareGl, wakeRender);
    camCtrl.setImmediateOverview();

    // Camera-centered Sky Dome (no clipping, no center octagon)
    const skyUniforms = {
      topColor: { value: new THREE.Color(0x3b6ca4) },
      horizonColor: { value: new THREE.Color(0xd7e6f5) },
      sunDir: { value: new THREE.Vector3(0.42, 0.45, 0.28).normalize() },
      sunColor: { value: new THREE.Color(0xfff4d4) },
      duskWarmth: { value: 0.0 },
    };
    const skyGeo = new THREE.SphereGeometry(22000, 48, 32);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float duskWarmth;
        varying vec3 vLocalDir;
        void main() {
          vec3 dir = normalize(vLocalDir);
          float h = clamp(dir.y * 1.45 + 0.04, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.72));
          float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
          // Localized directional horizon glow during sunrise/sunset without flooding entire sky red
          float horizonBand = exp(-abs(dir.y) * 6.5);
          col += vec3(0.95, 0.56, 0.34) * pow(sunDot, 3.0) * horizonBand * duskWarmth * 0.48;
          col += sunColor * pow(sunDot, 42.0) * 0.50;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -1000;
    skyDome.frustumCulled = false;
    scene.add(skyDome);

    // Winter Night Starfield
    const STAR_COUNT = 900;
    const starPos = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.08 + v * 0.92); // upper hemisphere above horizon
      const r = 19500;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 26,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    const starField = new THREE.Points(starGeo, starMat);
    starField.renderOrder = -999;
    starField.frustumCulled = false;
    scene.add(starField);

    // Lighting Rig with Dynamic Target-Following Shadows
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.82);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff4e0, 1.65);
    dirLight.position.set(4200, 6200, 3200);
    if (!isSoftwareGl) {
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.set(2048, 2048);
      dirLight.shadow.camera.left = -4500;
      dirLight.shadow.camera.right = 4500;
      dirLight.shadow.camera.top = 4500;
      dirLight.shadow.camera.bottom = -4500;
      dirLight.shadow.camera.near = 200;
      dirLight.shadow.camera.far = 22000;
      dirLight.shadow.bias = -0.0012;
      dirLight.shadow.normalBias = 0.08;
    }
    scene.add(dirLight);
    scene.add(dirLight.target);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.36);
    rimLight.position.set(-4000, 2600, -4500);
    scene.add(rimLight);

    // Shared GPU Weather Texture (120 x 100 physics grid)
    const weatherTex = createWeatherDataTexture(120, 100);
    const landcoverTex = createLandcoverDataTexture(4, 4, new Uint8ClampedArray(4 * 4 * 4));
    const sharedUniforms: SharedSnowUniforms = {
      uWeatherTex: { value: weatherTex },
      uWorldSize: { value: new THREE.Vector2(WORLD_WIDTH, WORLD_DEPTH) },
      uSunDir: skyUniforms.sunDir,
      uTime: { value: 0 },
      uSnowThresholdCm: { value: 1.5 },
      uShowContours: { value: 1.0 },
      uLayerMode: { value: 0.0 },
      uEmissiveNight: { value: 0.0 },
      uElevScale: { value: ELEV_SCALE },
    };

    const terrainMat = createTerrainMaterial(landcoverTex, sharedUniforms);
    const terrainGroup = new THREE.Group();
    scene.add(terrainGroup);

    const tileMeshes: {
      tx: number;
      tz: number;
      cx: number;
      cz: number;
      mesh: THREE.Mesh;
      lod: 'low' | 'high';
      lowGeo: THREE.BufferGeometry;
      highGeo?: THREE.BufferGeometry;
    }[] = [];

    const roadGroup = new THREE.Group();
    scene.add(roadGroup);
    const roadMat = createRoadMaterial(sharedUniforms, { isDirtOrTrack: false });
    const dirtRoadMat = createRoadMaterial(sharedUniforms, { isDirtOrTrack: true });
    const roadMarkingMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const railMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.25,
    });

    const localChunkRoadGroup = new THREE.Group();
    scene.add(localChunkRoadGroup);

    // =========================================================================
    // Pooled InstancedMeshes for Streaming Chunk Details
    // =========================================================================
    const detailGroup = new THREE.Group();
    scene.add(detailGroup);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const { trunkGeo: conTrunkGeo, crownGeo: conCrownGeo } = createConiferTreeGeometries();
    const { trunkGeo: decTrunkGeo, crownGeo: decCrownGeo } = createDeciduousTreeGeometries();
    const {
      wallGeo: houseWallGeo,
      roofGeo: houseRoofGeo,
      windowGeo: houseWinGeo,
      doorGeo: houseDoorGeo,
      tvWindowGeo: houseTvWinGeo,
    } = createHouseGeometries();
    const {
      floorWallGeo: blocFloorGeo,
      roofCapGeo: blocRoofGeo,
      entranceDoorGeo: blocDoorGeo,
      floorWinGeo: blocWinGeo,
      floorTvWinGeo: blocTvWinGeo,
    } = createBlocGeometries();
    const {
      wallGeo: shopWallGeo,
      roofGeo: shopRoofGeo,
      awningGeo: shopAwningGeo,
      displayWinGeo: shopWinGeo,
      signBoardGeo: shopSignGeo,
    } = createShopGeometries();
    const { wallGeo: churchWallGeo, roofGeo: churchRoofGeo } = createChurchGeometries();
    const {
      lampPostGeo,
      lampBulbGeo,
      lampGlowGeo,
      utilityPoleGeo,
      elecBoxGeo,
      graffitiPlaneGeo,
    } = createStreetFurnitureGeometries();
    const { coatGeo: pedCoatGeo, headGeo: pedHeadGeo } = createPedestrianGeometries();

    const shopSignTextures = createShopSignTextures(maxAniso);
    const graffitiTextures = createGraffitiTextures(maxAniso);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92 });
    const conCrownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    injectSnowCoverShader(conCrownMat, sharedUniforms, { snowScale: 1.05, upBias: 0.18 });
    const decCrownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    injectSnowCoverShader(decCrownMat, sharedUniforms, { snowScale: 0.92, upBias: 0.22 });

    const houseWallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    const houseRoofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    injectSnowCoverShader(houseRoofMat, sharedUniforms, { snowScale: 1.15, upBias: 0.35 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x4b3222, roughness: 0.75 });
    const shopAwningMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72 });

    const litWinMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      roughness: 0.25,
    });
    const tvWinMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x7dd3fc,
      emissiveIntensity: 0.0,
      roughness: 0.2,
    });
    const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.55, roughness: 0.45 });
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.0,
      roughness: 0.3,
    });
    const lampGlowMat = new THREE.MeshBasicMaterial({
      color: 0xfcd34d,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.88 });
    const elecBoxMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });

    const MAX_TREES = 2200;
    const MAX_HOUSES = 1800;
    const MAX_BLOC_FLOORS = 2600;
    const MAX_BLOCS = 480;
    const MAX_SHOPS = 320;
    const MAX_CHURCHES = 80;
    const MAX_LAMPS = 750;
    const MAX_POLES = 750;
    const MAX_ELEC = 240;
    const MAX_GRAFFITI = 160;
    const MAX_PEDESTRIANS = 220;

    const conTrunkInst = new THREE.InstancedMesh(conTrunkGeo, trunkMat, MAX_TREES);
    const conCrownInst = new THREE.InstancedMesh(conCrownGeo, conCrownMat, MAX_TREES);
    const decTrunkInst = new THREE.InstancedMesh(decTrunkGeo, trunkMat, MAX_TREES);
    const decCrownInst = new THREE.InstancedMesh(decCrownGeo, decCrownMat, MAX_TREES);

    const houseWallInst = new THREE.InstancedMesh(houseWallGeo, houseWallMat, MAX_HOUSES);
    const houseRoofInst = new THREE.InstancedMesh(houseRoofGeo, houseRoofMat, MAX_HOUSES);
    const houseDoorInst = new THREE.InstancedMesh(houseDoorGeo, doorMat, MAX_HOUSES);
    const houseWinInst = new THREE.InstancedMesh(houseWinGeo, litWinMat, MAX_HOUSES);
    const houseTvWinInst = new THREE.InstancedMesh(houseTvWinGeo, tvWinMat, MAX_HOUSES);

    const blocFloorInst = new THREE.InstancedMesh(blocFloorGeo, houseWallMat, MAX_BLOC_FLOORS);
    const blocRoofInst = new THREE.InstancedMesh(blocRoofGeo, houseRoofMat, MAX_BLOCS);
    const blocDoorInst = new THREE.InstancedMesh(blocDoorGeo, doorMat, MAX_BLOCS);
    const blocWinInst = new THREE.InstancedMesh(blocWinGeo, litWinMat, MAX_BLOC_FLOORS);
    const blocTvWinInst = new THREE.InstancedMesh(blocTvWinGeo, tvWinMat, MAX_BLOC_FLOORS);

    const shopWallInst = new THREE.InstancedMesh(shopWallGeo, houseWallMat, MAX_SHOPS);
    const shopRoofInst = new THREE.InstancedMesh(shopRoofGeo, houseRoofMat, MAX_SHOPS);
    const shopAwningInst = new THREE.InstancedMesh(shopAwningGeo, shopAwningMat, MAX_SHOPS);
    const shopWinInst = new THREE.InstancedMesh(shopWinGeo, litWinMat, MAX_SHOPS);
    const shopSignInsts = shopSignTextures.map((tex) => {
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.25,
        roughness: 0.4,
      });
      const im = new THREE.InstancedMesh(shopSignGeo, mat, MAX_SHOPS);
      im.count = 0;
      im.frustumCulled = false;
      detailGroup.add(im);
      return im;
    });

    const graffitiInsts = graffitiTextures.map((tex) => {
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.1,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const im = new THREE.InstancedMesh(graffitiPlaneGeo, mat, MAX_GRAFFITI);
      im.count = 0;
      im.frustumCulled = false;
      detailGroup.add(im);
      return im;
    });

    const churchWallInst = new THREE.InstancedMesh(churchWallGeo, houseWallMat, MAX_CHURCHES);
    const churchRoofInst = new THREE.InstancedMesh(churchRoofGeo, houseRoofMat, MAX_CHURCHES);

    const lampPostInst = new THREE.InstancedMesh(lampPostGeo, lampPostMat, MAX_LAMPS);
    const lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, lampBulbMat, MAX_LAMPS);
    const lampGlowInst = new THREE.InstancedMesh(lampGlowGeo, lampGlowMat, MAX_LAMPS);
    const poleInst = new THREE.InstancedMesh(utilityPoleGeo, poleMat, MAX_POLES);
    const elecBoxInst = new THREE.InstancedMesh(elecBoxGeo, elecBoxMat, MAX_ELEC);

    // Overhead power lines (LineSegments updated per active chunks)
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.72 });
    const wireLines = new THREE.LineSegments(new THREE.BufferGeometry(), wireMat);
    wireLines.frustumCulled = false;
    detailGroup.add(wireLines);

    // Animated winter pedestrians
    const pedCoatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const pedHeadMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    const pedCoatInst = new THREE.InstancedMesh(pedCoatGeo, pedCoatMat, MAX_PEDESTRIANS);
    const pedHeadInst = new THREE.InstancedMesh(pedHeadGeo, pedHeadMat, MAX_PEDESTRIANS);
    const activePedestrians: PedestrianSpec[] = [];

    // Snow Bylaws: Driveway clearings & shoveled banks, snow fences
    const drivewayGeo = new THREE.BoxGeometry(0.46, 0.025, 0.65);
    const drivewayMat = new THREE.MeshStandardMaterial({ color: 0x3f434a, roughness: 0.85 });
    const snowBankGeo = new THREE.BoxGeometry(0.16, 0.09, 0.65);
    const snowBankMat = new THREE.MeshStandardMaterial({ color: 0xeef4fb, roughness: 0.88 });
    const drivewayInst = new THREE.InstancedMesh(drivewayGeo, drivewayMat, MAX_HOUSES);
    const snowBankInst = new THREE.InstancedMesh(snowBankGeo, snowBankMat, MAX_HOUSES * 2);

    const snowFenceGeo = new THREE.BoxGeometry(1.15, 0.18, 0.04);
    snowFenceGeo.translate(0, 0.09, 0);
    const snowFenceMat = new THREE.MeshStandardMaterial({ color: 0x9a5b28, roughness: 0.85 });
    injectSnowCoverShader(snowFenceMat, sharedUniforms, { snowScale: 0.85, upBias: 0.2 });
    const snowFenceInst = new THREE.InstancedMesh(snowFenceGeo, snowFenceMat, 320);

    // Romanian Signage & Road Details InstancedMeshes
    const delineatorGeo = new THREE.BoxGeometry(0.035, 0.14, 0.035);
    delineatorGeo.translate(0, 0.07, 0);
    const delineatorMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xef4444,
      emissiveIntensity: 0.25,
      roughness: 0.5,
    });
    const delineatorInst = new THREE.InstancedMesh(delineatorGeo, delineatorMat, 700);

    const coneGeo = new THREE.ConeGeometry(0.045, 0.12, 8);
    coneGeo.translate(0, 0.06, 0);
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, 240);

    const signPlaneGeo = new THREE.PlaneGeometry(0.18, 0.18);
    signPlaneGeo.translate(0, 0.26, 0.015);
    const signPostGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.28, 5);
    signPostGeo.translate(0, 0.14, 0);
    const signPostMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.4 });
    const signPostInst = new THREE.InstancedMesh(signPostGeo, signPostMat, 320);

    const signKinds = [
      'stop',
      'speed_30',
      'speed_50',
      'speed_90',
      'curve_warn',
      'snow_chains',
      'rail_150',
      'rail_100',
      'rail_50',
      'rail_crossbuck',
    ] as const;
    const signInstByKind = new Map<string, THREE.InstancedMesh>();
    const signTextures: THREE.CanvasTexture[] = [];
    for (const sk of signKinds) {
      const tex = createSignTexture(sk, maxAniso);
      signTextures.push(tex);
      const sm = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.15,
        side: THREE.DoubleSide,
        roughness: 0.55,
      });
      const inst = new THREE.InstancedMesh(signPlaneGeo, sm, 80);
      inst.count = 0;
      inst.frustumCulled = false;
      detailGroup.add(inst);
      signInstByKind.set(sk, inst);
    }

    const semaforBodyGeo = new THREE.BoxGeometry(0.06, 0.18, 0.06);
    semaforBodyGeo.translate(0, 0.30, 0);
    const semaforBodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const semaforLensGeo = new THREE.SphereGeometry(0.025, 8, 6);
    semaforLensGeo.translate(0, 0.31, 0.035);
    const semaforLensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const semaforBodyInst = new THREE.InstancedMesh(semaforBodyGeo, semaforBodyMat, 64);
    const semaforLensInst = new THREE.InstancedMesh(semaforLensGeo, semaforLensMat, 64);

    const patchGeo = new THREE.BoxGeometry(0.32, 0.014, 0.44);
    const patchMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.35 });
    const patchInst = new THREE.InstancedMesh(patchGeo, patchMat, 260);

    const sandboxGeo = new THREE.BoxGeometry(0.18, 0.10, 0.14);
    sandboxGeo.translate(0.16, 0.05, 0);
    const sandboxMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.65 });
    const sandboxInst = new THREE.InstancedMesh(sandboxGeo, sandboxMat, 80);

    const shadowCasters = new Set<THREE.InstancedMesh>([
      conTrunkInst,
      conCrownInst,
      decTrunkInst,
      decCrownInst,
      houseWallInst,
      houseRoofInst,
      blocFloorInst,
      blocRoofInst,
      shopWallInst,
      shopRoofInst,
      churchWallInst,
      churchRoofInst,
      lampPostInst,
      poleInst,
    ]);

    const allInstanced = [
      conTrunkInst,
      conCrownInst,
      decTrunkInst,
      decCrownInst,
      houseWallInst,
      houseRoofInst,
      houseDoorInst,
      houseWinInst,
      houseTvWinInst,
      blocFloorInst,
      blocRoofInst,
      blocDoorInst,
      blocWinInst,
      blocTvWinInst,
      shopWallInst,
      shopRoofInst,
      shopAwningInst,
      shopWinInst,
      churchWallInst,
      churchRoofInst,
      lampPostInst,
      lampBulbInst,
      lampGlowInst,
      poleInst,
      elecBoxInst,
      pedCoatInst,
      pedHeadInst,
      drivewayInst,
      snowBankInst,
      snowFenceInst,
      delineatorInst,
      coneInst,
      signPostInst,
      semaforBodyInst,
      semaforLensInst,
      patchInst,
      sandboxInst,
    ];
    allInstanced.forEach((im) => {
      im.count = 0;
      im.frustumCulled = false;
      if (!isSoftwareGl && shadowCasters.has(im)) {
        im.castShadow = true;
        im.receiveShadow = true;
      }
      detailGroup.add(im);
    });

    // Wildlife pool (Bears & Deer)
    const wildlifeGroup = new THREE.Group();
    scene.add(wildlifeGroup);
    const bearPool: THREE.Group[] = [];
    const deerPool: THREE.Group[] = [];
    for (let i = 0; i < 8; i++) {
      const b = buildWildlifePrototype('bear');
      b.visible = false;
      wildlifeGroup.add(b);
      bearPool.push(b);
      const d = buildWildlifePrototype('deer');
      d.visible = false;
      wildlifeGroup.add(d);
      deerPool.push(d);
    }

    // Moving Traffic Pool (Cars + Police Cruisers + CNAIR Snowplows + Headlights/Taillights)
    const { carBodyGeo, carCabinGeo, snowplowGeo, headlightGeo, taillightGeo } = createVehicleGeometries();
    const carBodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45 });
    const carCabinMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.25 });
    const plowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 });
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });

    const MAX_CARS = 56;
    const MAX_PLOWS = 12;
    const carBodyInst = new THREE.InstancedMesh(carBodyGeo, carBodyMat, MAX_CARS);
    const carCabinInst = new THREE.InstancedMesh(carCabinGeo, carCabinMat, MAX_CARS);
    const plowInst = new THREE.InstancedMesh(snowplowGeo, plowMat, MAX_PLOWS);
    const hlInst = new THREE.InstancedMesh(headlightGeo, hlMat, MAX_CARS + MAX_PLOWS);
    const tlInst = new THREE.InstancedMesh(taillightGeo, tlMat, MAX_CARS + MAX_PLOWS);
    [carBodyInst, carCabinInst, plowInst, hlInst, tlInst].forEach((m) => {
      m.count = 0;
      m.frustumCulled = false;
      if (!isSoftwareGl && (m === carBodyInst || m === plowInst)) {
        m.castShadow = true;
      }
      scene.add(m);
    });
    const vehicles: MovingVehicle[] = [];
    const localVehicles: MovingVehicle[] = [];

    // 9 Clickable Landmarks
    const landmarkGroup = new THREE.Group();
    const interactables: THREE.Object3D[] = [];
    scene.add(landmarkGroup);
    const landmarkMeshes: { mesh: THREE.Group; landmark: BakedLandmark }[] = [];
    for (const lm of BAKED_LANDMARKS) {
      const lmMesh = buildLandmarkCompositeGroup(lm);
      landmarkGroup.add(lmMesh);
      landmarkMeshes.push({ mesh: lmMesh, landmark: lm });
      interactables.push(lmMesh);
    }

    // Starchiojd Secret: "catloverfroggie" Tuxedo Cat Rig
    const catRig = buildStarchiojdCatRig(maxAniso);
    const starchiojdMeta = DEFAULT_TOWN_META['Starchiojd'];
    const starchiojdXZ = latLonToWorldXZ(starchiojdMeta.lat, starchiojdMeta.lon);
    catRig.root.position.set(starchiojdXZ.x + 1.65, 45, starchiojdXZ.z + 1.35);
    catRig.root.userData.isCat = true;
    scene.add(catRig.root);
    interactables.push(catRig.root);

    // GPU-friendly Localized Weather Particles
    const SNOW_COUNT = 1200;
    const RAIN_COUNT = 900;
    const snowPositions = new Float32Array(SNOW_COUNT * 3);
    const rainPositions = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 2;
      snowPositions[i * 3 + 1] = Math.random();
      snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 2;
    }
    for (let i = 0; i < RAIN_COUNT; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * 2;
      rainPositions[i * 3 + 1] = Math.random();
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({ color: 0xf8fafc, size: 0.35, transparent: true, opacity: 0.85, depthWrite: false });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.frustumCulled = false;
    scene.add(snowPoints);

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.28, transparent: true, opacity: 0.7, depthWrite: false });
    const rainPoints = new THREE.Points(rainGeo, rainMat);
    rainPoints.frustumCulled = false;
    scene.add(rainPoints);

    // Valley Mist Puffs
    const fogTowns = ['Brasov', 'Intorsura Buzaului', 'Starchiojd', 'Comarnic', 'Busteni'];
    const mistPuffs: { sprite: THREE.Sprite; x: number; z: number }[] = [];
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = 64;
    mistCanvas.height = 64;
    const mCtx = mistCanvas.getContext('2d')!;
    const grad = mCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(216, 228, 244, 0.42)');
    grad.addColorStop(1, 'rgba(216, 228, 244, 0.0)');
    mCtx.fillStyle = grad;
    mCtx.fillRect(0, 0, 64, 64);
    const mistTex = new THREE.CanvasTexture(mistCanvas);
    mistTex.colorSpace = THREE.SRGBColorSpace;
    const mistMat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0.5, depthWrite: false });
    for (const tk of fogTowns) {
      const m = DEFAULT_TOWN_META[tk];
      if (!m) continue;
      const { x, z } = latLonToWorldXZ(m.lat, m.lon);
      const sp = new THREE.Sprite(mistMat);
      sp.scale.set(220, 42, 1);
      sp.position.set(x, 60, z);
      scene.add(sp);
      mistPuffs.push({ sprite: sp, x, z });
    }

    let worldAssets: GeoWorldAssets | null = null;
    let lastChunkKeySig = '';
    let lastDetailGen = -1;
    let detailFetchToken = 0;
    let uiSyncAccum = 1.0;

    const syncWeatherTexture = () => {
      const p = propsRef.current;
      const grid = p.grid;
      if (!grid) return;
      const frame = p.timelineFrame;
      const snowpack = frame?.snowpack_cm || grid.snowpack_cm;
      const snowCm = frame?.snow_cm || grid.snow_p50_cm;
      const rainMm = frame?.rain_mm || grid.rain_mm;
      const refTownElev = DEFAULT_TOWN_META[p.selectedTown]?.elev_m ?? 600;

      const buf = weatherTex.image.data as Uint8Array;
      const H = grid.H;
      const W = grid.W;
      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          const i = (r * W + c) * 4;
          const packVal = readFieldCell(snowpack, r, c, W);
          const freshVal = readFieldCell(snowCm, r, c, W);
          const rainVal = readFieldCell(rainMm, r, c, W);
          const cellElev = grid.elev_m[r]?.[c] ?? refTownElev;
          const tVal = p.snapshot.T - (cellElev - refTownElev) * 0.0065;
          buf[i] = Math.max(0, Math.min(255, Math.round((packVal / 120) * 255)));
          buf[i + 1] = Math.max(0, Math.min(255, Math.round((freshVal / 8) * 255)));
          buf[i + 2] = Math.max(0, Math.min(255, Math.round((rainVal / 12) * 255)));
          buf[i + 3] = Math.max(0, Math.min(255, Math.round(((tVal + 25) / 50) * 255)));
        }
      }
      weatherTex.needsUpdate = true;

      sharedUniforms.uShowContours.value = p.showContours ? 1.0 : 0.0;
      sharedUniforms.uLayerMode.value = p.terrainLayer === 'snow' ? 1.0 : p.terrainLayer === 'elev' ? 2.0 : 0.0;
    };
    syncWeatherTexRef.current = syncWeatherTexture;

    const activeChunks = new Map<string, ChunkDetailBundle>();
    const activeSemaforCoords: { x: number; y: number; z: number; yaw: number; phase: number }[] = [];
    const activeStopCoords: { x: number; z: number }[] = [];
    const activeLampCoords: number[] = [];

    const windowToneHex = (tone: number): number => {
      if (tone === 0) return 0xffdf9e; // warm tungsten
      if (tone === 1) return 0xffa73b; // deep amber
      if (tone === 2) return 0xffc6a8; // soft peach
      if (tone === 3) return 0xffe4b5; // living room warm beside TV
      return 0x1e293b; // unlit dark glass
    };

    const applyActiveChunksToInstancedMeshes = (dem: DemBuffer) => {
      const grid = propsRef.current.grid;
      const frame = propsRef.current.timelineFrame;
      const packField = frame?.snowpack_cm || grid?.snowpack_cm;

      let conCount = 0;
      let decCount = 0;
      let houseCount = 0;
      let blocFloorCount = 0;
      let blocCount = 0;
      let shopCount = 0;
      const shopSignCounts = [0, 0, 0];
      const graffitiCounts = [0, 0, 0];
      let churchCount = 0;
      let lampCount = 0;
      let poleCount = 0;
      let elecCount = 0;
      let driveCount = 0;
      let bankCount = 0;
      let fenceCount = 0;
      let delinCount = 0;
      let coneCount = 0;
      let postCount = 0;
      let semaforCount = 0;
      let patchCount = 0;
      let sandboxCount = 0;
      const signCounts = new Map<string, number>();
      signKinds.forEach((sk) => signCounts.set(sk, 0));
      activeSemaforCoords.length = 0;
      activeStopCoords.length = 0;
      activeLampCoords.length = 0;
      activePedestrians.length = 0;

      const wirePositions: number[] = [];

      let bearIdx = 0;
      let deerIdx = 0;
      bearPool.forEach((b) => (b.visible = false));
      deerPool.forEach((d) => (d.visible = false));

      activeChunks.forEach((bundle) => {
        for (const t of bundle.trees) {
          _scale.setScalar(t.scale);
          _quat.setFromAxisAngle(_up, t.yaw);
          _v3a.set(t.x, t.y - 0.02, t.z);
          _m4.compose(_v3a, _quat, _scale);
          _col.setHex(t.tintHex);

          if (t.species === 'conifer') {
            if (conCount < MAX_TREES) {
              conTrunkInst.setMatrixAt(conCount, _m4);
              conCrownInst.setMatrixAt(conCount, _m4);
              conCrownInst.setColorAt(conCount, _col);
              conCount++;
            }
          } else if (decCount < MAX_TREES) {
            decTrunkInst.setMatrixAt(decCount, _m4);
            decCrownInst.setMatrixAt(decCount, _m4);
            decCrownInst.setColorAt(decCount, _col);
            decCount++;
          }
        }

        for (const h of bundle.houses) {
          _quat.setFromAxisAngle(_up, h.yaw);
          const cY = groundHeightAt(dem, h.x, h.z);
          const sY1 = groundHeightAt(dem, h.x + 0.32, h.z + 0.32);
          const sY2 = groundHeightAt(dem, h.x - 0.32, h.z - 0.32);
          const groundY = Math.max(cY, Math.max(sY1, sY2) - 0.08);

          if (h.buildingType === 'church' || h.isChurch) {
            if (churchCount < MAX_CHURCHES) {
              _scale.setScalar(h.scale);
              _v3a.set(h.x, groundY, h.z);
              _m4.compose(_v3a, _quat, _scale);
              _col.setHex(h.wallColorHex);
              churchWallInst.setMatrixAt(churchCount, _m4);
              churchWallInst.setColorAt(churchCount, _col);
              _col.setHex(h.roofColorHex);
              churchRoofInst.setMatrixAt(churchCount, _m4);
              churchRoofInst.setColorAt(churchCount, _col);
              churchCount++;
            }
          } else if (h.buildingType === 'bloc') {
            if (blocCount < MAX_BLOCS) {
              const floors = Math.max(4, Math.min(8, h.floors || 5));
              const floorStepY = 0.29 * h.scale;
              _scale.setScalar(h.scale);
              _v3a.set(h.x, groundY, h.z);
              _m4.compose(_v3a, _quat, _scale);
              blocDoorInst.setMatrixAt(blocCount, _m4);

              _v3a.set(h.x, groundY + floors * floorStepY, h.z);
              _m4.compose(_v3a, _quat, _scale);
              _col.setHex(h.roofColorHex);
              blocRoofInst.setMatrixAt(blocCount, _m4);
              blocRoofInst.setColorAt(blocCount, _col);
              blocCount++;

              for (let fl = 0; fl < floors; fl++) {
                if (blocFloorCount >= MAX_BLOC_FLOORS) break;
                _v3a.set(h.x, groundY + fl * floorStepY, h.z);
                _m4.compose(_v3a, _quat, _scale);
                _col.setHex(h.wallColorHex);
                blocFloorInst.setMatrixAt(blocFloorCount, _m4);
                blocFloorInst.setColorAt(blocFloorCount, _col);

                const flTone = (h.windowTone + fl) % 5;
                _col.setHex(windowToneHex(flTone));
                blocWinInst.setMatrixAt(blocFloorCount, _m4);
                blocWinInst.setColorAt(blocFloorCount, _col);

                if (h.hasTvLight && fl % 2 === 0) {
                  blocTvWinInst.setMatrixAt(blocFloorCount, _m4);
                } else {
                  _scale.setScalar(0);
                  _m4.compose(_v3a, _quat, _scale);
                  blocTvWinInst.setMatrixAt(blocFloorCount, _m4);
                  _scale.setScalar(h.scale);
                }
                blocFloorCount++;
              }

              // Subtle ground-floor graffiti on urban apartment blocks
              if (h.hasGraffiti) {
                const gVariant = Math.floor(h.litSeed * 3) % 3;
                if (graffitiCounts[gVariant] < MAX_GRAFFITI) {
                  const sideN = new THREE.Vector3(0, 0, 0.445 * h.scale).applyQuaternion(_quat);
                  _v3a.set(h.x + sideN.x, groundY + 0.04, h.z + sideN.z);
                  _scale.setScalar(h.scale);
                  _m4.compose(_v3a, _quat, _scale);
                  graffitiInsts[gVariant].setMatrixAt(graffitiCounts[gVariant]++, _m4);
                }
              }
            }
          } else if (h.buildingType === 'shop') {
            if (shopCount < MAX_SHOPS) {
              _scale.setScalar(h.scale);
              _v3a.set(h.x, groundY, h.z);
              _m4.compose(_v3a, _quat, _scale);
              _col.setHex(h.wallColorHex);
              shopWallInst.setMatrixAt(shopCount, _m4);
              shopWallInst.setColorAt(shopCount, _col);
              _col.setHex(h.roofColorHex);
              shopRoofInst.setMatrixAt(shopCount, _m4);
              shopRoofInst.setColorAt(shopCount, _col);
              shopAwningInst.setMatrixAt(shopCount, _m4);
              _col.setHex(0xffe7a3);
              shopWinInst.setMatrixAt(shopCount, _m4);
              shopWinInst.setColorAt(shopCount, _col);

              const sk = h.shopKind ?? 0;
              if (shopSignCounts[sk] < MAX_SHOPS) {
                shopSignInsts[sk].setMatrixAt(shopSignCounts[sk]++, _m4);
              }
              shopCount++;
            }
          } else if (houseCount < MAX_HOUSES) {
            _scale.setScalar(h.scale);
            _v3a.set(h.x, groundY, h.z);
            _m4.compose(_v3a, _quat, _scale);
            _col.setHex(h.wallColorHex);
            houseWallInst.setMatrixAt(houseCount, _m4);
            houseWallInst.setColorAt(houseCount, _col);
            _col.setHex(h.roofColorHex);
            houseRoofInst.setMatrixAt(houseCount, _m4);
            houseRoofInst.setColorAt(houseCount, _col);
            houseDoorInst.setMatrixAt(houseCount, _m4);

            _col.setHex(windowToneHex(h.windowTone ?? 0));
            houseWinInst.setMatrixAt(houseCount, _m4);
            houseWinInst.setColorAt(houseCount, _col);

            if (h.hasTvLight) {
              houseTvWinInst.setMatrixAt(houseCount, _m4);
            } else {
              _scale.setScalar(0);
              _m4.compose(_v3a, _quat, _scale);
              houseTvWinInst.setMatrixAt(houseCount, _m4);
              _scale.setScalar(h.scale);
            }
            houseCount++;

            const localPack = grid ? sampleScalarField(packField, h.x, h.z, grid.H, grid.W) : 0;
            if (localPack >= 2.0 && driveCount < MAX_HOUSES) {
              const dyaw = Math.atan2(h.drivewayDirX, h.drivewayDirZ);
              _quat.setFromAxisAngle(_up, dyaw);
              _scale.set(1, 1, 1);
              const dx = h.x + h.drivewayDirX * 0.55;
              const dz = h.z + h.drivewayDirZ * 0.55;
              const dy = groundHeightAt(dem, dx, dz) + 0.025;
              _v3a.set(dx, dy, dz);
              _m4.compose(_v3a, _quat, _scale);
              drivewayInst.setMatrixAt(driveCount++, _m4);

              const rx = Math.cos(dyaw);
              const rz = -Math.sin(dyaw);
              for (const s of [-0.30, 0.30]) {
                if (bankCount < MAX_HOUSES * 2) {
                  _v3a.set(dx + rx * s, dy + 0.025, dz + rz * s);
                  _m4.compose(_v3a, _quat, _scale);
                  snowBankInst.setMatrixAt(bankCount++, _m4);
                }
              }
            }
          }
        }

        for (const pr of bundle.props) {
          _scale.set(1, 1, 1);
          _quat.setFromAxisAngle(_up, pr.yaw);
          _v3a.set(pr.x, pr.y, pr.z);
          _m4.compose(_v3a, _quat, _scale);

          if (pr.kind === 'streetlamp') {
            if (lampCount < MAX_LAMPS) {
              lampPostInst.setMatrixAt(lampCount, _m4);
              lampBulbInst.setMatrixAt(lampCount, _m4);
              lampGlowInst.setMatrixAt(lampCount, _m4);
              activeLampCoords.push(pr.x, pr.y, pr.z);
              lampCount++;
            }
          } else if (pr.kind === 'utility_pole') {
            if (poleCount < MAX_POLES) poleInst.setMatrixAt(poleCount++, _m4);
          } else if (pr.kind === 'elec_box') {
            if (elecCount < MAX_ELEC) elecBoxInst.setMatrixAt(elecCount++, _m4);
          } else if (pr.kind === 'delineator') {
            if (delinCount < 700) delineatorInst.setMatrixAt(delinCount++, _m4);
          } else if (pr.kind === 'cone_v6') {
            if (coneCount < 240) coneInst.setMatrixAt(coneCount++, _m4);
          } else if (pr.kind === 'road_patch') {
            if (patchCount < 260) {
              _v3a.set(pr.x, pr.y + 0.045, pr.z);
              _m4.compose(_v3a, _quat, _scale);
              patchInst.setMatrixAt(patchCount++, _m4);
            }
          } else if (pr.kind === 'snow_fence') {
            const localPack = grid ? sampleScalarField(packField, pr.x, pr.z, grid.H, grid.W) : 0;
            if (localPack >= 2.5 && fenceCount < 320) {
              snowFenceInst.setMatrixAt(fenceCount++, _m4);
            }
          } else if (pr.kind === 'traffic_signals') {
            if (semaforCount < 64) {
              signPostInst.setMatrixAt(postCount < 320 ? postCount++ : 319, _m4);
              semaforBodyInst.setMatrixAt(semaforCount, _m4);
              semaforLensInst.setMatrixAt(semaforCount, _m4);
              activeSemaforCoords.push({ x: pr.x, y: pr.y, z: pr.z, yaw: pr.yaw, phase: pr.phase });
              semaforCount++;
            }
          } else if (pr.kind in Object.fromEntries(signKinds.map((k) => [k, true]))) {
            if (pr.kind === 'stop') activeStopCoords.push({ x: pr.x, z: pr.z });
            const inst = signInstByKind.get(pr.kind);
            const cur = signCounts.get(pr.kind) ?? 0;
            if (inst && cur < 80) {
              inst.setMatrixAt(cur, _m4);
              signCounts.set(pr.kind, cur + 1);
              if (postCount < 320) signPostInst.setMatrixAt(postCount++, _m4);
              if (pr.kind === 'snow_chains' && sandboxCount < 80) {
                sandboxInst.setMatrixAt(sandboxCount++, _m4);
              }
            }
          }
        }

        for (const w of bundle.wires || []) {
          wirePositions.push(w.ax, w.ay, w.az, w.bx, w.by, w.bz);
        }

        for (const ped of bundle.pedestrians || []) {
          if (activePedestrians.length < MAX_PEDESTRIANS) {
            activePedestrians.push(ped);
          }
        }

        for (const w of bundle.wildlife) {
          if (w.kind === 'bear' && bearIdx < bearPool.length) {
            const mesh = bearPool[bearIdx++];
            mesh.position.set(w.x, w.y, w.z);
            mesh.rotation.y = w.yaw;
            mesh.scale.setScalar(w.scale);
            mesh.visible = true;
          } else if (w.kind === 'deer' && deerIdx < deerPool.length) {
            const mesh = deerPool[deerIdx++];
            mesh.position.set(w.x, w.y, w.z);
            mesh.rotation.y = w.yaw;
            mesh.scale.setScalar(w.scale);
            mesh.visible = true;
          }
        }
      });

      conTrunkInst.count = conCount;
      conCrownInst.count = conCount;
      decTrunkInst.count = decCount;
      decCrownInst.count = decCount;
      houseWallInst.count = houseCount;
      houseRoofInst.count = houseCount;
      houseDoorInst.count = houseCount;
      houseWinInst.count = houseCount;
      houseTvWinInst.count = houseCount;
      blocFloorInst.count = blocFloorCount;
      blocRoofInst.count = blocCount;
      blocDoorInst.count = blocCount;
      blocWinInst.count = blocFloorCount;
      blocTvWinInst.count = blocFloorCount;
      shopWallInst.count = shopCount;
      shopRoofInst.count = shopCount;
      shopAwningInst.count = shopCount;
      shopWinInst.count = shopCount;
      shopSignInsts.forEach((im, idx) => {
        im.count = shopSignCounts[idx];
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
      });
      graffitiInsts.forEach((im, idx) => {
        im.count = graffitiCounts[idx];
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
      });
      churchWallInst.count = churchCount;
      churchRoofInst.count = churchCount;
      lampPostInst.count = lampCount;
      lampBulbInst.count = lampCount;
      lampGlowInst.count = lampCount;
      poleInst.count = poleCount;
      elecBoxInst.count = elecCount;
      drivewayInst.count = driveCount;
      snowBankInst.count = bankCount;
      snowFenceInst.count = fenceCount;
      delineatorInst.count = delinCount;
      coneInst.count = coneCount;
      signPostInst.count = postCount;
      semaforBodyInst.count = semaforCount;
      semaforLensInst.count = semaforCount;
      patchInst.count = patchCount;
      sandboxInst.count = sandboxCount;

      wireLines.geometry.dispose();
      const wGeo = new THREE.BufferGeometry();
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePositions, 3));
      wireLines.geometry = wGeo;

      signKinds.forEach((sk) => {
        const inst = signInstByKind.get(sk);
        if (inst) {
          inst.count = signCounts.get(sk) ?? 0;
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
        }
      });

      allInstanced.forEach((im) => {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
      });
    };

    const streamChunksForCamera = async (cx: number, cz: number, lod: 'macro' | 'mid' | 'close') => {
      if (!worldAssets || disposed) return;
      if (lod === 'macro') {
        detailGroup.visible = false;
        wildlifeGroup.visible = false;
        localChunkRoadGroup.visible = false;
        localVehicles.length = 0;
        return;
      }

      detailGroup.visible = true;
      wildlifeGroup.visible = true;
      localChunkRoadGroup.visible = true;

      if (!worldAssets.localRoadsLoaded && worldAssets.loadLocalRoadsNearChunk) {
        await worldAssets.loadLocalRoadsNearChunk(cx, cz);
      }

      const radius = lod === 'close' ? 1 : 2;
      const gen = propsRef.current.detailGen;
      const targetKeys: { cx: number; cz: number; id: string }[] = [];
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const ncx = Math.max(0, Math.min(DETAIL_CHUNKS_X - 1, cx + dx));
          const ncz = Math.max(0, Math.min(DETAIL_CHUNKS_Z - 1, cz + dz));
          const id = `${ncx}_${ncz}`;
          if (!targetKeys.some((k) => k.id === id)) {
            targetKeys.push({ cx: ncx, cz: ncz, id });
          }
        }
      }

      const keySig = `${gen}:${lod}:${targetKeys.map((k) => k.id).join(',')}`;
      if (keySig === lastChunkKeySig) return;
      lastChunkKeySig = keySig;
      const myToken = ++detailFetchToken;

      const loadedBundles = await Promise.all(
        targetKeys.map((k) =>
          getOrGenerateChunkDetails({
            gen,
            cx: k.cx,
            cz: k.cz,
            bucket: worldAssets!.chunks.get(k.id),
            majorRoads: worldAssets!.majorRoadsAll,
            dem: worldAssets!.dem,
            landcover: worldAssets!.landcover,
          })
        )
      );

      if (disposed || myToken !== detailFetchToken) return;
      activeChunks.clear();
      loadedBundles.forEach((b) => activeChunks.set(`${b.cx}_${b.cz}`, b));
      applyActiveChunksToInstancedMeshes(worldAssets.dem);

      // Rebuild local roads + seed local town vehicles
      while (localChunkRoadGroup.children.length > 0) {
        const ch = localChunkRoadGroup.children.pop() as THREE.Mesh;
        ch.geometry?.dispose();
      }

      const localPaved: { ptsXZ: Float32Array; halfWidth: number; yOffset: number; colorHex: number }[] = [];
      const localDirt: { ptsXZ: Float32Array; halfWidth: number; yOffset: number; colorHex: number }[] = [];
      const localDrivePool: RoadPolylineFeature[] = [];
      const seenRoadIds = new Set<string | number>();

      for (const k of targetKeys) {
        const bucket = worldAssets.chunks.get(k.id);
        if (!bucket) continue;
        for (const r of bucket.roadsLocal) {
          if (seenRoadIds.has(r.id)) continue;
          seenRoadIds.add(r.id);
          if (r.ptsXZ.length >= 4) localDrivePool.push(r);
          const isDirt = r.surface === 'dirt' || r.surface === 'gravel' || r.kind === 'track';
          const targetArr = isDirt ? localDirt : localPaved;
          const colHex = r.surface === 'dirt' ? 0x6b533c : r.surface === 'gravel' ? 0x76736c : 0x353b44;
          targetArr.push({ ptsXZ: r.ptsXZ, halfWidth: r.kind === 'track' ? 0.16 : 0.25, yOffset: 0.032, colorHex: colHex });
        }
      }

      if (localPaved.length > 0) {
        localChunkRoadGroup.add(new THREE.Mesh(buildDrapedRibbonGeometry(localPaved, worldAssets.dem, 4.0), roadMat));
      }
      if (localDirt.length > 0) {
        localChunkRoadGroup.add(new THREE.Mesh(buildDrapedRibbonGeometry(localDirt, worldAssets.dem, 4.0), dirtRoadMat));
      }

      // Seed local street traffic right around the camera's active town!
      localVehicles.length = 0;
      const localPalette = [0xf8fafc, 0x3b82f6, 0xef4444, 0x475569, 0xf59e0b, 0x10b981, 0x0f172a];
      for (let i = 0; i < Math.min(18, localDrivePool.length * 2) && localDrivePool.length > 0; i++) {
        const r = localDrivePool[i % localDrivePool.length];
        const isPol = i % 7 === 0;
        localVehicles.push({
          roadPts: r.ptsXZ,
          segIdx: Math.floor(i % Math.max(1, r.ptsXZ.length / 2 - 1)),
          segT: (i * 0.23) % 1,
          dir: i % 2 === 0 ? 1 : -1,
          speed: 1.05 + (i % 3) * 0.18,
          isPlow: false,
          isPolice: isPol,
          colorHex: isPol ? 0xf8fafc : localPalette[i % localPalette.length],
          laneOffset: i % 2 === 0 ? 0.12 : -0.12,
          stopHoldSec: 0,
          isLocal: true,
        });
      }
    };

    rebuildDetailsRef.current = () => {
      lastChunkKeySig = '';
    };

    // Bootstrap Geospatial World (Real /geo/ DEM + Landcover + Vector Layers)
    (async () => {
      const fallbackGrid = propsRef.current.grid;
      if (!fallbackGrid) return;
      const assets = await loadGeoWorldAssets(fallbackGrid);
      if (disposed) return;
      worldAssets = assets;
      demRef.current = assets.dem;
      setGeoSource(assets.sourceMode);

      const lcImg = new Uint8Array(assets.landcover.data.buffer.slice(0));
      const lcTex = createLandcoverDataTexture(assets.landcover.width, assets.landcover.height, new Uint8ClampedArray(lcImg));
      const oldLc = landcoverTex;
      terrainMat.onBeforeCompile = ((origFn) => (shader, r) => {
        origFn(shader, r);
        shader.uniforms.uLandcoverTex.value = lcTex;
      })(terrainMat.onBeforeCompile);
      terrainMat.needsUpdate = true;
      oldLc.dispose();

      // Build 12 x 10 Terrain Tiles (18x18 low-LOD, 54x54 high-LOD with stitchStep=3)
      for (let tz = 0; tz < TERRAIN_TILES_Z; tz++) {
        for (let tx = 0; tx < TERRAIN_TILES_X; tx++) {
          const lowGeo = buildTerrainTileGeometry(assets.dem, tx, tz, 18, 18);
          const mesh = new THREE.Mesh(lowGeo, terrainMat);
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = !isSoftwareGl;
          terrainGroup.add(mesh);
          const cx = ((tx + 0.5) / TERRAIN_TILES_X - 0.5) * WORLD_WIDTH;
          const cz = ((tz + 0.5) / TERRAIN_TILES_Z - 0.5) * WORLD_DEPTH;
          tileMeshes.push({ tx, tz, cx, cz, mesh, lod: 'low', lowGeo });
        }
      }

      // Build Major Draped Roads, Lane Markings, Railways & Narrow Valley Rivers
      const majorRibbons = assets.majorRoadsAll.map((r) => ({
        ptsXZ: r.ptsXZ,
        halfWidth: r.kind === 'motorway' ? 0.58 : r.kind === 'trunk' || r.kind === 'primary' ? 0.42 : 0.30,
        yOffset: 0.045,
        colorHex: r.surface === 'gravel' ? 0x6b6862 : 0x2c323b,
      }));
      if (majorRibbons.length > 0) {
        const mRoadMesh = new THREE.Mesh(buildDrapedRibbonGeometry(majorRibbons, assets.dem, 6.5), roadMat);
        mRoadMesh.receiveShadow = !isSoftwareGl;
        roadGroup.add(mRoadMesh);
      }

      const laneLines = assets.majorRoadsAll
        .filter((r) => r.kind === 'motorway' || r.kind === 'trunk' || r.kind === 'primary')
        .map((r) => ({
          ptsXZ: r.ptsXZ,
          halfWidth: r.kind === 'motorway' ? 0.06 : 0.036,
          yOffset: 0.062,
          colorHex: r.kind === 'motorway' ? 0xfacc15 : 0xe2e8f0,
        }));
      if (laneLines.length > 0) {
        roadGroup.add(new THREE.Mesh(buildDrapedRibbonGeometry(laneLines, assets.dem, 8.0), roadMarkingMat));
      }

      const railRibbons = assets.railwaysAll.map((r) => ({
        ptsXZ: r.ptsXZ,
        halfWidth: 0.22,
        yOffset: 0.055,
        colorHex: 0x475569,
      }));
      if (railRibbons.length > 0) {
        roadGroup.add(new THREE.Mesh(buildDrapedRibbonGeometry(railRibbons, assets.dem, 7.5), railMat));
      }

      const waterGeo = buildWaterBodiesGeometry(assets, assets.dem);
      if (waterGeo.attributes.position && waterGeo.attributes.position.count > 0) {
        roadGroup.add(new THREE.Mesh(waterGeo, waterMat));
      }

      // Ground Landmarks & Starchiojd Cat
      for (const item of landmarkMeshes) {
        const { x, z } = latLonToWorldXZ(item.landmark.lat, item.landmark.lon);
        const offsetX = item.landmark.id === 'starchiojd' ? -3.8 : 0;
        const offsetZ = item.landmark.id === 'starchiojd' ? -3.4 : 0;
        const y = groundHeightAt(assets.dem, x + offsetX, z + offsetZ);
        item.mesh.position.set(x + offsetX, y, z + offsetZ);
        item.mesh.scale.setScalar(8);
      }
      const catY = groundHeightAt(assets.dem, catRig.root.position.x, catRig.root.position.z);
      catRig.root.position.y = catY + 0.01;

      // Seed Moving Vehicles on major roads
      const carPalette = [0xe2e8f0, 0x3b82f6, 0xef4444, 0x475569, 0x10b981, 0xf59e0b, 0x0f172a];
      const eligibleRoads: RoadPolylineFeature[] = assets.majorRoadsAll.filter((r) => r.ptsXZ.length >= 6);
      for (let i = 0; i < MAX_CARS - 18 && eligibleRoads.length > 0; i++) {
        const r = eligibleRoads[i % eligibleRoads.length];
        const isPol = i % 9 === 0;
        vehicles.push({
          roadPts: r.ptsXZ,
          segIdx: Math.floor((i * 7) % Math.max(1, r.ptsXZ.length / 2 - 1)),
          segT: (i * 0.17) % 1,
          dir: i % 2 === 0 ? 1 : -1,
          speed: r.kind === 'motorway' ? 3.1 : 1.85 + (i % 3) * 0.25,
          isPlow: false,
          isPolice: isPol,
          colorHex: isPol ? 0xf8fafc : carPalette[i % carPalette.length],
          laneOffset: i % 2 === 0 ? 0.16 : -0.16,
          stopHoldSec: 0,
        });
      }
      for (let i = 0; i < MAX_PLOWS && eligibleRoads.length > 0; i++) {
        const r = eligibleRoads[(i * 2) % eligibleRoads.length];
        vehicles.push({
          roadPts: r.ptsXZ,
          segIdx: Math.floor((i * 5) % Math.max(1, r.ptsXZ.length / 2 - 1)),
          segT: (i * 0.31) % 1,
          dir: i % 2 === 0 ? 1 : -1,
          speed: 1.4,
          isPlow: true,
          isPolice: false,
          colorHex: 0xf97316,
          laneOffset: i % 2 === 0 ? 0.18 : -0.18,
          stopHoldSec: 0,
        });
      }

      syncWeatherTexture();
      camCtrl.setImmediateOverview();

      // Fly gracefully to the random pre-picked startup locality with a scenic oblique valley/ridge angle
      if (!userMovedCamera) {
        const startTown = propsRef.current.selectedTown;
        const m = DEFAULT_TOWN_META[startTown];
        if (m) {
          const { x, z } = latLonToWorldXZ(m.lat, m.lon);
          camCtrl.flyTo(x, z, m.elev_m > 1600 ? 95 : 38, m.elev_m > 1600 ? 0.65 : 0.24);
        }
      }
      uiSyncAccum = 1.0;

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    })();

    syncCameraRef.current = (req: CameraActionRequest) => {
      userMovedCamera = true;
      if (req.type === 'reset') {
        camCtrl.flyTo(0, 350, 11200, 0.06);
      } else if (req.type === 'panorama') {
        camCtrl.flyTo(-450, 200, 5400, 0.65);
      } else if (req.type === 'starchiojd') {
        const st = DEFAULT_TOWN_META['Starchiojd'];
        const { x, z } = latLonToWorldXZ(st.lat, st.lon);
        camCtrl.flyTo(x + 1.65, z + 1.35, 9.5, 0.52);
      } else if (req.type === 'town' && req.townKey) {
        const m = DEFAULT_TOWN_META[req.townKey];
        if (m) {
          const { x, z } = latLonToWorldXZ(m.lat, m.lon);
          camCtrl.flyTo(x, z, m.elev_m > 1600 ? 95 : 38, m.elev_m > 1600 ? 0.65 : 0.24);
        }
      } else if (req.type === 'zoomIn') {
        camCtrl.applyZoomStep('in');
      } else if (req.type === 'zoomOut') {
        camCtrl.applyZoomStep('out');
      }
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactables, true);
      if (hits.length > 0) {
        let cur: THREE.Object3D | null = hits[0].object;
        while (cur) {
          if (cur.userData.isCat && catRig.root.visible) {
            propsRef.current.onCatClick();
            return;
          }
          if (cur.userData.landmark) {
            propsRef.current.onSelectLandmark(cur.userData.landmark as BakedLandmark);
            return;
          }
          cur = cur.parent;
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 85);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 85);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const clock = new THREE.Clock();
    let prevLod: 'macro' | 'mid' | 'close' = 'macro';
    let prevCatVis = false;
    let lastShadowHalfSpan = 0;

    const tick = () => {
      if (disposed || !renderLoopActive) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.elapsedTime;
      sharedUniforms.uTime.value = elapsed;

      const { dist } = camCtrl.update(dt);
      const nextLod: 'macro' | 'mid' | 'close' = dist < 56 ? 'close' : dist < 950 ? 'mid' : 'macro';

      // Keep skyDome & stars locked around camera so sky never clips into a black hole
      skyDome.position.copy(camera.position);
      starField.position.copy(camera.position);

      // Physically grounded Europe/Bucharest Winter Day-Night Cycle (Sunrise ~07:45, Sunset ~16:40)
      const p = propsRef.current;
      const hr = getBucharestDecimalHour(p.activeTimeUtc);

      let nightMix = 0;
      let duskMix = 0;
      if (hr >= 17.35 || hr <= 6.65) {
        nightMix = 1.0;
      } else if (hr > 15.9 && hr < 17.35) {
        const u = (hr - 15.9) / 1.45;
        nightMix = u * u * (3 - 2 * u);
        duskMix = Math.sin(u * Math.PI);
      } else if (hr > 6.65 && hr < 8.05) {
        const u = 1.0 - (hr - 6.65) / 1.4;
        nightMix = u * u * (3 - 2 * u);
        duskMix = Math.sin(u * Math.PI);
      }

      // Compute directional light trajectory (Sun during day, Moon during night)
      if (nightMix < 0.85) {
        const dayPhase = Math.max(0.02, Math.min(0.98, (hr - 7.0) / 10.2));
        const sunAz = (dayPhase - 0.5) * Math.PI * 0.92;
        const sunEl = 0.14 + Math.sin(dayPhase * Math.PI) * 0.42;
        skyUniforms.sunDir.value.set(Math.sin(sunAz), sunEl, Math.cos(sunAz) * 0.72).normalize();
      } else {
        skyUniforms.sunDir.value.set(-0.48, 0.58, 0.36).normalize();
      }

      if (p.chaletMode) {
        _cTop.setHex(0x161224);
        _cHor.setHex(0x2a2942);
        _cFog.setHex(0x222238);
        _cSun.setHex(0xffc98a);
        dirLight.intensity = 0.28;
        hemiLight.intensity = 0.12;
        hemiLight.color.setHex(0x2b3e68);
        hemiLight.groundColor.setHex(0x0c111e);
        scene.environmentIntensity = 0.04;
        renderer.toneMappingExposure = 0.90;
        skyUniforms.duskWarmth.value = 0.45;
      } else {
        // Blend Day -> Dusk -> Deep Indigo Night smoothly (low linear ambient at night so moonlit snow stays deep indigo & lights glow)
        _cTop.setHex(0x3b6ca4).lerp(new THREE.Color(0x22385e), duskMix * 0.65).lerp(new THREE.Color(0x091122), nightMix);
        _cHor.setHex(0xd7e6f5).lerp(new THREE.Color(0x95a8c4), duskMix * 0.7).lerp(new THREE.Color(0x13223d), nightMix);
        _cFog.setHex(0xcbd9ea).lerp(new THREE.Color(0x8a9eb8), duskMix * 0.65).lerp(new THREE.Color(0x0f1c33), nightMix);
        _cSun.setHex(0xfff5e4).lerp(new THREE.Color(0xffbe88), duskMix * 0.75).lerp(new THREE.Color(0x5278ba), nightMix);

        dirLight.intensity = THREE.MathUtils.lerp(1.70, 0.22, nightMix) - duskMix * 0.16;
        hemiLight.intensity = THREE.MathUtils.lerp(0.84, 0.09, nightMix);
        hemiLight.color.setHex(0xdbeafe).lerp(new THREE.Color(0x1c3461), nightMix);
        hemiLight.groundColor.setHex(0x334155).lerp(new THREE.Color(0x070d1a), nightMix);
        scene.environmentIntensity = THREE.MathUtils.lerp(0.42, 0.03, nightMix);
        renderer.toneMappingExposure = THREE.MathUtils.lerp(1.06, 0.86, nightMix);
        skyUniforms.duskWarmth.value = duskMix;
      }

      skyUniforms.topColor.value.copy(_cTop);
      skyUniforms.horizonColor.value.copy(_cHor);
      fog.color.copy(_cFog);
      dirLight.color.copy(_cSun);
      renderer.setClearColor(_cFog, 1);

      const effectiveNight = p.chaletMode ? 0.88 : nightMix;
      starMat.opacity = Math.max(0, (effectiveNight - 0.35) / 0.65) * 0.92;
      starField.visible = starMat.opacity > 0.03;
      snowMat.opacity = THREE.MathUtils.lerp(0.85, 0.45, effectiveNight);

      const targ = camCtrl.controls.target;

      // Keep directional light & shadow frustum locked around camera target for sharp mountain & street shadows
      dirLight.target.position.copy(targ);
      dirLight.position.copy(targ).addScaledVector(skyUniforms.sunDir.value, 9500);
      if (dirLight.castShadow) {
        const wantSpan = Math.max(40, Math.min(5800, dist * 1.1));
        if (Math.abs(wantSpan - lastShadowHalfSpan) > wantSpan * 0.12) {
          lastShadowHalfSpan = wantSpan;
          dirLight.shadow.camera.left = -wantSpan;
          dirLight.shadow.camera.right = wantSpan;
          dirLight.shadow.camera.top = wantSpan;
          dirLight.shadow.camera.bottom = -wantSpan;
          dirLight.shadow.camera.updateProjectionMatrix();
        }
      }

      const lightsOn =
        p.chaletMode || effectiveNight > 0.28 || duskMix > 0.25 || p.snapshot.snowRate > 0.2 || p.snapshot.rainRate > 0.5;
      litWinMat.emissiveIntensity = p.chaletMode ? 2.1 : lightsOn ? 1.85 : 0.0;

      // Flickering blue-white living room TV light at dusk/night
      const tvFlicker = 0.72 + Math.sin(elapsed * 7.3) * 0.14 + Math.cos(elapsed * 13.1) * 0.14;
      tvWinMat.emissiveIntensity = lightsOn ? 1.95 * tvFlicker : 0.0;
      tvWinMat.color.setHex(lightsOn ? 0xdbeafe : 0x1e293b);

      lampBulbMat.emissiveIntensity = lightsOn ? 2.45 : 0.0;
      lampGlowMat.opacity = lightsOn ? (nextLod === 'close' ? 0.34 : 0.20) : 0.0;
      hlMat.color.setHex(lightsOn ? 0xfff8dc : 0x94a3b8);
      tlMat.color.setHex(lightsOn ? 0xff2b2b : 0x7f1d1d);
      graffitiInsts.forEach((im) => {
        im.visible = nextLod === 'close';
      });

      // Update Semafor (R-A-G cycling) and collect active red signals
      const redSignals: { x: number; z: number }[] = [];
      for (let i = 0; i < activeSemaforCoords.length; i++) {
        const sc = activeSemaforCoords[i];
        const cyc = (elapsed + sc.phase) % 9.0;
        if (cyc < 4.0) {
          _col.setHex(0x22c55e);
        } else if (cyc < 5.2) {
          _col.setHex(0xf59e0b);
        } else {
          _col.setHex(0xef4444);
          redSignals.push({ x: sc.x, z: sc.z });
        }
        semaforLensInst.setColorAt(i, _col);
      }
      if (semaforLensInst.instanceColor) semaforLensInst.instanceColor.needsUpdate = true;

      if (worldAssets) {
        const { cx, cz } = worldXZToChunk(targ.x, targ.z);
        if (p.detailGen !== lastDetailGen) {
          lastDetailGen = p.detailGen;
          lastChunkKeySig = '';
        }
        void streamChunksForCamera(cx, cz, nextLod);

        for (let i = 0; i < tileMeshes.length; i++) {
          const tm = tileMeshes[i];
          const d = Math.hypot(tm.cx - targ.x, tm.cz - targ.z);
          const wantHigh = dist < 1800 && d < 2200;
          if (wantHigh && tm.lod !== 'high') {
            if (!tm.highGeo) {
              tm.highGeo = buildTerrainTileGeometry(worldAssets.dem, tm.tx, tm.tz, 90, 90, 5);
            }
            tm.mesh.geometry = tm.highGeo;
            tm.lod = 'high';
          } else if (!wantHigh && tm.lod !== 'low') {
            tm.mesh.geometry = tm.lowGeo;
            tm.lod = 'low';
          }
        }

        const lmScale = Math.max(1.0, Math.min(9.5, dist * 0.0018));
        for (const lm of landmarkMeshes) {
          lm.mesh.scale.setScalar(lmScale);
        }

        const distToCat = Math.hypot(targ.x - catRig.root.position.x, targ.z - catRig.root.position.z);
        const showCat = nextLod === 'close' && distToCat < 60;
        catRig.root.visible = showCat;
        if (showCat) {
          catRig.torso.scale.y = 1.0 + Math.sin(elapsed * 2.4) * 0.04;
          catRig.tail.rotation.z = Math.sin(elapsed * 3.1) * 0.32;
          catRig.head.rotation.y = Math.sin(elapsed * 0.9) * 0.22;
          catRig.earL.rotation.x = Math.sin(elapsed * 5.2) > 0.92 ? 0.25 : 0;
        }

        // Animate Winter Pedestrians strolling sidewalks/shopfronts
        if (nextLod !== 'macro' && activePedestrians.length > 0) {
          const pScale = nextLod === 'close' ? 1.15 : 1.55;
          for (let i = 0; i < activePedestrians.length; i++) {
            const ped = activePedestrians[i];
            const distWalk = Math.max(0.5, Math.hypot(ped.bx - ped.ax, ped.bz - ped.az));
            const rawPhase = ((elapsed * ped.speed) / distWalk + ped.phase) % 2.0;
            const goingFwd = rawPhase < 1.0;
            const u = goingFwd ? rawPhase : 2.0 - rawPhase;
            const px = ped.ax + (ped.bx - ped.ax) * u;
            const pz = ped.az + (ped.bz - ped.az) * u;
            const py = groundHeightAt(worldAssets.dem, px, pz) + Math.abs(Math.sin(elapsed * 7.5 + ped.phase)) * 0.008;
            const yaw = Math.atan2((ped.bx - ped.ax) * (goingFwd ? 1 : -1), (ped.bz - ped.az) * (goingFwd ? 1 : -1));
            _quat.setFromAxisAngle(_up, yaw);
            _scale.setScalar(pScale);
            _v3a.set(px, py, pz);
            _m4.compose(_v3a, _quat, _scale);
            pedCoatInst.setMatrixAt(i, _m4);
            pedHeadInst.setMatrixAt(i, _m4);
            _col.setHex(ped.coatColorHex);
            pedCoatInst.setColorAt(i, _col);
          }
          pedCoatInst.count = activePedestrians.length;
          pedHeadInst.count = activePedestrians.length;
        } else {
          pedCoatInst.count = 0;
          pedHeadInst.count = 0;
        }
        pedCoatInst.instanceMatrix.needsUpdate = true;
        if (pedCoatInst.instanceColor) pedCoatInst.instanceColor.needsUpdate = true;
        pedHeadInst.instanceMatrix.needsUpdate = true;

        // Animate Cars & CNAIR Snowplows (major roads + active local town roads)
        const grid = p.grid;
        const snowActive = p.snapshot.packDepth >= 1.5 || p.snapshot.snowRate > 0.1;
        const allVeh = nextLod === 'macro' ? vehicles : [...vehicles, ...localVehicles];
        let cIdx = 0;
        let pIdx = 0;
        let lIdx = 0;

        for (let vIdx = 0; vIdx < allVeh.length; vIdx++) {
          const v = allVeh[vIdx];
          if (v.isPlow && !snowActive) continue;
          const pts = v.roadPts;
          const maxSeg = Math.max(1, pts.length / 2 - 2);
          const ax = pts[v.segIdx * 2];
          const az = pts[v.segIdx * 2 + 1];
          const bx = pts[(v.segIdx + 1) * 2];
          const bz = pts[(v.segIdx + 1) * 2 + 1];
          const dx = bx - ax;
          const dz = bz - az;
          const segLen = Math.hypot(dx, dz) || 1;

          // Check red traffic signal or brief STOP sign pause when near camera
          let isYielding = false;
          if (v.stopHoldSec > 0) {
            v.stopHoldSec = Math.max(0, v.stopHoldSec - dt);
            isYielding = true;
          } else if (nextLod !== 'macro') {
            const curX = ax + dx * v.segT;
            const curZ = az + dz * v.segT;
            for (let s = 0; s < redSignals.length; s++) {
              if (Math.hypot(curX - redSignals[s].x, curZ - redSignals[s].z) < 0.95) {
                isYielding = true;
                break;
              }
            }
            if (!isYielding && activeStopCoords.length > 0 && Math.random() < 0.02) {
              for (let s = 0; s < activeStopCoords.length; s++) {
                if (Math.hypot(curX - activeStopCoords[s].x, curZ - activeStopCoords[s].z) < 0.7) {
                  v.stopHoldSec = 1.6;
                  isYielding = true;
                  break;
                }
              }
            }
          }

          if (!isYielding) {
            v.segT += (v.dir * v.speed * dt) / segLen;
            if (v.segT > 1) {
              v.segT = 0;
              v.segIdx++;
              if (v.segIdx > maxSeg) {
                v.segIdx = maxSeg;
                v.dir = -1;
                v.segT = 1;
              }
            } else if (v.segT < 0) {
              v.segT = 1;
              v.segIdx--;
              if (v.segIdx < 0) {
                v.segIdx = 0;
                v.dir = 1;
                v.segT = 0;
              }
            }
          }

          const px = ax + dx * v.segT;
          const pz = az + dz * v.segT;
          const fwdX = (dx * v.dir) / segLen;
          const fwdZ = (dz * v.dir) / segLen;
          const yaw = Math.atan2(fwdX, fwdZ);
          const nx = Math.cos(yaw);
          const nz = -Math.sin(yaw);
          const vx = px + nx * v.laneOffset;
          const vz = pz + nz * v.laneOffset;

          // Axle grounding pitch on mountain roads
          const vehScale = v.isLocal
            ? Math.max(0.95, Math.min(2.4, dist * 0.008))
            : Math.max(0.95, Math.min(8.5, dist * 0.002));
          const axleHalf = 0.18 * vehScale;
          const frontY = groundHeightAt(worldAssets.dem, vx + fwdX * axleHalf, vz + fwdZ * axleHalf);
          const backY = groundHeightAt(worldAssets.dem, vx - fwdX * axleHalf, vz - fwdZ * axleHalf);
          const vy = (frontY + backY) * 0.5 + 0.04;
          const pitch = -Math.atan2(frontY - backY, axleHalf * 2);

          _euler.set(pitch, yaw, 0, 'YXZ');
          _quat.setFromEuler(_euler);
          _scale.setScalar(vehScale);
          _v3a.set(vx, vy, vz);
          _m4.compose(_v3a, _quat, _scale);

          if (v.isPlow && pIdx < MAX_PLOWS) {
            plowInst.setMatrixAt(pIdx++, _m4);
          } else if (!v.isPlow && cIdx < MAX_CARS) {
            carBodyInst.setMatrixAt(cIdx, _m4);
            carCabinInst.setMatrixAt(cIdx, _m4);
            _col.setHex(v.colorHex);
            carBodyInst.setColorAt(cIdx, _col);
            cIdx++;
          }
          if (lIdx < MAX_CARS + MAX_PLOWS) {
            hlInst.setMatrixAt(lIdx, _m4);
            tlInst.setMatrixAt(lIdx, _m4);
            lIdx++;
          }
        }
        carBodyInst.count = cIdx;
        carCabinInst.count = cIdx;
        plowInst.count = pIdx;
        hlInst.count = lIdx;
        tlInst.count = lIdx;
        [carBodyInst, carCabinInst, plowInst, hlInst, tlInst].forEach((m) => {
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
          m.computeBoundingSphere();
        });

        // Localized Snowfall & Rainfall Particles
        const boxSpan = Math.max(40, Math.min(WORLD_WIDTH * 0.85, dist * 1.15));
        const boxH = Math.max(18, Math.min(700, dist * 0.42));
        snowMat.size = Math.max(0.18, Math.min(18, dist * 0.006));
        rainMat.size = Math.max(0.14, Math.min(14, dist * 0.005));

        const sArr = snowGeo.attributes.position.array as Float32Array;
        const snowField = p.timelineFrame?.snow_cm || grid?.snow_p50_cm;
        const rainField = p.timelineFrame?.rain_mm || grid?.rain_mm;
        const anySnow = p.snapshot.snowRate > 0.05 || nextLod === 'macro';
        snowPoints.visible = anySnow;

        for (let i = 0; i < SNOW_COUNT; i++) {
          let sx = sArr[i * 3];
          let sy = sArr[i * 3 + 1];
          let sz = sArr[i * 3 + 2];
          if (Math.abs(sx - targ.x) > boxSpan * 0.6 || Math.abs(sz - targ.z) > boxSpan * 0.6 || sy < 0) {
            sx = targ.x + (Math.random() - 0.5) * boxSpan;
            sz = targ.z + (Math.random() - 0.5) * boxSpan;
            sy = groundHeightAt(worldAssets.dem, sx, sz) + boxH * (0.2 + Math.random() * 0.8);
          } else {
            const localSnow = grid ? sampleScalarField(snowField, sx, sz, grid.H, grid.W) : 0.2;
            const fallRate = localSnow > 0.05 ? 6.5 + localSnow * 4 : 0;
            sy -= fallRate * Math.max(0.016, dt);
            sx += Math.sin(elapsed * 1.5 + i) * 0.15;
            if (fallRate === 0) sy = -10;
          }
          sArr[i * 3] = sx;
          sArr[i * 3 + 1] = sy;
          sArr[i * 3 + 2] = sz;
        }
        snowGeo.attributes.position.needsUpdate = true;

        const rArr = rainGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < RAIN_COUNT; i++) {
          let rx = rArr[i * 3];
          let ry = rArr[i * 3 + 1];
          let rz = rArr[i * 3 + 2];
          if (Math.abs(rx - targ.x) > boxSpan * 0.6 || Math.abs(rz - targ.z) > boxSpan * 0.6 || ry < 0) {
            rx = targ.x + (Math.random() - 0.5) * boxSpan;
            rz = targ.z + (Math.random() - 0.5) * boxSpan;
            ry = groundHeightAt(worldAssets.dem, rx, rz) + boxH * (0.2 + Math.random() * 0.8);
          } else {
            const localRain = grid ? sampleScalarField(rainField, rx, rz, grid.H, grid.W) : 0;
            if (localRain > 0.12) {
              ry -= (18 + localRain * 8) * Math.max(0.016, dt);
            } else {
              ry = -10;
            }
          }
          rArr[i * 3] = rx;
          rArr[i * 3 + 1] = ry;
          rArr[i * 3 + 2] = rz;
        }
        rainGeo.attributes.position.needsUpdate = true;

        const mistOn = nightMix > 0.25 || p.snapshot.nudge < -0.8;
        for (const mp of mistPuffs) {
          mp.sprite.visible = mistOn && nextLod !== 'close';
          mp.sprite.position.y = groundHeightAt(worldAssets.dem, mp.x, mp.z) + 18;
        }

        // Throttled React HUD Sync (<= 8 Hz)
        uiSyncAccum += dt;
        if (uiSyncAccum >= 0.14 || nextLod !== prevLod || showCat !== prevCatVis) {
          uiSyncAccum = 0;
          setCameraDist(Math.round(dist));
          if (nextLod !== prevLod || showCat !== prevCatVis) {
            prevLod = nextLod;
            prevCatVis = showCat;
            setLodLabel(nextLod);
            setCatVisible(showCat);
            p.onLodChange?.(nextLod, showCat);
          }

          const cw = renderer.domElement.clientWidth || width;
          const ch = renderer.domElement.clientHeight || height;
          const pins: TownScreenPin[] = [];
          for (const tk of TOWN_ORDER) {
            const m = DEFAULT_TOWN_META[tk];
            const isPrimary = PRIMARY_MAP_LABELS.has(tk) || tk === p.selectedTown;
            if (nextLod === 'macro' && !isPrimary) continue;
            const { x, z } = latLonToWorldXZ(m.lat, m.lon);
            const y = groundHeightAt(worldAssets.dem, x, z) + Math.max(2.4, dist * 0.014);
            _v3c.set(x, y, z).project(camera);
            if (_v3c.z > 1) continue;
            const sx = (_v3c.x * 0.5 + 0.5) * cw;
            const sy = (-_v3c.y * 0.5 + 0.5) * ch;
            if (sx < -40 || sx > cw + 40 || sy < -20 || sy > ch + 20) continue;
            pins.push({
              key: tk,
              label: getTownDisplayName(tk),
              elev: m.elev_m,
              snowVal: p.townSnowByKey[tk] ?? 0,
              x: sx,
              y: sy,
              primary: isPrimary,
              visible: true,
            });
          }
          setScreenPins(pins);
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      renderLoopActive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      camCtrl.dispose();
      signTextures.forEach((t) => t.dispose());
      shopSignTextures.forEach((t) => t.dispose());
      graffitiTextures.forEach((t) => t.dispose());
      mistTex.dispose();
      weatherTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    syncWeatherTexRef.current?.();
  }, [props.grid, props.timelineFrame, props.terrainLayer, props.showContours, props.snapshot]);

  useEffect(() => {
    rebuildDetailsRef.current?.();
  }, [props.detailGen]);

  useEffect(() => {
    if (props.cameraAction) {
      syncCameraRef.current?.(props.cameraAction);
    }
  }, [props.cameraAction]);

  return (
    <div
      className="relative w-full h-full select-none overflow-hidden"
      data-testid="carpathian-3d-viewport"
      data-lod={lodLabel}
      data-cat-visible={catVisible ? 'true' : 'false'}
      data-geo-source={geoSource}
      data-detail-gen={String(props.detailGen)}
      data-camera-dist={String(cameraDist)}
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Projected Town Label Pins */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {screenPins.map((pin) => {
          const isSel = pin.key === props.selectedTown;
          return (
            <button
              key={pin.key}
              type="button"
              onClick={() => props.onSelectTown(pin.key)}
              style={{ transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -100%)` }}
              className={`pointer-events-auto absolute top-0 left-0 px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                isSel
                  ? 'bg-amber-400 text-slate-950 border-amber-200 font-bold shadow-md z-10'
                  : 'bg-slate-950/85 text-slate-100 border-slate-600/60 hover:border-sky-400'
              }`}
            >
              <span>{pin.label}</span>
              {pin.snowVal > 0.2 && (
                <span className={`ml-1 font-mono-num ${isSel ? 'text-slate-900' : 'text-sky-300'}`}>
                  {pin.snowVal.toFixed(1)}cm
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
