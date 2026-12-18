import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { Stats, StatKey } from '../engine/types';
import { createCandleFlameMaterial } from './shaders';
import { createPedestalPanelTexture, drawPedestalPanelCanvas } from './PedestalCanvasTexture';
import { STATUE_LAYOUT } from './spatialAnchors';
import type { StatuePulseTrigger } from '../sequencer/types';

export interface VitalPedestalsProps {
  stats: Stats;
  costPreview: Partial<Stats>;
  dangerStats: StatKey[];
  statuePulse?: StatuePulseTrigger | null;
  projectedTurnEndNetDamage?: Stats;
  /** Fires when user clicks any 3D statue pedestal to inspect in dedicated Statue Close-Up */
  onClickStatue?: (stat: StatKey) => void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;

const INGOT_COUNT = 20;
const SMOKE_COUNT = 14;
const CANDLE_ASH_COUNT = 8;
const PEDESTAL_SCALE = 0.68;

const PEDESTAL_SHADOW_CASTERS = new Set(['pedestal_walnut_core', 'pedestal_mahogany_skirt']);
const CANDLE_SHADOW_CASTERS = new Set(['candlestick_holder', 'candle_wax_mesh']);
const VAULT_SHADOW_CASTERS = new Set(['vault_brass_cage', 'vault_interior_gold_tray']);
const FACTORY_SHADOW_CASTERS = new Set([
  'factory_brick_walls',
  'factory_roofs',
  'factory_stone_plinth',
]);

/**
 * Shared Quantized Industrial Pedestal Base Wrapper (`pedestal_quantized.glb`)
 * Mounted prominently along the Left Desk Wing with impact recoil,
 * self-illuminated 512x160 split-flap CanvasTexture, incoming danger ring, and single box hitbox.
 */
const PedestalBase: React.FC<{
  stat: StatKey;
  value: number;
  cost: number;
  isDanger: boolean;
  incomingDamage: number;
  pulseNonce: number;
  pulseDelta: number;
  position: [number, number, number];
  riserHeight: number;
  rotationY: number;
  onClickStatue?: (stat: StatKey) => void;
  children: React.ReactNode;
}> = ({
  stat,
  value,
  cost,
  isDanger,
  incomingDamage,
  pulseNonce,
  pulseDelta,
  position,
  riserHeight,
  rotationY,
  onClickStatue,
  children,
}) => {
  const gltf = useGLTF('./assets/models/pedestal_quantized.glb');
  const pedestalScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const rootRef = useRef<THREE.Group>(null);
  const impactRingRef = useRef<THREE.Mesh>(null);
  const alarmMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const pulseTimer = useRef(0);
  const lastPulseDelta = useRef(0);

  const panelTexBundle = useMemo(
    () =>
      createPedestalPanelTexture({
        stat,
        value,
        costPreview: cost,
        isDanger,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stat],
  );

  useEffect(() => {
    return () => {
      panelTexBundle.texture.dispose();
    };
  }, [panelTexBundle]);

  useEffect(() => {
    if (pulseNonce > 0) {
      pulseTimer.current = 0.56;
      lastPulseDelta.current = pulseDelta;
    }
  }, [pulseNonce, pulseDelta]);

  useEffect(() => {
    const replacedMats: Array<{
      mesh: THREE.Mesh;
      original: THREE.Material | THREE.Material[];
      cloned: THREE.Material;
    }> = [];

    pedestalScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = PEDESTAL_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow = true;

      if (obj.name === 'panel_screen') {
        const orig = obj.material;
        const mat = (orig as THREE.MeshStandardMaterial).clone();
        mat.map = panelTexBundle.texture;
        mat.color.set('#FFFFFF');
        mat.emissive.set('#FFF2D6');
        mat.emissiveMap = panelTexBundle.texture;
        mat.emissiveIntensity = 0.88;
        mat.needsUpdate = true;
        obj.material = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      } else if (obj.name === 'alarm_bulb') {
        const orig = obj.material;
        const mat = (orig as THREE.MeshStandardMaterial).clone();
        obj.material = mat;
        alarmMatRef.current = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      }
    });

    return () => {
      alarmMatRef.current = null;
      for (const item of replacedMats) {
        item.mesh.material = item.original;
        item.cloned.dispose();
      }
    };
  }, [pedestalScene, panelTexBundle]);

