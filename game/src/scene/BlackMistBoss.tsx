import type { PracticeView } from '../data/practiceDesk';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CardId, EnemyNextActionPreview, LanguageMode, OutcomeStatus } from '../engine/types';
import { createBlackMistMaterial, createBlackMistParticleMaterial } from './shaders';
import { ANCHOR_POSITIONS } from './spatialAnchors';
import { Card3D } from './Card3D';
import { getOrCreateCardTexture, getOrCreateFinalReckoningTexture } from './CardTextureCache';
import type {
  BossCurseFlingTrigger,
  BossHandSlamTrigger,
  BossHandSlamWaveItem,
  BossHandSlamWaveTrigger,
} from '../sequencer/types';

const MAX_WAVE_SLAM_CARDS = 5;

interface ActiveWaveSlamItem {
  slotIndex: number;
  delaySec: number;
  durationSec: number;
  impactRatio: number;
  useLeft: boolean;
  targetWorldRel: THREE.Vector3;
  handStarted: boolean;
  handFromWx: number;
  handFromWy: number;
  handFromWz: number;
  handFromPitch: number;
  handFromYaw: number;
  handFromRoll: number;
}

export interface BlackMistBossProps {
  bossPower: number;
  lang: LanguageMode;
  canTarget: boolean;
  /** True when Boss Crisis Pressure reaches 0 (triggers mask-shatter retreat animation when ongoing) */
  shattered?: boolean;
  outcome?: OutcomeStatus;
  reducedMotion?: boolean;
  practice?: PracticeView;
  enemyNextAction?: EnemyNextActionPreview;
  /** Hides floating side preview cards when Enemy HQ close-up / upcoming showcase takes over */
  hidePreviewCard?: boolean;
  attackNonce: number;
  curseNonce: number;
  damageNonce: number;
  loomNonce?: number;
  handSlam?: BossHandSlamTrigger | null;
  handSlamWave?: BossHandSlamWaveTrigger | null;
  curseFling?: BossCurseFlingTrigger | null;
  onTargetBoss: () => void;
  onInspectBoardCard?: (cardId: CardId | null, instanceId?: string | null) => void;
  quality?: 'low' | 'medium' | 'high';
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;
const BOSS_SHADOW_CASTERS = new Set(['mask_mesh', 'fedora_felt_body']);

// Local occlusion under the fedora brim and beside Buffett's carved walnut nose. A soft
// Rembrandt patch on the far rounded cheek catches the key while preserving forehead chisel
// lines and double-rimmed glasses readability without a second shadow pass on the moving head.
function maskWithOcclusion(source: THREE.BufferGeometry) {
  const geometry = source.clone();
  const position = geometry.getAttribute('position');
  const values = new Float32Array(position.count * 3);
  const { smoothstep } = THREE.MathUtils;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const depth = THREE.MathUtils.clamp((-y - 0.022) / 0.088, 0, 1);
    const halfWidth = (1 - depth * 0.72) * 0.044;
    const cheek = (1 - smoothstep(Math.abs(x + 0.072 - depth * 0.012), halfWidth, halfWidth + 0.016))
      * smoothstep(-y, 0.014, 0.030) * (1 - smoothstep(depth, 0.78, 1));
    const exposed = Math.max(cheek, smoothstep(x, -0.038, 0.010));
    const brim = 1 - 0.50 * smoothstep(y, 0.026, 0.082);
    values.fill((0.46 + 0.54 * exposed) * brim, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return geometry;
}

/**
 * V3.7 Anatomically Calibrated Seated Aristocratic Boss Proportions & 3-Zone Fine Shadow Smoke:
 * - Root at [-0.1, -1.78, -5.45] (`BOSS_V34_SCALE = 4.0`).
 * - Head (`hat_root`): `HEAD_LOCAL_SCALE = 1.38` (world scale `5.52`, mask width ~1.59m) at `HEAD_REST = [0, 1.24, 0]`.
 * - Body (`upper_trenchcoat`): `COAT_LOCAL_SCALE = 1.42` (world scale `5.68`, acromion shoulder breadth ~4.0m) at `COAT_REST = [0, 0.85, 0]`.
 * - Anatomically Relaxed Tabletop Hands (`HAND_LOCAL_SCALE = 2.58`, hand breadth ~0.94m ≈ 0.59× face width):
 *   Elbows hang forward from shoulder joints while pronated forearms converge naturally inward (~14–16°),
 *   placing wrists INSIDE shoulder breadth (`[-1.84 / +1.57]` world X, 3.41m span cleanly cradling the
 *   2.48m Enemy Statue without awkward wide outward splay) with subtle lifelike asymmetry and natural resting finger cascade.
 * - 3-Zone Fine Smoke VFX (strictly limited to Head rim, Under-Collar void, and Behind-Glove cuffs;
 *   zero oversized coarse background planes).
 */
const BOSS_V34_SCALE = 4.0;
const HEAD_LOCAL_SCALE = 1.38;
const COAT_LOCAL_SCALE = 1.42;
const HAND_LOCAL_SCALE = 2.58;

const HEAD_REST: [number, number, number] = [0, 1.24, 0];
const COAT_REST: [number, number, number] = [0, 0.85, 0];

/**
 * Anatomically relaxed seated forearm convergence inside bossScene (scaled ×4.0):
 * - Screen-left (Boss's dominant RIGHT hand): world [-1.84, +0.47, -3.60], slightly forward & poised
 * - Screen-right (Boss's resting LEFT hand):  world [+1.57, +0.47, -3.75], ~15cm subtly further back
 */
const LEFT_HAND_REST: [number, number, number] = [-0.435, 0.562, 0.462];
const RIGHT_HAND_REST: [number, number, number] = [0.418, 0.562, 0.425];
const LEFT_HAND_REST_ROT: [number, number, number] = [0.025, 0.28, -0.075];
const RIGHT_HAND_REST_ROT: [number, number, number] = [0.02, -0.24, 0.08];

/** Exact SO(3) Euler XYZ rotations orienting WebXR hands palm-down facing player (+Z) with thumbs inward */
const SCREEN_LEFT_HAND_ORIENT: [number, number, number] = [-Math.PI, -Math.PI / 2, -Math.PI / 2];
const SCREEN_RIGHT_HAND_ORIENT: [number, number, number] = [-Math.PI, Math.PI / 2, Math.PI / 2];

interface LocalMistRibbonSpec {
  pos: [number, number, number];
  rot: [number, number, number];
  size: [number, number];
  seed: number;
  opacity: number;
  wispColor: string;
}

/** Zone 1: Compact fine dark wisps tucked strictly around the hollow mask rim & under the fedora brim */
const HEAD_MIST_RIBBONS: ReadonlyArray<LocalMistRibbonSpec> = [
  { pos: [-0.74, -0.02, -0.04], rot: [0.0, 0.24, 0.10], size: [0.78, 1.12], seed: 0.19, opacity: 0.68, wispColor: '#66676D' },
  { pos: [0.74, -0.02, -0.04], rot: [0.0, -0.24, -0.10], size: [0.78, 1.12], seed: 0.49, opacity: 0.68, wispColor: '#66676D' },
  { pos: [0.0, 0.26, -0.24], rot: [-0.04, 0.0, 0.0], size: [1.62, 0.88], seed: 0.77, opacity: 0.56, wispColor: '#585A60' },
];

/** Zone 2: Delicate curled dark smoke ribbons emerging strictly inside the hollow upturned collar beneath the chin */
const COLLAR_MIST_RIBBONS: ReadonlyArray<LocalMistRibbonSpec> = [
  { pos: [0.0, 0.88, 0.36], rot: [-0.06, 0.0, 0.0], size: [1.14, 1.04], seed: 0.31, opacity: 0.80, wispColor: '#72737A' },
  { pos: [-0.36, 0.74, 0.32], rot: [-0.08, 0.24, 0.08], size: [0.78, 0.90], seed: 0.58, opacity: 0.70, wispColor: '#64656C' },
  { pos: [0.36, 0.74, 0.32], rot: [-0.08, -0.24, -0.08], size: [0.78, 0.90], seed: 0.84, opacity: 0.70, wispColor: '#64656C' },
];

/** Zone 3: Sleek trailing smoke ribbons anchored tightly behind the glove wrist/cuff seam (hand-local space) */
const CUFF_MIST_RIBBONS: ReadonlyArray<LocalMistRibbonSpec> = [
  { pos: [0.0, 0.064, -0.098], rot: [0.16, 0.0, 0.0], size: [0.068, 0.102], seed: 0.43, opacity: 0.72, wispColor: '#726E68' },
  { pos: [0.0, 0.072, -0.128], rot: [0.28, 0.36, 0.0], size: [0.060, 0.092], seed: 0.79, opacity: 0.60, wispColor: '#605D58' },
];

function deterministicRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** Builds a compact GPU Points geometry for fine curling micro-smoke wisps & ink specks */
function buildZoneSmokePoints(
  count: number,
  seedInit: number,
  sampler: (rng: () => number) => {
    pos: [number, number, number];
    drift: [number, number, number];
    sizePx: number;
    speed: number;
    kind: number;
  },
): THREE.BufferGeometry {
  const rng = deterministicRand(seedInit);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const drifts = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const item = sampler(rng);
    positions[i * 3] = item.pos[0];
    positions[i * 3 + 1] = item.pos[1];
    positions[i * 3 + 2] = item.pos[2];

    seeds[i * 4] = rng();
    seeds[i * 4 + 1] = item.speed;
    seeds[i * 4 + 2] = item.sizePx;
    seeds[i * 4 + 3] = item.kind;

    drifts[i * 3] = item.drift[0];
    drifts[i * 3 + 1] = item.drift[1];
    drifts[i * 3 + 2] = item.drift[2];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geo.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 3));
  return geo;
}

const FINGER_CHAINS: ReadonlyArray<ReadonlyArray<string>> = [
  ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'],
  [
    'index-finger-metacarpal',
    'index-finger-phalanx-proximal',
    'index-finger-phalanx-intermediate',
    'index-finger-phalanx-distal',
    'index-finger-tip',
  ],
  [
    'middle-finger-metacarpal',
    'middle-finger-phalanx-proximal',
    'middle-finger-phalanx-intermediate',
    'middle-finger-phalanx-distal',
    'middle-finger-tip',
  ],
  [
    'ring-finger-metacarpal',
    'ring-finger-phalanx-proximal',
    'ring-finger-phalanx-intermediate',
    'ring-finger-phalanx-distal',
    'ring-finger-tip',
  ],
  [
    'pinky-finger-metacarpal',
    'pinky-finger-phalanx-proximal',
    'pinky-finger-phalanx-intermediate',
    'pinky-finger-phalanx-distal',
    'pinky-finger-tip',
  ],
];

const DEG = Math.PI / 180;

/**
 * Anatomically natural relaxed tabletop resting finger cascade:
 * Index finger rests slightly straighter/poised, progressively curving softly through middle -> ring -> pinky.
 * Tuple: [flexRad (local +X, negative=curl toward palm), splayRad (local +Y)]
 */
const BASE_FINGER_POSE: Record<string, readonly [number, number]> = {
  'thumb-metacarpal': [-9 * DEG, -6 * DEG],
  'thumb-phalanx-proximal': [-13 * DEG, 0],
  'thumb-phalanx-distal': [-11 * DEG, 0],
  'index-finger-metacarpal': [-3 * DEG, 3.5 * DEG],
  'index-finger-phalanx-proximal': [-18 * DEG, 2.2 * DEG],
  'index-finger-phalanx-intermediate': [-22 * DEG, 0],
  'index-finger-phalanx-distal': [-9 * DEG, 0],
  'middle-finger-metacarpal': [-4 * DEG, 0.5 * DEG],
  'middle-finger-phalanx-proximal': [-22 * DEG, 0],
  'middle-finger-phalanx-intermediate': [-26 * DEG, 0],
  'middle-finger-phalanx-distal': [-11 * DEG, 0],
  'ring-finger-metacarpal': [-5 * DEG, -2.2 * DEG],
  'ring-finger-phalanx-proximal': [-26 * DEG, -2 * DEG],
  'ring-finger-phalanx-intermediate': [-30 * DEG, 0],
  'ring-finger-phalanx-distal': [-12 * DEG, 0],
  'pinky-finger-metacarpal': [-6 * DEG, -4.5 * DEG],
  'pinky-finger-phalanx-proximal': [-31 * DEG, -3.5 * DEG],
  'pinky-finger-phalanx-intermediate': [-31 * DEG, 0],
  'pinky-finger-phalanx-distal': [-13 * DEG, 0],
};

interface FkJointEntry {
  name: string;
  node: THREE.Object3D;
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
  parentLocalOffset: THREE.Vector3;
  parentRelQuat: THREE.Quaternion;
  baseFlex: number;
  baseSplay: number;
  fingerIdx: number;
  segmentIdx: number;
}

interface RiggedHandHandle {
  scene: THREE.Object3D;
  chains: FkJointEntry[][];
  splaySign: number;
}

// Pre-allocated scratch math objects for zero-allocation per-frame FK posing
const _fkAxisX = new THREE.Vector3(1, 0, 0);
const _fkAxisY = new THREE.Vector3(0, 1, 0);
const _fkQuatFlex = new THREE.Quaternion();
const _fkQuatSplay = new THREE.Quaternion();
const _fkQuatDelta = new THREE.Quaternion();
const _fkVec = new THREE.Vector3();

