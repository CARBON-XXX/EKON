import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StageNumber, SubturnNumber } from '../engine/types';
import type {
  EnemyHqFlapTrigger,
  EnemyHqNixieTrigger,
  SequencerSpeed,
} from '../sequencer/types';
import { audioDirector } from '../audio/AudioDirector';
import { ANCHOR_POSITIONS } from './spatialAnchors';

export interface CrisisFlipBar3DProps {
  bossPower: number;
  targetP: number;
  maxControlP?: number;
  stage: StageNumber;
  subturn: SubturnNumber;
  canTargetBoss: boolean;
  damageNonce?: number;
  onTargetBoss: () => void;
  onHoverTarget?: (target: { pos: [number, number, number]; hostile: boolean } | null) => void;
  /** True when Crisis Pressure has been shattered (P <= 0 early victory); defaults to bossPower <= 0 */
  shattered?: boolean;
  /** Disables mechanical flap flip, gear spin, Nixie sweep, shatter flicker, and recoil animations */
  reducedMotion?: boolean;
  /** Active action sequencer speed multiplier (1x / 2x) */
  sequencerSpeed?: SequencerSpeed;
  /** Dedicated turn-end close-up ceremonial split-flap trigger (Left score clock) */
  flapTrigger?: EnemyHqFlapTrigger | null;
  /** Dedicated turn-end close-up ceremonial Nixie ignition trigger (Right wave display) */
  nixieTrigger?: EnemyHqNixieTrigger | null;
  /** Suppresses animations & SFX during initial scene mount / attract / reset */
  silentInit?: boolean;
  /** Monotonic key forcing silent instant snap on stage reset / skipAll */
  silentResetKey?: string;
  /** True while the camera is inspecting the Enemy HQ close-up */
  isEnemyHqView?: boolean;
  /** Invoked when the user clicks the instrument outside boss-targeting to inspect close-up */
  onInspectEnemyHq?: () => void;
  /** When true, holds split-flap display at turnStartBossPower during PLAYER_ACTION until turn-end flapTrigger */
  deferMidTurnFlap?: boolean;
  /** Turn-start Crisis Pressure snapshot held while deferMidTurnFlap is active */
  turnStartBossPower?: number;
}

type PressureSeverity = 'safe' | 'strained' | 'uncontrolled';
type ScoreDigit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';

const SCORE_DIGITS: readonly ScoreDigit[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const PRESSURE_SEVERITIES: readonly PressureSeverity[] = ['safe', 'strained', 'uncontrolled'];
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;
const HALF_PI = Math.PI / 2;

// =========================================================================
// V4.2 ORTHOGRAPHIC LAYOUT CONSTANTS (Swapped Left Mechanical Split-Flap & Right Half-Enclosed Nixie)
// =========================================================================

// Lower two-tier front fascia (strictly level across Left "CRISIS PRESSURE" & Right "STAGE")
const LOWER_LEFT_CX = -0.4325;
const LOWER_RIGHT_CX = 0.565;
const PLAQUE_Y = 0.342;
const FASCIA_MID_Y = 0.292;
const LOWER_TIER_Y = 0.242;
const LED_XS = [-0.576, -0.4325, -0.289] as const;

// Center fluted antique-brass architectural divider column
const DIVIDER_X = 0.12;
const ROOF_Y = 0.978;

// Left Mechanical Split-Flap Crisis Pressure Clock (00..99)
const DRUM_AXLE_Y = 0.695;
const DRUM_AXLE_Z = 0.045;
const TENS_DRUM_X = -0.63;
const ONES_DRUM_X = -0.23;
const CENTER_GEAR_X = -0.43;
const LEFT_GEAR_X = -0.844;
const RIGHT_GEAR_X = -0.018;
const FLAP_W = 0.286;
const FLAP_HALF_H = 0.206;
const FLAP_FACE_Z = 0.206;
const DRUM_BLADE_COUNT = 24;

// Exact pitch-circle tangent meshing offsets for internal spur gear trains
const UPPER_PINION_Y = DRUM_AXLE_Y + 0.163;
const UPPER_PINION_Z = DRUM_AXLE_Z - 0.123;
const LOWER_RATCHET_Y = DRUM_AXLE_Y - 0.180;
const LOWER_RATCHET_Z = DRUM_AXLE_Z + 0.117;

// Right Half-Enclosed Rounded-Rectangle Casing + 3 Wave Nixie Tubes ("1", "/", "3")
const NIXIE_DECK_Y = 0.418;
const NIXIE_Z = 0.184;
const NIXIE_DIGIT_Y = 0.696;
const NIXIE_WAVE_X = 0.365;
const NIXIE_SLASH_X = 0.565;
const NIXIE_TOTAL_X = 0.765;

// Authentic Burroughs IN-18 cathode depth stack order (front-to-back physical Z planes inside glass bulb!)
const IN18_CATHODE_Z: readonly number[] = [
  0.002,  // 0 (mid)
  -0.022, // 1 (rear)
  -0.012, // 2 (mid-rear)
  0.024,  // 3 (frontmost)
  0.008,  // 4
  -0.004, // 5
  -0.018, // 6
  -0.008, // 7
  0.018,  // 8 (front)
  0.013,  // 9
];

// Authentic cold-cathode neon-argon glow discharge palette (Burroughs B-5092 / IN-18)
const NIXIE_WARM_CORE = new THREE.Color('#fff1cc');
const NIXIE_IGNITE_CORE = new THREE.Color('#ffffff');
const NIXIE_SHEATH_COLOR = new THREE.Color('#ff660e');
const NIXIE_IGNITE_SHEATH = new THREE.Color('#ffba4a');
const NIXIE_CORONA_COLOR = new THREE.Color('#ff4200');
const NIXIE_IGNITE_CORONA = new THREE.Color('#ff8e26');
const NIXIE_TRAIL_CORE = new THREE.Color('#ff8628');
const NIXIE_HAZE_COLOR = new THREE.Color('#ff7b1c');
const UNLIT_FILAMENT_COLOR = new THREE.Color('#3b281e');
const SPARK_FILAMENT_COLOR = new THREE.Color('#ffe0a8');

const LED_PALETTE = [
  {
    lit: '#2cff88',
    core: '#d8ffea',
    emissive: '#18e872',
    dim: '#0f3822',
    dimEmissive: '#072214',
    halo: '#38ff94',
    light: '#24ff80',
  }, // Safe Emerald
  {
    lit: '#ffbe34',
    core: '#fff2be',
    emissive: '#ff9614',
    dim: '#42280a',
    dimEmissive: '#261404',
    halo: '#ffbd3a',
    light: '#ffa81e',
  }, // Caution Amber
  {
    lit: '#ff3a2c',
    core: '#ffc9c2',
    emissive: '#ff1f14',
    dim: '#42100e',
    dimEmissive: '#260807',
    halo: '#ff4434',
    light: '#ff2b1c',
  }, // Danger Crimson
] as const;

// Slot-machine cathode-scrubbing digit sequence crossing distinct 3D Z-depth planes!
const SLOT_MACHINE_DIGITS = [0, 8, 4, 9, 5, 7, 3, 6, 0] as const;
const SLOT_STEP_THRESHOLDS = [0.0, 0.085, 0.16, 0.23, 0.31, 0.41, 0.54, 0.70, 0.86] as const;
const SURGE_SLOT_DIGITS = [8, 0, 5, 9, 6] as const;
const SURGE_STEP_THRESHOLDS = [0.0, 0.16, 0.34, 0.56, 0.78] as const;

// Old-Master High-Saturation Low-Value Chiaroscuro Oil-Painting Palettes for Split-Flap Number Cards
const FLAP_OIL_PALETTE: Record<
  PressureSeverity,
  {
    topLit: string;
    upperMid: string;
    midBody: string;
    hingeShadow: string;
    lowerCatch: string;
    lowerMid: string;
    bottomVignette: string;
    centerGlow: string;
    strokes: readonly string[];
    impastoRidge: string;
    vignetteRgba: string;
    borderAccent: string;
    emissiveHex: string;
    seedBase: number;
  }
> = {
  // 危险区间 (p > maxControlP) — 深茜素油画红 (Deep Alizarin Crimson / Venetian Carmine)
  uncontrolled: {
    topLit: '#5D1411',
    upperMid: '#4E100E',
    midBody: '#440D0B',
    hingeShadow: '#1D0404',
    lowerCatch: '#4D110E',
    lowerMid: '#3A0A09',
    bottomVignette: '#280606',
    centerGlow: 'rgba(132, 36, 25, 0.24)',
    strokes: ['#721B15', '#330908', '#561310', '#2E0707', '#671813'],
    impastoRidge: '#842419',
    vignetteRgba: 'rgba(20, 3, 3, 0.62)',
    borderAccent: 'rgba(232, 186, 128, 0.34)',
    emissiveHex: '#280907',
    seedBase: 3100,
  },
  // 紧张区间 (targetP < p <= maxControlP) — 伦勃朗黄赭/印度黄油画黄 (Rembrandt Yellow-Ochre / Indian Yellow, hue 44–48°)
  strained: {
    topLit: '#91700E',
    upperMid: '#82640B',
    midBody: '#725608',
    hingeShadow: '#2E2203',
    lowerCatch: '#7E600A',
    lowerMid: '#5E4606',
    bottomVignette: '#443204',
    centerGlow: 'rgba(194, 155, 26, 0.22)',
    strokes: ['#AB8613', '#523D05', '#87680C', '#473404', '#9B7810'],
    impastoRidge: '#C29B1A',
    vignetteRgba: 'rgba(34, 24, 2, 0.56)',
    borderAccent: 'rgba(248, 222, 146, 0.36)',
    emissiveHex: '#382A04',
    seedBase: 4200,
  },
  // 安全区间 (p <= targetP) — 深维里迪安油画绿 (Deep Viridian / Antique Banker Emerald)
  safe: {
    topLit: '#124E35',
    upperMid: '#0E422C',
    midBody: '#0B3826',
    hingeShadow: '#04160F',
    lowerCatch: '#0F442E',
    lowerMid: '#092E1F',
    bottomVignette: '#062016',
    centerGlow: 'rgba(35, 109, 75, 0.24)',
    strokes: ['#1A6445', '#07281B', '#114A32', '#051E14', '#16583C'],
    impastoRidge: '#236D4B',
    vignetteRgba: 'rgba(3, 16, 10, 0.62)',
    borderAccent: 'rgba(220, 198, 146, 0.34)',
    emissiveHex: '#062115',
    seedBase: 5300,
  },
};

function getSeverityForPower(
  power: number,
  targetP: number,
  maxControlP: number,
): PressureSeverity {
  return power <= targetP ? 'safe' : power <= maxControlP ? 'strained' : 'uncontrolled';
}

function clampPower(val: number): number {
  return Math.max(0, Math.min(99, Math.round(val)));
}

function isGlobalReducedMotion(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true';
}

function lathe(profile: ReadonlyArray<readonly [number, number]>, segments = 32): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const raw of parts) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    raw.dispose();
    normalized.push(g);
  }
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) {
    throw new Error('CrisisFlipBar3D: failed to merge procedural geometries');
  }
  return merged;
}

/** Deterministic PRNG for procedural hammered cast-iron / brushed-brass / wood textures */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =========================================================================
// ARCHITECTURAL & MECHANICAL PROCEDURAL GEOMETRY BUILDERS
// =========================================================================

function buildRoundedRectSideBlock(
  xCenter: number,
  widthX: number,
  yMin: number,
  yMax: number,
  zMin: number,
  zMax: number,
  topRadius = 0.048,
  bottomRadius = 0.006,
  bevelThickness = 0.006,
  bevelSize = 0.005,
): THREE.BufferGeometry {
  const rTop = Math.min(topRadius, (yMax - yMin) * 0.35, (zMax - zMin) * 0.35);
  const rBot = Math.min(bottomRadius, (yMax - yMin) * 0.2, (zMax - zMin) * 0.2);
  const shape = new THREE.Shape();
  shape.moveTo(zMin + rBot, yMin);
  shape.lineTo(zMax - rBot, yMin);
  if (rBot > 0.001) shape.quadraticCurveTo(zMax, yMin, zMax, yMin + rBot);
  shape.lineTo(zMax, yMax - rTop);
  if (rTop > 0.001) shape.quadraticCurveTo(zMax, yMax, zMax - rTop, yMax);
  shape.lineTo(zMin + rTop, yMax);
  if (rTop > 0.001) shape.quadraticCurveTo(zMin, yMax, zMin, yMax - rTop);
  shape.lineTo(zMin, yMin + rBot);
  if (rBot > 0.001) shape.quadraticCurveTo(zMin, yMin, zMin + rBot, yMin);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: widthX,
    bevelEnabled: bevelThickness > 0 && bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 12,
  });
  extrude.translate(0, 0, -widthX * 0.5);
  extrude.rotateY(-HALF_PI);
  extrude.translate(xCenter, 0, 0);
  return extrude;
}

/** Horizontal beveled rounded-rect slab extruded vertically along Y (for stepped ogee mahogany plinth tiers) */
function buildBeveledPlanSlab(
  cx: number,
  yBottom: number,
  cz: number,
  widthX: number,
  heightY: number,
  depthZ: number,
  cornerRadius = 0.022,
  bevelThickness = 0.006,
  bevelSize = 0.006,
): THREE.BufferGeometry {
  const hw = widthX * 0.5;
  const hd = depthZ * 0.5;
  const r = Math.min(cornerRadius, hw * 0.35, hd * 0.35);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: heightY,
    bevelEnabled: bevelThickness > 0 && bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 8,
  });
  extrude.rotateX(-HALF_PI);
  extrude.translate(cx, yBottom, cz);
  return extrude;
}

/** Ornate Victorian notched/scalloped brass nameplate silhouette matching V4.2 FRONT */
function buildNotchedPlaqueGeometry(
  cx: number,
  cy: number,
  cz: number,
  width: number,
  height: number,
  depth: number,
  bevel = 0.0028,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const notch = Math.min(hh * 0.42, 0.011);
  const ear = Math.min(width * 0.055, 0.022);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + ear, hh);
  shape.lineTo(hw - ear, hh);
  // Top-right concave/stepped notch ear
  shape.quadraticCurveTo(hw - ear * 0.45, hh - notch * 0.65, hw, hh - notch);
  shape.lineTo(hw, -hh + notch);
  // Bottom-right notch ear
  shape.quadraticCurveTo(hw - ear * 0.45, -hh + notch * 0.65, hw - ear, -hh);
  shape.lineTo(-hw + ear, -hh);
  // Bottom-left notch ear
  shape.quadraticCurveTo(-hw + ear * 0.45, -hh + notch * 0.65, -hw, -hh + notch);
  shape.lineTo(-hw, hh - notch);
  // Top-left notch ear
  shape.quadraticCurveTo(-hw + ear * 0.45, hh - notch * 0.65, -hw + ear, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(cx, cy, cz);
  return geo;
}

/** Subtle curved architectural brass arch crest atop the Left Split-Flap front top rail (V4.2 FRONT) */
function buildLeftTopArchCrest(
  cx: number,
  yBase: number,
  zCenter: number,
  halfSpan: number,
  baseH: number,
  archRise: number,
  depthZ: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-halfSpan, 0);
  shape.lineTo(halfSpan, 0);
  shape.lineTo(halfSpan, baseH);
  shape.lineTo(0.115, baseH);
  shape.bezierCurveTo(0.072, baseH, 0.054, baseH + archRise, 0, baseH + archRise);
  shape.bezierCurveTo(-0.054, baseH + archRise, -0.072, baseH, -0.115, baseH);
  shape.lineTo(-halfSpan, baseH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depthZ,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.0025,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.translate(cx, yBase, zCenter - depthZ * 0.5);
  return geo;
}

/** Right Nixie bay front rounded-rectangle brass surround frame (flat top, rounded top-right corner, open front window) */
function buildNixieFrontArchFrame(
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  zFront: number,
  depthZ: number,
  frameW = 0.044,
  topRightRadius = 0.056,
): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  outer.moveTo(xMin, yMin);
  outer.lineTo(xMax, yMin);
  outer.lineTo(xMax, yMax - topRightRadius);
  outer.quadraticCurveTo(xMax, yMax, xMax - topRightRadius, yMax);
  outer.lineTo(xMin, yMax);
  outer.closePath();

  const ixMin = xMin + frameW * 0.85;
  const ixMax = xMax - frameW;
  const iyMin = yMin + 0.004;
  const iyMax = yMax - frameW;
  const ir = Math.max(0.012, topRightRadius - frameW * 0.65);

  const hole = new THREE.Path();
  hole.moveTo(ixMin, iyMin);
  hole.lineTo(ixMax, iyMin);
  hole.lineTo(ixMax, iyMax - ir);
  hole.quadraticCurveTo(ixMax, iyMax, ixMax - ir, iyMax);
  hole.lineTo(ixMin, iyMax);
  hole.closePath();
  outer.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: depthZ,
    bevelEnabled: true,
    bevelThickness: 0.0045,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.translate(0, 0, zFront - depthZ);
  return geo;
}

/**
 * Watertight concave curved dark-iron alcove shell recessed behind one Nixie tube.
 * Shape is drawn in (x, -z) and rotated -PI/2 about X so Y runs [yMin..yMax] and normals face +Z cleanly.
 */
function buildConcaveAlcoveBack(
  cx: number,
  halfW: number,
  yMin: number,
  yMax: number,
  zBack: number,
  zApex: number,
  zFront: number,
  curveSegs = 16,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(cx - halfW, -zFront);
  for (let i = 1; i <= curveSegs; i++) {
    const t = i / curveSegs; // 0..1 across width
    const u = -1 + 2 * t; // -1..1
    const x = cx + u * halfW;
    // Deep parabolic-circular concave dish curving back to zApex behind the tube center
    const arch = Math.sqrt(Math.max(0, 1 - u * u));
    const z = zFront - (zFront - zApex) * arch;
    shape.lineTo(x, -z);
  }
  shape.lineTo(cx + halfW, -zBack);
  shape.lineTo(cx - halfW, -zBack);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: yMax - yMin,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.rotateX(-HALF_PI);
  geo.translate(0, yMin, 0);
  return geo;
}

/** Precision machined multi-spoke brass spur gear with stepped rim collars, tapered spokes, and bolted center hub */
function buildSpurGearGeometry(
  pitchRadius: number,
  thickness: number,
  teeth: number,
  spokeCount = 6,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rootR = pitchRadius * 0.87;
  const tipR = pitchRadius * 1.075;
  const rimInnerR = pitchRadius * 0.70;
  const hubR = Math.max(0.023, pitchRadius * 0.31);

  const gearShape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.60;
    const a4 = a0 + step * 0.74;
    const pts: Array<[number, number]> = [
      [Math.cos(a0) * rootR, Math.sin(a0) * rootR],
      [Math.cos(a1) * rootR, Math.sin(a1) * rootR],
      [Math.cos(a2) * tipR, Math.sin(a2) * tipR],
      [Math.cos(a3) * tipR, Math.sin(a3) * tipR],
      [Math.cos(a4) * rootR, Math.sin(a4) * rootR],
    ];
    if (i === 0) {
      gearShape.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) gearShape.lineTo(pts[k][0], pts[k][1]);
    } else {
      for (let k = 0; k < pts.length; k++) gearShape.lineTo(pts[k][0], pts[k][1]);
    }
  }
  gearShape.closePath();

  if (spokeCount > 0 && rimInnerR > hubR + 0.015) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, rimInnerR, 0, Math.PI * 2, true);
    gearShape.holes.push(hole);
  }

  const ring = new THREE.ExtrudeGeometry(gearShape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0028,
    bevelSize: 0.0022,
    bevelSegments: 2,
    curveSegments: 20,
  });
  ring.translate(0, 0, -thickness * 0.5);
  ring.rotateY(HALF_PI);
  parts.push(ring);

  // Raised machined inner rim collars on both gear faces
  if (rimInnerR > hubR + 0.014) {
    for (const sx of [-1, 1]) {
      parts.push(
        new THREE.TorusGeometry((rimInnerR + rootR) * 0.49, thickness * 0.17, 7, 24)
          .rotateY(HALF_PI)
          .translate(sx * (thickness * 0.46), 0, 0),
      );
    }
  }

  // Stepped center boss hub + outer flange collar
  parts.push(
    new THREE.CylinderGeometry(hubR, hubR, thickness * 1.55, 20).rotateZ(HALF_PI),
    new THREE.CylinderGeometry(hubR * 1.18, hubR * 1.18, thickness * 0.92, 20).rotateZ(HALF_PI),
  );

  // Miniature hub bolts around center collar
  if (hubR >= 0.026) {
    const boltR = hubR * 0.72;
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2 + Math.PI * 0.25;
      parts.push(
        new THREE.CylinderGeometry(0.0036, 0.0036, thickness * 1.72, 6)
          .rotateZ(HALF_PI)
          .translate(0, Math.cos(a) * boltR, Math.sin(a) * boltR),
      );
    }
  }

  if (spokeCount > 0 && rimInnerR > hubR + 0.015) {
    const spokeLen = rimInnerR - hubR + 0.012;
    const spokeW = Math.max(0.011, pitchRadius * 0.115);
    const spokeMid = hubR + spokeLen * 0.5 - 0.004;
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      parts.push(
        new THREE.BoxGeometry(thickness * 0.68, spokeLen, spokeW)
          .translate(0, spokeMid, 0)
          .rotateX(a),
        // Central machined rib along each spoke
        new THREE.BoxGeometry(thickness * 0.95, spokeLen * 0.88, spokeW * 0.42)
          .translate(0, spokeMid, 0)
          .rotateX(a),
      );
    }
  }

  return mergeParts(parts);
}

/** Solid watertight extruded C-arc dark-brass rear drum cradle shroud (visible from FRONT & TOP with zero backface culling) */
function buildDrumCradleShroudGeometry(
  innerR: number,
  outerR: number,
  widthX: number,
  startAngle: number,
  endAngle: number,
  segs = 28,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = startAngle + (i / segs) * (endAngle - startAngle);
    const z = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAngle + (i / segs) * (endAngle - startAngle);
    const z = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR;
    shape.lineTo(z, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: widthX,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 1,
    curveSegments: 8,
  });
  geo.translate(0, 0, -widthX * 0.5);
  geo.rotateY(-HALF_PI);
  return geo;
}

/** Dense 24-blade curved Solari radial card-stack fan with crisp cream-white edge rims & notched brass retainer discs */
function buildDrumStackGeometries(): {
  blades: THREE.BufferGeometry;
  bladeEdges: THREE.BufferGeometry;
  hubBrass: THREE.BufferGeometry;
} {
  const blades: THREE.BufferGeometry[] = [];
  const bladeEdges: THREE.BufferGeometry[] = [];
  const hubBrass: THREE.BufferGeometry[] = [];

  // Central machined drum core + notched side flange discs + outer retaining rings
  hubBrass.push(
    new THREE.CylinderGeometry(0.058, 0.058, FLAP_W + 0.024, 24).rotateZ(HALF_PI),
    new THREE.CylinderGeometry(0.114, 0.114, 0.011, 28)
      .rotateZ(HALF_PI)
      .translate(-(FLAP_W * 0.5 + 0.008), 0, 0),
    new THREE.CylinderGeometry(0.114, 0.114, 0.011, 28)
      .rotateZ(HALF_PI)
      .translate(FLAP_W * 0.5 + 0.008, 0, 0),
    new THREE.TorusGeometry(0.106, 0.0055, 8, 28)
      .rotateY(HALF_PI)
      .translate(-(FLAP_W * 0.5 + 0.014), 0, 0),
    new THREE.TorusGeometry(0.106, 0.0055, 8, 28)
      .rotateY(HALF_PI)
      .translate(FLAP_W * 0.5 + 0.014, 0, 0),
  );

  // Full 360-degree 24-blade radial Solari fan (max tip R = 0.1923m, >= 13.7mm clear of FLAP_FACE_Z = 0.206m at all angles!)
  const bladeRadialLen = 0.134;
  for (let i = 0; i < DRUM_BLADE_COUNT; i++) {
    const angle = (i / DRUM_BLADE_COUNT) * Math.PI * 2;
    const blade = new THREE.BoxGeometry(FLAP_W - 0.006, bladeRadialLen, 0.0038);
    blade.translate(0, 0.055 + bladeRadialLen * 0.5, 0);
    blade.rotateX(-angle);
    blades.push(blade);

    // Subtle cream-white card edge highlight rim on the outer tip of every blade
    const edge = new THREE.BoxGeometry(FLAP_W - 0.012, 0.0046, 0.0042);
    edge.translate(0, 0.055 + bladeRadialLen + 0.001, 0);
    edge.rotateX(-angle);
    bladeEdges.push(edge);
  }

  return {
    blades: mergeParts(blades),
    bladeEdges: mergeParts(bladeEdges),
    hubBrass: mergeParts(hubBrass),
  };
}

/** Detailed multi-ring knurled & fluted Nixie brass socket + steatite ceramic wafer + cathode pins + twin mica discs */
function buildNixieSocketParts(
  cx: number,
  cz: number,
  radiusScale: number,
  brassAged: THREE.BufferGeometry[],
  brassBright: THREE.BufferGeometry[],
  brassDark: THREE.BufferGeometry[],
  castIronDark: THREE.BufferGeometry[],
  steelAxle: THREE.BufferGeometry[],
  ceramic: THREE.BufferGeometry[],
  mica: THREE.BufferGeometry[],
): void {
  const s = radiusScale;
  // Multi-stepped machined brass socket barrel
  brassAged.push(
    lathe(
      [
        [0, 0],
        [0.116 * s, 0],
        [0.116 * s, 0.011],
        [0.110 * s, 0.017],
        [0.106 * s, 0.022],
        [0.106 * s, 0.058],
        [0.101 * s, 0.068],
        [0.094 * s, 0.076],
        [0.088 * s, 0.080],
        [0, 0.080],
      ],
      36,
    ).translate(cx, NIXIE_DECK_Y, cz),
  );
  // Twin bright machined socket collars (lower flare + upper glass seat ring)
  brassBright.push(
    new THREE.TorusGeometry(0.111 * s, 0.0046, 8, 32)
      .rotateX(HALF_PI)
      .translate(cx, NIXIE_DECK_Y + 0.014, cz),
    new THREE.TorusGeometry(0.099 * s, 0.0055, 8, 32)
      .rotateX(HALF_PI)
      .translate(cx, NIXIE_DECK_Y + 0.068, cz),
  );
  // 4 miniature deck-mounting flange screws around socket perimeter
  for (let m = 0; m < 4; m++) {
    const a = (m / 4) * Math.PI * 2 + Math.PI * 0.25;
    brassBright.push(
      new THREE.CylinderGeometry(0.0048, 0.0048, 0.007, 8).translate(
        cx + Math.cos(a) * 0.112 * s,
        NIXIE_DECK_Y + 0.011,
        cz + Math.sin(a) * 0.112 * s,
      ),
    );
  }
  // Fine vertical knurled fluting ribs around socket barrel
  const knurls = Math.max(16, Math.round(26 * s));
  for (let i = 0; i < knurls; i++) {
    const a = (i / knurls) * Math.PI * 2;
    brassDark.push(
      new THREE.BoxGeometry(0.0038, 0.032, 0.0055)
        .translate(0, NIXIE_DECK_Y + 0.041, 0.106 * s)
        .rotateY(a)
        .translate(cx, 0, cz),
    );
  }

  // Dark recessed socket interior seat
  castIronDark.push(
    new THREE.CylinderGeometry(0.086 * s, 0.086 * s, 0.014, 24).translate(
      cx,
      NIXIE_DECK_Y + 0.078,
      cz,
    ),
  );

  // Off-white glazed steatite ceramic base wafer sitting inside glass base
  ceramic.push(
    new THREE.CylinderGeometry(0.075 * s, 0.078 * s, 0.016, 24).translate(
      cx,
      NIXIE_DECK_Y + 0.092,
      cz,
    ),
  );

  // Miniature metallic cathode lead pins rising from ceramic base wafer up to the lower mica spacer
  const pinCount = s >= 0.85 ? 10 : 5;
  const pinRingR = 0.056 * s;
  for (let p = 0; p < pinCount; p++) {
    const a = (p / pinCount) * Math.PI * 2 + 0.2;
    steelAxle.push(
      new THREE.CylinderGeometry(0.0022, 0.0022, 0.048, 6).translate(
        cx + Math.cos(a) * pinRingR,
        NIXIE_DECK_Y + 0.116,
        cz + Math.sin(a) * pinRingR,
      ),
    );
  }

  // Upper & lower perforated translucent mica insulator spacer discs
  const micaBottomY = NIXIE_DECK_Y + 0.128;
  const micaTopY = s >= 0.85 ? 0.844 : 0.818;
  mica.push(
    new THREE.CylinderGeometry(0.078 * s, 0.078 * s, 0.005, 24).translate(cx, micaBottomY, cz),
    new THREE.CylinderGeometry(0.076 * s, 0.076 * s, 0.005, 24).translate(cx, micaTopY, cz),
  );

  // Twin vertical internal steel cathode/anode support rods clamping upper & lower mica discs
  const rodH = micaTopY - micaBottomY + 0.024;
  const rodMidY = (micaBottomY + micaTopY) * 0.5;
  for (const sx of [-0.065 * s, 0.065 * s]) {
    steelAxle.push(
      new THREE.CylinderGeometry(0.0032, 0.0032, rodH, 8).translate(cx + sx, rodMidY, cz - 0.008),
    );
    // Tiny upper mica clamping clips
    brassDark.push(
      new THREE.BoxGeometry(0.012 * s, 0.009, 0.012 * s).translate(cx + sx, micaTopY + 0.004, cz - 0.008),
    );
  }
}

