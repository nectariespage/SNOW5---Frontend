import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BAKED_FOREST_MASK,
  BAKED_LANDMARKS,
  BAKED_ROADS,
  BAKED_SETTLEMENT_DOTS,
  type BakedLandmark,
} from '../data/generatedMapData';
import { DEFAULT_TOWN_META, DEM_BBOX, PRIMARY_MAP_LABELS, TOWN_ORDER, getTownDisplayName } from '../data/towns';
import type {
  Language,
  MeteorologySnapshot,
  SpatialGridData,
  TerrainLayerMode,
  TimelineFrame,
} from '../types/weather';
import {
  createCarpathianBearGroup,
  createCarpathianDeerGroup,
  createConiferPrototypeGeometry,
  createMicroNormalTexture,
  createSoftParticleTexture,
  createStarchiojdCatRig,
  createVehicleChassisGeometry,
  buildLandmarkGroup,
} from './proceduralModels';
import {
  ELEV_SCALE,
  WORLD_DEPTH,
  WORLD_WIDTH,
  computeTerrainSlope,
  groundHeightAt,
  latLonToWorldXZ,
  sampleBicubicElev,
  microRidgeNoise,
  sampleScalarField,
  worldXZToGridRC,
} from './terrainMath';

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

function lerpColorHex(a: number, b: number, t: number, out = new THREE.Color()): THREE.Color {
  out.setHex(a);
  return out.lerp(new THREE.Color(b), Math.max(0, Math.min(1, t)));
}

