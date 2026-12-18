import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CardId, EnemyNextActionPreview, LanguageMode } from '../engine/types';
import { createBlackMistMaterial } from './shaders';
import { ANCHOR_POSITIONS } from './spatialAnchors';
import { Card3D } from './Card3D';
import { getOrCreateCardTexture, getOrCreateFinalReckoningTexture } from './CardTextureCache';
import type { BossCurseFlingTrigger, BossHandSlamTrigger } from '../sequencer/types';

export interface BlackMistBossProps {
  bossPower: number;
  lang: LanguageMode;
  canTarget: boolean;
  isTaunted: boolean;
  enemyNextAction?: EnemyNextActionPreview;
  attackNonce: number;
  curseNonce: number;
  damageNonce: number;
  loomNonce?: number;
  handSlam?: BossHandSlamTrigger | null;
  curseFling?: BossCurseFlingTrigger | null;
  onTargetBoss: () => void;
  onInspectBoardCard?: (cardId: CardId | null) => void;
  quality?: 'low' | 'medium' | 'high';
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;
const BOSS_SHADOW_CASTERS = new Set(['mask_mesh', 'fedora_felt_body']);

/**
 * V3.6 Elevated Aristocratic Boss Proportions & Sculpted Matte Kidskin-Glove Hands (Round 2 Req #3 & #8):
 * - Root at [-0.1, -1.78, -5.45] (`BOSS_V34_SCALE = 4.0`).
 * - Head (`hat_root`): `HEAD_LOCAL_SCALE = 1.38` (world scale `5.52`) elevated to `HEAD_REST = [0, 1.24, 0]`
 *   -> chin world `Y = +1.86` (+0.69m vertical dark-chest separation above wrists!), fedora crown `Y = +5.06`
 *   (8.5% from top edge — unclipped & cleanly below top HUD at both 1440×900 and 1280×720).
 * - Body (`upper_trenchcoat`): `COAT_LOCAL_SCALE = 1.42` (world scale `5.68`) at `COAT_REST = [0, 0.85, 0]`
 *   giving broad commanding shoulders (±2.87m) and tall dark neck/chest continuity down behind the desk edge (`Y=-0.36`).
 * - Hands: Genuine open-source sculpted MIT-licensed 25-joint WebXR rigged hands (`enemy_hand_right.glb` on screen-left,
 *   `enemy_hand_left.glb` on screen-right) at refined sleek scale `HAND_LOCAL_SCALE = 2.75` (world scale `11.0`,
 *   hand width ~1.13m, arch top `Y = +1.17m`, fingertips planted flush on walnut desk at `Y = +0.023m, Z = -2.65m`),
 *   posed via exact FK into an aristocratic arched tabletop card-player posture with matte pebbled kidskin-leather
 *   dress-glove PBR textures + tailored matte charcoal-wool overcoat sleeves.
 */
const BOSS_V34_SCALE = 4.0;
const HEAD_LOCAL_SCALE = 1.38;
const COAT_LOCAL_SCALE = 1.42;
const HAND_LOCAL_SCALE = 2.75;

const HEAD_REST: [number, number, number] = [0, 1.24, 0];
const COAT_REST: [number, number, number] = [0, 0.85, 0];

/** Local positions inside bossScene (scaled by 4.0) placing sleek sculpted hands at world [-2.34/+2.14, +0.54, -3.71] (fingertips at Y=+0.023, Z=-2.65) */
const LEFT_HAND_REST: [number, number, number] = [-0.56, 0.58, 0.435];
const RIGHT_HAND_REST: [number, number, number] = [0.56, 0.58, 0.435];

/** Exact SO(3) Euler XYZ rotations orienting WebXR hands palm-down facing player (+Z) with thumbs inward */
const SCREEN_LEFT_HAND_ORIENT: [number, number, number] = [-Math.PI, -Math.PI / 2, -Math.PI / 2];
const SCREEN_RIGHT_HAND_ORIENT: [number, number, number] = [-Math.PI, Math.PI / 2, Math.PI / 2];

/**
 * Central abyssal shadow cloak elevated proportionally behind the raised head & broad shoulders (width <= 5.4m)
 * while keeping the flanking left & right darkened arched windows, pilasters & sconces unobstructed.
 */
const MIST_LAYERS: ReadonlyArray<{
  pos: [number, number, number];
  rot: [number, number, number];
  size: [number, number];
  seed: number;
  opacity: number;
  wispColor: string;
  renderOrder: number;
}> = [
  { pos: [0.0, 4.75, -1.28], rot: [-0.04, 0.0, 0.0], size: [5.5, 5.4], seed: 0.94, opacity: 0.93, wispColor: '#020203', renderOrder: 0 },
  { pos: [0.0, 4.45, -0.78], rot: [-0.06, 0.0, 0.0], size: [4.8, 4.7], seed: 0.17, opacity: 0.9, wispColor: '#040507', renderOrder: 1 },
  { pos: [0.0, 3.55, -0.46], rot: [-0.12, 0.02, -0.02], size: [4.3, 3.2], seed: 0.59, opacity: 0.85, wispColor: '#050608', renderOrder: 2 },
];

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

/** Base aristocratic arched tabletop card-player joint pose: [flexRad (local +X, negative=curl toward palm), splayRad (local +Y)] */
const BASE_FINGER_POSE: Record<string, readonly [number, number]> = {
  'thumb-metacarpal': [-12 * DEG, -4 * DEG],
  'thumb-phalanx-proximal': [-16 * DEG, 0],
  'thumb-phalanx-distal': [-14 * DEG, 0],
  'index-finger-metacarpal': [-4 * DEG, 3 * DEG],
  'index-finger-phalanx-proximal': [-28 * DEG, 2 * DEG],
  'index-finger-phalanx-intermediate': [-30 * DEG, 0],
  'index-finger-phalanx-distal': [-10 * DEG, 0],
  'middle-finger-metacarpal': [-4 * DEG, 0],
  'middle-finger-phalanx-proximal': [-26 * DEG, 0],
  'middle-finger-phalanx-intermediate': [-34 * DEG, 0],
  'middle-finger-phalanx-distal': [-12 * DEG, 0],
  'ring-finger-metacarpal': [-4 * DEG, -2.5 * DEG],
  'ring-finger-phalanx-proximal': [-28 * DEG, -2 * DEG],
  'ring-finger-phalanx-intermediate': [-32 * DEG, 0],
  'ring-finger-phalanx-distal': [-12 * DEG, 0],
  'pinky-finger-metacarpal': [-5 * DEG, -5 * DEG],
  'pinky-finger-phalanx-proximal': [-32 * DEG, -3.5 * DEG],
  'pinky-finger-phalanx-intermediate': [-28 * DEG, 0],
  'pinky-finger-phalanx-distal': [-10 * DEG, 0],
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

function createIntentTagTexture(topLine: string, subLine: string, isDanger: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 116;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isDanger ? '#380E0F' : '#191410';
    ctx.fillRect(0, 0, 420, 116);

    ctx.strokeStyle = isDanger ? '#B8332A' : '#967A50';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 412, 108);
    ctx.strokeStyle = 'rgba(198, 174, 134, 0.42)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(12, 12, 396, 92);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isDanger ? '#F6B8AE' : '#EFE7D6';
    ctx.font = 'bold 31px "Songti SC", "STSong", "Kaiti SC", "Times New Roman", serif';
    ctx.fillText(topLine, 210, 42);

    ctx.fillStyle = '#D1BE9B';
    ctx.font = 'bold 25px "Times New Roman", "Kaiti SC", serif';
    ctx.fillText(subLine, 210, 84);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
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
  enemyNextAction,
  attackNonce,
  curseNonce,
  damageNonce,
  loomNonce = 0,
  handSlam = null,
  curseFling = null,
  onTargetBoss,
  onInspectBoardCard,
  quality = 'medium',
}) => {
  const gltf = useGLTF('./assets/models/enemy_black_mist_hat.glb');
  const rightHandGltf = useGLTF('./assets/models/enemy_hand_right.glb');
  const leftHandGltf = useGLTF('./assets/models/enemy_hand_left.glb');

  const bossScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const leatherTextures = useMemo(() => getOrCreateKidskinLeatherTextures(), []);
  const activeMistCount = quality === 'low' ? 2 : MIST_LAYERS.length;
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
  const slamCardRef = useRef<THREE.Mesh>(null);
  const slamCardMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const curseCardRef = useRef<THREE.Mesh>(null);
  const curseCardMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const previewGroupRef = useRef<THREE.Group>(null);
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

  const slamAnimRef = useRef({
    active: false,
    elapsed: 0,
    duration: 0.9,
    impactRatio: 0.58,
    useLeft: false,
    targetWorldRel: new THREE.Vector3(0, 5.8, 4.8),
  });

  const flingAnimRef = useRef({
    active: false,
    elapsed: 0,
    duration: 0.68,
    startWorldRel: new THREE.Vector3(-2.1, 2.4, 2.5),
    targetWorldRel: new THREE.Vector3(0, 7.0, 11.5),
  });

  const eyeHaloTex = useMemo(() => createEyeHaloTexture(), []);

  const mistMaterials = useMemo(() => {
    return MIST_LAYERS.map((layer) =>
      createBlackMistMaterial({
        intensity: 1.0,
        opacity: layer.opacity,
        seed: layer.seed,
        coreColor: '#010102',
        edgeColor: '#040507',
        wispColor: layer.wispColor,
        accentColor: '#3E0B0E',
      }),
    );
  }, []);

  const cardPlaneGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(1.1, 1.65);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, 1 - uv.getY(i));
    }
    uv.needsUpdate = true;
    return g;
  }, []);

  useEffect(() => {
    return () => {
      mistMaterials.forEach((m) => m.dispose());
      eyeHaloTex.dispose();
      cardPlaneGeom.dispose();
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
    };
  }, [mistMaterials, eyeHaloTex, cardPlaneGeom, leatherMaterial, sleeveAssets]);

  // Discover GLB hierarchy, elevate head & shoulders proportionally, and hide legacy sausage-glove/cuff meshes
  useEffect(() => {
    const eyes: THREE.MeshStandardMaterial[] = [];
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
        obj.name !== 'eye_left' &&
        obj.name !== 'eye_right' &&
        obj.name !== 'eye_socket_void' &&
        obj.name !== 'hat_inner_void';

      if (obj.name === 'eye_left' || obj.name === 'eye_right') {
        const origMat = obj.material;
        const mat = (origMat as THREE.MeshStandardMaterial).clone();
        mat.color.set('#FFF6DC');
        mat.emissive.set('#F5D284');
        mat.emissiveIntensity = 5.4;
        mat.toneMapped = false;
        obj.material = mat;
        replacedMats.push({ mesh: obj, original: origMat, cloned: mat });
        eyes.push(mat);

        if (obj.parent) {
          const spMat = new THREE.SpriteMaterial({
            map: eyeHaloTex,
            color: '#F5DFAA',
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const sprite = new THREE.Sprite(spMat);
          sprite.raycast = NOOP_RAYCAST;
          // Positioned subtly inside recessed hollow wooden almond eye aperture (z=+0.104 -> +0.116)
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

  const intentTagTex = useMemo(() => {
    if (!enemyNextAction) return null;
    if (enemyNextAction.upcomingDropCard) {
      const up = enemyNextAction.upcomingDropCard;
      const top = lang === 'en' ? `NEXT: ${up.yearLabel}` : `下回合入场 · ${up.yearLabel}`;
      const sub =
        lang === 'en'
          ? `Pressure +${up.bossPowerSurge} · HP ${up.hp}${up.tauntBoss ? ' · TAUNT' : ''}`
          : `危机压力 +${up.bossPowerSurge} · 生命 ${up.hp}${up.tauntBoss ? ' · 嘲讽' : ''}`;
      return createIntentTagTexture(top, sub, up.tauntBoss);
    }
    const ct = enemyNextAction.crisisThreshold;
    const top = lang === 'en' ? 'FINAL VERDICT' : '第3回合 · 终局危机裁决';
    const sub =
      lang === 'en'
        ? `Pressure ${ct.currentP} / Limit ${ct.maxControlP}`
        : `当前压力 ${ct.currentP} / 崩盘红线 ${ct.maxControlP}`;
    return createIntentTagTexture(top, sub, ct.status === 'uncontrolled');
  }, [enemyNextAction, lang]);

  useEffect(() => {
    return () => {
      intentTagTex?.dispose();
    };
  }, [intentTagTex]);

  const finalReckoningTex = useMemo(() => {
    if (!enemyNextAction || enemyNextAction.upcomingDropCard !== null) return null;
    return getOrCreateFinalReckoningTexture(
      enemyNextAction.crisisThreshold,
      enemyNextAction.bossAttack,
      lang,
    );
  }, [enemyNextAction, lang]);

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

  useEffect(() => {
    if (!handSlam || handSlam.nonce === 0) {
      slamAnimRef.current.active = false;
      if (slamCardRef.current) slamCardRef.current.visible = false;
      return;
    }
    const rootPos = ANCHOR_POSITIONS.shadowEnemyRoot;
    slamAnimRef.current = {
      active: true,
      elapsed: 0,
      duration: Math.max(0.45, (handSlam.durationMs ?? 900) / 1000),
      impactRatio: THREE.MathUtils.clamp(handSlam.impactRatio ?? 0.58, 0.42, 0.74),
      useLeft: handSlam.slotIndex <= 1,
      targetWorldRel: new THREE.Vector3(
        handSlam.targetPos[0] - rootPos[0],
        handSlam.targetPos[1] - rootPos[1] + 0.06,
        handSlam.targetPos[2] - rootPos[2],
      ),
    };
    if (slamCardMatRef.current) {
      slamCardMatRef.current.map = getOrCreateCardTexture({
        cardId: handSlam.cardId,
        lang,
      });
      slamCardMatRef.current.needsUpdate = true;
    }
  }, [handSlam, lang]);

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
        lang,
      });
      curseCardMatRef.current.needsUpdate = true;
    }
  }, [curseFling, lang]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const rootY = ANCHOR_POSITIONS.shadowEnemyRoot[1];

    if (attackTimer.current > 0) attackTimer.current = Math.max(0, attackTimer.current - dt);
    if (curseTimer.current > 0) curseTimer.current = Math.max(0, curseTimer.current - dt);
    if (damageTimer.current > 0) damageTimer.current = Math.max(0, damageTimer.current - dt);
    if (loomTimer.current > 0) loomTimer.current = Math.max(0, loomTimer.current - dt);

    const powerFactor = THREE.MathUtils.clamp(0.6 + bossPower / 24, 0.6, 2.5);
    const attackWave = attackTimer.current > 0 ? Math.sin((attackTimer.current / 0.85) * Math.PI) : 0;
    const curseWave = curseTimer.current > 0 ? Math.sin((curseTimer.current / 0.9) * Math.PI) : 0;
    const dmgWave = damageTimer.current > 0 ? Math.sin((damageTimer.current / 0.48) * Math.PI) : 0;
    const loomWave = loomTimer.current > 0 ? Math.sin((loomTimer.current / 0.72) * Math.PI) : 0;

    const pulseVal = Math.max(attackWave * 1.4, curseWave * 1.45, dmgWave * 0.95, loomWave * 1.1);
    for (let i = 0; i < activeMistCount; i++) {
      const mat = mistMaterials[i];
      mat.uniforms.uTime.value = t;
      mat.uniforms.uIntensity.value = powerFactor;
      mat.uniforms.uPulse.value = pulseVal;
    }

    // Subdued colossal breathing so the elevated head feels heavy & ancient rather than bouncy
    const bobLocal = Math.sin(t * 0.95) * 0.007;
    const tiltZ = Math.sin(t * 0.62) * 0.013;
    const leanZ = attackWave * 0.09 + loomWave * 0.065 - dmgWave * 0.03;
    const recoilX = Math.sin(t * 54) * dmgWave * 0.025;

    if (hatRootRef.current) {
      hatRootRef.current.position.set(
        hatRestPos.current.x + recoilX,
        hatRestPos.current.y + bobLocal + attackWave * 0.012 + loomWave * 0.01,
        hatRestPos.current.z + leanZ,
      );
      hatRootRef.current.rotation.set(
        0.045 + attackWave * 0.11 + loomWave * 0.065 - curseWave * 0.05,
        Math.sin(t * 0.42) * 0.028,
        tiltZ + curseWave * 0.045,
      );
    }

    if (coatRootRef.current) {
      coatRootRef.current.position.set(
        coatRestPos.current.x + recoilX * 0.5,
        coatRestPos.current.y + bobLocal * 0.5,
        coatRestPos.current.z + leanZ * 0.6,
      );
      coatRootRef.current.rotation.set(attackWave * 0.06 + loomWave * 0.04, 0, tiltZ * 0.4);
    }

    const leftHand = leftHandRef.current;
    const rightHand = rightHandRef.current;
    const slam = slamAnimRef.current;

    let leftOpenFactor = Math.max(attackWave * 0.35, curseWave * 0.5);
    let rightOpenFactor = attackWave * 0.35;

    if (slam.active) {
      slam.elapsed += dt;
      const u = Math.min(1, slam.elapsed / slam.duration);
      const activeHand = slam.useLeft ? leftHand : rightHand;
      const rest = slam.useLeft ? leftRestPos.current : rightRestPos.current;

      const invS = 1 / BOSS_V34_SCALE;
      const startWx = rest.x * BOSS_V34_SCALE;
      const startWy = rest.y * BOSS_V34_SCALE;
      const startWz = rest.z * BOSS_V34_SCALE;
      // Synced to sculpted WebXR hand geometry (world scale 11.0): finger pads at +0.78m Z, fingertips at -0.52m Y
      const palmZOffset = -0.78;
      const palmYOffset = 0.54;
      const targetHandX = slam.targetWorldRel.x;
      const targetHandY = slam.targetWorldRel.y + palmYOffset;
      const targetHandZ = slam.targetWorldRel.z + palmZOffset;
      const hoverWy = 2.35 - rootY;
      const diagSign = slam.useLeft ? -1 : 1;

      const windEnd = slam.impactRatio * 0.62;
      const holdEnd = slam.impactRatio * 0.82;
      const hitEnd = slam.impactRatio;

      let wx = startWx;
      let wy = startWy;
      let wz = startWz;
      let cardX = slam.targetWorldRel.x;
      let cardY = hoverWy - palmYOffset;
      let cardZ = slam.targetWorldRel.z;
      let pitch = 0;
      let roll = 0;
      let slamFingerOpen = 0;

      if (u < windEnd) {
        const p = 1 - Math.pow(1 - u / Math.max(0.08, windEnd), 3);
        wx = THREE.MathUtils.lerp(startWx, targetHandX + diagSign * 0.32, p);
        wy = THREE.MathUtils.lerp(startWy + 0.3, hoverWy, p);
        wz = THREE.MathUtils.lerp(startWz, targetHandZ - 0.22, p);
        cardX = wx;
        cardY = wy - palmYOffset;
        cardZ = wz - palmZOffset;
        pitch = -0.18 * p;
        roll = diagSign * 0.12 * p;
        slamFingerOpen = 0.45 * p;
      } else if (u < holdEnd) {
        const p = (u - windEnd) / Math.max(0.05, holdEnd - windEnd);
        wx = targetHandX + diagSign * 0.32;
        wy = hoverWy + Math.sin(p * Math.PI) * 0.14;
        wz = targetHandZ - 0.22;
        cardX = wx;
        cardY = wy - palmYOffset;
        cardZ = wz - palmZOffset;
        pitch = -0.2;
        roll = diagSign * 0.14;
        slamFingerOpen = 0.5;
      } else if (u < hitEnd) {
        const p = (u - holdEnd) / Math.max(0.04, hitEnd - holdEnd);
        const slamEase = p * p * p;
        wx = THREE.MathUtils.lerp(targetHandX + diagSign * 0.32, targetHandX, slamEase);
        wy = THREE.MathUtils.lerp(hoverWy, targetHandY, slamEase);
        wz = THREE.MathUtils.lerp(targetHandZ - 0.22, targetHandZ, slamEase);
        cardX = wx;
        cardY = Math.max(0.08 - rootY, wy - palmYOffset);
        cardZ = wz - palmZOffset;
        pitch = THREE.MathUtils.lerp(-0.2, 0.08, slamEase);
        roll = THREE.MathUtils.lerp(diagSign * 0.14, 0, slamEase);
        slamFingerOpen = THREE.MathUtils.lerp(0.5, 0.72, slamEase);
      } else {
        const p = 1 - Math.pow(1 - (u - hitEnd) / Math.max(0.1, 1 - hitEnd), 2);
        wx = THREE.MathUtils.lerp(targetHandX, startWx, p);
        wy = THREE.MathUtils.lerp(targetHandY + 0.22, startWy, p);
        wz = THREE.MathUtils.lerp(targetHandZ, startWz, p);
        pitch = THREE.MathUtils.lerp(0.08, 0.0, p);
        roll = 0;
        slamFingerOpen = THREE.MathUtils.lerp(0.72, 0.0, p);
      }

      if (slam.useLeft) {
        leftOpenFactor = Math.max(leftOpenFactor, slamFingerOpen);
      } else {
        rightOpenFactor = Math.max(rightOpenFactor, slamFingerOpen);
      }

      if (activeHand) {
        activeHand.position.set(wx * invS, wy * invS, wz * invS);
        activeHand.rotation.set(pitch, slam.useLeft ? 0.14 : -0.14, roll);
      }
      if (slamCardRef.current) {
        slamCardRef.current.visible = u < hitEnd;
        slamCardRef.current.position.set(cardX, cardY, cardZ);
        slamCardRef.current.rotation.set(
          THREE.MathUtils.lerp(-0.4, -Math.PI / 2, Math.min(1, u / hitEnd)),
          0,
          (1 - Math.min(1, u / hitEnd)) * diagSign * 0.22,
        );
      }
      if (u >= 1) {
        slam.active = false;
        if (slamCardRef.current) slamCardRef.current.visible = false;
      }
    } else {
      if (slamCardRef.current) slamCardRef.current.visible = false;
      if (leftHand) {
        leftHand.position.set(
          leftRestPos.current.x + Math.sin(t * 0.85) * 0.005,
          leftRestPos.current.y + Math.sin(t * 1.15) * 0.0025 + attackWave * 0.05 + curseWave * 0.07,
          leftRestPos.current.z + attackWave * 0.08 + curseWave * 0.1,
        );
        leftHand.rotation.set(-attackWave * 0.12 - curseWave * 0.16, 0.14, 0);
      }
      if (rightHand) {
        rightHand.position.set(
          rightRestPos.current.x - Math.sin(t * 0.8) * 0.005,
          rightRestPos.current.y + Math.cos(t * 1.1) * 0.0025 + attackWave * 0.05,
          rightRestPos.current.z + attackWave * 0.08,
        );
        rightHand.rotation.set(-attackWave * 0.12, -0.14, 0);
      }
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

    if (previewGroupRef.current) {
      previewGroupRef.current.position.y =
        ANCHOR_POSITIONS.enemyPreviewCard[1] + Math.sin(t * 1.9) * 0.045;
    }

    const uncontrolled = enemyNextAction?.crisisThreshold.status === 'uncontrolled';
    for (const em of eyeMatsRef.current) {
      if (curseWave > 0.1 || attackWave > 0.1 || uncontrolled) {
        em.emissive.set('#FF4A3D');
        em.emissiveIntensity = 5.8 + Math.max(curseWave, attackWave) * 3.0;
      } else if (dmgWave > 0.1) {
        em.emissive.set('#F5D796');
        em.emissiveIntensity = 2.6;
      } else {
        em.emissive.set('#F5D284');
        em.emissiveIntensity = 5.4 + Math.sin(t * 2.5) * 0.45 + loomWave * 2.2;
      }
    }

    for (const sm of eyeHaloMatsRef.current) {
      sm.color.set(curseWave > 0.1 || attackWave > 0.1 || uncontrolled ? '#FF5E4D' : '#F5DFAA');
      sm.opacity = 0.5 + Math.sin(t * 2.5) * 0.1 + Math.max(attackWave, loomWave) * 0.28;
    }

    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.65;
      const sc = canTarget ? 1.0 + Math.sin(t * 4.8) * 0.06 + (hoveredBoss ? 0.08 : 0) : 0.001;
      ringRef.current.scale.setScalar(sc);
    }
  });

  const upcomingCard = enemyNextAction?.upcomingDropCard ?? null;
  const previewCardId: CardId = upcomingCard?.cardId ?? 'em_sovereign_debt';
  const previewHighlight =
    enemyNextAction?.crisisThreshold.status === 'uncontrolled' ? 'target_red' : 'target_gold';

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
            rotation={[0, 0.14, 0]}
            scale={HAND_LOCAL_SCALE}
          >
            <group rotation={SCREEN_LEFT_HAND_ORIENT}>
              <primitive object={screenLeftHandRig.scene} />
            </group>
            {renderTailoredSleeve(true)}
          </group>

          {/* Screen-Right Hand (Boss's Anatomical LEFT Hand) — Sculpted Matte Kidskin Glove + Tailored Coat Sleeve */}
          <group
            ref={rightHandRef}
            position={RIGHT_HAND_REST}
            rotation={[0, -0.14, 0]}
            scale={HAND_LOCAL_SCALE}
          >
            <group rotation={SCREEN_RIGHT_HAND_ORIENT}>
              <primitive object={screenRightHandRig.scene} />
            </group>
            {renderTailoredSleeve(false)}
          </group>
        </group>

        {/* Active Card Being Slapped Down by Gloved Shadow Hand */}
        <mesh
          ref={slamCardRef}
          geometry={cardPlaneGeom}
          visible={false}
          raycast={NOOP_RAYCAST}
          renderOrder={7}
        >
          <meshStandardMaterial
            ref={slamCardMatRef}
            color="#FFFFFF"
            roughness={0.48}
            metalness={0.05}
            side={THREE.DoubleSide}
          />
        </mesh>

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

        {/* Abyssal Pitch-Black Amorphous Shadow Void Backdrop Layers (quality-scaled 2 or 3 planes) */}
        {MIST_LAYERS.slice(0, activeMistCount).map((layer, idx) => (
          <mesh
            key={idx}
            position={layer.pos}
            rotation={layer.rot}
            material={mistMaterials[idx]}
            raycast={NOOP_RAYCAST}
            renderOrder={layer.renderOrder}
          >
            <planeGeometry args={[layer.size[0], layer.size[1], 8, 8]} />
          </mesh>
        ))}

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

      {/* Enemy Next-Action Preview Card hovering prominently on Enemy's RIGHT */}
      {enemyNextAction && (
        <group
          ref={previewGroupRef}
          position={ANCHOR_POSITIONS.enemyPreviewCard}
          rotation={[-0.2, -0.26, 0.03]}
        >
          <Card3D
            cardId={previewCardId}
            lang={lang}
            position={[0, 0, 0]}
            rotation={[0, 0, 0]}
            scale={0.92}
            hp={upcomingCard?.hp}
            baseMaxHp={upcomingCard?.hp}
            textureOverride={upcomingCard ? null : finalReckoningTex}
            highlightMode={previewHighlight}
            onPointerOver={(e) => {
              e.stopPropagation();
              if (upcomingCard && onInspectBoardCard) {
                onInspectBoardCard(upcomingCard.cardId);
                document.body.style.cursor = 'pointer';
              }
            }}
            onPointerOut={() => {
              onInspectBoardCard?.(null);
              document.body.style.cursor = 'auto';
            }}
          />

          {/* Dignified Archival Intent Plaque mounted above Preview Card */}
          {intentTagTex && (
            <mesh position={[0, 1.08, 0.04]} raycast={NOOP_RAYCAST} renderOrder={5}>
              <planeGeometry args={[1.46, 0.41]} />
              <meshBasicMaterial map={intentTagTex} transparent side={THREE.DoubleSide} />
            </mesh>
          )}
        </group>
      )}
    </group>
  );
};

useGLTF.preload('./assets/models/enemy_black_mist_hat.glb');
useGLTF.preload('./assets/models/enemy_hand_left.glb');
useGLTF.preload('./assets/models/enemy_hand_right.glb');