// =========================================================================
// MUSEUM-GRADE BURROUGHS B-5092 / IN-18 NIXIE CATHODE WIRE TYPOGRAPHY
// =========================================================================

type Vec2 = readonly [number, number];
type NixieSegment =
  | { kind: 'line'; p0: Vec2; p1: Vec2 }
  | { kind: 'cubic'; p0: Vec2; c1: Vec2; c2: Vec2; p1: Vec2 };

const NIXIE_SCALE_X = 0.052;
const NIXIE_SCALE_Y = 0.132;
const NIXIE_WIRE_RADIUS = 0.0046;
const NIXIE_SLASH_RADIUS = 0.0043;
const NIXIE_GHOST_RADIUS = 0.0020;

/**
 * Hand-tuned Burroughs B-5092 / IN-18 cathode wire strokes in normalized [-1, 1] coordinates.
 * Uses exact LineCurve3 + CubicBezierCurve3 primitives so straight bars stay laser-straight
 * and bowls stay silky smooth with zero Catmull-Rom kinks!
 */
const BURROUGHS_DIGIT_STROKES: ReadonlyArray<ReadonlyArray<ReadonlyArray<NixieSegment>>> = [
  // 0: Tall graceful stadium oval
  [
    [
      { kind: 'cubic', p0: [0.0, 0.99], c1: [0.58, 0.99], c2: [0.78, 0.72], p1: [0.78, 0.34] },
      { kind: 'line', p0: [0.78, 0.34], p1: [0.78, -0.34] },
      { kind: 'cubic', p0: [0.78, -0.34], c1: [0.78, -0.72], c2: [0.58, -0.99], p1: [0.0, -0.99] },
      { kind: 'cubic', p0: [0.0, -0.99], c1: [-0.58, -0.99], c2: [-0.78, -0.72], p1: [-0.78, -0.34] },
      { kind: 'line', p0: [-0.78, -0.34], p1: [-0.78, 0.34] },
      { kind: 'cubic', p0: [-0.78, 0.34], c1: [-0.78, 0.72], c2: [-0.58, 0.99], p1: [0.0, 0.99] },
    ],
  ],
  // 1: Slender tall V4.2 Burroughs '1' with delicate angled top hook + subtle classic serif foot
  [
    [
      { kind: 'cubic', p0: [-0.40, 0.58], c1: [-0.22, 0.68], c2: [-0.04, 0.84], p1: [0.06, 0.98] },
      { kind: 'line', p0: [0.06, 0.98], p1: [0.06, -0.98] },
    ],
    [{ kind: 'line', p0: [-0.26, -0.98], p1: [0.36, -0.98] }],
  ],
  // 2: Sweeping arched Burroughs crown flowing cleanly into diagonal and crisp horizontal base
  [
    [
      { kind: 'cubic', p0: [-0.74, 0.56], c1: [-0.72, 0.90], c2: [-0.36, 1.00], p1: [0.02, 1.00] },
      { kind: 'cubic', p0: [0.02, 1.00], c1: [0.46, 1.00], c2: [0.78, 0.78], p1: [0.76, 0.44] },
      { kind: 'cubic', p0: [0.76, 0.44], c1: [0.74, 0.14], c2: [0.34, -0.14], p1: [-0.76, -0.98] },
      { kind: 'line', p0: [-0.76, -0.98], p1: [0.80, -0.98] },
    ],
  ],
  // 3: Iconic flat-top Burroughs B-5092 / V4.2 '3' (flat bar -> crisp diagonal -> full rounded lower teardrop loop)
  [
    [
      { kind: 'line', p0: [-0.70, 0.98], p1: [0.74, 0.98] },
      { kind: 'line', p0: [0.74, 0.98], p1: [-0.04, 0.14] },
      { kind: 'cubic', p0: [-0.04, 0.14], c1: [0.52, 0.16], c2: [0.84, -0.06], p1: [0.84, -0.42] },
      { kind: 'cubic', p0: [0.84, -0.42], c1: [0.84, -0.82], c2: [0.44, -1.00], p1: [0.0, -1.00] },
      { kind: 'cubic', p0: [0.0, -1.00], c1: [-0.42, -1.00], c2: [-0.74, -0.84], p1: [-0.80, -0.60] },
    ],
  ],
  // 4: Open architectural stem + crisp diagonal + clean horizontal crossbar
  [
    [
      { kind: 'line', p0: [0.38, 0.98], p1: [-0.82, -0.30] },
      { kind: 'line', p0: [-0.82, -0.30], p1: [0.84, -0.30] },
    ],
    [{ kind: 'line', p0: [0.38, 0.98], p1: [0.38, -0.98] }],
  ],
  // 5: Graceful curved Burroughs '5'
  [
    [
      { kind: 'line', p0: [0.72, 0.98], p1: [-0.56, 0.98] },
      { kind: 'line', p0: [-0.56, 0.98], p1: [-0.70, 0.12] },
      { kind: 'cubic', p0: [-0.70, 0.12], c1: [-0.36, 0.30], c2: [0.16, 0.30], p1: [0.54, 0.10] },
      { kind: 'cubic', p0: [0.54, 0.10], c1: [0.84, -0.08], c2: [0.86, -0.50], p1: [0.64, -0.78] },
      { kind: 'cubic', p0: [0.64, -0.78], c1: [0.40, -1.02], c2: [-0.46, -1.04], p1: [-0.78, -0.66] },
    ],
  ],
  // 6: Swooping graceful spine curving smoothly into balanced lower oval
  [
    [
      { kind: 'cubic', p0: [0.36, 0.98], c1: [-0.32, 0.72], c2: [-0.78, 0.24], p1: [-0.78, -0.36] },
      { kind: 'cubic', p0: [-0.78, -0.36], c1: [-0.78, -0.82], c2: [-0.40, -1.00], p1: [0.02, -1.00] },
      { kind: 'cubic', p0: [0.02, -1.00], c1: [0.50, -1.00], c2: [0.80, -0.74], p1: [0.80, -0.38] },
      { kind: 'cubic', p0: [0.80, -0.38], c1: [0.80, -0.02], c2: [0.46, 0.18], p1: [0.02, 0.18] },
      { kind: 'cubic', p0: [0.02, 0.18], c1: [-0.38, 0.18], c2: [-0.68, 0.00], p1: [-0.76, -0.26] },
    ],
  ],
  // 7: Crisp horizontal top bar with gentle mid-century curved downward stroke
  [
    [
      { kind: 'line', p0: [-0.78, 0.78], p1: [-0.78, 0.98] },
      { kind: 'line', p0: [-0.78, 0.98], p1: [0.78, 0.98] },
      { kind: 'cubic', p0: [0.78, 0.98], c1: [0.46, 0.44], c2: [0.02, -0.22], p1: [-0.24, -0.98] },
    ],
  ],
  // 8: Balanced double-oval Burroughs '8'
  [
    [
      { kind: 'cubic', p0: [0.0, 0.08], c1: [0.48, 0.08], c2: [0.68, 0.30], p1: [0.68, 0.56] },
      { kind: 'cubic', p0: [0.68, 0.56], c1: [0.68, 0.86], c2: [0.38, 1.00], p1: [0.0, 1.00] },
      { kind: 'cubic', p0: [0.0, 1.00], c1: [-0.38, 1.00], c2: [-0.68, 0.86], p1: [-0.68, 0.56] },
      { kind: 'cubic', p0: [-0.68, 0.56], c1: [-0.68, 0.30], c2: [-0.48, 0.08], p1: [0.0, 0.08] },
      { kind: 'cubic', p0: [0.0, 0.08], c1: [0.56, 0.08], c2: [0.80, -0.18], p1: [0.80, -0.48] },
      { kind: 'cubic', p0: [0.80, -0.48], c1: [0.80, -0.84], c2: [0.44, -1.00], p1: [0.0, -1.00] },
      { kind: 'cubic', p0: [0.0, -1.00], c1: [-0.44, -1.00], c2: [-0.80, -0.84], p1: [-0.80, -0.48] },
      { kind: 'cubic', p0: [-0.80, -0.48], c1: [-0.80, -0.18], c2: [-0.56, 0.08], p1: [0.0, 0.08] },
    ],
  ],
  // 9: Graceful upper oval with sweeping curved descender
  [
    [
      { kind: 'cubic', p0: [-0.36, -0.98], c1: [0.32, -0.72], c2: [0.78, -0.24], p1: [0.78, 0.36] },
      { kind: 'cubic', p0: [0.78, 0.36], c1: [0.78, 0.82], c2: [0.40, 1.00], p1: [-0.02, 1.00] },
      { kind: 'cubic', p0: [-0.02, 1.00], c1: [-0.50, 1.00], c2: [-0.80, 0.74], p1: [-0.80, 0.38] },
      { kind: 'cubic', p0: [-0.80, 0.38], c1: [-0.80, 0.02], c2: [-0.46, -0.18], p1: [-0.02, -0.18] },
      { kind: 'cubic', p0: [-0.02, -0.18], c1: [0.38, -0.18], c2: [0.68, 0.00], p1: [0.76, 0.26] },
    ],
  ],
];

const BURROUGHS_SLASH_STROKES: ReadonlyArray<ReadonlyArray<NixieSegment>> = [
  [{ kind: 'line', p0: [0.36, 0.96], p1: [-0.36, -0.96] }],
];

function getSegStartTangent(seg: NixieSegment): [number, number] {
  const dx = seg.kind === 'line' ? seg.p1[0] - seg.p0[0] : seg.c1[0] - seg.p0[0];
  const dy = seg.kind === 'line' ? seg.p1[1] - seg.p0[1] : seg.c1[1] - seg.p0[1];
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
}

function getSegEndTangent(seg: NixieSegment): [number, number] {
  const dx = seg.kind === 'line' ? seg.p1[0] - seg.p0[0] : seg.p1[0] - seg.c2[0];
  const dy = seg.kind === 'line' ? seg.p1[1] - seg.p0[1] : seg.p1[1] - seg.c2[1];
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
}

function buildNixieWireGeometry(
  strokes: ReadonlyArray<ReadonlyArray<NixieSegment>>,
  scaleX: number,
  scaleY: number,
  zPlane: number,
  radius: number,
  radialSegs = 10,
  tubularPerSeg = 18,
  addCaps = true,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const toVec3 = ([x, y]: Vec2) => new THREE.Vector3(x * scaleX, y * scaleY, zPlane);

  const pushSubPath = (segs: NixieSegment[]) => {
    if (segs.length === 0) return;
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (const seg of segs) {
      if (seg.kind === 'line') {
        path.add(new THREE.LineCurve3(toVec3(seg.p0), toVec3(seg.p1)));
      } else {
        path.add(
          new THREE.CubicBezierCurve3(
            toVec3(seg.p0),
            toVec3(seg.c1),
            toVec3(seg.c2),
            toVec3(seg.p1),
          ),
        );
      }
    }
    const segCount = Math.max(10, segs.length * tubularPerSeg);
    parts.push(new THREE.TubeGeometry(path, segCount, radius, radialSegs, false));
  };

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    // Split at sharp corners (> 28 deg tangent break) so TubeGeometry Frenet frames NEVER twist or pinch!
    let currentRun: NixieSegment[] = [stroke[0]];
    const cornerPts: Vec2[] = [];

    for (let i = 1; i < stroke.length; i++) {
      const prev = stroke[i - 1];
      const next = stroke[i];
      const [t0x, t0y] = getSegEndTangent(prev);
      const [t1x, t1y] = getSegStartTangent(next);
      const dot = t0x * t1x + t0y * t1y;
      if (dot < 0.88) {
        pushSubPath(currentRun);
        cornerPts.push(prev.p1);
        currentRun = [next];
      } else {
        currentRun.push(next);
      }
    }
    pushSubPath(currentRun);

    if (addCaps) {
      const startPt = toVec3(stroke[0].p0);
      const endPt = toVec3(stroke[stroke.length - 1].p1);
      if (startPt.distanceToSquared(endPt) > 1e-6) {
        parts.push(
          new THREE.SphereGeometry(radius * 1.02, 8, 6).translate(startPt.x, startPt.y, startPt.z),
          new THREE.SphereGeometry(radius * 1.02, 8, 6).translate(endPt.x, endPt.y, endPt.z),
        );
      }
      for (const cp of cornerPts) {
        const jPt = toVec3(cp);
        parts.push(new THREE.SphereGeometry(radius * 1.04, 10, 8).translate(jPt.x, jPt.y, jPt.z));
      }
    }
  }

  return parts.length === 1 ? parts[0] : mergeParts(parts);
}

interface StatueStaticGeometries {
  mahogany: THREE.BufferGeometry;
  mahoganyDark: THREE.BufferGeometry;
  brassAged: THREE.BufferGeometry;
  brassBright: THREE.BufferGeometry;
  brassDark: THREE.BufferGeometry;
  castIron: THREE.BufferGeometry;
  castIronDark: THREE.BufferGeometry;
  steelAxle: THREE.BufferGeometry;
  ceramic: THREE.BufferGeometry;
  mica: THREE.BufferGeometry;
  mainGear: THREE.BufferGeometry;
  upperPinion: THREE.BufferGeometry;
  lowerRatchet: THREE.BufferGeometry;
  centerGear: THREE.BufferGeometry;
  drumBlades: THREE.BufferGeometry;
  drumBladeEdges: THREE.BufferGeometry;
  drumHubBrass: THREE.BufferGeometry;
  catchPawl: THREE.BufferGeometry;
  glassBulbMain: THREE.BufferGeometry;
  glassBulbSlash: THREE.BufferGeometry;
  anodeCageMain: THREE.BufferGeometry;
  anodeCageSlash: THREE.BufferGeometry;
  crackShellMain: THREE.BufferGeometry;
  ghostStackWire: THREE.BufferGeometry;
  slashWire: THREE.BufferGeometry;
  digits: THREE.BufferGeometry[];
}