export function CarpathianScene(props: CarpathianSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [lodLabel, setLodLabel] = useState<'macro' | 'mid' | 'close'>('macro');
  const [catVisible, setCatVisible] = useState(false);
  const [cameraDist, setCameraDist] = useState(78);
  const [screenPins, setScreenPins] = useState<TownScreenPin[]>([]);

  const rebuildTerrainRef = useRef<(() => void) | null>(null);
  const syncCameraRef = useRef<((req: CameraActionRequest) => void) | null>(null);
  const syncAtmosphereRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth || 800);
    const height = Math.max(240, container.clientHeight || 520);

    // Probe Software GL vs Hardware GPU
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const glProbe = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (glProbe) {
        const dbg = glProbe.getExtension('WEBGL_debug_renderer_info');
        const unmasked = dbg ? String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
        isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(unmasked);
      }
    } catch {
      isSoftwareGl = false;
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.45;
    roomEnv.dispose();

    const fog = new THREE.FogExp2(0xcbd9ea, 0.0046);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.3, 420);
    camera.position.set(0, 44, 70);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 4.5, -2);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.2;
    controls.maxDistance = 135;
    controls.maxPolarAngle = Math.PI * 0.465;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.update();

    // Sky Dome Shader
    const skyUniforms = {
      topColor: { value: new THREE.Color(0x3a6496) },
      horizonColor: { value: new THREE.Color(0xd7e4f2) },
      sunDir: { value: new THREE.Vector3(0.4, 0.55, 0.3).normalize() },
      sunColor: { value: new THREE.Color(0xfff4d4) },
    };
    const skyGeo = new THREE.SphereGeometry(220, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.35 + 0.05, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.72));
          float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
          col += sunColor * pow(sunAmt, 36.0) * 0.42;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
    scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(0xfff5e4, 1.65);
    dirLight.position.set(45, 65, 32);
    scene.add(dirLight);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.42);
    rimLight.position.set(-40, 28, -45);
    scene.add(rimLight);

    // Terrain Geometry (upscaled 180x216 mesh from 100x120 DEM)
    const SEG_W = 216;
    const SEG_H = 180;
    const terrainGeo = new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_DEPTH, SEG_W - 1, SEG_H - 1);
    terrainGeo.rotateX(-Math.PI / 2);
    const vertCount = SEG_W * SEG_H;
    const colorAttr = new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3);
    terrainGeo.setAttribute('color', colorAttr);

    const microNormalTex = createMicroNormalTexture();
    const terrainUniforms = {
      uShowContours: { value: 1.0 },
    };
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.04,
      normalMap: microNormalTex,
      normalScale: new THREE.Vector2(0.32, 0.32),
    });
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uShowContours = terrainUniforms.uShowContours;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vElevY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvElevY = position.y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vElevY;\nuniform float uShowContours;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          if (uShowContours > 0.5) {
            float meters = vElevY / ${ELEV_SCALE.toFixed(5)};
            float stepM = 250.0;
            float distLine = abs(fract(meters / stepM + 0.5) - 0.5) * stepM;
            float fw = max(fwidth(meters), 4.0);
            float contourMask = 1.0 - smoothstep(0.0, fw * 1.4, distLine);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.14, 0.24), contourMask * 0.22);
          }`
        );
    };

    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.name = 'carpathian-terrain';
    scene.add(terrainMesh);

    // Subtle Dark Plinth Rim under the DEM block for refined observatory framing
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x162235, roughness: 0.88, metalness: 0.1 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(WORLD_WIDTH + 0.4, 2.2, WORLD_DEPTH + 0.4), plinthMat);
    plinth.position.y = -0.35;
    scene.add(plinth);

    // Roads + Vehicles (Mid/Close LOD)
    const roadsGroup = new THREE.Group();
    roadsGroup.name = 'carpathian-roads';
    scene.add(roadsGroup);

    const roadCurves: THREE.CatmullRomCurve3[] = [];
    const buildRoads = (grid: SpatialGridData) => {
      while (roadsGroup.children.length > 0) {
        const ch = roadsGroup.children.pop() as THREE.Object3D;
        if (ch instanceof THREE.Mesh) ch.geometry.dispose();
      }
      roadCurves.length = 0;

      for (const road of BAKED_ROADS) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < road.pts.length - 1; i++) {
          const [latA, lonA] = road.pts[i];
          const [latB, lonB] = road.pts[i + 1];
          const subs = 6;
          for (let s = 0; s < (i === road.pts.length - 2 ? subs + 1 : subs); s++) {
            const t = s / subs;
            const lat = latA + (latB - latA) * t;
            const lon = lonA + (lonB - lonA) * t;
            const { x, z } = latLonToWorldXZ(lat, lon, DEM_BBOX);
            const y = groundHeightAt(grid, x, z) + 0.085;
            pts.push(new THREE.Vector3(x, y, z));
          }
        }
        if (pts.length < 2) continue;
        const curve = new THREE.CatmullRomCurve3(pts);
        roadCurves.push(curve);

        const radius = road.kind === 'motorway' ? 0.13 : road.kind === 'primary' ? 0.09 : 0.065;
        const tubeGeo = new THREE.TubeGeometry(curve, Math.max(20, pts.length * 2), radius, 5, false);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: road.kind === 'motorway' ? 0xf59e0b : road.kind === 'primary' ? 0x334155 : 0x475569,
          roughness: 0.75,
          metalness: 0.08,
        });
        const roadMesh = new THREE.Mesh(tubeGeo, tubeMat);
        roadsGroup.add(roadMesh);
      }
    };

    // Animated Instanced Vehicles along Roads
    const CAR_COUNT = isSoftwareGl ? 22 : 46;
    const vehicleGeo = createVehicleChassisGeometry();
    const vehicleMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0xfef08a,
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.35,
    });
    const vehiclesMesh = new THREE.InstancedMesh(vehicleGeo, vehicleMat, CAR_COUNT);
    vehiclesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(vehiclesMesh);

    const carStates = Array.from({ length: CAR_COUNT }, (_, i) => ({
      roadIdx: i % BAKED_ROADS.length,
      t: (i * 0.173) % 1,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 0.012 + (i % 5) * 0.003,
      color: new THREE.Color([0xf8fafc, 0x94a3b8, 0xdc2626, 0x2563eb, 0xf59e0b][i % 5]),
    }));
    carStates.forEach((c, i) => vehiclesMesh.setColorAt(i, c.color));
    if (vehiclesMesh.instanceColor) vehiclesMesh.instanceColor.needsUpdate = true;

    // Aggregated Settlement Dot Clusters (Glowing at dusk/night, zero dense buildings)
    const dotCount = BAKED_SETTLEMENT_DOTS.length;
    const dotPositions = new Float32Array(dotCount * 3);
    const dotColors = new Float32Array(dotCount * 3);
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPositions, 3));
    dotGeo.setAttribute('color', new THREE.BufferAttribute(dotColors, 3));
    const softTex = createSoftParticleTexture('#fde68a');
    const dotMat = new THREE.PointsMaterial({
      size: 0.42,
      map: softTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const settlementPoints = new THREE.Points(dotGeo, dotMat);
    settlementPoints.name = 'settlement-clusters';
    scene.add(settlementPoints);

    // Instanced Frosted Forest (Close LOD frustum/radius around target)
    const MAX_TREES = isSoftwareGl ? 320 : 880;
    const treeGeo = createConiferPrototypeGeometry();
    const treeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
    });
    const treesMesh = new THREE.InstancedMesh(treeGeo, treeMat, MAX_TREES);
    treesMesh.count = 0;
    scene.add(treesMesh);

    const candidateTreeSpots: { x: number; z: number; scale: number; rot: number }[] = [];
    {
      const { rows, cols, bbox, grid: maskGrid } = BAKED_FOREST_MASK;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const val = maskGrid[r][c];
          if (!val) continue;
          const baseLat = bbox.latMax - (r / (rows - 1)) * (bbox.latMax - bbox.latMin);
          const baseLon = bbox.lonMin + (c / (cols - 1)) * (bbox.lonMax - bbox.lonMin);
          const density = val === 2 ? 4 : 2;
          for (let k = 0; k < density; k++) {
            const hash = Math.sin((r * 73 + c * 37 + k * 19) * 12.9898) * 43758.5453;
            const f1 = hash - Math.floor(hash);
            const f2 = (hash * 1.7) - Math.floor(hash * 1.7);
            const lat = baseLat + (f1 - 0.5) * 0.018;
            const lon = baseLon + (f2 - 0.5) * 0.018;
            const { x, z } = latLonToWorldXZ(lat, lon, DEM_BBOX);
            candidateTreeSpots.push({
              x,
              z,
              scale: 0.55 + f1 * 0.45,
              rot: f2 * Math.PI * 2,
            });
          }
        }
      }
    }

    // 3D Clickable Landmarks + Town Pins
    const landmarksGroup = new THREE.Group();
    landmarksGroup.name = 'carpathian-landmarks';
    const landmarkObjects: THREE.Group[] = [];
    for (const lm of BAKED_LANDMARKS) {
      const grp = buildLandmarkGroup(lm);
      landmarkObjects.push(grp);
      landmarksGroup.add(grp);
    }
    scene.add(landmarksGroup);

    const townPinGroup = new THREE.Group();
    townPinGroup.name = 'town-pins';
    const townPinMeshes: THREE.Mesh[] = [];
    const pinGeo = new THREE.SphereGeometry(0.32, 12, 10);
    for (const tk of TOWN_ORDER) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.6,
        roughness: 0.35,
      });
      const pin = new THREE.Mesh(pinGeo, mat);
      pin.userData = { townKey: tk };
      townPinMeshes.push(pin);
      townPinGroup.add(pin);
    }
    scene.add(townPinGroup);

    // Passive Wildlife (Bears & Deer at Close LOD)
    const wildlifeGroup = new THREE.Group();
    wildlifeGroup.name = 'carpathian-wildlife';
    const wildlifeActors: { group: THREE.Group; centerX: number; centerZ: number; radius: number; phase: number; speed: number }[] = [];
    const wildlifeCoords: [number, number, 'bear' | 'deer'][] = [
      [45.324, 26.182, 'deer'],
      [45.462, 25.932, 'bear'],
      [45.405, 25.545, 'bear'],
      [45.388, 25.44, 'deer'],
      [45.512, 25.372, 'deer'],
    ];
    wildlifeCoords.forEach(([lat, lon, kind], i) => {
      const { x, z } = latLonToWorldXZ(lat, lon, DEM_BBOX);
      const actor = kind === 'bear' ? createCarpathianBearGroup() : createCarpathianDeerGroup();
      wildlifeGroup.add(actor);
      wildlifeActors.push({
        group: actor,
        centerX: x,
        centerZ: z,
        radius: 0.65 + (i % 2) * 0.35,
        phase: i * 1.4,
        speed: kind === 'bear' ? 0.32 : 0.48,
      });
    });
    scene.add(wildlifeGroup);

    // Easter Egg: Starchiojd High-Zoom Tuxedo Cat ("catloverfroggie")
    const starchiojdMeta = DEFAULT_TOWN_META['Starchiojd'];
    const starchiojdXZ = latLonToWorldXZ(starchiojdMeta.lat, starchiojdMeta.lon, DEM_BBOX);
    const catRig = createStarchiojdCatRig();
    catRig.group.position.set(starchiojdXZ.x + 0.55, 2.0, starchiojdXZ.z + 0.45);
    catRig.group.rotation.y = -0.5;
    catRig.group.visible = false;
    scene.add(catRig.group);

    // Localized 3D Weather Particles (Snow, Rain, Cold-Pool Valley Mist)
    const SNOW_COUNT = isSoftwareGl ? 280 : 820;
    const snowPositions = new Float32Array(SNOW_COUNT * 3);
    const snowPhase = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) snowPhase[i] = Math.random() * 100;
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowTex = createSoftParticleTexture('#ffffff');
    const snowMat = new THREE.PointsMaterial({
      size: 0.65,
      map: snowTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.visible = false;
    scene.add(snowPoints);

    const RAIN_COUNT = isSoftwareGl ? 120 : 340;
    const rainPositions = new Float32Array(RAIN_COUNT * 6);
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.visible = false;
    scene.add(rainLines);

    const MIST_COUNT = 28;
    const mistPositions = new Float32Array(MIST_COUNT * 3);
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3));
    const mistTex = createSoftParticleTexture('#e2e8f0');
    const mistMat = new THREE.PointsMaterial({
      size: 6.5,
      map: mistTex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const mistPoints = new THREE.Points(mistGeo, mistMat);
    mistPoints.visible = false;
    scene.add(mistPoints);

    const activeSnowCells: { x: number; z: number; y: number }[] = [];
    const activeRainCells: { x: number; z: number; y: number }[] = [];

    // Helper: Place terrain vertices, vertex colors, roads, landmarks, pins, and weather emitters
    const rebuildTerrainAndFields = () => {
      const { grid, timelineFrame, terrainLayer, chaletMode, showContours } = propsRef.current;
      if (!grid || !grid.elev_m) return;

      terrainUniforms.uShowContours.value = showContours ? 1.0 : 0.0;

      const H = grid.H;
      const W = grid.W;
      const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
      const colAttr = terrainGeo.attributes.color as THREE.BufferAttribute;

      const packField = timelineFrame?.snowpack_cm || grid.snowpack_cm;
      const snowField = timelineFrame?.snow_cm || grid.snow_p50_cm;
      const rainField = timelineFrame?.rain_mm || grid.rain_mm;

      let wetCells = 0;
      let totalCells = 0;
      const tmpC = new THREE.Color();

      for (let iy = 0; iy < SEG_H; iy++) {
        const rFloat = (iy / (SEG_H - 1)) * (H - 1);
        const z = (iy / (SEG_H - 1) - 0.5) * WORLD_DEPTH;
        for (let ix = 0; ix < SEG_W; ix++) {
          const cFloat = (ix / (SEG_W - 1)) * (W - 1);
          const x = (ix / (SEG_W - 1) - 0.5) * WORLD_WIDTH;
          const idx = iy * SEG_W + ix;

          const baseElev = sampleBicubicElev(grid.elev_m, rFloat, cFloat, H, W);
          const elevM = baseElev + microRidgeNoise(x, z, baseElev);
          const worldY = elevM * ELEV_SCALE;
          posAttr.setY(idx, worldY);

          const pack = sampleScalarField(packField, rFloat, cFloat, H, W);
          const freshSnow = sampleScalarField(snowField, rFloat, cFloat, H, W);
          const rain = sampleScalarField(rainField, rFloat, cFloat, H, W);

          // Ground cover biome base color
          if (elevM > 1750) {
            // Alpine rock & ridge slate
            lerpColorHex(0x64748b, 0x94a3b8, Math.min(1, (elevM - 1750) / 700), tmpC);
          } else if (elevM > 1200) {
            // Subalpine dark spruce belt
            lerpColorHex(0x284b3e, 0x4b5563, (elevM - 1200) / 550, tmpC);
          } else if (elevM > 560) {
            // Carpathian beech & conifer hills
            lerpColorHex(0x3f6246, 0x284b3e, (elevM - 560) / 640, tmpC);
          } else {
            // Prahova plain & foothill meadows
            lerpColorHex(0x6e7b58, 0x4f684b, Math.max(0, (elevM - 140) / 420), tmpC);
          }

          // Steep cliff rock darkening
          if (elevM > 800 && iy > 0 && ix > 0) {
            const slope = computeTerrainSlope(grid, x, z);
            if (slope > 0.35) {
              tmpC.lerp(new THREE.Color(0x525c6b), Math.min(0.65, (slope - 0.35) * 1.4));
            }
          }

          // Overlay mode tinting
          if (terrainLayer === 'elev') {
            const elevT = Math.max(0, Math.min(1, (elevM - 140) / 2350));
            const hyps = new THREE.Color().setHSL(0.32 - elevT * 0.28, 0.42, 0.34 + elevT * 0.24);
            tmpC.lerp(hyps, 0.42);
          } else {
            // Physical snowpack depth blending
            const snowAmt = Math.min(1, Math.max(0, pack / 16));
            if (snowAmt > 0.02) {
              const snowTint = chaletMode ? 0xf6efe6 : 0xf1f5f9;
              tmpC.lerp(new THREE.Color(snowTint), snowAmt * 0.88);
            }
            if (terrainLayer === 'precip') {
              if (freshSnow > 0.08) {
                tmpC.lerp(new THREE.Color(0x7dd3fc), Math.min(0.55, freshSnow / 4.5));
              }
              if (rain > 0.08) {
                tmpC.lerp(new THREE.Color(0x0ea5e9), Math.min(0.45, rain / 5.0));
              }
            }
          }

          // Rain wet surface darkening
          if (rain > 0.04) {
            tmpC.multiplyScalar(Math.max(0.76, 1 - rain * 0.08));
            wetCells++;
          }
          totalCells++;

          colAttr.setXYZ(idx, tmpC.r, tmpC.g, tmpC.b);
        }
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      terrainGeo.computeVertexNormals();

      // Modulate specular wetness smoothly
      const wetRatio = totalCells > 0 ? wetCells / totalCells : 0;
      terrainMat.roughness = 0.8 - wetRatio * 0.35;

      // Ground roads if first build
      if (roadCurves.length === 0) {
        buildRoads(grid);
      }

      // Ground settlement dots
      for (let i = 0; i < dotCount; i++) {
        const [lat, lon, weight] = BAKED_SETTLEMENT_DOTS[i];
        const { x, z } = latLonToWorldXZ(lat, lon, DEM_BBOX);
        const y = groundHeightAt(grid, x, z) + 0.08;
        dotPositions[i * 3] = x;
        dotPositions[i * 3 + 1] = y;
        dotPositions[i * 3 + 2] = z;
        const glow = 0.65 + weight * 0.35;
        dotColors[i * 3] = 1.0 * glow;
        dotColors[i * 3 + 1] = 0.78 * glow;
        dotColors[i * 3 + 2] = 0.38 * glow;
      }
      dotGeo.attributes.position.needsUpdate = true;
      dotGeo.attributes.color.needsUpdate = true;

      // Ground landmarks
      landmarkObjects.forEach((grp, idx) => {
        const lm = BAKED_LANDMARKS[idx];
        const { x, z } = latLonToWorldXZ(lm.lat, lm.lon, DEM_BBOX);
        const y = groundHeightAt(grid, x, z);
        grp.position.set(x, y, z);
      });

      // Ground town pins
      TOWN_ORDER.forEach((tk, idx) => {
        const m = DEFAULT_TOWN_META[tk];
        const { x, z } = latLonToWorldXZ(m.lat, m.lon, DEM_BBOX);
        const y = groundHeightAt(grid, x, z) + 0.34;
        townPinMeshes[idx].position.set(x, y, z);
      });

      // Ground Starchiojd cat cleanly beside the road & town marker
      const catX = starchiojdXZ.x + 1.15;
      const catZ = starchiojdXZ.z + 0.95;
      catRig.group.position.set(catX, groundHeightAt(grid, catX, catZ), catZ);
      catRig.labelSprite.position.set(0, 1.22, 0);

      // Update active weather particle source cells (ONLY over grid cells experiencing snow or rain!)
      activeSnowCells.length = 0;
      activeRainCells.length = 0;
      for (let r = 0; r < H; r += 2) {
        const lat = DEM_BBOX.latMax - (r / (H - 1)) * (DEM_BBOX.latMax - DEM_BBOX.latMin);
        for (let c = 0; c < W; c += 2) {
          const lon = DEM_BBOX.lonMin + (c / (W - 1)) * (DEM_BBOX.lonMax - DEM_BBOX.lonMin);
          const sVal = sampleScalarField(snowField, r, c, H, W);
          const rVal = sampleScalarField(rainField, r, c, H, W);
          if (sVal > 0.03) {
            const { x, z } = latLonToWorldXZ(lat, lon, DEM_BBOX);
            activeSnowCells.push({ x, z, y: groundHeightAt(grid, x, z) });
          }
          if (rVal > 0.03) {
            const { x, z } = latLonToWorldXZ(lat, lon, DEM_BBOX);
            activeRainCells.push({ x, z, y: groundHeightAt(grid, x, z) });
          }
        }
      }

      snowPoints.visible = activeSnowCells.length > 0;
      if (activeSnowCells.length > 0) {
        for (let i = 0; i < SNOW_COUNT; i++) {
          const cell = activeSnowCells[i % activeSnowCells.length];
          const jx = (Math.sin(i * 19.7) * 0.5) * 2.2;
          const jz = (Math.cos(i * 29.3) * 0.5) * 2.2;
          const jy = ((i * 0.37) % 1) * 14 + 0.6;
          snowPositions[i * 3] = cell.x + jx;
          snowPositions[i * 3 + 1] = cell.y + jy;
          snowPositions[i * 3 + 2] = cell.z + jz;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      rainLines.visible = activeRainCells.length > 0;
      if (activeRainCells.length > 0) {
        for (let i = 0; i < RAIN_COUNT; i++) {
          const cell = activeRainCells[i % activeRainCells.length];
          const rx = cell.x + Math.sin(i * 13.1) * 1.1;
          const rz = cell.z + Math.cos(i * 17.7) * 1.1;
          const ry = cell.y + 1.5 + ((i * 0.29) % 1) * 11;
          rainPositions[i * 6] = rx;
          rainPositions[i * 6 + 1] = ry;
          rainPositions[i * 6 + 2] = rz;
          rainPositions[i * 6 + 3] = rx - 0.14;
          rainPositions[i * 6 + 4] = ry - 0.68;
          rainPositions[i * 6 + 5] = rz + 0.08;
        }
        rainGeo.attributes.position.needsUpdate = true;
      }

      // Cold-pool valley mist bands
      const { snapshot } = propsRef.current;
      const showMist = snapshot.cloudLow >= 68 || snapshot.nudge <= -1.0;
      mistPoints.visible = showMist;
      if (showMist) {
        const mistBasins = ['Brasov', 'Intorsura Buzaului', 'Starchiojd', 'Busteni', 'Comarnic', 'Slanic', 'Rasnov'];
        for (let i = 0; i < MIST_COUNT; i++) {
          const mTown = DEFAULT_TOWN_META[mistBasins[i % mistBasins.length]];
          const { x, z } = latLonToWorldXZ(mTown.lat, mTown.lon, DEM_BBOX);
          const ox = Math.sin(i * 3.1) * 3.6;
          const oz = Math.cos(i * 2.7) * 3.6;
          mistPositions[i * 3] = x + ox;
          mistPositions[i * 3 + 1] = groundHeightAt(grid, x + ox, z + oz) + 0.85;
          mistPositions[i * 3 + 2] = z + oz;
        }
        mistGeo.attributes.position.needsUpdate = true;
      }

      // Highlight selected town pin (note LOD scale applied dynamically in frame loop)
      const selTown = propsRef.current.selectedTown;
      TOWN_ORDER.forEach((tk, idx) => {
        const mesh = townPinMeshes[idx];
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const isSel = tk === selTown;
        mat.color.setHex(isSel ? 0xfbbf24 : 0x38bdf8);
        mat.emissive.setHex(isSel ? 0xd97706 : 0x0284c7);
        mat.emissiveIntensity = isSel ? 0.9 : 0.45;
      });
    };
    rebuildTerrainRef.current = rebuildTerrainAndFields;

    // Atmosphere & Time-of-Day Lighting Sync
    const syncAtmosphere = () => {
      const { activeTimeUtc, chaletMode, snapshot } = propsRef.current;
      const decHour = getBucharestDecimalHour(activeTimeUtc);
      const isNight = decHour < 6.3 || decHour >= 19.2;
      const isGolden = (decHour >= 6.3 && decHour <= 8.5) || (decHour >= 16.5 && decHour < 19.2);

      // Sun arc across sky
      const dayPhase = ((decHour - 6) / 13) * Math.PI;
      const sunAlt = isNight ? 0.38 : Math.max(0.18, Math.sin(dayPhase) * 0.88);
      const sunAz = isNight ? -0.6 : Math.cos(dayPhase) * 0.85;
      skyUniforms.sunDir.value.set(sunAz, sunAlt, 0.35).normalize();
      dirLight.position.copy(skyUniforms.sunDir.value).multiplyScalar(95);

      if (chaletMode) {
        skyUniforms.topColor.value.setHex(0x0b1326);
        skyUniforms.horizonColor.value.setHex(0x281e30);
        skyUniforms.sunColor.value.setHex(0xfbbf24);
        fog.color.setHex(0x1f1928);
        dirLight.color.setHex(0xfcd34d);
        dirLight.intensity = 1.05;
        hemiLight.color.setHex(0x93c5fd);
        hemiLight.groundColor.setHex(0x2e1f18);
        hemiLight.intensity = 0.65;
        dotMat.opacity = 0.95;
        vehicleMat.emissiveIntensity = 1.1;
      } else if (isNight) {
        skyUniforms.topColor.value.setHex(0x070e1d);
        skyUniforms.horizonColor.value.setHex(0x1a2844);
        skyUniforms.sunColor.value.setHex(0xcbd5e1);
        fog.color.setHex(0x17233b);
        dirLight.color.setHex(0xc7d9f7);
        dirLight.intensity = 0.92;
        hemiLight.color.setHex(0x6482ad);
        hemiLight.groundColor.setHex(0x1e293b);
        hemiLight.intensity = 0.62;
        dotMat.opacity = 0.92;
        vehicleMat.emissiveIntensity = 1.0;
      } else if (isGolden) {
        skyUniforms.topColor.value.setHex(0x2c4b7d);
        skyUniforms.horizonColor.value.setHex(0xebc6a8);
        skyUniforms.sunColor.value.setHex(0xfdba74);
        fog.color.setHex(0xdcc2b0);
        dirLight.color.setHex(0xfde0b4);
        dirLight.intensity = 1.5;
        hemiLight.color.setHex(0xf1d5bf);
        hemiLight.groundColor.setHex(0x3b485b);
        hemiLight.intensity = 0.78;
        dotMat.opacity = 0.55;
        vehicleMat.emissiveIntensity = 0.55;
      } else {
        skyUniforms.topColor.value.setHex(0x406ca1);
        skyUniforms.horizonColor.value.setHex(0xdce7f3);
        skyUniforms.sunColor.value.setHex(0xfffbeb);
        fog.color.setHex(0xd2dfec);
        dirLight.color.setHex(0xfff8eb);
        dirLight.intensity = 1.65;
        hemiLight.color.setHex(0xe2e8f0);
        hemiLight.groundColor.setHex(0x334155);
        hemiLight.intensity = 0.85;
        dotMat.opacity = 0.25;
        vehicleMat.emissiveIntensity = 0.2;
      }

      fog.density = snapshot.cloudLow >= 78 ? 0.0068 : 0.0044;
    };
    syncAtmosphereRef.current = syncAtmosphere;

    // Instanced Trees Updater (only rebuilds when camera target moves > 3.5 units at close LOD)
    let lastTreeCenterX = 9999;
    let lastTreeCenterZ = 9999;
    const dummy = new THREE.Object3D();
    const updateTreesAroundTarget = (force = false) => {
      const { grid } = propsRef.current;
      if (!grid) return;
      const tx = controls.target.x;
      const tz = controls.target.z;
      const moved = Math.hypot(tx - lastTreeCenterX, tz - lastTreeCenterZ);
      if (!force && moved < 3.5) return;
      lastTreeCenterX = tx;
      lastTreeCenterZ = tz;

      const radiusSq = 21 * 21;
      let count = 0;
      for (let i = 0; i < candidateTreeSpots.length && count < MAX_TREES; i++) {
        const sp = candidateTreeSpots[i];
        const dx = sp.x - tx;
        const dz = sp.z - tz;
        if (dx * dx + dz * dz > radiusSq) continue;
        const y = groundHeightAt(grid, sp.x, sp.z);
        dummy.position.set(sp.x, y - 0.02, sp.z);
        dummy.rotation.set(0, sp.rot, 0);
        dummy.scale.setScalar(sp.scale);
        dummy.updateMatrix();
        treesMesh.setMatrixAt(count, dummy.matrix);
        count++;
      }
      treesMesh.count = count;
      treesMesh.instanceMatrix.needsUpdate = true;
    };

    // Smooth camera preset gliding
    let glideGoal: { target: THREE.Vector3; camPos: THREE.Vector3 } | null = null;
    controls.addEventListener('start', () => {
      glideGoal = null;
    });

    syncCameraRef.current = (req: CameraActionRequest) => {
      const { grid } = propsRef.current;
      if (!grid) return;
      if (req.type === 'reset' || req.type === 'panorama') {
        glideGoal = {
          target: new THREE.Vector3(0, 4.5, -2),
          camPos: new THREE.Vector3(0, 44, 70),
        };
      } else if (req.type === 'starchiojd') {
        const m = DEFAULT_TOWN_META['Starchiojd'];
        const { x, z } = latLonToWorldXZ(m.lat, m.lon, DEM_BBOX);
        const y = groundHeightAt(grid, x + 0.65, z + 0.5);
        glideGoal = {
          target: new THREE.Vector3(x + 0.65, y + 0.3, z + 0.5),
          camPos: new THREE.Vector3(x + 3.4, y + 3.2, z + 6.4),
        };
      } else if (req.type === 'town' && req.townKey && DEFAULT_TOWN_META[req.townKey]) {
        const m = DEFAULT_TOWN_META[req.townKey];
        const { x, z } = latLonToWorldXZ(m.lat, m.lon, DEM_BBOX);
        const y = groundHeightAt(grid, x, z);
        glideGoal = {
          target: new THREE.Vector3(x, y + 0.3, z),
          camPos: new THREE.Vector3(x + 6.5, y + 10.5, z + 15.5),
        };
      } else if (req.type === 'zoomIn' || req.type === 'zoomOut') {
        const offset = camera.position.clone().sub(controls.target);
        const factor = req.type === 'zoomIn' ? 0.62 : 1.48;
        const nextLen = Math.max(3.4, Math.min(130, offset.length() * factor));
        offset.setLength(nextLen);
        glideGoal = {
          target: controls.target.clone(),
          camPos: controls.target.clone().add(offset),
        };
      }
    };

    // Initial build
    rebuildTerrainAndFields();
    syncAtmosphere();

    // Pointer Click Raycasting (Towns, Landmarks, Starchiojd Cat)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      if (catRig.group.visible) {
        const catHits = raycaster.intersectObject(catRig.group, true);
        if (catHits.length > 0) {
          propsRef.current.onCatClick();
          return;
        }
      }
      const lmHits = raycaster.intersectObjects(landmarkObjects, true);
      if (lmHits.length > 0) {
        let obj: THREE.Object3D | null = lmHits[0].object;
        while (obj && !obj.userData?.landmark) obj = obj.parent;
        if (obj?.userData?.landmark) {
          propsRef.current.onSelectLandmark(obj.userData.landmark as BakedLandmark);
          return;
        }
      }
      const pinHits = raycaster.intersectObjects(townPinMeshes, false);
      if (pinHits.length > 0 && pinHits[0].object.userData?.townKey) {
        propsRef.current.onSelectTown(String(pinHits[0].object.userData.townKey));
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Frame Loop with Software GL pacing
    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let lastTime = performance.now();
    let prevLod: 'macro' | 'mid' | 'close' = 'macro';
    let prevCat = false;
    let pinFrameCounter = 0;

    const projVec = new THREE.Vector3();
    const carMat4 = new THREE.Matrix4();
    const carPos = new THREE.Vector3();
    const carTan = new THREE.Vector3();
    const carLook = new THREE.Matrix4();
    const carScale = new THREE.Vector3(1, 1, 1);

    const stepAndRender = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const elapsedSec = now * 0.001;

      if (glideGoal) {
        const lambda = isSoftwareGl ? 10 : 6.5;
        controls.target.x = THREE.MathUtils.damp(controls.target.x, glideGoal.target.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, glideGoal.target.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, glideGoal.target.z, lambda, dt);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, glideGoal.camPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, glideGoal.camPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, glideGoal.camPos.z, lambda, dt);
        if (
          camera.position.distanceTo(glideGoal.camPos) < 0.08 &&
          controls.target.distanceTo(glideGoal.target) < 0.08
        ) {
          glideGoal = null;
        }
      }

      controls.update();

      const dist = camera.position.distanceTo(controls.target);
      const nextLod: 'macro' | 'mid' | 'close' = dist > 44 ? 'macro' : dist > 18 ? 'mid' : 'close';
      const targetToStarchiojd = Math.hypot(
        controls.target.x - starchiojdXZ.x,
        controls.target.z - starchiojdXZ.z
      );
      const nextCatVis = dist <= 13.5 && targetToStarchiojd <= 4.2;

      if (nextLod !== prevLod || nextCatVis !== prevCat) {
        prevLod = nextLod;
        prevCat = nextCatVis;
        setLodLabel(nextLod);
        setCatVisible(nextCatVis);
        setCameraDist(Math.round(dist * 10) / 10);
        propsRef.current.onLodChange?.(nextLod, nextCatVis);
      }

      // Progressive Hierarchical LOD visibility
      roadsGroup.visible = nextLod !== 'macro';
      vehiclesMesh.visible = nextLod !== 'macro' && roadCurves.length > 0;
      treesMesh.visible = nextLod === 'close';
      wildlifeGroup.visible = nextLod === 'close';
      catRig.group.visible = nextCatVis;

      // Scale landmarks & town pins proportionally with zoom LOD
      const lmScale = nextLod === 'macro' ? 1.35 : nextLod === 'mid' ? 0.95 : 0.58;
      landmarkObjects.forEach((grp) => grp.scale.setScalar(lmScale));

      const selTown = propsRef.current.selectedTown;
      const pinBaseScale = nextLod === 'macro' ? 1.0 : nextLod === 'mid' ? 0.68 : 0.36;
      TOWN_ORDER.forEach((tk, idx) => {
        townPinMeshes[idx].scale.setScalar(tk === selTown ? pinBaseScale * 1.28 : pinBaseScale * 0.82);
      });

      if (treesMesh.visible) {
        updateTreesAroundTarget(false);
      }

      // Animate vehicles along draped roads (slower in heavy snow/fog)
      const { grid, snapshot } = propsRef.current;
      if (vehiclesMesh.visible && roadCurves.length > 0) {
        const weatherSlow = snapshot.snowRate > 0.25 || snapshot.cloudLow > 78 ? 0.55 : 1.0;
        for (let i = 0; i < CAR_COUNT; i++) {
          const st = carStates[i];
          const curve = roadCurves[st.roadIdx % roadCurves.length];
          if (!curve) continue;
          st.t = (st.t + st.dir * st.speed * weatherSlow * dt + 1) % 1;
          curve.getPointAt(st.t, carPos);
          curve.getTangentAt(st.t, carTan);
          if (st.dir < 0) carTan.negate();
          carLook.lookAt(carPos.clone().add(carTan), carPos, new THREE.Vector3(0, 1, 0));
          carMat4.compose(carPos, new THREE.Quaternion().setFromRotationMatrix(carLook), carScale);
          vehiclesMesh.setMatrixAt(i, carMat4);
        }
        vehiclesMesh.instanceMatrix.needsUpdate = true;
      }

      // Animate passive Carpathian wildlife at close zoom
      if (wildlifeGroup.visible && grid) {
        for (const w of wildlifeActors) {
          const ang = elapsedSec * w.speed + w.phase;
          const wx = w.centerX + Math.cos(ang) * w.radius;
          const wz = w.centerZ + Math.sin(ang) * w.radius;
          w.group.position.set(wx, groundHeightAt(grid, wx, wz), wz);
          w.group.rotation.y = -ang;
        }
      }

      // Animate Starchiojd tuxedo cat idle sway & ear twitch when zoomed in
      if (catRig.group.visible) {
        catRig.tailPivot.rotation.y = Math.sin(elapsedSec * 2.8) * 0.35;
        const twitch = Math.pow(Math.max(0, Math.sin(elapsedSec * 1.9)), 12) * 0.22;
        catRig.earRight.rotation.z = -0.22 - twitch;
      }

      // Animate falling localized snow
      if (snowPoints.visible && activeSnowCells.length > 0) {
        const windRad = (snapshot.windDir * Math.PI) / 180;
        const wx = Math.sin(windRad) * snapshot.windMs * 0.14;
        const wz = -Math.cos(windRad) * snapshot.windMs * 0.14;
        for (let i = 0; i < SNOW_COUNT; i++) {
          const cell = activeSnowCells[i % activeSnowCells.length];
          let px = snowPositions[i * 3] + (wx + Math.sin(elapsedSec + snowPhase[i]) * 0.35) * dt;
          let py = snowPositions[i * 3 + 1] - (1.45 + (i % 5) * 0.18) * dt;
          let pz = snowPositions[i * 3 + 2] + (wz + Math.cos(elapsedSec + snowPhase[i]) * 0.35) * dt;
          if (py < cell.y) {
            px = cell.x + (Math.sin(i * 19.7 + elapsedSec) * 1.1);
            pz = cell.z + (Math.cos(i * 29.3 + elapsedSec) * 1.1);
            py = cell.y + 13.5;
          }
          snowPositions[i * 3] = px;
          snowPositions[i * 3 + 1] = py;
          snowPositions[i * 3 + 2] = pz;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      // Animate angled localized rain streaks
      if (rainLines.visible && activeRainCells.length > 0) {
        for (let i = 0; i < RAIN_COUNT; i++) {
          const cell = activeRainCells[i % activeRainCells.length];
          let ry = rainPositions[i * 6 + 1] - 16 * dt;
          let rx = rainPositions[i * 6] - 1.8 * dt;
          let rz = rainPositions[i * 6 + 2] + 0.9 * dt;
          if (ry < cell.y + 0.5) {
            rx = cell.x + Math.sin(i * 13.1) * 1.1;
            rz = cell.z + Math.cos(i * 17.7) * 1.1;
            ry = cell.y + 12.5;
          }
          rainPositions[i * 6] = rx;
          rainPositions[i * 6 + 1] = ry;
          rainPositions[i * 6 + 2] = rz;
          rainPositions[i * 6 + 3] = rx - 0.14;
          rainPositions[i * 6 + 4] = ry - 0.68;
          rainPositions[i * 6 + 5] = rz + 0.08;
        }
        rainGeo.attributes.position.needsUpdate = true;
      }

      renderer.render(scene, camera);

      // Update projected screen pins at throttled cadence
      pinFrameCounter++;
      if (pinFrameCounter % (isSoftwareGl ? 2 : 3) === 0 || glideGoal) {
        const cw = renderer.domElement.clientWidth;
        const ch = renderer.domElement.clientHeight;
        const { selectedTown: selT, townSnowByKey: snMap } = propsRef.current;
        const nextPins: TownScreenPin[] = [];
        for (let i = 0; i < TOWN_ORDER.length; i++) {
          const tk = TOWN_ORDER[i];
          const isPrimary = PRIMARY_MAP_LABELS.has(tk) || tk === selT;
          if (nextLod === 'macro' && !isPrimary) continue;
          const pinObj = townPinMeshes[i];
          projVec.copy(pinObj.position);
          projVec.y += 0.45;
          projVec.project(camera);
          if (projVec.z > 1 || projVec.z < -1) continue;
          const sx = (projVec.x * 0.5 + 0.5) * cw;
          const sy = (-projVec.y * 0.5 + 0.5) * ch;
          if (sx < -40 || sx > cw + 40 || sy < -20 || sy > ch + 20) continue;
          // At close LOD show nearby towns; at mid show primary + closer towns
          const distToTarget = Math.hypot(pinObj.position.x - controls.target.x, pinObj.position.z - controls.target.z);
          if (nextLod === 'close' && distToTarget > 24 && tk !== selT) continue;
          nextPins.push({
            key: tk,
            label: getTownDisplayName(tk),
            elev: DEFAULT_TOWN_META[tk].elev_m,
            snowVal: snMap[tk] ?? 0,
            x: sx,
            y: sy,
            primary: isPrimary,
            visible: true,
          });
        }
        setScreenPins(nextPins);
      }

      scheduleNext();
    };

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        if (sync) {
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const status = gl.clientWaitSync(sync, 0, 0);
            if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || status === gl.WAIT_FAILED) {
              gl.deleteSync(sync);
              timeoutId = window.setTimeout(stepAndRender, 80);
            } else {
              timeoutId = window.setTimeout(poll, 20);
            }
          };
          timeoutId = window.setTimeout(poll, 20);
        } else {
          timeoutId = window.setTimeout(stepAndRender, 85);
        }
      } else {
        rafId = requestAnimationFrame(stepAndRender);
      }
    };

    scheduleNext();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      microNormalTex.dispose();
      skyGeo.dispose();
      skyMat.dispose();
      plinth.geometry.dispose();
      plinthMat.dispose();
      vehicleGeo.dispose();
      vehicleMat.dispose();
      treeGeo.dispose();
      treeMat.dispose();
      dotGeo.dispose();
      dotMat.dispose();
      softTex.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      snowTex.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      mistGeo.dispose();
      mistMat.dispose();
      mistTex.dispose();
      pinGeo.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    rebuildTerrainRef.current?.();
  }, [props.grid, props.timelineFrame, props.terrainLayer, props.selectedTown, props.chaletMode, props.showContours]);

  useEffect(() => {
    syncAtmosphereRef.current?.();
  }, [props.activeTimeUtc, props.chaletMode, props.snapshot.cloudLow]);

  useEffect(() => {
    if (props.cameraAction) {
      syncCameraRef.current?.(props.cameraAction);
    }
  }, [props.cameraAction]);

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      data-testid="carpathian-3d-viewport"
      data-lod={lodLabel}
      data-cat-visible={catVisible ? 'true' : 'false'}
      data-camera-dist={cameraDist}
      data-selected-town={props.selectedTown}
    >
      {/* Isolated WebGL mount node with zero React children */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Sibling HTML overlay for crisp Romanian town pins & Cat trigger badge */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {screenPins.map((pin) => {
          const isSelected = pin.key === props.selectedTown;
          const offsetLeft = pin.key === 'Starchiojd' && catVisible;
          return (
            <button
              key={pin.key}
              type="button"
              onClick={() => props.onSelectTown(pin.key)}
              style={{
                transform: offsetLeft
                  ? `translate3d(${pin.x - 42}px, ${pin.y - 16}px, 0) translate(-100%, -100%)`
                  : `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -100%)`,
              }}
              className={`pointer-events-auto absolute top-0 left-0 px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors border shadow-sm cursor-pointer ${
                isSelected
                  ? 'bg-amber-400/95 text-slate-950 border-amber-200 font-semibold z-20'
                  : 'bg-slate-950/78 text-slate-100 border-white/20 hover:bg-slate-900/95 z-10'
              }`}
              aria-label={`Select ${pin.label} (${pin.elev} m)`}
            >
              <span>{pin.label}</span>
              {pin.snowVal >= 0.4 && (
                <span className={`ml-1 font-mono text-[10px] ${isSelected ? 'text-slate-900' : 'text-sky-300'}`}>
                  {pin.snowVal.toFixed(1)}cm
                </span>
              )}
            </button>
          );
        })}

        {catVisible && (
          <button
            type="button"
            data-testid="starchiojd-cat-badge"
            onClick={props.onCatClick}
            className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/88 border border-amber-300/70 text-amber-200 text-xs font-serif tracking-wide shadow-lg hover:bg-slate-900 cursor-pointer whitespace-nowrap"
          >
            catloverfroggie · Starchiojd
          </button>
        )}
      </div>
    </div>
  );
}
