import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { audioDirector } from '../audio/AudioDirector';

export interface HoveredTargetInfo {
  pos: [number, number, number];
  hostile: boolean;
}

export interface TargetingArc3DProps {
  active: boolean;
  originPos?: [number, number, number];
  hoveredTargetRef: React.MutableRefObject<HoveredTargetInfo | null>;
  defaultHostile?: boolean;
  reducedMotion?: boolean;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const SEGMENT_COUNT = 16;
const DEFAULT_ORIGIN: [number, number, number] = [-0.1, 0.28, 2.95];

/**
 * Tactile Archival 3D Targeting Arc (`TargetingArc3D`):
 * - Stretches cleanly from the player's front desk edge to the live 3D tabletop cursor
 *   whenever a targeted card is armed (`selectedCardUid !== null`).
 * - Magnetically locks onto hovered valid targets (enemy minions, Crisis Bar, player shields),
 *   shifting from antique brass (`#D4AF6A`) to archival crimson (`#C93B2F`) on hostile locks
 *   and expanding a crisp double-ring reticle with a subtle mechanical lock click.
 * - Zero per-frame heap allocations (InstancedMesh chevrons + pre-allocated math scratch).
 * - Strictly honors `reducedMotion` (static crisp indicator without continuous flow or pulse).
 */
export const TargetingArc3D: React.FC<TargetingArc3DProps> = ({
  active,
  originPos = DEFAULT_ORIGIN,
  hoveredTargetRef,
  defaultHostile = true,
  reducedMotion = false,
}) => {
  const { camera, pointer } = useThree();

  const groupRef = useRef<THREE.Group>(null);
  const segMeshRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.Mesh>(null);
  const reticleGroupRef = useRef<THREE.Group>(null);

  // Pre-allocated scratch math (zero GC churn per frame)
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const deskPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.22), []);
  const rawHit = useMemo(() => new THREE.Vector3(0, 0.22, -0.5), []);
  const smoothEnd = useMemo(() => new THREE.Vector3(0, 0.22, -0.5), []);
  const startVec = useMemo(() => new THREE.Vector3(...originPos), [originPos]);
  const ctrlVec = useMemo(() => new THREE.Vector3(), []);
  const ptA = useMemo(() => new THREE.Vector3(), []);
  const ptB = useMemo(() => new THREE.Vector3(), []);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorCurrent = useMemo(() => new THREE.Color('#D4AF6A'), []);
  const colorTarget = useMemo(() => new THREE.Color('#D4AF6A'), []);
  const lastLockKeyRef = useRef<string | null>(null);
  const reticleScaleRef = useRef(0.001);

  const resources = useMemo(() => {
    // Sleek chamfered brass-ink chevron bar along +Z
    const segGeo = new THREE.ConeGeometry(0.052, 0.19, 4);
    segGeo.rotateX(Math.PI / 2);
    const segMat = new THREE.MeshStandardMaterial({
      color: '#D4AF6A',
      emissive: '#7E5E2A',
      emissiveIntensity: 0.45,
      metalness: 0.52,
      roughness: 0.36,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });

    // Sculpted archival spearhead
    const headGeo = new THREE.ConeGeometry(0.145, 0.34, 4);
    headGeo.rotateX(Math.PI / 2);
    const headMat = new THREE.MeshStandardMaterial({
      color: '#E0BE78',
      emissive: '#8A6326',
      emissiveIntensity: 0.55,
      metalness: 0.58,
      roughness: 0.32,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });

    // Crisp outer + inner archival brass/crimson reticle rings (zero neon bloom)
    const outerRingGeo = new THREE.RingGeometry(0.56, 0.64, 36);
    outerRingGeo.rotateX(-Math.PI / 2);
    const innerRingGeo = new THREE.RingGeometry(0.41, 0.45, 4);
    innerRingGeo.rotateX(-Math.PI / 2);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: '#C93B2F',
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    return { segGeo, segMat, headGeo, headMat, outerRingGeo, innerRingGeo, reticleMat };
  }, []);

  useEffect(() => {
    return () => {
      resources.segGeo.dispose();
      resources.segMat.dispose();
      resources.headGeo.dispose();
      resources.headMat.dispose();
      resources.outerRingGeo.dispose();
      resources.innerRingGeo.dispose();
      resources.reticleMat.dispose();
    };
  }, [resources]);

  useEffect(() => {
    if (!active) {
      lastLockKeyRef.current = null;
      reticleScaleRef.current = 0.001;
    } else {
      smoothEnd.set(originPos[0], 0.24, originPos[2] - 1.6);
    }
  }, [active, originPos, smoothEnd]);

  useFrame(({ clock }, rawDelta) => {
    const grp = groupRef.current;
    if (!grp) return;
    if (!active) {
      grp.visible = false;
      return;
    }
    grp.visible = true;

    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    startVec.set(originPos[0], originPos[1], originPos[2]);

    const locked = hoveredTargetRef.current;
    const lockKey = locked
      ? `${locked.pos[0].toFixed(2)}_${locked.pos[2].toFixed(2)}_${locked.hostile ? 'H' : 'F'}`
      : null;

    if (lockKey && lockKey !== lastLockKeyRef.current) {
      audioDirector.playTargetLock();
    }
    lastLockKeyRef.current = lockKey;

    if (locked) {
      rawHit.set(locked.pos[0], Math.max(0.24, locked.pos[1] + 0.06), locked.pos[2]);
    } else {
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(deskPlane, rawHit)) {
        rawHit.x = THREE.MathUtils.clamp(rawHit.x, -4.8, 5.2);
        rawHit.z = THREE.MathUtils.clamp(rawHit.z, -3.1, 2.75);
        rawHit.y = 0.24;
      } else {
        rawHit.set(-0.1, 0.24, -0.5);
      }
    }

    const followLambda = reducedMotion ? 60 : locked ? 26 : 20;
    const k = 1 - Math.exp(-followLambda * dt);
    smoothEnd.lerp(rawHit, k);

    const isHostile = locked ? locked.hostile : defaultHostile;
    const targetHex = locked
      ? isHostile
        ? '#D64538'
        : '#E8C574'
      : isHostile
        ? '#C2744E'
        : '#C4A66A';
    colorTarget.set(targetHex);
    colorCurrent.lerp(colorTarget, 1 - Math.exp(-14 * dt));

    resources.segMat.color.copy(colorCurrent);
    resources.segMat.emissive.copy(colorCurrent);
    resources.segMat.emissiveIntensity = locked ? 0.62 : 0.36;
    resources.headMat.color.copy(colorCurrent);
    resources.headMat.emissive.copy(colorCurrent);
    resources.headMat.emissiveIntensity = locked ? 0.72 : 0.42;
    resources.reticleMat.color.copy(colorCurrent);

    // Quadratic Bezier arc rising cleanly over cards on the desk
    const dist = startVec.distanceTo(smoothEnd);
    const arcLift = THREE.MathUtils.clamp(0.75 + dist * 0.16, 0.65, 1.75);
    ctrlVec.lerpVectors(startVec, smoothEnd, 0.48);
    ctrlVec.y = Math.max(startVec.y, smoothEnd.y) + arcLift;

    const evalQuad = (u: number, out: THREE.Vector3) => {
      const inv = 1 - u;
      out.set(
        inv * inv * startVec.x + 2 * inv * u * ctrlVec.x + u * u * smoothEnd.x,
        inv * inv * startVec.y + 2 * inv * u * ctrlVec.y + u * u * smoothEnd.y,
        inv * inv * startVec.z + 2 * inv * u * ctrlVec.z + u * u * smoothEnd.z,
      );
    };

    if (segMeshRef.current) {
      const flow = reducedMotion ? 0 : (t * (locked ? 1.55 : 0.95)) % 1;
      for (let i = 0; i < SEGMENT_COUNT; i++) {
        const u = Math.min(0.95, Math.max(0.03, (i + flow) / SEGMENT_COUNT));
        const uNext = Math.min(0.995, u + 0.025);
        evalQuad(u, ptA);
        evalQuad(uNext, ptB);
        tangent.subVectors(ptB, ptA);
        if (tangent.lengthSq() > 1e-6) {
          tangent.normalize();
          quat.setFromUnitVectors(upVec.set(0, 0, 1), tangent);
        }
        const fadeEnds = Math.sin(u * Math.PI);
        const thickness = (locked ? 1.12 : 0.92) * (0.65 + 0.45 * fadeEnds);
        dummy.position.copy(ptA);
        dummy.quaternion.copy(quat);
        dummy.scale.set(thickness, thickness, 0.85 + 0.35 * fadeEnds);
        dummy.updateMatrix();
        segMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      segMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (headRef.current) {
      evalQuad(0.94, ptA);
      evalQuad(1.0, ptB);
      tangent.subVectors(ptB, ptA);
      if (tangent.lengthSq() > 1e-6) {
        tangent.normalize();
        headRef.current.quaternion.setFromUnitVectors(upVec.set(0, 0, 1), tangent);
      }
      const bob = !reducedMotion && locked ? 0.05 * Math.sin(t * 9) : 0;
      headRef.current.position.set(smoothEnd.x, smoothEnd.y + 0.14 + bob, smoothEnd.z);
      const headScale = locked ? 1.18 : 0.94;
      headRef.current.scale.setScalar(headScale);
    }

    if (reticleGroupRef.current) {
      const desiredReticleScale = locked ? 1.0 : 0.001;
      reticleScaleRef.current = THREE.MathUtils.lerp(
        reticleScaleRef.current,
        desiredReticleScale,
        1 - Math.exp(-18 * dt),
      );
      const showReticle = reticleScaleRef.current > 0.03;
      reticleGroupRef.current.visible = showReticle;
      if (showReticle) {
        const pulse = reducedMotion ? 1 : 1 + 0.05 * Math.sin(t * 7.5);
        reticleGroupRef.current.position.set(smoothEnd.x, 0.09, smoothEnd.z);
        reticleGroupRef.current.scale.setScalar(reticleScaleRef.current * pulse);
        if (!reducedMotion) {
          reticleGroupRef.current.rotation.y = t * 0.9;
        }
      }
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <instancedMesh
        ref={segMeshRef}
        args={[resources.segGeo, resources.segMat, SEGMENT_COUNT]}
        frustumCulled={false}
        raycast={NOOP_RAYCAST}
        renderOrder={11}
      />
      <mesh
        ref={headRef}
        geometry={resources.headGeo}
        material={resources.headMat}
        raycast={NOOP_RAYCAST}
        renderOrder={12}
      />
      <group ref={reticleGroupRef} visible={false}>
        <mesh
          geometry={resources.outerRingGeo}
          material={resources.reticleMat}
          raycast={NOOP_RAYCAST}
          renderOrder={10}
        />
        <mesh
          geometry={resources.innerRingGeo}
          material={resources.reticleMat}
          raycast={NOOP_RAYCAST}
          renderOrder={10}
        />
      </group>
    </group>
  );
};
