import type { PracticeView } from '../data/practiceDesk';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  LanguageMode,
  MinionInstance,
  OngoingInstance,
  StagedPolicyCard,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { Card3D } from './Card3D';
import { getOrCreateCardTexture } from './CardTextureCache';
import {
  ENEMY_ONGOING_POSITIONS,
  ENEMY_ROW_Z,
  PLAYER_ONGOING_POSITIONS,
  PLAYER_ROW_Z,
  SLOT_COLUMNS_X,
  getPlayerOngoingAnchor,
  getStagedPolicyAnchor,
} from './spatialAnchors';
import type {
  CardActivationTone,
  CardActivationTrigger,
  EnemySpotlightTrigger,
  MinionHitTrigger,
  MinionIncapacitateTrigger,
  MinionLungeTrigger,
  OngoingPulseTrigger,
  StagedPolicyVanishItem,
  StagedPolicyVanishTrigger,
} from '../sequencer/types';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function parsePlayIdOrder(playId: string | undefined): number {
  if (!playId) return Number.POSITIVE_INFINITY;
  const match = /(\d+)$/.exec(playId);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

// Re-export anchors so any existing callers stay 100% compatible
export {
  SLOT_COLUMNS_X,
  ENEMY_ROW_Z,
  PLAYER_ROW_Z,
  PLAYER_ONGOING_POSITIONS,
  ENEMY_ONGOING_POSITIONS,
};

export interface BattlefieldSlotsProps {
  practice?: PracticeView;
  enemyMinions: MinionInstance[];
  playerMinions: MinionInstance[];
  playerOngoing: OngoingInstance[];
  enemyOngoing: OngoingInstance[];
  /** Staged short-term policy cards enacted this turn, overlaid atop the 5-card player row */
  stagedPolicyCards?: StagedPolicyCard[];
  /** True while user is choosing a specific enacted policy card on the table to undo */
  undoSelecting?: boolean;
  /** True while in dedicated statues close-up view (disables card raycasting so blank-area clicks exit cleanly) */
  statuesView?: boolean;
  lang: LanguageMode;
  validEnemyTargetIds: string[];
  validShieldTargetIds: string[];
  minionLunge?: MinionLungeTrigger | null;
  minionHit?: MinionHitTrigger | null;
  minionIncapacitate?: MinionIncapacitateTrigger | null;
  ongoingPulse?: OngoingPulseTrigger | null;
  /** Per-card activation pulses for 5-slot cards (institutions & regimes) and waiting-area policies */
  cardActivations?: CardActivationTrigger[];
  /** Dedicated 3D vanish dissolve choreography for waiting-area staged policies (turn-end, undo, shatter) */
  stagedPolicyVanish?: StagedPolicyVanishTrigger | null;
  /** Reduced motion accessibility parity */
  reducedMotion?: boolean;
  /** Resets transient vanish ghosts immediately across stage transitions / resets / skipAll */
  sceneResetKey?: string;
  /** Highlights and elevates a newly deployed enemy card during its close-up spotlight beat */
  enemySpotlight?: EnemySpotlightTrigger | null;
  /** Highlights the responsible right-wing locking Regime when player clicks a forbidden hand card */
  highlightedRegimeInstanceId?: string | null;
  highlightedRegimeNonce?: number;
  onTargetEnemy: (instanceId: string) => void;
  onTargetShield: (instanceId: string) => void;
  onSelectUndoPolicy?: (playId: string) => void;
  onHoverTarget?: (target: { pos: [number, number, number]; hostile: boolean } | null) => void;
  onInspectBoardCard: (
    cardId: MinionInstance['cardId'] | OngoingInstance['cardId'] | null,
    instanceId?: string | null,
  ) => void;
}

interface SlotMarkerSpec {
  position: [number, number, number];
  width: number;
  height: number;
  tint: string;
}

const SLOT_MARKER_SPECS: ReadonlyArray<SlotMarkerSpec> = [
  ...SLOT_COLUMNS_X.map(
    (x): SlotMarkerSpec => ({
      position: [x, 0.019, ENEMY_ROW_Z],
      width: 1.04,
      height: 1.54,
      tint: '#94382C',
    }),
  ),
  ...SLOT_COLUMNS_X.map(
    (x): SlotMarkerSpec => ({
      position: [x, 0.019, PLAYER_ROW_Z],
      width: 1.04,
      height: 1.54,
      tint: '#967432',
    }),
  ),
];

const BRACKET_CORNERS: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/**
 * Batches all 13 battlefield & ongoing slot markers (117 individual meshes) into 2 InstancedMeshes:
 * - 1 InstancedMesh (13 instances) for subtle translucent tinted slot fill planes
 * - 1 InstancedMesh (104 instances) for all brass corner L-brackets
 */
const SlotMarkersBatched: React.FC = () => {
  const fillMeshRef = useRef<THREE.InstancedMesh>(null);
  const bracketMeshRef = useRef<THREE.InstancedMesh>(null);

  const resources = useMemo(() => {
    const fillGeo = new THREE.PlaneGeometry(1, 1);
    fillGeo.rotateX(-Math.PI / 2);
    const fillMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
    });
    const bracketGeo = new THREE.BoxGeometry(1, 1, 1);
    const bracketMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      metalness: 0.68,
      roughness: 0.38,
    });
    return { fillGeo, fillMat, bracketGeo, bracketMat };
  }, []);

  useLayoutEffect(() => {
    const fillMesh = fillMeshRef.current;
    const bracketMesh = bracketMeshRef.current;
    if (!fillMesh || !bracketMesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const arm = 0.24;
    const thickness = 0.026;
    let bracketIdx = 0;

    SLOT_MARKER_SPECS.forEach((spec, slotIdx) => {
      const [x, y, z] = spec.position;
      const hw = spec.width / 2;
      const hh = spec.height / 2;
      color.set(spec.tint);

      // Fill plane instance
      dummy.position.set(x, y + 0.002, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(spec.width, 1, spec.height);
      dummy.updateMatrix();
      fillMesh.setMatrixAt(slotIdx, dummy.matrix);
      fillMesh.setColorAt(slotIdx, color);

      // 8 corner L-bracket bars per slot (4 corners × 2 arms)
      for (const [sx, sz] of BRACKET_CORNERS) {
        dummy.position.set(x + sx * (hw - arm / 2), y + 0.005, z + sz * hh);
        dummy.scale.set(arm, 0.005, thickness);
        dummy.updateMatrix();
        bracketMesh.setMatrixAt(bracketIdx, dummy.matrix);
        bracketMesh.setColorAt(bracketIdx, color);
        bracketIdx++;

        dummy.position.set(x + sx * hw, y + 0.005, z + sz * (hh - arm / 2));
        dummy.scale.set(thickness, 0.005, arm);
        dummy.updateMatrix();
        bracketMesh.setMatrixAt(bracketIdx, dummy.matrix);
        bracketMesh.setColorAt(bracketIdx, color);
        bracketIdx++;
      }
    });

    fillMesh.instanceMatrix.needsUpdate = true;
    if (fillMesh.instanceColor) fillMesh.instanceColor.needsUpdate = true;
    bracketMesh.instanceMatrix.needsUpdate = true;
    if (bracketMesh.instanceColor) bracketMesh.instanceColor.needsUpdate = true;
  }, []);

  useEffect(() => {
    return () => {
      resources.fillGeo.dispose();
      resources.fillMat.dispose();
      resources.bracketGeo.dispose();
      resources.bracketMat.dispose();
    };
  }, [resources]);

  return (
    <group>
      <instancedMesh
        ref={fillMeshRef}
        args={[resources.fillGeo, resources.fillMat, SLOT_MARKER_SPECS.length]}
        frustumCulled={false}
        raycast={NOOP_RAYCAST}
      />
      <instancedMesh
        ref={bracketMeshRef}
        args={[resources.bracketGeo, resources.bracketMat, SLOT_MARKER_SPECS.length * 8]}
        frustumCulled={false}
        raycast={NOOP_RAYCAST}
      />
    </group>
  );
};

interface SharedUnitMarkerResources {
  tauntUpperBarGeo: THREE.BufferGeometry;
  tauntLowerBarGeo: THREE.BufferGeometry;
  tauntPostsGeo: THREE.BufferGeometry;
  tauntFinialsGeo: THREE.BufferGeometry;
  tauntUpperMat: THREE.MeshStandardMaterial;
  tauntLowerMat: THREE.MeshStandardMaterial;
  tauntPostMat: THREE.MeshStandardMaterial;
  tauntFinialMat: THREE.MeshStandardMaterial;
  shieldFrameGeo: THREE.BufferGeometry;
  shieldFrameMat: THREE.MeshStandardMaterial;
  retaliateSpikesGeo: THREE.BufferGeometry;
  retaliateSpikesMat: THREE.MeshStandardMaterial;
  regimeRailGeo: THREE.BufferGeometry;
  regimeRailMat: THREE.MeshStandardMaterial;
  pipBezelGeo: THREE.CylinderGeometry;
  pipWaxGeo: THREE.CylinderGeometry;
  pipEmptyMat: THREE.MeshStandardMaterial;
  pipFilledMat: THREE.MeshStandardMaterial;
  pipReadyMat: THREE.MeshStandardMaterial;
  auraRingGeo: THREE.RingGeometry;
  auraBoosterMat: THREE.MeshStandardMaterial;
  auraBuffedMat: THREE.MeshStandardMaterial;
  autoEmblemGeo: THREE.RingGeometry;
  autoEmblemMat: THREE.MeshStandardMaterial;
}

let sharedUnitMarkerResources: SharedUnitMarkerResources | null = null;

function mergeTranslatedBoxes(
  boxes: ReadonlyArray<{ size: [number, number, number]; pos: [number, number, number] }>,
): THREE.BufferGeometry {
  const parts = boxes.map(({ size, pos }) => {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
    g.translate(pos[0], pos[1], pos[2]);
    return g;
  });
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  if (!merged) {
    return new THREE.BoxGeometry(0.01, 0.01, 0.01);
  }
  merged.computeBoundingSphere();
  return merged;
}

function getSharedUnitMarkerResources(): SharedUnitMarkerResources {
  if (sharedUnitMarkerResources) return sharedUnitMarkerResources;

  const tauntUpperBarGeo = new THREE.BoxGeometry(0.96, 0.036, 0.036);
  tauntUpperBarGeo.translate(0, 0.14, 0);

  const tauntLowerBarGeo = new THREE.BoxGeometry(0.96, 0.028, 0.028);
  tauntLowerBarGeo.translate(0, 0.065, 0);

  const stanchionXs = [-0.44, -0.15, 0.15, 0.44] as const;
  const tauntPostsGeo = mergeTranslatedBoxes(
    stanchionXs.map((x) => ({ size: [0.034, 0.18, 0.034], pos: [x, 0.09, 0] })),
  );
  const tauntFinialsGeo = mergeTranslatedBoxes(
    stanchionXs.map((x) => ({ size: [0.044, 0.028, 0.044], pos: [x, 0.195, 0] })),
  );

  const shieldFrameGeo = mergeTranslatedBoxes([
    { size: [1.10, 0.022, 0.030], pos: [0, 0.018, -0.805] },
    { size: [1.10, 0.022, 0.030], pos: [0, 0.018, 0.805] },
    { size: [0.030, 0.022, 1.64], pos: [-0.545, 0.018, 0] },
    { size: [0.030, 0.022, 1.64], pos: [0.545, 0.018, 0] },
  ]);

  // Refined antique-brass counter-stud rampart mounted on the front rim of retaliation shield institutions
  const retaliateSpikesGeo = mergeTranslatedBoxes([
    { size: [0.11, 0.038, 0.048], pos: [-0.3, 0.032, -0.828] },
    { size: [0.11, 0.044, 0.054], pos: [0, 0.036, -0.832] },
    { size: [0.11, 0.038, 0.048], pos: [0.3, 0.032, -0.828] },
  ]);

  // Low-profile architectural bronze statute corners anchoring persistent regimes/projects in unified player slots
  const regimeRailGeo = mergeTranslatedBoxes([
    { size: [1.12, 0.020, 0.028], pos: [0, 0.018, -0.805] },
    { size: [1.12, 0.020, 0.028], pos: [0, 0.018, 0.805] },
    { size: [0.028, 0.020, 0.258], pos: [-0.548, 0.018, -0.69] },
    { size: [0.028, 0.020, 0.258], pos: [0.548, 0.018, -0.69] },
    { size: [0.028, 0.020, 0.258], pos: [-0.548, 0.018, 0.69] },
    { size: [0.028, 0.020, 0.258], pos: [0.548, 0.018, 0.69] },
  ]);

  sharedUnitMarkerResources = {
    tauntUpperBarGeo,
    tauntLowerBarGeo,
    tauntPostsGeo,
    tauntFinialsGeo,
    tauntUpperMat: new THREE.MeshStandardMaterial({
      color: '#2C2725',
      metalness: 0.78,
      roughness: 0.38,
    }),
    tauntLowerMat: new THREE.MeshStandardMaterial({
      color: '#38302C',
      metalness: 0.74,
      roughness: 0.44,
    }),
    tauntPostMat: new THREE.MeshStandardMaterial({
      color: '#25211F',
      metalness: 0.82,
      roughness: 0.35,
    }),
    tauntFinialMat: new THREE.MeshStandardMaterial({
      color: '#8F221C',
      metalness: 0.35,
      roughness: 0.55,
    }),
    shieldFrameGeo,
    shieldFrameMat: new THREE.MeshStandardMaterial({
      color: '#8E7548',
      metalness: 0.72,
      roughness: 0.44,
    }),
    retaliateSpikesGeo,
    retaliateSpikesMat: new THREE.MeshStandardMaterial({
      color: '#C7A35D',
      metalness: 0.82,
      roughness: 0.32,
    }),
    regimeRailGeo,
    regimeRailMat: new THREE.MeshStandardMaterial({
      color: '#6E5A38',
      metalness: 0.7,
      roughness: 0.46,
    }),
    pipBezelGeo: new THREE.CylinderGeometry(0.088, 0.098, 0.022, 20),
    pipWaxGeo: new THREE.CylinderGeometry(0.064, 0.068, 0.026, 20),
    pipEmptyMat: new THREE.MeshStandardMaterial({
      color: '#24201C',
      metalness: 0.35,
      roughness: 0.75,
    }),
    pipFilledMat: new THREE.MeshStandardMaterial({
      color: '#9C251C',
      emissive: '#6E1810',
      emissiveIntensity: 0.42,
      metalness: 0.14,
      roughness: 0.42,
    }),
    pipReadyMat: new THREE.MeshStandardMaterial({
      color: '#DFB662',
      emissive: '#C99335',
      emissiveIntensity: 0.85,
      metalness: 0.65,
      roughness: 0.28,
    }),
    auraRingGeo: new THREE.RingGeometry(0.58, 0.64, 32),
    auraBoosterMat: new THREE.MeshStandardMaterial({
      color: '#B84336',
      emissive: '#8E231A',
      emissiveIntensity: 0.65,
      metalness: 0.48,
      roughness: 0.42,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    }),
    auraBuffedMat: new THREE.MeshStandardMaterial({
      color: '#C28A48',
      emissive: '#7E4D1B',
      emissiveIntensity: 0.42,
      metalness: 0.52,
      roughness: 0.44,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    }),
    autoEmblemGeo: new THREE.RingGeometry(0.075, 0.115, 8),
    autoEmblemMat: new THREE.MeshStandardMaterial({
      color: '#A68B56',
      metalness: 0.76,
      roughness: 0.38,
      side: THREE.DoubleSide,
    }),
  };

  return sharedUnitMarkerResources;
}

/**
 * P1 ENEMY Grammar: Clean dark wrought-iron barrier rail mounted across the front edge of TAUNT minions
 * (replaces neon floating red ring — unmistakably reads as physical blockade!).
 */
const TauntIronBarrierRail: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  const res = useMemo(() => getSharedUnitMarkerResources(), []);
  return (
    <group position={position}>
      {/* Upper & lower dark forged-iron horizontal guard bars */}
      <mesh
        geometry={res.tauntUpperBarGeo}
        material={res.tauntUpperMat}
        castShadow
        raycast={NOOP_RAYCAST}
      />
      <mesh
        geometry={res.tauntLowerBarGeo}
        material={res.tauntLowerMat}
        castShadow
        raycast={NOOP_RAYCAST}
      />
      {/* 4 merged vertical iron stanchion posts */}
      <mesh
        geometry={res.tauntPostsGeo}
        material={res.tauntPostMat}
        castShadow
        raycast={NOOP_RAYCAST}
      />
      {/* 4 merged crimson warning finials (no shadow casting on tiny finials) */}
      <mesh
        geometry={res.tauntFinialsGeo}
        material={res.tauntFinialMat}
        castShadow={false}
        raycast={NOOP_RAYCAST}
      />
    </group>
  );
};