function prepareRiggedHand(
  sourceScene: THREE.Object3D,
  isAnatomicalRight: boolean,
  leatherMat: THREE.MeshStandardMaterial,
): RiggedHandHandle {
  const cloned = cloneSkinned(sourceScene);
  const nodeMap = new Map<string, THREE.Object3D>();

  cloned.traverse((obj) => {
    if (obj.name) nodeMap.set(obj.name, obj);
    if (obj instanceof THREE.Mesh) {
      obj.material = leatherMat;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      obj.raycast = NOOP_RAYCAST;
    }
  });

  const chains: FkJointEntry[][] = [];
  const tmpInvParent = new THREE.Quaternion();

  FINGER_CHAINS.forEach((chainNames, fingerIdx) => {
    const entries: FkJointEntry[] = [];
    for (let segIdx = 0; segIdx < chainNames.length; segIdx++) {
      const name = chainNames[segIdx];
      const node = nodeMap.get(name);
      if (!node) continue;
      const restPos = node.position.clone();
      const restQuat = node.quaternion.clone();
      const parentLocalOffset = new THREE.Vector3();
      const parentRelQuat = new THREE.Quaternion();
      if (entries.length > 0) {
        const prev = entries[entries.length - 1];
        tmpInvParent.copy(prev.restQuat).invert();
        parentLocalOffset.copy(restPos).sub(prev.restPos).applyQuaternion(tmpInvParent);
        parentRelQuat.copy(tmpInvParent).multiply(restQuat);
      }
      const pose = BASE_FINGER_POSE[name];
      entries.push({
        name,
        node,
        restPos,
        restQuat,
        parentLocalOffset,
        parentRelQuat,
        baseFlex: pose ? pose[0] : 0,
        baseSplay: pose ? pose[1] : 0,
        fingerIdx,
        segmentIdx: segIdx,
      });
    }
    if (entries.length > 0) chains.push(entries);
  });

  const handle: RiggedHandHandle = {
    scene: cloned,
    chains,
    splaySign: isAnatomicalRight ? 1 : -1,
  };
  applyRiggedHandPose(handle, 0, 0, 0);
  return handle;
}

/**
 * Exact forward kinematics over the flat WebXR 25-joint hierarchy (zero per-frame heap allocations).
 * `openFactor` in [0..1] relaxes/extends fingers cleanly during card-slap windup & impact.
 */