function buildStatueGeometries(): StatueStaticGeometries {
  const mahogany: THREE.BufferGeometry[] = [];
  const mahoganyDark: THREE.BufferGeometry[] = [];
  const brassAged: THREE.BufferGeometry[] = [];
  const brassBright: THREE.BufferGeometry[] = [];
  const brassDark: THREE.BufferGeometry[] = [];
  const castIron: THREE.BufferGeometry[] = [];
  const castIronDark: THREE.BufferGeometry[] = [];
  const steelAxle: THREE.BufferGeometry[] = [];
  const ceramic: THREE.BufferGeometry[] = [];
  const mica: THREE.BufferGeometry[] = [];

  // =========================================================================
  // 1. SCULPTED STEPPED OGEE MAHOGANY PLINTH & THICK RIVETED L-CORNER ARMOR PLATES (Y = 0.000..0.178)
  // =========================================================================
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Heavy stepped mahogany foot + machined dark-brass shoe pad
      brassDark.push(
        buildBeveledPlanSlab(sx * 0.858, 0.0, sz * 0.30, 0.258, 0.012, 0.218, 0.014, 0.002, 0.002),
      );
      mahoganyDark.push(
        buildBeveledPlanSlab(sx * 0.858, 0.012, sz * 0.30, 0.236, 0.026, 0.198, 0.012, 0.003, 0.003),
      );
    }
  }

  // Multi-stepped chamfered ogee mahogany plinth profile (heirloom Central Bank base)
  mahogany.push(
    buildBeveledPlanSlab(0, 0.038, 0, 1.985, 0.056, 0.802, 0.022, 0.006, 0.007),
    buildBeveledPlanSlab(0, 0.098, 0, 1.942, 0.022, 0.764, 0.018, 0.005, 0.006),
  );
  mahoganyDark.push(
    buildBeveledPlanSlab(0, 0.122, 0, 1.902, 0.026, 0.734, 0.014, 0.004, 0.005),
  );

  // Thick beveled L-corner brass armor plates with raised edge flanges & domed rivets (V4.2 FRONT/LEFT/RIGHT)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Main thick L-plates on front/rear and left/right corners
      brassAged.push(
        new THREE.BoxGeometry(0.228, 0.072, 0.022).translate(sx * 0.888, 0.068, sz * 0.404),
        new THREE.BoxGeometry(0.022, 0.072, 0.200).translate(sx * 0.996, 0.068, sz * 0.312),
        new THREE.BoxGeometry(0.234, 0.016, 0.206).translate(sx * 0.888, 0.036, sz * 0.312),
      );
      // Raised beveled top/bottom armor lip trims + recessed dark-brass shadow frame
      brassBright.push(
        new THREE.BoxGeometry(0.234, 0.010, 0.026).translate(sx * 0.888, 0.104, sz * 0.406),
        new THREE.BoxGeometry(0.026, 0.010, 0.206).translate(sx * 0.998, 0.104, sz * 0.312),
        new THREE.BoxGeometry(0.234, 0.009, 0.026).translate(sx * 0.888, 0.033, sz * 0.406),
        new THREE.BoxGeometry(0.026, 0.009, 0.206).translate(sx * 0.998, 0.033, sz * 0.312),
      );
      brassDark.push(
        new THREE.BoxGeometry(0.188, 0.044, 0.008).translate(sx * 0.886, 0.068, sz * 0.415),
        new THREE.BoxGeometry(0.008, 0.044, 0.162).translate(sx * 1.007, 0.068, sz * 0.310),
      );
      // Prominent domed brass rivets on front & side armor faces
      brassBright.push(
        new THREE.SphereGeometry(0.0095, 10, 7).translate(sx * 0.812, 0.070, sz * 0.418),
        new THREE.SphereGeometry(0.0095, 10, 7).translate(sx * 0.954, 0.070, sz * 0.418),
        new THREE.SphereGeometry(0.0095, 10, 7).translate(sx * 1.010, 0.070, sz * 0.246),
        new THREE.SphereGeometry(0.0095, 10, 7).translate(sx * 1.010, 0.070, sz * 0.372),
      );
    }
  }

  // Stepped machined brass plinth deck collar
  brassDark.push(buildBeveledPlanSlab(0, 0.146, 0, 1.886, 0.010, 0.716, 0.012, 0.002, 0.002));
  brassAged.push(buildBeveledPlanSlab(0, 0.154, 0, 1.894, 0.020, 0.720, 0.014, 0.003, 0.003));
  brassBright.push(buildBeveledPlanSlab(0, 0.172, 0, 1.908, 0.007, 0.732, 0.014, 0.002, 0.002));

  // =========================================================================
  // 2. UNIFIED TWO-TIER LOWER CONSOLE (Left "CRISIS PRESSURE" + 3 LEDs | Right "STAGE")
  // =========================================================================
  // Left Lower Cabinet Body & Corner Pilasters
  mahogany.push(new THREE.BoxGeometry(0.955, 0.218, 0.638).translate(LOWER_LEFT_CX, 0.289, 0));
  for (const x of [-0.918, 0.050]) {
    for (const z of [-0.32, 0.32]) {
      brassAged.push(new THREE.BoxGeometry(0.038, 0.226, 0.038).translate(x, 0.290, z));
      brassBright.push(new THREE.BoxGeometry(0.042, 0.012, 0.042).translate(x, 0.194, z));
      brassBright.push(new THREE.BoxGeometry(0.042, 0.012, 0.042).translate(x, 0.386, z));
    }
  }
  brassAged.push(
    new THREE.BoxGeometry(0.024, 0.024, 0.66).translate(-0.926, 0.194, 0),
    new THREE.BoxGeometry(0.024, 0.024, 0.66).translate(-0.926, 0.386, 0),
    new THREE.BoxGeometry(0.98, 0.024, 0.022).translate(LOWER_LEFT_CX, 0.194, -0.326),
    new THREE.BoxGeometry(0.98, 0.024, 0.022).translate(LOWER_LEFT_CX, 0.386, -0.326),
  );
  // Left Front Stepped Brass Fascia Surround + Central Beaded Molding Bar
  brassAged.push(
    new THREE.BoxGeometry(0.922, 0.214, 0.028).translate(LOWER_LEFT_CX, FASCIA_MID_Y, 0.326),
    new THREE.BoxGeometry(0.896, 0.024, 0.034).translate(LOWER_LEFT_CX, FASCIA_MID_Y, 0.334),
  );
  brassBright.push(
    new THREE.BoxGeometry(0.928, 0.008, 0.032).translate(LOWER_LEFT_CX, 0.396, 0.328),
    new THREE.BoxGeometry(0.928, 0.008, 0.032).translate(LOWER_LEFT_CX, 0.188, 0.328),
    new THREE.CylinderGeometry(0.0055, 0.0055, 0.896, 10)
      .rotateZ(HALF_PI)
      .translate(LOWER_LEFT_CX, FASCIA_MID_Y, 0.352),
  );
  // Recessed dark cast-iron upper & lower fascia cavities (Left)
  castIronDark.push(
    new THREE.BoxGeometry(0.848, 0.072, 0.012).translate(LOWER_LEFT_CX, PLAQUE_Y, 0.339),
    new THREE.BoxGeometry(0.848, 0.072, 0.012).translate(LOWER_LEFT_CX, LOWER_TIER_Y, 0.339),
  );
  // Corner framing rivets on Left fascia border
  for (const rx of [LOWER_LEFT_CX - 0.442, LOWER_LEFT_CX + 0.442]) {
    for (const ry of [0.386, 0.292, 0.198]) {
      brassBright.push(new THREE.SphereGeometry(0.006, 8, 6).translate(rx, ry, 0.343));
    }
  }
  // Ornate Victorian Notched Brass Nameplate ("CRISIS PRESSURE")
  brassDark.push(buildNotchedPlaqueGeometry(LOWER_LEFT_CX, PLAQUE_Y, 0.340, 0.596, 0.060, 0.007, 0.002));
  brassAged.push(buildNotchedPlaqueGeometry(LOWER_LEFT_CX, PLAQUE_Y, 0.344, 0.584, 0.054, 0.008, 0.0025));
  brassBright.push(
    new THREE.SphereGeometry(0.0072, 10, 7).translate(LOWER_LEFT_CX - 0.253, PLAQUE_Y, 0.356),
    new THREE.SphereGeometry(0.0072, 10, 7).translate(LOWER_LEFT_CX + 0.253, PLAQUE_Y, 0.356),
  );

  // Machined Multi-Ring Brass LED Bezel Collars (Lower-Left 3-Stage Status Jewel Panel)
  for (const lx of LED_XS) {
    brassAged.push(
      lathe(
        [
          [0.019, 0.0],
          [0.032, 0.0],
          [0.032, 0.006],
          [0.028, 0.011],
          [0.026, 0.017],
          [0.021, 0.020],
          [0.0185, 0.016],
          [0.0185, 0.0],
        ],
        24,
      )
        .rotateX(HALF_PI)
        .translate(lx, LOWER_TIER_Y, 0.342),
    );
    brassBright.push(
      new THREE.TorusGeometry(0.0235, 0.0046, 10, 26).translate(lx, LOWER_TIER_Y, 0.358),
    );
    brassDark.push(
      new THREE.CylinderGeometry(0.020, 0.020, 0.008, 20)
        .rotateX(HALF_PI)
        .translate(lx, LOWER_TIER_Y, 0.344),
    );
  }

  // Right Lower Cabinet Body & Corner Pilasters (STRICTLY LEVEL WITH LEFT!)
  mahogany.push(new THREE.BoxGeometry(0.75, 0.218, 0.638).translate(LOWER_RIGHT_CX, 0.289, 0));
  for (const x of [0.188, 0.942]) {
    for (const z of [-0.32, 0.32]) {
      brassAged.push(new THREE.BoxGeometry(0.038, 0.226, 0.038).translate(x, 0.290, z));
      brassBright.push(new THREE.BoxGeometry(0.042, 0.012, 0.042).translate(x, 0.194, z));
      brassBright.push(new THREE.BoxGeometry(0.042, 0.012, 0.042).translate(x, 0.386, z));
    }
  }
  brassAged.push(
    new THREE.BoxGeometry(0.024, 0.024, 0.66).translate(0.950, 0.194, 0),
    new THREE.BoxGeometry(0.024, 0.024, 0.66).translate(0.950, 0.386, 0),
    new THREE.BoxGeometry(0.76, 0.024, 0.022).translate(LOWER_RIGHT_CX, 0.194, -0.326),
    new THREE.BoxGeometry(0.76, 0.024, 0.022).translate(LOWER_RIGHT_CX, 0.386, -0.326),
  );
  // Right Front Stepped Brass Fascia Surround + Central Beaded Molding Bar
  brassAged.push(
    new THREE.BoxGeometry(0.712, 0.214, 0.028).translate(LOWER_RIGHT_CX, FASCIA_MID_Y, 0.326),
    new THREE.BoxGeometry(0.686, 0.024, 0.034).translate(LOWER_RIGHT_CX, FASCIA_MID_Y, 0.334),
  );
  brassBright.push(
    new THREE.BoxGeometry(0.718, 0.008, 0.032).translate(LOWER_RIGHT_CX, 0.396, 0.328),
    new THREE.BoxGeometry(0.718, 0.008, 0.032).translate(LOWER_RIGHT_CX, 0.188, 0.328),
    new THREE.CylinderGeometry(0.0055, 0.0055, 0.686, 10)
      .rotateZ(HALF_PI)
      .translate(LOWER_RIGHT_CX, FASCIA_MID_Y, 0.352),
  );
  castIronDark.push(
    new THREE.BoxGeometry(0.638, 0.072, 0.012).translate(LOWER_RIGHT_CX, PLAQUE_Y, 0.339),
    new THREE.BoxGeometry(0.638, 0.072, 0.012).translate(LOWER_RIGHT_CX, LOWER_TIER_Y, 0.339),
  );
  for (const rx of [LOWER_RIGHT_CX - 0.336, LOWER_RIGHT_CX + 0.336]) {
    for (const ry of [0.386, 0.292, 0.198]) {
      brassBright.push(new THREE.SphereGeometry(0.006, 8, 6).translate(rx, ry, 0.343));
    }
  }
  // Ornate Victorian Notched Brass Nameplate ("STAGE" — NO NUMBER, strictly level with "CRISIS PRESSURE"!)
  brassDark.push(buildNotchedPlaqueGeometry(LOWER_RIGHT_CX, PLAQUE_Y, 0.340, 0.394, 0.060, 0.007, 0.002));
  brassAged.push(buildNotchedPlaqueGeometry(LOWER_RIGHT_CX, PLAQUE_Y, 0.344, 0.382, 0.054, 0.008, 0.0025));
  brassBright.push(
    new THREE.SphereGeometry(0.0072, 10, 7).translate(LOWER_RIGHT_CX - 0.155, PLAQUE_Y, 0.356),
    new THREE.SphereGeometry(0.0072, 10, 7).translate(LOWER_RIGHT_CX + 0.155, PLAQUE_Y, 0.356),
  );
  // Subtle machined brass corner rivets & recessed plate detail on lower-right fascia tier
  for (const sx of [-0.285, 0.285]) {
    for (const sy of [-0.022, 0.022]) {
      brassBright.push(
        new THREE.SphereGeometry(0.006, 8, 6).translate(LOWER_RIGHT_CX + sx, LOWER_TIER_Y + sy, 0.348),
      );
    }
  }
  // Subtle recessed dark-iron louvered/ribbed detail on Right side of lower deck (matching V4.2 RIGHT SIDE lower box)
  castIron.push(new THREE.BoxGeometry(0.012, 0.165, 0.54).translate(0.952, 0.290, 0));
  brassBright.push(
    new THREE.SphereGeometry(0.008, 8, 6).translate(0.958, 0.290, 0.21),
    new THREE.SphereGeometry(0.008, 8, 6).translate(0.958, 0.290, -0.21),
  );

  // Upper Deck Cornice Divider Plates separating lower console from upper mechanical & Nixie bays
  brassAged.push(
    buildBeveledPlanSlab(-0.43, 0.393, 0, 1.012, 0.022, 0.692, 0.014, 0.003, 0.003),
    buildBeveledPlanSlab(LOWER_RIGHT_CX, 0.393, 0, 0.794, 0.022, 0.692, 0.014, 0.003, 0.003),
  );
  brassBright.push(
    buildBeveledPlanSlab(-0.43, 0.413, 0, 1.024, 0.006, 0.706, 0.014, 0.0015, 0.0015),
    buildBeveledPlanSlab(LOWER_RIGHT_CX, 0.413, 0, 0.806, 0.006, 0.706, 0.014, 0.0015, 0.0015),
  );

  // =========================================================================
  // 3. CENTER DORIC FLUTED ANTIQUE-BRASS DIVIDER COLUMN (X = 0.120, Y = 0.176..0.998)
  // =========================================================================
  // Core shaft
  brassAged.push(new THREE.BoxGeometry(0.124, 0.720, 0.684).translate(DIVIDER_X, 0.585, 0.005));
  // Sculpted Multi-Step Classical Base Plinth (Y = 0.176..0.244)
  brassAged.push(
    buildBeveledPlanSlab(DIVIDER_X, 0.176, 0.005, 0.168, 0.026, 0.728, 0.008, 0.003, 0.003),
    buildBeveledPlanSlab(DIVIDER_X, 0.204, 0.005, 0.152, 0.020, 0.712, 0.006, 0.003, 0.003),
  );
  brassBright.push(
    buildBeveledPlanSlab(DIVIDER_X, 0.226, 0.005, 0.142, 0.011, 0.702, 0.005, 0.002, 0.002),
  );
  // Sculpted Classical Capital & Overhanging Cornice Crown (Y = 0.934..0.998)
  brassBright.push(
    buildBeveledPlanSlab(DIVIDER_X, 0.934, 0.005, 0.144, 0.011, 0.704, 0.005, 0.002, 0.002),
  );
  brassAged.push(
    buildBeveledPlanSlab(DIVIDER_X, 0.946, 0.005, 0.158, 0.022, 0.718, 0.006, 0.003, 0.003),
    buildBeveledPlanSlab(DIVIDER_X, 0.970, 0.005, 0.174, 0.020, 0.734, 0.008, 0.003, 0.003),
  );
  brassBright.push(
    buildBeveledPlanSlab(DIVIDER_X, 0.991, 0.005, 0.178, 0.007, 0.738, 0.008, 0.002, 0.002),
  );

  // Deep Doric Vertical Fluting on Front Face (5 crisp raised fillets + 4 deep dark recessed concave channels!)
  for (let i = 0; i < 5; i++) {
    const fx = DIVIDER_X - 0.048 + i * 0.024;
    brassBright.push(new THREE.BoxGeometry(0.010, 0.692, 0.026).translate(fx, 0.585, 0.347));
  }
  for (let i = 0; i < 4; i++) {
    const gx = DIVIDER_X - 0.036 + i * 0.024;
    brassDark.push(
      new THREE.CylinderGeometry(0.0075, 0.0075, 0.684, 10).translate(gx, 0.585, 0.343),
    );
  }
  // Subtle rear column pilasters
  for (let i = 0; i < 4; i++) {
    const fx = DIVIDER_X - 0.039 + i * 0.026;
    brassBright.push(new THREE.BoxGeometry(0.011, 0.690, 0.016).translate(fx, 0.585, -0.338));
  }

  // =========================================================================
  // 4. LEFT UPPER MODULE — PRECISION MECHANICAL SPLIT-FLAP HOUSING (ZERO CRANK!)
  // =========================================================================
  // Outer Left Wall (V4.2 LEFT SIDE): Thick chamfered rounded-rect brass frame + recessed cast-iron panel
  brassAged.push(
    buildRoundedRectSideBlock(-0.916, 0.046, 0.418, ROOF_Y, -0.32, 0.312, 0.056, 0.006, 0.005, 0.005),
  );
  // Inner recessed dark brass shadow rim on outer left face
  brassDark.push(
    buildRoundedRectSideBlock(-0.941, 0.008, 0.446, ROOF_Y - 0.028, -0.284, 0.274, 0.042, 0.004, 0.002, 0.002),
  );
  // Recessed hammered cast-iron side plate
  castIron.push(
    buildRoundedRectSideBlock(-0.945, 0.008, 0.456, ROOF_Y - 0.038, -0.272, 0.262, 0.034, 0.004, 0.002, 0.002),
  );
  // 4 Upper + 3 Lower Crisp Angled Horizontal Louver Slats (V4.2 LEFT SIDE!)
  for (let i = 0; i < 4; i++) {
    const ly = 0.896 - i * 0.033;
    castIronDark.push(
      new THREE.BoxGeometry(0.014, 0.010, 0.362).translate(-0.949, ly - 0.004, -0.005),
    );
    // Angled louver blade catching overhead light
    castIron.push(
      new THREE.BoxGeometry(0.016, 0.013, 0.368)
        .rotateZ(0.32)
        .translate(-0.952, ly + 0.002, -0.005),
    );
    brassDark.push(
      new THREE.BoxGeometry(0.012, 0.0038, 0.368).translate(-0.955, ly + 0.007, -0.005),
    );
  }
  for (let i = 0; i < 3; i++) {
    const ly = 0.560 - i * 0.033;
    castIronDark.push(
      new THREE.BoxGeometry(0.014, 0.010, 0.362).translate(-0.949, ly - 0.004, -0.005),
    );
    castIron.push(
      new THREE.BoxGeometry(0.016, 0.013, 0.368)
        .rotateZ(0.32)
        .translate(-0.952, ly + 0.002, -0.005),
    );
    brassDark.push(
      new THREE.BoxGeometry(0.012, 0.0038, 0.368).translate(-0.955, ly + 0.007, -0.005),
    );
  }
  // Multi-Ring Bolted Circular Axle Cap (V4.2 LEFT SIDE — ZERO external hand-crank!)
  brassAged.push(
    lathe(
      [
        [0, 0],
        [0.088, 0],
        [0.088, 0.012],
        [0.074, 0.018],
        [0.064, 0.022],
        [0.064, 0.030],
        [0.048, 0.036],
        [0.036, 0.040],
        [0.018, 0.043],
        [0, 0.044],
      ],
      32,
    )
      .rotateZ(HALF_PI)
      .translate(-0.946, DRUM_AXLE_Y, DRUM_AXLE_Z),
  );
  brassBright.push(
    new THREE.TorusGeometry(0.079, 0.0055, 8, 28)
      .rotateY(HALF_PI)
      .translate(-0.959, DRUM_AXLE_Y, DRUM_AXLE_Z),
    new THREE.TorusGeometry(0.045, 0.0042, 8, 24)
      .rotateY(HALF_PI)
      .translate(-0.980, DRUM_AXLE_Y, DRUM_AXLE_Z),
  );
  // 8 precision hex flange bolts around circular axle cap
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    brassBright.push(
      new THREE.CylinderGeometry(0.0058, 0.0058, 0.010, 6)
        .rotateZ(HALF_PI)
        .translate(
          -0.964,
          DRUM_AXLE_Y + Math.cos(a) * 0.066,
          DRUM_AXLE_Z + Math.sin(a) * 0.066,
        ),
    );
  }
  // Domed brass frame rivets around outer left wall perimeter
  for (const [ry, rz] of [
    [0.440, -0.292],
    [0.440, 0.284],
    [0.700, -0.296],
    [0.700, 0.288],
    [ROOF_Y - 0.028, -0.278],
    [ROOF_Y - 0.028, 0.270],
  ] as const) {
    brassBright.push(new THREE.SphereGeometry(0.0085, 8, 6).translate(-0.944, ry, rz));
  }

  // Right inner partition wall abutting center divider column + double-stepped inner frames
  brassAged.push(
    buildRoundedRectSideBlock(0.036, 0.034, 0.418, ROOF_Y, -0.32, 0.305, 0.048, 0.006, 0.004, 0.004),
  );
  // Rear dark cast-iron enclosure wall & top/bottom brass rails
  castIron.push(new THREE.BoxGeometry(0.95, 0.545, 0.026).translate(-0.44, 0.692, -0.308));
  brassAged.push(
    new THREE.BoxGeometry(0.98, 0.030, 0.040).translate(-0.44, ROOF_Y - 0.014, -0.308),
    new THREE.BoxGeometry(0.98, 0.026, 0.040).translate(-0.44, 0.432, -0.308),
  );
  // Dark interior floor bed
  castIronDark.push(new THREE.BoxGeometry(0.91, 0.014, 0.59).translate(-0.44, 0.425, 0.0));

  // Watertight solid C-arc dark-brass rear drum cradle shroud behind & beneath the two split-flap drums (solid from FRONT & TOP!)
  for (const dx of [TENS_DRUM_X, ONES_DRUM_X]) {
    brassDark.push(
      buildDrumCradleShroudGeometry(
        0.214,
        0.228,
        FLAP_W + 0.028,
        Math.PI * 0.62,
        Math.PI * 1.58,
        28,
      ).translate(dx, DRUM_AXLE_Y, DRUM_AXLE_Z),
    );
    // Thin subtle recessed dark card-stack shadow lips just behind front card top/bottom edges
    castIronDark.push(
      new THREE.BoxGeometry(FLAP_W - 0.004, 0.010, 0.024).translate(
        dx,
        DRUM_AXLE_Y + FLAP_HALF_H + 0.004,
        DRUM_AXLE_Z + FLAP_FACE_Z - 0.016,
      ),
      new THREE.BoxGeometry(FLAP_W - 0.004, 0.010, 0.024).translate(
        dx,
        DRUM_AXLE_Y - FLAP_HALF_H - 0.004,
        DRUM_AXLE_Z + FLAP_FACE_Z - 0.016,
      ),
    );
  }

  // Horizontal precision turned steel cross-shafts & tie-rods
  steelAxle.push(
    new THREE.CylinderGeometry(0.021, 0.021, 0.95, 18)
      .rotateZ(HALF_PI)
      .translate(-0.44, DRUM_AXLE_Y, DRUM_AXLE_Z),
    new THREE.CylinderGeometry(0.014, 0.014, 0.94, 14)
      .rotateZ(HALF_PI)
      .translate(-0.44, UPPER_PINION_Y, UPPER_PINION_Z),
    new THREE.CylinderGeometry(0.014, 0.014, 0.94, 14)
      .rotateZ(HALF_PI)
      .translate(-0.44, LOWER_RATCHET_Y, LOWER_RATCHET_Z),
    new THREE.CylinderGeometry(0.015, 0.015, 0.95, 16)
      .rotateZ(HALF_PI)
      .translate(-0.44, 0.942, 0.246),
    new THREE.CylinderGeometry(0.013, 0.013, 0.95, 14)
      .rotateZ(HALF_PI)
      .translate(-0.44, 0.942, -0.242),
  );

  // Sculpted Front Top Brass Bar with Iconic V4.2 Central Architectural Arch Crest!
  brassAged.push(buildLeftTopArchCrest(CENTER_GEAR_X, 0.954, 0.262, 0.478, 0.022, 0.026, 0.034));
  brassBright.push(
    buildLeftTopArchCrest(CENTER_GEAR_X, 0.974, 0.263, 0.482, 0.006, 0.024, 0.038),
    // Central decorative crest medallion rivet
    new THREE.SphereGeometry(0.0085, 10, 7).translate(CENTER_GEAR_X, 0.976, 0.282),
  );
  // Top rounded bearing knuckle bosses at left & right front top corners (V4.2 FRONT)
  for (const kx of [-0.902, 0.020]) {
    brassAged.push(
      new THREE.CylinderGeometry(0.026, 0.026, 0.044, 18)
        .rotateZ(HALF_PI)
        .translate(kx, 0.946, 0.258),
    );
    brassBright.push(
      new THREE.TorusGeometry(0.023, 0.0045, 8, 20)
        .rotateY(HALF_PI)
        .translate(kx + (kx < 0 ? -0.022 : 0.022), 0.946, 0.258),
    );
  }

  // Double-stepped riveted brass front vertical side stiles + lower front brass sill
  brassAged.push(
    new THREE.BoxGeometry(0.030, 0.542, 0.040).translate(-0.892, 0.694, 0.286),
    new THREE.BoxGeometry(0.030, 0.542, 0.040).translate(0.018, 0.694, 0.286),
    new THREE.BoxGeometry(0.94, 0.024, 0.038).translate(-0.44, 0.438, 0.270),
  );
  brassBright.push(
    new THREE.BoxGeometry(0.010, 0.525, 0.044).translate(-0.880, 0.694, 0.287),
    new THREE.BoxGeometry(0.010, 0.525, 0.044).translate(0.006, 0.694, 0.287),
    new THREE.BoxGeometry(0.94, 0.007, 0.042).translate(-0.44, 0.449, 0.272),
  );
  for (const sx of [-0.892, 0.018]) {
    for (const ry of [0.465, 0.695, 0.915]) {
      brassBright.push(new THREE.SphereGeometry(0.0068, 8, 6).translate(sx, ry, 0.308));
    }
  }

  // Detailed Bolted Pillow-Block Bearings (Left wall, Center stanchion, Right wall + Rear upper brackets visible from TOP!)
  brassAged.push(
    // Center stanchion pillar + pillow-block saddle
    new THREE.BoxGeometry(0.038, 0.276, 0.064).translate(CENTER_GEAR_X, 0.558, DRUM_AXLE_Z),
    new THREE.BoxGeometry(0.044, 0.022, 0.118).translate(CENTER_GEAR_X, 0.438, DRUM_AXLE_Z),
    new THREE.CylinderGeometry(0.048, 0.048, 0.044, 20)
      .rotateZ(HALF_PI)
      .translate(CENTER_GEAR_X, DRUM_AXLE_Y, DRUM_AXLE_Z),
    // Upper rear pillow-block hangers (prominent in TOP view!)
    new THREE.BoxGeometry(0.036, 0.056, 0.165).translate(-0.59, UPPER_PINION_Y, -0.175),
    new THREE.BoxGeometry(0.036, 0.056, 0.165).translate(-0.46, UPPER_PINION_Y, -0.175),
  );
  brassBright.push(
    new THREE.CylinderGeometry(0.032, 0.032, 0.050, 18)
      .rotateZ(HALF_PI)
      .translate(CENTER_GEAR_X, DRUM_AXLE_Y, DRUM_AXLE_Z),
    // Pillow-block hex bolts
    new THREE.CylinderGeometry(0.0055, 0.0055, 0.016, 6).translate(CENTER_GEAR_X, 0.452, DRUM_AXLE_Z + 0.044),
    new THREE.CylinderGeometry(0.0055, 0.0055, 0.016, 6).translate(CENTER_GEAR_X, 0.452, DRUM_AXLE_Z - 0.044),
    new THREE.CylinderGeometry(0.024, 0.024, 0.044, 16)
      .rotateZ(HALF_PI)
      .translate(-0.59, UPPER_PINION_Y, UPPER_PINION_Z),
    new THREE.CylinderGeometry(0.024, 0.024, 0.044, 16)
      .rotateZ(HALF_PI)
      .translate(-0.46, UPPER_PINION_Y, UPPER_PINION_Z),
  );
  // Inner wall main axle pillow-block bosses
  for (const bx of [-0.885, 0.012]) {
    brassAged.push(
      new THREE.CylinderGeometry(0.048, 0.052, 0.022, 20)
        .rotateZ(HALF_PI)
        .translate(bx, DRUM_AXLE_Y, DRUM_AXLE_Z),
      new THREE.CylinderGeometry(0.028, 0.032, 0.020, 16)
        .rotateZ(HALF_PI)
        .translate(bx, UPPER_PINION_Y, UPPER_PINION_Z),
      new THREE.CylinderGeometry(0.028, 0.032, 0.020, 16)
        .rotateZ(HALF_PI)
        .translate(bx, LOWER_RATCHET_Y, LOWER_RATCHET_Z),
    );
  }

  // Precision 3D Brass Split-Flap Side Hinge Clips gripping each card drum's horizontal center seam
  for (const dx of [TENS_DRUM_X, ONES_DRUM_X]) {
    for (const side of [-1, 1]) {
      const hx = dx + side * (FLAP_W * 0.5 + 0.006);
      const hz = DRUM_AXLE_Z + FLAP_FACE_Z;
      brassAged.push(new THREE.BoxGeometry(0.018, 0.030, 0.028).translate(hx, DRUM_AXLE_Y, hz));
      brassBright.push(
        new THREE.CylinderGeometry(0.007, 0.007, 0.024, 12)
          .rotateZ(HALF_PI)
          .translate(hx, DRUM_AXLE_Y, hz + 0.005),
      );
    }
  }

  // =========================================================================
  // 5. RIGHT UPPER MODULE — HALF-ENCLOSED ROUNDED-RECTANGLE NIXIE CASING (FLAT TOP & FLAT FRONT!)
  // =========================================================================
  // Rear solid rounded-rectangle brushed-brass housing body (stops at z = -0.020 so concave alcoves carve real 3D depth!)
  brassAged.push(
    buildRoundedRectSideBlock(0.568, 0.758, 0.418, ROOF_Y, -0.320, -0.020, 0.052, 0.006, 0.005, 0.005),
  );
  // Top flat-topped forward housing cornice shell connecting rear body seamlessly to the front arch frame
  brassAged.push(
    buildRoundedRectSideBlock(0.568, 0.758, 0.932, ROOF_Y, -0.030, 0.088, 0.044, 0.004, 0.004, 0.004),
  );
  // Left & Right side cheek walls enclosing the concave alcove chamber (strictly behind the front half of the tubes!)
  brassAged.push(
    buildRoundedRectSideBlock(0.214, 0.048, 0.418, 0.946, -0.030, 0.088, 0.012, 0.004, 0.003, 0.003),
    buildRoundedRectSideBlock(0.922, 0.052, 0.418, 0.946, -0.030, 0.088, 0.012, 0.004, 0.003, 0.003),
  );
  // Continuous Front Chamfered Rounded-Rectangle Brass Surround Arch (V4.2 FRONT!)
  brassAged.push(buildNixieFrontArchFrame(0.192, 0.946, 0.418, ROOF_Y, 0.100, 0.024, 0.046, 0.058));
  brassBright.push(
    buildNixieFrontArchFrame(0.196, 0.942, 0.422, ROOF_Y - 0.004, 0.104, 0.006, 0.014, 0.054),
  );
  // Corner rivets on the front Nixie surround arch
  for (const [rx, ry] of [
    [0.216, 0.954],
    [0.916, 0.944],
    [0.216, 0.442],
    [0.922, 0.442],
  ] as const) {
    brassBright.push(new THREE.SphereGeometry(0.0078, 8, 6).translate(rx, ry, 0.108));
  }

  // 3 Individual Recessed Concave Curved Dark-Iron Rear Alcoves behind Tubes 0, 1, 2!
  // Watertight tuck into side cheeks & vertical divider mullions, catching warm neon specular bounce!
  castIronDark.push(
    buildConcaveAlcoveBack(0.360, 0.124, 0.422, 0.932, -0.024, -0.008, 0.086, 16),
    buildConcaveAlcoveBack(NIXIE_SLASH_X, 0.074, 0.422, 0.932, -0.024, 0.012, 0.086, 12),
    buildConcaveAlcoveBack(0.770, 0.128, 0.422, 0.932, -0.024, -0.008, 0.086, 16),
  );
  // Narrow vertical chamfered brass/cast-iron alcove divider mullions between the 3 curved bays
  for (const mx of [0.486, 0.644]) {
    castIron.push(new THREE.BoxGeometry(0.024, 0.512, 0.114).translate(mx, 0.677, 0.032));
    brassDark.push(new THREE.BoxGeometry(0.014, 0.506, 0.016).translate(mx, 0.677, 0.090));
    brassBright.push(new THREE.BoxGeometry(0.005, 0.496, 0.008).translate(mx, 0.677, 0.098));
  }

  // Right Side Recessed Cast-Iron Panel + 6 Crisp Angled Louver Slats (V4.2 RIGHT SIDE!)
  brassDark.push(
    buildRoundedRectSideBlock(0.948, 0.008, 0.446, ROOF_Y - 0.028, -0.288, 0.052, 0.038, 0.004, 0.002, 0.002),
  );
  castIron.push(
    buildRoundedRectSideBlock(0.952, 0.008, 0.456, ROOF_Y - 0.038, -0.278, 0.042, 0.032, 0.004, 0.002, 0.002),
  );
  for (let i = 0; i < 6; i++) {
    const ly = 0.502 + i * 0.055;
    castIronDark.push(new THREE.BoxGeometry(0.014, 0.012, 0.244).translate(0.956, ly - 0.005, -0.118));
    castIron.push(
      new THREE.BoxGeometry(0.016, 0.016, 0.250)
        .rotateZ(-0.34)
        .translate(0.960, ly + 0.003, -0.118),
    );
    brassDark.push(new THREE.BoxGeometry(0.012, 0.004, 0.250).translate(0.962, ly + 0.009, -0.118));
  }
  for (const [ry, rz] of [
    [0.442, -0.294],
    [0.442, 0.058],
    [ROOF_Y - 0.030, -0.282],
    [ROOF_Y - 0.030, 0.052],
  ] as const) {
    brassBright.push(new THREE.SphereGeometry(0.008, 8, 6).translate(0.952, ry, rz));
  }

  // Top Recessed Cooling Grille with 7 Crisp Angled Louver Ribs (V4.2 TOP!)
  brassDark.push(
    buildBeveledPlanSlab(0.568, ROOF_Y - 0.002, -0.116, 0.658, 0.008, 0.308, 0.022, 0.002, 0.002),
  );
  castIronDark.push(new THREE.BoxGeometry(0.626, 0.012, 0.278).translate(0.568, ROOF_Y + 0.002, -0.116));
  for (let i = 0; i < 7; i++) {
    const lz = -0.228 + i * 0.037;
    castIron.push(
      new THREE.BoxGeometry(0.592, 0.014, 0.018)
        .rotateX(0.32)
        .translate(0.568, ROOF_Y + 0.009, lz),
    );
  }
  brassBright.push(
    new THREE.BoxGeometry(0.664, 0.008, 0.014).translate(0.568, ROOF_Y + 0.007, -0.270),
    new THREE.BoxGeometry(0.664, 0.008, 0.014).translate(0.568, ROOF_Y + 0.007, 0.038),
    new THREE.BoxGeometry(0.014, 0.008, 0.312).translate(0.240, ROOF_Y + 0.007, -0.116),
    new THREE.BoxGeometry(0.014, 0.008, 0.312).translate(0.896, ROOF_Y + 0.007, -0.116),
  );
  for (const [rx, rz] of [
    [0.248, -0.262],
    [0.888, -0.262],
    [0.248, 0.030],
    [0.888, 0.030],
  ] as const) {
    brassBright.push(new THREE.SphereGeometry(0.0075, 8, 6).translate(rx, ROOF_Y + 0.011, rz));
  }

  // Detailed Multi-Ring Knurled & Fluted Brass Nixie Sockets + Ceramic Wafers + Lead Pins + Mica Insulators
  buildNixieSocketParts(
    NIXIE_WAVE_X,
    NIXIE_Z,
    1.0,
    brassAged,
    brassBright,
    brassDark,
    castIronDark,
    steelAxle,
    ceramic,
    mica,
  );
  buildNixieSocketParts(
    NIXIE_SLASH_X,
    NIXIE_Z,
    0.62,
    brassAged,
    brassBright,
    brassDark,
    castIronDark,
    steelAxle,
    ceramic,
    mica,
  );
  buildNixieSocketParts(
    NIXIE_TOTAL_X,
    NIXIE_Z,
    1.0,
    brassAged,
    brassBright,
    brassDark,
    castIronDark,
    steelAxle,
    ceramic,
    mica,
  );

  // =========================================================================
  // 6. ROTATING INTERNAL MECHANICAL GEARS, DENSE 24-BLADE DRUM STACKS & CATCH PAWLS
  // =========================================================================
  const mainGear = buildSpurGearGeometry(0.132, 0.023, 18, 6);
  const upperPinion = buildSpurGearGeometry(0.072, 0.021, 10, 4);
  const lowerRatchet = buildSpurGearGeometry(0.082, 0.021, 14, 5);
  const centerGear = buildSpurGearGeometry(0.096, 0.023, 14, 5);
  const { blades: drumBlades, bladeEdges: drumBladeEdges, hubBrass: drumHubBrass } =
    buildDrumStackGeometries();

  const catchPawl = mergeParts([
    new THREE.CylinderGeometry(0.023, 0.023, 0.048, 16).rotateZ(HALF_PI),
    new THREE.TorusGeometry(0.022, 0.004, 8, 16).rotateY(HALF_PI).translate(-0.022, 0, 0),
    new THREE.TorusGeometry(0.022, 0.004, 8, 16).rotateY(HALF_PI).translate(0.022, 0, 0),
    new THREE.BoxGeometry(0.032, 0.064, 0.017).translate(0, -0.028, 0.008),
    new THREE.BoxGeometry(0.040, 0.015, 0.024).translate(0, -0.056, 0.002),
  ]);

  // =========================================================================
  // 7. BLOWN BOROSILICATE GLASS BULBS, HEX ANODE CAGES & BURROUGHS IN-18 CATHODES
  // =========================================================================
  const glassBulbMain = lathe(
    [
      [0.088, 0.494],
      [0.092, 0.514],
      [0.092, 0.836],
      [0.088, 0.858],
      [0.076, 0.878],
      [0.054, 0.894],
      [0.026, 0.903],
      [0.013, 0.908],
      [0.0095, 0.922],
      [0.0055, 0.930],
      [0.0, 0.933],
    ],
    36,
  );
  const glassBulbSlash = lathe(
    [
      [0.049, 0.488],
      [0.052, 0.508],
      [0.052, 0.812],
      [0.049, 0.832],
      [0.040, 0.848],
      [0.022, 0.860],
      [0.010, 0.866],
      [0.007, 0.878],
      [0.004, 0.885],
      [0.0, 0.888],
    ],
    28,
  );

  // Subtle internal metallic hexagonal honeycomb anode mesh cages inside each glass envelope
  const anodeCageMain = new THREE.CylinderGeometry(0.080, 0.080, 0.304, 28, 1, true).translate(
    0,
    NIXIE_DIGIT_Y,
    0,
  );
  const anodeCageSlash = new THREE.CylinderGeometry(0.043, 0.043, 0.280, 22, 1, true).translate(
    0,
    NIXIE_DIGIT_Y - 0.010,
    0,
  );

  const crackShellMain = new THREE.CylinderGeometry(0.094, 0.094, 0.34, 24, 1, true).translate(
    0,
    NIXIE_DIGIT_Y,
    0,
  );

  // Museum-grade Burroughs B-5092 / IN-18 digits (0..9) on authentic physical IN-18 Z-depth planes!
  const digits = BURROUGHS_DIGIT_STROKES.map((strokes, idx) => {
    const zPlane = IN18_CATHODE_Z[idx] ?? 0;
    return buildNixieWireGeometry(
      strokes,
      NIXIE_SCALE_X,
      NIXIE_SCALE_Y,
      zPlane,
      NIXIE_WIRE_RADIUS,
      10,
      20,
      true,
    );
  });

  const slashWire = buildNixieWireGeometry(
    BURROUGHS_SLASH_STROKES,
    0.048,
    0.126,
    0.008,
    NIXIE_SLASH_RADIUS,
    10,
    14,
    true,
  );

  // 5-plane unlit stacked cathode silhouettes (0, 2, 5, 6, 8) at distinct physical Z depths for authentic Nixie parallax!
  const ghostParts: THREE.BufferGeometry[] = [];
  for (const [dIdx, zOff] of [
    [0, -0.025],
    [6, -0.016],
    [2, -0.007],
    [5, 0.009],
    [8, 0.019],
  ] as const) {
    ghostParts.push(
      buildNixieWireGeometry(
        BURROUGHS_DIGIT_STROKES[dIdx],
        NIXIE_SCALE_X * 0.96,
        NIXIE_SCALE_Y * 0.96,
        zOff,
        NIXIE_GHOST_RADIUS,
        6,
        12,
        false,
      ),
    );
  }
  const ghostStackWire = mergeParts(ghostParts);

  return {
    mahogany: mergeParts(mahogany),
    mahoganyDark: mergeParts(mahoganyDark),
    brassAged: mergeParts(brassAged),
    brassBright: mergeParts(brassBright),
    brassDark: mergeParts(brassDark),
    castIron: mergeParts(castIron),
    castIronDark: mergeParts(castIronDark),
    steelAxle: mergeParts(steelAxle),
    ceramic: mergeParts(ceramic),
    mica: mergeParts(mica),
    mainGear,
    upperPinion,
    lowerRatchet,
    centerGear,
    drumBlades,
    drumBladeEdges,
    drumHubBrass,
    catchPawl,
    glassBulbMain,
    glassBulbSlash,
    anodeCageMain,
    anodeCageSlash,
    crackShellMain,
    ghostStackWire,
    slashWire,
    digits,
  };
}