  useEffect(() => {
    drawPedestalPanelCanvas(panelTexBundle.canvas, {
      stat,
      value,
      costPreview: cost,
      isDanger,
    });
    panelTexBundle.texture.needsUpdate = true;
  }, [panelTexBundle, stat, value, cost, isDanger]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;

    if (pulseTimer.current > 0) {
      pulseTimer.current = Math.max(0, pulseTimer.current - dt);
    }

    // Physical pedestal recoil on damage/impact
    if (rootRef.current) {
      if (pulseTimer.current > 0 && lastPulseDelta.current < 0) {
        const u = pulseTimer.current / 0.56;
        const jolt = Math.sin(t * 78) * 0.045 * u * u;
        rootRef.current.position.set(position[0] + jolt, position[1], position[2] + jolt * 0.5);
      } else {
        rootRef.current.position.set(position[0], position[1], position[2]);
      }
    }

    // Impact ring / incoming danger warning ring
    if (impactRingRef.current) {
      const mat = impactRingRef.current.material as THREE.MeshBasicMaterial;
      if (pulseTimer.current > 0) {
        const prog = 1 - pulseTimer.current / 0.56;
        impactRingRef.current.visible = true;
        impactRingRef.current.scale.setScalar(0.85 + prog * 0.85);
        mat.color.set(lastPulseDelta.current < 0 ? '#FF453A' : STATUE_LAYOUT[stat].glowHex);
        mat.opacity = (1 - prog) * 0.85;
      } else if (incomingDamage > 0 || cost > 0) {
        impactRingRef.current.visible = true;
        const p = 0.5 + 0.5 * Math.sin(t * 5.2);
        impactRingRef.current.scale.setScalar(0.98 + p * 0.06);
        mat.color.set('#E63E32');
        mat.opacity = 0.28 + p * 0.28;
      } else {
        impactRingRef.current.visible = false;
      }
    }

    const mat = alarmMatRef.current;
    if (!mat) return;
    const critical = value <= 25 || isDanger;
    if (critical) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 7.2);
      mat.color.set('#FF3B2F');
      mat.emissive.set('#EE1B12');
      mat.emissiveIntensity = 1.0 + pulse * 2.4;
    } else if (cost > 0 || incomingDamage > 0) {
      mat.color.set('#E0583C');
      mat.emissive.set('#B8241A');
      mat.emissiveIntensity = 0.9;
    } else {
      mat.color.set('#7A1A1A');
      mat.emissive.set('#380808');
      mat.emissiveIntensity = 0.18;
    }
  });

  const hitboxHeight = riserHeight + 1.62;

  return (
    <group>
      {/* Single lightweight invisible box hitbox replacing high-poly pedestal + statue raycasting */}
      <mesh
        position={[position[0], hitboxHeight * 0.5, position[2]]}
        rotation={[0, rotationY, 0]}
        visible={Boolean(onClickStatue)}
        raycast={onClickStatue ? DEFAULT_MESH_RAYCAST : NOOP_RAYCAST}
        onClick={(e) => {
          if (!onClickStatue) return;
          e.stopPropagation();
          onClickStatue(stat);
        }}
        onPointerOver={(e) => {
          if (!onClickStatue) return;
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          if (!onClickStatue) return;
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[1.52, hitboxHeight, 1.18]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {/* Low Ornate Mahogany & Patinated-Bronze Architectural Instrument Plinth */}
      {riserHeight > 0.02 && (
        <group position={[position[0], 0, position[2]]} rotation={[0, rotationY, 0]}>
          {/* Molded wide plinth foot */}
          <mesh position={[0, 0.032, 0]} receiveShadow raycast={NOOP_RAYCAST}>
            <boxGeometry args={[1.54, 0.064, 1.18]} />
            <meshStandardMaterial color="#170F0A" roughness={0.8} metalness={0.14} />
          </mesh>
          {/* Patinated bronze base fillet */}
          <mesh position={[0, 0.072, 0]} receiveShadow raycast={NOOP_RAYCAST}>
            <boxGeometry args={[1.48, 0.02, 1.13]} />
            <meshStandardMaterial color="#7C633E" roughness={0.44} metalness={0.76} />
          </mesh>
          {/* Recessed dark walnut body (main plinth silhouette shadow caster) */}
          <mesh position={[0, riserHeight * 0.5, 0]} castShadow receiveShadow raycast={NOOP_RAYCAST}>
            <boxGeometry args={[1.38, Math.max(0.04, riserHeight - 0.04), 1.04]} />
            <meshStandardMaterial color="#231710" roughness={0.76} metalness={0.1} />
          </mesh>
          {/* Four vertical antique-bronze corner pilasters */}
          {[
            [-0.67, -0.5],
            [0.67, -0.5],
            [-0.67, 0.5],
            [0.67, 0.5],
          ].map(([cx, cz], idx) => (
            <mesh key={idx} position={[cx, riserHeight * 0.5, cz]} raycast={NOOP_RAYCAST}>
              <boxGeometry args={[0.072, riserHeight, 0.072]} />
              <meshStandardMaterial color="#8A6E44" roughness={0.4} metalness={0.8} />
            </mesh>
          ))}
          {/* Beveled patinated antique-bronze top cornice crown */}
          <mesh position={[0, riserHeight - 0.022, 0]} receiveShadow raycast={NOOP_RAYCAST}>
            <boxGeometry args={[1.46, 0.044, 1.12]} />
            <meshStandardMaterial color="#8A6F46" roughness={0.4} metalness={0.78} />
          </mesh>
        </group>
      )}

      <group
        ref={rootRef}
        position={position}
        rotation={[0, rotationY, 0]}
        scale={PEDESTAL_SCALE}
      >
        <primitive object={pedestalScene} />
        {/* Mount each vital prop flush on top deck at local [0, 0.72, -0.07] */}
        <group position={[0, 0.72, -0.07]}>{children}</group>

        {/* Subdued Matte Base Causality Impact & Incoming Damage Ring */}
        <mesh
          ref={impactRingRef}
          position={[0, 0.04, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
          raycast={NOOP_RAYCAST}
          renderOrder={4}
        >
          <ringGeometry args={[0.9, 1.03, 32]} />
          <meshBasicMaterial
            color="#8F221C"
            transparent
            opacity={0.48}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </group>
  );
};

/**
 * Vital 01: CT Currency Trust Candle (`vital_ct_candle.glb` + `candleFlameShader`)
 * Features molten wax glow ring + 8 rising ash-smoke particles when damaged.
 */
const CTCandleProp: React.FC<{
  value: number;
  cost: number;
  pulseNonce: number;
  pulseDelta: number;
}> = ({ value, cost, pulseNonce, pulseDelta }) => {
  const gltf = useGLTF('./assets/models/vital_ct_candle.glb');
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const candleBodyRef = useRef<THREE.Object3D | null>(null);
  const flameMeshRef = useRef<THREE.Mesh | null>(null);
  const cutRingRef = useRef<THREE.Object3D | null>(null);
  const meltRingRef = useRef<THREE.Mesh>(null);
  const ashRef = useRef<THREE.InstancedMesh>(null);
  const currentScaleY = useRef(Math.max(0.08, value / 100));
  const meltTimer = useRef(0);
  const lastDelta = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const flameMat = useMemo(
    () => createCandleFlameMaterial({ health: Math.max(0.05, value / 100) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const ashSeeds = useMemo(
    () =>
      Array.from({ length: CANDLE_ASH_COUNT }, (_, i) => ({
        ang: (i / CANDLE_ASH_COUNT) * Math.PI * 2,
        rad: 0.06 + (i % 3) * 0.04,
        spd: 0.65 + (i % 4) * 0.16,
      })),
    [],
  );

  useEffect(() => {
    return () => flameMat.dispose();
  }, [flameMat]);

  useEffect(() => {
    if (pulseNonce > 0) {
      meltTimer.current = 0.65;
      lastDelta.current = pulseDelta;
    }
  }, [pulseNonce, pulseDelta]);

  useEffect(() => {
    scene.traverse((obj) => {
      if (obj.name === 'candle_body') candleBodyRef.current = obj;
      if (obj.name === 'cut_preview_ring') {
        cutRingRef.current = obj;
        obj.visible = false;
      }
      if (obj instanceof THREE.Mesh) {
        obj.raycast = NOOP_RAYCAST;
        if (obj.name === 'candle_flame') {
          obj.material = flameMat;
          obj.castShadow = false;
          obj.receiveShadow = false;
          flameMeshRef.current = obj;
        } else {
          obj.castShadow = CANDLE_SHADOW_CASTERS.has(obj.name);
          obj.receiveShadow = true;
        }
      }
    });
  }, [scene, flameMat]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;

    if (meltTimer.current > 0) meltTimer.current = Math.max(0, meltTimer.current - dt);

    const targetScale = THREE.MathUtils.clamp(value / 100, 0.08, 1.0);
    currentScaleY.current = THREE.MathUtils.lerp(
      currentScaleY.current,
      targetScale,
      1 - Math.exp(-8 * dt),
    );

    if (candleBodyRef.current) {
      candleBodyRef.current.scale.y = currentScaleY.current;
    }

    const flameY = 0.34 + 1.12 * currentScaleY.current + 0.025;
    if (flameMeshRef.current) {
      flameMeshRef.current.position.y = flameY;
      flameMeshRef.current.visible = value > 0;
      const surge =
        meltTimer.current > 0
          ? lastDelta.current > 0
            ? 1 + Math.sin((meltTimer.current / 0.65) * Math.PI) * 0.45
            : 1 - Math.sin((meltTimer.current / 0.65) * Math.PI) * 0.35
          : 1;
      flameMeshRef.current.scale.set(1, Math.max(0.4, surge), 1);
    }

    flameMat.uniforms.uTime.value = t;
    flameMat.uniforms.uHealth.value = THREE.MathUtils.clamp(value / 100, 0.04, 1.0);

    // Molten wax ring glow & dark extinguished ash smoke on CT damage
    if (meltRingRef.current) {
      const showMelt = meltTimer.current > 0 && lastDelta.current < 0;
      meltRingRef.current.visible = showMelt;
      if (showMelt) {
        const u = meltTimer.current / 0.65;
        meltRingRef.current.position.y = flameY - 0.04;
        meltRingRef.current.scale.setScalar(1.0 + (1 - u) * 0.45);
        (meltRingRef.current.material as THREE.MeshBasicMaterial).opacity = u * 0.85;
      }
    }

    if (ashRef.current) {
      const showAsh = (meltTimer.current > 0 && lastDelta.current < 0) || value <= 0;
      ashRef.current.visible = showAsh;
      if (showAsh) {
        const prog = value <= 0 ? (t * 0.6) % 1 : 1 - meltTimer.current / 0.65;
        for (let i = 0; i < CANDLE_ASH_COUNT; i++) {
          const s = ashSeeds[i];
          const p = (prog + i * 0.08) % 1;
          dummy.position.set(
            Math.cos(s.ang + t * 1.4) * (s.rad + p * 0.16),
            flameY + p * 0.85 * s.spd,
            Math.sin(s.ang + t * 1.4) * (s.rad + p * 0.16),
          );
          dummy.scale.setScalar(Math.max(0.001, Math.sin(p * Math.PI) * 0.075));
          dummy.updateMatrix();
          ashRef.current.setMatrixAt(i, dummy.matrix);
        }
        ashRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (cutRingRef.current) {
      const showRing = cost > 0;
      cutRingRef.current.visible = showRing;
      if (showRing) {
        const afterRatio = THREE.MathUtils.clamp((value - cost) / 100, 0.08, 1.0);
        cutRingRef.current.position.y = 0.34 + 1.12 * afterRatio;
        const pulse = 1.0 + Math.sin(t * 8.5) * 0.08;
        cutRingRef.current.scale.set(pulse, 1, pulse);
        cutRingRef.current.rotation.y = t * 1.4;
      }
    }
  });

  return (
    <group scale={0.94}>
      <primitive object={scene} />
      <mesh ref={meltRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false} raycast={NOOP_RAYCAST}>
        <ringGeometry args={[0.16, 0.28, 24]} />
        <meshBasicMaterial
          color="#FF6B38"
          transparent
          opacity={0.75}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <instancedMesh
        ref={ashRef}
        args={[undefined, undefined, CANDLE_ASH_COUNT]}
        visible={false}
        raycast={NOOP_RAYCAST}
      >
        <sphereGeometry args={[1, 6, 5]} />
        <meshStandardMaterial color="#3A3532" transparent opacity={0.55} roughness={1} depthWrite={false} />
      </instancedMesh>
    </group>
  );
};

/**
 * Vital 02: FS Financial Stability Reserve Vault (`vital_fs_vaultbox.glb` + 20 InstancedMesh bars)
 * Self-illuminated warm bullion & vault interior + dirty-flagged GPU buffer uploads.
 */
const FSVaultProp: React.FC<{ value: number; cost: number }> = ({ value, cost }) => {
  const gltf = useGLTF('./assets/models/vital_fs_vaultbox.glb');
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorGold = useMemo(() => new THREE.Color('#E3B346'), []);
  const colorSilver = useMemo(() => new THREE.Color('#D3DBE2'), []);
  const colorCostRed = useMemo(() => new THREE.Color('#F03728'), []);

  // Per-bar falling / drop-in physical animation timers + dirty upload flag
  const prevActiveBarsRef = useRef(Math.ceil((THREE.MathUtils.clamp(value, 0, 100) / 100) * INGOT_COUNT));
  const barDropTimersRef = useRef<Float32Array>(new Float32Array(INGOT_COUNT));
  const barFallTimersRef = useRef<Float32Array>(new Float32Array(INGOT_COUNT));
  const dirtyRef = useRef(true);

  const { ingotGeom, ingotMat } = useMemo(() => {
    let foundGeom: THREE.BufferGeometry | null = null;
    let foundMat: THREE.MeshStandardMaterial | null = null;
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name === 'ingot_prototype') {
        foundGeom = obj.geometry.clone();
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          const cloned = obj.material.clone();
          cloned.color.set('#FFFFFF');
          cloned.roughness = Math.min(cloned.roughness, 0.3);
          cloned.metalness = Math.max(cloned.metalness, 0.85);
          cloned.emissive.set('#B87E1E');
          cloned.emissiveIntensity = 0.42;
          foundMat = cloned;
        }
        obj.visible = false;
      }
    });
    return {
      ingotGeom: foundGeom ?? new THREE.BoxGeometry(0.17, 0.14, 0.25),
      ingotMat:
        foundMat ??
        new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          roughness: 0.26,
          metalness: 0.86,
          emissive: new THREE.Color('#B87E1E'),
          emissiveIntensity: 0.42,
        }),
    };
  }, [scene]);

  // Configure raycast, shadows, and warm vault interior/frame self-illumination with proper cleanup
  useEffect(() => {
    const replacedMats: Array<{
      mesh: THREE.Mesh;
      original: THREE.Material | THREE.Material[];
      cloned: THREE.Material;
    }> = [];

    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = VAULT_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow = obj.name !== 'glass_case';

      if (
        (obj.name === 'vault_interior_gold_tray' ||
          obj.name === 'vault_brass_cage' ||
          obj.name === 'hazard_backplate') &&
        obj.material instanceof THREE.MeshStandardMaterial
      ) {
        const orig = obj.material;
        const mat = orig.clone();
        mat.emissive.set('#6E4F1E');
        mat.emissiveIntensity = obj.name === 'vault_interior_gold_tray' ? 0.28 : 0.22;
        mat.needsUpdate = true;
        obj.material = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      }
    });

    return () => {
      for (const item of replacedMats) {
        item.mesh.material = item.original;
        item.cloned.dispose();
      }
    };
  }, [scene]);

  useEffect(() => {
    return () => {
      ingotGeom.dispose();
      ingotMat.dispose();
    };
  }, [ingotGeom, ingotMat]);

  const barSlots = useMemo(() => {
    const slots: Array<{ x: number; y: number; z: number; isGold: boolean }> = [];
    for (let tier = 0; tier < 4; tier++) {
      for (let col = 0; col < 5; col++) {
        const x = -0.37 + col * 0.185;
        const y = tier * 0.142;
        const z = 0.02 + (tier % 2 === 0 ? 0.015 : -0.015);
        slots.push({ x, y, z, isGold: (tier + col) % 2 === 0 });
      }
    }
    return slots;
  }, []);

  useEffect(() => {
    const nextBars = Math.ceil((THREE.MathUtils.clamp(value, 0, 100) / 100) * INGOT_COUNT);
    const prevBars = prevActiveBarsRef.current;
    if (nextBars < prevBars) {
      for (let i = nextBars; i < prevBars; i++) {
        barFallTimersRef.current[i] = 0.46 + (i - nextBars) * 0.04;
      }
    } else if (nextBars > prevBars) {
      for (let i = prevBars; i < nextBars; i++) {
        barDropTimersRef.current[i] = 0.34 + (i - prevBars) * 0.045;
      }
    }
    prevActiveBarsRef.current = nextBars;
    dirtyRef.current = true;
  }, [value]);

  useEffect(() => {
    dirtyRef.current = true;
  }, [cost]);

  useFrame(({ clock }, rawDelta) => {
    if (!instRef.current) return;

    let hasActiveTimer = false;
    for (let i = 0; i < INGOT_COUNT; i++) {
      if (barFallTimersRef.current[i] > 0 || barDropTimersRef.current[i] > 0) {
        hasActiveTimer = true;
        break;
      }
    }
    if (!dirtyRef.current && cost === 0 && !hasActiveTimer) {
      return;
    }

    const dt = Math.min(rawDelta, 0.05);
    const activeBars = Math.ceil((THREE.MathUtils.clamp(value, 0, 100) / 100) * INGOT_COUNT);
    const afterBars = Math.ceil((THREE.MathUtils.clamp(value - cost, 0, 100) / 100) * INGOT_COUNT);
    const pulse = cost > 0 ? 0.5 + 0.5 * Math.sin(clock.elapsedTime * 8.0) : 0;

    for (let i = 0; i < INGOT_COUNT; i++) {
      const slot = barSlots[i];
      if (barFallTimersRef.current[i] > 0) {
        barFallTimersRef.current[i] = Math.max(0, barFallTimersRef.current[i] - dt);
      }
      if (barDropTimersRef.current[i] > 0) {
        barDropTimersRef.current[i] = Math.max(0, barDropTimersRef.current[i] - dt);
      }

      if (i < activeBars) {
        const dropT = barDropTimersRef.current[i];
        const dropY = dropT > 0 ? Math.min(0.65, dropT * 2.1) : 0;
        const isSacrificed = cost > 0 && i >= afterBars;
        const bob = isSacrificed ? 0.025 + pulse * 0.035 : 0;
        dummy.position.set(slot.x, slot.y + bob + dropY, slot.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.96, 0.94, 1.9);
        dummy.updateMatrix();
        instRef.current.setMatrixAt(i, dummy.matrix);
        instRef.current.setColorAt(
          i,
          isSacrificed ? colorCostRed : slot.isGold ? colorGold : colorSilver,
        );
      } else if (barFallTimersRef.current[i] > 0) {
        const rem = barFallTimersRef.current[i];
        const prog = Math.min(1, 1 - rem / 0.46);
        const fallY = slot.y + 0.14 * prog - 1.45 * prog * prog;
        const fwdZ = slot.z + prog * 0.68;
        const sc = Math.max(0.01, 1 - Math.max(0, prog - 0.65) / 0.35);
        dummy.position.set(slot.x + (i % 2 === 0 ? 0.08 : -0.08) * prog, fallY, fwdZ);
        dummy.rotation.set(prog * 3.2, prog * 1.4, prog * 2.1);
        dummy.scale.set(0.96 * sc, 0.94 * sc, 1.9 * sc);
        dummy.updateMatrix();
        instRef.current.setMatrixAt(i, dummy.matrix);
        instRef.current.setColorAt(i, prog < 0.25 ? colorCostRed : slot.isGold ? colorGold : colorSilver);
      } else {
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        instRef.current.setMatrixAt(i, dummy.matrix);
      }
    }

    instRef.current.instanceMatrix.needsUpdate = true;
    if (instRef.current.instanceColor) {
      instRef.current.instanceColor.needsUpdate = true;
    }
    dirtyRef.current = false;
  });

  return (
    <group scale={1.0}>
      <primitive object={scene} />
      <group position={[0, 0.088, 0.02]}>
        <instancedMesh
          ref={instRef}
          args={[ingotGeom, ingotMat, INGOT_COUNT]}
          raycast={NOOP_RAYCAST}
          frustumCulled={false}
        />
      </group>
    </group>
  );
};