/**
 * P1 UNIT Grammar (Shield): Low-saturation matte antique-brass guard frame hugging shield units,
 * with optional forged-brass counter-rampart studs for retaliation institutions!
 */
const ShieldBrassGuardFrame: React.FC<{
  position: [number, number, number];
  retaliates?: boolean;
}> = ({ position, retaliates = false }) => {
  const res = useMemo(() => getSharedUnitMarkerResources(), []);
  return (
    <group position={position}>
      <mesh
        geometry={res.shieldFrameGeo}
        material={res.shieldFrameMat}
        raycast={NOOP_RAYCAST}
      />
      {retaliates && (
        <mesh
          geometry={res.retaliateSpikesGeo}
          material={res.retaliateSpikesMat}
          raycast={NOOP_RAYCAST}
        />
      )}
    </group>
  );
};

/**
 * Physical Bronze Statute Rail + Wax-Seal Progress Pips for 2-Step Long-Term Projects (`蓄力 1/2 -> 2/2`).
 */
const RegimeProjectMarker3D: React.FC<{
  position: [number, number, number];
  progress?: number;
  target?: number;
}> = ({ position, progress, target }) => {
  const res = useMemo(() => getSharedUnitMarkerResources(), []);
  const totalPips = typeof target === 'number' && target > 0 ? Math.min(4, target) : 0;
  const filledCount = typeof progress === 'number' ? Math.max(0, Math.min(totalPips, progress)) : 0;
  const isReady = totalPips > 0 && filledCount >= totalPips;

  return (
    <group position={position}>
      <mesh
        geometry={res.regimeRailGeo}
        material={res.regimeRailMat}
        raycast={NOOP_RAYCAST}
      />
      {totalPips > 0 &&
        Array.from({ length: totalPips }, (_, i) => {
          const offsetX = (i - (totalPips - 1) / 2) * 0.25;
          const isLit = i < filledCount;
          return (
            <group key={i} position={[offsetX, 0.034, 0.84]}>
              <mesh
                geometry={res.pipBezelGeo}
                material={res.retaliateSpikesMat}
                raycast={NOOP_RAYCAST}
              />
              <mesh
                position={[0, 0.004, 0]}
                geometry={res.pipWaxGeo}
                material={isReady ? res.pipReadyMat : isLit ? res.pipFilledMat : res.pipEmptyMat}
                raycast={NOOP_RAYCAST}
              />
            </group>
          );
        })}
    </group>
  );
};