// =========================================================================
// PROCEDURAL PBR CANVAS TEXTURES (Brushed Brass, Hammered Iron, Mahogany, Hex Mesh, Plaques, Cards)
// =========================================================================

function createMahoganyTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const W = 512;
  const H = 256;
  const cColor = document.createElement('canvas');
  cColor.width = W;
  cColor.height = H;
  const ctx = cColor.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = W;
  cBump.height = H;
  const bctx = cBump.getContext('2d');

  const rng = mulberry32(4109);
  if (ctx && bctx) {
    ctx.fillStyle = '#5c2d19';
    ctx.fillRect(0, 0, W, H);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, W, H);

    for (let y = 0; y < H; y++) {
      const wave =
        Math.sin(y * 0.095) * 0.45 +
        Math.sin(y * 0.31 + 0.8) * 0.32 +
        Math.cos(y * 0.74) * 0.23;
      const shade = Math.round(wave * 20);
      ctx.fillStyle = `rgb(${88 + shade}, ${44 + Math.round(shade * 0.52)}, ${24 + Math.round(shade * 0.32)})`;
      ctx.fillRect(0, y, W, 1);

      const bv = Math.max(40, Math.min(220, 128 + Math.round(wave * 26)));
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(0, y, W, 1);
    }

    // Flowing dark cathedral grain streaks & wood pores
    for (let i = 0; i < 48; i++) {
      const y0 = rng() * H;
      const amp = 4 + rng() * 9;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(130, 68, 34, 0.22)' : 'rgba(22, 8, 3, 0.26)';
      ctx.lineWidth = 0.8 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(W * 0.33, y0 + amp, W * 0.66, y0 - amp, W, y0);
      ctx.stroke();

      bctx.strokeStyle = 'rgba(72,72,72,0.30)';
      bctx.lineWidth = 1.0;
      bctx.beginPath();
      bctx.moveTo(0, y0);
      bctx.bezierCurveTo(W * 0.33, y0 + amp, W * 0.66, y0 - amp, W, y0);
      bctx.stroke();
    }
    // Fine open-pore wood flecks
    for (let i = 0; i < 650; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const len = 3 + rng() * 10;
      ctx.fillStyle = 'rgba(24, 9, 4, 0.22)';
      ctx.fillRect(x, y, len, 1);
      bctx.fillStyle = 'rgba(55,55,55,0.42)';
      bctx.fillRect(x, y, len, 1);
    }
  }

  const map = new THREE.CanvasTexture(cColor);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/** Procedural tileable brushed antique-brass PBR texture suite (albedo + roughness + bump) */
function createBrushedBrassTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 256;
  const cAlb = document.createElement('canvas');
  cAlb.width = S;
  cAlb.height = S;
  const actx = cAlb.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = S;
  cRough.height = S;
  const rctx = cRough.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S;
  cBump.height = S;
  const bctx = cBump.getContext('2d');

  const rng = mulberry32(9917);
  if (actx && rctx && bctx) {
    // Neutral bright warm base so brassAged / brassBright / brassDark tint cleanly via material.color
    actx.fillStyle = '#ebe0c8';
    actx.fillRect(0, 0, S, S);
    rctx.fillStyle = '#c8c8c8';
    rctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, S, S);

    // Subtle organic oil-rubbed antique patina clouds (tile-friendly)
    for (let i = 0; i < 42; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 18 + rng() * 44;
      const dark = rng() > 0.45;
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          const g = actx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, r);
          g.addColorStop(0, dark ? 'rgba(92, 68, 36, 0.12)' : 'rgba(255, 248, 224, 0.10)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          actx.fillStyle = g;
          actx.fillRect(0, 0, S, S);

          const rg = rctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, r);
          rg.addColorStop(0, dark ? 'rgba(235, 235, 235, 0.18)' : 'rgba(150, 150, 150, 0.14)');
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          rctx.fillStyle = rg;
          rctx.fillRect(0, 0, S, S);
        }
      }
    }

    // Crisp horizontal machined brushed-brass hairline streaks
    for (let i = 0; i < 950; i++) {
      const y = rng() * S;
      const x = rng() * S;
      const w = 24 + rng() * 110;
      const bright = rng() > 0.48;
      actx.fillStyle = bright ? 'rgba(255, 250, 232, 0.085)' : 'rgba(64, 46, 22, 0.075)';
      actx.fillRect(x, y, w, 1);
      if (x + w > S) actx.fillRect(x - S, y, w, 1);

      rctx.fillStyle = bright ? 'rgba(135, 135, 135, 0.16)' : 'rgba(240, 240, 240, 0.14)';
      rctx.fillRect(x, y, w, 1);
      if (x + w > S) rctx.fillRect(x - S, y, w, 1);

      bctx.fillStyle = bright ? 'rgba(176, 176, 176, 0.22)' : 'rgba(84, 84, 84, 0.22)';
      bctx.fillRect(x, y, w, 1);
      if (x + w > S) bctx.fillRect(x - S, y, w, 1);
    }

    // Microscopic workshop wear specks
    for (let i = 0; i < 240; i++) {
      const x = rng() * S;
      const y = rng() * S;
      actx.fillStyle = 'rgba(42, 28, 12, 0.10)';
      actx.fillRect(x, y, 1.5, 1.5);
      bctx.fillStyle = 'rgba(56, 56, 56, 0.26)';
      bctx.fillRect(x, y, 1.5, 1.5);
    }
  }

  const setup = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  return {
    map: setup(cAlb, true),
    roughnessMap: setup(cRough, false),
    bumpMap: setup(cBump, false),
  };
}

/** Procedural tileable hammered dark sand-cast iron PBR texture suite (albedo + roughness + bump) */
function createHammeredCastIronTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 256;
  const cAlb = document.createElement('canvas');
  cAlb.width = S;
  cAlb.height = S;
  const actx = cAlb.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = S;
  cRough.height = S;
  const rctx = cRough.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S;
  cBump.height = S;
  const bctx = cBump.getContext('2d');

  const rng = mulberry32(7331);
  if (actx && rctx && bctx) {
    // Deep subtle oxidized slate-iron neutral base
    actx.fillStyle = '#c2c8c6';
    actx.fillRect(0, 0, S, S);
    rctx.fillStyle = '#d2d2d2';
    rctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, S, S);

    // Hammered cast-iron dimples (tileable)
    for (let i = 0; i < 240; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 4 + rng() * 11;
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          const cx = x + ox;
          const cy = y + oy;
          if (cx < -r || cx > S + r || cy < -r || cy > S + r) continue;

          const bg = bctx.createRadialGradient(cx, cy, 0.5, cx, cy, r);
          bg.addColorStop(0, 'rgba(38, 38, 38, 0.42)');
          bg.addColorStop(0.7, 'rgba(130, 130, 130, 0.10)');
          bg.addColorStop(1, 'rgba(205, 205, 205, 0.24)');
          bctx.fillStyle = bg;
          bctx.beginPath();
          bctx.arc(cx, cy, r, 0, Math.PI * 2);
          bctx.fill();

          const ag = actx.createRadialGradient(cx, cy, 0.5, cx, cy, r);
          ag.addColorStop(0, 'rgba(55, 62, 60, 0.16)');
          ag.addColorStop(1, 'rgba(225, 232, 228, 0.09)');
          actx.fillStyle = ag;
          actx.beginPath();
          actx.arc(cx, cy, r, 0, Math.PI * 2);
          actx.fill();

          const rg = rctx.createRadialGradient(cx, cy, 0.5, cx, cy, r);
          rg.addColorStop(0, 'rgba(240, 240, 240, 0.18)');
          rg.addColorStop(1, 'rgba(155, 155, 155, 0.12)');
          rctx.fillStyle = rg;
          rctx.beginPath();
          rctx.arc(cx, cy, r, 0, Math.PI * 2);
          rctx.fill();
        }
      }
    }

    // Fine sand-cast micro-pebble grain
    for (let i = 0; i < 2400; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const bright = rng() > 0.5;
      actx.fillStyle = bright ? 'rgba(235, 240, 236, 0.08)' : 'rgba(20, 24, 24, 0.12)';
      actx.fillRect(x, y, 1.5, 1.5);
      bctx.fillStyle = bright ? 'rgba(195, 195, 195, 0.25)' : 'rgba(65, 65, 65, 0.28)';
      bctx.fillRect(x, y, 1.5, 1.5);
    }
  }

  const setup = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  return {
    map: setup(cAlb, true),
    roughnessMap: setup(cRough, false),
    bumpMap: setup(cBump, false),
  };
}

