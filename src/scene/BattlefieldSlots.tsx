import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LanguageMode, MinionInstance, OngoingInstance } from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { Card3D } from './Card3D';
import {
  ENEMY_ONGOING_POSITIONS,
  ENEMY_ROW_Z,
  PLAYER_ONGOING_POSITIONS,
  PLAYER_ROW_Z,
  SLOT_COLUMNS_X,
} from './spatialAnchors';
import type {
  MinionHitTrigger,
  MinionLungeTrigger,
  OngoingPulseTrigger,
} from '../sequencer/types';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

// Re-export anchors so any existing callers stay 100% compatible
export {
  SLOT_COLUMNS_X,
  ENEMY_ROW_Z,
  PLAYER_ROW_Z,
  PLAYER_ONGOING_POSITIONS,
  ENEMY_ONGOING_POSITIONS,
};

export interface BattlefieldSlotsProps {
  enemyMinions: MinionInstance[];
  playerMinions: MinionInstance[];
  playerOngoing: OngoingInstance[];
  enemyOngoing: OngoingInstance[];
  lang: LanguageMode;
  validEnemyTargetIds: string[];
  validShieldTargetIds: string[];
  minionLunge?: MinionLungeTrigger | null;
  minionHit?: MinionHitTrigger | null;
  ongoingPulse?: OngoingPulseTrigger | null;
  /** Highlights the responsible right-wing locking Regime when player clicks a forbidden hand card */
  highlightedRegimeInstanceId?: string | null;
  highlightedRegimeNonce?: number;
  onTargetEnemy: (instanceId: string) => void;
  onTargetShield: (instanceId: string) => void;
  onInspectBoardCard: (cardId: MinionInstance['cardId'] | OngoingInstance['cardId'] | null) => void;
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
  ...PLAYER_ONGOING_POSITIONS.map(
    (pos): SlotMarkerSpec => ({
      position: [pos[0], 0.006, pos[2]],
      width: 0.92,
      height: 1.34,
      tint: '#B58E40',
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
    { size: [0.94, 0.026, 0.034], pos: [0, 0.025, -0.69] },
    { size: [0.94, 0.026, 0.034], pos: [0, 0.025, 0.69] },
    { size: [0.034, 0.026, 1.4], pos: [-0.47, 0.025, 0] },
    { size: [0.034, 0.026, 1.4], pos: [0.47, 0.025, 0] },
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
 * P1 UNIT Grammar (Shield): Low-saturation matte antique-brass guard frame hugging shield units!
 */
const ShieldBrassGuardFrame: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  const res = useMemo(() => getSharedUnitMarkerResources(), []);
  return (
    <mesh
      position={position}
      geometry={res.shieldFrameGeo}
      material={res.shieldFrameMat}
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

/**
 * V3.4 KARDS x Inscryption Battlefield Slots:
 * - Crisp 2x5 brass-inlaid central tactical battlefield (`slot 0..4`, tightly framed in lower Tabletop!)
 * - Right Desk Wing (X = +4.45): 3 Player Ongoing Regime slots with Padlock-reject highlight pulse
 * - Physical board identity cues: Wrought-Iron TAUNT Barrier Rail, Matte Brass Shield Frame,
 *   Slow-Turning Bronze Auto-Unit Emblem (ZERO mobile-game neon clutter!)
 */
export const BattlefieldSlots: React.FC<BattlefieldSlotsProps> = ({
  enemyMinions,
  playerMinions,
  playerOngoing,
  enemyOngoing,
  lang,
  validEnemyTargetIds,
  validShieldTargetIds,
  minionLunge = null,
  minionHit = null,
  ongoingPulse = null,
  highlightedRegimeInstanceId = null,
  highlightedRegimeNonce = 0,
  onTargetEnemy,
  onTargetShield,
  onInspectBoardCard,
}) => {
  return (
    <group>
      {/* Batched 2×5 Battlefield + 3 Right-Wing Ongoing Slot Markers (117 draw calls -> 2 InstancedMeshes!) */}
      <SlotMarkersBatched />

      {/* Active Enemy Minions (Upper Row) */}
      {enemyMinions.map((m) => {
        const colX = SLOT_COLUMNS_X[Math.max(0, Math.min(4, m.slotIndex))];
        const isTarget = validEnemyTargetIds.includes(m.instanceId);
        const myLunge =
          minionLunge && minionLunge.instanceId === m.instanceId ? minionLunge.nonce : 0;
        const myHit = minionHit && minionHit.instanceId === m.instanceId ? minionHit.nonce : 0;

        return (
          <group key={m.instanceId}>
            <Card3D
              cardId={m.cardId}
              lang={lang}
              minion={m}
              hp={m.hp}
              baseMaxHp={m.baseMaxHp}
              position={[colX, isTarget ? 0.14 : 0.04, ENEMY_ROW_Z]}
              rotation={[-Math.PI / 2, 0, 0]}
              scale={0.86}
              lungeNonce={myLunge}
              lungeDirZ={1}
              hitNonce={myHit}
              highlightMode={isTarget ? 'target_gold' : m.tauntBoss ? 'target_red' : 'none'}
              onClick={(e) => {
                e.stopPropagation();
                if (isTarget) onTargetEnemy(m.instanceId);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onInspectBoardCard(m.cardId);
                if (isTarget) document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                onInspectBoardCard(null);
                document.body.style.cursor = 'auto';
              }}
            />
            {m.tauntBoss && <TauntIronBarrierRail position={[colX, 0.03, ENEMY_ROW_Z + 0.72]} />}
          </group>
        );
      })}

      {/* Active Player Minions (Lower Row) */}
      {playerMinions.map((m) => {
        const colX = SLOT_COLUMNS_X[Math.max(0, Math.min(4, m.slotIndex))];
        const isTarget = validShieldTargetIds.includes(m.instanceId);
        const myLunge =
          minionLunge && minionLunge.instanceId === m.instanceId ? minionLunge.nonce : 0;
        const myHit = minionHit && minionHit.instanceId === m.instanceId ? minionHit.nonce : 0;

        return (
          <group key={m.instanceId}>
            <Card3D
              cardId={m.cardId}
              lang={lang}
              minion={m}
              hp={m.hp}
              baseMaxHp={m.baseMaxHp}
              position={[colX, isTarget ? 0.14 : 0.04, PLAYER_ROW_Z]}
              rotation={[-Math.PI / 2, 0, 0]}
              scale={0.86}
              lungeNonce={myLunge}
              lungeDirZ={-1}
              hitNonce={myHit}
              highlightMode={isTarget ? 'target_gold' : 'none'}
              onClick={(e) => {
                e.stopPropagation();
                if (isTarget) onTargetShield(m.instanceId);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onInspectBoardCard(m.cardId);
                if (isTarget) document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                onInspectBoardCard(null);
                document.body.style.cursor = 'auto';
              }}
            />
            {m.guardStat ? (
              <ShieldBrassGuardFrame position={[colX, 0.03, PLAYER_ROW_Z]} />
            ) : (
              <AutoUnitBronzeEmblem position={[colX + 0.36, 0.08, PLAYER_ROW_Z - 0.56]} />
            )}
          </group>
        );
      })}

      {/* Pinned Player Ongoing Regimes — RIGHT Desk Wing (X = +4.45, scale = 0.72) */}
      {playerOngoing.map((reg, idx) => {
        const slotIdx = Math.max(0, Math.min(2, reg.slotIndex ?? idx));
        const pos = PLAYER_ONGOING_POSITIONS[slotIdx];
        const isLockHighlighted = highlightedRegimeInstanceId === reg.instanceId;
        const myPulse =
          (ongoingPulse && ongoingPulse.instanceId === reg.instanceId ? ongoingPulse.nonce : 0) +
          (isLockHighlighted ? highlightedRegimeNonce : 0);
        const isIntl = Boolean(CARD_CATALOG[reg.cardId]?.origin?.startsWith('intl_'));

        return (
          <Card3D
            key={reg.instanceId}
            cardId={reg.cardId}
            lang={lang}
            stamped
            isIntl={isIntl}
            position={pos}
            rotation={[-Math.PI / 2, 0, -0.03 * (slotIdx - 1)]}
            scale={0.72}
            pulseNonce={myPulse}
            highlightMode={isLockHighlighted ? 'target_red' : 'none'}
            onClick={(e) => e.stopPropagation()}
            onPointerOver={(e) => {
              e.stopPropagation();
              onInspectBoardCard(reg.cardId);
            }}
            onPointerOut={() => onInspectBoardCard(null)}
          />
        );
      })}

      {/* Enemy Ongoing Sub-Slot (Upper Right, if active) */}
      {enemyOngoing.map((reg, idx) => {
        const pos = ENEMY_ONGOING_POSITIONS[Math.min(idx, 2)];
        return (
          <Card3D
            key={reg.instanceId}
            cardId={reg.cardId}
            lang={lang}
            position={pos}
            rotation={[-Math.PI / 2, 0, 0.04 * (idx - 1)]}
            scale={0.58}
            highlightMode="target_red"
            onClick={(e) => e.stopPropagation()}
            onPointerOver={(e) => {
              e.stopPropagation();
              onInspectBoardCard(reg.cardId);
            }}
            onPointerOut={() => onInspectBoardCard(null)}
          />
        );
      })}
    </group>
  );
};