/**
 * Vital 03: RO Real Output Brick Factory (`vital_ro_factory.glb` + 12 crisp glowing windows + warm furnace glow)
 */
const ROFactoryProp: React.FC<{
  value: number;
  cost: number;
  pulseNonce: number;
  pulseDelta: number;
}> = ({ value, cost, pulseNonce, pulseDelta }) => {
  const gltf = useGLTF('./assets/models/vital_ro_factory.glb');
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const windowMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const furnaceMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const smokeRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const flickerTimer = useRef(0);
  const lastDelta = useRef(0);

  useEffect(() => {
    if (pulseNonce > 0) {
      flickerTimer.current = 0.55;
      lastDelta.current = pulseDelta;
    }
  }, [pulseNonce, pulseDelta]);

  useEffect(() => {
    const wins: Array<{ idx: number; mat: THREE.MeshStandardMaterial }> = [];
    const replacedMats: Array<{
      mesh: THREE.Mesh;
      original: THREE.Material | THREE.Material[];
      cloned: THREE.Material;
    }> = [];

    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = FACTORY_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow = true;

      if (obj.name.startsWith('window_group_')) {
        const idx = parseInt(obj.name.replace('window_group_', ''), 10) || 0;
        const orig = obj.material;
        const mat = (orig as THREE.MeshStandardMaterial).clone();
        obj.material = mat;
        wins.push({ idx, mat });
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      } else if (obj.name === 'factory_skylight_glass' && obj.material instanceof THREE.MeshStandardMaterial) {
        const orig = obj.material;
        const mat = orig.clone();
        mat.emissive.set('#E07A28');
        mat.emissiveIntensity = 0.62;
        mat.needsUpdate = true;
        obj.material = mat;
        furnaceMatRef.current = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      } else if (obj.name === 'factory_brick_walls' && obj.material instanceof THREE.MeshStandardMaterial) {
        const orig = obj.material;
        const mat = orig.clone();
        mat.emissive.set('#4A2310');
        mat.emissiveIntensity = 0.14;
        mat.needsUpdate = true;
        obj.material = mat;
        replacedMats.push({ mesh: obj, original: orig, cloned: mat });
      }
    });

    wins.sort((a, b) => a.idx - b.idx);
    windowMatsRef.current = wins.map((w) => w.mat);

    return () => {
      windowMatsRef.current = [];
      furnaceMatRef.current = null;
      for (const item of replacedMats) {
        item.mesh.material = item.original;
        item.cloned.dispose();
      }
    };
  }, [scene]);

  const smokeSeeds = useMemo(() => {
    return Array.from({ length: SMOKE_COUNT }, (_, i) => ({
      stackX: i % 2 === 0 ? -0.37 : -0.17,
      stackZ: -0.24,
      phase: (i / SMOKE_COUNT) * 2.2,
      driftX: 0.14 + (i % 3) * 0.05,
      driftZ: -0.06 + (i % 4) * 0.03,
    }));
  }, []);

  const smokeGeom = useMemo(() => new THREE.SphereGeometry(0.085, 8, 6), []);
  const smokeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#CFC7BA',
        transparent: true,
        opacity: 0.44,
        roughness: 1,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      smokeGeom.dispose();
      smokeMat.dispose();
    };
  }, [smokeGeom, smokeMat]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    if (flickerTimer.current > 0) flickerTimer.current = Math.max(0, flickerTimer.current - dt);

    const ratio = THREE.MathUtils.clamp(value / 100, 0, 1);
    const litCount = Math.round(ratio * 12);
    const afterLit = Math.round(THREE.MathUtils.clamp((value - cost) / 100, 0, 1) * 12);
    const pulse = 0.5 + 0.5 * Math.sin(t * 7.8);
    const powerDownFlash = flickerTimer.current > 0 && lastDelta.current < 0;

    if (furnaceMatRef.current) {
      furnaceMatRef.current.emissiveIntensity =
        0.12 + ratio * 0.58 + Math.sin(t * 3.8) * 0.06 * ratio;
    }

    windowMatsRef.current.forEach((mat, i) => {
      const isLit = i < litCount;
      const isSacrificed = cost > 0 && isLit && i >= afterLit;
      const isSparkingOff =
        powerDownFlash && i >= litCount && i < Math.min(12, litCount + 3);

      if (isSparkingOff) {
        const spark = Math.sin(t * 48 + i * 2.3) > 0;
        mat.color.set(spark ? '#FF5E42' : '#261C1B');
        mat.emissive.set(spark ? '#E02818' : '#000000');
        mat.emissiveIntensity = spark ? 2.2 : 0.02;
      } else if (isSacrificed) {
        mat.color.set('#FF453A');
        mat.emissive.set('#E0241A');
        mat.emissiveIntensity = 1.1 + pulse * 1.4;
      } else if (value <= 25 && i < Math.max(2, litCount)) {
        mat.color.set('#FF4A3D');
        mat.emissive.set('#D91E14');
        mat.emissiveIntensity = 0.9 + pulse * 1.4;
      } else if (isLit) {
        mat.color.set('#F9D67A');
        mat.emissive.set('#F0A632');
        mat.emissiveIntensity = 1.45;
      } else {
        mat.color.set('#2A2827');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0.02;
      }
    });

    if (smokeRef.current) {
      smokeMat.color.set(powerDownFlash || value <= 25 ? '#6B645E' : '#D4CCBF');
      smokeMat.opacity = 0.08 + ratio * 0.44;
      for (let i = 0; i < SMOKE_COUNT; i++) {
        const s = smokeSeeds[i];
        const cycle = ((t * (0.35 + ratio * 0.45) + s.phase) % 2.2) / 2.2;
        const sc =
          ratio < 0.08
            ? 0.001
            : Math.sin(cycle * Math.PI) * (0.55 + cycle * 1.15) * (0.45 + ratio * 0.65);
        dummy.position.set(
          s.stackX + cycle * s.driftX + Math.sin(t * 1.5 + i) * 0.03,
          1.68 + cycle * (0.55 + ratio * 0.45),
          s.stackZ + cycle * s.driftZ,
        );
        dummy.scale.setScalar(Math.max(0.001, sc));
        dummy.updateMatrix();
        smokeRef.current.setMatrixAt(i, dummy.matrix);
      }
      smokeRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group scale={1.02}>
      <primitive object={scene} />
      <instancedMesh
        ref={smokeRef}
        args={[smokeGeom, smokeMat, SMOKE_COUNT]}
        raycast={NOOP_RAYCAST}
        frustumCulled={false}
      />
    </group>
  );
};

