import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { CardId, LanguageMode, MinionInstance, OngoingInstance } from '../engine/types';
import type { CardActivationTone } from '../sequencer/types';
import { getOrCreateCardTexture, releaseCardTexture, retainCardTexture } from './CardTextureCache';
import { useTableVisualStyle } from './tablePictures';
import type { CardFlight } from './handDeal';

let cachedSoftHaloTex: THREE.CanvasTexture | null = null;
const cachedShredBadgeTextures = new Map<number, THREE.CanvasTexture>();
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const HAND_EMISSIVE_INTENSITY = 0.3;
const HAND_EMISSIVE_COLOR = '#FFF8EC';
/** Black metal neither scatters nor mirrors the lamps: only the card's own light is left */
const OWN_LIGHT_TINT = '#000000';
// Unavailable (Undo with nothing to take back): ~62% of the normal on-screen brightness, still fully readable
const DISABLED_HAND_EMISSIVE_INTENSITY = 0.2;
const DISABLED_HAND_EMISSIVE_COLOR = '#F2F0EC';
const DISABLED_FRONT_TINT = '#CDCFD1';
const DISABLED_EDGE_TINT = '#777B80';
const DISABLED_ENV_INTENSITY = 0.3;

interface SharedCardPlaneResources {
  hitboxGeo: THREE.PlaneGeometry;
  hitboxMat: THREE.MeshBasicMaterial;
  shadowGeo: THREE.PlaneGeometry;
  shadowMat: THREE.MeshBasicMaterial;
  haloGeo: THREE.PlaneGeometry;
  activationWaveGeo: THREE.PlaneGeometry;
}

let sharedCardPlaneResources: SharedCardPlaneResources | null = null;

