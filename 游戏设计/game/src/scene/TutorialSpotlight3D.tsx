import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  ANCHOR_POSITIONS,
  ENEMY_ROW_Z,
  PLAYER_ROW_Z,
  STATUE_LAYOUT,
  type TutorialFocusTarget,
} from './spatialAnchors';

export interface TutorialSpotlight3DProps {
  focusTarget?: TutorialFocusTarget | null;
}

interface SpotlightZoneSpec {
  ringPos: [number, number, number];
  radiusX: number;
  radiusZ: number;
  color: string;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function getZoneSpec(target: TutorialFocusTarget): SpotlightZoneSpec {
  switch (target) {
    case 'player_hq':
      return {
        ringPos: [ANCHOR_POSITIONS.playerHq[0], 0.08, ANCHOR_POSITIONS.playerHq[2]],
        radiusX: 1.14,
        radiusZ: 1.14,
        color: '#E2B970',
      };
    case 'enemy_hq':
      return {
        ringPos: [ANCHOR_POSITIONS.enemyHq[0], 0.08, ANCHOR_POSITIONS.enemyHq[2]],
        radiusX: 1.52,
        radiusZ: 1.24,
        color: '#E2A265',
      };
    case 'enemy':
      return {
        ringPos: [-0.1, 0.07, ENEMY_ROW_Z],
        radiusX: 2.85,
        radiusZ: 1.05,
        color: '#D89C68',
      };
    case 'statue_ct':
      return {
        ringPos: [
          STATUE_LAYOUT.CT.basePos[0],
          STATUE_LAYOUT.CT.riserHeight + 0.06,
          STATUE_LAYOUT.CT.basePos[2],
        ],
        radiusX: 1.04,
        radiusZ: 1.04,
        color: '#E8BE70',
      };
    case 'statue_fs':
      return {
        ringPos: [
          STATUE_LAYOUT.FS.basePos[0],
          STATUE_LAYOUT.FS.riserHeight + 0.06,
          STATUE_LAYOUT.FS.basePos[2],
        ],
        radiusX: 1.04,
        radiusZ: 1.04,
        color: '#7BB6E6',
      };
    case 'statue_ro':
      return {
        ringPos: [
          STATUE_LAYOUT.RO.basePos[0],
          STATUE_LAYOUT.RO.riserHeight + 0.06,
          STATUE_LAYOUT.RO.basePos[2],
        ],
        radiusX: 1.04,
        radiusZ: 1.04,
        color: '#E58E63',
      };
    case 'statues':
    case 'statues_all':
      return {
        ringPos: [STATUE_LAYOUT.FS.basePos[0] + 0.04, 0.08, STATUE_LAYOUT.FS.basePos[2]],
        radiusX: 2.65,
        radiusZ: 2.65,
        color: '#D8B67A',
      };
    case 'hand_hq':
      return {
        ringPos: [ANCHOR_POSITIONS.playerHq[0], 0.08, ANCHOR_POSITIONS.playerHq[2] + 0.12],
        radiusX: 1.55,
        radiusZ: 1.55,
        color: '#DEC08A',
      };
    case 'player_slots':
    case 'tabletop_ongoing':
      return {
        ringPos: [-0.1, 0.07, PLAYER_ROW_Z],
        radiusX: 3.12,
        radiusZ: 1.06,
        color: '#E2BC76',
      };
    case 'console':
      return {
        ringPos: [ANCHOR_POSITIONS.settleConsole[0], 0.08, ANCHOR_POSITIONS.settleConsole[2]],
        radiusX: 1.24,
        radiusZ: 1.08,
        color: '#E5B562',
      };
    case 'shredder':
      return {
        ringPos: [ANCHOR_POSITIONS.shredder[0], 0.08, ANCHOR_POSITIONS.shredder[2]],
        radiusX: 1.14,
        radiusZ: 1.14,
        color: '#E26E5B',
      };
  }
}

/**
 * Camera-Guided Immersive 3D Tutorial Focus Ring:
 * Smoothly glides a patinated-bronze double tabletop ring onto whichever physical zone
 * the tutorial is explaining (zero extra pointLights).
 */
export const TutorialSpotlight3D: React.FC<TutorialSpotlight3DProps> = ({
  focusTarget = null,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);

  const curRingPos = useRef(new THREE.Vector3(0, 0.08, 0));
  const targetRingPos = useRef(new THREE.Vector3(0, 0.08, 0));
  const curRadiusX = useRef(1.5);
  const curRadiusZ = useRef(1.5);
  const curOpacity = useRef(0);

  const outerMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#D8B67A',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const innerMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#F2E4C6',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      outerMat.dispose();
      innerMat.dispose();
    };
  }, [outerMat, innerMat]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const k = 1 - Math.exp(-8.0 * dt);

    const active = Boolean(focusTarget);
    if (focusTarget) {
      const spec = getZoneSpec(focusTarget);
      targetRingPos.current.set(...spec.ringPos);
      curRadiusX.current = THREE.MathUtils.lerp(curRadiusX.current, spec.radiusX, k);
      curRadiusZ.current = THREE.MathUtils.lerp(curRadiusZ.current, spec.radiusZ, k);
      outerMat.color.set(spec.color);
    }

    curRingPos.current.lerp(targetRingPos.current, k);
    curOpacity.current = THREE.MathUtils.lerp(curOpacity.current, active ? 1 : 0, k);

    const visible = curOpacity.current > 0.015;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.0);
    const circular = Math.abs(curRadiusX.current - curRadiusZ.current) < 0.08;

    if (groupRef.current) {
      groupRef.current.visible = visible;
      groupRef.current.position.copy(curRingPos.current);
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = circular ? t * 0.28 : 0;
      const mul = 1 + pulse * 0.04;
      outerRingRef.current.scale.set(curRadiusX.current * mul, curRadiusZ.current * mul, 1);
      outerMat.opacity = curOpacity.current * (0.24 + pulse * 0.14);
    }
    if (innerRingRef.current) {
      innerRingRef.current.rotation.z = circular ? -t * 0.42 : 0;
      innerRingRef.current.scale.set(curRadiusX.current * 0.89, curRadiusZ.current * 0.89, 1);
      innerMat.opacity = curOpacity.current * (0.12 + pulse * 0.08);
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh
        ref={outerRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        material={outerMat}
        raycast={NOOP_RAYCAST}
        renderOrder={7}
      >
        <ringGeometry args={[0.968, 1.0, 72]} />
      </mesh>
      <mesh
        ref={innerRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        material={innerMat}
        raycast={NOOP_RAYCAST}
        renderOrder={7}
      >
        <ringGeometry args={[0.98, 0.994, 72]} />
      </mesh>
    </group>
  );
};