/** Procedural fine metallic hexagonal honeycomb wire-mesh alpha texture for inside Nixie glass bulbs */
function createAnodeHexMeshTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, W, H);
    // Tileable hexagonal honeycomb grid
    const cols = 8;
    const dx = W / cols; // 32
    const r = dx / Math.sqrt(3); // ~18.475
    const rowH = r * 1.5; // ~27.71
    const rows = Math.ceil(H / rowH) + 2;

    ctx.strokeStyle = 'rgba(232, 194, 148, 0.92)';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';

    const drawHex = (cx: number, cy: number, rad: number) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    };

    for (let row = -1; row < rows; row++) {
      const cy = row * rowH;
      const xOffset = (row & 1) === 0 ? 0 : dx * 0.5;
      for (let col = -1; col <= cols + 1; col++) {
        const cx = col * dx + xOffset;
        drawHex(cx, cy, r);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 4.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const half = size * 0.5;
    for (let py = 0; py < size; py++) {
      const ny = (py + 0.5) / half - 1;
      for (let px = 0; px < size; px++) {
        const nx = (px + 0.5) / half - 1;
        const d = Math.pow(Math.pow(Math.abs(nx), 2.5) + Math.pow(Math.abs(ny), 2.5), 1 / 2.5);
        const idx = (py * size + px) * 4;
        const alpha =
          d < 1
            ? Math.min(1, Math.exp(-2.3 * d * d) * Math.min(1, (1 - d) / 0.42) * 0.88)
            : 0;
        img.data[idx] = 8;
        img.data[idx + 1] = 5;
        img.data[idx + 2] = 3;
        img.data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFasciaCastIronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(1423);
  if (ctx) {
    // Deep antique dark slate-greenish cast iron matching V4.2 FRONT lower fascia
    const grad = ctx.createLinearGradient(0, 0, 0, 96);
    grad.addColorStop(0, '#2a302d');
    grad.addColorStop(0.5, '#1d2220');
    grad.addColorStop(1, '#141817');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 96);
    for (let i = 0; i < 620; i++) {
      const x = rng() * 512;
      const y = rng() * 96;
      const r = 1 + rng() * 2.5;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(220,235,226,0.035)' : 'rgba(0,0,0,0.11)';
      ctx.fillRect(x, y, r, r);
    }
    // Recessed inset antique brass hairline border
    ctx.strokeStyle = 'rgba(148, 114, 62, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(8, 8, 496, 80);
    ctx.strokeStyle = 'rgba(10, 12, 11, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(12, 12, 488, 72);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Ornate notched Victorian engraved antique-brass plaque texture with exact 1:1 physical aspect ratio */
function createBrassPlaqueTexture(
  label: string,
  widthPx: number,
  heightPx: number,
  fontSize: number,
  earPx = 38,
  rivetInsetPx = 64,
): THREE.CanvasTexture {
  const W = widthPx;
  const H = heightPx;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, W, H);
    const pad = 3;
    const ear = earPx;
    const notch = Math.round(H * 0.205);

    const traceNotched = (inset: number) => {
      const x0 = pad + inset;
      const x1 = W - pad - inset;
      const y0 = pad + inset;
      const y1 = H - pad - inset;
      const e = Math.max(14, ear - inset * 0.55);
      const n = Math.max(9, notch - inset * 0.45);
      ctx.beginPath();
      ctx.moveTo(x0 + e, y0);
      ctx.lineTo(x1 - e, y0);
      ctx.quadraticCurveTo(x1 - e * 0.45, y0 + n * 0.65, x1, y0 + n);
      ctx.lineTo(x1, y1 - n);
      ctx.quadraticCurveTo(x1 - e * 0.45, y1 - n * 0.65, x1 - e, y1);
      ctx.lineTo(x0 + e, y1);
      ctx.quadraticCurveTo(x0 + e * 0.45, y1 - n * 0.65, x0, y1 - n);
      ctx.lineTo(x0, y0 + n);
      ctx.quadraticCurveTo(x0 + e * 0.45, y0 + n * 0.65, x0 + e, y0);
      ctx.closePath();
    };

    ctx.save();
    traceNotched(0);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#f0d79c');
    grad.addColorStop(0.28, '#d7b065');
    grad.addColorStop(0.72, '#b48a42');
    grad.addColorStop(1, '#8c6528');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Fine brushed antique brass grain
    for (let y = 0; y < H; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255,246,214,0.08)' : 'rgba(32,18,6,0.055)';
      ctx.fillRect(0, y, W, 1);
    }

    // Outer beveled edge highlight + double engraved Victorian inner border
    traceNotched(2);
    ctx.strokeStyle = 'rgba(255, 245, 210, 0.58)';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    traceNotched(7);
    ctx.strokeStyle = '#33200c';
    ctx.lineWidth = 3.0;
    ctx.stroke();

    traceNotched(12);
    ctx.strokeStyle = 'rgba(255, 240, 198, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Subtle rivet rosette rings dead-centered beneath the 3D domed brass mounting rivets
    for (const rx of [rivetInsetPx, W - rivetInsetPx]) {
      ctx.beginPath();
      ctx.arc(rx, H * 0.5, 11, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(42, 24, 10, 0.48)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    // Crisp razor-sharp zero-stretched engraved serif lettering with subtle beveled lower highlight
    ctx.font = `700 ${fontSize}px Baskerville, "Palatino Linotype", Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 238, 194, 0.52)';
    ctx.fillText(label, W * 0.5, H * 0.5 + 2.5);
    ctx.fillStyle = '#201307';
    ctx.fillText(label, W * 0.5, H * 0.5 + 0.5);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Pre-rendered fine woven linen warp/weft grain overlay shared across all 30 oil-painted split-flap cards */
function createFlapLinenWeaveCanvas(W: number, H: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(8421);
  if (ctx) {
    ctx.clearRect(0, 0, W, H);
    // Fine horizontal warp threads
    for (let y = 0; y < H; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255, 240, 212, 0.042)' : 'rgba(0, 0, 0, 0.068)';
      ctx.fillRect(0, y, W, 1);
    }
    // Fine vertical weft threads
    for (let x = 0; x < W; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? 'rgba(255, 240, 212, 0.036)' : 'rgba(0, 0, 0, 0.056)';
      ctx.fillRect(x, 0, 1, H);
    }
    // Organic linen slubs & subtle aged oil-canvas tooth
    for (let i = 0; i < 420; i++) {
      const gx = rng() * W;
      const gy = rng() * H;
      const horiz = i % 2 === 0;
      ctx.fillStyle = rng() > 0.48 ? 'rgba(255, 238, 206, 0.038)' : 'rgba(0, 0, 0, 0.065)';
      ctx.fillRect(gx, gy, horiz ? 4 + rng() * 8 : 1.5, horiz ? 1.5 : 4 + rng() * 8);
    }
  }
  return canvas;
}

/**
 * Shared Old-Master oil-impasto bumpMap & roughnessMap (356x256 half-card aspect) wired onto all
 * split-flap MeshStandardMaterials so layered brushstrokes catch real warm studio specular glints!
 */
function createFlapOilImpastoMaps(): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 356;
  const H = 256;
  const cBump = document.createElement('canvas');
  cBump.width = W;
  cBump.height = H;
  const bctx = cBump.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = W;
  cRough.height = H;
  const rctx = cRough.getContext('2d');

  const rng = mulberry32(6151);
  if (bctx && rctx) {
    // Neutral mid-height linen base & satin hand-varnished oil roughness base
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, W, H);
    rctx.fillStyle = '#a8a8a8';
    rctx.fillRect(0, 0, W, H);

    // 1. Subtle woven linen canvas warp-weft tooth
    for (let y = 0; y < H; y += 3) {
      bctx.fillStyle = y % 6 === 0 ? 'rgba(154,154,154,0.34)' : 'rgba(98,98,98,0.34)';
      bctx.fillRect(0, y, W, 1);
      rctx.fillStyle = y % 6 === 0 ? 'rgba(148,148,148,0.22)' : 'rgba(196,196,196,0.22)';
      rctx.fillRect(0, y, W, 1);
    }
    for (let x = 0; x < W; x += 3) {
      bctx.fillStyle = x % 6 === 0 ? 'rgba(148,148,148,0.28)' : 'rgba(104,104,104,0.28)';
      bctx.fillRect(x, 0, 1, H);
    }

    // 2. Feathered sweeping directional oil-paint brush impasto bands & fine parallel bristle rakes
    for (let i = 0; i < 48; i++) {
      const cx = rng() * W;
      const cy = rng() * H;
      const len = 84 + rng() * 145;
      const width = 14 + rng() * 26;
      const angle = (rng() - 0.5) * 0.52 - 0.14;
      const raised = rng() > 0.38;

      bctx.save();
      bctx.translate(cx, cy);
      bctx.rotate(angle);
      const bGrad = bctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      const bRgb = raised ? '194,194,194' : '74,74,74';
      bGrad.addColorStop(0, `rgba(${bRgb},0)`);
      bGrad.addColorStop(0.24, `rgba(${bRgb},0.16)`);
      bGrad.addColorStop(0.76, `rgba(${bRgb},0.16)`);
      bGrad.addColorStop(1, `rgba(${bRgb},0)`);
      bctx.fillStyle = bGrad;
      bctx.fillRect(-len * 0.5, -width * 0.5, len, width);

      // Tapered fine parallel bristle-hair grooves along the sweep
      const bristles = 6 + Math.floor(rng() * 5);
      bctx.lineCap = 'round';
      for (let b = 0; b < bristles; b++) {
        const by = -width * 0.44 + (b / Math.max(1, bristles - 1)) * width * 0.88;
        const insetL = rng() * len * 0.14;
        const insetR = rng() * len * 0.14;
        const hRgb = b % 2 === 0 ? '220,220,220' : '58,58,58';
        const hGrad = bctx.createLinearGradient(-len * 0.5 + insetL, by, len * 0.5 - insetR, by);
        hGrad.addColorStop(0, `rgba(${hRgb},0)`);
        hGrad.addColorStop(0.22, `rgba(${hRgb},0.22)`);
        hGrad.addColorStop(0.78, `rgba(${hRgb},0.22)`);
        hGrad.addColorStop(1, `rgba(${hRgb},0)`);
        bctx.strokeStyle = hGrad;
        bctx.lineWidth = 1.0 + rng() * 0.8;
        bctx.beginPath();
        bctx.moveTo(-len * 0.5 + insetL, by);
        bctx.quadraticCurveTo(0, by + (rng() - 0.5) * 3.5, len * 0.5 - insetR, by);
        bctx.stroke();
      }
      bctx.restore();

      // Matching feathered oil-varnish sheen modulation
      rctx.save();
      rctx.translate(cx, cy);
      rctx.rotate(angle);
      const rRgb = raised ? '118,118,118' : '198,198,198';
      const rGrad = rctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      rGrad.addColorStop(0, `rgba(${rRgb},0)`);
      rGrad.addColorStop(0.25, `rgba(${rRgb},0.20)`);
      rGrad.addColorStop(0.75, `rgba(${rRgb},0.20)`);
      rGrad.addColorStop(1, `rgba(${rRgb},0)`);
      rctx.fillStyle = rGrad;
      rctx.fillRect(-len * 0.5, -width * 0.45, len, width * 0.9);
      rctx.restore();
    }

    // 3. Softly tapered palette-knife impasto ridges (zero hard rectangular blocks!)
    for (let i = 0; i < 16; i++) {
      const cx = 24 + rng() * (W - 48);
      const cy = 18 + rng() * (H - 36);
      const len = 46 + rng() * 64;
      const angle = (rng() - 0.5) * 0.46 - 0.16;
      bctx.save();
      bctx.translate(cx, cy);
      bctx.rotate(angle);
      const kHi = bctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      kHi.addColorStop(0, 'rgba(235,235,235,0)');
      kHi.addColorStop(0.28, 'rgba(235,235,235,0.28)');
      kHi.addColorStop(0.72, 'rgba(235,235,235,0.28)');
      kHi.addColorStop(1, 'rgba(235,235,235,0)');
      bctx.fillStyle = kHi;
      bctx.fillRect(-len * 0.5, -2.0, len, 2.0);
      const kLo = bctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      kLo.addColorStop(0, 'rgba(46,46,46,0)');
      kLo.addColorStop(0.28, 'rgba(46,46,46,0.28)');
      kLo.addColorStop(0.72, 'rgba(46,46,46,0.28)');
      kLo.addColorStop(1, 'rgba(46,46,46,0)');
      bctx.fillStyle = kLo;
      bctx.fillRect(-len * 0.5, 0.2, len, 1.8);
      bctx.restore();

      rctx.save();
      rctx.translate(cx, cy);
      rctx.rotate(angle);
      const rk = rctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      rk.addColorStop(0, 'rgba(98,98,98,0)');
      rk.addColorStop(0.28, 'rgba(98,98,98,0.24)');
      rk.addColorStop(0.72, 'rgba(98,98,98,0.24)');
      rk.addColorStop(1, 'rgba(98,98,98,0)');
      rctx.fillStyle = rk;
      rctx.fillRect(-len * 0.5, -2.0, len, 4.0);
      rctx.restore();
    }

    // 4. Slightly more matte darkened edge varnish vignette
    const vig = rctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.20, W * 0.5, H * 0.5, W * 0.68);
    vig.addColorStop(0, 'rgba(125,125,125,0.0)');
    vig.addColorStop(1, 'rgba(222,222,222,0.32)');
    rctx.fillStyle = vig;
    rctx.fillRect(0, 0, W, H);
  }

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.anisotropy = 4;

  return { bumpMap, roughnessMap };
}

/**
 * Authentic Old-Master Oil-Painted Solari Split-Flap Card Textures (356 x 512 -> two 356 x 256 halves):
 * - Crisis-zone high-saturation, low-value oil palettes (Deep Alizarin Crimson / Deep Raw-Ochre / Deep Viridian)
 * - Layered directional oil bristle strokes, palette-knife scumbling, woven linen grain & chiaroscuro varnish vignette
 * - Rounded outer corners, mid-seam brass hinge notches, and crisp aged museum-ivory serif numerals
 */
function createSplitFlapHalfTextures(
  digit: ScoreDigit,
  severity: PressureSeverity,
  linenOverlay: HTMLCanvasElement,
): {
  top: THREE.CanvasTexture;
  bottom: THREE.CanvasTexture;
} {
  // Exact 1:1 physical aspect match: FLAP_W / (2 * FLAP_HALF_H) = 0.286 / 0.412 = 0.694 -> 356 x 512!
  const W = 356;
  const H = 512;
  const HALF_H = H / 2;
  const full = document.createElement('canvas');
  full.width = W;
  full.height = H;
  const ctx = full.getContext('2d');
  const pal = FLAP_OIL_PALETTE[severity];
  const rng = mulberry32(pal.seedBase + Number(digit) * 131);

  if (ctx) {
    ctx.clearRect(0, 0, W, H);
    const r = 22;
    const notchW = 13;
    const notchH = 24;

    // Trace authentic Solari split-flap silhouette with rounded outer corners & mid-seam axle cutouts
    const traceCard = (inset: number) => {
      const x0 = inset;
      const x1 = W - inset;
      const y0 = inset;
      const y1 = H - inset;
      const rad = Math.max(7, r - inset);
      ctx.beginPath();
      ctx.moveTo(x0 + rad, y0);
      ctx.lineTo(x1 - rad, y0);
      ctx.quadraticCurveTo(x1, y0, x1, y0 + rad);
      ctx.lineTo(x1, HALF_H - notchH);
      ctx.lineTo(x1 - notchW, HALF_H - notchH);
      ctx.lineTo(x1 - notchW, HALF_H + notchH);
      ctx.lineTo(x1, HALF_H + notchH);
      ctx.lineTo(x1, y1 - rad);
      ctx.quadraticCurveTo(x1, y1, x1 - rad, y1);
      ctx.lineTo(x0 + rad, y1);
      ctx.quadraticCurveTo(x0, y1, x0, y1 - rad);
      ctx.lineTo(x0, HALF_H + notchH);
      ctx.lineTo(x0 + notchW, HALF_H + notchH);
      ctx.lineTo(x0 + notchW, HALF_H - notchH);
      ctx.lineTo(x0, HALF_H - notchH);
      ctx.lineTo(x0, y0 + rad);
      ctx.quadraticCurveTo(x0, y0, x0 + rad, y0);
      ctx.closePath();
    };

    ctx.save();
    traceCard(2);
    ctx.clip();

    // 1. Deep Chiaroscuro Multi-Stop Oil Ground
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.0, pal.topLit);
    bg.addColorStop(0.20, pal.upperMid);
    bg.addColorStop(0.45, pal.midBody);
    bg.addColorStop(0.50, pal.hingeShadow);
    bg.addColorStop(0.55, pal.lowerCatch);
    bg.addColorStop(0.80, pal.lowerMid);
    bg.addColorStop(1.0, pal.bottomVignette);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle Rembrandt-style warm upper-center studio pool
    const centerLight = ctx.createRadialGradient(
      W * 0.48,
      H * 0.36,
      14,
      W * 0.50,
      H * 0.48,
      H * 0.56,
    );
    centerLight.addColorStop(0, pal.centerGlow);
    centerLight.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = centerLight;
    ctx.fillRect(0, 0, W, H);

    // Helper to convert hex color to rgba for smooth feathered brush-stroke gradients
    const hexToRgba = (hex: string, alpha: number): string => {
      const h = hex.replace('#', '');
      const rv = parseInt(h.slice(0, 2), 16);
      const gv = parseInt(h.slice(2, 4), 16);
      const bv = parseInt(h.slice(4, 6), 16);
      return `rgba(${rv},${gv},${bv},${alpha})`;
    };

    // 2. Feathered Long Tapered Oil-Paint Bristle Sweeps & Scumbling (organic Old-Master blending at 1:1 close-up!)
    for (let i = 0; i < 48; i++) {
      const cx = rng() * W;
      const cy = rng() * H;
      const len = 105 + rng() * 145;
      const sw = 18 + rng() * 34;
      const angle = (rng() - 0.5) * 0.48 - 0.14;
      const strokeCol = pal.strokes[i % pal.strokes.length];
      const baseAlpha = 0.13 + rng() * 0.09;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      // Soft feathered radial brush glaze (fades smoothly to 0 at edges — zero hard oval dabs!)
      ctx.save();
      ctx.scale(len * 0.5, sw * 0.5);
      const bodyGrad = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1.0);
      bodyGrad.addColorStop(0.0, hexToRgba(strokeCol, baseAlpha));
      bodyGrad.addColorStop(0.55, hexToRgba(strokeCol, baseAlpha * 0.65));
      bodyGrad.addColorStop(1.0, hexToRgba(strokeCol, 0));
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Dense layered fine parallel hog-bristle hair streaks with feathered tapered ends
      const bristles = 7 + Math.floor(rng() * 5);
      ctx.lineCap = 'round';
      for (let b = 0; b < bristles; b++) {
        const by = -sw * 0.38 + (b / Math.max(1, bristles - 1)) * sw * 0.76;
        const xL = -len * (0.34 + rng() * 0.14);
        const xR = len * (0.34 + rng() * 0.14);
        const hairCol = b % 2 === 0 ? pal.impastoRidge : pal.bottomVignette;
        const hairAlpha = b % 2 === 0 ? 0.10 + rng() * 0.08 : 0.12 + rng() * 0.09;
        const hGrad = ctx.createLinearGradient(xL, by, xR, by);
        hGrad.addColorStop(0, hexToRgba(hairCol, 0));
        hGrad.addColorStop(0.24, hexToRgba(hairCol, hairAlpha));
        hGrad.addColorStop(0.76, hexToRgba(hairCol, hairAlpha));
        hGrad.addColorStop(1, hexToRgba(hairCol, 0));
        ctx.strokeStyle = hGrad;
        ctx.lineWidth = 0.8 + rng() * 0.9;
        ctx.beginPath();
        ctx.moveTo(xL, by);
        ctx.quadraticCurveTo(0, by + (rng() - 0.5) * 4.5, xR, by);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Softly Feathered Tapered Impasto Ridge Glazes (subtle painterly sheen, zero discrete ovals/bars!)
    for (let i = 0; i < 14; i++) {
      const cx = 20 + rng() * (W - 40);
      const cy = 20 + rng() * (H - 40);
      const len = 56 + rng() * 76;
      const angle = (rng() - 0.5) * 0.44 - 0.16;
      const ridgeAlpha = 0.16 + rng() * 0.08;
      const curveBend = (rng() - 0.5) * 5.0;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.lineCap = 'round';

      // Delicate feathered warm impasto ridge
      const hiGrad = ctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      hiGrad.addColorStop(0, hexToRgba(pal.impastoRidge, 0));
      hiGrad.addColorStop(0.28, hexToRgba(pal.impastoRidge, ridgeAlpha));
      hiGrad.addColorStop(0.72, hexToRgba(pal.impastoRidge, ridgeAlpha));
      hiGrad.addColorStop(1, hexToRgba(pal.impastoRidge, 0));
      ctx.strokeStyle = hiGrad;
      ctx.lineWidth = 1.6 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, -1.0);
      ctx.quadraticCurveTo(0, -1.0 + curveBend, len * 0.5, -1.0);
      ctx.stroke();

      // Whispered shadow trough beneath impasto ridge
      const loGrad = ctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      loGrad.addColorStop(0, hexToRgba(pal.bottomVignette, 0));
      loGrad.addColorStop(0.28, hexToRgba(pal.bottomVignette, ridgeAlpha * 0.9));
      loGrad.addColorStop(0.72, hexToRgba(pal.bottomVignette, ridgeAlpha * 0.9));
      loGrad.addColorStop(1, hexToRgba(pal.bottomVignette, 0));
      ctx.strokeStyle = loGrad;
      ctx.lineWidth = 1.4 + rng() * 0.8;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 1.2);
      ctx.quadraticCurveTo(0, 1.2 + curveBend, len * 0.5, 1.2);
      ctx.stroke();

      ctx.restore();
    }

    // 4. Fine Woven Linen Canvas Grain Overlay
    ctx.drawImage(linenOverlay, 0, 0);

    // 5. Chiaroscuro Edge Vignetting & Subtle Warm Aged Oil-Varnish Glaze
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.24, W * 0.5, H * 0.5, H * 0.62);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.68, 'rgba(0, 0, 0, 0.14)');
    vig.addColorStop(1, pal.vignetteRgba);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Subtle warm honey-umber oil-varnish kiss unifying the panel
    ctx.fillStyle = 'rgba(72, 42, 10, 0.06)';
    ctx.fillRect(0, 0, W, H);

    // Delicate aged antique-gold inner hairline framing + dark beveled card rim
    traceCard(8);
    ctx.strokeStyle = pal.borderAccent;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    traceCard(12.5);
    ctx.strokeStyle = 'rgba(10, 6, 4, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    traceCard(2.5);
    ctx.strokeStyle = '#0c0908';
    ctx.lineWidth = 5;
    ctx.stroke();

    // 6. Crisp Aged Museum-Ivory Serif Numeral ("3 7" proportions with hand-painted depth!)
    ctx.save();
    ctx.font = '700 378px Baskerville, "Palatino Linotype", Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Delicate warm ivory top-left paint-edge highlight
    ctx.fillStyle = 'rgba(255, 249, 232, 0.38)';
    ctx.fillText(digit, W * 0.5 - 1.2, HALF_H + 7.5);

    // Deep tonal drop shadow anchoring numeral into the oil ground
    ctx.shadowColor = 'rgba(6, 3, 2, 0.82)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 1.5;
    ctx.shadowOffsetY = 5.5;

    const numGrad = ctx.createLinearGradient(0, HALF_H - 165, 0, HALF_H + 175);
    numGrad.addColorStop(0.0, '#FAF0D8');
    numGrad.addColorStop(0.50, '#F6EBD2');
    numGrad.addColorStop(1.0, '#EADBC0');
    ctx.fillStyle = numGrad;
    ctx.fillText(digit, W * 0.5, HALF_H + 9);
    ctx.restore();

    // 7. Crisp horizontal mechanical split-hinge shadow & brass clip accents
    const hingeGrad = ctx.createLinearGradient(0, HALF_H - 18, 0, HALF_H + 18);
    hingeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    hingeGrad.addColorStop(0.35, 'rgba(0, 0, 0, 0.45)');
    hingeGrad.addColorStop(0.50, 'rgba(0, 0, 0, 0.85)');
    hingeGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.42)');
    hingeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = hingeGrad;
    ctx.fillRect(0, HALF_H - 18, W, 36);

    ctx.fillStyle = '#070606';
    ctx.fillRect(0, HALF_H - 6.5, W, 13);
    ctx.fillStyle = 'rgba(250, 238, 206, 0.16)';
    ctx.fillRect(14, HALF_H + 6.5, W - 28, 1.8);
    ctx.fillStyle = '#8b6c3e';
    ctx.fillRect(notchW, HALF_H - 14, 15, 28);
    ctx.fillRect(W - notchW - 15, HALF_H - 14, 15, 28);
    ctx.fillStyle = '#e4c582';
    ctx.fillRect(notchW + 3, HALF_H - 4.5, 9, 9);
    ctx.fillRect(W - notchW - 12, HALF_H - 4.5, 9, 9);

    ctx.restore();
  }

  const slice = (sy: number): THREE.CanvasTexture => {
    const part = document.createElement('canvas');
    part.width = W;
    part.height = HALF_H;
    const pctx = part.getContext('2d');
    if (pctx) {
      pctx.drawImage(full, 0, sy, W, HALF_H, 0, 0, W, HALF_H);
    }
    const tex = new THREE.CanvasTexture(part);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  return { top: slice(0), bottom: slice(HALF_H) };
}

function createFlapShadowGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(4, 3, 2, 0.92)');
    grad.addColorStop(0.58, 'rgba(4, 3, 2, 0.56)');
    grad.addColorStop(1, 'rgba(4, 3, 2, 0.08)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrackedGlassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const originX = 128;
    const originY = 122;
    const grad = ctx.createRadialGradient(originX, originY, 2, originX, originY, 26);
    grad.addColorStop(0, 'rgba(235, 224, 206, 0.85)');
    grad.addColorStop(0.45, 'rgba(205, 190, 170, 0.35)');
    grad.addColorStop(1, 'rgba(205, 190, 170, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(originX, originY, 26, 0, Math.PI * 2);
    ctx.fill();

    const rays = [
      [-0.35, -0.92, 96],
      [0.42, -0.88, 108],
      [0.95, -0.22, 102],
      [0.78, 0.62, 114],
      [0.08, 0.96, 98],
      [-0.72, 0.68, 104],
      [-0.94, -0.14, 92],
    ];
    for (const [dx, dy, len] of rays) {
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      const midX = originX + dx * len * 0.48 + dy * 10;
      const midY = originY + dy * len * 0.48 - dx * 10;
      const endX = originX + dx * len;
      const endY = originY + dy * len;
      ctx.lineTo(midX, midY);
      ctx.lineTo(endX, endY);
      ctx.strokeStyle = 'rgba(245, 238, 224, 0.78)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(25, 18, 14, 0.55)';
      ctx.lineWidth = 1.0;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLedHaloTexture(tightHotCore = false): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size * 0.5;
    const g = ctx.createRadialGradient(c, c, 1, c, c, c - 2);
    if (tightHotCore) {
      g.addColorStop(0, 'rgba(255,255,255,1.0)');
      g.addColorStop(0.24, 'rgba(255,255,255,0.88)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      g.addColorStop(0, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.58)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.20)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================================
// CUSTOM SHADERS: 3-LAYER NIXIE IONIZATION GLOW & BOROSILICATE FRESNEL GLASS
// =========================================================================

/** Soft view-angle-feathered cold-cathode neon plasma sheath / corona around thin cathode wire */
function createPlasmaSheathMaterial(
  initialColor: THREE.Color,
  offset: number,
  falloffPower: number,
  initialOpacity = 0.62,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uColor: { value: initialColor.clone() },
      uOpacity: { value: initialOpacity },
      uOffset: { value: offset },
      uFalloff: { value: falloffPower },
    },
    vertexShader: /* glsl */ `
      uniform float uOffset;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 displaced = position + normal * uOffset;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uFalloff;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        float facing = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
        float soft = pow(facing, uFalloff);
        gl_FragColor = vec4(uColor, uOpacity * soft);
      }
    `,
  });
}

function createPlasmaHazeMaterial(initialColor: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uHeat: { value: initialColor.clone() },
      uPower: { value: 1.0 },
      uFlare: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHeat;
      uniform float uPower;
      uniform float uFlare;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * vec2(1.24, 0.96);
        float d = length(p);
        float a = (1.0 - smoothstep(0.0, 0.5, d)) * (0.26 + 0.52 * uFlare) * uPower;
        gl_FragColor = vec4(uHeat, a);
      }
    `,
  });
}

/**
 * Blown borosilicate glass bulb shader:
 * Crystal-clear center so Nixie digits stay razor-sharp, with crisp Fresnel rim reflections,
 * dual studio cylindrical specular streaks, crown pip highlight, and warm internal neon refraction!
 */
function createBorosilicateGlassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uNeonPower: { value: 1.0 },
      uNeonColor: { value: new THREE.Color('#ff8428') },
      uGlassRim: { value: new THREE.Color('#f7eee0') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying float vLocalY;
      void main() {
        vLocalY = position.y;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNeonPower;
      uniform vec3 uNeonColor;
      uniform vec3 uGlassRim;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying float vLocalY;
      void main() {
        vec3 N = normalize(vViewNormal);
        vec3 V = normalize(vViewDir);
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.55);

        // Dual studio vertical cylindrical reflection streaks (key left-top + warm fill right)
        vec3 L1 = normalize(vec3(-0.62, 0.44, 0.65));
        vec3 L2 = normalize(vec3(0.68, 0.22, 0.68));
        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);
        float spec1 = pow(max(dot(N, H1), 0.0), 42.0) * 0.72;
        float spec2 = pow(max(dot(N, H2), 0.0), 28.0) * 0.32;

        // Subtle crown specular sheen near pinched exhaust tip
        float crown = smoothstep(0.84, 0.925, vLocalY) * (0.28 + 0.42 * fresnel);

        vec3 warmBounce = uNeonColor * (0.14 + 0.48 * fresnel) * uNeonPower;
        vec3 col = mix(warmBounce, uGlassRim, clamp(fresnel * 0.62 + spec1 + spec2 + crown, 0.0, 1.0));
        col += vec3(1.0, 0.97, 0.92) * (spec1 * 0.85 + spec2 * 0.45);

        float alpha = clamp(0.042 + fresnel * 0.48 + spec1 * 0.62 + spec2 * 0.30 + crown * 0.34, 0.0, 0.78);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// =========================================================================
// AUTHENTIC SOLARI SPLIT-FLAP DUAL-LEAF KINEMATICS ENGINE
// =========================================================================

interface ScheduledFlapCard {
  fromDigit: number;
  toDigit: number;
  fromSeverity: PressureSeverity;
  toSeverity: PressureSeverity;
  releaseAtSec: number;
  flightSec: number;
  isFinal: boolean;
  stepIndex: number;
  totalSteps: number;
}

interface ActiveFallingLeaf {
  active: boolean;
  fromDigit: number;
  toDigit: number;
  fromSeverity: PressureSeverity;
  toSeverity: PressureSeverity;
  elapsed: number;
  flightSec: number;
  impactFired: boolean;
  isFinal: boolean;
  stepIndex: number;
  totalSteps: number;
}

interface DrumScheduleState {
  drum: 'tens' | 'ones';
  active: boolean;
  elapsed: number;
  direction: 1 | -1 | 0;
  finalDelta: number;
  playSound: boolean;
  latchOnComplete: boolean;
  severity: PressureSeverity;
  staticTopDigit: number;
  staticBottomDigit: number;
  queue: ScheduledFlapCard[];
  nextQueueIdx: number;
  nextSlotToggle: 0 | 1;
  leaves: [ActiveFallingLeaf, ActiveFallingLeaf];
}

function createEmptyLeaf(): ActiveFallingLeaf {
  return {
    active: false,
    fromDigit: 0,
    toDigit: 0,
    fromSeverity: 'safe',
    toSeverity: 'safe',
    elapsed: 0,
    flightSec: 0.16,
    impactFired: false,
    isFinal: false,
    stepIndex: 0,
    totalSteps: 1,
  };
}

function createDrumState(
  drum: 'tens' | 'ones',
  initDigit: number,
  initSeverity: PressureSeverity,
): DrumScheduleState {
  return {
    drum,
    active: false,
    elapsed: 0,
    direction: 0,
    finalDelta: 0,
    playSound: false,
    latchOnComplete: false,
    severity: initSeverity,
    staticTopDigit: initDigit,
    staticBottomDigit: initDigit,
    queue: [],
    nextQueueIdx: 0,
    nextSlotToggle: 0,
    leaves: [createEmptyLeaf(), createEmptyLeaf()],
  };
}

function buildSolariDrumCards(
  startDigit: number,
  cardCount: number,
  startDelaySec: number,
  budgetSec: number,
  fromP: number,
  toP: number,
  targetP: number,
  maxControlP: number,
): ScheduledFlapCard[] {
  if (cardCount <= 0) return [];
  const weights: number[] = [];
  for (let i = 0; i < cardCount; i++) {
    if (cardCount === 1) {
      weights.push(1.0);
    } else if (i === 0) {
      weights.push(1.22);
    } else if (i === cardCount - 1) {
      weights.push(1.85);
    } else if (i === cardCount - 2) {
      weights.push(1.36);
    } else {
      weights.push(0.72);
    }
  }
  const sumW = weights.reduce((a, b) => a + b, 0);
  const settleReserve = Math.min(0.16, budgetSec * 0.16);
  const usableBudget = Math.max(0.18, budgetSec - startDelaySec - settleReserve);
  const cards: ScheduledFlapCard[] = [];
  let cursor = startDelaySec;
  let cur = startDigit % 10;
  let curSeverity = getSeverityForPower(fromP, targetP, maxControlP);
  const endSeverity = getSeverityForPower(toP, targetP, maxControlP);

  for (let i = 0; i < cardCount; i++) {
    const next = (cur + 1) % 10;
    const isFinal = i === cardCount - 1;
    const nextSeverity = isFinal
      ? endSeverity
      : getSeverityForPower(
          Math.round(THREE.MathUtils.lerp(fromP, toP, (i + 1) / cardCount)),
          targetP,
          maxControlP,
        );
    const stepInterval = THREE.MathUtils.clamp(
      (usableBudget * weights[i]) / sumW,
      isFinal ? 0.12 : 0.042,
      isFinal ? 0.28 : 0.20,
    );
    const flightSec = isFinal
      ? Math.max(0.16, Math.min(0.31, stepInterval * 1.18))
      : Math.max(0.095, Math.min(0.22, stepInterval * 1.55));
    cards.push({
      fromDigit: cur,
      toDigit: next,
      fromSeverity: curSeverity,
      toSeverity: nextSeverity,
      releaseAtSec: cursor,
      flightSec,
      isFinal,
      stepIndex: i,
      totalSteps: cardCount,
    });
    cursor += stepInterval;
    cur = next;
    curSeverity = nextSeverity;
  }
  return cards;
}

function evaluateSolariLeafAngle(u: number, isFinal: boolean): number {
  if (u <= 0) return 0;
  if (u < 0.12) {
    const p = u / 0.12;
    return p * p * 0.19;
  }
  if (u < 0.76) {
    const p = (u - 0.12) / 0.64;
    const accel = Math.pow(p, 1.88);
    return 0.19 + (Math.PI - 0.19) * accel;
  }
  const b1Amp = isFinal ? 0.23 : 0.17;
  const b2Amp = isFinal ? 0.075 : 0.048;
  if (u < 0.90) {
    const p = (u - 0.76) / 0.14;
    return Math.PI - Math.sin(p * Math.PI) * b1Amp;
  }
  const p = Math.min(1, (u - 0.90) / 0.10);
  return Math.PI - Math.sin(p * Math.PI) * b2Amp;
}

/**
 * V4.2 Museum-Craft Enemy Crisis Pressure & Wave Nixie Instrument:
 * - Sculpted stepped ogee mahogany plinth, thick beveled riveted L-corner brass armor plates,
 *   Victorian notched brass plaques (`CRISIS PRESSURE` & `STAGE` strictly level), deep Doric fluted divider column.
 * - Left: Solari dual-drum split-flap pressure clock with brushed brass / hammered iron PBR textures,
 *   curved top arch crest, bolted pillow-block bearings, dense 24-blade radial fan with cream rims,
 *   internal meshing multi-spoke brass spur gears (zero external crank), and radiant 3-stage jewel LEDs
 *   with dual additive bloom + real localized colored pointLight spill.
 * - Right: Flat-topped, flat-front rounded-rectangle brushed-brass & hammered cast-iron casing with
 *   3 individual recessed concave curved dark-iron alcoves, knurled fluted brass sockets, steatite ceramic
 *   wafers with lead pins, perforated mica insulators, fine hexagonal wire-mesh anode cages, blown borosilicate
 *   Fresnel glass envelopes, and museum-grade Burroughs B-5092 / IN-18 3-layer glowing Nixie typography.
 */
export const CrisisFlipBar3D: React.FC<CrisisFlipBar3DProps> = ({
  bossPower,
  targetP,
  maxControlP = targetP + 12,
  stage: _stage,
  subturn,
  canTargetBoss,
  damageNonce = 0,
  onTargetBoss,
  onHoverTarget,
  shattered,
  reducedMotion = false,
  sequencerSpeed: _sequencerSpeed = 1,
  flapTrigger = null,
  nixieTrigger = null,
  silentInit = false,
  silentResetKey = '',
  isEnemyHqView = false,
  onInspectEnemyHq,
  deferMidTurnFlap = false,
  turnStartBossPower,
}) => {
  const clampedP = clampPower(bossPower);
  const isShattered = shattered ?? bossPower <= 0;
  const initialDisplayedP =
    deferMidTurnFlap && !isShattered && turnStartBossPower !== undefined
      ? clampPower(turnStartBossPower)
      : clampedP;

  const canClickToInspect = !canTargetBoss && !isEnemyHqView && Boolean(onInspectEnemyHq);
  const absorbCloseupClick = !canTargetBoss && Boolean(isEnemyHqView);
  const hitboxActive = canTargetBoss || canClickToInspect || absorbCloseupClick;

  const geos = useMemo(buildStatueGeometries, []);

  const textures = useMemo(() => {
    const mahogany = createMahoganyTextures();
    const brass = createBrushedBrassTextures();
    const iron = createHammeredCastIronTextures();
    const anodeHex = createAnodeHexMeshTexture();
    const contactShadow = createContactShadowTexture();
    const fasciaIron = createFasciaCastIronTexture();
    const crisisPlaque = createBrassPlaqueTexture('CRISIS PRESSURE', 1024, 96, 52, 38, 64);
    const stagePlaque = createBrassPlaqueTexture('STAGE', 704, 96, 54, 38, 62);
    const flapShadow = createFlapShadowGradientTexture();
    const flapOilImpasto = createFlapOilImpastoMaps();
    const linenOverlay = createFlapLinenWeaveCanvas(356, 512);
    const crackedGlass = createCrackedGlassTexture();
    const ledHaloCore = createLedHaloTexture(true);
    const ledHaloWide = createLedHaloTexture(false);
    const flaps = {} as Record<
      PressureSeverity,
      Record<ScoreDigit, { top: THREE.CanvasTexture; bottom: THREE.CanvasTexture }>
    >;
    for (const sev of PRESSURE_SEVERITIES) {
      flaps[sev] = {} as Record<ScoreDigit, { top: THREE.CanvasTexture; bottom: THREE.CanvasTexture }>;
      for (const d of SCORE_DIGITS) {
        flaps[sev][d] = createSplitFlapHalfTextures(d, sev, linenOverlay);
      }
    }
    return {
      mahoganyMap: mahogany.map,
      mahoganyBump: mahogany.bumpMap,
      brassMap: brass.map,
      brassRough: brass.roughnessMap,
      brassBump: brass.bumpMap,
      ironMap: iron.map,
      ironRough: iron.roughnessMap,
      ironBump: iron.bumpMap,
      anodeHex,
      contactShadow,
      fasciaIron,
      crisisPlaque,
      stagePlaque,
      flapShadow,
      flapOilBump: flapOilImpasto.bumpMap,
      flapOilRough: flapOilImpasto.roughnessMap,
      crackedGlass,
      ledHaloCore,
      ledHaloWide,
      flaps,
    };
  }, []);

  const mats = useMemo(() => {
    const mahogany = new THREE.MeshStandardMaterial({
      color: '#cfa992',
      map: textures.mahoganyMap,
      bumpMap: textures.mahoganyBump,
      bumpScale: 0.0032,
      roughness: 0.42,
      metalness: 0.06,
      envMapIntensity: 0.90,
    });
    const mahoganyDark = new THREE.MeshStandardMaterial({
      color: '#7a4f3a',
      map: textures.mahoganyMap,
      bumpMap: textures.mahoganyBump,
      bumpScale: 0.0035,
      roughness: 0.52,
      metalness: 0.05,
      envMapIntensity: 0.72,
    });
    const brassAged = new THREE.MeshStandardMaterial({
      color: '#c49650',
      map: textures.brassMap,
      roughnessMap: textures.brassRough,
      bumpMap: textures.brassBump,
      bumpScale: 0.0042,
      metalness: 0.82,
      roughness: 0.34,
      envMapIntensity: 1.18,
    });
    const brassBright = new THREE.MeshStandardMaterial({
      color: '#ecc680',
      map: textures.brassMap,
      roughnessMap: textures.brassRough,
      bumpMap: textures.brassBump,
      bumpScale: 0.0024,
      metalness: 0.88,
      roughness: 0.24,
      envMapIntensity: 1.32,
    });
    const brassDark = new THREE.MeshStandardMaterial({
      color: '#674b2a',
      map: textures.brassMap,
      roughnessMap: textures.brassRough,
      bumpMap: textures.brassBump,
      bumpScale: 0.0052,
      metalness: 0.72,
      roughness: 0.46,
      envMapIntensity: 0.92,
    });
    const castIron = new THREE.MeshStandardMaterial({
      color: '#323836',
      map: textures.ironMap,
      roughnessMap: textures.ironRough,
      bumpMap: textures.ironBump,
      bumpScale: 0.0075,
      metalness: 0.56,
      roughness: 0.54,
      envMapIntensity: 0.90,
    });
    const castIronDark = new THREE.MeshStandardMaterial({
      color: '#1b1f1e',
      map: textures.ironMap,
      roughnessMap: textures.ironRough,
      bumpMap: textures.ironBump,
      bumpScale: 0.006,
      metalness: 0.44,
      roughness: 0.62,
      envMapIntensity: 0.72,
    });
    const steelAxle = new THREE.MeshStandardMaterial({
      color: '#adb5bc',
      map: textures.brassMap,
      roughnessMap: textures.brassRough,
      metalness: 0.90,
      roughness: 0.24,
      envMapIntensity: 1.25,
    });
    // Warm smoked dark bakelite tube base wafer matching V4.2 moody bronze/bakelite socket interior
    const ceramic = new THREE.MeshStandardMaterial({
      color: '#30241b',
      roughness: 0.44,
      metalness: 0.08,
      envMapIntensity: 0.62,
    });
    const mica = new THREE.MeshStandardMaterial({
      color: '#8a765c',
      roughness: 0.36,
      metalness: 0.24,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    });
    const drumBlades = new THREE.MeshStandardMaterial({
      color: '#252930',
      map: textures.ironMap,
      metalness: 0.24,
      roughness: 0.56,
      envMapIntensity: 0.74,
    });
    const drumBladeEdges = new THREE.MeshStandardMaterial({
      color: '#dfd5bf',
      roughness: 0.64,
      metalness: 0.08,
      emissive: new THREE.Color('#2a241b'),
      emissiveIntensity: 0.16,
    });
    const anodeMesh = new THREE.MeshStandardMaterial({
      color: '#a88764',
      map: textures.anodeHex,
      emissive: new THREE.Color('#3a1f0a'),
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.36,
      metalness: 0.72,
      roughness: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const glassBulb = createBorosilicateGlassMaterial();
    const crackOverlay = new THREE.MeshBasicMaterial({
      map: textures.crackedGlass,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ghostWire = new THREE.MeshStandardMaterial({
      color: '#463226',
      metalness: 0.76,
      roughness: 0.42,
      transparent: true,
      opacity: 0.34,
    });
    const contactShadow = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });
    const fasciaIron = new THREE.MeshStandardMaterial({
      map: textures.fasciaIron,
      bumpMap: textures.ironBump,
      bumpScale: 0.003,
      metalness: 0.46,
      roughness: 0.50,
    });
    const crisisPlaque = new THREE.MeshStandardMaterial({
      map: textures.crisisPlaque,
      transparent: true,
      alphaTest: 0.45,
      metalness: 0.52,
      roughness: 0.26,
      emissive: new THREE.Color('#4d3616'),
      emissiveIntensity: 0.36,
    });
    const stagePlaque = new THREE.MeshStandardMaterial({
      map: textures.stagePlaque,
      transparent: true,
      alphaTest: 0.45,
      metalness: 0.52,
      roughness: 0.26,
      emissive: new THREE.Color('#4d3616'),
      emissiveIntensity: 0.36,
    });

    // Right Wave Nixie 3-Layer Cold-Cathode Materials (Hot Core + Tight Ionization Sheath + Soft Warm Corona)
    const waveCore = new THREE.MeshBasicMaterial({ color: NIXIE_WARM_CORE.clone(), toneMapped: false });
    const waveSheath = createPlasmaSheathMaterial(NIXIE_SHEATH_COLOR, 0.0064, 0.78, 0.72);
    const waveCorona = createPlasmaSheathMaterial(NIXIE_CORONA_COLOR, 0.0160, 1.72, 0.32);
    const waveHaze = createPlasmaHazeMaterial(NIXIE_HAZE_COLOR);
    const waveTrailCore = new THREE.MeshBasicMaterial({
      color: NIXIE_TRAIL_CORE.clone(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const staticNixieCore = new THREE.MeshBasicMaterial({ color: NIXIE_WARM_CORE.clone(), toneMapped: false });
    const staticNixieSheath = createPlasmaSheathMaterial(NIXIE_SHEATH_COLOR, 0.0064, 0.78, 0.66);
    const staticNixieCorona = createPlasmaSheathMaterial(NIXIE_CORONA_COLOR, 0.0160, 1.72, 0.28);
    const slashHaze = createPlasmaHazeMaterial(NIXIE_HAZE_COLOR);
    const totalHaze = createPlasmaHazeMaterial(NIXIE_HAZE_COLOR);

    const shroudBounce = new THREE.MeshBasicMaterial({
      map: textures.ledHaloWide,
      color: new THREE.Color('#ff7b1e'),
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    // Radiant 3-Stage Status LED Materials: glossy glass jewel dome + incandescent inner core + dual optical bloom
    const ledJewels = LED_PALETTE.map(
      (entry) =>
        new THREE.MeshPhysicalMaterial({
          color: entry.dim,
          emissive: new THREE.Color(entry.dimEmissive),
          emissiveIntensity: 0.14,
          roughness: 0.08,
          metalness: 0.06,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.45,
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
        }),
    );
    const ledInnerCores = LED_PALETTE.map(
      (entry) =>
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(entry.dim),
          toneMapped: false,
        }),
    );
    const ledHaloCore = new THREE.MeshBasicMaterial({
      map: textures.ledHaloCore,
      color: new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ledHaloWide = new THREE.MeshBasicMaterial({
      map: textures.ledHaloWide,
      color: new THREE.Color(LED_PALETTE[0].halo),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    // Left Score Split-Flap Old-Master oil-painted materials with impasto bump/roughness & alphaTest corners
    const initSev: PressureSeverity = 'safe';
    const makeFlapMat = (map: THREE.CanvasTexture) =>
      new THREE.MeshStandardMaterial({
        map,
        bumpMap: textures.flapOilBump,
        bumpScale: 0.0048,
        roughnessMap: textures.flapOilRough,
        alphaTest: 0.45,
        color: '#ffffff',
        roughness: 0.50,
        metalness: 0.06,
        envMapIntensity: 0.85,
        emissive: new THREE.Color(FLAP_OIL_PALETTE[initSev].emissiveHex),
        emissiveIntensity: 0.18,
      });
    const makeShadowMat = () =>
      new THREE.MeshBasicMaterial({
        map: textures.flapShadow,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });

    const tensStaticTop = makeFlapMat(textures.flaps[initSev]['0'].top);
    const tensStaticBottom = makeFlapMat(textures.flaps[initSev]['0'].bottom);
    const tensLeafFronts: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
      makeFlapMat(textures.flaps[initSev]['0'].top),
      makeFlapMat(textures.flaps[initSev]['0'].top),
    ];
    const tensLeafBacks: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
      makeFlapMat(textures.flaps[initSev]['0'].bottom),
      makeFlapMat(textures.flaps[initSev]['0'].bottom),
    ];
    const tensShadowBottom = makeShadowMat();

    const onesStaticTop = makeFlapMat(textures.flaps[initSev]['0'].top);
    const onesStaticBottom = makeFlapMat(textures.flaps[initSev]['0'].bottom);
    const onesLeafFronts: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
      makeFlapMat(textures.flaps[initSev]['0'].top),
      makeFlapMat(textures.flaps[initSev]['0'].top),
    ];
    const onesLeafBacks: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
      makeFlapMat(textures.flaps[initSev]['0'].bottom),
      makeFlapMat(textures.flaps[initSev]['0'].bottom),
    ];
    const onesShadowBottom = makeShadowMat();

    return {
      mahogany,
      mahoganyDark,
      brassAged,
      brassBright,
      brassDark,
      castIron,
      castIronDark,
      steelAxle,
      ceramic,
      mica,
      drumBlades,
      drumBladeEdges,
      anodeMesh,
      glassBulb,
      crackOverlay,
      ghostWire,
      contactShadow,
      fasciaIron,
      crisisPlaque,
      stagePlaque,
      waveCore,
      waveSheath,
      waveCorona,
      waveHaze,
      waveTrailCore,
      staticNixieCore,
      staticNixieSheath,
      staticNixieCorona,
      slashHaze,
      totalHaze,
      shroudBounce,
      ledJewels,
      ledInnerCores,
      ledHaloCore,
      ledHaloWide,
      tensStaticTop,
      tensStaticBottom,
      tensLeafFronts,
      tensLeafBacks,
      tensShadowBottom,
      onesStaticTop,
      onesStaticBottom,
      onesLeafFronts,
      onesLeafBacks,
      onesShadowBottom,
    };
  }, [textures]);

  useEffect(() => {
    return () => {
      geos.mahogany.dispose();
      geos.mahoganyDark.dispose();
      geos.brassAged.dispose();
      geos.brassBright.dispose();
      geos.brassDark.dispose();
      geos.castIron.dispose();
      geos.castIronDark.dispose();
      geos.steelAxle.dispose();
      geos.ceramic.dispose();
      geos.mica.dispose();
      geos.mainGear.dispose();
      geos.upperPinion.dispose();
      geos.lowerRatchet.dispose();
      geos.centerGear.dispose();
      geos.drumBlades.dispose();
      geos.drumBladeEdges.dispose();
      geos.drumHubBrass.dispose();
      geos.catchPawl.dispose();
      geos.glassBulbMain.dispose();
      geos.glassBulbSlash.dispose();
      geos.anodeCageMain.dispose();
      geos.anodeCageSlash.dispose();
      geos.crackShellMain.dispose();
      geos.ghostStackWire.dispose();
      geos.slashWire.dispose();
      for (const d of geos.digits) d.dispose();

      Object.values(mats).forEach((m) => {
        if (Array.isArray(m)) {
          m.forEach((item) => item.dispose());
        } else {
          m.dispose();
        }
      });

      textures.mahoganyMap.dispose();
      textures.mahoganyBump.dispose();
      textures.brassMap.dispose();
      textures.brassRough.dispose();
      textures.brassBump.dispose();
      textures.ironMap.dispose();
      textures.ironRough.dispose();
      textures.ironBump.dispose();
      textures.anodeHex.dispose();
      textures.contactShadow.dispose();
      textures.fasciaIron.dispose();
      textures.crisisPlaque.dispose();
      textures.stagePlaque.dispose();
      textures.flapShadow.dispose();
      textures.flapOilBump.dispose();
      textures.flapOilRough.dispose();
      textures.crackedGlass.dispose();
      textures.ledHaloCore.dispose();
      textures.ledHaloWide.dispose();
      for (const sev of PRESSURE_SEVERITIES) {
        for (const d of SCORE_DIGITS) {
          textures.flaps[sev][d].top.dispose();
          textures.flaps[sev][d].bottom.dispose();
        }
      }
    };
  }, [geos, mats, textures]);

  // Refs for animated 3D assemblies
  const rootGroupRef = useRef<THREE.Group>(null);
  const bodyTiltGroupRef = useRef<THREE.Group>(null);
  const ledHaloCoreRef = useRef<THREE.Mesh>(null);
  const ledHaloWideRef = useRef<THREE.Mesh>(null);
  const ledGlowLightRef = useRef<THREE.PointLight>(null);
  const nixieGlowLightRef = useRef<THREE.PointLight>(null);

  // Left Split-Flap mechanical refs
  const leftMainGearRef = useRef<THREE.Mesh>(null);
  const leftUpperPinionRef = useRef<THREE.Mesh>(null);
  const leftLowerRatchetRef = useRef<THREE.Mesh>(null);
  const rightMainGearRef = useRef<THREE.Mesh>(null);
  const rightUpperPinionRef = useRef<THREE.Mesh>(null);
  const rightLowerIdlerRef = useRef<THREE.Mesh>(null);
  const centerGearRef = useRef<THREE.Mesh>(null);
  const tensStackRef = useRef<THREE.Group>(null);
  const onesStackRef = useRef<THREE.Group>(null);
  const tensPawlRef = useRef<THREE.Mesh>(null);
  const onesPawlRef = useRef<THREE.Mesh>(null);
  const tensLeaf0Ref = useRef<THREE.Group>(null);
  const tensLeaf1Ref = useRef<THREE.Group>(null);
  const onesLeaf0Ref = useRef<THREE.Group>(null);
  const onesLeaf1Ref = useRef<THREE.Group>(null);
  const tensShadowRef = useRef<THREE.Mesh>(null);
  const onesShadowRef = useRef<THREE.Mesh>(null);

  // Right Wave Nixie active & afterglow-trail filament mesh refs (stable initial geometry ref so React re-renders never overwrite imperative slot-machine swaps!)
  const initialWaveDigitGeoRef = useRef<THREE.BufferGeometry>(geos.digits[subturn]);
  const waveCoreMeshRef = useRef<THREE.Mesh>(null);
  const waveSheathMeshRef = useRef<THREE.Mesh>(null);
  const waveCoronaMeshRef = useRef<THREE.Mesh>(null);
  const waveTrailMeshRef = useRef<THREE.Mesh>(null);

  const isHoveredRef = useRef(false);
  const [hoveredMode, setHoveredMode] = useState<'none' | 'target' | 'inspect'>('none');

  // Recoil, shatter, check-pulse, and reset tracking refs
  const mountedRef = useRef(false);
  const lastSilentKeyRef = useRef(silentResetKey);
  const lastFlapNonceRef = useRef(0);
  const lastNixieNonceRef = useRef(0);
  const lastTurnStartPropRef = useRef<number | undefined>(turnStartBossPower);
  const damageTimerRef = useRef(0);
  const prevShatteredRef = useRef(isShattered);
  const shatterSputterRef = useRef(0);
  const shatterRecoilRef = useRef(0);
  const cabinetFlapKickRef = useRef(0);
  const ledSurgeRef = useRef(0);

  // Dignified mechanical check-pulse state (zero-delta turn-end confirmation — NOT a fake 10-card loop!)
  const checkPulseRef = useRef<{
    active: boolean;
    elapsed: number;
    durationSec: number;
    tensClicked: boolean;
    onesClicked: boolean;
    latched: boolean;
    playSound: boolean;
  }>({
    active: false,
    elapsed: 0,
    durationSec: 0.42,
    tensClicked: false,
    onesClicked: false,
    latched: false,
    playSound: false,
  });

  // Left Solari Split-Flap dual-drum controller refs
  const initialSeverity = getSeverityForPower(initialDisplayedP, targetP, maxControlP);
  const targetPowerRef = useRef(initialDisplayedP);
  /** Currently displayed split-flap score — drives 3-stage LED color sync dynamically! */
  const displayedPowerRef = useRef(initialDisplayedP);
  const tensDrumRef = useRef<DrumScheduleState>(
    createDrumState('tens', Math.floor(initialDisplayedP / 10), initialSeverity),
  );
  const onesDrumRef = useRef<DrumScheduleState>(
    createDrumState('ones', initialDisplayedP % 10, initialSeverity),
  );
  const gearAngleRef = useRef(0);
  const gearVelRef = useRef(0);
  const tensStackAngleRef = useRef(0);
  const onesStackAngleRef = useRef(0);
  const tensPawlKickRef = useRef(0);
  const onesPawlKickRef = useRef(0);

  // Right Burroughs Nixie slot-machine & glow-discharge controller refs
  const prevSubturnPropRef = useRef<SubturnNumber>(subturn);
  const nixieAnimRef = useRef<{
    active: boolean;
    elapsed: number;
    durationSec: number;
    fromDigit: number;
    toDigit: number;
    surgeOnly: boolean;
    lastSlotIdx: number;
    ignited: boolean;
    currentWireDigit: number;
    trailDigit: number;
    trailAlpha: number;
  }>({
    active: false,
    elapsed: 0,
    durationSec: 1.5,
    fromDigit: subturn,
    toDigit: subturn,
    surgeOnly: false,
    lastSlotIdx: -1,
    ignited: true,
    currentWireDigit: subturn,
    trailDigit: subturn,
    trailAlpha: 0,
  });
  const nixieFlareRef = useRef(0);

  const getDrumBindings = (drum: 'tens' | 'ones') =>
    drum === 'tens'
      ? {
          staticTop: mats.tensStaticTop,
          staticBottom: mats.tensStaticBottom,
          leafFronts: mats.tensLeafFronts,
          leafBacks: mats.tensLeafBacks,
          leafRefs: [tensLeaf0Ref, tensLeaf1Ref] as const,
          shadowMat: mats.tensShadowBottom,
          shadowRef: tensShadowRef,
          pawlKickRef: tensPawlKickRef,
          stackAngleRef: tensStackAngleRef,
        }
      : {
          staticTop: mats.onesStaticTop,
          staticBottom: mats.onesStaticBottom,
          leafFronts: mats.onesLeafFronts,
          leafBacks: mats.onesLeafBacks,
          leafRefs: [onesLeaf0Ref, onesLeaf1Ref] as const,
          shadowMat: mats.onesShadowBottom,
          shadowRef: onesShadowRef,
          pawlKickRef: onesPawlKickRef,
          stackAngleRef: onesStackAngleRef,
        };

  const applyFlapAppearance = (
    mat: THREE.MeshStandardMaterial,
    map: THREE.CanvasTexture,
    severity: PressureSeverity,
  ) => {
    mat.map = map;
    mat.emissive.set(FLAP_OIL_PALETTE[severity].emissiveHex);
    mat.emissiveIntensity = 0.18;
    mat.needsUpdate = true;
  };

  const snapDrumToDigit = (
    drum: 'tens' | 'ones',
    digit: number,
    severity?: PressureSeverity,
  ) => {
    const safe = ((Math.round(digit) % 10) + 10) % 10;
    const glyph = String(safe) as ScoreDigit;
    const st = drum === 'tens' ? tensDrumRef.current : onesDrumRef.current;
    const sev = severity ?? st.severity;
    const bind = getDrumBindings(drum);

    st.active = false;
    st.queue = [];
    st.nextQueueIdx = 0;
    st.severity = sev;
    st.staticTopDigit = safe;
    st.staticBottomDigit = safe;
    st.leaves[0].active = false;
    st.leaves[1].active = false;

    applyFlapAppearance(bind.staticTop, textures.flaps[sev][glyph].top, sev);
    applyFlapAppearance(bind.staticBottom, textures.flaps[sev][glyph].bottom, sev);
    bind.shadowMat.opacity = 0;

    for (const ref of bind.leafRefs) {
      if (ref.current) {
        ref.current.visible = false;
        ref.current.rotation.x = 0;
      }
    }
  };

  const snapSplitFlapToValue = (val: number) => {
    const clamped = clampPower(val);
    const sev = getSeverityForPower(clamped, targetP, maxControlP);
    checkPulseRef.current.active = false;
    targetPowerRef.current = clamped;
    displayedPowerRef.current = clamped;
    snapDrumToDigit('tens', Math.floor(clamped / 10), sev);
    snapDrumToDigit('ones', clamped % 10, sev);
  };

  const setWaveFilamentDigit = (digit: number, captureTrail = false) => {
    const safe = Math.max(0, Math.min(9, Math.round(digit)));
    const nx = nixieAnimRef.current;
    if (captureTrail && nx.currentWireDigit !== safe) {
      nx.trailDigit = nx.currentWireDigit;
      nx.trailAlpha = 0.85;
      if (waveTrailMeshRef.current) {
        waveTrailMeshRef.current.geometry = geos.digits[nx.trailDigit];
        waveTrailMeshRef.current.visible = true;
      }
    }
    const targetGeo = geos.digits[safe];
    if (waveCoreMeshRef.current && waveCoreMeshRef.current.geometry !== targetGeo) {
      waveCoreMeshRef.current.geometry = targetGeo;
    }
    if (waveSheathMeshRef.current && waveSheathMeshRef.current.geometry !== targetGeo) {
      waveSheathMeshRef.current.geometry = targetGeo;
    }
    if (waveCoronaMeshRef.current && waveCoronaMeshRef.current.geometry !== targetGeo) {
      waveCoronaMeshRef.current.geometry = targetGeo;
    }
    nx.currentWireDigit = safe;
  };

  const launchSolariCascade = (
    fromP: number,
    toP: number,
    budgetSec: number,
    playSound: boolean,
    ceremonial: boolean,
    checkPulseOnly = false,
  ) => {
    const start = clampPower(fromP);
    const end = clampPower(toP);
    const delta = end - start;
    const dir: 1 | -1 | 0 = delta > 0 ? 1 : delta < 0 ? -1 : 0;

    // Crisp dignified mechanical check-pulse for zero net change (NO fake 10-card loop!)
    if (checkPulseOnly || delta === 0) {
      snapSplitFlapToValue(end);
      if (ceremonial) {
        checkPulseRef.current = {
          active: true,
          elapsed: 0,
          durationSec: THREE.MathUtils.clamp(budgetSec * 0.92, 0.18, 0.40),
          tensClicked: false,
          onesClicked: false,
          latched: false,
          playSound,
        };
        gearVelRef.current = 3.4;
        if (playSound) audioDirector.playSplitFlapWindup();
      }
      return;
    }

    const fromT = Math.floor(start / 10);
    const toT = Math.floor(end / 10);
    const fromO = start % 10;
    const toO = end % 10;

    // Hold displayedPowerRef at `start` until the final locking leaf lands so LED color shifts right on impact!
    snapSplitFlapToValue(start);
    targetPowerRef.current = end;
    displayedPowerRef.current = start;

    const forwardDT = (toT - fromT + 10) % 10;
    const forwardDO = (toO - fromO + 10) % 10;

    let tensCardsCount = 0;
    let onesCardsCount = 0;

    const startSev = getSeverityForPower(start, targetP, maxControlP);

    if (!ceremonial) {
      // Mid-turn live card play (when deferMidTurnFlap is false or shattered): brisk real forward flips
      tensCardsCount = forwardDT > 0 ? Math.min(forwardDT, 3) : 0;
      onesCardsCount = forwardDO > 0 ? Math.min(forwardDO, 4) : 1;
      if (tensCardsCount > 0 && tensCardsCount < forwardDT) {
        const directT = ((toT - tensCardsCount) % 10 + 10) % 10;
        snapDrumToDigit('tens', directT, startSev);
      }
      if (onesCardsCount > 0 && onesCardsCount < forwardDO) {
        const directO = ((toO - onesCardsCount) % 10 + 10) % 10;
        snapDrumToDigit('ones', directO, startSev);
      }
    } else {
      // CEREMONIAL ENEMY HQ CLOSE-UP: Authentic forward-only Solari waterfall from turn-start to turn-end!
      tensCardsCount = forwardDT;
      if (forwardDO === 0) {
        // Tens changed while Ones stays identical (e.g. 62 -> 72): full 10-card Solari spin on Ones
        onesCardsCount = 10;
      } else if (Math.abs(delta) >= 10 && forwardDO < 5) {
        onesCardsCount = 10 + forwardDO;
      } else {
        onesCardsCount = forwardDO;
      }
    }

    const windupSec = ceremonial ? Math.min(0.13, budgetSec * 0.10) : 0.02;
    if (playSound && ceremonial && (tensCardsCount > 0 || onesCardsCount > 0)) {
      audioDirector.playSplitFlapWindup();
      gearVelRef.current = 4.6;
    }

    const curT = tensDrumRef.current.staticTopDigit;
    const curO = onesDrumRef.current.staticTopDigit;

    const tensBudget = tensCardsCount > 0 ? Math.max(0.32, budgetSec * 0.84) : 0;
    const onesDelay = windupSec;
    const tensDelay = windupSec + (onesCardsCount >= 4 ? 0.055 : 0);

    const tCards = buildSolariDrumCards(
      curT,
      tensCardsCount,
      tensDelay,
      tensBudget,
      start,
      end,
      targetP,
      maxControlP,
    );
    const oCards = buildSolariDrumCards(
      curO,
      onesCardsCount,
      onesDelay,
      budgetSec,
      start,
      end,
      targetP,
      maxControlP,
    );

    const onesFinishesLast =
      oCards.length > 0 &&
      (tCards.length === 0 ||
        oCards[oCards.length - 1].releaseAtSec + oCards[oCards.length - 1].flightSec >=
          tCards[tCards.length - 1].releaseAtSec + tCards[tCards.length - 1].flightSec);

    if (tCards.length > 0) {
      const st = tensDrumRef.current;
      st.active = true;
      st.elapsed = 0;
      st.direction = dir;
      st.finalDelta = delta;
      st.playSound = playSound;
      st.latchOnComplete = ceremonial && !onesFinishesLast;
      st.queue = tCards;
      st.nextQueueIdx = 0;
      st.nextSlotToggle = 0;
    }

    if (oCards.length > 0) {
      const st = onesDrumRef.current;
      st.active = true;
      st.elapsed = 0;
      st.direction = dir;
      st.finalDelta = delta;
      st.playSound = playSound;
      st.latchOnComplete = ceremonial && onesFinishesLast;
      st.queue = oCards;
      st.nextQueueIdx = 0;
      st.nextSlotToggle = 0;
    }
  };

  // Keep hover cursor and target beam strictly clean across mode transitions
  useEffect(() => {
    if (!canTargetBoss && !canClickToInspect && isHoveredRef.current) {
      isHoveredRef.current = false;
      setHoveredMode('none');
      onHoverTarget?.(null);
      document.body.style.cursor = 'auto';
    } else if (!canTargetBoss && isHoveredRef.current && hoveredMode === 'target') {
      onHoverTarget?.(null);
      setHoveredMode(canClickToInspect ? 'inspect' : 'none');
      document.body.style.cursor = canClickToInspect ? 'pointer' : 'auto';
    }
  }, [canTargetBoss, canClickToInspect, hoveredMode, onHoverTarget]);

  useEffect(() => {
    return () => {
      if (isHoveredRef.current) {
        isHoveredRef.current = false;
        onHoverTarget?.(null);
        document.body.style.cursor = 'auto';
      }
    };
  }, [onHoverTarget]);

  // Initial mount & silent reset snap
  useEffect(() => {
    if (!mountedRef.current || silentInit || lastSilentKeyRef.current !== silentResetKey) {
      mountedRef.current = true;
      lastSilentKeyRef.current = silentResetKey;
      lastTurnStartPropRef.current = turnStartBossPower;
      const snapVal =
        deferMidTurnFlap && !isShattered && turnStartBossPower !== undefined
          ? clampPower(turnStartBossPower)
          : clampedP;
      snapSplitFlapToValue(snapVal);
      prevSubturnPropRef.current = subturn;
      nixieAnimRef.current.active = false;
      nixieAnimRef.current.ignited = true;
      nixieAnimRef.current.trailAlpha = 0;
      if (waveTrailMeshRef.current) waveTrailMeshRef.current.visible = false;
      setWaveFilamentDigit(subturn, false);
      nixieFlareRef.current = 0;
      // Reset nonce guards cleanly on silent reset (0 when cleared, current nonce if already queued)
      lastFlapNonceRef.current = flapTrigger ? flapTrigger.nonce : 0;
      lastNixieNonceRef.current = nixieTrigger ? nixieTrigger.nonce : 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [silentInit, silentResetKey]);

  // Keep stationary split-flap oil-zone colors synced if stage thresholds (targetP / maxControlP) change
  useEffect(() => {
    if (!mountedRef.current) return;
    if (tensDrumRef.current.active || onesDrumRef.current.active) return;
    const desiredSev = getSeverityForPower(displayedPowerRef.current, targetP, maxControlP);
    if (tensDrumRef.current.severity !== desiredSev) {
      snapDrumToDigit('tens', tensDrumRef.current.staticBottomDigit, desiredSev);
    }
    if (onesDrumRef.current.severity !== desiredSev) {
      snapDrumToDigit('ones', onesDrumRef.current.staticBottomDigit, desiredSev);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetP, maxControlP]);

  useEffect(() => {
    if (damageNonce > 0) {
      const noMotion = reducedMotion || isGlobalReducedMotion();
      if (!noMotion) damageTimerRef.current = 0.28;
    }
  }, [damageNonce, reducedMotion]);

  useEffect(() => {
    const wasShattered = prevShatteredRef.current;
    prevShatteredRef.current = isShattered;
    const noMotion = reducedMotion || isGlobalReducedMotion();
    if (!wasShattered && isShattered && !noMotion) {
      shatterSputterRef.current = 0.62;
      shatterRecoilRef.current = 0.36;
    } else if (!isShattered) {
      shatterSputterRef.current = 0;
      shatterRecoilRef.current = 0;
    }
  }, [isShattered, reducedMotion]);

  // Step 6a: Ceremonial Turn-End Left Solari Split-Flap Cascade Trigger (turn-start -> turn-end!)
  // Note: beatCompiler already scales flapTrigger.durationMs by sequencer speed (1x / 2x) — do NOT double-divide!
  useEffect(() => {
    if (!flapTrigger || flapTrigger.nonce <= lastFlapNonceRef.current) return;
    lastFlapNonceRef.current = flapTrigger.nonce;
    if (silentInit) {
      snapSplitFlapToValue(flapTrigger.toPower);
      return;
    }

    const noMotion = reducedMotion || isGlobalReducedMotion();
    const fromP = clampPower(flapTrigger.fromPower);
    const toP = clampPower(flapTrigger.toPower);

    if (noMotion) {
      snapSplitFlapToValue(toP);
      ledSurgeRef.current = 1.25;
      audioDirector.playSplitFlapLatch(toP - fromP);
      return;
    }

    const isCheckOnly = Boolean(flapTrigger.checkPulseOnly) || fromP === toP;
    const budgetSec = Math.max(isCheckOnly ? 0.18 : 0.38, flapTrigger.durationMs / 1000);
    launchSolariCascade(fromP, toP, budgetSec, true, true, isCheckOnly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flapTrigger, reducedMotion, silentInit]);

  // Mid-turn split-flap sync:
  // - When deferMidTurnFlap is TRUE & !isShattered: hold at turnStartBossPower during PLAYER_ACTION
  //   (only snap silently if turnStartBossPower itself resets between turns while idle).
  // - When isShattered becomes TRUE (mid-turn victory shatter) or deferMidTurnFlap is FALSE: update live!
  useEffect(() => {
    if (!mountedRef.current || silentInit) {
      const snapVal =
        deferMidTurnFlap && !isShattered && turnStartBossPower !== undefined
          ? clampPower(turnStartBossPower)
          : clampedP;
      snapSplitFlapToValue(snapVal);
      lastTurnStartPropRef.current = turnStartBossPower;
      return;
    }

    if (deferMidTurnFlap && !isShattered) {
      if (
        turnStartBossPower !== undefined &&
        lastTurnStartPropRef.current !== turnStartBossPower
      ) {
        lastTurnStartPropRef.current = turnStartBossPower;
        const startClamped = clampPower(turnStartBossPower);
        const drumsIdle = !tensDrumRef.current.active && !onesDrumRef.current.active;
        if (drumsIdle && targetPowerRef.current !== startClamped) {
          snapSplitFlapToValue(startClamped);
        }
      }
      return;
    }

    lastTurnStartPropRef.current = turnStartBossPower;
    if (targetPowerRef.current === clampedP) return;
    const noMotion = reducedMotion || isGlobalReducedMotion();
    if (noMotion) {
      snapSplitFlapToValue(clampedP);
      return;
    }
    const prevDisplayed = targetPowerRef.current;
    launchSolariCascade(prevDisplayed, clampedP, 0.36, true, false, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clampedP, deferMidTurnFlap, turnStartBossPower, isShattered, reducedMotion, silentInit]);

  // Step 6b: Ceremonial Right Burroughs Nixie Slot-Machine & Glow-Discharge Ignition Trigger
  // Note: beatCompiler already scales nixieTrigger.durationMs by sequencer speed (1x / 2x) — do NOT double-divide!
  useEffect(() => {
    if (!nixieTrigger || nixieTrigger.nonce <= lastNixieNonceRef.current) return;
    lastNixieNonceRef.current = nixieTrigger.nonce;
    if (silentInit) {
      prevSubturnPropRef.current = nixieTrigger.toSubturn;
      setWaveFilamentDigit(nixieTrigger.toSubturn, false);
      return;
    }

    const noMotion = reducedMotion || isGlobalReducedMotion();
    const fromDigit = nixieTrigger.fromSubturn;
    const toDigit = nixieTrigger.toSubturn;

    // Final turn (3/3 with no turn transition): keep the 3/3 Nixie display steady and lit without switching animation
    if (fromDigit >= 3 && toDigit >= 3) {
      prevSubturnPropRef.current = toDigit;
      nixieAnimRef.current.active = false;
      nixieAnimRef.current.ignited = true;
      setWaveFilamentDigit(toDigit, false);
      return;
    }

    if (noMotion) {
      prevSubturnPropRef.current = toDigit;
      setWaveFilamentDigit(toDigit, false);
      nixieFlareRef.current = 1.0;
      audioDirector.playNixieIgnite({
        waveNumber: toDigit,
        surgeOnly: nixieTrigger.surgeOnly,
        shattered: isShattered,
      });
      return;
    }

    const durSec = Math.max(0.45, nixieTrigger.durationMs / 1000);
    prevSubturnPropRef.current = toDigit;
    setWaveFilamentDigit(fromDigit, false);
    nixieAnimRef.current = {
      active: true,
      elapsed: 0,
      durationSec: durSec,
      fromDigit,
      toDigit,
      surgeOnly: Boolean(nixieTrigger.surgeOnly),
      lastSlotIdx: -1,
      ignited: false,
      currentWireDigit: fromDigit,
      trailDigit: fromDigit,
      trailAlpha: 0,
    };
    audioDirector.playNixieRelayStep(0, 9);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nixieTrigger, reducedMotion, silentInit, isShattered]);

  // Fallback sync when subturn changes outside ceremonial nixieTrigger
  useEffect(() => {
    if (!mountedRef.current || silentInit) {
      prevSubturnPropRef.current = subturn;
      setWaveFilamentDigit(subturn, false);
      return;
    }
    if (prevSubturnPropRef.current !== subturn) {
      prevSubturnPropRef.current = subturn;
      if (!nixieAnimRef.current.active || nixieAnimRef.current.toDigit !== subturn) {
        nixieAnimRef.current.active = false;
        nixieAnimRef.current.ignited = true;
        setWaveFilamentDigit(subturn, false);
        nixieFlareRef.current = 0.85;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subturn, silentInit]);

  // Per-frame physics updater for one Solari split-flap drum (zero heap allocations)
  const stepDrumPhysics = (st: DrumScheduleState, dt: number): boolean => {
    if (!st.active) return false;
    const bind = getDrumBindings(st.drum);
    st.elapsed += dt;

    while (st.nextQueueIdx < st.queue.length && st.elapsed >= st.queue[st.nextQueueIdx].releaseAtSec) {
      const card = st.queue[st.nextQueueIdx++];
      const slotIdx = st.nextSlotToggle;
      st.nextSlotToggle = slotIdx === 0 ? 1 : 0;

      const leaf = st.leaves[slotIdx];
      if (leaf.active) {
        const oldGlyph = String(leaf.toDigit) as ScoreDigit;
        st.staticBottomDigit = leaf.toDigit;
        st.severity = leaf.toSeverity;
        applyFlapAppearance(
          bind.staticBottom,
          textures.flaps[leaf.toSeverity][oldGlyph].bottom,
          leaf.toSeverity,
        );
      }

      const fromGlyph = String(card.fromDigit) as ScoreDigit;
      const toGlyph = String(card.toDigit) as ScoreDigit;

      st.staticTopDigit = card.toDigit;
      applyFlapAppearance(
        bind.staticTop,
        textures.flaps[card.toSeverity][toGlyph].top,
        card.toSeverity,
      );

      applyFlapAppearance(
        bind.leafFronts[slotIdx],
        textures.flaps[card.fromSeverity][fromGlyph].top,
        card.fromSeverity,
      );
      applyFlapAppearance(
        bind.leafBacks[slotIdx],
        textures.flaps[card.toSeverity][toGlyph].bottom,
        card.toSeverity,
      );

      leaf.active = true;
      leaf.fromDigit = card.fromDigit;
      leaf.toDigit = card.toDigit;
      leaf.fromSeverity = card.fromSeverity;
      leaf.toSeverity = card.toSeverity;
      leaf.elapsed = 0;
      leaf.flightSec = card.flightSec;
      leaf.impactFired = false;
      leaf.isFinal = card.isFinal;
      leaf.stepIndex = card.stepIndex;
      leaf.totalSteps = card.totalSteps;

      const leafGroup = bind.leafRefs[slotIdx].current;
      if (leafGroup) {
        leafGroup.visible = true;
        leafGroup.rotation.x = 0;
        leafGroup.position.z = 0.008;
      }
      const otherRef = bind.leafRefs[slotIdx === 0 ? 1 : 0].current;
      if (otherRef) {
        otherRef.position.z = 0.0045;
      }

      bind.pawlKickRef.current = 1.0;
      bind.stackAngleRef.current += (Math.PI * 2) / DRUM_BLADE_COUNT;
      gearVelRef.current = Math.max(gearVelRef.current, card.isFinal ? 5.4 : 11.8);
    }

    let anyLeafRunning = false;
    let maxShadowStrength = 0;
    let shadowSlideFrac = 0;

    for (let s = 0; s < 2; s++) {
      const leaf = st.leaves[s];
      const grp = bind.leafRefs[s].current;
      if (!leaf.active || !grp) continue;

      leaf.elapsed += dt;
      const u = Math.min(1, leaf.elapsed / Math.max(0.06, leaf.flightSec));
      const angle = evaluateSolariLeafAngle(u, leaf.isFinal);
      grp.rotation.x = angle;

      const frontShade = 0.56 + 0.44 * Math.max(0, Math.cos(angle));
      const backShade = 0.52 + 0.48 * Math.max(0, -Math.cos(angle));
      bind.leafFronts[s].color.setRGB(frontShade, frontShade, frontShade);
      bind.leafBacks[s].color.setRGB(backShade, backShade, backShade);

      if (angle > 0.14 && angle < Math.PI - 0.10) {
        const sh = Math.sin(angle);
        if (sh > maxShadowStrength) {
          maxShadowStrength = sh;
          shadowSlideFrac = angle / Math.PI;
        }
      }

      // Exact Solari card-on-card impact moment (u >= 0.76) -> ASMR clack + LED & stationary-drum zone commit!
      if (!leaf.impactFired && u >= 0.76) {
        leaf.impactFired = true;
        cabinetFlapKickRef.current = Math.min(1.4, cabinetFlapKickRef.current + (leaf.isFinal ? 1.15 : 0.62));
        if (leaf.isFinal && st.latchOnComplete) {
          // Switch LED severity color right as the ceremonial final card slams onto the new score!
          displayedPowerRef.current = targetPowerRef.current;
          ledSurgeRef.current = 1.5;
          // If only one drum flipped across a zone threshold (e.g. 27 Red -> 25 Ochre), sync the stationary drum now!
          const otherDrum: 'tens' | 'ones' = st.drum === 'tens' ? 'ones' : 'tens';
          const otherSt = otherDrum === 'tens' ? tensDrumRef.current : onesDrumRef.current;
          const endSev = getSeverityForPower(targetPowerRef.current, targetP, maxControlP);
          if (!otherSt.active && otherSt.severity !== endSev) {
            snapDrumToDigit(otherDrum, otherSt.staticBottomDigit, endSev);
          }
        }
        if (st.playSound) {
          audioDirector.playSplitFlap({
            direction: st.direction,
            stepIndex: leaf.stepIndex,
            totalSteps: leaf.totalSteps,
            drum: st.drum,
            level: leaf.isFinal ? 1.0 : undefined,
          });
        }
      }

      if (u >= 1) {
        leaf.active = false;
        grp.visible = false;
        grp.rotation.x = 0;
        bind.leafFronts[s].color.setRGB(1, 1, 1);
        bind.leafBacks[s].color.setRGB(1, 1, 1);

        const toGlyph = String(leaf.toDigit) as ScoreDigit;
        st.staticBottomDigit = leaf.toDigit;
        st.severity = leaf.toSeverity;
        applyFlapAppearance(
          bind.staticBottom,
          textures.flaps[leaf.toSeverity][toGlyph].bottom,
          leaf.toSeverity,
        );

        if (leaf.isFinal && st.latchOnComplete) {
          displayedPowerRef.current = targetPowerRef.current;
          ledSurgeRef.current = Math.max(ledSurgeRef.current, 1.35);
          if (st.playSound) {
            audioDirector.playSplitFlapLatch(st.finalDelta);
          }
        }
      } else {
        anyLeafRunning = true;
      }
    }

    bind.shadowMat.opacity = maxShadowStrength * 0.66;
    if (bind.shadowRef.current) {
      bind.shadowRef.current.scale.y = 0.45 + 0.55 * shadowSlideFrac;
      bind.shadowRef.current.position.y = -FLAP_HALF_H * (0.28 + 0.22 * shadowSlideFrac);
    }

    if (!anyLeafRunning && st.nextQueueIdx >= st.queue.length) {
      st.active = false;
      bind.shadowMat.opacity = 0;
      return false;
    }
    return true;
  };

  // Main per-frame update loop (zero heap allocations!)
  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const noMotion = reducedMotion || isGlobalReducedMotion();

    // -----------------------------------------------------------------------
    // 1. Body damage recoil, shatter tilt & tactile Solari impact micro-shudder
    // -----------------------------------------------------------------------
    if (damageTimerRef.current > 0) damageTimerRef.current = Math.max(0, damageTimerRef.current - dt);
    if (shatterRecoilRef.current > 0) shatterRecoilRef.current = Math.max(0, shatterRecoilRef.current - dt);
    if (shatterSputterRef.current > 0) shatterSputterRef.current = Math.max(0, shatterSputterRef.current - dt);
    if (cabinetFlapKickRef.current > 0) {
      cabinetFlapKickRef.current = Math.max(0, cabinetFlapKickRef.current - dt * 13.5);
    }
    if (ledSurgeRef.current > 0) ledSurgeRef.current = Math.max(0, ledSurgeRef.current - dt * 2.8);

    if (rootGroupRef.current) {
      const dmgShake =
        !noMotion && damageTimerRef.current > 0
          ? Math.sin(t * 78) * 0.052 * (damageTimerRef.current / 0.28)
          : 0;
      const shatterShake =
        !noMotion && shatterRecoilRef.current > 0
          ? Math.sin(t * 95) * 0.072 * (shatterRecoilRef.current / 0.36)
          : 0;
      rootGroupRef.current.position.x = ANCHOR_POSITIONS.enemyHq[0] + dmgShake + shatterShake;
    }

    if (bodyTiltGroupRef.current) {
      const targetRotZ = isShattered ? -0.042 : 0;
      const flapKickRotX =
        !noMotion && cabinetFlapKickRef.current > 0 ? cabinetFlapKickRef.current * 0.0085 : 0;
      const targetRotX = (isShattered ? 0.024 : 0) + flapKickRotX;
      const dmgKickZ =
        !noMotion && damageTimerRef.current > 0
          ? Math.sin(t * 54) * 0.024 * (damageTimerRef.current / 0.28)
          : 0;
      if (noMotion) {
        bodyTiltGroupRef.current.rotation.z = targetRotZ;
        bodyTiltGroupRef.current.rotation.x = targetRotX;
      } else {
        bodyTiltGroupRef.current.rotation.z =
          THREE.MathUtils.damp(bodyTiltGroupRef.current.rotation.z, targetRotZ, 9, dt) + dmgKickZ;
        bodyTiltGroupRef.current.rotation.x = THREE.MathUtils.damp(
          bodyTiltGroupRef.current.rotation.x,
          targetRotX,
          16,
          dt,
        );
      }
    }

    // -----------------------------------------------------------------------
    // 2. Left Solari Dual-Drum Kinematics, Zero-Delta Check-Pulse & Meshing Gears
    // -----------------------------------------------------------------------
    const tensRunning = stepDrumPhysics(tensDrumRef.current, dt);
    const onesRunning = stepDrumPhysics(onesDrumRef.current, dt);
    const anyDrumRunning = tensRunning || onesRunning;

    // Guarantee displayedPowerRef and BOTH drums' oil-zone colors sync cleanly once any cascade finishes
    if (!anyDrumRunning) {
      if (displayedPowerRef.current !== targetPowerRef.current) {
        displayedPowerRef.current = targetPowerRef.current;
      }
      const settledSev = getSeverityForPower(displayedPowerRef.current, targetP, maxControlP);
      if (tensDrumRef.current.severity !== settledSev) {
        snapDrumToDigit('tens', tensDrumRef.current.staticBottomDigit, settledSev);
      }
      if (onesDrumRef.current.severity !== settledSev) {
        snapDrumToDigit('ones', onesDrumRef.current.staticBottomDigit, settledSev);
      }
    }

    // Dignified mechanical check-pulse (for net-0 turn-end verification: gear twitch + pawl taps + LED shimmer)
    const cp = checkPulseRef.current;
    if (cp.active) {
      cp.elapsed += dt;
      const cpu = Math.min(1, cp.elapsed / Math.max(0.16, cp.durationSec));
      if (!cp.tensClicked && cpu >= 0.15) {
        cp.tensClicked = true;
        tensPawlKickRef.current = 0.72;
        cabinetFlapKickRef.current = Math.max(cabinetFlapKickRef.current, 0.35);
      }
      if (!cp.onesClicked && cpu >= 0.36) {
        cp.onesClicked = true;
        onesPawlKickRef.current = 0.78;
        cabinetFlapKickRef.current = Math.max(cabinetFlapKickRef.current, 0.42);
      }
      if (!cp.latched && cpu >= 0.56) {
        cp.latched = true;
        gearVelRef.current = -1.65; // crisp brass detent rebound kickback
        ledSurgeRef.current = Math.max(ledSurgeRef.current, 1.15);
        if (cp.playSound) audioDirector.playSplitFlapLatch(0);
      }
      if (cpu >= 1) {
        cp.active = false;
      }
    }

    if (!anyDrumRunning && isShattered && onesLeaf0Ref.current && !noMotion) {
      if (!onesLeaf0Ref.current.visible) {
        applyFlapAppearance(mats.onesLeafFronts[0], textures.flaps.safe['0'].top, 'safe');
        applyFlapAppearance(mats.onesLeafBacks[0], textures.flaps.safe['0'].bottom, 'safe');
        mats.onesLeafFronts[0].color.setRGB(1, 1, 1);
        mats.onesLeafBacks[0].color.setRGB(1, 1, 1);
        onesLeaf0Ref.current.visible = true;
      }
      onesLeaf0Ref.current.rotation.x = THREE.MathUtils.damp(onesLeaf0Ref.current.rotation.x, 0.44, 6, dt);
    }

    if (anyDrumRunning) {
      gearVelRef.current = THREE.MathUtils.damp(gearVelRef.current, 9.2, 8, dt);
    } else {
      gearVelRef.current = THREE.MathUtils.damp(gearVelRef.current, 0, 12, dt);
    }
    gearAngleRef.current += gearVelRef.current * dt;
    const ga = gearAngleRef.current;

    if (leftMainGearRef.current) leftMainGearRef.current.rotation.x = ga;
    if (leftUpperPinionRef.current) leftUpperPinionRef.current.rotation.x = -ga * 1.8;
    if (leftLowerRatchetRef.current) leftLowerRatchetRef.current.rotation.x = -ga * 1.28;
    if (rightMainGearRef.current) rightMainGearRef.current.rotation.x = ga;
    if (rightUpperPinionRef.current) rightUpperPinionRef.current.rotation.x = -ga * 1.8;
    if (rightLowerIdlerRef.current) rightLowerIdlerRef.current.rotation.x = -ga * 1.28;
    if (centerGearRef.current) centerGearRef.current.rotation.x = ga * 1.38;

    if (tensStackRef.current) {
      tensStackRef.current.rotation.x = THREE.MathUtils.damp(
        tensStackRef.current.rotation.x,
        tensStackAngleRef.current,
        14,
        dt,
      );
    }
    if (onesStackRef.current) {
      onesStackRef.current.rotation.x = THREE.MathUtils.damp(
        onesStackRef.current.rotation.x,
        onesStackAngleRef.current,
        14,
        dt,
      );
    }

    if (tensPawlKickRef.current > 0) tensPawlKickRef.current = Math.max(0, tensPawlKickRef.current - dt * 7.5);
    if (onesPawlKickRef.current > 0) onesPawlKickRef.current = Math.max(0, onesPawlKickRef.current - dt * 7.5);
    if (tensPawlRef.current) {
      tensPawlRef.current.rotation.x = -Math.sin(tensPawlKickRef.current * Math.PI) * 0.34;
    }
    if (onesPawlRef.current) {
      onesPawlRef.current.rotation.x = -Math.sin(onesPawlKickRef.current * Math.PI) * 0.34;
    }

    // -----------------------------------------------------------------------
    // 3. Radiant Lower-Left 3-LED Jewel Status Panel (Synced to displayedPowerRef!)
    // -----------------------------------------------------------------------
    const shownP = displayedPowerRef.current;
    const liveSeverity: PressureSeverity =
      shownP <= targetP ? 'safe' : shownP <= maxControlP ? 'strained' : 'uncontrolled';
    const activeLedIdx: 0 | 1 | 2 | null = isShattered
      ? null
      : liveSeverity === 'safe'
        ? 0
        : liveSeverity === 'strained'
          ? 1
          : 2;

    let activePulseMul = 1.0;
    for (let i = 0; i < 3; i++) {
      const ledMat = mats.ledJewels[i];
      const coreMat = mats.ledInnerCores[i];
      const spec = LED_PALETTE[i];
      if (!ledMat || !coreMat || !spec) continue;
      if (i === activeLedIdx) {
        const baseEmissive =
          i === 2 && !noMotion
            ? 4.0 + 1.35 * (0.5 + 0.5 * Math.sin(t * 7.6))
            : i === 1 && !noMotion
              ? 3.75 + 0.55 * Math.sin(t * 3.4)
              : 3.65;
        activePulseMul =
          i === 2 && !noMotion
            ? 0.92 + 0.32 * (0.5 + 0.5 * Math.sin(t * 7.6))
            : i === 1 && !noMotion
              ? 0.95 + 0.14 * Math.sin(t * 3.4)
              : 1.0;
        ledMat.color.set(spec.lit);
        ledMat.emissive.set(spec.emissive);
        ledMat.emissiveIntensity = baseEmissive + ledSurgeRef.current * 2.1;
        ledMat.opacity = 0.68;
        coreMat.color.set(spec.core);
      } else {
        // Glossy dark-tinted glass jewel sheen when unlit (NOT flat dead matte!)
        ledMat.color.set(spec.dim);
        ledMat.emissive.set(spec.dimEmissive);
        ledMat.emissiveIntensity = 0.16;
        ledMat.opacity = 0.94;
        coreMat.color.set(spec.dim);
      }
    }

    if (ledHaloCoreRef.current && ledHaloWideRef.current) {
      if (activeLedIdx === null) {
        ledHaloCoreRef.current.visible = false;
        ledHaloWideRef.current.visible = false;
        mats.ledHaloCore.opacity = 0;
        mats.ledHaloWide.opacity = 0;
      } else {
        const activeSpec = LED_PALETTE[activeLedIdx];
        const lx = LED_XS[activeLedIdx];
        ledHaloCoreRef.current.visible = true;
        ledHaloWideRef.current.visible = true;
        ledHaloCoreRef.current.position.x = lx;
        ledHaloWideRef.current.position.x = lx;

        const surge = ledSurgeRef.current;
        mats.ledHaloCore.color.set(activeSpec.core);
        mats.ledHaloCore.opacity = Math.min(1.0, (0.78 * activePulseMul) + surge * 0.25);

        mats.ledHaloWide.color.set(activeSpec.halo);
        mats.ledHaloWide.opacity = Math.min(0.98, (0.68 * activePulseMul) + surge * 0.34);

        const haloScale = 1.0 + surge * 0.32 + (activePulseMul - 1.0) * 0.28;
        ledHaloWideRef.current.scale.set(haloScale, haloScale, 1);
      }
    }

    // Real localized colored pointLight spilling unmistakably onto brass bezel, fascia & mahogany lip!
    if (ledGlowLightRef.current) {
      if (activeLedIdx === null) {
        ledGlowLightRef.current.intensity = 0;
      } else {
        const activeSpec = LED_PALETTE[activeLedIdx];
        ledGlowLightRef.current.position.x = LED_XS[activeLedIdx];
        ledGlowLightRef.current.color.set(activeSpec.light);
        const baseIntensity = activeLedIdx === 2 ? 1.72 : activeLedIdx === 1 ? 1.52 : 1.44;
        ledGlowLightRef.current.intensity = baseIntensity * activePulseMul + ledSurgeRef.current * 1.15;
      }
    }

    // -----------------------------------------------------------------------
    // 4. Right Burroughs/IN-18 Nixie Tube 3D Depth-Stack Slot-Machine & 3-Layer HV Glow Discharge
    // -----------------------------------------------------------------------
    nixieFlareRef.current *= Math.exp(-4.6 * dt);
    const nx = nixieAnimRef.current;
    if (nx.trailAlpha > 0) {
      nx.trailAlpha = Math.max(0, nx.trailAlpha - dt * 8.5);
      mats.waveTrailCore.opacity = nx.trailAlpha * 0.58;
      if (nx.trailAlpha <= 0.01 && waveTrailMeshRef.current) {
        waveTrailMeshRef.current.visible = false;
      }
    }

    let wavePowerMul = 1.0;
    let staticPowerMul = 1.0;
    let igniteFlash = 0;

    if (nx.active) {
      nx.elapsed += dt;
      const u = Math.min(1, nx.elapsed / Math.max(0.45, nx.durationSec));

      if (nx.surgeOnly) {
        if (u < 0.16) {
          const p = u / 0.16;
          wavePowerMul = Math.max(0.08, (1 - p * 0.9) * (0.55 + 0.45 * Math.sin(t * 110)));
          staticPowerMul = 0.78 + 0.15 * Math.sin(t * 88);
        } else if (u < 0.58) {
          const p = (u - 0.16) / 0.42;
          let slotIdx = 0;
          for (let i = SURGE_STEP_THRESHOLDS.length - 1; i >= 0; i--) {
            if (p >= SURGE_STEP_THRESHOLDS[i]) {
              slotIdx = i;
              break;
            }
          }
          if (slotIdx !== nx.lastSlotIdx) {
            nx.lastSlotIdx = slotIdx;
            setWaveFilamentDigit(SURGE_SLOT_DIGITS[slotIdx], true);
            audioDirector.playNixieRelayStep(slotIdx + 1, SURGE_SLOT_DIGITS.length + 1);
          }
          wavePowerMul = 0.74 + 0.36 * Math.abs(Math.sin(t * 92));
          staticPowerMul = 0.86;
          igniteFlash = 0.25;
        } else {
          if (!nx.ignited) {
            nx.ignited = true;
            setWaveFilamentDigit(nx.toDigit, true);
            nixieFlareRef.current = 1.25;
            audioDirector.playNixieIgnite({
              waveNumber: nx.toDigit,
              surgeOnly: true,
              shattered: isShattered,
            });
          }
          const postU = (u - 0.58) / 0.42;
          igniteFlash = Math.exp(-postU * 3.8);
          const settleHum = postU < 0.38 ? 0.93 + 0.13 * Math.sin(t * 60 * Math.PI * 0.5) : 1.0;
          wavePowerMul = (1.05 + 0.72 * igniteFlash) * settleHum;
          staticPowerMul = (1.05 + 0.52 * igniteFlash) * settleHum;
        }
      } else {
        if (u < 0.14) {
          const p = u / 0.14;
          wavePowerMul = Math.max(0.05, (1 - p) * (0.5 + 0.5 * Math.sin(t * 125)));
          staticPowerMul = 0.90;
        } else if (u < 0.64) {
          const p = (u - 0.14) / 0.50;
          let slotIdx = 0;
          for (let i = SLOT_STEP_THRESHOLDS.length - 1; i >= 0; i--) {
            if (p >= SLOT_STEP_THRESHOLDS[i]) {
              slotIdx = i;
              break;
            }
          }
          if (slotIdx !== nx.lastSlotIdx) {
            nx.lastSlotIdx = slotIdx;
            let candidate: number = SLOT_MACHINE_DIGITS[slotIdx];
            if (slotIdx === SLOT_MACHINE_DIGITS.length - 1 && candidate === nx.toDigit) {
              candidate = (candidate + 3) % 10;
            }
            setWaveFilamentDigit(candidate, true);
            audioDirector.playNixieRelayStep(slotIdx + 1, SLOT_MACHINE_DIGITS.length + 1);
          }
          wavePowerMul = 0.78 + 0.38 * Math.abs(Math.sin(t * 86));
          staticPowerMul = 0.88 + 0.04 * Math.sin(t * 64);
          igniteFlash = 0.22 + 0.18 * p;
        } else {
          if (!nx.ignited) {
            nx.ignited = true;
            setWaveFilamentDigit(nx.toDigit, true);
            nixieFlareRef.current = 1.35;
            audioDirector.playNixieIgnite({
              waveNumber: nx.toDigit,
              surgeOnly: false,
              shattered: isShattered,
            });
          }
          const postU = (u - 0.64) / 0.36;
          igniteFlash = Math.exp(-postU * 3.6);
          const microSettle = postU < 0.42 ? 0.92 + 0.14 * Math.sin(postU * 26) : 1.0;
          wavePowerMul = (1.06 + 0.82 * igniteFlash) * microSettle;
          staticPowerMul = 1.0 + 0.28 * igniteFlash;
        }
      }

      if (u >= 1) {
        nx.active = false;
        setWaveFilamentDigit(nx.toDigit, false);
      }
    }

    if (isShattered) {
      let spark = 0;
      if (!noMotion && shatterSputterRef.current > 0) {
        const rem = shatterSputterRef.current / 0.62;
        const burst = Math.sin(t * 68) * Math.sin(t * 143 + 1.1);
        spark = burst > 0.36 ? rem * 0.92 : 0;
      }
      if (spark > 0.01) {
        mats.waveCore.color.lerpColors(UNLIT_FILAMENT_COLOR, SPARK_FILAMENT_COLOR, spark);
        mats.staticNixieCore.color.lerpColors(UNLIT_FILAMENT_COLOR, SPARK_FILAMENT_COLOR, spark * 0.8);
        mats.waveSheath.uniforms.uOpacity.value = 0.68 * spark;
        mats.waveCorona.uniforms.uOpacity.value = 0.30 * spark;
        mats.staticNixieSheath.uniforms.uOpacity.value = 0.54 * spark;
        mats.staticNixieCorona.uniforms.uOpacity.value = 0.24 * spark;
        mats.waveHaze.uniforms.uPower.value = 0.72 * spark;
        mats.slashHaze.uniforms.uPower.value = 0.48 * spark;
        mats.totalHaze.uniforms.uPower.value = 0.58 * spark;
        mats.glassBulb.uniforms.uNeonPower.value = 0.7 * spark;
        mats.shroudBounce.opacity = 0.24 * spark;
        if (nixieGlowLightRef.current) nixieGlowLightRef.current.intensity = 1.2 * spark;
      } else {
        mats.waveCore.color.copy(UNLIT_FILAMENT_COLOR);
        mats.staticNixieCore.color.copy(UNLIT_FILAMENT_COLOR);
        mats.waveSheath.uniforms.uOpacity.value = 0;
        mats.waveCorona.uniforms.uOpacity.value = 0;
        mats.staticNixieSheath.uniforms.uOpacity.value = 0;
        mats.staticNixieCorona.uniforms.uOpacity.value = 0;
        mats.waveHaze.uniforms.uPower.value = 0;
        mats.slashHaze.uniforms.uPower.value = 0;
        mats.totalHaze.uniforms.uPower.value = 0;
        mats.glassBulb.uniforms.uNeonPower.value = 0.0;
        mats.shroudBounce.opacity = 0;
        if (nixieGlowLightRef.current) nixieGlowLightRef.current.intensity = 0;
      }
      mats.waveHaze.uniforms.uFlare.value = 0;
      mats.slashHaze.uniforms.uFlare.value = 0;
      mats.totalHaze.uniforms.uFlare.value = 0;
    } else {
      const gentleHum = noMotion ? 1.0 : 0.97 + 0.03 * Math.sin(t * 2.8);
      const hoverBoost = hoveredMode === 'target' && canTargetBoss ? 1.12 : 1.0;

      mats.waveCore.color.lerpColors(NIXIE_WARM_CORE, NIXIE_IGNITE_CORE, Math.min(1, igniteFlash));
      mats.staticNixieCore.color.lerpColors(
        NIXIE_WARM_CORE,
        NIXIE_IGNITE_CORE,
        Math.min(1, igniteFlash * 0.48),
      );
      mats.waveSheath.uniforms.uColor.value.lerpColors(
        NIXIE_SHEATH_COLOR,
        NIXIE_IGNITE_SHEATH,
        Math.min(1, igniteFlash),
      );
      mats.waveSheath.uniforms.uOpacity.value = Math.min(0.98, 0.72 * wavePowerMul * gentleHum * hoverBoost);
      mats.waveCorona.uniforms.uColor.value.lerpColors(
        NIXIE_CORONA_COLOR,
        NIXIE_IGNITE_CORONA,
        Math.min(1, igniteFlash),
      );
      mats.waveCorona.uniforms.uOpacity.value = Math.min(0.62, 0.32 * wavePowerMul * gentleHum * hoverBoost);

      mats.staticNixieSheath.uniforms.uColor.value.copy(NIXIE_SHEATH_COLOR);
      mats.staticNixieSheath.uniforms.uOpacity.value = Math.min(
        0.92,
        0.66 * staticPowerMul * gentleHum * hoverBoost,
      );
      mats.staticNixieCorona.uniforms.uColor.value.copy(NIXIE_CORONA_COLOR);
      mats.staticNixieCorona.uniforms.uOpacity.value = Math.min(
        0.54,
        0.28 * staticPowerMul * gentleHum * hoverBoost,
      );

      mats.waveHaze.uniforms.uPower.value = 0.96 * wavePowerMul * gentleHum * hoverBoost;
      mats.waveHaze.uniforms.uFlare.value = Math.max(nixieFlareRef.current, igniteFlash * 0.95);
      mats.slashHaze.uniforms.uPower.value = 0.76 * staticPowerMul * gentleHum * hoverBoost;
      mats.slashHaze.uniforms.uFlare.value = nixieFlareRef.current * 0.45;
      mats.totalHaze.uniforms.uPower.value = 0.90 * staticPowerMul * gentleHum * hoverBoost;
      mats.totalHaze.uniforms.uFlare.value = nixieFlareRef.current * 0.45;

      mats.glassBulb.uniforms.uNeonPower.value =
        Math.min(1.5, (0.88 + 0.55 * Math.max(nixieFlareRef.current, igniteFlash)) * gentleHum);

      mats.shroudBounce.opacity = Math.min(
        0.74,
        (0.26 + 0.36 * Math.max(nixieFlareRef.current, igniteFlash)) * gentleHum,
      );
      if (nixieGlowLightRef.current) {
        nixieGlowLightRef.current.intensity =
          (0.62 + 2.05 * Math.max(nixieFlareRef.current * 0.85, igniteFlash)) *
          Math.max(0.25, wavePowerMul * 0.5 + 0.5) *
          gentleHum;
      }
    }

    // Hover brass gleam: strong antique gold when combat-targeting, subtle warm polish when hovering to inspect
    if (hoveredMode === 'target' && canTargetBoss) {
      mats.brassBright.emissive.setHex(0x6b4512);
      mats.brassBright.emissiveIntensity = 0.38;
    } else if (hoveredMode === 'inspect' && canClickToInspect) {
      mats.brassBright.emissive.setHex(0x4a310e);
      mats.brassBright.emissiveIntensity = 0.22;
    } else {
      mats.brassBright.emissive.setHex(0x000000);
      mats.brassBright.emissiveIntensity = 0;
    }
  });

  return (
    <group ref={rootGroupRef} position={ANCHOR_POSITIONS.enemyHq} scale={1.08} name="v4_2_crisis_statue">
      {/* Lightweight invisible hitbox supporting Boss Targeting, Click-to-Inspect, and Close-Up Click Absorption */}
      <mesh
        position={[0.02, 0.54, 0]}
        visible={hitboxActive}
        raycast={hitboxActive ? DEFAULT_MESH_RAYCAST : NOOP_RAYCAST}
        onClick={(e) => {
          if (canTargetBoss) {
            e.stopPropagation();
            onTargetBoss();
          } else if (canClickToInspect) {
            e.stopPropagation();
            onInspectEnemyHq?.();
          } else if (absorbCloseupClick) {
            e.stopPropagation();
          }
        }}
        onPointerOver={(e) => {
          if (canTargetBoss) {
            e.stopPropagation();
            isHoveredRef.current = true;
            setHoveredMode('target');
            onHoverTarget?.({ pos: ANCHOR_POSITIONS.enemyHqBeam, hostile: true });
            document.body.style.cursor = 'pointer';
          } else if (canClickToInspect) {
            e.stopPropagation();
            isHoveredRef.current = true;
            setHoveredMode('inspect');
            document.body.style.cursor = 'pointer';
          } else if (absorbCloseupClick) {
            e.stopPropagation();
            document.body.style.cursor = 'auto';
          }
        }}
        onPointerOut={() => {
          if (isHoveredRef.current) {
            isHoveredRef.current = false;
            setHoveredMode('none');
            if (canTargetBoss) onHoverTarget?.(null);
            document.body.style.cursor = 'auto';
          }
        }}
      >
        <boxGeometry args={[2.12, 1.06, 0.88]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {/* Soft grounded contact shadow decal beneath the 4 plinth feet */}
      <mesh
        position={[0.0, 0.002, 0]}
        rotation={[-HALF_PI, 0, 0]}
        material={mats.contactShadow}
        raycast={NOOP_RAYCAST}
      >
        <planeGeometry args={[2.28, 1.02]} />
      </mesh>

      <group ref={bodyTiltGroupRef}>
        <mesh name="v42_statue_mahogany" geometry={geos.mahogany} material={mats.mahogany} castShadow receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_mahogany_dark" geometry={geos.mahoganyDark} material={mats.mahoganyDark} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_brass_aged" geometry={geos.brassAged} material={mats.brassAged} castShadow receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_brass_bright" geometry={geos.brassBright} material={mats.brassBright} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_brass_dark" geometry={geos.brassDark} material={mats.brassDark} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_cast_iron" geometry={geos.castIron} material={mats.castIron} castShadow receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_cast_iron_dark" geometry={geos.castIronDark} material={mats.castIronDark} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_steel_axles" geometry={geos.steelAxle} material={mats.steelAxle} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_nixie_ceramic" geometry={geos.ceramic} material={mats.ceramic} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh name="v42_statue_nixie_mica" geometry={geos.mica} material={mats.mica} raycast={NOOP_RAYCAST} />

        {/* LOWER TWO-TIER FRONT FASCIA: Left "CRISIS PRESSURE" + 3 Radiant Jewel LEDs | Right "STAGE" (strictly level!) */}
        <mesh position={[LOWER_LEFT_CX, PLAQUE_Y, 0.346]} material={mats.fasciaIron} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.842, 0.070]} />
        </mesh>
        <mesh position={[LOWER_LEFT_CX, LOWER_TIER_Y, 0.346]} material={mats.fasciaIron} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.842, 0.070]} />
        </mesh>
        <mesh position={[LOWER_LEFT_CX, PLAQUE_Y, 0.356]} material={mats.crisisPlaque} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.578, 0.052]} />
        </mesh>

        {/* Radiant 3-Stage Status Jewel LEDs (Inner Hot Core + Glossy Dome + Dual Optical Bloom + Real PointLight!) */}
        {LED_XS.map((lx, idx) => (
          <group key={idx} position={[lx, LOWER_TIER_Y, 0.351]}>
            {/* Incandescent inner hot filament core (toneMapped: false) */}
            <mesh position={[0, 0, 0.003]} rotation={[HALF_PI, 0, 0]} material={mats.ledInnerCores[idx]} renderOrder={1} raycast={NOOP_RAYCAST}>
              <sphereGeometry args={[0.0124, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
            </mesh>
            {/* Outer glossy clearcoated glass jewel dome */}
            <mesh rotation={[HALF_PI, 0, 0]} material={mats.ledJewels[idx]} renderOrder={2} raycast={NOOP_RAYCAST}>
              <sphereGeometry args={[0.0192, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            </mesh>
          </group>
        ))}
        {/* Dual-layer additive optical bloom halo (tight hot white-tinted center flare + wider vivid colored glow) */}
        <mesh
          ref={ledHaloWideRef}
          position={[LED_XS[0], LOWER_TIER_Y, 0.373]}
          material={mats.ledHaloWide}
          renderOrder={3}
          raycast={NOOP_RAYCAST}
        >
          <planeGeometry args={[0.168, 0.168]} />
        </mesh>
        <mesh
          ref={ledHaloCoreRef}
          position={[LED_XS[0], LOWER_TIER_Y, 0.376]}
          material={mats.ledHaloCore}
          renderOrder={4}
          raycast={NOOP_RAYCAST}
        >
          <planeGeometry args={[0.074, 0.074]} />
        </mesh>
        {/* Localized real colored pointLight casting vivid green/amber/crimson spill onto brass bezel, fascia & mahogany lip! */}
        <pointLight
          ref={ledGlowLightRef}
          position={[LED_XS[0], LOWER_TIER_Y, 0.435]}
          intensity={1.5}
          distance={0.78}
          decay={2}
          color={LED_PALETTE[0].light}
        />

        <mesh position={[LOWER_RIGHT_CX, PLAQUE_Y, 0.346]} material={mats.fasciaIron} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.632, 0.070]} />
        </mesh>
        <mesh position={[LOWER_RIGHT_CX, LOWER_TIER_Y, 0.346]} material={mats.fasciaIron} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.632, 0.070]} />
        </mesh>
        <mesh position={[LOWER_RIGHT_CX, PLAQUE_Y, 0.356]} material={mats.stagePlaque} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.376, 0.052]} />
        </mesh>

        {/* LEFT MODULE: DETAILED MECHANICAL SOLARI SPLIT-FLAP CRISIS PRESSURE CLOCK (00..99) */}
        <mesh ref={leftMainGearRef} position={[LEFT_GEAR_X, DRUM_AXLE_Y, DRUM_AXLE_Z]} geometry={geos.mainGear} material={mats.brassBright} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh ref={leftUpperPinionRef} position={[LEFT_GEAR_X, UPPER_PINION_Y, UPPER_PINION_Z]} geometry={geos.upperPinion} material={mats.brassAged} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh ref={leftLowerRatchetRef} position={[LEFT_GEAR_X, LOWER_RATCHET_Y, LOWER_RATCHET_Z]} geometry={geos.lowerRatchet} material={mats.brassAged} receiveShadow raycast={NOOP_RAYCAST} />

        <mesh ref={centerGearRef} position={[CENTER_GEAR_X, DRUM_AXLE_Y, DRUM_AXLE_Z]} geometry={geos.centerGear} material={mats.brassBright} receiveShadow raycast={NOOP_RAYCAST} />

        <mesh ref={rightMainGearRef} position={[RIGHT_GEAR_X, DRUM_AXLE_Y, DRUM_AXLE_Z]} geometry={geos.mainGear} material={mats.brassBright} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh ref={rightUpperPinionRef} position={[RIGHT_GEAR_X, UPPER_PINION_Y, UPPER_PINION_Z]} geometry={geos.upperPinion} material={mats.brassAged} receiveShadow raycast={NOOP_RAYCAST} />
        <mesh ref={rightLowerIdlerRef} position={[RIGHT_GEAR_X, LOWER_RATCHET_Y, LOWER_RATCHET_Z]} geometry={geos.lowerRatchet} material={mats.brassAged} receiveShadow raycast={NOOP_RAYCAST} />

        <mesh ref={tensPawlRef} position={[TENS_DRUM_X, 0.942, 0.246]} geometry={geos.catchPawl} material={mats.brassBright} raycast={NOOP_RAYCAST} />
        <mesh ref={onesPawlRef} position={[ONES_DRUM_X, 0.942, 0.246]} geometry={geos.catchPawl} material={mats.brassBright} raycast={NOOP_RAYCAST} />

        {/* TENS Split-Flap Drum (dense 24-blade fan + cream rims + dual overlapping leaves + moving shadow!) */}
        <group position={[TENS_DRUM_X, DRUM_AXLE_Y, DRUM_AXLE_Z]}>
          <group ref={tensStackRef}>
            <mesh geometry={geos.drumBlades} material={mats.drumBlades} castShadow receiveShadow raycast={NOOP_RAYCAST} />
            <mesh geometry={geos.drumBladeEdges} material={mats.drumBladeEdges} raycast={NOOP_RAYCAST} />
            <mesh geometry={geos.drumHubBrass} material={mats.brassAged} receiveShadow raycast={NOOP_RAYCAST} />
          </group>
          <group position={[0, 0, FLAP_FACE_Z]}>
            <mesh position={[0, FLAP_HALF_H * 0.5, 0]} material={mats.tensStaticTop} raycast={NOOP_RAYCAST}>
              <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
            </mesh>
            <mesh position={[0, -FLAP_HALF_H * 0.5, 0]} material={mats.tensStaticBottom} raycast={NOOP_RAYCAST}>
              <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
            </mesh>
            <mesh ref={tensShadowRef} position={[0, -FLAP_HALF_H * 0.5, 0.0022]} material={mats.tensShadowBottom} renderOrder={2} raycast={NOOP_RAYCAST}>
              <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
            </mesh>
            <group ref={tensLeaf0Ref} position={[0, 0, 0.006]} visible={false}>
              <mesh position={[0, FLAP_HALF_H * 0.5, 0.0018]} material={mats.tensLeafFronts[0]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
              <mesh position={[0, FLAP_HALF_H * 0.5, -0.0018]} rotation={[Math.PI, 0, 0]} material={mats.tensLeafBacks[0]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
            </group>
            <group ref={tensLeaf1Ref} position={[0, 0, 0.008]} visible={false}>
              <mesh position={[0, FLAP_HALF_H * 0.5, 0.0018]} material={mats.tensLeafFronts[1]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
              <mesh position={[0, FLAP_HALF_H * 0.5, -0.0018]} rotation={[Math.PI, 0, 0]} material={mats.tensLeafBacks[1]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
            </group>
          </group>
        </group>

        {/* ONES Split-Flap Drum (dense 24-blade fan + cream rims + dual overlapping leaves + moving shadow!) */}
        <group position={[ONES_DRUM_X, DRUM_AXLE_Y, DRUM_AXLE_Z]}>
          <group ref={onesStackRef}>
            <mesh geometry={geos.drumBlades} material={mats.drumBlades} castShadow receiveShadow raycast={NOOP_RAYCAST} />
            <mesh geometry={geos.drumBladeEdges} material={mats.drumBladeEdges} raycast={NOOP_RAYCAST} />
            <mesh geometry={geos.drumHubBrass} material={mats.brassAged} receiveShadow raycast={NOOP_RAYCAST} />
          </group>
          <group position={[0, 0, FLAP_FACE_Z]}>
            <mesh position={[0, FLAP_HALF_H * 0.5, 0]} material={mats.onesStaticTop} raycast={NOOP_RAYCAST}>
              <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
            </mesh>
            <mesh position={[0, -FLAP_HALF_H * 0.5, 0]} material={mats.onesStaticBottom} raycast={NOOP_RAYCAST}>
              <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
            </mesh>
            <mesh ref={onesShadowRef} position={[0, -FLAP_HALF_H * 0.5, 0.0022]} material={mats.onesShadowBottom} renderOrder={2} raycast={NOOP_RAYCAST}>
              <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
            </mesh>
            <group ref={onesLeaf0Ref} position={[0, 0, 0.006]} visible={false}>
              <mesh position={[0, FLAP_HALF_H * 0.5, 0.0018]} material={mats.onesLeafFronts[0]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
              <mesh position={[0, FLAP_HALF_H * 0.5, -0.0018]} rotation={[Math.PI, 0, 0]} material={mats.onesLeafBacks[0]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
            </group>
            <group ref={onesLeaf1Ref} position={[0, 0, 0.008]} visible={false}>
              <mesh position={[0, FLAP_HALF_H * 0.5, 0.0018]} material={mats.onesLeafFronts[1]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
              <mesh position={[0, FLAP_HALF_H * 0.5, -0.0018]} rotation={[Math.PI, 0, 0]} material={mats.onesLeafBacks[1]} raycast={NOOP_RAYCAST}>
                <planeGeometry args={[FLAP_W, FLAP_HALF_H]} />
              </mesh>
            </group>
          </group>
        </group>

        {/* RIGHT MODULE: HALF-ENCLOSED ROUNDED-RECTANGLE BURROUGHS NIXIE WAVE BAY ("1 / 3") */}
        <pointLight
          ref={nixieGlowLightRef}
          position={[0.565, 0.70, 0.245]}
          intensity={0.62}
          distance={1.75}
          decay={2}
          color="#ff8528"
        />

        {/* Individual warm neon bounce pools nested cleanly in front of the 3 concave curved dark-iron alcoves */}
        <mesh position={[NIXIE_WAVE_X, NIXIE_DIGIT_Y, 0.078]} material={mats.shroudBounce} renderOrder={1} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.20, 0.44]} />
        </mesh>
        <mesh position={[NIXIE_SLASH_X, NIXIE_DIGIT_Y, 0.078]} material={mats.shroudBounce} renderOrder={1} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.11, 0.38]} />
        </mesh>
        <mesh position={[NIXIE_TOTAL_X, NIXIE_DIGIT_Y, 0.078]} material={mats.shroudBounce} renderOrder={1} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[0.20, 0.44]} />
        </mesh>

        {/* Tube 0 (Left): Active Current Wave Nixie Tube (1 / 2 / 3 — 3-Layer Cold-Cathode Glow + Hex Anode Mesh!) */}
        <group position={[NIXIE_WAVE_X, 0, NIXIE_Z]}>
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.ghostStackWire} material={mats.ghostWire} raycast={NOOP_RAYCAST} />
          <mesh
            ref={waveTrailMeshRef}
            position={[0, NIXIE_DIGIT_Y, 0]}
            geometry={initialWaveDigitGeoRef.current}
            material={mats.waveTrailCore}
            visible={false}
            renderOrder={1}
            raycast={NOOP_RAYCAST}
          />
          <mesh
            ref={waveCoreMeshRef}
            position={[0, NIXIE_DIGIT_Y, 0]}
            geometry={initialWaveDigitGeoRef.current}
            material={mats.waveCore}
            raycast={NOOP_RAYCAST}
          />
          <mesh
            ref={waveSheathMeshRef}
            position={[0, NIXIE_DIGIT_Y, 0]}
            geometry={initialWaveDigitGeoRef.current}
            material={mats.waveSheath}
            renderOrder={2}
            raycast={NOOP_RAYCAST}
          />
          <mesh
            ref={waveCoronaMeshRef}
            position={[0, NIXIE_DIGIT_Y, 0]}
            geometry={initialWaveDigitGeoRef.current}
            material={mats.waveCorona}
            renderOrder={2}
            raycast={NOOP_RAYCAST}
          />
          <mesh geometry={geos.anodeCageMain} material={mats.anodeMesh} renderOrder={2} raycast={NOOP_RAYCAST} />
          <mesh geometry={geos.glassBulbMain} material={mats.glassBulb} renderOrder={3} raycast={NOOP_RAYCAST} />
          {isShattered && (
            <mesh rotation={[0, 0.24, 0]} geometry={geos.crackShellMain} material={mats.crackOverlay} renderOrder={4} raycast={NOOP_RAYCAST} />
          )}
          <mesh position={[0, NIXIE_DIGIT_Y, 0.056]} material={mats.waveHaze} renderOrder={4} raycast={NOOP_RAYCAST}>
            <planeGeometry args={[0.28, 0.40]} />
          </mesh>
        </group>

        {/* Tube 1 (Center): Slender Neon Slash '/' Indicator Tube */}
        <group position={[NIXIE_SLASH_X, 0, NIXIE_Z]}>
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.slashWire} material={mats.staticNixieCore} raycast={NOOP_RAYCAST} />
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.slashWire} material={mats.staticNixieSheath} renderOrder={2} raycast={NOOP_RAYCAST} />
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.slashWire} material={mats.staticNixieCorona} renderOrder={2} raycast={NOOP_RAYCAST} />
          <mesh geometry={geos.anodeCageSlash} material={mats.anodeMesh} renderOrder={2} raycast={NOOP_RAYCAST} />
          <mesh geometry={geos.glassBulbSlash} material={mats.glassBulb} renderOrder={3} raycast={NOOP_RAYCAST} />
          <mesh position={[0, NIXIE_DIGIT_Y, 0.038]} material={mats.slashHaze} renderOrder={4} raycast={NOOP_RAYCAST}>
            <planeGeometry args={[0.16, 0.35]} />
          </mesh>
        </group>

        {/* Tube 2 (Right): Total Waves '3' Nixie Tube (Iconic Flat-Top Burroughs '3'!) */}
        <group position={[NIXIE_TOTAL_X, 0, NIXIE_Z]}>
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.ghostStackWire} material={mats.ghostWire} raycast={NOOP_RAYCAST} />
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.digits[3]} material={mats.staticNixieCore} raycast={NOOP_RAYCAST} />
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.digits[3]} material={mats.staticNixieSheath} renderOrder={2} raycast={NOOP_RAYCAST} />
          <mesh position={[0, NIXIE_DIGIT_Y, 0]} geometry={geos.digits[3]} material={mats.staticNixieCorona} renderOrder={2} raycast={NOOP_RAYCAST} />
          <mesh geometry={geos.anodeCageMain} material={mats.anodeMesh} renderOrder={2} raycast={NOOP_RAYCAST} />
          <mesh geometry={geos.glassBulbMain} material={mats.glassBulb} renderOrder={3} raycast={NOOP_RAYCAST} />
          {isShattered && (
            <mesh rotation={[0, -0.32, 0]} geometry={geos.crackShellMain} material={mats.crackOverlay} renderOrder={4} raycast={NOOP_RAYCAST} />
          )}
          <mesh position={[0, NIXIE_DIGIT_Y, 0.056]} material={mats.totalHaze} renderOrder={4} raycast={NOOP_RAYCAST}>
            <planeGeometry args={[0.28, 0.40]} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
