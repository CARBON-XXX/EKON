import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { StageNumber, SubturnNumber } from '../engine/types';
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
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;
const BAR_SHADOW_CASTERS = new Set(['crisis_bar_iron_housing', 'crisis_bar_brass_frame']);

function drawDigitCanvas(digit: string, severity: 'safe' | 'strained' | 'uncontrolled'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = severity === 'uncontrolled' ? '#2A1110' : '#1E1B18';
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = severity === 'uncontrolled' ? '#1E0A09' : '#141210';
  ctx.fillRect(0, 96, 128, 96);

  ctx.strokeStyle = severity === 'uncontrolled' ? '#E04438' : '#9E7835';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 186);

  ctx.fillStyle =
    severity === 'uncontrolled'
      ? '#FF564A'
      : severity === 'strained'
        ? '#FFC46B'
        : '#B5F0C5';
  ctx.font = 'bold 124px "Times New Roman", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(digit, 64, 100);

  ctx.fillStyle = '#080706';
  ctx.fillRect(4, 93, 120, 6);

  return canvas;
}

function drawTurnDialCanvas(stage: StageNumber, subturn: SubturnNumber): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cx = 128;
  const cy = 128;

  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 124);
  grad.addColorStop(0, '#F7EED7');
  grad.addColorStop(0.85, '#DFCDAE');
  grad.addColorStop(1, '#9E7F4A');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#3B2816';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = i % 3 === 0 ? 96 : 106;
    ctx.lineWidth = i % 3 === 0 ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
    ctx.stroke();
  }

  ctx.fillStyle = '#57432B';
  ctx.font = 'bold 26px "Times New Roman", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`STAGE ${stage}`, cx, 78);

  ctx.fillStyle = '#8F241B';
  ctx.font = 'bold 58px "Times New Roman", monospace';
  ctx.fillText(`${subturn}/3`, cx, 144);

  ctx.fillStyle = '#3B2816';
  ctx.font = 'bold 22px "Times New Roman", monospace';
  ctx.fillText('TURN', cx, 192);

  return canvas;
}

/**
 * V3 Enemy HQ Split-Flap Crisis Bar (`crisis_flip_bar.glb`) positioned cleanly
 * below the Towering Elderly Market Elite at north edge of the Argentina map,
 * using a single lightweight box hitbox and cleanly disposing all cloned materials & textures.
 */
