import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { TrinityFlags } from '../engine/types';
import { ANCHOR_POSITIONS } from './spatialAnchors';

export interface TrinityPlaque3DProps {
  trinity: TrinityFlags;
  breachStreak: number;
  hoverWillBreach: boolean;
  shatterNonce: number;
  onHoverTrinity: (hovered: boolean) => void;
  onClickTrinity: () => void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;
const PLAQUE_SHADOW_CASTERS = new Set(['trinity_obsidian_stele', 'trinity_bronze_frame']);

const VERTICES = [
  new THREE.Vector3(0, 0.13, -0.74), // fixedFX
  new THREE.Vector3(-0.641, 0.13, 0.37), // freeCapital
  new THREE.Vector3(0.641, 0.13, 0.37), // independentMP
];

/**
 * V3 Impossible Trinity Plaque (`trinity_plaque.glb`) positioned at front-left desk wing,
 * using a single lightweight box hitbox and properly disposing cloned node materials.
 */
export const TrinityPlaque3D: React.FC<TrinityPlaque3DProps> = ({
  trinity,
  breachStreak,
  hoverWillBreach,
  shatterNonce,
  onHoverTrinity,
  onClickTrinity,
}) => {
  const gltf = useGLTF('./assets/models/trinity_plaque.glb');
  const plaqueScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const nodeMatsRef = useRef<{
    fixedFX: THREE.MeshStandardMaterial | null;
    freeCapital: THREE.MeshStandardMaterial | null;
    independentMP: THREE.MeshStandardMaterial | null;
  }>({ fixedFX: null, freeCapital: null, independentMP: null });

  const beamGroupRef = useRef<THREE.Group>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);
  const sparkTimer = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const isBreachedNow = trinity.fixedFX && trinity.freeCapital && trinity.independentMP;
  const showWarning = isBreachedNow || hoverWillBreach;

  useEffect(() => {
    const replacedMats: Array<{
      mesh: THREE.Mesh;
      original: THREE.Material | THREE.Material[];
      cloned: THREE.Material;
    }> = [];

    plaqueScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = PLAQUE_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow = true;

      if (obj.name === 'node_fixed_fx') {
        const orig = obj.material;
        const mat = (orig as THREE.MeshStandardMaterial).clone();
        obj.material = mat;
        nodeMatsRef.current.fixedFX = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      } else if (obj.name === 'node_free_capital') {
        const orig = obj.material;
        const mat = (orig as THREE.MeshStandardMaterial).clone();
        obj.material = mat;
        nodeMatsRef.current.freeCapital = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      } else if (obj.name === 'node_indep_monetary') {
        const orig = obj.material;
        const mat = (orig as THREE.MeshStandardMaterial).clone();
        obj.material = mat;
        nodeMatsRef.current.independentMP = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      }
    });

    return () => {
      nodeMatsRef.current = { fixedFX: null, freeCapital: null, independentMP: null };
      for (const item of replacedMats) {
        item.mesh.material = item.original;
        item.cloned.dispose();
      }
    };
  }, [plaqueScene]);

  useEffect(() => {
    if (shatterNonce > 0) {
      sparkTimer.current = 0.8;
    }
  }, [shatterNonce]);

  const beamTransforms = useMemo(() => {
    return [0, 1, 2].map((i) => {
      const a = VERTICES[i];
      const b = VERTICES[(i + 1) % 3];
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const len = a.distanceTo(b);
      const ang = Math.atan2(b.x - a.x, b.z - a.z);
      return { mid, len, ang };
    });
  }, []);

  const sparkDirs = useMemo(() => {
    return Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * 1.5, 0.9 + (i % 4) * 0.36, Math.sin(a) * 1.5);
    });
  }, []);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const pulse = 0.5 + 0.5 * Math.sin(t * 7.5);

    const updateNode = (mat: THREE.MeshStandardMaterial | null, active: boolean) => {
      if (!mat) return;
      if (showWarning) {
        mat.color.set('#FF5247');
        mat.emissive.set('#E01D12');
        mat.emissiveIntensity = 1.4 + pulse * 1.8;
      } else if (active) {
        mat.color.set('#F5CA69');
        mat.emissive.set('#C98D24');
        mat.emissiveIntensity = 1.15 + Math.sin(t * 2.2) * 0.2;
      } else {
        mat.color.set('#3A3633');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0.04;
      }
    };

    updateNode(nodeMatsRef.current.fixedFX, trinity.fixedFX);
    updateNode(nodeMatsRef.current.freeCapital, trinity.freeCapital);
    updateNode(nodeMatsRef.current.independentMP, trinity.independentMP);

    if (beamGroupRef.current) {
      beamGroupRef.current.visible = showWarning;
      beamGroupRef.current.children.forEach((child) => {
        if (child instanceof THREE.Mesh) {
          const mat = child.material as THREE.MeshBasicMaterial;
          mat.opacity = 0.45 + pulse * 0.5;
        }
      });
    }

    if (sparksRef.current) {
      if (sparkTimer.current > 0) {
        sparkTimer.current = Math.max(0, sparkTimer.current - dt);
        const prog = 1 - sparkTimer.current / 0.8;
        sparksRef.current.visible = true;
        for (let i = 0; i < sparkDirs.length; i++) {
          const d = sparkDirs[i];
          dummy.position.set(
            d.x * prog * 0.95,
            0.12 + d.y * prog - prog * prog * 0.78,
            d.z * prog * 0.95,
          );
          const s = (1 - prog) * 0.06;
          dummy.scale.setScalar(Math.max(0.001, s));
          dummy.updateMatrix();
          sparksRef.current.setMatrixAt(i, dummy.matrix);
        }
        sparksRef.current.instanceMatrix.needsUpdate = true;
      } else {
        sparksRef.current.visible = false;
      }
    }
  });

  return (
    <group position={ANCHOR_POSITIONS.trinityPlaque} rotation={[0, 0.32, 0]} scale={0.74}>
      {/* Single lightweight invisible box hitbox replacing high-poly plaque raycasting */}
      <mesh
        position={[0, 0.12, -0.18]}
        raycast={DEFAULT_MESH_RAYCAST}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHoverTrinity(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHoverTrinity(false);
          document.body.style.cursor = 'auto';
        }}
        onClick={(e) => {
          e.stopPropagation();
          onClickTrinity();
        }}
      >
        <boxGeometry args={[1.96, 0.28, 1.78]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      <primitive object={plaqueScene} />

      {/* Crimson Warning Link Beams */}
      <group ref={beamGroupRef} visible={showWarning}>
        {beamTransforms.map((b, idx) => (
          <mesh
            key={idx}
            position={[b.mid.x, b.mid.y, b.mid.z]}
            rotation={[0, b.ang, 0]}
            raycast={NOOP_RAYCAST}
          >
            <boxGeometry args={[0.045, 0.025, b.len]} />
            <meshBasicMaterial
              color={breachStreak >= 2 ? '#FF2A1F' : '#FF6454'}
              transparent
              opacity={0.85}
            />
          </mesh>
        ))}
      </group>

      {/* Crack / Shatter Sparks */}
      <instancedMesh
        ref={sparksRef}
        args={[undefined, undefined, 20]}
        visible={false}
        raycast={NOOP_RAYCAST}
      >
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#B59352" metalness={0.68} roughness={0.42} />
      </instancedMesh>
    </group>
  );
};

useGLTF.preload('./assets/models/trinity_plaque.glb');