/**
 * V3 Left Desk Wing — 3 Prominently Scaled Status Statues (`CT`, `FS`, `RO`):
 * 100% unobstructed by bottom hand cards in BOTH Overview & Tabletop views,
 * with crisp self-illumination for dark-room readability and lightweight box hitboxes.
 */
export const VitalPedestals: React.FC<VitalPedestalsProps> = ({
  stats,
  costPreview,
  dangerStats,
  statuePulse = null,
  projectedTurnEndNetDamage,
  onClickStatue,
}) => {
  const ctPulseNonce = statuePulse?.stat === 'CT' ? statuePulse.nonce : 0;
  const fsPulseNonce = statuePulse?.stat === 'FS' ? statuePulse.nonce : 0;
  const roPulseNonce = statuePulse?.stat === 'RO' ? statuePulse.nonce : 0;

  return (
    <group>
      <PedestalBase
        stat="CT"
        value={stats.CT}
        cost={costPreview.CT ?? 0}
        isDanger={dangerStats.includes('CT')}
        incomingDamage={projectedTurnEndNetDamage?.CT ?? 0}
        pulseNonce={ctPulseNonce}
        pulseDelta={statuePulse?.stat === 'CT' ? statuePulse.delta : 0}
        position={STATUE_LAYOUT.CT.basePos}
        riserHeight={STATUE_LAYOUT.CT.riserHeight}
        rotationY={STATUE_LAYOUT.CT.rotY}
        onClickStatue={onClickStatue}
      >
        <CTCandleProp
          value={stats.CT}
          cost={costPreview.CT ?? 0}
          pulseNonce={ctPulseNonce}
          pulseDelta={statuePulse?.stat === 'CT' ? statuePulse.delta : 0}
        />
      </PedestalBase>

      <PedestalBase
        stat="FS"
        value={stats.FS}
        cost={costPreview.FS ?? 0}
        isDanger={dangerStats.includes('FS')}
        incomingDamage={projectedTurnEndNetDamage?.FS ?? 0}
        pulseNonce={fsPulseNonce}
        pulseDelta={statuePulse?.stat === 'FS' ? statuePulse.delta : 0}
        position={STATUE_LAYOUT.FS.basePos}
        riserHeight={STATUE_LAYOUT.FS.riserHeight}
        rotationY={STATUE_LAYOUT.FS.rotY}
        onClickStatue={onClickStatue}
      >
        <FSVaultProp value={stats.FS} cost={costPreview.FS ?? 0} />
      </PedestalBase>

      <PedestalBase
        stat="RO"
        value={stats.RO}
        cost={costPreview.RO ?? 0}
        isDanger={dangerStats.includes('RO')}
        incomingDamage={projectedTurnEndNetDamage?.RO ?? 0}
        pulseNonce={roPulseNonce}
        pulseDelta={statuePulse?.stat === 'RO' ? statuePulse.delta : 0}
        position={STATUE_LAYOUT.RO.basePos}
        riserHeight={STATUE_LAYOUT.RO.riserHeight}
        rotationY={STATUE_LAYOUT.RO.rotY}
        onClickStatue={onClickStatue}
      >
        <ROFactoryProp
          value={stats.RO}
          cost={costPreview.RO ?? 0}
          pulseNonce={roPulseNonce}
          pulseDelta={statuePulse?.stat === 'RO' ? statuePulse.delta : 0}
        />
      </PedestalBase>
    </group>
  );
};

useGLTF.preload('./assets/models/pedestal_quantized.glb');
useGLTF.preload('./assets/models/vital_ct_candle.glb');
useGLTF.preload('./assets/models/vital_fs_vaultbox.glb');
useGLTF.preload('./assets/models/vital_ro_factory.glb');
