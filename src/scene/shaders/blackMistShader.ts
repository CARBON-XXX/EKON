import * as THREE from 'three';

export interface BlackMistUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uIntensity: THREE.IUniform<number>;
  uPulse: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uSeed: THREE.IUniform<number>;
  uNoiseTex: THREE.IUniform<THREE.DataTexture>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uEdgeColor: THREE.IUniform<THREE.Color>;
  uWispColor: THREE.IUniform<THREE.Color>;
  uAccentColor: THREE.IUniform<THREE.Color>;
}

export interface BlackMistMaterialOptions {
  intensity?: number;
  opacity?: number;
  seed?: number;
  coreColor?: THREE.ColorRepresentation;
  edgeColor?: THREE.ColorRepresentation;
  wispColor?: THREE.ColorRepresentation;
  accentColor?: THREE.ColorRepresentation;
}

const NOISE_TEX_SIZE = 256;
let cachedMistNoiseTexture: THREE.DataTexture | null = null;

// 16 unit-circle gradient vectors for zero-trig periodic Perlin noise baking
const GRAD_X = new Float32Array(16);
const GRAD_Y = new Float32Array(16);
for (let i = 0; i < 16; i++) {
  const a = (i / 16) * Math.PI * 2;
  GRAD_X[i] = Math.cos(a);
  GRAD_Y[i] = Math.sin(a);
}

function hashGradIndex(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) & 15;
}

function periodicPerlin2D(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;

  const ix0 = x0 % period;
  const iy0 = y0 % period;
  const ix1 = ix0 + 1 === period ? 0 : ix0 + 1;
  const iy1 = iy0 + 1 === period ? 0 : iy0 + 1;

  const g00 = hashGradIndex(ix0, iy0, seed);
  const g10 = hashGradIndex(ix1, iy0, seed);
  const g01 = hashGradIndex(ix0, iy1, seed);
  const g11 = hashGradIndex(ix1, iy1, seed);

  const n00 = GRAD_X[g00] * fx + GRAD_Y[g00] * fy;
  const n10 = GRAD_X[g10] * (fx - 1) + GRAD_Y[g10] * fy;
  const n01 = GRAD_X[g01] * fx + GRAD_Y[g01] * (fy - 1);
  const n11 = GRAD_X[g11] * (fx - 1) + GRAD_Y[g11] * (fy - 1);

  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 255;
  return (v * 255 + 0.5) | 0;
}

/**
 * Lazily bakes and caches a seamless tileable 256x256 RGBA multi-octave noise texture:
 * - R: smooth 4-octave fBm (primary smoke density + warp X)
 * - G: decorrelated 4-octave fBm (secondary smoke + warp Y)
 * - B: 3-octave ridged turbulence (ink tendrils & crimson crisis veins)
 * - A: 3-octave high-frequency fine wisps (feathered borders & wispy edges)
 */