function applyRiggedHandPose(
  handle: RiggedHandHandle,
  t: number,
  openFactor: number,
  phaseOffset: number,
): void {
  const flexScale = 1 - THREE.MathUtils.clamp(openFactor, 0, 1) * 0.58;

  for (let c = 0; c < handle.chains.length; c++) {
    const chain = handle.chains[c];
    for (let k = 0; k < chain.length; k++) {
      const entry = chain[k];
      const node = entry.node;

      if (k === 0) {
        node.position.copy(entry.restPos);
        node.quaternion.copy(entry.restQuat);
      } else {
        const parentNode = chain[k - 1].node;
        _fkVec.copy(entry.parentLocalOffset).applyQuaternion(parentNode.quaternion);
        node.position.copy(parentNode.position).add(_fkVec);
        node.quaternion.copy(parentNode.quaternion).multiply(entry.parentRelQuat);
      }

      // Subtle, calm aristocratic finger-poise breath (positive lift only on index/middle/ring so tips never dip below desk)
      let idleLift = 0;
      if (entry.fingerIdx >= 1 && entry.fingerIdx <= 3 && entry.segmentIdx === 1) {
        const wave = Math.sin(t * 0.72 + phaseOffset - entry.fingerIdx * 0.65);
        idleLift = Math.max(0, wave) * 0.042 * (1 - openFactor);
      } else if (entry.fingerIdx === 4 && entry.segmentIdx === 1) {
        const wave = Math.sin(t * 0.65 + phaseOffset + 1.1);
        idleLift = Math.max(0, wave) * 0.032 * (1 - openFactor);
      }

      const flex = entry.baseFlex * flexScale + idleLift;
      const splay = entry.baseSplay * handle.splaySign;

      if (flex !== 0 || splay !== 0) {
        _fkQuatSplay.setFromAxisAngle(_fkAxisY, splay);
        _fkQuatFlex.setFromAxisAngle(_fkAxisX, flex);
        _fkQuatDelta.copy(_fkQuatSplay).multiply(_fkQuatFlex);
        node.quaternion.multiply(_fkQuatDelta);
      }
    }
  }
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const ux = xf * xf * (3 - 2 * xf);
  const uy = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi);
  const b = hash2D(xi + 1, yi);
  const c = hash2D(xi, yi + 1);
  const d = hash2D(xi + 1, yi + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

interface KidskinLeatherTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedKidskinLeatherTextures: KidskinLeatherTextures | null = null;

/**
 * Lazily generates and caches tailored matte pebbled kidskin/calfskin dress-glove PBR maps
 * (256x256, glTF UV `flipY=false`) at module level so re-entering battle never regenerates them.
 */
function getOrCreateKidskinLeatherTextures(): KidskinLeatherTextures {
  if (cachedKidskinLeatherTextures) return cachedKidskinLeatherTextures;

  const size = 256;
  const strokeScale = size / 512;
  const freqScale = 512 / size;
  const albedoCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  albedoCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  albedoCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && bCtx && rCtx) {
    const aImg = aCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);
    const aData = aImg.data;
    const bData = bImg.data;
    const rData = rImg.data;

    for (let y = 0; y < size; y++) {
      const sy = y * freqScale;
      for (let x = 0; x < size; x++) {
        const sx = x * freqScale;
        // Multi-scale pebbled calfskin grain + fine pores + subtle organic hide mottling
        const pebble = valueNoise2D(sx * 0.28, sy * 0.28);
        const fine = valueNoise2D(sx * 0.72 + 19.3, sy * 0.72 + 7.1);
        const mottle = valueNoise2D(sx * 0.035 + 4.2, sy * 0.035 + 11.8);
        // Rounded cellular pebble dome profile
        const dome = Math.pow(Math.sin(pebble * Math.PI), 0.75) * 0.65 + fine * 0.35;
        const poreDip = pebble < 0.18 ? (0.18 - pebble) * 2.2 : 0;

        // Warm dark charcoal-espresso kidskin albedo (never glossy black, never pale)
        const baseL = 25 + mottle * 9 + dome * 8 - poreDip * 14;
        const r = Math.max(12, Math.min(54, Math.round(baseL * 1.1)));
        const g = Math.max(10, Math.min(46, Math.round(baseL * 0.97)));
        const b = Math.max(9, Math.min(42, Math.round(baseL * 0.9)));

        const bumpVal = Math.max(20, Math.min(235, Math.round(115 + dome * 68 - poreDip * 75)));
        // Strictly matte leather roughness: 0.77..0.88 (196..225 / 255)
        const roughVal = Math.max(192, Math.min(232, Math.round(218 - dome * 18 + poreDip * 26)));

        const idx = (y * size + x) * 4;
        aData[idx] = r;
        aData[idx + 1] = g;
        aData[idx + 2] = b;
        aData[idx + 3] = 255;

        bData[idx] = bData[idx + 1] = bData[idx + 2] = bumpVal;
        bData[idx + 3] = 255;

        rData[idx] = rData[idx + 1] = rData[idx + 2] = roughVal;
        rData[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Classic gentleman's 3-point dress-glove silking/pintucks on exact WebXR dorsum UV island
    const points: ReadonlyArray<readonly [number, number, number, number]> = [
      [0.118, 0.605, 0.326, 0.574], // Wrist -> Index knuckle
      [0.115, 0.642, 0.322, 0.66], // Wrist -> Middle knuckle
      [0.118, 0.678, 0.286, 0.735], // Wrist -> Ring knuckle
    ];

    for (const [u0, v0, u1, v1] of points) {
      const x0 = u0 * size;
      const y0 = v0 * size;
      const x1 = u1 * size;
      const y1 = v1 * size;

      // Subtle recessed stitch shadow channel flanking each pintuck
      aCtx.strokeStyle = 'rgba(10, 8, 7, 0.82)';
      aCtx.lineWidth = 5.4 * strokeScale;
      aCtx.lineCap = 'round';
      aCtx.beginPath();
      aCtx.moveTo(x0, y0);
      aCtx.lineTo(x1, y1);
      aCtx.stroke();

      // Burnished corded leather center ridge
      aCtx.strokeStyle = 'rgba(54, 46, 40, 0.78)';
      aCtx.lineWidth = 2.1 * strokeScale;
      aCtx.beginPath();
      aCtx.moveTo(x0, y0);
      aCtx.lineTo(x1, y1);
      aCtx.stroke();

      // Fine silk stitch dashes along the ridge
      aCtx.save();
      aCtx.strokeStyle = 'rgba(72, 62, 52, 0.45)';
      aCtx.lineWidth = 1.0 * strokeScale;
      aCtx.setLineDash([2.5 * strokeScale, 3.2 * strokeScale]);
      aCtx.beginPath();
      aCtx.moveTo(x0, y0);
      aCtx.lineTo(x1, y1);
      aCtx.stroke();
      aCtx.restore();

      // Bump map: recessed outer seam + raised inner corded pintuck ridge
      bCtx.strokeStyle = 'rgb(42, 42, 42)';
      bCtx.lineWidth = 5.6 * strokeScale;
      bCtx.lineCap = 'round';
      bCtx.beginPath();
      bCtx.moveTo(x0, y0);
      bCtx.lineTo(x1, y1);
      bCtx.stroke();

      bCtx.strokeStyle = 'rgb(240, 240, 240)';
      bCtx.lineWidth = 2.2 * strokeScale;
      bCtx.beginPath();
      bCtx.moveTo(x0, y0);
      bCtx.lineTo(x1, y1);
      bCtx.stroke();

      // Roughness map: deep matte stitch trench (0.90) + lightly buffed matte cord crest (0.74)
      rCtx.strokeStyle = 'rgb(232, 232, 232)';
      rCtx.lineWidth = 5.6 * strokeScale;
      rCtx.lineCap = 'round';
      rCtx.beginPath();
      rCtx.moveTo(x0, y0);
      rCtx.lineTo(x1, y1);
      rCtx.stroke();

      rCtx.strokeStyle = 'rgb(188, 188, 188)';
      rCtx.lineWidth = 2.0 * strokeScale;
      rCtx.beginPath();
      rCtx.moveTo(x0, y0);
      rCtx.lineTo(x1, y1);
      rCtx.stroke();
    }

    // Subtle soft leather articulation creases near MCP knuckle line & wrist hem piping
    const creases: ReadonlyArray<readonly [number, number, number, number]> = [
      [0.33, 0.54, 0.30, 0.77],
      [0.085, 0.56, 0.082, 0.69],
    ];
    for (const [u0, v0, u1, v1] of creases) {
      bCtx.strokeStyle = 'rgba(65, 65, 65, 0.55)';
      bCtx.lineWidth = 2.2 * strokeScale;
      bCtx.beginPath();
      bCtx.moveTo(u0 * size, v0 * size);
      bCtx.lineTo(u1 * size, v1 * size);
      bCtx.stroke();

      aCtx.strokeStyle = 'rgba(14, 11, 10, 0.36)';
      aCtx.lineWidth = 2.2 * strokeScale;
      aCtx.beginPath();
      aCtx.moveTo(u0 * size, v0 * size);
      aCtx.lineTo(u1 * size, v1 * size);
      aCtx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.flipY = false;
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.flipY = false;
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  cachedKidskinLeatherTextures = { map, bumpMap, roughnessMap };
  return cachedKidskinLeatherTextures;
}

function createEyeHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 246, 214, 0.96)');
    g.addColorStop(0.28, 'rgba(235, 194, 122, 0.52)');
    g.addColorStop(0.65, 'rgba(165, 118, 60, 0.12)');
    g.addColorStop(1, 'rgba(165, 118, 60, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createIntentTagTexture(
  topLine: string,
  subLine: string,
  isDanger: boolean,
  canvasWidth = 420,
): THREE.CanvasTexture {
  const W = canvasWidth;
  const H = 116;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isDanger ? '#380E0F' : '#191410';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = isDanger ? '#B8332A' : '#967A50';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.strokeStyle = 'rgba(198, 174, 134, 0.42)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(12, 12, W - 24, H - 24);

    const maxTextWidth = W - 40;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isDanger ? '#F6B8AE' : '#EFE7D6';
    ctx.font = 'bold 31px "Songti SC", "STSong", "Kaiti SC", "Times New Roman", serif';
    ctx.fillText(topLine, W / 2, 42, maxTextWidth);

    ctx.fillStyle = '#D1BE9B';
    ctx.font = 'bold 25px "Times New Roman", "Kaiti SC", serif';
    ctx.fillText(subLine, W / 2, 84, maxTextWidth);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

interface PreviewWaveCard {
  cardId: CardId;
  name: { zh: string; en: string };
  hp: number;
  tauntBoss: boolean;
  roleBadge?: { zh: string; en: string };
  nextSubturn: number;
  yearLabel: string;
}

interface PreviewWingLayout {
  position: [number, number, number];
  rotation: [number, number, number];
  cardScale: number;
  cardStep: number;
  plaqueSize: [number, number];
  plaqueY: number;
}

interface PreviewWaveLayout {
  rightCount: number;
  leftCount: number;
  right: PreviewWingLayout;
  left: PreviewWingLayout | null;
}

/**
 * Computes clean, non-overlapping 3D placement for 0..N next-turn enemy preview cards:
 * - 0-1 cards: classic single hero spot on the Boss's right.
 * - 2 cards: clean horizontal pair on the Boss's right (clear of Boss shoulder X<=1.9 & Banker Lamp X>=4.94).
 * - 3+ cards: splits symmetrically across Right (ceil(n/2)) & Left (floor(n/2)) flanking the Boss,
 *   elevated cleanly above & clear of the CT statue at [-4.44, 0.44..1.8, -2.06].
 */
function computePreviewWaveLayout(totalCount: number): PreviewWaveLayout {
  if (totalCount <= 1) {
    return {
      rightCount: totalCount,
      leftCount: 0,
      right: {
        position: [
          ANCHOR_POSITIONS.enemyPreviewCard[0],
          ANCHOR_POSITIONS.enemyPreviewCard[1],
          ANCHOR_POSITIONS.enemyPreviewCard[2],
        ],
        rotation: [-0.2, -0.26, 0.03],
        cardScale: 0.92,
        cardStep: 0,
        plaqueSize: [1.46, 0.41],
        plaqueY: 1.08,
      },
      left: null,
    };
  }

  if (totalCount === 2) {
    const cardScale = 0.8;
    const plaqueH = 0.4;
    return {
      rightCount: 2,
      leftCount: 0,
      right: {
        position: [3.58, 2.42, -3.42],
        rotation: [-0.19, -0.22, 0],
        cardScale,
        cardStep: 1.1,
        plaqueSize: [1.8, plaqueH],
        plaqueY: 0.92 * cardScale + plaqueH * 0.5 + 0.055,
      },
      left: null,
    };
  }

  if (totalCount === 3) {
    const cardScale = 0.78;
    const rightPlaqueH = 0.4;
    const leftPlaqueH = 0.37;
    return {
      rightCount: 2,
      leftCount: 1,
      right: {
        position: [3.58, 2.44, -3.45],
        rotation: [-0.19, -0.22, 0],
        cardScale,
        cardStep: 1.08,
        plaqueSize: [1.78, rightPlaqueH],
        plaqueY: 0.92 * cardScale + rightPlaqueH * 0.5 + 0.055,
      },
      left: {
        position: [-3.52, 2.46, -3.45],
        rotation: [-0.19, 0.24, 0],
        cardScale,
        cardStep: 0,
        plaqueSize: [1.16, leftPlaqueH],
        plaqueY: 0.92 * cardScale + leftPlaqueH * 0.5 + 0.055,
      },
    };
  }

  const rightCount = Math.ceil(totalCount / 2);
  const leftCount = Math.floor(totalCount / 2);
  const maxSide = Math.max(rightCount, leftCount);
  const cardScale =
    maxSide <= 2 ? 0.74 : Math.max(0.56, Math.min(0.7, 2.18 / (maxSide * 1.38)));
  const cardStep = cardScale * 1.36;
  const rightPlaqueH = 0.4;
  const leftPlaqueH = 0.37;

  return {
    rightCount,
    leftCount,
    right: {
      position: [3.56, 2.46, -3.48],
      rotation: [-0.19, -0.22, 0],
      cardScale,
      cardStep,
      plaqueSize: [1.78, rightPlaqueH],
      plaqueY: 0.92 * cardScale + rightPlaqueH * 0.5 + 0.055,
    },
    left: {
      position: [-3.58, 2.54, -3.48],
      rotation: [-0.19, 0.24, 0],
      cardScale,
      cardStep,
      plaqueSize: [leftCount <= 1 ? 1.16 : 1.42, leftPlaqueH],
      plaqueY: 0.92 * cardScale + leftPlaqueH * 0.5 + 0.055,
    },
  };
}

/**
 * V3.6 Elevated Dark-Shrouded Elderly Market Elite Opponent:
 * - Sculpted elderly walnut mask/fedora/monocle elevated clearly above sleek posed matte kidskin-gloved hands.
 * - Genuine MIT-licensed rigged 25-joint sculpted hands (`enemy_hand_right.glb` / `enemy_hand_left.glb`)
 *   with matte pebbled calfskin dress-glove PBR textures, classic 3-point back-of-hand silking, tailored
 *   matte charcoal-wool overcoat sleeves, and subtle live tabletop finger poise.
 * - Synced diagonal card slaps (`handSlam`) & Curse flings (`curseFling`).
 * - Floating Enemy Next-Action Preview Card hovers cleanly on the opponent's RIGHT.
 */
export const BlackMistBoss: React.FC<BlackMistBossProps> = ({
  bossPower,
  lang,
  canTarget,
  shattered,
  outcome = 'ongoing',
  reducedMotion = false,
  practice,
  enemyNextAction,
  hidePreviewCard = false,
  attackNonce,
  curseNonce,
  damageNonce,
  loomNonce = 0,
  handSlam = null,
  handSlamWave = null,
  curseFling = null,
  onTargetBoss,
  onInspectBoardCard,
  quality = 'medium',
}) => {
  const isShattered = shattered ?? bossPower <= 0;
  const isVictory = outcome === 'clean_victory' || outcome === 'pyrrhic_victory';
  const gltf = useGLTF('./assets/models/enemy_black_mist_hat.glb');
  const rightHandGltf = useGLTF('./assets/models/enemy_hand_right.glb');
  const leftHandGltf = useGLTF('./assets/models/enemy_hand_left.glb');

  const bossScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const leatherTextures = useMemo(() => getOrCreateKidskinLeatherTextures(), []);
  const particleScale = quality === 'low' ? 0.55 : quality === 'high' ? 1.0 : 0.78;
  const leatherMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: leatherTextures.map,
        bumpMap: leatherTextures.bumpMap,
        bumpScale: 0.0038,
        roughnessMap: leatherTextures.roughnessMap,
        roughness: 1.0,
        metalness: 0.03,
        envMapIntensity: 0.22,
      }),
    [leatherTextures],
  );

  // Shared tailored overcoat sleeve, dress-shirt peek, welt & antique-brass cuff button assets
  // Note: rotX(+PI/2) maps +Y (radiusTop) -> +Z (wrist) and -Y (radiusBottom) -> -Z (forearm)
  const sleeveAssets = useMemo(() => {
    const weltGeom = new THREE.CylinderGeometry(0.95, 1.0, 0.024, 24, 1, false);
    const shirtGeom = new THREE.CylinderGeometry(0.99, 1.02, 0.016, 24, 1, false);
    const coatGeom = new THREE.CylinderGeometry(0.97, 1.22, 0.29, 24, 1, false);
    const capGeom = new THREE.CircleGeometry(0.95, 20);
    const btnGeom = new THREE.SphereGeometry(0.0042, 12, 10);

    const weltMat = new THREE.MeshStandardMaterial({
      color: '#1C1715',
      roughness: 0.82,
      metalness: 0.03,
      envMapIntensity: 0.16,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: '#4E463B',
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.08,
    });
    const coatMat = new THREE.MeshStandardMaterial({
      color: '#14161C',
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.14,
    });
    const voidMat = new THREE.MeshBasicMaterial({ color: '#010102' });
    const buttonMat = new THREE.MeshStandardMaterial({
      color: '#78613C',
      roughness: 0.52,
      metalness: 0.62,
      envMapIntensity: 0.28,
    });

    return {
      weltGeom,
      shirtGeom,
      coatGeom,
      capGeom,
      btnGeom,
      weltMat,
      shirtMat,
      coatMat,
      voidMat,
      buttonMat,
    };
  }, []);

  // Anatomical pairing across the table: viewer-left (`leftHandRef`) is the Boss's RIGHT hand; viewer-right is Boss's LEFT hand
  const screenLeftHandRig = useMemo(
    () => prepareRiggedHand(rightHandGltf.scene, true, leatherMaterial),
    [rightHandGltf.scene, leatherMaterial],
  );
  const screenRightHandRig = useMemo(
    () => prepareRiggedHand(leftHandGltf.scene, false, leatherMaterial),
    [leftHandGltf.scene, leatherMaterial],
  );

  const rootRef = useRef<THREE.Group>(null);
  const slamCardRefs = useRef<Array<THREE.Mesh | null>>([]);
  const slamCardMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const slamRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const slamRingMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const curseCardRef = useRef<THREE.Mesh>(null);
  const curseCardMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const previewGroupRef = useRef<THREE.Group>(null);
  const leftPreviewGroupRef = useRef<THREE.Group>(null);
  const previewBaseYRef = useRef({
    right: ANCHOR_POSITIONS.enemyPreviewCard[1],
    left: 2.46,
  });
  const [hoveredPreviewKey, setHoveredPreviewKey] = useState<string | null>(null);
  const hoveredPreviewKeyRef = useRef<string | null>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const [hoveredBoss, setHoveredBoss] = useState(false);
  const hoveredBossRef = useRef(false);

  useEffect(() => {
    if (!canTarget && hoveredBossRef.current) {
      hoveredBossRef.current = false;
      setHoveredBoss(false);
      document.body.style.cursor = 'auto';
    }
  }, [canTarget]);

  const hatRootRef = useRef<THREE.Object3D | null>(null);
  const coatRootRef = useRef<THREE.Object3D | null>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const headSmokeGroupRef = useRef<THREE.Group>(null);
  const collarSmokeGroupRef = useRef<THREE.Group>(null);
  const leftCuffSmokeGroupRef = useRef<THREE.Group>(null);
  const rightCuffSmokeGroupRef = useRef<THREE.Group>(null);

  const hatRestPos = useRef(new THREE.Vector3(...HEAD_REST));
  const coatRestPos = useRef(new THREE.Vector3(...COAT_REST));
  const leftRestPos = useRef(new THREE.Vector3(...LEFT_HAND_REST));
  const rightRestPos = useRef(new THREE.Vector3(...RIGHT_HAND_REST));

  const eyeMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const eyeHaloMatsRef = useRef<THREE.SpriteMaterial[]>([]);

  const attackTimer = useRef(0);
  const curseTimer = useRef(0);
  const damageTimer = useRef(0);
  const loomTimer = useRef(0);
  const shatterProgressRef = useRef(!isVictory && isShattered ? 1 : 0);
  const victoryNodTimerRef = useRef(0);
  const victoryNodTriggeredRef = useRef(isVictory);
  const defeatBlendRef = useRef(outcome === 'defeat' ? 1 : 0);
  const shatterShardsRef = useRef<THREE.InstancedMesh>(null);
  const shardDummy = useMemo(() => new THREE.Object3D(), []);
  const shardSeeds = useMemo(() => {
    const rng = deterministicRand(90731);
    return Array.from({ length: 16 }, () => ({
      vx: (rng() - 0.5) * 3.4,
      vy: 0.6 + rng() * 2.2,
      vz: 0.8 + rng() * 2.4,
      rx: (rng() - 0.5) * 9,
      ry: (rng() - 0.5) * 9,
      rz: (rng() - 0.5) * 9,
      scale: 0.08 + rng() * 0.11,
    }));
  }, []);
  const shardAssets = useMemo(() => {
    const geo = new THREE.OctahedronGeometry(1, 0);
    geo.scale(1.2, 0.35, 0.9);
    const mat = new THREE.MeshStandardMaterial({
      color: '#48382A',
      emissive: '#8A5622',
      emissiveIntensity: 0.25,
      roughness: 0.62,
      metalness: 0.32,
      transparent: true,
      opacity: 0.95,
    });
    return { geo, mat };
  }, []);

  const waveAnimRef = useRef<{
    active: boolean;
    elapsed: number;
    totalDuration: number;
    items: ActiveWaveSlamItem[];
    smoothLookYaw: number;
  }>({
    active: false,
    elapsed: 0,
    totalDuration: 0,
    items: [],
    smoothLookYaw: 0,
  });

  const flingAnimRef = useRef({
    active: false,
    elapsed: 0,
    duration: 0.68,
    startWorldRel: new THREE.Vector3(-2.1, 2.4, 2.5),
    targetWorldRel: new THREE.Vector3(0, 7.0, 11.5),
  });

  const eyeHaloTex = useMemo(() => createEyeHaloTexture(), []);

  // 3-Zone Fine Smoke Ribbon Materials (Head rim, Under-Collar void, Behind Left/Right Gloves)
  const smokeRibbons = useMemo(() => {
    const makeMats = (specs: ReadonlyArray<LocalMistRibbonSpec>, seedOffset = 0) =>
      specs.map((spec) =>
        createBlackMistMaterial({
          intensity: 1.0,
          opacity: spec.opacity,
          seed: spec.seed + seedOffset,
          coreColor: '#0E0F12',
          edgeColor: '#2B2C30',
          wispColor: spec.wispColor,
          accentColor: '#7A191E',
        }),
      );
    const headMats = makeMats(HEAD_MIST_RIBBONS, 0.0);
    const collarMats = makeMats(COLLAR_MIST_RIBBONS, 0.0);
    const leftCuffMats = makeMats(CUFF_MIST_RIBBONS, 0.0);
    const rightCuffMats = makeMats(CUFF_MIST_RIBBONS, 0.37);
    return {
      headMats,
      collarMats,
      leftCuffMats,
      rightCuffMats,
      all: [...headMats, ...collarMats, ...leftCuffMats, ...rightCuffMats],
    };
  }, []);

  // 3-Zone Fine GPU Micro-Smoke & Ink-Speck Particle Emitters (strictly small refined wisps & motes)
  const smokeParticles = useMemo(() => {
    const headCount = Math.max(30, Math.round(68 * particleScale));
    const collarCount = Math.max(44, Math.round(98 * particleScale));
    const cuffCount = Math.max(24, Math.round(48 * particleScale));

    const headGeo = buildZoneSmokePoints(headCount, 104729, (rng) => {
      const side = rng() > 0.5 ? 1 : -1;
      const underBrim = rng() > 0.65;
      const isMote = rng() > 0.56 ? 1 : 0;
      const x = underBrim ? (rng() - 0.5) * 1.95 : side * (0.72 + rng() * 0.34);
      const y = underBrim ? 0.14 + rng() * 0.30 : -0.38 + rng() * 0.72;
      const z = underBrim ? -0.08 + (rng() - 0.5) * 0.22 : -0.06 + rng() * 0.22;
      return {
        pos: [x, y, z],
        drift: [Math.sign(x || side) * (0.14 + rng() * 0.18), 0.34 + rng() * 0.38, -0.04 - rng() * 0.10],
        sizePx: isMote ? 2.2 + rng() * 2.5 : 10 + rng() * 11,
        speed: isMote ? 0.24 + rng() * 0.22 : 0.14 + rng() * 0.12,
        kind: isMote,
      };
    });

    const collarGeo = buildZoneSmokePoints(collarCount, 224737, (rng) => {
      const spreadX = (rng() - 0.5) * 1.12;
      const isMote = rng() > 0.54 ? 1 : 0;
      return {
        pos: [spreadX, 0.48 + rng() * 0.60, 0.26 + rng() * 0.24],
        drift: [spreadX * 0.22 + (rng() - 0.5) * 0.14, 0.42 + rng() * 0.44, -0.04 + (rng() - 0.5) * 0.12],
        sizePx: isMote ? 2.4 + rng() * 2.6 : 11 + rng() * 11,
        speed: isMote ? 0.22 + rng() * 0.20 : 0.13 + rng() * 0.11,
        kind: isMote,
      };
    });

    const makeCuffGeo = (seed: number, sideSign: -1 | 1) =>
      buildZoneSmokePoints(cuffCount, seed, (rng) => {
        const ang = rng() * Math.PI * 2;
        const rad = 0.10 + rng() * 0.22;
        const isMote = rng() > 0.54 ? 1 : 0;
        return {
          pos: [Math.cos(ang) * rad + sideSign * 0.06, 0.36 + rng() * 0.24, -0.62 - rng() * 0.38],
          drift: [sideSign * (0.06 + rng() * 0.12) + (rng() - 0.5) * 0.1, 0.34 + rng() * 0.38, -0.28 - rng() * 0.28],
          sizePx: isMote ? 2.2 + rng() * 2.4 : 9 + rng() * 10,
          speed: isMote ? 0.28 + rng() * 0.24 : 0.16 + rng() * 0.14,
          kind: isMote,
        };
      });

    const leftCuffGeo = makeCuffGeo(350377, -1);
    const rightCuffGeo = makeCuffGeo(479909, 1);

    const material = createBlackMistParticleMaterial({
      coreColor: '#16171B',
      rimColor: '#7C7D84',
      accentColor: '#8A1E24',
    });

    return { headGeo, collarGeo, leftCuffGeo, rightCuffGeo, material };
  }, [particleScale]);

  const cardPlaneGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(1.1, 1.65);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, 1 - uv.getY(i));
    }
    uv.needsUpdate = true;
    return g;
  }, []);

  const slamRingGeom = useMemo(() => new THREE.RingGeometry(0.46, 0.62, 32), []);

  useEffect(() => {
    return () => {
      smokeRibbons.all.forEach((m) => m.dispose());
      smokeParticles.headGeo.dispose();
      smokeParticles.collarGeo.dispose();
      smokeParticles.leftCuffGeo.dispose();
      smokeParticles.rightCuffGeo.dispose();
      smokeParticles.material.dispose();
      eyeHaloTex.dispose();
      cardPlaneGeom.dispose();
      slamRingGeom.dispose();
      // leatherTextures are cached at module level and reused across mounts
      leatherMaterial.dispose();
      sleeveAssets.weltGeom.dispose();
      sleeveAssets.shirtGeom.dispose();
      sleeveAssets.coatGeom.dispose();
      sleeveAssets.capGeom.dispose();
      sleeveAssets.btnGeom.dispose();
      sleeveAssets.weltMat.dispose();
      sleeveAssets.shirtMat.dispose();
      sleeveAssets.coatMat.dispose();
      sleeveAssets.voidMat.dispose();
      sleeveAssets.buttonMat.dispose();
      shardAssets.geo.dispose();
      shardAssets.mat.dispose();
    };
  }, [
    smokeRibbons,
    smokeParticles,
    eyeHaloTex,
    cardPlaneGeom,
    slamRingGeom,
    leatherMaterial,
    sleeveAssets,
    shardAssets,
  ]);

  // Discover GLB hierarchy, elevate head & shoulders proportionally, and hide legacy sausage-glove/cuff meshes
  useEffect(() => {
    const eyes: THREE.MeshStandardMaterial[] = [];
    let restoreMask: (() => void) | undefined;
    const haloMats: THREE.SpriteMaterial[] = [];
    const addedSprites: Array<{ parent: THREE.Object3D; sprite: THREE.Sprite }> = [];
    const replacedMats: Array<{
      mesh: THREE.Mesh;
      original: THREE.Material | THREE.Material[];
      cloned: THREE.Material;
    }> = [];

    bossScene.traverse((obj) => {
      if (obj.name === 'hat_root') {
        hatRootRef.current = obj;
        hatRestPos.current.set(...HEAD_REST);
        obj.position.set(...HEAD_REST);
        obj.scale.setScalar(HEAD_LOCAL_SCALE);
      } else if (obj.name === 'upper_trenchcoat') {
        coatRootRef.current = obj;
        coatRestPos.current.set(...COAT_REST);
        obj.position.set(...COAT_REST);
        obj.scale.setScalar(COAT_LOCAL_SCALE);
        obj.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const origMat = child.material;
            const mat = (origMat as THREE.MeshStandardMaterial).clone();
            if (child.name === 'trenchcoat_inner_void') {
              mat.color.set('#010102');
              mat.roughness = 0.99;
              mat.metalness = 0.0;
              mat.envMapIntensity = 0.01;
            } else if (child.name === 'trenchcoat_epaulet_buttons') {
              mat.color.set('#3A3022');
              mat.roughness = 0.58;
              mat.metalness = 0.45;
              mat.envMapIntensity = 0.16;
            } else {
              // Subtle deep charcoal-wool sheen matching tailored overcoat sleeves so broad 1.42x shoulders
              // & upturned collar silhouette read clearly beneath the elevated head against dark windows
              mat.color.set('#14161C');
              mat.roughness = 0.88;
              mat.metalness = 0.03;
              mat.envMapIntensity = 0.15;
            }
            mat.needsUpdate = true;
            child.material = mat;
            replacedMats.push({ mesh: child, original: origMat, cloned: mat });
            child.castShadow = false;
            child.receiveShadow = false;
          }
        });
      } else if (obj.name === 'left_hand_root' || obj.name === 'right_hand_root') {
        // Completely hide legacy glossy sausage hands & chunky cuffs — replaced by sculpted WebXR matte kidskin hands
        obj.visible = false;
      }

      if (!(obj instanceof THREE.Mesh)) return;
      // Disable raycasting on all high-poly boss meshes (replaced by a single box hitbox when canTarget)
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = BOSS_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow =
        obj.name !== 'trenchcoat_cape_mesh' &&
        obj.name !== 'trenchcoat_epaulet_buttons' &&
        obj.name !== 'trenchcoat_inner_void' &&
        obj.name !== 'spectacles_lenses' &&
        obj.name !== 'eye_left' &&
        obj.name !== 'eye_right' &&
        obj.name !== 'eye_socket_void' &&
        obj.name !== 'hat_inner_void';

      if (obj.name === 'mask_mesh' && obj.material instanceof THREE.MeshStandardMaterial) {
        const original = obj.material;
        const mat = original.clone();
        mat.vertexColors = true;
        mat.normalScale.multiplyScalar(0.88);
        // Keep factor 1.0 so baked roughnessMap stays strictly within 0.85-0.92 (metalness 0.0)
        mat.roughness = 1.0;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.28;
        mat.emissive.set(0);
        const originalGeometry = obj.geometry;
        const geometry = maskWithOcclusion(originalGeometry);
        obj.geometry = geometry;
        obj.material = mat;
        replacedMats.push({ mesh: obj, original, cloned: mat });
        restoreMask = () => {
          obj.geometry = originalGeometry;
          geometry.dispose();
        };
      } else if (obj.name === 'spectacles_mesh' && obj.material instanceof THREE.MeshStandardMaterial) {
        // Classic brushed vintage thin-rimmed double-frame spectacles (MeshStandardMaterial only, zero Clearcoat)
        const origMat = obj.material;
        const mat = origMat.clone();
        mat.metalness = 0.86;
        mat.roughness = 0.30;
        mat.envMapIntensity = 0.72;
        mat.emissive.set('#2A1E0C');
        mat.emissiveIntensity = 0.08;
        mat.needsUpdate = true;
        obj.material = mat;
        replacedMats.push({ mesh: obj, original: origMat, cloned: mat });
      } else if (obj.name === 'spectacles_lenses' && obj.material instanceof THREE.MeshStandardMaterial) {
        // Lightweight low-glare transparent glass lenses without Clearcoat, depthWrite=false so glowing eyes read cleanly
        const origMat = obj.material;
        const mat = origMat.clone();
        mat.color.set('#242B34');
        mat.transparent = true;
        mat.opacity = 0.09;
        mat.roughness = 0.14;
        mat.metalness = 0.04;
        mat.envMapIntensity = 0.42;
        mat.depthWrite = false;
        mat.side = THREE.DoubleSide;
        mat.needsUpdate = true;
        obj.material = mat;
        obj.renderOrder = 2;
        replacedMats.push({ mesh: obj, original: origMat, cloned: mat });
      } else if (obj.name === 'eye_left' || obj.name === 'eye_right') {
        const origMat = obj.material;
        const mat = (origMat as THREE.MeshStandardMaterial).clone();
        mat.color.set('#FFF6DC');
        mat.emissive.set('#F5D284');
        mat.emissiveIntensity = 1.6;
        mat.toneMapped = true;
        obj.material = mat;
        replacedMats.push({ mesh: obj, original: origMat, cloned: mat });
        eyes.push(mat);

        if (obj.parent) {
          const spMat = new THREE.SpriteMaterial({
            map: eyeHaloTex,
            color: '#F5DFAA',
            transparent: true,
            opacity: 0.17,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const sprite = new THREE.Sprite(spMat);
          sprite.raycast = NOOP_RAYCAST;
          sprite.renderOrder = 1;
          // Positioned cleanly inside Buffett mask's hollow carved almond eye aperture (z=+0.104 -> +0.116)
          sprite.position.set(obj.position.x, obj.position.y, obj.position.z + 0.012);
          sprite.scale.set(0.048, 0.048, 1);
          obj.parent.add(sprite);
          haloMats.push(spMat);
          addedSprites.push({ parent: obj.parent, sprite });
        }
      }
    });

    eyeMatsRef.current = eyes;
    eyeHaloMatsRef.current = haloMats;

    return () => {
      restoreMask?.();
      for (const item of addedSprites) {
        item.parent.remove(item.sprite);
        item.sprite.material.dispose();
      }
      for (const item of replacedMats) {
        item.mesh.material = item.original;
        item.cloned.dispose();
      }
    };
  }, [bossScene, eyeHaloTex]);

  const previewWave = useMemo<PreviewWaveCard[]>(() => {
    if (!enemyNextAction) return [];
    const wave = enemyNextAction.nextEnemyWave ?? [];
    if (wave.length > 0) {
      return wave.map((item) => ({
        cardId: item.cardId,
        name: item.name,
        hp: item.hp,
        tauntBoss: item.tauntBoss,
        roleBadge: item.roleBadge,
        nextSubturn: item.nextSubturn,
        yearLabel: item.yearLabel,
      }));
    }
    const up = enemyNextAction.upcomingDropCard;
    if (up) {
      return [
        {
          cardId: up.cardId,
          name: up.name,
          hp: up.hp,
          tauntBoss: up.tauntBoss,
          nextSubturn: up.nextSubturn,
          yearLabel: up.yearLabel,
        },
      ];
    }
    return [];
  }, [enemyNextAction]);

  const previewLayout = useMemo(
    () => computePreviewWaveLayout(previewWave.length),
    [previewWave.length],
  );
  const rightPreviewItems = useMemo(
    () => previewWave.slice(0, previewLayout.rightCount),
    [previewWave, previewLayout.rightCount],
  );
  const leftPreviewItems = useMemo(
    () => previewWave.slice(previewLayout.rightCount),
    [previewWave, previewLayout.rightCount],
  );

  previewBaseYRef.current.right = previewLayout.right.position[1];
  previewBaseYRef.current.left = previewLayout.left?.position[1] ?? 2.46;

  useEffect(() => {
    if ((isShattered || hidePreviewCard) && hoveredPreviewKeyRef.current !== null) {
      hoveredPreviewKeyRef.current = null;
      setHoveredPreviewKey(null);
      onInspectBoardCard?.(null, null);
      document.body.style.cursor = 'auto';
    }
  }, [isShattered, hidePreviewCard, onInspectBoardCard]);

  const previewWaveSignature = useMemo(
    () => previewWave.map((item) => `${item.cardId}:${item.hp}`).join('|'),
    [previewWave],
  );

  useEffect(() => {
    if (hoveredPreviewKeyRef.current !== null) {
      hoveredPreviewKeyRef.current = null;
      setHoveredPreviewKey(null);
      onInspectBoardCard?.(null, null);
      document.body.style.cursor = 'auto';
    }
  }, [previewWaveSignature, onInspectBoardCard]);

  useEffect(() => {
    return () => {
      if (hoveredPreviewKeyRef.current !== null) {
        hoveredPreviewKeyRef.current = null;
        document.body.style.cursor = 'auto';
      }
    };
  }, []);

  const intentTagTex = useMemo(() => {
    if (!enemyNextAction) return null;
    if (previewWave.length > 0) {
      const lead = previewWave[0];
      const up = enemyNextAction.upcomingDropCard;
      const waveCount = previewWave.length;
      const surge = up?.bossPowerSurge ?? 0;
      const anyTaunt = previewWave.some((item) => item.tauntBoss);
      if (practice && waveCount === 1) {
        return createIntentTagTexture(
          lang === 'en' ? 'OPPONENT' : '对手将出',
          lang === 'en' ? lead.name.en : lead.name.zh,
          false,
          420,
        );
      }
      if (waveCount === 1) {
        const top =
          lang === 'en' ? `NEXT: ${lead.yearLabel}` : `下回合新增 · ${lead.yearLabel}`;
        const sub =
          lang === 'en'
            ? `${surge > 0 ? `P +${surge} · ` : ''}HP ${lead.hp}${lead.tauntBoss ? ' · GUARD' : ''}`
            : `${surge > 0 ? `压力+${surge} · ` : ''}耐久 ${lead.hp}${lead.tauntBoss ? ' · 阻挡' : ''}`;
        return createIntentTagTexture(top, sub, lead.tauntBoss, 420);
      }
      const top =
        lang === 'en'
          ? `NEXT WAVE (${waveCount}) · ${lead.yearLabel}`
          : `下回合增援（共${waveCount}张）· ${lead.yearLabel}`;
      const sub =
        lang === 'en'
          ? surge > 0
            ? `Pressure +${surge}${anyTaunt ? ' · Guard' : ''} · T${lead.nextSubturn}`
            : `Turn ${lead.nextSubturn} Reinforcements${anyTaunt ? ' · Guard' : ''}`
          : surge > 0
            ? `危机压力 +${surge}${anyTaunt ? ' · 含嘲讽' : ''}`
            : `第 ${lead.nextSubturn} 回合增援${anyTaunt ? ' · 含嘲讽' : ''}`;
      return createIntentTagTexture(top, sub, anyTaunt || waveCount >= 3, 520);
    }
    const ct = enemyNextAction.crisisThreshold;
    const top = lang === 'en' ? 'TURN 3 · RESOLUTION' : '第 3 回合 · 压力判定';
    const sub =
      lang === 'en'
        ? `Pressure ${ct.currentP} / Limit ${ct.maxControlP}`
        : `当前压力 ${ct.currentP} / 红线 ${ct.maxControlP}`;
    return createIntentTagTexture(top, sub, ct.status === 'uncontrolled', 420);
  }, [enemyNextAction, previewWave, lang, practice]);

  const leftIntentTagTex = useMemo(() => {
    if (!enemyNextAction || leftPreviewItems.length === 0) return null;
    const firstLeft = leftPreviewItems[0];
    const leftHasTaunt = leftPreviewItems.some((item) => item.tauntBoss);
    const isDanger = leftHasTaunt || previewWave.length >= 3;
    if (leftPreviewItems.length === 1) {
      const top = lang === 'en' ? 'NEXT WAVE' : '下回合增援';
      const roleLabel = firstLeft.roleBadge
        ? lang === 'en'
          ? firstLeft.roleBadge.en
          : firstLeft.roleBadge.zh
        : firstLeft.tauntBoss
          ? lang === 'en'
            ? 'GUARD'
            : '嘲讽'
          : '';
      const sub =
        lang === 'en'
          ? `${roleLabel ? `${roleLabel} · ` : ''}HP ${firstLeft.hp}`
          : `${roleLabel ? `${roleLabel} · ` : ''}耐久 ${firstLeft.hp}`;
      return createIntentTagTexture(top, sub, isDanger, 360);
    }
    const top =
      lang === 'en'
        ? `NEXT WAVE · +${leftPreviewItems.length}`
        : `下回合增援 · ${leftPreviewItems.length}张`;
    const sub =
      lang === 'en'
        ? `Flank · Turn ${firstLeft.nextSubturn}${leftHasTaunt ? ' · Guard' : ''}`
        : `左侧列 · 第${firstLeft.nextSubturn}回合${leftHasTaunt ? ' · 含嘲讽' : ''}`;
    return createIntentTagTexture(top, sub, isDanger, 440);
  }, [enemyNextAction, leftPreviewItems, previewWave.length, lang]);

  useEffect(() => {
    return () => {
      intentTagTex?.dispose();
    };
  }, [intentTagTex]);

  useEffect(() => {
    return () => {
      leftIntentTagTex?.dispose();
    };
  }, [leftIntentTagTex]);

  const finalReckoningTex = useMemo(() => {
    if (!enemyNextAction || previewWave.length > 0) return null;
    return getOrCreateFinalReckoningTexture(
      enemyNextAction.crisisThreshold,
      enemyNextAction.bossAttack,
      lang,
    );
  }, [enemyNextAction, previewWave.length, lang]);

  useEffect(() => {
    if (attackNonce > 0) attackTimer.current = 0.85;
  }, [attackNonce]);

  useEffect(() => {
    if (curseNonce > 0) curseTimer.current = 0.9;
  }, [curseNonce]);

  useEffect(() => {
    if (damageNonce > 0) damageTimer.current = 0.48;
  }, [damageNonce]);

  useEffect(() => {
    if (loomNonce > 0) loomTimer.current = 0.72;
  }, [loomNonce]);

  const langRef = useRef<LanguageMode>(lang);
  langRef.current = lang;
  const practiceRef = useRef<PracticeView | undefined>(practice);
  practiceRef.current = practice;

  useEffect(() => {
    const hideAllWaveMeshes = () => {
      for (let i = 0; i < MAX_WAVE_SLAM_CARDS; i++) {
        const card = slamCardRefs.current[i];
        if (card) card.visible = false;
        const ring = slamRingRefs.current[i];
        if (ring) ring.visible = false;
      }
    };

    const activateWaveItems = (rawItems: ReadonlyArray<BossHandSlamWaveItem>) => {
      const rootPos = ANCHOR_POSITIONS.shadowEnemyRoot;
      const sliced = rawItems.slice(0, MAX_WAVE_SLAM_CARDS);
      let maxEndSec = 0;
      const items: ActiveWaveSlamItem[] = sliced.map((raw, idx) => {
        const delaySec = Math.max(0, raw.delayMs / 1000);
        const durationSec = Math.max(0.12, raw.durationMs / 1000);
        const impactRatio = THREE.MathUtils.clamp(raw.impactRatio, 0.35, 0.78);
        const useLeft =
          raw.useLeftHand !== undefined
            ? raw.useLeftHand
            : raw.slotIndex <= 1 || (raw.slotIndex === 2 && idx % 2 === 0);
        maxEndSec = Math.max(maxEndSec, delaySec + durationSec);

        const mat = slamCardMatRefs.current[idx];
        if (mat) {
          mat.map = getOrCreateCardTexture({
            cardId: raw.cardId,
            practiceFace: practiceRef.current?.faces[raw.cardId],
            lang: langRef.current,
          });
          mat.needsUpdate = true;
        }
        return {
          slotIndex: raw.slotIndex,
          delaySec,
          durationSec,
          impactRatio,
          useLeft,
          targetWorldRel: new THREE.Vector3(
            raw.targetPos[0] - rootPos[0],
            raw.targetPos[1] - rootPos[1] + 0.06,
            raw.targetPos[2] - rootPos[2],
          ),
          handStarted: false,
          handFromWx: 0,
          handFromWy: 0,
          handFromWz: 0,
          handFromPitch: 0,
          handFromYaw: 0,
          handFromRoll: 0,
        };
      });

      hideAllWaveMeshes();
      waveAnimRef.current = {
        active: items.length > 0,
        elapsed: 0,
        totalDuration: maxEndSec + 0.42,
        items,
        smoothLookYaw: 0,
      };
    };

    if (handSlamWave && handSlamWave.nonce > 0 && handSlamWave.items.length > 0) {
      activateWaveItems(handSlamWave.items);
      return;
    }

    if (handSlam && handSlam.nonce > 0) {
      const useLeft =
        handSlam.slotIndex <= 1 || (handSlam.slotIndex === 2 && handSlam.nonce % 2 === 1);
      activateWaveItems([
        {
          cardId: handSlam.cardId,
          targetPos: handSlam.targetPos,
          slotIndex: handSlam.slotIndex,
          delayMs: 0,
          durationMs: handSlam.durationMs ?? 620,
          impactRatio: handSlam.impactRatio ?? 0.56,
          useLeftHand: useLeft,
        },
      ]);
      return;
    }

    waveAnimRef.current.active = false;
    waveAnimRef.current.items = [];
    hideAllWaveMeshes();
  }, [handSlamWave, handSlam]);

  useEffect(() => {
    if (!curseFling || curseFling.nonce === 0) {
      flingAnimRef.current.active = false;
      if (curseCardRef.current) curseCardRef.current.visible = false;
      return;
    }
    const rootPos = ANCHOR_POSITIONS.shadowEnemyRoot;
    flingAnimRef.current = {
      active: true,
      elapsed: 0,
      duration: Math.max(0.4, (curseFling.durationMs ?? 680) / 1000),
      startWorldRel: new THREE.Vector3(
        leftRestPos.current.x * BOSS_V34_SCALE + 0.14,
        leftRestPos.current.y * BOSS_V34_SCALE + 0.1,
        leftRestPos.current.z * BOSS_V34_SCALE + 0.78,
      ),
      targetWorldRel: new THREE.Vector3(
        curseFling.targetPos[0] - rootPos[0],
        curseFling.targetPos[1] - rootPos[1],
        curseFling.targetPos[2] - rootPos[2],
      ),
    };
    if (curseCardMatRef.current) {
      curseCardMatRef.current.map = getOrCreateCardTexture({
        cardId: curseFling.cardId,
        practiceFace: practice?.faces[curseFling.cardId],
        lang,
      });
      curseCardMatRef.current.needsUpdate = true;
    }
  }, [curseFling, lang, practice]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const rootY = ANCHOR_POSITIONS.shadowEnemyRoot[1];

    if (attackTimer.current > 0) attackTimer.current = Math.max(0, attackTimer.current - dt);
    if (curseTimer.current > 0) curseTimer.current = Math.max(0, curseTimer.current - dt);
    if (damageTimer.current > 0) damageTimer.current = Math.max(0, damageTimer.current - dt);
    if (loomTimer.current > 0) loomTimer.current = Math.max(0, loomTimer.current - dt);

    if (isVictory) {
      if (!victoryNodTriggeredRef.current) {
        victoryNodTriggeredRef.current = true;
        victoryNodTimerRef.current = 0;
      }
      victoryNodTimerRef.current = reducedMotion
        ? 2.2
        : Math.min(2.2, victoryNodTimerRef.current + dt);
      shatterProgressRef.current = 0;
    } else {
      victoryNodTriggeredRef.current = false;
      victoryNodTimerRef.current = 0;
      if (isShattered) {
        shatterProgressRef.current = reducedMotion
          ? 1
          : Math.min(1, shatterProgressRef.current + dt / 1.35);
      } else if (shatterProgressRef.current > 0) {
        shatterProgressRef.current = 0;
      }
    }

    defeatBlendRef.current = THREE.MathUtils.lerp(
      defeatBlendRef.current,
      outcome === 'defeat' ? 1 : 0,
      1 - Math.exp(-(reducedMotion ? 40 : 4.5) * dt),
    );
    const defeatBlend = defeatBlendRef.current;

    // Dignified double acknowledging nod when player wins
    let nodPitch = 0;
    let nodLeanZ = 0;
    let coatBow = 0;
    if (isVictory) {
      if (reducedMotion) {
        nodPitch = 0.085;
        nodLeanZ = 0.025;
        coatBow = 0.035;
      } else {
        const nt = victoryNodTimerRef.current;
        const nod1 = nt < 0.95 ? Math.sin((nt / 0.95) * Math.PI) * 0.22 : 0;
        const nod2 = nt >= 0.85 && nt < 1.85 ? Math.sin(((nt - 0.85) / 1.0) * Math.PI) * 0.14 : 0;
        const settle = THREE.MathUtils.smoothstep(nt, 0.2, 1.9) * 0.065;
        nodPitch = nod1 + nod2 + settle;
        nodLeanZ = (nod1 + nod2) * 0.12 + settle * 0.35;
        coatBow = (nod1 + nod2) * 0.28 + settle * 0.45;
      }
    }
    const shProg = shatterProgressRef.current;
    const shRetreat = shProg > 0.22 ? Math.pow((shProg - 0.22) / 0.78, 1.6) : 0;
    const shTremor = shProg > 0 && shProg < 0.36 ? Math.sin(t * 92) * (1 - shProg / 0.36) * 0.055 : 0;
    const smokeFade = Math.max(0, 1 - shProg * 1.45);

    const powerFactor = THREE.MathUtils.clamp(0.6 + bossPower / 24, 0.6, 2.5) * smokeFade;
    const attackWave = attackTimer.current > 0 ? Math.sin((attackTimer.current / 0.85) * Math.PI) : 0;
    const curseWave = curseTimer.current > 0 ? Math.sin((curseTimer.current / 0.9) * Math.PI) : 0;
    const dmgWave = damageTimer.current > 0 ? Math.sin((damageTimer.current / 0.48) * Math.PI) : 0;
    const loomWave = loomTimer.current > 0 ? Math.sin((loomTimer.current / 0.72) * Math.PI) : 0;
    const wave = waveAnimRef.current;
    let slamWave = 0;
    let desiredLookYaw = 0;
    if (wave.active && wave.items.length > 0) {
      wave.elapsed += dt;
      for (let i = 0; i < wave.items.length; i++) {
        const item = wave.items[i];
        const localElapsed = wave.elapsed - item.delaySec;
        if (localElapsed >= 0 && localElapsed <= item.durationSec) {
          const itemWave = Math.sin(Math.min(1, localElapsed / item.durationSec) * Math.PI);
          if (itemWave > slamWave) slamWave = itemWave;
          if (localElapsed <= item.durationSec * item.impactRatio * 1.15) {
            desiredLookYaw = THREE.MathUtils.clamp(item.targetWorldRel.x * 0.045, -0.2, 0.2);
          }
        }
      }
      wave.smoothLookYaw = THREE.MathUtils.lerp(
        wave.smoothLookYaw,
        desiredLookYaw * slamWave,
        Math.min(1, dt * 11),
      );
    } else {
      wave.smoothLookYaw = THREE.MathUtils.lerp(wave.smoothLookYaw, 0, Math.min(1, dt * 8));
    }
    const slamLookYaw = wave.smoothLookYaw;

    const pulseVal = Math.max(attackWave * 1.4, curseWave * 1.45, dmgWave * 0.95, loomWave * 1.1, slamWave * 0.65);
    for (let i = 0; i < smokeRibbons.all.length; i++) {
      const mat = smokeRibbons.all[i];
      mat.uniforms.uTime.value = t;
      mat.uniforms.uIntensity.value = powerFactor;
      mat.uniforms.uPulse.value = pulseVal;
      if (mat.uniforms.uOpacity) {
        mat.uniforms.uOpacity.value = (i < 3 ? HEAD_MIST_RIBBONS[i].opacity : i < 6 ? COLLAR_MIST_RIBBONS[i - 3].opacity : CUFF_MIST_RIBBONS[(i - 6) % 2].opacity) * smokeFade;
      }
    }
    smokeParticles.material.uniforms.uTime.value = t;
    smokeParticles.material.uniforms.uIntensity.value = powerFactor;
    smokeParticles.material.uniforms.uPulse.value = pulseVal;

    // Mask-shatter fragment burst when P hits 0
    if (shatterShardsRef.current) {
      if (shProg > 0.01 && shProg < 0.96 && !reducedMotion) {
        shatterShardsRef.current.visible = true;
        shardAssets.mat.opacity = Math.max(0, (1 - shProg) * 0.95);
        const burstT = shProg * 1.35;
        const originY = HEAD_REST[1] * BOSS_V34_SCALE;
        for (let i = 0; i < shardSeeds.length; i++) {
          const s = shardSeeds[i];
          shardDummy.position.set(
            s.vx * burstT,
            originY + s.vy * burstT - 3.2 * burstT * burstT,
            0.3 + s.vz * burstT,
          );
          shardDummy.rotation.set(s.rx * burstT, s.ry * burstT, s.rz * burstT);
          shardDummy.scale.setScalar(s.scale * Math.max(0.01, 1 - shProg * 0.72));
          shardDummy.updateMatrix();
          shatterShardsRef.current.setMatrixAt(i, shardDummy.matrix);
        }
        shatterShardsRef.current.instanceMatrix.needsUpdate = true;
      } else {
        shatterShardsRef.current.visible = false;
      }
    }

    // Subdued colossal breathing + Dealer card-slam lean + Mask-shatter retreat
    const bobLocal = Math.sin(t * 0.95) * 0.007 * (1 - shRetreat);
    const tiltZ = Math.sin(t * 0.62) * 0.013 * (1 - shRetreat);
    const leanZ =
      attackWave * 0.09 +
      loomWave * 0.065 +
      slamWave * 0.055 -
      dmgWave * 0.03 -
      shRetreat * 0.78 +
      nodLeanZ;
    const recoilX = Math.sin(t * 54) * dmgWave * 0.025 + shTremor;

    if (hatRootRef.current) {
      hatRootRef.current.position.set(
        hatRestPos.current.x + recoilX,
        hatRestPos.current.y + bobLocal + attackWave * 0.012 + loomWave * 0.01 - shRetreat * 0.58,
        hatRestPos.current.z + leanZ,
      );
      hatRootRef.current.rotation.set(
        0.045 +
          attackWave * 0.11 +
          loomWave * 0.065 +
          slamWave * 0.075 -
          curseWave * 0.05 -
          shRetreat * 0.42 +
          nodPitch +
          defeatBlend * 0.15,
        Math.sin(t * 0.42) * 0.028 * (1 - shRetreat) * (1 - defeatBlend * 0.8) + slamLookYaw,
        tiltZ + curseWave * 0.045 + shRetreat * 0.22,
      );
      if (headSmokeGroupRef.current) {
        headSmokeGroupRef.current.position.set(
          hatRootRef.current.position.x * BOSS_V34_SCALE,
          hatRootRef.current.position.y * BOSS_V34_SCALE,
          hatRootRef.current.position.z * BOSS_V34_SCALE,
        );
        headSmokeGroupRef.current.rotation.copy(hatRootRef.current.rotation);
      }
    }

    if (coatRootRef.current) {
      coatRootRef.current.position.set(
        coatRestPos.current.x + recoilX * 0.5,
        coatRestPos.current.y + bobLocal * 0.5 - shRetreat * 0.52,
        coatRestPos.current.z + leanZ * 0.6,
      );
      coatRootRef.current.rotation.set(
        attackWave * 0.06 + loomWave * 0.04 + slamWave * 0.045 - shRetreat * 0.24 + coatBow,
        slamLookYaw * 0.45,
        tiltZ * 0.4,
      );
      if (collarSmokeGroupRef.current) {
        collarSmokeGroupRef.current.position.set(
          coatRootRef.current.position.x * BOSS_V34_SCALE,
          coatRootRef.current.position.y * BOSS_V34_SCALE,
          coatRootRef.current.position.z * BOSS_V34_SCALE,
        );
        collarSmokeGroupRef.current.rotation.copy(coatRootRef.current.rotation);
      }
    }

    const leftHand = leftHandRef.current;
    const rightHand = rightHandRef.current;

    let leftOpenFactor = Math.max(attackWave * 0.35, curseWave * 0.5, shRetreat * 0.85);
    let rightOpenFactor = Math.max(attackWave * 0.35, shRetreat * 0.85);

    const setHandIdle = (isLeft: boolean) => {
      const hand = isLeft ? leftHand : rightHand;
      if (!hand) return;
      if (isLeft) {
        hand.position.set(
          leftRestPos.current.x + Math.sin(t * 0.85) * 0.004 * (1 - shRetreat),
          leftRestPos.current.y + Math.sin(t * 1.15) * 0.0022 * (1 - shRetreat) + attackWave * 0.05 + curseWave * 0.07 - shRetreat * 0.14,
          leftRestPos.current.z + attackWave * 0.08 + curseWave * 0.1 - shRetreat * 0.46,
        );
        hand.rotation.set(
          LEFT_HAND_REST_ROT[0] - attackWave * 0.12 - curseWave * 0.16 + shRetreat * 0.25,
          LEFT_HAND_REST_ROT[1],
          LEFT_HAND_REST_ROT[2],
        );
      } else {
        hand.position.set(
          rightRestPos.current.x - Math.sin(t * 0.8) * 0.004 * (1 - shRetreat),
          rightRestPos.current.y + Math.cos(t * 1.1) * 0.0022 * (1 - shRetreat) + attackWave * 0.05 - shRetreat * 0.14,
          rightRestPos.current.z + attackWave * 0.08 - shRetreat * 0.46,
        );
        hand.rotation.set(
          RIGHT_HAND_REST_ROT[0] - attackWave * 0.12 + shRetreat * 0.25,
          RIGHT_HAND_REST_ROT[1],
          RIGHT_HAND_REST_ROT[2],
        );
      }
    };

    if (wave.active && wave.items.length > 0) {
      const invS = 1 / BOSS_V34_SCALE;
      // Synced to sculpted WebXR hand geometry (world scale 10.32): finger pads at +0.73m Z, fingertips at -0.50m Y
      const palmZOffset = -0.73;
      const palmYOffset = 0.50;

      // 1) Independent simultaneous staggered flight & tabletop ink-ring ripples for EVERY card in the wave
      for (let i = 0; i < MAX_WAVE_SLAM_CARDS; i++) {
        const cardMesh = slamCardRefs.current[i];
        const ringMesh = slamRingRefs.current[i];
        const ringMat = slamRingMatRefs.current[i];
        const item = wave.items[i];

        if (!item) {
          if (cardMesh) cardMesh.visible = false;
          if (ringMesh) ringMesh.visible = false;
          continue;
        }

        const localElapsed = wave.elapsed - item.delaySec;
        const hitSec = item.durationSec * item.impactRatio;

        if (localElapsed < 0) {
          if (cardMesh) cardMesh.visible = false;
          if (ringMesh) ringMesh.visible = false;
          continue;
        }

        if (localElapsed < hitSec) {
          const rest = item.useLeft ? leftRestPos.current : rightRestPos.current;
          const diagSign = item.useLeft ? -1 : 1;
          const startCardX = rest.x * BOSS_V34_SCALE;
          const startCardY = rest.y * BOSS_V34_SCALE + 0.18;
          const startCardZ = rest.z * BOSS_V34_SCALE - palmZOffset;
          const hoverWy = 2.28 + (i % 2) * 0.14 - rootY;
          const hoverCardX = item.targetWorldRel.x + diagSign * 0.30;
          const hoverCardY = hoverWy - palmYOffset;
          const hoverCardZ = item.targetWorldRel.z - 0.22;

          const u = localElapsed / item.durationSec;
          const windEnd = item.impactRatio * 0.56;
          const holdEnd = item.impactRatio * 0.76;
          const hitEnd = item.impactRatio;

          let cardX: number;
          let cardY: number;
          let cardZ: number;

          if (u < windEnd) {
            const p = 1 - Math.pow(1 - u / Math.max(0.06, windEnd), 3);
            cardX = THREE.MathUtils.lerp(startCardX, hoverCardX, p);
            cardY = THREE.MathUtils.lerp(startCardY, hoverCardY, p);
            cardZ = THREE.MathUtils.lerp(startCardZ, hoverCardZ, p);
          } else if (u < holdEnd) {
            const p = (u - windEnd) / Math.max(0.04, holdEnd - windEnd);
            cardX = hoverCardX;
            cardY = hoverCardY + Math.sin(p * Math.PI) * 0.11;
            cardZ = hoverCardZ;
          } else {
            const p = (u - holdEnd) / Math.max(0.04, hitEnd - holdEnd);
            const slamEase = p * p * p;
            cardX = THREE.MathUtils.lerp(hoverCardX, item.targetWorldRel.x, slamEase);
            cardY = Math.max(
              0.08 - rootY,
              THREE.MathUtils.lerp(hoverCardY, item.targetWorldRel.y, slamEase),
            );
            cardZ = THREE.MathUtils.lerp(hoverCardZ, item.targetWorldRel.z, slamEase);
          }

          if (cardMesh) {
            const flightFrac = Math.min(1, u / hitEnd);
            cardMesh.visible = true;
            cardMesh.position.set(cardX, cardY, cardZ);
            cardMesh.rotation.set(
              THREE.MathUtils.lerp(-0.42, -Math.PI / 2, flightFrac),
              0,
              (1 - flightFrac) * diagSign * 0.24,
            );
            const sc = THREE.MathUtils.lerp(1.02, 0.94, flightFrac);
            cardMesh.scale.setScalar(sc);
          }
          if (ringMesh) ringMesh.visible = false;
        } else {
          if (cardMesh) cardMesh.visible = false;
          const ringElapsed = localElapsed - hitSec;
          if (ringMesh && ringMat) {
            if (!reducedMotion && ringElapsed >= 0 && ringElapsed < 0.38) {
              const rp = ringElapsed / 0.38;
              const easeOut = 1 - Math.pow(1 - rp, 2.4);
              ringMesh.visible = true;
              ringMesh.position.set(item.targetWorldRel.x, 0.045 - rootY, item.targetWorldRel.z);
              const rs = 0.65 + easeOut * 1.35;
              ringMesh.scale.set(rs, rs, 1);
              ringMat.opacity = (1 - rp) * (1 - rp) * 0.72;
            } else {
              ringMesh.visible = false;
            }
          }
        }
      }

      // 2) Fluid two-handed alternating gloved hand choreography (smooth handoffs, zero teleports)
      const driveWaveHand = (isLeft: boolean) => {
        const hand = isLeft ? leftHand : rightHand;
        const rest = isLeft ? leftRestPos.current : rightRestPos.current;
        const restRot = isLeft ? LEFT_HAND_REST_ROT : RIGHT_HAND_REST_ROT;
        const diagSign = isLeft ? -1 : 1;

        let activeItem: ActiveWaveSlamItem | null = null;
        let activeWaveIdx = 0;
        let activeEffectiveStart = 0;
        let activeOrderIdx = -1;
        let prevHitSec = -Infinity;
        let myCount = 0;

        for (let i = 0; i < wave.items.length; i++) {
          const cand = wave.items[i];
          if (cand.useLeft !== isLeft) continue;
          const effStart = myCount === 0 ? cand.delaySec : Math.max(cand.delaySec, prevHitSec);
          const candHit = cand.delaySec + cand.durationSec * cand.impactRatio;
          const candEnd = cand.delaySec + cand.durationSec;
          if (wave.elapsed >= effStart && wave.elapsed <= candEnd) {
            activeItem = cand;
            activeWaveIdx = i;
            activeEffectiveStart = effStart;
            activeOrderIdx = myCount;
          }
          prevHitSec = candHit;
          myCount++;
        }

        if (!activeItem || !hand) {
          setHandIdle(isLeft);
          return;
        }

        const startWx = rest.x * BOSS_V34_SCALE;
        const startWy = rest.y * BOSS_V34_SCALE;
        const startWz = rest.z * BOSS_V34_SCALE;

        if (!activeItem.handStarted) {
          activeItem.handStarted = true;
          if (activeOrderIdx === 0) {
            activeItem.handFromWx = startWx;
            activeItem.handFromWy = startWy;
            activeItem.handFromWz = startWz;
            activeItem.handFromPitch = restRot[0];
            activeItem.handFromYaw = restRot[1];
            activeItem.handFromRoll = restRot[2];
          } else {
            activeItem.handFromWx = hand.position.x * BOSS_V34_SCALE;
            activeItem.handFromWy = hand.position.y * BOSS_V34_SCALE;
            activeItem.handFromWz = hand.position.z * BOSS_V34_SCALE;
            activeItem.handFromPitch = hand.rotation.x;
            activeItem.handFromYaw = hand.rotation.y;
            activeItem.handFromRoll = hand.rotation.z;
          }
        }

        const hitSec = activeItem.delaySec + activeItem.durationSec * activeItem.impactRatio;
        const endSec = activeItem.delaySec + activeItem.durationSec;
        const toHitSpan = Math.max(0.08, hitSec - activeEffectiveStart);
        const targetHandX = activeItem.targetWorldRel.x;
        const targetHandY = activeItem.targetWorldRel.y + palmYOffset;
        const targetHandZ = activeItem.targetWorldRel.z + palmZOffset;
        const hoverWy = 2.28 + (activeWaveIdx % 2) * 0.14 - rootY;

        let wx = startWx;
        let wy = startWy;
        let wz = startWz;
        let pitch = restRot[0];
        let yaw = restRot[1];
        let roll = restRot[2];
        let slamFingerOpen = 0;

        if (wave.elapsed < hitSec) {
          const frac = THREE.MathUtils.clamp((wave.elapsed - activeEffectiveStart) / toHitSpan, 0, 1);
          const windEnd = 0.56;
          const holdEnd = 0.76;
          if (frac < windEnd) {
            const p = 1 - Math.pow(1 - frac / windEnd, 3);
            wx = THREE.MathUtils.lerp(activeItem.handFromWx, targetHandX + diagSign * 0.30, p);
            wy =
              THREE.MathUtils.lerp(activeItem.handFromWy, hoverWy, p) +
              Math.sin(p * Math.PI) * 0.24;
            wz = THREE.MathUtils.lerp(activeItem.handFromWz, targetHandZ - 0.22, p);
            pitch = THREE.MathUtils.lerp(activeItem.handFromPitch, -0.18, p);
            yaw = THREE.MathUtils.lerp(activeItem.handFromYaw, isLeft ? 0.14 : -0.14, p);
            roll = THREE.MathUtils.lerp(activeItem.handFromRoll, diagSign * 0.12, p);
            slamFingerOpen = 0.45 * p;
          } else if (frac < holdEnd) {
            const p = (frac - windEnd) / (holdEnd - windEnd);
            wx = targetHandX + diagSign * 0.30;
            wy = hoverWy + Math.sin(p * Math.PI) * 0.11;
            wz = targetHandZ - 0.22;
            pitch = -0.2;
            yaw = isLeft ? 0.14 : -0.14;
            roll = diagSign * 0.14;
            slamFingerOpen = 0.5;
          } else {
            const p = (frac - holdEnd) / (1 - holdEnd);
            const slamEase = p * p * p;
            wx = THREE.MathUtils.lerp(targetHandX + diagSign * 0.30, targetHandX, slamEase);
            wy = THREE.MathUtils.lerp(hoverWy, targetHandY, slamEase);
            wz = THREE.MathUtils.lerp(targetHandZ - 0.22, targetHandZ, slamEase);
            pitch = THREE.MathUtils.lerp(-0.2, 0.08, slamEase);
            yaw = THREE.MathUtils.lerp(isLeft ? 0.14 : -0.14, isLeft ? 0.18 : -0.18, slamEase);
            roll = THREE.MathUtils.lerp(diagSign * 0.14, 0, slamEase);
            slamFingerOpen = THREE.MathUtils.lerp(0.5, 0.74, slamEase);
          }
        } else {
          const p =
            1 -
            Math.pow(
              1 - THREE.MathUtils.clamp((wave.elapsed - hitSec) / Math.max(0.08, endSec - hitSec), 0, 1),
              2,
            );
          wx = THREE.MathUtils.lerp(targetHandX, startWx, p);
          wy = THREE.MathUtils.lerp(targetHandY, startWy, p) + Math.sin(p * Math.PI) * 0.30;
          wz = THREE.MathUtils.lerp(targetHandZ, startWz, p);
          pitch = THREE.MathUtils.lerp(0.08, restRot[0], p);
          yaw = THREE.MathUtils.lerp(isLeft ? 0.18 : -0.18, restRot[1], p);
          roll = THREE.MathUtils.lerp(0, restRot[2], p);
          slamFingerOpen = THREE.MathUtils.lerp(0.74, 0.0, p);
        }

        if (isLeft) {
          leftOpenFactor = Math.max(leftOpenFactor, slamFingerOpen);
        } else {
          rightOpenFactor = Math.max(rightOpenFactor, slamFingerOpen);
        }

        hand.position.set(wx * invS, wy * invS, wz * invS);
        hand.rotation.set(pitch, yaw, roll);
      };

      driveWaveHand(true);
      driveWaveHand(false);

      if (wave.elapsed >= wave.totalDuration) {
        wave.active = false;
        for (let i = 0; i < MAX_WAVE_SLAM_CARDS; i++) {
          const card = slamCardRefs.current[i];
          if (card) card.visible = false;
          const ring = slamRingRefs.current[i];
          if (ring) ring.visible = false;
        }
      }
    } else {
      for (let i = 0; i < MAX_WAVE_SLAM_CARDS; i++) {
        const card = slamCardRefs.current[i];
        if (card) card.visible = false;
        const ring = slamRingRefs.current[i];
        if (ring) ring.visible = false;
      }
      setHandIdle(true);
      setHandIdle(false);
    }

    // Keep Zone 3 (Behind-Glove Cuff) fine smoke emitters tracking both hands cleanly in world-rel coordinates
    if (leftHand && leftCuffSmokeGroupRef.current) {
      leftCuffSmokeGroupRef.current.position.set(
        leftHand.position.x * BOSS_V34_SCALE,
        leftHand.position.y * BOSS_V34_SCALE,
        leftHand.position.z * BOSS_V34_SCALE,
      );
      leftCuffSmokeGroupRef.current.rotation.copy(leftHand.rotation);
    }
    if (rightHand && rightCuffSmokeGroupRef.current) {
      rightCuffSmokeGroupRef.current.position.set(
        rightHand.position.x * BOSS_V34_SCALE,
        rightHand.position.y * BOSS_V34_SCALE,
        rightHand.position.z * BOSS_V34_SCALE,
      );
      rightCuffSmokeGroupRef.current.rotation.copy(rightHand.rotation);
    }

    // Apply zero-allocation live FK finger posing & subtle tabletop poise animation to both sculpted hands
    applyRiggedHandPose(screenLeftHandRig, t, leftOpenFactor, 0.0);
    applyRiggedHandPose(screenRightHandRig, t, rightOpenFactor, 2.15);

    const fling = flingAnimRef.current;
    if (curseCardRef.current) {
      if (fling.active) {
        fling.elapsed += dt;
        const u = Math.min(1, fling.elapsed / fling.duration);
        const ease = u * u * (3 - 2 * u);
        curseCardRef.current.visible = true;
        curseCardRef.current.position.lerpVectors(fling.startWorldRel, fling.targetWorldRel, ease);
        curseCardRef.current.position.y += Math.sin(u * Math.PI) * 2.1;
        curseCardRef.current.rotation.set(-0.6 + u * 2.4, u * Math.PI * 2, 0.3);
        if (u >= 1) {
          fling.active = false;
          curseCardRef.current.visible = false;
        }
      } else {
        curseCardRef.current.visible = false;
      }
    }

    const previewBob = reducedMotion ? 0 : Math.sin(t * 1.9) * 0.045;
    if (previewGroupRef.current) {
      previewGroupRef.current.position.y = previewBaseYRef.current.right + previewBob;
    }
    if (leftPreviewGroupRef.current) {
      leftPreviewGroupRef.current.position.y = previewBaseYRef.current.left + previewBob;
    }

    const uncontrolled = enemyNextAction?.crisisThreshold.status === 'uncontrolled';
    const baseEyeFade = shProg > 0 ? Math.max(0, 1 - shProg * 3.2) : 1;
    const eyeFade = baseEyeFade * (1 - defeatBlend);
    for (const em of eyeMatsRef.current) {
      if (shProg > 0) {
        const spark = shProg < 0.28 ? (Math.sin(t * 88) > 0 ? 2.4 : 0.3) * eyeFade : 0;
        em.emissive.set('#FFE6B5');
        em.emissiveIntensity = spark;
      } else if (isVictory) {
        em.emissive.set('#F5D284');
        em.emissiveIntensity = 1.25 * eyeFade;
      } else if (curseWave > 0.1 || attackWave > 0.1 || uncontrolled) {
        em.emissive.set('#FF4A3D');
        em.emissiveIntensity = (1.9 + Math.max(curseWave, attackWave) * 1.15) * eyeFade;
      } else if (dmgWave > 0.1) {
        em.emissive.set('#F5D796');
        em.emissiveIntensity = 0.95 * eyeFade;
      } else {
        em.emissive.set('#F5D284');
        em.emissiveIntensity = (1.6 + Math.sin(t * 2.5) * 0.15 + loomWave * 0.58 + slamWave * 0.45) * eyeFade;
      }
    }

    for (const sm of eyeHaloMatsRef.current) {
      sm.color.set(curseWave > 0.1 || attackWave > 0.1 || uncontrolled ? '#FF5E4D' : '#F5DFAA');
      sm.opacity = (0.17 + Math.sin(t * 2.5) * 0.04 + Math.max(attackWave, loomWave, slamWave * 0.6) * 0.1) * eyeFade;
    }

    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.65;
      const sc = canTarget ? 1.0 + Math.sin(t * 4.8) * 0.06 + (hoveredBoss ? 0.08 : 0) : 0.001;
      ringRef.current.scale.setScalar(sc);
    }
  });

  const previewHighlight =
    enemyNextAction?.crisisThreshold.status === 'uncontrolled' ? 'target_red' : 'target_gold';

  const renderPreviewWaveCard = (
    item: PreviewWaveCard,
    itemKey: string,
    localX: number,
    cardScale: number,
  ) => {
    const isHovered = hoveredPreviewKey === itemKey;
    return (
      <Card3D
        key={itemKey}
        cardId={item.cardId}
        practiceFace={practice?.faces[item.cardId]}
        lang={lang}
        position={[localX, isHovered ? 0.04 : 0, isHovered ? 0.08 : 0]}
        rotation={[0, 0, 0]}
        scale={isHovered ? cardScale * 1.05 : cardScale}
        hp={item.hp}
        baseMaxHp={item.hp}
        highlightMode={isHovered ? 'selected' : previewHighlight}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (!onInspectBoardCard) return;
          hoveredPreviewKeyRef.current = itemKey;
          setHoveredPreviewKey(itemKey);
          onInspectBoardCard(item.cardId, null);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          if (hoveredPreviewKeyRef.current === itemKey) {
            hoveredPreviewKeyRef.current = null;
            setHoveredPreviewKey(null);
            onInspectBoardCard?.(null, null);
            document.body.style.cursor = 'auto';
          }
        }}
      />
    );
  };

  // Position targeting halo cleanly over Enemy HQ [-0.1, 0.14, -2.52] relative to shadowEnemyRoot
  const enemyHqRel: [number, number, number] = [
    ANCHOR_POSITIONS.enemyHq[0] - ANCHOR_POSITIONS.shadowEnemyRoot[0],
    0.14 - ANCHOR_POSITIONS.shadowEnemyRoot[1],
    ANCHOR_POSITIONS.enemyHq[2] - ANCHOR_POSITIONS.shadowEnemyRoot[2],
  ];

  const renderTailoredSleeve = (isScreenLeft: boolean) => {
    const wx = isScreenLeft ? -0.0115 : 0.0115;
    const outerSign = isScreenLeft ? -1 : 1;
    return (
      <group position={[wx, 0.032, -0.076]}>
        {/* Matte kidskin leather wrist welt finishing the glove cuff seam */}
        <mesh
          geometry={sleeveAssets.weltGeom}
          material={sleeveAssets.weltMat}
          position={[0, 0, 0.002]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[0.03, 1.0, 0.022]}
          receiveShadow
          raycast={NOOP_RAYCAST}
        />
        {/* Whisper-thin muted archival ecru dress-shirt cuff edge */}
        <mesh
          geometry={sleeveAssets.shirtGeom}
          material={sleeveAssets.shirtMat}
          position={[0, 0, -0.012]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[0.0325, 1.0, 0.024]}
          receiveShadow
          raycast={NOOP_RAYCAST}
        />
        {/* Sleek tailored matte charcoal-wool overcoat sleeve receding cleanly into shadow */}
        <mesh
          geometry={sleeveAssets.coatGeom}
          material={sleeveAssets.coatMat}
          position={[0, 0.002, -0.158]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[0.037, 1.0, 0.0285]}
          castShadow
          receiveShadow
          raycast={NOOP_RAYCAST}
        />
        {/* Abyssal dark cap sealing the inner sleeve hollow */}
        <mesh
          geometry={sleeveAssets.capGeom}
          material={sleeveAssets.voidMat}
          position={[0, 0.001, -0.014]}
          scale={[0.031, 0.023, 1]}
          raycast={NOOP_RAYCAST}
        />
        {/* Twin refined miniature matte antique-brass Savile Row overcoat cuff buttons */}
        <mesh
          geometry={sleeveAssets.btnGeom}
          material={sleeveAssets.buttonMat}
          position={[outerSign * 0.0355, 0.004, -0.034]}
          scale={[0.55, 1.0, 1.0]}
          raycast={NOOP_RAYCAST}
        />
        <mesh
          geometry={sleeveAssets.btnGeom}
          material={sleeveAssets.buttonMat}
          position={[outerSign * 0.0365, 0.004, -0.052]}
          scale={[0.55, 1.0, 1.0]}
          raycast={NOOP_RAYCAST}
        />
      </group>
    );
  };

  return (
    <group>
      {/* Elevated Dark-Shrouded Elderly Market Elite seated ACROSS the far wooden edge */}
      <group ref={rootRef} position={ANCHOR_POSITIONS.shadowEnemyRoot}>
        {/* Single lightweight invisible hitbox covering Boss & Enemy HQ ONLY when targetable */}
        <mesh
          position={[0, 4.35, 1.4]}
          visible={canTarget}
          raycast={canTarget ? DEFAULT_MESH_RAYCAST : NOOP_RAYCAST}
          onClick={(e) => {
            if (!canTarget) return;
            e.stopPropagation();
            onTargetBoss();
          }}
          onPointerOver={(e) => {
            if (!canTarget) return;
            e.stopPropagation();
            hoveredBossRef.current = true;
            setHoveredBoss(true);
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            hoveredBossRef.current = false;
            setHoveredBoss(false);
            document.body.style.cursor = 'auto';
          }}
        >
          <boxGeometry args={[5.0, 5.0, 4.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>

        <group scale={BOSS_V34_SCALE}>
          <primitive object={bossScene} />

          {/* Screen-Left Hand (Boss's Anatomical RIGHT Hand) — Sculpted Matte Kidskin Glove + Tailored Coat Sleeve */}
          <group
            ref={leftHandRef}
            position={LEFT_HAND_REST}
            rotation={LEFT_HAND_REST_ROT}
            scale={HAND_LOCAL_SCALE}
          >
            <group rotation={SCREEN_LEFT_HAND_ORIENT}>
              <primitive object={screenLeftHandRig.scene} />
            </group>
            {renderTailoredSleeve(true)}
            {CUFF_MIST_RIBBONS.map((ribbon, idx) => (
              <mesh
                key={`lc-rib-${idx}`}
                position={ribbon.pos}
                rotation={ribbon.rot}
                material={smokeRibbons.leftCuffMats[idx]}
                raycast={NOOP_RAYCAST}
                renderOrder={2}
              >
                <planeGeometry args={[ribbon.size[0], ribbon.size[1], 6, 8]} />
              </mesh>
            ))}
          </group>

          {/* Screen-Right Hand (Boss's Anatomical LEFT Hand) — Sculpted Matte Kidskin Glove + Tailored Coat Sleeve */}
          <group
            ref={rightHandRef}
            position={RIGHT_HAND_REST}
            rotation={RIGHT_HAND_REST_ROT}
            scale={HAND_LOCAL_SCALE}
          >
            <group rotation={SCREEN_RIGHT_HAND_ORIENT}>
              <primitive object={screenRightHandRig.scene} />
            </group>
            {renderTailoredSleeve(false)}
            {CUFF_MIST_RIBBONS.map((ribbon, idx) => (
              <mesh
                key={`rc-rib-${idx}`}
                position={ribbon.pos}
                rotation={[ribbon.rot[0], -ribbon.rot[1], ribbon.rot[2]]}
                material={smokeRibbons.rightCuffMats[idx]}
                raycast={NOOP_RAYCAST}
                renderOrder={2}
              >
                <planeGeometry args={[ribbon.size[0], ribbon.size[1], 6, 8]} />
              </mesh>
            ))}
          </group>
        </group>

        {/* Pooled Active Cards & Simultaneous Impact Ink-Rings for Staggered Multi-Card Enemy Waves */}
        {Array.from({ length: MAX_WAVE_SLAM_CARDS }, (_, idx) => (
          <React.Fragment key={`slam-wave-slot-${idx}`}>
            <mesh
              ref={(el) => {
                slamCardRefs.current[idx] = el;
              }}
              geometry={cardPlaneGeom}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={7}
            >
              <meshStandardMaterial
                ref={(el) => {
                  slamCardMatRefs.current[idx] = el;
                }}
                color="#FFFFFF"
                roughness={0.48}
                metalness={0.05}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh
              ref={(el) => {
                slamRingRefs.current[idx] = el;
              }}
              geometry={slamRingGeom}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={6}
            >
              <meshBasicMaterial
                ref={(el) => {
                  slamRingMatRefs.current[idx] = el;
                }}
                color="#5C1814"
                transparent
                opacity={0}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </React.Fragment>
        ))}

        {/* Active Charred Curse Card Being Flung by Gloved Shadow Hand */}
        <mesh
          ref={curseCardRef}
          geometry={cardPlaneGeom}
          visible={false}
          raycast={NOOP_RAYCAST}
          renderOrder={7}
        >
          <meshStandardMaterial
            ref={curseCardMatRef}
            color="#FFFFFF"
            emissive="#641414"
            emissiveIntensity={0.28}
            roughness={0.55}
            metalness={0.05}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Zone 1: Fine Shadow Wisps & Micro-Particles strictly around the Head / Mask Rim */}
        <group
          ref={headSmokeGroupRef}
          position={[HEAD_REST[0] * BOSS_V34_SCALE, HEAD_REST[1] * BOSS_V34_SCALE, HEAD_REST[2] * BOSS_V34_SCALE]}
        >
          {HEAD_MIST_RIBBONS.map((ribbon, idx) => (
            <mesh
              key={`head-rib-${idx}`}
              position={ribbon.pos}
              rotation={ribbon.rot}
              material={smokeRibbons.headMats[idx]}
              raycast={NOOP_RAYCAST}
              renderOrder={1}
            >
              <planeGeometry args={[ribbon.size[0], ribbon.size[1], 6, 8]} />
            </mesh>
          ))}
          <points
            geometry={smokeParticles.headGeo}
            material={smokeParticles.material}
            raycast={NOOP_RAYCAST}
            frustumCulled={false}
            renderOrder={3}
          />
        </group>

        {/* Zone 2: Fine Curled Smoke Ribbons & Micro-Particles strictly beneath the Coat Collar */}
        <group
          ref={collarSmokeGroupRef}
          position={[COAT_REST[0] * BOSS_V34_SCALE, COAT_REST[1] * BOSS_V34_SCALE, COAT_REST[2] * BOSS_V34_SCALE]}
        >
          {COLLAR_MIST_RIBBONS.map((ribbon, idx) => (
            <mesh
              key={`collar-rib-${idx}`}
              position={ribbon.pos}
              rotation={ribbon.rot}
              material={smokeRibbons.collarMats[idx]}
              raycast={NOOP_RAYCAST}
              renderOrder={1}
            >
              <planeGeometry args={[ribbon.size[0], ribbon.size[1], 6, 8]} />
            </mesh>
          ))}
          <points
            geometry={smokeParticles.collarGeo}
            material={smokeParticles.material}
            raycast={NOOP_RAYCAST}
            frustumCulled={false}
            renderOrder={3}
          />
        </group>

        {/* Zone 3: Fine Trailing Micro-Particles directly behind both Glove Cuffs (world-scale 1.0) */}
        <group
          ref={leftCuffSmokeGroupRef}
          position={[
            LEFT_HAND_REST[0] * BOSS_V34_SCALE,
            LEFT_HAND_REST[1] * BOSS_V34_SCALE,
            LEFT_HAND_REST[2] * BOSS_V34_SCALE,
          ]}
          rotation={LEFT_HAND_REST_ROT}
        >
          <points
            geometry={smokeParticles.leftCuffGeo}
            material={smokeParticles.material}
            raycast={NOOP_RAYCAST}
            frustumCulled={false}
            renderOrder={3}
          />
        </group>

        <group
          ref={rightCuffSmokeGroupRef}
          position={[
            RIGHT_HAND_REST[0] * BOSS_V34_SCALE,
            RIGHT_HAND_REST[1] * BOSS_V34_SCALE,
            RIGHT_HAND_REST[2] * BOSS_V34_SCALE,
          ]}
          rotation={RIGHT_HAND_REST_ROT}
        >
          <points
            geometry={smokeParticles.rightCuffGeo}
            material={smokeParticles.material}
            raycast={NOOP_RAYCAST}
            frustumCulled={false}
            renderOrder={3}
          />
        </group>

        {/* Mask-Shatter Walnut & Brass Fragment Burst on P = 0 Boss Defeat */}
        <instancedMesh
          ref={shatterShardsRef}
          args={[shardAssets.geo, shardAssets.mat, shardSeeds.length]}
          visible={false}
          frustumCulled={false}
          raycast={NOOP_RAYCAST}
          renderOrder={8}
        />

        {/* Matte Antique-Brass Targeting Halo over Enemy HQ when Boss is targetable */}
        <mesh
          ref={ringRef}
          position={enemyHqRel}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={canTarget}
          raycast={NOOP_RAYCAST}
        >
          <ringGeometry args={[1.15, 1.36, 36]} />
          <meshBasicMaterial
            color={hoveredBoss ? '#EFE4C4' : '#B59352'}
            transparent
            opacity={hoveredBoss ? 0.88 : 0.62}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Enemy Next-Action Preview Row(s) hovering cleanly beside Boss (splits symmetrically across right & left for 3+ cards) */}
      {!isShattered && !hidePreviewCard && enemyNextAction && (
        <>
          <group
            ref={previewGroupRef}
            position={previewLayout.right.position}
            rotation={previewLayout.right.rotation}
          >
            {previewWave.length === 0 ? (
              <Card3D
                key="final-reckoning"
                cardId="em_sovereign_debt"
                lang={lang}
                position={[0, 0, 0]}
                rotation={[0, 0, 0]}
                scale={previewLayout.right.cardScale}
                textureOverride={finalReckoningTex}
                highlightMode={previewHighlight}
              />
            ) : (
              rightPreviewItems.map((item, idx) => {
                const localX =
                  rightPreviewItems.length <= 1
                    ? 0
                    : (idx - (rightPreviewItems.length - 1) / 2) * previewLayout.right.cardStep;
                return renderPreviewWaveCard(
                  item,
                  `right-${item.cardId}-${idx}`,
                  localX,
                  previewLayout.right.cardScale,
                );
              })
            )}

            {/* Dignified Archival Intent Plaque centered above Right Preview Group */}
            {intentTagTex && (
              <mesh
                position={[0, previewLayout.right.plaqueY, 0.04]}
                raycast={NOOP_RAYCAST}
                renderOrder={5}
              >
                <planeGeometry args={previewLayout.right.plaqueSize} />
                <meshBasicMaterial map={intentTagTex} transparent side={THREE.DoubleSide} />
              </mesh>
            )}
          </group>

          {previewLayout.left && leftPreviewItems.length > 0 && (
            <group
              ref={leftPreviewGroupRef}
              position={previewLayout.left.position}
              rotation={previewLayout.left.rotation}
            >
              {leftPreviewItems.map((item, idx) => {
                const localX =
                  leftPreviewItems.length <= 1
                    ? 0
                    : (idx - (leftPreviewItems.length - 1) / 2) * previewLayout.left!.cardStep;
                return renderPreviewWaveCard(
                  item,
                  `left-${item.cardId}-${idx}`,
                  localX,
                  previewLayout.left!.cardScale,
                );
              })}

              {/* Compact Matching Archival Plaque centered above Left Overflow Group */}
              {leftIntentTagTex && (
                <mesh
                  position={[0, previewLayout.left.plaqueY, 0.04]}
                  raycast={NOOP_RAYCAST}
                  renderOrder={5}
                >
                  <planeGeometry args={previewLayout.left.plaqueSize} />
                  <meshBasicMaterial map={leftIntentTagTex} transparent side={THREE.DoubleSide} />
                </mesh>
              )}
            </group>
          )}
        </>
      )}
    </group>
  );
};

useGLTF.preload('./assets/models/enemy_black_mist_hat.glb');
useGLTF.preload('./assets/models/enemy_hand_left.glb');
useGLTF.preload('./assets/models/enemy_hand_right.glb');
