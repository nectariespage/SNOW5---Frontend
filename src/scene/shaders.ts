import * as THREE from 'three';
import { ELEV_SCALE, WORLD_DEPTH, WORLD_WIDTH } from './metricTerrain';

export interface SharedSnowUniforms {
  uWeatherTex: { value: THREE.DataTexture };
  uWorldSize: { value: THREE.Vector2 };
  uSunDir: { value: THREE.Vector3 };
  uTime: { value: number };
  uSnowThresholdCm: { value: number };
  uShowContours: { value: number };
  uLayerMode: { value: number }; // 0=precip, 1=snowpack, 2=elev
  uEmissiveNight: { value: number };
  uElevScale: { value: number };
}

export function createWeatherDataTexture(width = 120, height = 100): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

export function createLandcoverDataTexture(width: number, height: number, pixels: Uint8ClampedArray): THREE.DataTexture {
  const copy = new Uint8Array(pixels.buffer.slice(0));
  const tex = new THREE.DataTexture(copy, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

const SNOW_NOISE_GLSL = `
float snowHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float snowNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(snowHash(i), snowHash(i + vec2(1.0, 0.0)), u.x),
    mix(snowHash(i + vec2(0.0, 1.0)), snowHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

/**
 * Injects unified GPU world-space snow accumulation, granular crystalline texture,
 * sun-aspect melt, and wet-thaw glossiness into MeshStandardMaterial (tree crowns,
 * house roofs, church spires, snow fences, bloc roofs).
 */
export function injectSnowCoverShader(
  material: THREE.MeshStandardMaterial,
  shared: SharedSnowUniforms,
  options: { snowScale?: number; upBias?: number; roughnessWhenSnow?: number } = {}
): void {
  const snowScale = options.snowScale ?? 1.0;
  const upBias = options.upBias ?? 0.25;
  const snowRough = options.roughnessWhenSnow ?? 0.86;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWeatherTex = shared.uWeatherTex;
    shader.uniforms.uWorldSize = shared.uWorldSize;
    shader.uniforms.uSunDir = shared.uSunDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSnowWorldPos;
        varying vec3 vSnowWorldNormal;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec3 _snwNormLocal = objectNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 _snwWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _snwWp = instanceMatrix * _snwWp;
          _snwNormLocal = mat3(instanceMatrix) * _snwNormLocal;
        #endif
        _snwWp = modelMatrix * _snwWp;
        vSnowWorldPos = _snwWp.xyz;
        vSnowWorldNormal = normalize(mat3(modelMatrix) * _snwNormLocal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uWeatherTex;
        uniform vec2 uWorldSize;
        uniform vec3 uSunDir;
        varying vec3 vSnowWorldPos;
        varying vec3 vSnowWorldNormal;
        ${SNOW_NOISE_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 _wuv = clamp(vSnowWorldPos.xz / uWorldSize + 0.5, 0.002, 0.998);
        vec4 _wx = texture2D(uWeatherTex, _wuv);
        float _packCm = _wx.r * 120.0;
        float _freshCm = _wx.g * 8.0;
        float _rainMm = _wx.b * 12.0;
        float _tempC = _wx.a * 50.0 - 25.0;

        float _upward = smoothstep(${(upBias - 0.12).toFixed(3)}, ${(upBias + 0.42).toFixed(3)}, vSnowWorldNormal.y);
        float _drift = snowNoise(vSnowWorldPos.xz * 0.55) * 0.25 + 0.84;
        float _granule = snowNoise(vSnowWorldPos.xz * 8.5) * 0.5 + snowNoise(vSnowWorldPos.xz * 22.0) * 0.5;
        float _sparkle = smoothstep(0.935, 0.995, snowHash(floor(vSnowWorldPos.xz * 18.0)));
        float _sunMelt = 1.0 - max(0.0, dot(vSnowWorldNormal, normalize(uSunDir))) * smoothstep(0.0, 5.0, _tempC) * 0.35;
        float _snowDepthMask = smoothstep(0.55, 8.0, (_packCm + _freshCm * 1.4) * ${snowScale.toFixed(3)} * _drift * _sunMelt);
        float _snowCover = clamp(_upward * _snowDepthMask, 0.0, 1.0);
        vec3 _snowShade = mix(vec3(0.84, 0.89, 0.96), vec3(0.98, 0.99, 1.0), _granule);
        _snowShade += vec3(0.10, 0.12, 0.15) * _sparkle * max(0.2, uSunDir.y + 0.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, _snowShade, _snowCover);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _wetThaw = clamp(smoothstep(0.2, 2.5, _rainMm) + smoothstep(0.6, 4.0, _tempC) * 0.45, 0.0, 0.85) * (1.0 - _snowCover);
        roughnessFactor = mix(roughnessFactor, ${snowRough.toFixed(2)} - _sparkle * 0.35, _snowCover);
        roughnessFactor = mix(roughnessFactor, 0.20, _wetThaw);`
      );
  };
}