export const CrisisFlipBar3D: React.FC<CrisisFlipBar3DProps> = ({
  bossPower,
  targetP,
  maxControlP = targetP + 12,
  stage,
  subturn,
  canTargetBoss,
  damageNonce = 0,
  onTargetBoss,
}) => {
  const gltf = useGLTF('./assets/models/crisis_flip_bar.glb');
  const barScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const groupRef = useRef<THREE.Group>(null);
  const tensMeshRef = useRef<THREE.Mesh | null>(null);
  const onesMeshRef = useRef<THREE.Mesh | null>(null);
  const dialMeshRef = useRef<THREE.Mesh | null>(null);
  const isHoveredRef = useRef(false);

  const flipAnimRef = useRef({ tens: 0, ones: 0 });
  const prevDigitsRef = useRef({ tens: '', ones: '' });
  const damageTimer = useRef(0);
  const baseTiltRad = -(18 * Math.PI) / 180;

  const clampedP = Math.max(0, Math.min(99, Math.round(bossPower)));
  const tensStr = String(Math.floor(clampedP / 10));
  const onesStr = String(clampedP % 10);
  const severity: 'safe' | 'strained' | 'uncontrolled' =
    clampedP <= targetP ? 'safe' : clampedP <= maxControlP ? 'strained' : 'uncontrolled';

  useEffect(() => {
    if (!canTargetBoss && isHoveredRef.current) {
      isHoveredRef.current = false;
      document.body.style.cursor = 'auto';
    }
  }, [canTargetBoss]);

  useEffect(() => {
    if (damageNonce > 0) damageTimer.current = 0.28;
  }, [damageNonce]);

  useEffect(() => {
    const replacedMats: Array<{
      mesh: THREE.Mesh;
      original: THREE.Material | THREE.Material[];
      originalMap: THREE.Texture | null;
      cloned: THREE.MeshStandardMaterial;
    }> = [];

    barScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = BAR_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow = true;

      if (obj.name === 'flip_tens' || obj.name === 'flip_ones' || obj.name === 'turn_dial') {
        const orig = obj.material as THREE.MeshStandardMaterial;
        const cloned = orig.clone();
        obj.material = cloned;
        replacedMats.push({ mesh: obj, original: orig, originalMap: orig.map, cloned });
        if (obj.name === 'flip_tens') tensMeshRef.current = obj;
        else if (obj.name === 'flip_ones') onesMeshRef.current = obj;
        else if (obj.name === 'turn_dial') dialMeshRef.current = obj;
      }
    });

    return () => {
      tensMeshRef.current = null;
      onesMeshRef.current = null;
      dialMeshRef.current = null;
      for (const item of replacedMats) {
        if (item.cloned.map && item.cloned.map !== item.originalMap) {
          item.cloned.map.dispose();
        }
        item.mesh.material = item.original;
        item.cloned.dispose();
      }
    };
  }, [barScene]);

  useEffect(() => {
    const applyTex = (mesh: THREE.Mesh | null, digit: string) => {
      if (!mesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const oldMap = mat.map;
      const tex = new THREE.CanvasTexture(drawDigitCanvas(digit, severity));
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      mat.map = tex;
      mat.emissive.set(severity === 'uncontrolled' ? '#FF5E4A' : '#FFE6C4');
      mat.emissiveMap = tex;
      mat.emissiveIntensity = severity === 'uncontrolled' ? 0.55 : 0.36;
      mat.color.set('#FFFFFF');
      mat.needsUpdate = true;
      if (oldMap && oldMap instanceof THREE.CanvasTexture) {
        oldMap.dispose();
      }
    };

    if (prevDigitsRef.current.tens && prevDigitsRef.current.tens !== tensStr) {
      flipAnimRef.current.tens = 1.0;
    }
    if (prevDigitsRef.current.ones && prevDigitsRef.current.ones !== onesStr) {
      flipAnimRef.current.ones = 1.0;
    }
    prevDigitsRef.current = { tens: tensStr, ones: onesStr };

    applyTex(tensMeshRef.current, tensStr);
    applyTex(onesMeshRef.current, onesStr);
  }, [tensStr, onesStr, severity]);

  useEffect(() => {
    const mesh = dialMeshRef.current;
    if (!mesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const oldMap = mat.map;
    const tex = new THREE.CanvasTexture(drawTurnDialCanvas(stage, subturn));
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    mat.map = tex;
    mat.emissive.set('#FFE8C2');
    mat.emissiveMap = tex;
    mat.emissiveIntensity = 0.48;
    mat.color.set('#FFFFFF');
    mat.needsUpdate = true;
    if (oldMap && oldMap instanceof THREE.CanvasTexture) {
      oldMap.dispose();
    }
  }, [stage, subturn]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (damageTimer.current > 0) damageTimer.current = Math.max(0, damageTimer.current - dt);
    if (groupRef.current) {
      const shake =
        damageTimer.current > 0
          ? Math.sin(clock.elapsedTime * 75) * 0.06 * (damageTimer.current / 0.28)
          : 0;
      groupRef.current.position.x = ANCHOR_POSITIONS.enemyHq[0] + shake;
    }
    if (flipAnimRef.current.tens > 0 && tensMeshRef.current) {
      flipAnimRef.current.tens = Math.max(0, flipAnimRef.current.tens - dt * 4.5);
      tensMeshRef.current.rotation.x = baseTiltRad + flipAnimRef.current.tens * Math.PI;
    }
    if (flipAnimRef.current.ones > 0 && onesMeshRef.current) {
      flipAnimRef.current.ones = Math.max(0, flipAnimRef.current.ones - dt * 4.5);
      onesMeshRef.current.rotation.x = baseTiltRad + flipAnimRef.current.ones * Math.PI;
    }
  });

  return (
    <group ref={groupRef} position={ANCHOR_POSITIONS.enemyHq} scale={1.08}>
      {/* Single lightweight invisible box hitbox active ONLY when Boss is targetable */}
      <mesh
        position={[0, 0.22, 0]}
        visible={canTargetBoss}
        raycast={canTargetBoss ? DEFAULT_MESH_RAYCAST : NOOP_RAYCAST}
        onClick={(e) => {
          if (!canTargetBoss) return;
          e.stopPropagation();
          onTargetBoss();
        }}
        onPointerOver={(e) => {
          if (!canTargetBoss) return;
          e.stopPropagation();
          isHoveredRef.current = true;
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          isHoveredRef.current = false;
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[2.36, 0.92, 0.62]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      <primitive object={barScene} />
    </group>
  );
};

useGLTF.preload('./assets/models/crisis_flip_bar.glb');