/**
 * Subtle physical bronze-crimson ground ring denoting an active enemy aura source or aura-amplified enemy.
 */
const EnemyAuraRing3D: React.FC<{
  position: [number, number, number];
  isSource: boolean;
}> = ({ position, isSource }) => {
  const res = useMemo(() => getSharedUnitMarkerResources(), []);
  return (
    <mesh
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      geometry={res.auraRingGeo}
      material={isSource ? res.auraBoosterMat : res.auraBuffedMat}
      raycast={NOOP_RAYCAST}
    />
  );
};

/**
 * P1 UNIT Grammar (Auto/Passive): Slow-turning antique-bronze emblem badge on passive institutional units!
 */
const AutoUnitBronzeEmblem: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  const res = useMemo(() => getSharedUnitMarkerResources(), []);
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame((_, rawDelta) => {
    if (ringRef.current) {
      ringRef.current.rotation.z += Math.min(rawDelta, 0.05) * 0.65;
    }
  });
  return (
    <mesh
      ref={ringRef}
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      geometry={res.autoEmblemGeo}
      material={res.autoEmblemMat}
      raycast={NOOP_RAYCAST}
    />
  );
};

interface SharedVanishResources {
  cardGeo: THREE.PlaneGeometry;
  haloGeo: THREE.PlaneGeometry;
  moteGeo: THREE.OctahedronGeometry;
  inkSealTex: THREE.CanvasTexture;
}

let sharedVanishResources: SharedVanishResources | null = null;

function createInkSealHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255, 250, 232, 0.28)');
    grad.addColorStop(0.48, 'rgba(255, 240, 200, 0.16)');
    grad.addColorStop(0.76, 'rgba(255, 232, 178, 0.36)');
    grad.addColorStop(0.9, 'rgba(255, 224, 160, 0.12)');
    grad.addColorStop(1.0, 'rgba(255, 224, 160, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.88)';
    ctx.shadowColor = 'rgba(255, 232, 170, 0.9)';
    ctx.shadowBlur = 9;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.37, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(255, 236, 192, 0.62)';
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getSharedVanishResources(): SharedVanishResources {
  if (sharedVanishResources) return sharedVanishResources;
  const cardGeo = new THREE.PlaneGeometry(1.22, 1.82, 12, 16);
  const uv = cardGeo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, 1 - uv.getY(i));
  }
  uv.needsUpdate = true;

  sharedVanishResources = {
    cardGeo,
    haloGeo: new THREE.PlaneGeometry(1.26, 1.26),
    moteGeo: new THREE.OctahedronGeometry(0.032, 0),
    inkSealTex: createInkSealHaloTexture(),
  };
  return sharedVanishResources;
}

const VANISH_MOTE_COUNT = 16;