function getSharedCardPlaneResources(): SharedCardPlaneResources {
  if (sharedCardPlaneResources) return sharedCardPlaneResources;
  sharedCardPlaneResources = {
    hitboxGeo: new THREE.PlaneGeometry(1.24, 1.84),
    // material.visible = false skips WebGL draw calls while preserving Raycaster hits
    hitboxMat: new THREE.MeshBasicMaterial({
      visible: false,
      side: THREE.DoubleSide,
    }),
    shadowGeo: new THREE.PlaneGeometry(1.26, 1.87),
    shadowMat: new THREE.MeshBasicMaterial({
      color: '#090502',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    haloGeo: new THREE.PlaneGeometry(1.44, 2.06),
    activationWaveGeo: new THREE.PlaneGeometry(1.22, 1.82),
  };
  return sharedCardPlaneResources;
}

interface ActivationTonePalette {
  emissive: string;
  edge: string;
  wave: string;
  rim: string;
  halo: string;
}

function getActivationTonePalette(tone: CardActivationTone): ActivationTonePalette {
  switch (tone) {
    case 'emerald':
      return {
        emissive: '#4AA67E',
        edge: '#7CD8AE',
        wave: '#D2FAE4',
        rim: '#6ED1A2',
        halo: '#88E5B8',
      };
    case 'prussian':
      return {
        emissive: '#4888BE',
        edge: '#7CB8EA',
        wave: '#D2EBFC',
        rim: '#6EB2E8',
        halo: '#8CC9F6',
      };
    case 'ivory':
      return {
        emissive: '#D8BA7C',
        edge: '#F4DBA4',
        wave: '#FFF8E2',
        rim: '#F0CF84',
        halo: '#FFEEBF',
      };
    case 'crimson':
      return {
        emissive: '#C95A3E',
        edge: '#F29A62',
        wave: '#FFDFB5',
        rim: '#ED824E',
        halo: '#FFA872',
      };
    case 'gold':
    default:
      return {
        emissive: '#D8AD52',
        edge: '#F6D178',
        wave: '#FFF2C2',
        rim: '#F4C962',
        halo: '#FFE48E',
      };
  }
}

function createCardActivationWaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#FFF2C2') },
      uRimColor: { value: new THREE.Color('#F4C962') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      varying vec2 vUv;

      float roundedRectSdf(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      void main() {
        vec2 p = vUv - vec2(0.5);
        float sdf = roundedRectSdf(p, vec2(0.475, 0.48), 0.045);
        float insideMask = smoothstep(0.012, -0.008, sdf);
        if (insideMask <= 0.001) discard;

        // Silky diagonal luminous wave sweeping bottom-left -> top-right across card face
        float diag = vUv.x * 0.68 + vUv.y * 0.32;
        float sweep = uProgress * 1.62 - 0.31;
        float mainBand = exp(-pow((diag - sweep) / 0.135, 2.0));
        float trailBand = exp(-pow((diag - (sweep - 0.19)) / 0.095, 2.0)) * 0.42;
        float sheen = (mainBand + trailBand) * sin(clamp(uProgress, 0.0, 1.0) * 3.14159265);

        // Luminous antique-gold / emerald inner rim glow hugging rounded card perimeter
        float rimBand = smoothstep(-0.115, -0.012, sdf) * insideMask;
        float env = sin(pow(clamp(uProgress, 0.0, 1.0), 0.72) * 3.14159265);
        float rimGlow = rimBand * (0.58 * env + 0.55 * mainBand);

        vec3 col = uColor * (sheen * 0.85) + uRimColor * (rimGlow * 0.92);
        float alpha = clamp((sheen * 0.62 + rimGlow * 0.78) * uOpacity * insideMask, 0.0, 1.0);
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

function createShredCrossMarkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uLocked: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <clipping_planes_pars_vertex>
      varying vec2 vUv;
      void main() {
        #include <begin_vertex>
        vUv = uv;
        #include <project_vertex>
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <clipping_planes_pars_fragment>
      uniform float uProgress;
      uniform float uLocked;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      float roundedRectSdf(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      float segDist(vec2 p, vec2 a, vec2 b, out float along) {
        vec2 pa = p - a;
        vec2 ba = b - a;
        along = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
        return length(pa - ba * along);
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        #include <clipping_planes_fragment>
        if (uOpacity <= 0.004) discard;

        vec2 p = vUv - vec2(0.5);
        float cardSdf = roundedRectSdf(p, vec2(0.475, 0.482), 0.042);
        float insideCard = smoothstep(0.01, -0.008, cardSdf);
        if (insideCard <= 0.001) discard;

        // 1. Subtle crimson archival cancellation border frame & dim vignette
        float borderBand = smoothstep(-0.045, -0.008, cardSdf) * insideCard;
        float innerHair = exp(-pow((cardSdf + 0.028) / 0.0055, 2.0)) * insideCard;

        // 2. Four mechanical corner crop brackets (tighten inward when locked!)
        float bracketInset = mix(0.022, 0.0, uLocked) + (1.0 - uLocked) * 0.006 * sin(uTime * 5.2);
        vec2 ap = abs(p);
        vec2 cornerOrigin = vec2(0.415 - bracketInset, 0.425 - bracketInset);
        float hArm = step(cornerOrigin.x - 0.085, ap.x) * step(ap.x, cornerOrigin.x + 0.006)
                   * smoothstep(0.009, 0.003, abs(ap.y - cornerOrigin.y));
        float vArm = step(cornerOrigin.y - 0.085, ap.y) * step(ap.y, cornerOrigin.y + 0.006)
                   * smoothstep(0.009, 0.003, abs(ap.x - cornerOrigin.x));
        float brackets = clamp(hArm + vArm, 0.0, 1.0);

        // 3. Dual-stroke crimson ink cancellation cross ('X') across the card face
        float p1 = clamp(uProgress / 0.56, 0.0, 1.0);
        float p2 = clamp((uProgress - 0.36) / 0.64, 0.0, 1.0);

        vec2 a1 = vec2(-0.30, 0.31);
        vec2 b1 = mix(a1, vec2(0.30, -0.31), p1);
        vec2 a2 = vec2(0.30, 0.31);
        vec2 b2 = mix(a2, vec2(-0.30, -0.31), p2);

        float t1 = 0.0;
        float t2 = 0.0;
        float d1 = p1 > 0.01 ? segDist(p, a1, b1, t1) : 9.0;
        float d2 = p2 > 0.01 ? segDist(p, a2, b2, t2) : 9.0;

        // Tapered nib thickness + subtle dry-ink paper grain
        float grain = (hash21(floor(vUv * vec2(220.0, 320.0))) - 0.5) * 0.0045;
        float wBase = mix(0.024, 0.031, uLocked);
        float w1 = wBase * (0.72 + 0.36 * sin(t1 * 3.14159)) + grain;
        float w2 = wBase * (0.72 + 0.36 * sin(t2 * 3.14159)) + grain;

        float strokeCore1 = smoothstep(w1, w1 * 0.42, d1);
        float strokeCore2 = smoothstep(w2, w2 * 0.42, d2);
        float crossCore = max(strokeCore1, strokeCore2);

        float outline1 = smoothstep(w1 + 0.010, w1 + 0.001, d1) * (1.0 - strokeCore1);
        float outline2 = smoothstep(w2 + 0.010, w2 + 0.001, d2) * (1.0 - strokeCore2);
        float crossOutline = max(outline1, outline2) * (1.0 - crossCore);

        // Center archival cancellation ring reticle
        float rCenter = length(p * vec2(1.0, 1.46));
        float reticle = exp(-pow((rCenter - 0.115) / 0.006, 2.0)) * mix(0.42, 0.68, uLocked);

        float pulse = mix(0.86 + 0.14 * sin(uTime * 5.6), 1.0, uLocked);

        vec3 crimsonInk = mix(vec3(0.76, 0.16, 0.12), vec3(0.64, 0.08, 0.06), uLocked);
        vec3 crimsonHot = vec3(0.90, 0.24, 0.17);
        vec3 parchmentRim = vec3(0.95, 0.87, 0.68);
        vec3 brassCol = mix(vec3(0.82, 0.32, 0.22), vec3(0.86, 0.71, 0.39), uLocked);

        vec3 col = vec3(0.0);
        float alpha = 0.0;

        // Dark crimson veil when locked so marked cards stand out unmistakably in the fan
        float veilA = mix(0.04, 0.15, uLocked) * insideCard;
        col += vec3(0.22, 0.03, 0.02) * veilA;
        alpha = max(alpha, veilA);

        // Perimeter border & hairline
        float rimA = (borderBand * mix(0.22, 0.44, uLocked) + innerHair * 0.48) * pulse;
        col = mix(col, crimsonHot, clamp(rimA * 1.2, 0.0, 1.0));
        alpha = max(alpha, rimA);

        // Reticle & corner crop brackets
        float brA = max(brackets * mix(0.72, 0.94, uLocked), reticle);
        col = mix(col, brassCol, clamp(brA, 0.0, 1.0));
        alpha = max(alpha, brA);

        // Parchment contrast outline around the 'X'
        float outA = crossOutline * mix(0.55, 0.86, uLocked);
        col = mix(col, parchmentRim, clamp(outA, 0.0, 1.0));
        alpha = max(alpha, outA);

        // Solid crimson cancellation 'X'
        float xA = crossCore * mix(0.84, 0.97, uLocked) * pulse;
        vec3 xCol = mix(crimsonInk, crimsonHot, 0.28 * (1.0 - uLocked));
        col = mix(col, xCol, clamp(xA, 0.0, 1.0));
        alpha = max(alpha, xA);

        alpha *= uOpacity * insideCard;
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    clipping: true,
    side: THREE.FrontSide,
  });
}

function getOrCreateShredOrderBadgeTexture(order: number): THREE.CanvasTexture {
  const clamped = Math.max(1, Math.min(20, Math.round(order)));
  const hit = cachedShredBadgeTextures.get(clamped);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 56;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Riveted dark-iron & crimson brass tag (`✕ #1`)
    ctx.fillStyle = '#180d0b';
    ctx.fillRect(2, 2, 124, 52);
    ctx.strokeStyle = '#d4af6a';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(4, 4, 120, 48);
    ctx.fillStyle = '#8f1912';
    ctx.fillRect(8, 8, 40, 40);

    ctx.fillStyle = '#f6ebd2';
    ctx.font = 'bold 26px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', 28, 29);

    ctx.fillStyle = '#f3dfb4';
    ctx.font = 'bold 27px "Courier New", monospace';
    ctx.fillText(`#${clamped}`, 84, 30);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedShredBadgeTextures.set(clamped, tex);
  return tex;
}

function createHistoricalGoldEdgeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReducedMotion: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uReducedMotion;
      varying vec2 vUv;

      float roundedRectSdf(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      void main() {
        vec2 p = vUv - vec2(0.5);
        float sdf = roundedRectSdf(p, vec2(0.478, 0.484), 0.036);
        float outerMask = smoothstep(0.012, -0.005, sdf);
        if (outerMask <= 0.001) discard;

        // Delicate antique-gold rim hugging only the outermost border
        float rimBand = smoothstep(-0.046, -0.006, sdf) * outerMask;
        float fineHairline = exp(-pow((sdf + 0.014) / 0.0085, 2.0)) * outerMask;

        // Quiet slow traveling champagne-gold glint around the perimeter
        float angle = atan(p.y, p.x);
        float orbit = mod(uTime * 0.85, 6.2831853) - 3.14159265;
        float d1 = abs(atan(sin(angle - orbit), cos(angle - orbit)));
        float d2 = abs(atan(sin(angle - orbit + 3.14159265), cos(angle - orbit + 3.14159265)));
        float travelingGlint = (exp(-pow(d1 / 0.62, 2.0)) + 0.55 * exp(-pow(d2 / 0.72, 2.0))) * (1.0 - uReducedMotion);
        float breathe = mix(0.86 + 0.14 * sin(uTime * 1.45), 0.92, uReducedMotion);

        vec3 baseGold = vec3(0.87, 0.72, 0.39);
        vec3 glintGold = vec3(1.0, 0.94, 0.74);

        vec3 col = baseGold * (rimBand * 0.42 + fineHairline * 0.48) * breathe
                 + glintGold * (rimBand * 0.52 + fineHairline * 0.65) * travelingGlint * 0.58;
        float alpha = clamp((rimBand * 0.24 + fineHairline * 0.32) * breathe + rimBand * travelingGlint * 0.24, 0.0, 0.58);
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

function getSoftRoundedHaloTexture(): THREE.CanvasTexture {
  if (cachedSoftHaloTex) return cachedSoftHaloTex;
  const W = 256;
  const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, W, H);

    const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    const passes = [
      { pad: 8, blur: 24, alpha: 0.24 },
      { pad: 14, blur: 14, alpha: 0.38 },
      { pad: 20, blur: 7, alpha: 0.56 },
    ];
    for (const p of passes) {
      ctx.save();
      ctx.shadowColor = 'rgba(255, 255, 255, 1)';
      ctx.shadowBlur = p.blur;
      ctx.strokeStyle = `rgba(255, 255, 255, ${p.alpha})`;
      ctx.lineWidth = 8;
      drawRoundRect(p.pad, p.pad, W - p.pad * 2, H - p.pad * 2, 20);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    drawRoundRect(24, 24, W - 48, H - 48, 12);
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSoftHaloTex = tex;
  return tex;
}

export interface Card3DProps {
  cardId: CardId;
  practiceFace?: import('../engine/types').CardDef;
  lang: LanguageMode;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  hp?: number;
  baseMaxHp?: number;
  minion?: MinionInstance;
  ongoing?: OngoingInstance;
  stamped?: boolean;
  isLocked?: boolean;
  /** Cleanly desaturates/dims the card face & 3D edge frame without showing lock chains (e.g. unavailable Undo card) */
  disabled?: boolean;
  costDanger?: boolean;
  /** True when enemy minion reached 0 HP during Player Action Phase (desaturated ash gray until End-Turn removal) */
  incapacitated?: boolean;
  /** Nonce triggers ~380ms violent shudder right when minion becomes incapacitated */
  incapacitateNonce?: number;
  highlightMode?: 'none' | 'selected' | 'target_gold' | 'target_red' | 'playable' | 'tutorial';
  /** Optional custom CanvasTexture override (e.g. Subturn 3 Final Reckoning card) */
  textureOverride?: THREE.CanvasTexture | null;
  /** Nonce triggers tactile combat lunge impulse */
  lungeNonce?: number;
  lungeDirZ?: number;
  /** Nonce triggers hit flash & micro-recoil */
  hitNonce?: number;
  /** Nonce triggers ongoing card lift + antique gold / Prussian blue glow pulse */
  pulseNonce?: number;
  /** Nonce triggers rich 3D activation flourish (lift, scale-pop, subtle tilt, diagonal sheen wave & rim glow) */
  activationNonce?: number;
  /** Color tone for activation flourish (defaults to Prussian blue for INTL, antique gold otherwise) */
  activationTone?: CardActivationTone;
  /** Amplitude scalar for activation flourish (default 1.0; e.g. 1.35 for 2/2 project detonation) */
  activationIntensity?: number;
  /** Compact lift & tilt profile for slim right waiting-area strip cards */
  activationCompact?: boolean;
  /** Reduced motion accessibility parity */
  reducedMotion?: boolean;
  /** True for cards representing historically verified events in Historical Mode (subtle gold-edge shimmer) */
  historicalEvent?: boolean;
  /** True for International comparator cards (Prussian steel-blue accent) */
  isIntl?: boolean;
  /** Nonce triggers <=180ms Padlock reject-lock horizontal shudder on locked/unplayable click */
  rejectNonce?: number;
  /** Bright warm local surface lift strictly for bottom hand cards (Req #1) */
  isHandCard?: boolean;
  /** For a card read close to the lens: it shines by this much itself and hardly takes the lamps, which would bleach it */
  ownLight?: number;
  /** Faster smoothing lambda for snappy hover fan response */
  smoothLambda?: number;
  /** Disable raycasting on the visual card mesh when driven by a stationary external hitbox */
  disableRaycast?: boolean;
  /** Shredder targeting / locked crimson 'X' mark state */
  shredMarkState?: 'none' | 'hover_aim' | 'marked';
  /** 1-based queue order badge (`✕ #1`, `✕ #2`) when marked for batch shredding */
  shredMarkOrder?: number;
  /** Optional world-space clipping planes (e.g. cutter-blade bite line inside the shredder hopper) */
  clippingPlanes?: THREE.Plane[] | null;
  /** Carries the card along a path of its own; `position`, `rotation` and `scale` take over where it lets go */
  flight?: CardFlight;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
}

/**
 * V3.2 Borderless Physical 3D Card Entity (`card_entity_3d.glb`):
 * - 100% edge-to-edge borderless V3.2 CanvasTexture on `front_face` (flipY = false)
 * - Hides legacy bulky 3D `wax_seal_mesh` so edge-to-edge typography & Art-Deco seals stay razor crisp
 * - Supports tactile combat lunges, hit-flash recoil, ongoing pulse, and zero per-frame allocations!
 */
export const Card3D: React.FC<Card3DProps> = ({
  cardId,
  practiceFace,
  lang,
  position,
  rotation = [0, 0, 0],
  scale = 1,
  hp,
  baseMaxHp,
  minion,
  ongoing,
  stamped = false,
  isLocked = false,
  disabled = false,
  costDanger = false,
  incapacitated = false,
  incapacitateNonce = 0,
  highlightMode = 'none',
  textureOverride = null,
  lungeNonce = 0,
  lungeDirZ = 1,
  hitNonce = 0,
  pulseNonce = 0,
  activationNonce = 0,
  activationTone,
  activationIntensity = 1,
  activationCompact = false,
  reducedMotion = false,
  historicalEvent = false,
  isIntl = false,
  rejectNonce = 0,
  isHandCard = false,
  ownLight,
  smoothLambda = 12,
  disableRaycast = false,
  shredMarkState = 'none',
  shredMarkOrder = 0,
  clippingPlanes = null,
  flight,
  onClick,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}) => {
  const gltf = useGLTF('./assets/models/card_entity_3d.glb');
  const cardScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const groupRef = useRef<THREE.Group>(null);
  const frontMeshRef = useRef<THREE.Mesh | null>(null);
  const frontMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const edgeMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const edgeBasePropsRef = useRef<{
    color: THREE.Color;
    roughness: number;
    metalness: number;
    envMapIntensity: number;
  } | null>(null);
  const lockOverlayRef = useRef<THREE.Object3D | null>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const activationWaveRef = useRef<THREE.Mesh>(null);
  const shredMarkRef = useRef<THREE.Mesh>(null);
  const shredBadgeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sharedPlanes = useMemo(() => getSharedCardPlaneResources(), []);
  const activationWaveMat = useMemo(() => createCardActivationWaveMaterial(), []);
  const shredCrossMat = useMemo(() => createShredCrossMarkMaterial(), []);
  const shredBadgeGeo = useMemo(() => new THREE.PlaneGeometry(0.38, 0.165), []);
  const shredStrokeProgressRef = useRef(0);
  const shredLockedLerpRef = useRef(0);
  const shredOpacityRef = useRef(0);
  const shredStampTimerRef = useRef(0);
  const prevShredMarkStateRef = useRef(shredMarkState);
  const shredMarkStateRef = useRef(shredMarkState);
  shredMarkStateRef.current = shredMarkState;
  const historicalEdgeMat = useMemo(
    () => (historicalEvent ? createHistoricalGoldEdgeMaterial() : null),
    [historicalEvent],
  );

  const initialPosRef = useRef<[number, number, number]>([position[0], position[1], position[2]]);
  const initialRotRef = useRef<[number, number, number]>([rotation[0], rotation[1], rotation[2]]);
  const initialScaleRef = useRef<number>(scale);

  const currentBasePos = useRef(new THREE.Vector3(...position));
  const currentBaseRot = useRef(new THREE.Euler(...rotation));
  const currentBaseScale = useRef(scale);

  const targetPos = useRef(new THREE.Vector3(...position));
  const targetRot = useRef(new THREE.Euler(...rotation));
  const targetScale = useRef(scale);
  const haloOpacityRef = useRef(0);
  const haloColorObjRef = useRef(new THREE.Color('#D4A84E'));
  const targetHaloColorRef = useRef(new THREE.Color('#D4A84E'));

  const lungeTimer = useRef(0);
  const hitTimer = useRef(0);
  const incapacitateTimer = useRef(0);
  const prevIncapacitatedRef = useRef(incapacitated);
  const pulseTimer = useRef(0);
  const activationTimer = useRef(0);
  const activationDurationRef = useRef(0.6);
  const lastActivationNonceRef = useRef(0);
  const activationToneRef = useRef<CardActivationTone>(
    activationTone ?? (isIntl ? 'prussian' : 'gold'),
  );
  const activationIntensityRef = useRef(activationIntensity);
  const activationCompactRef = useRef(activationCompact);
  const reducedMotionRef = useRef(reducedMotion);
  activationToneRef.current = activationTone ?? (isIntl ? 'prussian' : 'gold');
  activationIntensityRef.current = activationIntensity;
  activationCompactRef.current = activationCompact;
  reducedMotionRef.current = reducedMotion;
  const rejectTimer = useRef(0);
  const rejectDurationRef = useRef(0.175);
  const isLockedRef = useRef(isLocked);
  isLockedRef.current = isLocked;
  const arrivalTimer = useRef(isHandCard ? 0 : 0.22);

  targetPos.current.set(...position);
  targetRot.current.set(...rotation);
  targetScale.current = scale;

  const visualStyle = useTableVisualStyle();
  const baseTexture = useMemo(
    () =>
      textureOverride ??
      getOrCreateCardTexture({
        cardId,
        practiceFace,
        lang,
        hp,
        baseMaxHp,
        minion,
        ongoing,
        stamped,
        costDanger,
        incapacitated,
        historicalEvent,
      }),
    [
      visualStyle,
      textureOverride,
      cardId,
      practiceFace,
      lang,
      hp,
      baseMaxHp,
      minion,
      ongoing,
      stamped,
      costDanger,
      incapacitated,
      historicalEvent,
    ],
  );

  // Pin active card texture in the LRU cache for the exact lifetime this card uses it
  useLayoutEffect(() => {
    retainCardTexture(baseTexture);
    return () => {
      releaseCardTexture(baseTexture);
    };
  }, [baseTexture]);

  const softHaloTex = useMemo(() => getSoftRoundedHaloTexture(), []);

  useEffect(() => {
    if (lungeNonce > 0) lungeTimer.current = 0.27;
  }, [lungeNonce]);

  useEffect(() => {
    if (hitNonce > 0) hitTimer.current = 0.22;
  }, [hitNonce]);

  useEffect(() => {
    if (incapacitateNonce > 0) {
      incapacitateTimer.current = 0.38;
    }
  }, [incapacitateNonce]);

  useEffect(() => {
    if (!prevIncapacitatedRef.current && incapacitated) {
      incapacitateTimer.current = Math.max(incapacitateTimer.current, 0.38);
    } else if (!incapacitated) {
      incapacitateTimer.current = 0;
    }
    prevIncapacitatedRef.current = incapacitated;
  }, [incapacitated]);

  useEffect(() => {
    if (pulseNonce > 0) pulseTimer.current = 0.36;
  }, [pulseNonce]);

  useEffect(() => {
    if (activationNonce > 0 && activationNonce > lastActivationNonceRef.current) {
      lastActivationNonceRef.current = activationNonce;
      const inten = activationIntensityRef.current;
      const dur = reducedMotionRef.current
        ? 0.32
        : Math.min(0.84, 0.58 + Math.max(0, inten - 1) * 0.45);
      activationDurationRef.current = dur;
      activationTimer.current = dur;
      // Blend seamlessly into activation rise when freshly mounted at impact
      arrivalTimer.current = 0;
    }
  }, [activationNonce]);

  useEffect(() => {
    return () => {
      activationWaveMat.dispose();
      shredCrossMat.dispose();
      shredBadgeGeo.dispose();
    };
  }, [activationWaveMat, shredCrossMat, shredBadgeGeo]);

  useEffect(() => {
    const prev = prevShredMarkStateRef.current;
    prevShredMarkStateRef.current = shredMarkState;
    if (shredMarkState === 'hover_aim' && prev === 'none') {
      shredStrokeProgressRef.current = 0;
    } else if (shredMarkState === 'marked' && prev !== 'marked') {
      shredStrokeProgressRef.current = Math.max(shredStrokeProgressRef.current, 0.45);
      shredStampTimerRef.current = 0.15;
    }
  }, [shredMarkState]);

  useEffect(() => {
    return () => {
      historicalEdgeMat?.dispose();
    };
  }, [historicalEdgeMat]);

  useEffect(() => {
    if (rejectNonce > 0) {
      const dur = isLockedRef.current ? 0.175 : 0.34;
      rejectDurationRef.current = dur;
      rejectTimer.current = dur;
    }
  }, [rejectNonce]);

  // The model comes with its chains on and nothing printed on it: all of this has to be done before it is first drawn
  useLayoutEffect(() => {
    let clonedFrontMat: THREE.MeshStandardMaterial | null = null;
    let originalFrontMat: THREE.Material | THREE.Material[] | null = null;
    let frontMesh: THREE.Mesh | null = null;
    let clonedEdgeMat: THREE.MeshStandardMaterial | null = null;
    let originalEdgeMat: THREE.Material | THREE.Material[] | null = null;
    let edgeMesh: THREE.Mesh | null = null;
    let clonedBackMat: THREE.MeshStandardMaterial | null = null;
    let originalBackMat: THREE.Material | THREE.Material[] | null = null;
    let backMesh: THREE.Mesh | null = null;

    cardScene.traverse((obj) => {
      if (obj.name === 'lock_chain_overlay') {
        lockOverlayRef.current = obj;
        obj.visible = isLocked;
        return;
      }
      if (obj.name === 'wax_seal_mesh') {
        // Hide legacy 3D wax blob so V3.2 borderless edge-to-edge card layout stays 100% unobstructed
        obj.visible = false;
        if (obj instanceof THREE.Mesh) {
          obj.raycast = NOOP_RAYCAST;
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
        return;
      }
      if (!(obj instanceof THREE.Mesh)) return;

      // Always disable raycasting on high-poly GLB card meshes (single 2-tri hitbox handles interaction)
      obj.raycast = NOOP_RAYCAST;
      // Only the 20-tri front_face casts tabletop shadow for deployed cards; hidden/internal parts skip shadow pass
      obj.castShadow = obj.name === 'front_face' && !isHandCard;
      obj.receiveShadow = obj.name === 'front_face' || obj.name === 'edge_trim';

      if (obj.name === 'back_face') {
        backMesh = obj;
        originalBackMat = obj.material;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.clippingPlanes = clippingPlanes ?? null;
        mat.needsUpdate = true;
        obj.material = mat;
        clonedBackMat = mat;
        return;
      }

      if (obj.name === 'edge_trim') {
        edgeMesh = obj;
        originalEdgeMat = obj.material;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        edgeBasePropsRef.current = {
          color: mat.color.clone(),
          roughness: mat.roughness,
          metalness: mat.metalness,
          envMapIntensity: mat.envMapIntensity,
        };
        if (disabled) {
          mat.color.set(DISABLED_EDGE_TINT);
          mat.roughness = 0.94;
          mat.metalness = 0;
          mat.envMapIntensity = 0.12;
        }
        mat.needsUpdate = true;
        obj.material = mat;
        clonedEdgeMat = mat;
        edgeMatRef.current = mat;
        return;
      }

      if (obj.name === 'front_face') {
        frontMesh = obj;
        frontMeshRef.current = obj;
        originalFrontMat = obj.material;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        const selfLit = isHandCard || Boolean(ownLight);
        mat.map = baseTexture;
        mat.color.set(incapacitated ? '#94979C' : disabled ? DISABLED_FRONT_TINT : ownLight ? OWN_LIGHT_TINT : '#FFFFFF');
        if (selfLit) {
          mat.emissiveMap = baseTexture;
          mat.emissive.set(disabled ? DISABLED_HAND_EMISSIVE_COLOR : HAND_EMISSIVE_COLOR);
          mat.emissiveIntensity = disabled
            ? DISABLED_HAND_EMISSIVE_INTENSITY
            : (ownLight ?? HAND_EMISSIVE_INTENSITY);
          mat.roughness = incapacitated ? 0.86 : disabled ? 0.92 : 0.55;
          mat.metalness = ownLight ? 1 : disabled ? 0 : 0.03;
          mat.envMapIntensity = ownLight ? 0 : disabled ? DISABLED_ENV_INTENSITY : 0.45;
        } else {
          mat.emissiveMap = null;
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
          mat.roughness = incapacitated ? 0.86 : disabled ? 0.92 : 0.48;
          mat.metalness = disabled ? 0 : 0.04;
          mat.envMapIntensity = disabled ? DISABLED_ENV_INTENSITY : 0.48;
        }
        mat.needsUpdate = true;
        obj.material = mat;
        clonedFrontMat = mat;
        frontMatRef.current = mat;
      }
    });

    return () => {
      if (frontMesh && originalFrontMat) {
        frontMesh.material = originalFrontMat;
      }
      if (clonedFrontMat) {
        clonedFrontMat.dispose();
      }
      if (edgeMesh && originalEdgeMat) {
        edgeMesh.material = originalEdgeMat;
      }
      if (clonedEdgeMat) {
        clonedEdgeMat.dispose();
      }
      if (backMesh && originalBackMat) {
        backMesh.material = originalBackMat;
      }
      if (clonedBackMat) {
        clonedBackMat.dispose();
      }
      frontMeshRef.current = null;
      frontMatRef.current = null;
      edgeMatRef.current = null;
      edgeBasePropsRef.current = null;
      lockOverlayRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardScene]);

  useLayoutEffect(() => {
    if (frontMeshRef.current) {
      frontMeshRef.current.castShadow = !isHandCard;
    }
    if (frontMatRef.current) {
      const selfLit = isHandCard || Boolean(ownLight);
      frontMatRef.current.map = baseTexture;
      frontMatRef.current.emissiveMap = selfLit ? baseTexture : null;
      frontMatRef.current.color.set(
        incapacitated ? '#94979C' : disabled ? DISABLED_FRONT_TINT : ownLight ? OWN_LIGHT_TINT : '#FFFFFF',
      );
      frontMatRef.current.roughness = incapacitated
        ? 0.86
        : disabled
          ? 0.92
          : selfLit
            ? 0.55
            : 0.48;
      frontMatRef.current.metalness = ownLight ? 1 : disabled ? 0 : selfLit ? 0.03 : 0.04;
      frontMatRef.current.envMapIntensity = ownLight ? 0 : disabled ? DISABLED_ENV_INTENSITY : selfLit ? 0.45 : 0.48;
      if (selfLit) {
        frontMatRef.current.emissive.set(
          disabled ? DISABLED_HAND_EMISSIVE_COLOR : HAND_EMISSIVE_COLOR,
        );
        frontMatRef.current.emissiveIntensity = disabled
          ? DISABLED_HAND_EMISSIVE_INTENSITY
          : (ownLight ?? HAND_EMISSIVE_INTENSITY);
      } else {
        frontMatRef.current.emissive.set('#000000');
        frontMatRef.current.emissiveIntensity = 0;
      }
      frontMatRef.current.needsUpdate = true;
    }
    if (edgeMatRef.current && edgeBasePropsRef.current) {
      if (disabled) {
        edgeMatRef.current.color.set(DISABLED_EDGE_TINT);
        edgeMatRef.current.roughness = 0.94;
        edgeMatRef.current.metalness = 0;
        edgeMatRef.current.envMapIntensity = 0.12;
      } else {
        edgeMatRef.current.color.copy(edgeBasePropsRef.current.color);
        edgeMatRef.current.roughness = edgeBasePropsRef.current.roughness;
        edgeMatRef.current.metalness = edgeBasePropsRef.current.metalness;
        edgeMatRef.current.envMapIntensity = edgeBasePropsRef.current.envMapIntensity;
      }
      edgeMatRef.current.needsUpdate = true;
    }
  }, [baseTexture, isHandCard, ownLight, incapacitated, disabled]);

  useLayoutEffect(() => {
    const planes = clippingPlanes ?? null;
    if (frontMatRef.current) {
      frontMatRef.current.clippingPlanes = planes;
      frontMatRef.current.needsUpdate = true;
    }
    if (edgeMatRef.current) {
      edgeMatRef.current.clippingPlanes = planes;
      edgeMatRef.current.needsUpdate = true;
    }
    shredCrossMat.clippingPlanes = planes;
    shredCrossMat.needsUpdate = true;
    if (shredBadgeMatRef.current) {
      shredBadgeMatRef.current.clippingPlanes = planes;
      shredBadgeMatRef.current.needsUpdate = true;
    }
    cardScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name === 'back_face') {
        const m = obj.material as THREE.Material;
        if (m) {
          m.clippingPlanes = planes;
          m.needsUpdate = true;
        }
      }
    });
  }, [clippingPlanes, cardScene, shredCrossMat]);

  useLayoutEffect(() => {
    if (lockOverlayRef.current) {
      lockOverlayRef.current.visible = isLocked;
    }
  }, [isLocked]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const grp = groupRef.current;
    if (!grp) return;

    if (lungeTimer.current > 0) lungeTimer.current = Math.max(0, lungeTimer.current - dt);
    if (hitTimer.current > 0) hitTimer.current = Math.max(0, hitTimer.current - dt);
    if (incapacitateTimer.current > 0) {
      incapacitateTimer.current = Math.max(0, incapacitateTimer.current - dt);
    }
    if (pulseTimer.current > 0) pulseTimer.current = Math.max(0, pulseTimer.current - dt);
    if (activationTimer.current > 0) {
      activationTimer.current = Math.max(0, activationTimer.current - dt);
    }
    if (rejectTimer.current > 0) rejectTimer.current = Math.max(0, rejectTimer.current - dt);
    if (arrivalTimer.current > 0) arrivalTimer.current = Math.max(0, arrivalTimer.current - dt);
    if (shredStampTimerRef.current > 0) {
      shredStampTimerRef.current = Math.max(0, shredStampTimerRef.current - dt);
    }

    // Compute dynamic combat & activation offsets without heap allocation
    let addX = 0;
    let addY = 0;
    let addZ = 0;
    let addRotX = 0;
    let addRotZ = 0;
    let addScale = 1;

    // Crisp physical arrival settle when a card lands onto the battlefield
    if (arrivalTimer.current > 0) {
      const u = 1 - arrivalTimer.current / 0.22;
      const drop = Math.pow(1 - u, 3) * 0.14;
      const settleBounce = Math.sin(u * Math.PI * 2) * 0.025 * (1 - u);
      addY += drop;
      addScale *= 1 + settleBounce;
    }

    if (lungeTimer.current > 0) {
      const u = 1 - lungeTimer.current / 0.27;
      if (u < 0.34) {
        // Sharp pullback anticipation
        const p = u / 0.34;
        addY += Math.sin(p * Math.PI * 0.5) * 0.32;
        addZ -= lungeDirZ * 0.26 * p;
      } else if (u < 0.58) {
        // Explosive strike forward
        const p = (u - 0.34) / 0.24;
        const strike = p * p;
        addY += 0.28 * (1 - strike * 0.55);
        addZ += lungeDirZ * (-0.26 + 0.86 * strike);
      } else {
        // Crisp damped settle back into slot
        const p = (u - 0.58) / 0.42;
        const easeBack = 1 - Math.pow(1 - p, 2.5);
        addY += 0.13 * (1 - easeBack);
        addZ += lungeDirZ * 0.6 * (1 - easeBack);
      }
    }

    if (hitTimer.current > 0) {
      const decay = hitTimer.current / 0.22;
      const osc = Math.sin(clock.elapsedTime * 86);
      addX += osc * 0.13 * decay;
      addY += 0.1 * decay;
      addRotZ += osc * 0.06 * decay;
      addScale *= 1 - 0.065 * Math.pow(decay, 1.5);
    }

    // Violent ~380ms shudder upon enemy incapacitation before settling into muted ash-gray state
    if (incapacitateTimer.current > 0) {
      const decay = incapacitateTimer.current / 0.38;
      const envelope = Math.pow(decay, 0.72);
      const oscX = Math.sin(clock.elapsedTime * 138);
      const oscZ = Math.cos(clock.elapsedTime * 116);
      addX += oscX * 0.18 * envelope;
      addZ += oscZ * 0.08 * envelope;
      addY += 0.13 * decay;
      addRotZ += Math.sin(clock.elapsedTime * 108) * 0.115 * envelope;
      addScale *= 1 - 0.045 * Math.sin((1 - decay) * Math.PI);
    }

    if (pulseTimer.current > 0) {
      const wave = Math.sin((pulseTimer.current / 0.36) * Math.PI);
      addY += wave * 0.22;
      addScale *= 1 + wave * 0.09;
    }

    // Rich 3D Activation ("生效") flourish: smooth lift, elastic scale-pop, subtle camera-facing tilt
    let actRiseEnv = 0;
    let actProgress = 0;
    const isActivating = activationTimer.current > 0 && !incapacitated && !disabled;
    if (isActivating) {
      const dur = Math.max(0.12, activationDurationRef.current);
      actProgress = 1 - activationTimer.current / dur;
      const inten = Math.min(1.45, Math.max(0.65, activationIntensityRef.current));
      const compact = activationCompactRef.current;
      const rm = reducedMotionRef.current;
      actRiseEnv = Math.sin(Math.pow(actProgress, 0.72) * Math.PI);
      const popEnv = Math.sin(Math.pow(actProgress, 0.66) * Math.PI);
      const lungeActive = lungeTimer.current > 0;

      if (rm) {
        addY += actRiseEnv * (compact ? 0.045 : 0.075) * inten;
        addScale *= 1 + popEnv * 0.032 * inten;
      } else {
        const liftBase = compact ? 0.145 : lungeActive ? 0.115 : 0.255;
        addY += actRiseEnv * liftBase * inten;
        const settleRipple = Math.sin(actProgress * Math.PI * 2.5) * 0.015 * (1 - actProgress);
        addScale *= 1 + (popEnv * (compact ? 0.088 : 0.115) + settleRipple) * inten;
        if (!lungeActive) {
          addRotX += actRiseEnv * (compact ? 0.075 : 0.115) * inten;
          addRotZ +=
            Math.sin(actProgress * Math.PI * 2) *
            (compact ? 0.028 : 0.044) *
            (1 - actProgress) *
            inten;
        }
      }
    }

    // Reject shake: <= 180ms padlock shudder for locked cards; crisp 340ms damped head-shake for disabled/unusable cards
    if (rejectTimer.current > 0) {
      const dur = rejectDurationRef.current;
      const u = 1 - rejectTimer.current / dur;
      if (dur <= 0.2) {
        const damp = 1 - u;
        const osc = Math.sin(u * Math.PI * 6);
        addX += osc * 0.11 * damp;
        addRotZ += osc * 0.075 * damp;
      } else {
        const damp = Math.pow(1 - u, 0.75);
        const osc = Math.sin(u * Math.PI * 5);
        addX += osc * 0.17 * damp;
        addRotZ += osc * 0.105 * damp;
      }
    }

    // Crisp physical stamp recoil when locking a crimson 'X' mark onto a hand card
    if (shredStampTimerRef.current > 0 && !reducedMotionRef.current) {
      const u = 1 - shredStampTimerRef.current / 0.15;
      const press = Math.sin(u * Math.PI);
      addZ -= press * 0.045;
      addY -= press * 0.025;
      addScale *= 1 - press * 0.032;
    }

    // Smoothly glide base transform via exponential decay (1.5-1.8s when smoothLambda ~2.05)
    // and layer crisp combat/padlock impulses directly on top without low-passing short shakes!
    const k = 1 - Math.exp(-smoothLambda * dt);
    currentBasePos.current.lerp(targetPos.current, k);
    currentBaseRot.current.x = THREE.MathUtils.lerp(currentBaseRot.current.x, targetRot.current.x, k);
    currentBaseRot.current.y = THREE.MathUtils.lerp(currentBaseRot.current.y, targetRot.current.y, k);
    currentBaseRot.current.z = THREE.MathUtils.lerp(currentBaseRot.current.z, targetRot.current.z, k);
    currentBaseScale.current = THREE.MathUtils.lerp(currentBaseScale.current, targetScale.current, k);

    grp.position.set(
      currentBasePos.current.x + addX,
      currentBasePos.current.y + addY,
      currentBasePos.current.z + addZ,
    );
    grp.rotation.set(
      currentBaseRot.current.x + addRotX,
      currentBaseRot.current.y,
      currentBaseRot.current.z + addRotZ,
    );
    grp.scale.setScalar(currentBaseScale.current * addScale);

    const flying = flight?.(grp) ?? false;
    if (flying) {
      currentBasePos.current.copy(grp.position);
      currentBaseRot.current.copy(grp.rotation);
      currentBaseScale.current = grp.scale.x;
    }
    // It lies right behind the card and would cover its back
    if (shadowRef.current) shadowRef.current.visible = !flying;

    const actPalette = isActivating ? getActivationTonePalette(activationToneRef.current) : null;
    const actInten = Math.min(1.4, Math.max(0.65, activationIntensityRef.current));

    // Silky diagonal luminous wave + rounded inner rim glow strictly across the card face
    if (activationWaveRef.current) {
      if (isActivating && actPalette) {
        activationWaveRef.current.visible = true;
        activationWaveMat.uniforms.uProgress.value = actProgress;
        activationWaveMat.uniforms.uOpacity.value =
          (reducedMotionRef.current ? 0.62 : 0.94) * Math.min(1.22, actInten);
        activationWaveMat.uniforms.uColor.value.set(actPalette.wave);
        activationWaveMat.uniforms.uRimColor.value.set(actPalette.rim);
      } else if (activationWaveRef.current.visible) {
        activationWaveRef.current.visible = false;
      }
    }

    if (historicalEdgeMat) {
      historicalEdgeMat.uniforms.uTime.value = clock.elapsedTime;
      historicalEdgeMat.uniforms.uReducedMotion.value = reducedMotionRef.current ? 1 : 0;
    }

    // Burnished 3D metallic edge trim rim glow during activation, shred-mark lock, or verified historical events
    const smState = shredMarkStateRef.current;
    if (edgeMatRef.current) {
      if (smState !== 'none') {
        edgeMatRef.current.emissive.set(smState === 'marked' ? '#C93828' : '#A62D20');
        edgeMatRef.current.emissiveIntensity = smState === 'marked' ? 0.52 : 0.28;
      } else if (isActivating && actPalette) {
        edgeMatRef.current.emissive.set(actPalette.edge);
        edgeMatRef.current.emissiveIntensity =
          actRiseEnv * (reducedMotionRef.current ? 0.58 : 0.98) * actInten;
      } else if (historicalEvent && !incapacitated && !disabled) {
        const goldPulse = reducedMotionRef.current
          ? 0.22
          : 0.16 + 0.1 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 1.45));
        edgeMatRef.current.emissive.set('#DFB864');
        edgeMatRef.current.emissiveIntensity = goldPulse;
      } else if (edgeMatRef.current.emissiveIntensity > 0.001) {
        edgeMatRef.current.emissiveIntensity = 0;
      }
    }

    // Shredder crimson 'X' mark & crop-reticle overlay animation
    if (shredMarkRef.current) {
      const wantActive = smState !== 'none';
      const targetOp = smState === 'marked' ? 1 : smState === 'hover_aim' ? 0.88 : 0;
      shredOpacityRef.current = THREE.MathUtils.damp(shredOpacityRef.current, targetOp, 20, dt);
      shredLockedLerpRef.current = THREE.MathUtils.damp(
        shredLockedLerpRef.current,
        smState === 'marked' ? 1 : 0,
        22,
        dt,
      );
      if (wantActive) {
        const strokeSpeed = reducedMotionRef.current ? 16 : smState === 'marked' ? 9.5 : 6.8;
        shredStrokeProgressRef.current = Math.min(1, shredStrokeProgressRef.current + dt * strokeSpeed);
      } else if (shredOpacityRef.current < 0.02) {
        shredStrokeProgressRef.current = 0;
      }
      const vis = shredOpacityRef.current > 0.008;
      shredMarkRef.current.visible = vis;
      if (vis) {
        shredCrossMat.uniforms.uProgress.value = shredStrokeProgressRef.current;
        shredCrossMat.uniforms.uLocked.value = shredLockedLerpRef.current;
        shredCrossMat.uniforms.uTime.value = clock.elapsedTime;
        shredCrossMat.uniforms.uOpacity.value = shredOpacityRef.current;
      }
    }

    // Hit flash / incapacitation flash / activation bloom / ongoing shimmer / warm balanced self-lit contrast for hand cards
    if (frontMatRef.current) {
      const selfLit = isHandCard || Boolean(ownLight);
      const baseEmissive = selfLit
        ? disabled
          ? DISABLED_HAND_EMISSIVE_INTENSITY
          : (ownLight ?? HAND_EMISSIVE_INTENSITY)
        : 0;
      const baseEmissiveColor = disabled ? DISABLED_HAND_EMISSIVE_COLOR : HAND_EMISSIVE_COLOR;
      if (incapacitateTimer.current > 0) {
        const f = incapacitateTimer.current / 0.38;
        if (f > 0.72) {
          frontMatRef.current.emissive.set('#F5DDD0');
          frontMatRef.current.emissiveIntensity = baseEmissive + 0.85;
        } else {
          frontMatRef.current.emissive.set('#9E3B32');
          frontMatRef.current.emissiveIntensity = baseEmissive + f * 0.58;
        }
      } else if (hitTimer.current > 0) {
        const f = hitTimer.current / 0.22;
        if (f > 0.72) {
          // Crisp 2-frame warm-ivory impact flash before crimson recoil
          frontMatRef.current.emissive.set('#FFE8D0');
          frontMatRef.current.emissiveIntensity = baseEmissive + 0.92;
        } else {
          frontMatRef.current.emissive.set('#D94B3E');
          frontMatRef.current.emissiveIntensity = baseEmissive + f * 0.82;
        }
      } else if (rejectTimer.current > 0) {
        const f = rejectTimer.current / rejectDurationRef.current;
        frontMatRef.current.emissive.set('#B8342A');
        frontMatRef.current.emissiveIntensity = baseEmissive + f * (disabled ? 0.32 : 0.45);
      } else if (isActivating && actPalette) {
        frontMatRef.current.emissive.set(actPalette.emissive);
        frontMatRef.current.emissiveIntensity =
          baseEmissive + actRiseEnv * 0.2 * actInten;
      } else if (pulseTimer.current > 0) {
        const f = Math.sin((pulseTimer.current / 0.36) * Math.PI);
        frontMatRef.current.emissive.set(isIntl ? '#4E86B5' : '#C9A45A');
        // A brightening, not a veil: the card has to stay readable while it is being shown
        frontMatRef.current.emissiveIntensity = baseEmissive + f * 0.12;
      } else if (selfLit) {
        frontMatRef.current.emissive.set(baseEmissiveColor);
        frontMatRef.current.emissiveIntensity = baseEmissive;
      } else if (frontMatRef.current.emissiveIntensity > 0.001) {
        frontMatRef.current.emissiveIntensity = 0;
      }
    }

    if (haloRef.current) {
      const showHalo =
        !incapacitated &&
        !disabled &&
        (highlightMode !== 'none' || pulseTimer.current > 0 || isActivating);
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4.8);
      let targetHaloOpacity = 0;
      if (showHalo) {
        if (isActivating) {
          targetHaloOpacity = Math.min(0.88, (0.52 + actRiseEnv * 0.34) * actInten);
        } else if (pulseTimer.current > 0) {
          targetHaloOpacity = 0.55;
        } else if (highlightMode === 'playable') {
          targetHaloOpacity = 0.14;
        } else if (highlightMode === 'tutorial') {
          targetHaloOpacity = 0.28 + pulse * 0.26;
        } else if (highlightMode === 'selected') {
          targetHaloOpacity = 0.46 + pulse * 0.16;
        } else {
          targetHaloOpacity = 0.36 + pulse * 0.16;
        }
      }
      const haloK = 1 - Math.exp(-Math.min(smoothLambda * 1.4, 16) * dt);
      haloOpacityRef.current = THREE.MathUtils.lerp(haloOpacityRef.current, targetHaloOpacity, haloK);
      const nextHex =
        isActivating && actPalette
          ? actPalette.halo
          : pulseTimer.current > 0
            ? '#FFE28A'
            : highlightMode === 'target_red'
              ? '#FF594A'
              : highlightMode === 'selected'
                ? '#FFEAA6'
                : highlightMode === 'tutorial'
                  ? '#FFCF63'
                  : highlightMode === 'target_gold'
                    ? '#F2C15A'
                    : '#D4A84E';
      targetHaloColorRef.current.set(nextHex);
      haloColorObjRef.current.lerp(targetHaloColorRef.current, haloK);
      const mat = haloRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = haloOpacityRef.current;
      mat.color.copy(haloColorObjRef.current);
      const targetHaloScale = isActivating
        ? 1 + actRiseEnv * (reducedMotionRef.current ? 0.04 : 0.13)
        : 1;
      haloRef.current.scale.setScalar(
        THREE.MathUtils.lerp(haloRef.current.scale.x, targetHaloScale, haloK),
      );
      haloRef.current.visible = haloOpacityRef.current > 0.005;
    }
  });

  return (
    <group
      ref={groupRef}
      position={initialPosRef.current}
      rotation={initialRotRef.current}
      scale={initialScaleRef.current}
    >
      <primitive object={cardScene} />

      {/* Single 2-triangle invisible hitbox (0 draw calls, 0 high-poly GLB raycasting!) */}
      {!disableRaycast && (
        <mesh
          position={[0, 0, 0.012]}
          geometry={sharedPlanes.hitboxGeo}
          material={sharedPlanes.hitboxMat}
          onClick={onClick}
          onPointerDown={onPointerDown}
          onPointerOver={onPointerOver}
          onPointerOut={onPointerOut}
        />
      )}

      {/* Grounded contact shadow directly beneath borderless card */}
      <mesh
        ref={shadowRef}
        position={[0.02, -0.02, -0.024]}
        geometry={sharedPlanes.shadowGeo}
        material={sharedPlanes.shadowMat}
        raycast={NOOP_RAYCAST}
      />

      {/* Subtle Antique-Gold Perimeter Shimmer for Verified Historical Events (0 draw calls otherwise) */}
      {historicalEdgeMat && !incapacitated && !disabled && (
        <mesh
          position={[0, 0, 0.018]}
          geometry={sharedPlanes.activationWaveGeo}
          material={historicalEdgeMat}
          raycast={NOOP_RAYCAST}
          renderOrder={6}
        />
      )}

      {/* Diagonal Luminous Activation Sheen Wave & Rounded Rim Overlay (0 draw calls when hidden) */}
      <mesh
        ref={activationWaveRef}
        position={[0, 0, 0.022]}
        visible={false}
        geometry={sharedPlanes.activationWaveGeo}
        material={activationWaveMat}
        raycast={NOOP_RAYCAST}
        renderOrder={7}
      />

      {/* Crimson Archival Shred Cancellation Cross ('X') & Mechanical Crop Reticle (0 draw calls when hidden) */}
      <mesh
        ref={shredMarkRef}
        position={[0, 0, 0.024]}
        visible={false}
        geometry={sharedPlanes.activationWaveGeo}
        material={shredCrossMat}
        raycast={NOOP_RAYCAST}
        renderOrder={8}
      />

      {/* Queue Order Brass Tag (`✕ #1`, `✕ #2`) when marked for shred batch */}
      {shredMarkState === 'marked' && shredMarkOrder > 0 && (
        <mesh
          position={[0.35, 0.72, 0.028]}
          geometry={shredBadgeGeo}
          raycast={NOOP_RAYCAST}
          renderOrder={9}
        >
          <meshBasicMaterial
            ref={shredBadgeMatRef}
            map={getOrCreateShredOrderBadgeTexture(shredMarkOrder)}
            transparent
            depthWrite={false}
            clippingPlanes={clippingPlanes ?? null}
          />
        </mesh>
      )}

      {/* Soft Feathered Rounded Outer Glow */}
      <mesh
        ref={haloRef}
        position={[0, 0, -0.014]}
        visible={false}
        geometry={sharedPlanes.haloGeo}
        raycast={NOOP_RAYCAST}
      >
        <meshBasicMaterial
          map={softHaloTex}
          color="#D4A84E"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

// Preloaded on-demand via tablePictures.tsx delivery scheduler