function getOrCreateMistNoiseTexture(): THREE.DataTexture {
  if (cachedMistNoiseTexture) return cachedMistNoiseTexture;

  const size = NOISE_TEX_SIZE;
  const data = new Uint8Array(size * size * 4);
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    for (let x = 0; x < size; x++) {
      const u = x * invSize;

      // R: 4-octave smooth fBm
      const fbmR =
        periodicPerlin2D(u, v, 4, 11) * 0.54 +
        periodicPerlin2D(u, v, 8, 17) * 0.26 +
        periodicPerlin2D(u, v, 16, 23) * 0.13 +
        periodicPerlin2D(u, v, 32, 31) * 0.07;

      // G: decorrelated 4-octave smooth fBm
      const fbmG =
        periodicPerlin2D(u, v, 4, 47) * 0.54 +
        periodicPerlin2D(u, v, 8, 53) * 0.26 +
        periodicPerlin2D(u, v, 16, 59) * 0.13 +
        periodicPerlin2D(u, v, 32, 67) * 0.07;

      // B: 3-octave ridged turbulence
      const r0 = 1 - Math.min(1, Math.abs(periodicPerlin2D(u, v, 6, 83) * 1.48));
      const r1 = 1 - Math.min(1, Math.abs(periodicPerlin2D(u, v, 12, 89) * 1.48));
      const r2 = 1 - Math.min(1, Math.abs(periodicPerlin2D(u, v, 24, 97) * 1.48));
      const ridged = r0 * r0 * 0.58 + r1 * r1 * 0.28 + r2 * r2 * 0.14;

      // A: 3-octave high-frequency fine wisps
      const wisps =
        periodicPerlin2D(u, v, 10, 131) * 0.56 +
        periodicPerlin2D(u, v, 20, 137) * 0.29 +
        periodicPerlin2D(u, v, 40, 149) * 0.15;

      const idx = (y * size + x) * 4;
      data[idx] = clampByte(0.5 + fbmR * 0.96);
      data[idx + 1] = clampByte(0.5 + fbmG * 0.96);
      data[idx + 2] = clampByte(ridged * 1.04);
      data[idx + 3] = clampByte(0.5 + wisps * 0.98);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  cachedMistNoiseTexture = tex;
  return tex;
}

export const BLACK_MIST_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uSeed;

varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  vUv = uv;

  vec3 pos = position;
  float speed = 0.68 + clamp(uIntensity, 0.3, 2.5) * 0.38;
  float t = uTime * speed + uSeed * 6.2831853;

  // Fluid S-curve billowing stronger down in the trailing ink wisps, anchored near brim
  float hang = smoothstep(0.94, 0.08, uv.y);
  float edgeCurl = abs(uv.x - 0.5) * 2.0;

  float swayX =
    sin(t * 1.1 + uv.y * 5.2 + uSeed * 4.7) * 0.11 * hang +
    cos(t * 1.85 - uv.y * 7.4 + uv.x * 3.2) * 0.045 * hang * edgeCurl;
  float billowZ =
    cos(t * 0.88 + uv.x * 5.8 - uv.y * 4.1 + uSeed * 2.9) * 0.095 * hang * (0.7 + 0.3 * uIntensity);
  float driftY = sin(t * 1.35 + uv.x * 6.2831 + uSeed * 3.3) * 0.03 * hang;

  pos.x += swayX * (0.75 + 0.25 * uIntensity);
  pos.y += driftY;
  pos.z += billowZ;

  vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
  vNormalDir = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - worldPosition.xyz);

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const BLACK_MIST_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uPulse;
uniform float uOpacity;
uniform float uSeed;
uniform sampler2D uNoiseTex;
uniform vec3 uCoreColor;
uniform vec3 uEdgeColor;
uniform vec3 uWispColor;
uniform vec3 uAccentColor;

varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  float intensity = clamp(uIntensity, 0.25, 3.0);
  float pulse = clamp(uPulse, 0.0, 1.5);
  float t = uTime * (0.24 + intensity * 0.13) + uSeed * 17.3;

  // x in [-1, 1], y in [0, 1] (top under brim = 1, wispy tail = 0)
  vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);

  // Outward curling vortex displacement so smoke sweeps left/right in organic tendrils
  float swirlBand = smoothstep(0.04, 0.55, p.y) * smoothstep(0.96, 0.58, p.y);
  float curlX = sin(p.y * 8.5 - t * 2.1 + uSeed * 6.283) * 0.24 * swirlBand;
  float oneMinusY = max(0.0001, 1.0 - p.y);
  float sweepOut = sign(p.x + 0.0001) * oneMinusY * sqrt(oneMinusY) * 0.22 * sin(p.y * 6.0 - t * 1.4);
  vec2 qCoord = vec2(p.x + curlX + sweepOut, p.y);

  // 3 cheap tileable texture2D lookups with cross-scrolling domain warp (replaces 19x 3D snoise)
  vec2 seedOff = vec2(uSeed * 0.37, uSeed * 0.61);
  vec4 sWarp = texture2D(uNoiseTex, qCoord * vec2(0.42, 0.48) + vec2(0.0, -t * 0.14) + seedOff);
  vec2 warp1 = (sWarp.rg - 0.5) * (1.22 + intensity * 0.24);

  vec4 sMain = texture2D(
    uNoiseTex,
    qCoord * vec2(0.54, 0.58) + warp1 * 0.32 + vec2(uSeed * 0.53 + t * 0.04, -t * 0.21 - uSeed * 0.29)
  );
  vec4 sDetail = texture2D(
    uNoiseTex,
    qCoord * vec2(0.92, 0.96) - warp1 * 0.38 + vec2(-uSeed * 0.71 - t * 0.06, -t * 0.31 + uSeed * 0.43)
  );

  float mainSmoke = mix(sMain.r, sDetail.g, 0.32);
  float tendrils = mix(sMain.b, sDetail.b, 0.52);
  float fineWisps = mix(sMain.a, sDetail.a, 0.54);

  // Tapered ghostly V-plume envelope (ZERO circular disc)
  float plumeWidth =
    0.26 * smoothstep(0.02, 0.34, p.y) +
    0.34 * smoothstep(0.18, 0.54, p.y) * smoothstep(0.95, 0.62, p.y) +
    0.18 * smoothstep(0.55, 0.82, p.y) * smoothstep(0.98, 0.80, p.y);

  float xWarp = abs(p.x + warp1.x * 0.58 + (mainSmoke - 0.5) * 0.42);
  float horizMask = smoothstep(plumeWidth + 0.46 * tendrils, max(0.04, plumeWidth * 0.22), xWarp);

  float vertTop = smoothstep(0.98, 0.72, p.y + (fineWisps - 0.5) * 0.16);
  float vertBot = smoothstep(0.02, 0.34, p.y + (tendrils - 0.42) * 0.38);
  float envelope = horizMask * vertTop * vertBot;

  // Compact irregular abyssal shadow pocket directly behind neck & dissolving lower coat void
  vec2 voidCenterCoord = vec2((p.x + warp1.x * 0.24) * 2.15, (p.y - 0.62 + warp1.y * 0.14) * 2.55);
  float eyeVoid = smoothstep(1.05, 0.14, length(voidCenterCoord) - (mainSmoke - 0.44) * 0.48) * vertTop;

  // Combine wispy filaments, curling smoke body, and deep inner velvet abyss
  float wispField = envelope * (0.50 * mainSmoke + 0.76 * tendrils + 0.28 * fineWisps);
  float rawDensity = clamp(wispField * (0.98 + intensity * 0.20) + eyeVoid * 0.88, 0.0, 1.0);

  // Aggressive wispy erosion along outer borders so tendrils dissolve cleanly into dark air
  float edgeFade =
    smoothstep(0.0, 0.18, vUv.x) *
    smoothstep(1.0, 0.82, vUv.x) *
    smoothstep(0.0, 0.18, vUv.y) *
    smoothstep(1.0, 0.86, vUv.y);

  float alpha = smoothstep(0.16, 0.72, rawDensity) * edgeFade * uOpacity;
  float filamentAlpha =
    smoothstep(0.56, 0.90, tendrils) *
    smoothstep(0.08, 0.42, envelope) *
    edgeFade *
    uOpacity *
    0.42;
  alpha = clamp(max(alpha, filamentAlpha), 0.0, 0.98);

  if (alpha < 0.015) {
    discard;
  }

  // Ultra-velvety pitch-black shading with restrained obsidian ridge relief
  float ridgeRelief = smoothstep(0.38, 0.88, tendrils) * (1.0 - eyeVoid * 0.92);
  float outerVapor = smoothstep(0.72, 0.14, rawDensity);

  vec3 col = mix(uEdgeColor, uCoreColor, clamp(eyeVoid * 0.96 + rawDensity * 0.80, 0.0, 1.0));
  col = mix(col, uWispColor, ridgeRelief * (0.24 + 0.34 * outerVapor));

  // Subtle internal deep-crimson crisis veins during Boss attacks or Trinity curse flings
  float veinMask =
    smoothstep(0.60, 0.90, tendrils) *
    smoothstep(0.22, 0.65, rawDensity) *
    (1.0 - eyeVoid * 0.75);
  col += uAccentColor * veinMask * (pulse * 0.85 + max(0.0, intensity - 1.35) * 0.16);

  // Restrained obsidian edge sheen
  float ndotv = clamp(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.0, 1.0);
  float oneMinusN = 1.0 - ndotv;
  float fresnel = oneMinusN * oneMinusN * oneMinusN;
  col = mix(col, uWispColor * 1.05, fresnel * 0.10 * (1.0 - eyeVoid));

  gl_FragColor = vec4(col, alpha);
}
`;

export function createBlackMistUniforms(
  options: BlackMistMaterialOptions = {},
): BlackMistUniforms {
  return {
    uTime: { value: 0 },
    uIntensity: { value: options.intensity ?? 1.0 },
    uPulse: { value: 0 },
    uOpacity: { value: options.opacity ?? 0.96 },
    uSeed: { value: options.seed ?? 0.0 },
    uNoiseTex: { value: getOrCreateMistNoiseTexture() },
    uCoreColor: { value: new THREE.Color(options.coreColor ?? '#010102') },
    uEdgeColor: { value: new THREE.Color(options.edgeColor ?? '#040406') },
    uWispColor: { value: new THREE.Color(options.wispColor ?? '#0B0C10') },
    uAccentColor: { value: new THREE.Color(options.accentColor ?? '#6E1418') },
  };
}

export function createBlackMistMaterial(
  options: BlackMistMaterialOptions = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: createBlackMistUniforms(options),
    vertexShader: BLACK_MIST_VERTEX_SHADER,
    fragmentShader: BLACK_MIST_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });
}