function createVanishCardShaderMaterial(
  map: THREE.CanvasTexture,
  isIntl: boolean,
  isUndo: boolean,
  reducedMotion: boolean,
): THREE.ShaderMaterial {
  const flashColor = isIntl
    ? new THREE.Color('#B8DDF8')
    : isUndo
      ? new THREE.Color('#F5E6C8')
      : new THREE.Color('#FFF0C6');
  const rimColor = isIntl
    ? new THREE.Color('#6BB4E8')
    : isUndo
      ? new THREE.Color('#E3C78C')
      : new THREE.Color('#F2C86A');

  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uProgress: { value: 0 },
      uPreFlash: { value: 0 },
      uCurl: { value: 0 },
      uTime: { value: 0 },
      uIsUndo: { value: isUndo ? 1 : 0 },
      uReducedMotion: { value: reducedMotion ? 1 : 0 },
      uFlashColor: { value: flashColor },
      uRimColor: { value: rimColor },
    },
    vertexShader: /* glsl */ `
      uniform float uCurl;
      uniform float uTime;
      uniform float uIsUndo;
      uniform float uReducedMotion;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        if (uReducedMotion < 0.5 && uCurl > 0.001) {
          float nx = pos.x / 0.61;
          float ny = pos.y / 0.91;
          // Graceful archival parchment corner/edge upward curl as card lifts off the strip
          float cornerCurl = (nx * nx * 0.16 + ny * ny * 0.12) * uCurl;
          float waveCurl = sin(ny * 3.14159 + uTime * 3.4) * 0.035 * uCurl;
          float diagPeel = uIsUndo > 0.5 ? max(0.0, (nx + ny) * 0.11) * uCurl : 0.0;
          pos.z += cornerCurl + waveCurl + diagPeel;
          // Slight graceful parchment inward pinch as edges curl up
          pos.x *= 1.0 - uCurl * 0.06 * abs(ny);
        }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uProgress;
      uniform float uPreFlash;
      uniform float uReducedMotion;
      uniform vec3 uFlashColor;
      uniform vec3 uRimColor;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        vec3 col = tex.rgb;
        float u = clamp(uProgress, 0.0, 1.0);

        // Brief warm gold-ivory flash right before/as card begins lifting
        float flashEnv = sin(clamp(u / 0.28, 0.0, 1.0) * 3.14159265) * (1.0 - smoothstep(0.24, 0.42, u));
        float totalFlash = clamp(flashEnv + uPreFlash * 0.42, 0.0, 1.0);

        // Soft warm gold border rim during flash
        vec2 edge = min(vUv, 1.0 - vUv);
        float border = 1.0 - smoothstep(0.0, 0.09, min(edge.x, edge.y));
        col = mix(col, uFlashColor, totalFlash * 0.48) + uRimColor * (border * (0.45 * totalFlash + 0.18 * (1.0 - u)));

        if (uReducedMotion > 0.5) {
          float alpha = (1.0 - smoothstep(0.08, 1.0, u)) * tex.a;
          if (alpha <= 0.005) discard;
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        // Smooth parchment-grain dissolve progressing from edges & top downward with glowing warm gold frontier
        float n = valueNoise(vUv * 8.5) * 0.65 + valueNoise(vUv * 18.0) * 0.35;
        float edgeDist = min(edge.x, edge.y) * 2.0;
        float field = edgeDist * 0.46 + vUv.y * 0.24 + n * 0.38;
        float dissolveStart = smoothstep(0.16, 0.96, u);
        float threshold = dissolveStart * 1.18;

        float mask = smoothstep(threshold - 0.09, threshold + 0.06, field);
        float frontier = smoothstep(threshold - 0.12, threshold, field) * (1.0 - smoothstep(threshold, threshold + 0.14, field));

        col += uRimColor * frontier * 1.25 + uFlashColor * frontier * 0.55;
        float overallFade = 1.0 - smoothstep(0.68, 1.0, u);
        float alpha = mask * overallFade * tex.a;
        if (alpha <= 0.005) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Dedicated Tactile 3D Waiting-Area Card Vanish Component:
 * - Renders the exact stamped policy card texture on a curlable shader plane at its exact waiting-strip anchor
 * - Flashes warm gold-ivory -> lifts gently -> curls/shrinks/dissolves gracefully
 * - Emits 16 fine warm golden-ivory parchment motes + soft fading archival ink seal halo
 * - Zero Z-fighting with slim right parchment strip (`y >= 0.056`), full GPU disposal, reducedMotion parity
 */
const VanishingStagedCard3D: React.FC<{
  item: StagedPolicyVanishItem;
  practice?: PracticeView;
  lang: LanguageMode;
  reducedMotion: boolean;
  onComplete: (id: string) => void;
}> = ({ item, practice, lang, reducedMotion, onComplete }) => {
  const cardMeshRef = useRef<THREE.Mesh>(null);
  const haloMeshRef = useRef<THREE.Mesh>(null);
  const motesRef = useRef<THREE.InstancedMesh>(null);
  const elapsedMsRef = useRef(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const shared = useMemo(() => getSharedVanishResources(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const cardTex = useMemo(
    () =>
      getOrCreateCardTexture({
        cardId: item.cardId,
        practiceFace: practice?.faces[item.cardId],
        lang,
        stamped: true,
      }),
    [item.cardId, practice, lang],
  );

  const isUndo = item.reason === 'undo';
  const isShatter = item.reason === 'shatter';

  const cardMat = useMemo(
    () => createVanishCardShaderMaterial(cardTex, item.isIntl, isUndo, reducedMotion),
    [cardTex, item.isIntl, isUndo, reducedMotion],
  );

  const haloMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: shared.inkSealTex,
        color: item.isIntl ? '#7CC2F0' : isUndo ? '#E8CFA0' : '#F2CE7C',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [shared.inkSealTex, item.isIntl, isUndo],
  );

  const moteMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: item.isIntl ? '#BFE2FA' : isUndo ? '#F5E2BC' : '#FFEBB8',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [item.isIntl, isUndo],
  );

  const moteSeeds = useMemo(
    () =>
      Array.from({ length: VANISH_MOTE_COUNT }, (_, i) => {
        const fx = ((i * 37) % 100) / 100 - 0.5;
        const fz = ((i * 61 + 17) % 100) / 100 - 0.5;
        return {
          x: fx * 0.72 * item.scale,
          z: fz * 1.12 * item.scale,
          driftX: fx * (isUndo ? -0.22 : 0.24),
          driftZ: fz * 0.2 + (isUndo ? 0.24 : 0),
          lift: (isUndo ? 0.32 : isShatter ? 0.78 : 0.62) + (i % 4) * 0.14,
          swayFreq: 3.8 + (i % 4) * 1.15,
          phase: i * 1.31,
          size: 0.62 + (i % 4) * 0.2,
          delay: (i % 5) * 0.055,
        };
      }),
    [item.scale, isUndo, isShatter],
  );

  useLayoutEffect(() => {
    if (!motesRef.current) return;
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < VANISH_MOTE_COUNT; i++) {
      motesRef.current.setMatrixAt(i, dummy.matrix);
    }
    motesRef.current.instanceMatrix.needsUpdate = true;
  }, [dummy]);

  useEffect(() => {
    return () => {
      cardMat.dispose();
      haloMat.dispose();
      moteMat.dispose();
    };
  }, [cardMat, haloMat, moteMat]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    elapsedMsRef.current += dt * 1000;

    const delayMs = Math.max(0, item.delayMs);
    const durMs = Math.max(120, item.durationMs);
    const activeMs = elapsedMsRef.current - delayMs;
    const u = activeMs <= 0 ? 0 : Math.min(1, activeMs / durMs);

    cardMat.uniforms.uTime.value = clock.elapsedTime;

    if (activeMs <= 0) {
      // Resting seamlessly at exact waiting-strip anchor while awaiting chronological stagger turn
      const preFlashWindow = 85;
      const preFlash =
        delayMs > 0 && activeMs > -preFlashWindow
          ? Math.max(0, 1 + activeMs / preFlashWindow)
          : 0;
      cardMat.uniforms.uProgress.value = 0;
      cardMat.uniforms.uPreFlash.value = preFlash;
      cardMat.uniforms.uCurl.value = 0;
      if (cardMeshRef.current) {
        cardMeshRef.current.visible = true;
        cardMeshRef.current.position.set(
          item.pos[0],
          item.pos[1] + preFlash * (reducedMotion ? 0.008 : 0.025),
          item.pos[2],
        );
        cardMeshRef.current.rotation.set(-Math.PI / 2, 0, item.tiltZ);
        cardMeshRef.current.scale.setScalar(item.scale * (1 + preFlash * 0.02));
      }
      if (haloMeshRef.current) haloMeshRef.current.visible = false;
      if (motesRef.current) motesRef.current.visible = false;
      return;
    }

    const easeOut = 1 - Math.pow(1 - u, 2.5);
    const curl = reducedMotion ? 0 : Math.pow(u, 0.88);
    cardMat.uniforms.uProgress.value = u;
    cardMat.uniforms.uPreFlash.value = 0;
    cardMat.uniforms.uCurl.value = curl;

    if (cardMeshRef.current) {
      if (u >= 1) {
        cardMeshRef.current.visible = false;
      } else {
        cardMeshRef.current.visible = true;
        if (reducedMotion) {
          cardMeshRef.current.position.set(
            item.pos[0],
            item.pos[1] + u * (isUndo ? 0.045 : 0.075),
            item.pos[2],
          );
          cardMeshRef.current.rotation.set(-Math.PI / 2, 0, item.tiltZ);
          cardMeshRef.current.scale.setScalar(item.scale * (1 - u * 0.08));
        } else if (isUndo) {
          // Crisp tactile retract dissolve drifting subtly back toward player hand
          cardMeshRef.current.position.set(
            item.pos[0] - easeOut * 0.16,
            item.pos[1] + easeOut * 0.26,
            item.pos[2] + easeOut * 0.28,
          );
          cardMeshRef.current.rotation.set(
            -Math.PI / 2 + easeOut * 0.14,
            0,
            item.tiltZ - easeOut * 0.09,
          );
          cardMeshRef.current.scale.setScalar(item.scale * Math.max(0.01, 1 - Math.pow(u, 1.3) * 0.34));
        } else {
          // Archival turn-end / shatter release: warm flash -> gentle lift -> curl/shrink/fade
          const briefPop = Math.sin(Math.min(1, u * 3.8) * Math.PI) * 0.048;
          const liftH = isShatter ? 0.62 : 0.52;
          cardMeshRef.current.position.set(
            item.pos[0] + easeOut * 0.06,
            item.pos[1] + Math.pow(u, 0.84) * liftH,
            item.pos[2] - easeOut * 0.05,
          );
          cardMeshRef.current.rotation.set(
            -Math.PI / 2 + easeOut * 0.17,
            0,
            item.tiltZ + easeOut * (item.tiltZ >= 0 ? 0.085 : -0.085),
          );
          cardMeshRef.current.scale.setScalar(
            item.scale * Math.max(0.01, 1 + briefPop - Math.pow(u, 1.45) * 0.3),
          );
        }
      }
    }

    // Soft fading archival ink-seal halo anchored strictly clear of the parchment strip (y >= 0.056)
    if (haloMeshRef.current) {
      if (u >= 0.98) {
        haloMeshRef.current.visible = false;
      } else {
        const haloEnv =
          u < 0.18
            ? u / 0.18
            : Math.pow(Math.max(0, 1 - (u - 0.18) / 0.82), 1.6);
        haloMeshRef.current.visible = haloEnv > 0.008;
        haloMeshRef.current.position.set(
          item.pos[0],
          Math.max(0.056, item.pos[1] - 0.008),
          item.pos[2],
        );
        haloMeshRef.current.rotation.set(-Math.PI / 2, 0, reducedMotion ? 0 : u * 0.42);
        const haloSc = reducedMotion
          ? item.scale * (0.95 + Math.sin(u * Math.PI) * 0.12)
          : item.scale * (0.76 + easeOut * (isUndo ? 0.42 : 0.58));
        haloMeshRef.current.scale.setScalar(haloSc);
        haloMat.opacity = haloEnv * (reducedMotion ? 0.46 : isUndo ? 0.64 : 0.74);
      }
    }

    // 16 fine warm golden-ivory parchment motes rising smoothly as card dissolves
    if (motesRef.current) {
      if (u >= 1) {
        motesRef.current.visible = false;
      } else {
        const moteLimit = reducedMotion ? 5 : VANISH_MOTE_COUNT;
        motesRef.current.visible = true;
        for (let i = 0; i < VANISH_MOTE_COUNT; i++) {
          if (i >= moteLimit) {
            dummy.scale.setScalar(0);
            dummy.updateMatrix();
            motesRef.current.setMatrixAt(i, dummy.matrix);
            continue;
          }
          const seed = moteSeeds[i];
          const lu = THREE.MathUtils.clamp((u - seed.delay) / (1 - seed.delay), 0, 1);
          if (lu <= 0 || lu >= 1) {
            dummy.scale.setScalar(0);
            dummy.updateMatrix();
            motesRef.current.setMatrixAt(i, dummy.matrix);
            continue;
          }
          const lEase = 1 - Math.pow(1 - lu, 2.2);
          const sway = reducedMotion
            ? 0
            : Math.sin(clock.elapsedTime * seed.swayFreq + seed.phase) * 0.042 * (1 - lu);
          const twinkle = 0.7 + 0.3 * Math.sin(clock.elapsedTime * 13 + seed.phase);
          const sc = Math.sin(lu * Math.PI) * seed.size * twinkle;

          dummy.position.set(
            item.pos[0] + seed.x + seed.driftX * lEase + sway,
            Math.max(0.068, item.pos[1] + 0.04 + (reducedMotion ? 0.15 * lEase : seed.lift * lEase)),
            item.pos[2] + seed.z + seed.driftZ * lEase + sway * 0.6,
          );
          dummy.rotation.set(lu * 3.6 + seed.phase, lu * 4.4, seed.phase);
          dummy.scale.setScalar(Math.max(0.001, sc));
          dummy.updateMatrix();
          motesRef.current.setMatrixAt(i, dummy.matrix);
        }
        motesRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (u >= 1 && !completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current(item.id);
    }
  });

  return (
    <group>
      <mesh
        ref={cardMeshRef}
        geometry={shared.cardGeo}
        material={cardMat}
        position={item.pos}
        rotation={[-Math.PI / 2, 0, item.tiltZ]}
        scale={item.scale}
        raycast={NOOP_RAYCAST}
        renderOrder={7}
      />
      <mesh
        ref={haloMeshRef}
        geometry={shared.haloGeo}
        material={haloMat}
        visible={false}
        raycast={NOOP_RAYCAST}
        renderOrder={6}
      />
      <instancedMesh
        ref={motesRef}
        args={[shared.moteGeo, moteMat, VANISH_MOTE_COUNT]}
        visible={false}
        frustumCulled={false}
        raycast={NOOP_RAYCAST}
        renderOrder={8}
      />
    </group>
  );
};

/**
 * V3.4 KARDS x Inscryption Battlefield Slots:
 * - Crisp 2x5 brass-inlaid central tactical battlefield (`slot 0..4`, tightly framed in lower Tabletop!)
 * - Right Desk Wing (X = +4.45): 3 Player Ongoing Regime slots with Padlock-reject highlight pulse
 * - Physical board identity cues: Wrought-Iron TAUNT Barrier Rail, Matte Brass Shield Frame,
 *   Slow-Turning Bronze Auto-Unit Emblem (ZERO mobile-game neon clutter!)
 */
export const BattlefieldSlots: React.FC<BattlefieldSlotsProps> = ({
  practice,
  enemyMinions,
  playerMinions,
  playerOngoing,
  enemyOngoing,
  stagedPolicyCards = [],
  undoSelecting = false,
  statuesView = false,
  lang,
  validEnemyTargetIds,
  validShieldTargetIds,
  minionLunge = null,
  minionHit = null,
  minionIncapacitate = null,
  ongoingPulse = null,
  cardActivations = [],
  stagedPolicyVanish = null,
  reducedMotion = false,
  sceneResetKey,
  enemySpotlight = null,
  highlightedRegimeInstanceId = null,
  highlightedRegimeNonce = 0,
  onTargetEnemy,
  onTargetShield,
  onSelectUndoPolicy,
  onHoverTarget,
  onInspectBoardCard,
}) => {
  const [hoveredUndoPlayId, setHoveredUndoPlayId] = useState<string | null>(null);
  const hoveredInspectKeyRef = useRef<string | null>(null);
  const [activeVanishes, setActiveVanishes] = useState<StagedPolicyVanishItem[]>([]);
  const lastIngestedVanishKeyRef = useRef<string>('');
  const lastStagedLayoutRef = useRef<
    Map<string, { pos: [number, number, number]; scale: number; tiltZ: number }>
  >(new Map());
  const vanishSafetyTimersRef = useRef<number[]>([]);

  useEffect(() => {
    if (!undoSelecting || statuesView) {
      setHoveredUndoPlayId(null);
    }
    if (undoSelecting || statuesView) {
      hoveredInspectKeyRef.current = null;
    }
  }, [undoSelecting, statuesView]);

  // Immediately clear transient vanish ghost cards across stage transitions, resets, attract mode, or skipAll
  useEffect(() => {
    for (const tid of vanishSafetyTimersRef.current) window.clearTimeout(tid);
    vanishSafetyTimersRef.current = [];
    lastIngestedVanishKeyRef.current = '';
    lastStagedLayoutRef.current.clear();
    setActiveVanishes([]);
  }, [sceneResetKey]);

  useEffect(() => {
    return () => {
      for (const tid of vanishSafetyTimersRef.current) window.clearTimeout(tid);
      vanishSafetyTimersRef.current = [];
    };
  }, []);

  // Ingest incoming waiting-area vanish triggers, hydrating exact last-rendered anchor positions (critical for #14 undo)
  useEffect(() => {
    if (!stagedPolicyVanish || stagedPolicyVanish.nonce === 0 || stagedPolicyVanish.items.length === 0) {
      return;
    }
    const triggerKey = `${stagedPolicyVanish.reason}:${stagedPolicyVanish.nonce}:${stagedPolicyVanish.items[0]?.id ?? ''}`;
    if (triggerKey === lastIngestedVanishKeyRef.current) return;
    lastIngestedVanishKeyRef.current = triggerKey;

    const hydrated = stagedPolicyVanish.items.map((item) => {
      const snap = lastStagedLayoutRef.current.get(item.playId);
      if (!snap) return item;
      lastStagedLayoutRef.current.delete(item.playId);
      return {
        ...item,
        pos: snap.pos,
        scale: snap.scale,
        tiltZ: snap.tiltZ,
      };
    });
    if (hydrated.length === 0) return;

    const addedIds = new Set(hydrated.map((h) => h.id));
    const addedPlayIds = new Set(hydrated.map((h) => h.playId));
    setActiveVanishes((prev) => [
      ...prev.filter((p) => !addedPlayIds.has(p.playId)),
      ...hydrated,
    ]);

    // Defensive fallback cleanup so zero ghost cards can ever stick if tab is backgrounded
    const maxEndMs = hydrated.reduce(
      (max, it) => Math.max(max, it.delayMs + it.durationMs),
      0,
    );
    const tid = window.setTimeout(() => {
      vanishSafetyTimersRef.current = vanishSafetyTimersRef.current.filter((x) => x !== tid);
      setActiveVanishes((prev) => prev.filter((p) => !addedIds.has(p.id)));
    }, maxEndMs + 480);
    vanishSafetyTimersRef.current.push(tid);
  }, [stagedPolicyVanish]);

  // Map latest activation trigger per card (`${zone}:${targetId}`) for O(1) lookup
  const latestActivationByKey = useMemo(() => {
    const map = new Map<
      string,
      { nonce: number; tone: CardActivationTone; intensity: number }
    >();
    for (const act of cardActivations) {
      map.set(`${act.zone}:${act.targetId}`, {
        nonce: act.nonce,
        tone: act.tone,
        intensity: act.intensity ?? 1,
      });
    }
    return map;
  }, [cardActivations]);

  const vanishingPlayIds = useMemo(
    () => new Set(activeVanishes.map((v) => v.playId)),
    [activeVanishes],
  );

  const handleVanishComplete = (id: string) => {
    setActiveVanishes((prev) => prev.filter((item) => item.id !== id));
  };

  const hoveredUndoOrder = useMemo(
    () => (hoveredUndoPlayId ? parsePlayIdOrder(hoveredUndoPlayId) : null),
    [hoveredUndoPlayId],
  );
  const hoveredStagedIdx = useMemo(
    () =>
      hoveredUndoPlayId
        ? stagedPolicyCards.findIndex((s) => s.playId === hoveredUndoPlayId)
        : -1,
    [hoveredUndoPlayId, stagedPolicyCards],
  );

  const resolveUndoHighlight = (
    playId: string | undefined,
    stagedIdx?: number,
  ): 'selected' | 'target_red' | 'target_gold' | 'playable' => {
    if (!playId || !hoveredUndoPlayId) return 'target_gold';
    if (playId === hoveredUndoPlayId) return 'selected';
    const myOrder = parsePlayIdOrder(playId);
    if (
      hoveredUndoOrder !== null &&
      Number.isFinite(hoveredUndoOrder) &&
      Number.isFinite(myOrder)
    ) {
      return myOrder > hoveredUndoOrder ? 'target_red' : 'playable';
    }
    if (stagedIdx !== undefined && hoveredStagedIdx >= 0) {
      return stagedIdx > hoveredStagedIdx ? 'target_red' : 'playable';
    }
    return 'target_gold';
  };

  return (
    <group>
      {/* Batched 2×5 Central Battlefield Slot Markers (10 unified slots — right wing belongs to Parchment Settlement Ledger!) */}
      <SlotMarkersBatched />

      {/* Active Enemy Minions (Upper Row) */}
      {enemyMinions.map((m) => {
        const colX = SLOT_COLUMNS_X[Math.max(0, Math.min(4, m.slotIndex))];
        const isIncapacitated = Boolean(m.incapacitated || m.hp <= 0);
        const isTarget = !isIncapacitated && !undoSelecting && validEnemyTargetIds.includes(m.instanceId);
        const isSpotlighted = Boolean(
          enemySpotlight &&
            ((enemySpotlight.instanceId && enemySpotlight.instanceId === m.instanceId) ||
              (!enemySpotlight.instanceId &&
                enemySpotlight.cardId === m.cardId &&
                enemySpotlight.slotIndex === m.slotIndex)),
        );
        const myLunge =
          minionLunge && minionLunge.instanceId === m.instanceId ? minionLunge.nonce : 0;
        const myHit = minionHit && minionHit.instanceId === m.instanceId ? minionHit.nonce : 0;
        const myIncapacitate =
          minionIncapacitate && minionIncapacitate.instanceId === m.instanceId
            ? minionIncapacitate.nonce
            : 0;

        return (
          <group key={m.instanceId}>
            <Card3D
              cardId={m.cardId}
              practiceFace={practice?.faces[m.cardId]}
              lang={lang}
              minion={m}
              hp={isIncapacitated ? 0 : m.hp}
              baseMaxHp={m.baseMaxHp}
              incapacitated={isIncapacitated}
              incapacitateNonce={myIncapacitate}
              position={[
                colX,
                isSpotlighted ? 0.24 : isTarget ? 0.14 : isIncapacitated ? 0.025 : 0.04,
                ENEMY_ROW_Z,
              ]}
              rotation={[isSpotlighted ? -Math.PI / 2 + 0.24 : -Math.PI / 2, 0, 0]}
              scale={isSpotlighted ? 0.96 : 0.86}
              smoothLambda={isSpotlighted ? 6.5 : 12}
              lungeNonce={myLunge}
              lungeDirZ={1}
              hitNonce={myHit}
              pulseNonce={isSpotlighted ? enemySpotlight!.nonce : 0}
              disableRaycast={statuesView}
              highlightMode={
                isIncapacitated
                  ? 'none'
                  : isSpotlighted
                    ? 'target_red'
                    : isTarget
                      ? 'target_gold'
                      : m.tauntBoss
                        ? 'target_red'
                        : 'none'
              }
              onClick={(e) => {
                if (statuesView) return;
                e.stopPropagation();
                if (isTarget && !isIncapacitated) {
                  onTargetEnemy(m.instanceId);
                } else if (!undoSelecting) {
                  hoveredInspectKeyRef.current = `enemy:${m.instanceId}`;
                  onInspectBoardCard(m.cardId, m.instanceId);
                }
              }}
              onPointerOver={(e) => {
                if (statuesView) return;
                e.stopPropagation();
                if (!undoSelecting) {
                  hoveredInspectKeyRef.current = `enemy:${m.instanceId}`;
                  onInspectBoardCard(m.cardId, m.instanceId);
                }
                if (isTarget && !isIncapacitated) {
                  document.body.style.cursor = 'pointer';
                  onHoverTarget?.({ pos: [colX, 0.22, ENEMY_ROW_Z], hostile: true });
                }
              }}
              onPointerOut={() => {
                if (statuesView) return;
                if (hoveredInspectKeyRef.current === `enemy:${m.instanceId}`) {
                  hoveredInspectKeyRef.current = null;
                  onInspectBoardCard(null, null);
                }
                onHoverTarget?.(null);
                document.body.style.cursor = 'auto';
              }}
            />
            {m.tauntBoss && !isIncapacitated && (
              <TauntIronBarrierRail position={[colX, 0.03, ENEMY_ROW_Z + 0.72]} />
            )}
            {!isIncapacitated && (m.enemyRole === 'booster' || (m.auraBuffBonus ?? 0) > 0) && (
              <EnemyAuraRing3D
                position={[colX, 0.028, ENEMY_ROW_Z]}
                isSource={m.enemyRole === 'booster'}
              />
            )}
          </group>
        );
      })}

      {/* Active Player Institutions — Unified Central 5-Slot Row */}
      {playerMinions.map((m) => {
        const colX = SLOT_COLUMNS_X[Math.max(0, Math.min(4, m.slotIndex))];
        const isUndoableUnit = Boolean(undoSelecting && m.playedThisTurnPlayId);
        const undoUnitHighlight = isUndoableUnit
          ? resolveUndoHighlight(m.playedThisTurnPlayId)
          : null;
        const isTarget = !undoSelecting && validShieldTargetIds.includes(m.instanceId);
        const myLunge =
          minionLunge && minionLunge.instanceId === m.instanceId ? minionLunge.nonce : 0;
        const myHit = minionHit && minionHit.instanceId === m.instanceId ? minionHit.nonce : 0;
        const myAct = latestActivationByKey.get(`player_minion:${m.instanceId}`);
        const isIntlUnit = Boolean(
          m.cardId !== 'ar2_corralito_gate' &&
            CARD_CATALOG[m.cardId]?.origin?.startsWith('intl_'),
        );
        const retaliates =
          Boolean(m.retaliateDamage && m.retaliateDamage > 0) ||
          m.cardId === 'gl_reserve_pool' ||
          m.cardId === 'ar1_price_commission';

        return (
          <group key={m.instanceId}>
            <Card3D
              cardId={m.cardId}
              practiceFace={practice?.faces[m.cardId]}
              lang={lang}
              minion={m}
              hp={m.hp}
              baseMaxHp={m.baseMaxHp}
              isIntl={isIntlUnit}
              position={[colX, isUndoableUnit ? 0.18 : isTarget ? 0.14 : 0.04, PLAYER_ROW_Z]}
              rotation={[-Math.PI / 2, 0, 0]}
              scale={isUndoableUnit ? (undoUnitHighlight === 'selected' ? 0.93 : 0.9) : 0.86}
              lungeNonce={myLunge}
              lungeDirZ={-1}
              hitNonce={myHit}
              activationNonce={myAct?.nonce ?? 0}
              activationTone={myAct?.tone ?? (isIntlUnit ? 'prussian' : 'emerald')}
              activationIntensity={myAct?.intensity ?? 1}
              reducedMotion={reducedMotion}
              disableRaycast={statuesView}
              highlightMode={undoUnitHighlight ?? (isTarget ? 'target_gold' : 'none')}
              onClick={(e) => {
                if (statuesView) return;
                e.stopPropagation();
                if (isUndoableUnit && m.playedThisTurnPlayId) {
                  setHoveredUndoPlayId(null);
                  onSelectUndoPolicy?.(m.playedThisTurnPlayId);
                } else if (isTarget) {
                  onTargetShield(m.instanceId);
                } else if (!undoSelecting) {
                  hoveredInspectKeyRef.current = `player:${m.instanceId}`;
                  onInspectBoardCard(m.cardId, m.instanceId);
                }
              }}
              onPointerOver={(e) => {
                if (statuesView) return;
                e.stopPropagation();
                if (isUndoableUnit && m.playedThisTurnPlayId) {
                  document.body.style.cursor = 'pointer';
                  setHoveredUndoPlayId(m.playedThisTurnPlayId);
                } else if (!undoSelecting) {
                  hoveredInspectKeyRef.current = `player:${m.instanceId}`;
                  onInspectBoardCard(m.cardId, m.instanceId);
                }
                if (isTarget) {
                  document.body.style.cursor = 'pointer';
                  onHoverTarget?.({ pos: [colX, 0.22, PLAYER_ROW_Z], hostile: false });
                }
              }}
              onPointerOut={() => {
                if (statuesView) return;
                if (isUndoableUnit && m.playedThisTurnPlayId) {
                  setHoveredUndoPlayId((prev) => (prev === m.playedThisTurnPlayId ? null : prev));
                }
                if (hoveredInspectKeyRef.current === `player:${m.instanceId}`) {
                  hoveredInspectKeyRef.current = null;
                  onInspectBoardCard(null, null);
                }
                onHoverTarget?.(null);
                document.body.style.cursor = 'auto';
              }}
            />
            {m.guardStat ? (
              <ShieldBrassGuardFrame
                position={[colX, 0.03, PLAYER_ROW_Z]}
                retaliates={retaliates}
              />
            ) : (
              <AutoUnitBronzeEmblem position={[colX + 0.36, 0.08, PLAYER_ROW_Z - 0.56]} />
            )}
          </group>
        );
      })}

      {/* Staged Short-Term Policy Cards — Single-Column Chronological Top-to-Bottom Stack on Slim Right Strip */}
      {stagedPolicyCards.length > 0 && (
        <group>
          {stagedPolicyCards.map((staged, idx) => {
            const basePos = getStagedPolicyAnchor(idx, stagedPolicyCards.length, {
              undoSelecting,
            });
            const isIntl = Boolean(CARD_CATALOG[staged.cardId]?.origin?.startsWith('intl_'));
            const tiltZ = (idx % 2 === 0 ? -1 : 1) * 0.014;
            const compactStack = stagedPolicyCards.length >= 4;
            const undoHighlight = undoSelecting
              ? resolveUndoHighlight(staged.playId, idx)
              : 'none';
            const isUndoHovered = undoSelecting && undoHighlight === 'selected';
            const isUndoCascaded = undoSelecting && undoHighlight === 'target_red';
            const baseScale = undoSelecting
              ? compactStack
                ? 0.66
                : 0.69
              : compactStack
                ? 0.64
                : 0.66;
            const stagedScale = isUndoHovered ? baseScale + 0.025 : baseScale;
            // Keep Y strictly monotonic across the stack so upper cards never trap lower hitboxes;
            // nudge X gently leftward on hover/cascade to preview chronological cascade retraction cleanly.
            const xOffset = isUndoHovered ? -0.045 : isUndoCascaded ? -0.022 : 0;
            const pos: [number, number, number] = [basePos[0] + xOffset, basePos[1], basePos[2]];
            const effectiveTilt = undoSelecting ? 0 : tiltZ;
            // Record exact rendered transform so undo/turn-end vanish starts from this exact millimeter
            lastStagedLayoutRef.current.set(staged.playId, {
              pos,
              scale: stagedScale,
              tiltZ: effectiveTilt,
            });
            // Hand off seamlessly to VanishingStagedCard3D once vanish sequence owns this card
            if (vanishingPlayIds.has(staged.playId)) {
              return null;
            }
            const myAct = latestActivationByKey.get(`staged_policy:${staged.playId}`);

            return (
              <Card3D
                key={staged.playId}
                cardId={staged.cardId}
                practiceFace={practice?.faces[staged.cardId]}
                lang={lang}
                stamped
                isIntl={isIntl}
                position={pos}
                rotation={[-Math.PI / 2, 0, effectiveTilt]}
                scale={stagedScale}
                smoothLambda={14}
                activationNonce={myAct?.nonce ?? 0}
                activationTone={myAct?.tone ?? (isIntl ? 'prussian' : 'ivory')}
                activationIntensity={myAct?.intensity ?? 1}
                activationCompact
                reducedMotion={reducedMotion}
                disableRaycast={statuesView}
                highlightMode={undoHighlight}
                onClick={(e) => {
                  if (statuesView) return;
                  e.stopPropagation();
                  if (undoSelecting) {
                    setHoveredUndoPlayId(null);
                    onSelectUndoPolicy?.(staged.playId);
                  } else {
                    hoveredInspectKeyRef.current = `staged:${staged.playId}`;
                    onInspectBoardCard(staged.cardId, null);
                  }
                }}
                onPointerOver={(e) => {
                  if (statuesView) return;
                  e.stopPropagation();
                  if (undoSelecting) {
                    document.body.style.cursor = 'pointer';
                    setHoveredUndoPlayId(staged.playId);
                  } else {
                    hoveredInspectKeyRef.current = `staged:${staged.playId}`;
                    onInspectBoardCard(staged.cardId, null);
                  }
                }}
                onPointerOut={() => {
                  if (statuesView) return;
                  if (undoSelecting) {
                    setHoveredUndoPlayId((prev) => (prev === staged.playId ? null : prev));
                    document.body.style.cursor = 'auto';
                  } else if (hoveredInspectKeyRef.current === `staged:${staged.playId}`) {
                    hoveredInspectKeyRef.current = null;
                    onInspectBoardCard(null, null);
                  }
                }}
              />
            );
          })}
        </group>
      )}

      {/* Tactile 3D Vanishing Waiting-Area Policy Cards (Turn-End Staggered Dissolve, Undo Retraction, Boss Shatter) */}
      {activeVanishes.length > 0 && (
        <group>
          {activeVanishes.map((item) => (
            <VanishingStagedCard3D
              key={item.id}
              item={item}
              practice={practice}
              lang={lang}
              reducedMotion={reducedMotion}
              onComplete={handleVanishComplete}
            />
          ))}
        </group>
      )}

      {/* Persistent Player Ongoing Regimes & 2-Step Long-Term Projects — Unified Central 5-Slot Player Row */}
      {playerOngoing.map((reg, idx) => {
        const slotIdx = Math.max(0, Math.min(4, reg.slotIndex ?? idx));
        const pos = getPlayerOngoingAnchor(slotIdx, 0.04);
        const isUndoableRegime = Boolean(undoSelecting && reg.playedThisTurnPlayId);
        const undoRegimeHighlight = isUndoableRegime
          ? resolveUndoHighlight(reg.playedThisTurnPlayId)
          : null;
        const isLockHighlighted = highlightedRegimeInstanceId === reg.instanceId;
        const myAct = latestActivationByKey.get(`player_ongoing:${reg.instanceId}`);
        const myLockPulse = isLockHighlighted ? highlightedRegimeNonce : 0;
        const isIntl = Boolean(CARD_CATALOG[reg.cardId]?.origin?.startsWith('intl_'));
        const projectTexture =
          typeof reg.projectTarget === 'number' && reg.projectTarget > 0
            ? getOrCreateCardTexture({
                cardId: reg.cardId,
                practiceFace: practice?.faces[reg.cardId],
                lang,
                stamped: true,
                ongoing: reg,
              })
            : null;

        return (
          <group key={reg.instanceId}>
            <Card3D
              cardId={reg.cardId}
              practiceFace={practice?.faces[reg.cardId]}
              lang={lang}
              stamped
              isIntl={isIntl}
              textureOverride={projectTexture}
              position={isUndoableRegime ? [pos[0], pos[1] + 0.14, pos[2]] : pos}
              rotation={[-Math.PI / 2, 0, 0]}
              scale={isUndoableRegime ? (undoRegimeHighlight === 'selected' ? 0.93 : 0.9) : 0.86}
              pulseNonce={myLockPulse}
              activationNonce={myAct?.nonce ?? 0}
              activationTone={myAct?.tone ?? (isIntl ? 'prussian' : 'gold')}
              activationIntensity={myAct?.intensity ?? 1}
              reducedMotion={reducedMotion}
              disableRaycast={statuesView}
              highlightMode={
                undoRegimeHighlight ?? (isLockHighlighted ? 'target_red' : 'none')
              }
              onClick={(e) => {
                if (statuesView) return;
                e.stopPropagation();
                if (isUndoableRegime && reg.playedThisTurnPlayId) {
                  setHoveredUndoPlayId(null);
                  onSelectUndoPolicy?.(reg.playedThisTurnPlayId);
                } else if (!undoSelecting) {
                  hoveredInspectKeyRef.current = `ongoing:${reg.instanceId}`;
                  onInspectBoardCard(reg.cardId, reg.instanceId);
                }
              }}
              onPointerOver={(e) => {
                if (statuesView) return;
                e.stopPropagation();
                if (isUndoableRegime && reg.playedThisTurnPlayId) {
                  document.body.style.cursor = 'pointer';
                  setHoveredUndoPlayId(reg.playedThisTurnPlayId);
                } else if (!undoSelecting) {
                  hoveredInspectKeyRef.current = `ongoing:${reg.instanceId}`;
                  onInspectBoardCard(reg.cardId, reg.instanceId);
                }
              }}
              onPointerOut={() => {
                if (statuesView) return;
                if (isUndoableRegime && reg.playedThisTurnPlayId) {
                  setHoveredUndoPlayId((prev) => (prev === reg.playedThisTurnPlayId ? null : prev));
                  document.body.style.cursor = 'auto';
                }
                if (hoveredInspectKeyRef.current === `ongoing:${reg.instanceId}`) {
                  hoveredInspectKeyRef.current = null;
                  onInspectBoardCard(null, null);
                }
              }}
            />
            <RegimeProjectMarker3D
              position={[pos[0], 0.025, pos[2]]}
              progress={reg.projectProgress}
              target={reg.projectTarget}
            />
          </group>
        );
      })}

      {/* Enemy Ongoing Sub-Slot (Upper Right, if active) */}
      {enemyOngoing.map((reg, idx) => {
        const pos = ENEMY_ONGOING_POSITIONS[Math.min(idx, 2)];
        return (
          <Card3D
            key={reg.instanceId}
            cardId={reg.cardId}
            practiceFace={practice?.faces[reg.cardId]}
            lang={lang}
            position={pos}
            rotation={[-Math.PI / 2, 0, 0.04 * (idx - 1)]}
            scale={0.58}
            disableRaycast={statuesView}
            highlightMode="target_red"
            onClick={(e) => {
              if (statuesView) return;
              e.stopPropagation();
              if (!undoSelecting) {
                hoveredInspectKeyRef.current = `enemyOngoing:${reg.instanceId}`;
                onInspectBoardCard(reg.cardId, null);
              }
            }}
            onPointerOver={(e) => {
              if (statuesView) return;
              e.stopPropagation();
              if (!undoSelecting) {
                hoveredInspectKeyRef.current = `enemyOngoing:${reg.instanceId}`;
                onInspectBoardCard(reg.cardId, null);
              }
            }}
            onPointerOut={() => {
              if (statuesView) return;
              if (hoveredInspectKeyRef.current === `enemyOngoing:${reg.instanceId}`) {
                hoveredInspectKeyRef.current = null;
                onInspectBoardCard(null, null);
              }
            }}
          />
        );
      })}
    </group>
  );
};