/**
 * Carpathian Terrain PBR Material extending MeshStandardMaterial via onBeforeCompile:
 *  - High-res landcover_mask.png (Forest canopy R, Open meadow/rock/urban G, Water B)
 *  - Multi-scale procedural snow crust, wind-scoured snowbanks, granular sparkle & rocky ridges
 *  - Bilinear GPU weather field (snowpack, fresh snowfall tint, rain darkening & puddles)
 *  - Toggleable 250 m elevation contour lines
 */
export function createTerrainMaterial(
  landcoverTex: THREE.DataTexture,
  shared: SharedSnowUniforms
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLandcoverTex = { value: landcoverTex };
    shader.uniforms.uWeatherTex = shared.uWeatherTex;
    shader.uniforms.uWorldSize = shared.uWorldSize;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.uShowContours = shared.uShowContours;
    shader.uniforms.uLayerMode = shared.uLayerMode;
    shader.uniforms.uElevScale = shared.uElevScale;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrWorldPos;
        varying vec3 vTerrWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 _twp = modelMatrix * vec4(transformed, 1.0);
        vTerrWorldPos = _twp.xyz;
        vTerrWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uLandcoverTex;
        uniform sampler2D uWeatherTex;
        uniform vec2 uWorldSize;
        uniform vec3 uSunDir;
        uniform float uShowContours;
        uniform float uLayerMode;
        uniform float uElevScale;
        varying vec3 vTerrWorldPos;
        varying vec3 vTerrWorldNormal;
        ${SNOW_NOISE_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 _uv = clamp(vTerrWorldPos.xz / uWorldSize + 0.5, 0.001, 0.999);
        vec4 _lc = texture2D(uLandcoverTex, _uv);
        vec4 _wx = texture2D(uWeatherTex, _uv);

        float _elevM = vTerrWorldPos.y / max(0.05, uElevScale);
        float _micro = snowNoise(vTerrWorldPos.xz * 0.25) * 0.55 + snowNoise(vTerrWorldPos.xz * 1.45) * 0.30 + snowNoise(vTerrWorldPos.xz * 6.5) * 0.15;
        float _granule = snowNoise(vTerrWorldPos.xz * 9.5) * 0.6 + snowNoise(vTerrWorldPos.xz * 26.0) * 0.4;
        float _sparkle = smoothstep(0.955, 0.996, snowHash(floor(vTerrWorldPos.xz * 14.0)));
        float _slope = 1.0 - clamp(vTerrWorldNormal.y, 0.0, 1.0);

        // Biome palette
        vec3 _meadow = mix(vec3(0.28, 0.35, 0.21), vec3(0.39, 0.41, 0.26), _micro);
        vec3 _broadleaf = mix(vec3(0.18, 0.27, 0.15), vec3(0.26, 0.32, 0.18), _micro);
        vec3 _conifer = mix(vec3(0.08, 0.18, 0.12), vec3(0.13, 0.24, 0.16), _micro);
        vec3 _rock = mix(vec3(0.30, 0.32, 0.35), vec3(0.47, 0.46, 0.45), _micro);
        vec3 _urban = mix(vec3(0.39, 0.39, 0.38), vec3(0.49, 0.48, 0.45), _micro);
        vec3 _water = vec3(0.08, 0.22, 0.34);

        vec3 _baseCol = _meadow;
        if (_lc.r > 0.1) {
          vec3 _forestCol = mix(_broadleaf, _conifer, smoothstep(0.35, 0.92, _lc.r));
          _baseCol = mix(_baseCol, _forestCol, smoothstep(0.08, 0.45, _lc.r));
        }
        if (_lc.g > 0.52 && _lc.g < 0.84) {
          _baseCol = mix(_baseCol, _rock, smoothstep(0.52, 0.78, _lc.g));
        } else if (_lc.g >= 0.84) {
          _baseCol = mix(_baseCol, _urban, smoothstep(0.84, 0.96, _lc.g));
        }
        // Cliff/scree exposure on steep slopes and high alpine ridges
        float _cliffMask = smoothstep(0.42, 0.70, _slope) + smoothstep(1720.0, 2150.0, _elevM) * 0.65;
        _baseCol = mix(_baseCol, _rock, clamp(_cliffMask, 0.0, 0.9));

        // Elevation hypsometric tint when uLayerMode == 2
        if (uLayerMode > 1.5) {
          vec3 _lowCol = vec3(0.22, 0.38, 0.26);
          vec3 _midCol = vec3(0.56, 0.48, 0.33);
          vec3 _peakCol = vec3(0.76, 0.75, 0.76);
          vec3 _hypso = mix(_lowCol, _midCol, smoothstep(150.0, 1050.0, _elevM));
          _hypso = mix(_hypso, _peakCol, smoothstep(1050.0, 2400.0, _elevM));
          _baseCol = mix(_baseCol, _hypso, 0.68);
        }

        // Weather overlay (snowpack, fresh snowfall, wind-scoured snowbanks, liquid rain puddles)
        float _packCm = _wx.r * 120.0;
        float _freshCm = _wx.g * 8.0;
        float _rainMm = _wx.b * 12.0;

        float _windDrift = snowNoise(vTerrWorldPos.xz * 0.08 + vec2(3.1, 1.7)) * 0.26 + 0.84;
        float _snowAmt = smoothstep(0.6, 15.0, (_packCm + _freshCm * 1.6) * _windDrift) * (1.0 - smoothstep(0.44, 0.74, _slope));
        if (uLayerMode > 0.5 && uLayerMode < 1.5) {
          _snowAmt = max(_snowAmt, smoothstep(0.5, 42.0, _packCm) * 0.95);
        }
        // Dark Carpathian conifer canopies retain deep evergreen contrast through moderate snow
        float _canopyShield = smoothstep(0.25, 0.95, _lc.r) * (1.0 - smoothstep(28.0, 95.0, _packCm)) * 0.50;
        vec3 _snowCol = mix(vec3(0.81, 0.88, 0.95), vec3(0.97, 0.99, 1.0), smoothstep(0.18, 0.85, _granule));
        // Subtle blue snow-shadow tint on steep north/wind-scoured ridges + sparkling crystal glint
        _snowCol = mix(_snowCol, vec3(0.74, 0.84, 0.95), clamp(_slope * 0.65 + (1.0 - _micro) * 0.14, 0.0, 0.45));
        _snowCol += vec3(0.08, 0.10, 0.13) * _sparkle * clamp(uSunDir.y + 0.25, 0.0, 1.0);
        // Fresh snow cyan-ice highlight where actively snowing
        _snowCol = mix(_snowCol, vec3(0.78, 0.91, 1.0), clamp(_freshCm * 0.22, 0.0, 0.55));
        _baseCol = mix(_baseCol, _snowCol, clamp(_snowAmt * (1.0 - _canopyShield), 0.0, 0.96));

        // Wet rain/thaw darkening & puddle tint (when not deeply snow-covered)
        float _wetMask = clamp(smoothstep(0.15, 2.2, _rainMm) * (1.0 - _snowAmt * 0.85), 0.0, 1.0);
        if (uLayerMode < 0.5 && _rainMm > 0.15) {
          _baseCol = mix(_baseCol, vec3(0.16, 0.34, 0.48), clamp(_rainMm * 0.14, 0.0, 0.48));
        } else {
          _baseCol *= mix(1.0, 0.72, _wetMask);
        }

        // Rivers & reservoirs from landcover blue channel
        if (_lc.b > 0.5) {
          _baseCol = mix(_baseCol, _water, smoothstep(0.45, 0.92, _lc.b));
        }

        // Crisp 250m contour lines
        if (uShowContours > 0.5) {
          float _cBand = abs(fract(_elevM / 250.0) - 0.5);
          float _cLine = 1.0 - smoothstep(0.0, 0.025, _cBand);
          _baseCol = mix(_baseCol, _baseCol * 0.74 + vec3(0.05, 0.08, 0.12), _cLine * 0.38);
        }

        diffuseColor.rgb = _baseCol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _puddle = smoothstep(0.62, 0.86, _micro) * _wetMask;
        float _waterMask = smoothstep(0.5, 0.9, _lc.b);
        roughnessFactor = mix(0.88, 0.82 - _sparkle * 0.3, _snowAmt);
        roughnessFactor = mix(roughnessFactor, 0.15, clamp(_puddle + _waterMask, 0.0, 1.0));`
      );
  };

  void WORLD_WIDTH;
  void WORLD_DEPTH;
  void ELEV_SCALE;
  return mat;
}

/**
 * Distinct Winter Road Material:
 *  - Uses UV.x across the road ribbon (0 = left curb, 0.5 = centerline, 1 = right curb)
 *  - Under snow: dark salted/wet tire wheel tracks at 0.28 & 0.72, granular slush median,
 *    and plowed snow crust shoulders along curbs (<0.14 & >0.86)
 *  - Under rain/thaw: dark wet asphalt with curb puddles and crisp specular sheen
 */
export function createRoadMaterial(
  shared: SharedSnowUniforms,
  options: { isDirtOrTrack?: boolean } = {}
): THREE.MeshStandardMaterial {
  const isDirt = Boolean(options.isDirtOrTrack);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: isDirt ? 0.9 : 0.72,
    metalness: isDirt ? 0.0 : 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeatherTex = shared.uWeatherTex;
    shader.uniforms.uWorldSize = shared.uWorldSize;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRoadWorldPos;
        varying vec2 vRoadUv;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vRoadUv = uv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 _rwp = modelMatrix * vec4(transformed, 1.0);
        vRoadWorldPos = _rwp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uWeatherTex;
        uniform vec2 uWorldSize;
        varying vec3 vRoadWorldPos;
        varying vec2 vRoadUv;
        ${SNOW_NOISE_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 _ruv = clamp(vRoadWorldPos.xz / uWorldSize + 0.5, 0.002, 0.998);
        vec4 _rwx = texture2D(uWeatherTex, _ruv);
        float _rPack = _rwx.r * 120.0;
        float _rFresh = _rwx.g * 8.0;
        float _rRain = _rwx.b * 12.0;
        float _rTemp = _rwx.a * 50.0 - 25.0;

        float _roadGrain = snowNoise(vRoadWorldPos.xz * 4.2) * 0.65 + snowNoise(vRoadWorldPos.xz * 15.0) * 0.35;
        float _across = vRoadUv.x;

        // Dual wheel-track channels at u=0.28 and u=0.72
        float _tL = exp(-pow((_across - 0.28) / 0.11, 2.0));
        float _tR = exp(-pow((_across - 0.72) / 0.11, 2.0));
        float _wheelTracks = clamp(_tL + _tR, 0.0, 1.0);
        float _curbSnow = clamp(smoothstep(0.18, 0.03, _across) + smoothstep(0.82, 0.97, _across), 0.0, 1.0);

        float _snowFactor = smoothstep(0.8, 7.5, _rPack + _rFresh * 1.5);
        float _wetFactor = clamp(smoothstep(0.12, 1.4, _rRain) + smoothstep(0.4, 3.0, _rTemp) * 0.5 * step(0.5, _rPack), 0.0, 1.0);

        // Micro asphalt/gravel texture
        diffuseColor.rgb *= mix(0.88, 1.12, _roadGrain);

        if (_snowFactor > 0.02) {
          vec3 _slushCol = ${isDirt ? 'vec3(0.44, 0.42, 0.39)' : 'vec3(0.58, 0.63, 0.69)'};
          vec3 _packedSnowCol = vec3(0.86, 0.91, 0.96);
          vec3 _saltedTrackCol = ${isDirt ? 'vec3(0.24, 0.19, 0.14)' : 'vec3(0.16, 0.18, 0.22)'};

          // Center strip + edges hold slush/packed snow while salted tire tracks cut dark lines
          float _slushMask = mix(0.75, 0.18, _wheelTracks) * _snowFactor;
          diffuseColor.rgb = mix(diffuseColor.rgb, _saltedTrackCol, _wheelTracks * _snowFactor * 0.78);
          diffuseColor.rgb = mix(diffuseColor.rgb, _slushCol, _slushMask * (0.65 + 0.35 * _roadGrain));
          diffuseColor.rgb = mix(diffuseColor.rgb, _packedSnowCol, _curbSnow * _snowFactor * 0.92);
        } else if (_wetFactor > 0.05) {
          // Wet asphalt darkens visibly, especially along wheel paths & curb puddles
          diffuseColor.rgb *= mix(1.0, 0.62, _wetFactor * (0.5 + 0.5 * _wheelTracks));
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _shinyTrack = _wheelTracks * clamp(_snowFactor + _wetFactor, 0.0, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.86, _curbSnow * _snowFactor);
        roughnessFactor = mix(roughnessFactor, ${isDirt ? '0.45' : '0.16'}, clamp(_shinyTrack + _wetFactor * 0.65, 0.0, 0.92));`
      );
  };

  return mat;
}
