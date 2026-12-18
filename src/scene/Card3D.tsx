import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { CardId, LanguageMode, MinionInstance } from '../engine/types';
import { getOrCreateCardTexture } from './CardTextureCache';

let cachedSoftHaloTex: THREE.CanvasTexture | null = null;
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const HAND_EMISSIVE_INTENSITY = 0.3;
const HAND_EMISSIVE_COLOR = '#FFF8EC';

interface SharedCardPlaneResources {
  hitboxGeo: THREE.PlaneGeometry;
  hitboxMat: THREE.MeshBasicMaterial;
  shadowGeo: THREE.PlaneGeometry;
  shadowMat: THREE.MeshBasicMaterial;
  haloGeo: THREE.PlaneGeometry;
}

let sharedCardPlaneResources: SharedCardPlaneResources | null = null;

function getSharedCardPlaneResources(): SharedCardPlaneResources {
  if (sharedCardPlaneResources) return sharedCardPlaneResources;
  sharedCardPlaneResources = {
    hitboxGeo: new THREE.PlaneGeometry(1.24, 1.84),
    // material.visible = false skips WebGL draw calls while preserving Raycaster hits
    hitboxMat: new THREE.MeshBasicMaterial({
      visible: false,
      side: THREE.DoubleSide,
    }),
    shadowGeo: new THREE.PlaneGeometry(1.26, 1.87),
    shadowMat: new THREE.MeshBasicMaterial({
      color: '#090502',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    haloGeo: new THREE.PlaneGeometry(1.44, 2.06),
  };
  return sharedCardPlaneResources;
}

function getSoftRoundedHaloTexture(): THREE.CanvasTexture {
  if (cachedSoftHaloTex) return cachedSoftHaloTex;
  const W = 256;
  const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, W, H);

    const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    const passes = [
      { pad: 8, blur: 24, alpha: 0.24 },
      { pad: 14, blur: 14, alpha: 0.38 },
      { pad: 20, blur: 7, alpha: 0.56 },
    ];
    for (const p of passes) {
      ctx.save();
      ctx.shadowColor = 'rgba(255, 255, 255, 1)';
      ctx.shadowBlur = p.blur;
      ctx.strokeStyle = `rgba(255, 255, 255, ${p.alpha})`;
      ctx.lineWidth = 8;
      drawRoundRect(p.pad, p.pad, W - p.pad * 2, H - p.pad * 2, 20);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    drawRoundRect(24, 24, W - 48, H - 48, 12);
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSoftHaloTex = tex;
  return tex;
}

export interface Card3DProps {
  cardId: CardId;
  lang: LanguageMode;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  hp?: number;
  baseMaxHp?: number;
  minion?: MinionInstance;
  stamped?: boolean;
  isLocked?: boolean;
  costDanger?: boolean;
  highlightMode?: 'none' | 'selected' | 'target_gold' | 'target_red' | 'playable' | 'tutorial';
  /** Optional custom CanvasTexture override (e.g. Subturn 3 Final Reckoning card) */
  textureOverride?: THREE.CanvasTexture | null;
  /** Nonce triggers tactile combat lunge impulse */
  lungeNonce?: number;
  lungeDirZ?: number;
  /** Nonce triggers hit flash & micro-recoil */
  hitNonce?: number;
  /** Nonce triggers ongoing card lift + antique gold / Prussian blue glow pulse */
  pulseNonce?: number;
  /** True for International comparator cards (Prussian steel-blue accent) */
  isIntl?: boolean;
  /** Nonce triggers <=180ms Padlock reject-lock horizontal shudder on locked/unplayable click */
  rejectNonce?: number;
  /** Bright warm local surface lift strictly for bottom hand cards (Req #1) */
  isHandCard?: boolean;
  /** Faster smoothing lambda for snappy hover fan response */
  smoothLambda?: number;
  /** Disable raycasting on the visual card mesh when driven by a stationary external hitbox */
  disableRaycast?: boolean;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
}

/**
 * V3.2 Borderless Physical 3D Card Entity (`card_entity_3d.glb`):
 * - 100% edge-to-edge borderless V3.2 CanvasTexture on `front_face` (flipY = false)
 * - Hides legacy bulky 3D `wax_seal_mesh` so edge-to-edge typography & Art-Deco seals stay razor crisp
 * - Supports tactile combat lunges, hit-flash recoil, ongoing pulse, and zero per-frame allocations!
 */
export const Card3D: React.FC<Card3DProps> = ({
  cardId,
  lang,
  position,
  rotation = [0, 0, 0],
  scale = 1,
  hp,
  baseMaxHp,
  minion,
  stamped = false,
  isLocked = false,
  costDanger = false,
  highlightMode = 'none',
  textureOverride = null,
  lungeNonce = 0,
  lungeDirZ = 1,
  hitNonce = 0,
  pulseNonce = 0,
  isIntl = false,
  rejectNonce = 0,
  isHandCard = false,
  smoothLambda = 12,
  disableRaycast = false,
  onClick,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}) => {
  const gltf = useGLTF('./assets/models/card_entity_3d.glb');
  const cardScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const groupRef = useRef<THREE.Group>(null);
  const frontMeshRef = useRef<THREE.Mesh | null>(null);
  const frontMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const lockOverlayRef = useRef<THREE.Object3D | null>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const sharedPlanes = useMemo(() => getSharedCardPlaneResources(), []);

  const initialPosRef = useRef<[number, number, number]>([position[0], position[1], position[2]]);
  const initialRotRef = useRef<[number, number, number]>([rotation[0], rotation[1], rotation[2]]);
  const initialScaleRef = useRef<number>(scale);

  const currentBasePos = useRef(new THREE.Vector3(...position));
  const currentBaseRot = useRef(new THREE.Euler(...rotation));
  const currentBaseScale = useRef(scale);

  const targetPos = useRef(new THREE.Vector3(...position));
  const targetRot = useRef(new THREE.Euler(...rotation));
  const targetScale = useRef(scale);
  const haloOpacityRef = useRef(0);
  const haloColorObjRef = useRef(new THREE.Color('#D4A84E'));
  const targetHaloColorRef = useRef(new THREE.Color('#D4A84E'));

  const lungeTimer = useRef(0);
  const hitTimer = useRef(0);
  const pulseTimer = useRef(0);
  const rejectTimer = useRef(0);

  targetPos.current.set(...position);
  targetRot.current.set(...rotation);
  targetScale.current = scale;

  const baseTexture = useMemo(
    () =>
      textureOverride ??
      getOrCreateCardTexture({
        cardId,
        lang,
        hp,
        baseMaxHp,
        minion,
        stamped,
        costDanger,
      }),
    [textureOverride, cardId, lang, hp, baseMaxHp, minion, stamped, costDanger],
  );

  const softHaloTex = useMemo(() => getSoftRoundedHaloTexture(), []);

  useEffect(() => {
    if (lungeNonce > 0) lungeTimer.current = 0.34;
  }, [lungeNonce]);

  useEffect(() => {
    if (hitNonce > 0) hitTimer.current = 0.24;
  }, [hitNonce]);

  useEffect(() => {
    if (pulseNonce > 0) pulseTimer.current = 0.36;
  }, [pulseNonce]);

  useEffect(() => {
    if (rejectNonce > 0) rejectTimer.current = 0.175;
  }, [rejectNonce]);

  useEffect(() => {
    let clonedFrontMat: THREE.MeshStandardMaterial | null = null;
    let originalFrontMat: THREE.Material | THREE.Material[] | null = null;
    let frontMesh: THREE.Mesh | null = null;

    cardScene.traverse((obj) => {
      if (obj.name === 'lock_chain_overlay') {
        lockOverlayRef.current = obj;
        obj.visible = isLocked;
        return;
      }
      if (obj.name === 'wax_seal_mesh') {
        // Hide legacy 3D wax blob so V3.2 borderless edge-to-edge card layout stays 100% unobstructed
        obj.visible = false;
        if (obj instanceof THREE.Mesh) {
          obj.raycast = NOOP_RAYCAST;
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
        return;
      }
      if (!(obj instanceof THREE.Mesh)) return;

      // Always disable raycasting on high-poly GLB card meshes (single 2-tri hitbox handles interaction)
      obj.raycast = NOOP_RAYCAST;
      // Only the 20-tri front_face casts tabletop shadow for deployed cards; hidden/internal parts skip shadow pass
      obj.castShadow = obj.name === 'front_face' && !isHandCard;
      obj.receiveShadow = obj.name === 'front_face' || obj.name === 'edge_trim';

      if (obj.name === 'front_face') {
        frontMesh = obj;
        frontMeshRef.current = obj;
        originalFrontMat = obj.material;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.map = baseTexture;
        mat.color.set('#FFFFFF');
        if (isHandCard) {
          mat.emissiveMap = baseTexture;
          mat.emissive.set(HAND_EMISSIVE_COLOR);
          mat.emissiveIntensity = HAND_EMISSIVE_INTENSITY;
          mat.roughness = 0.55;
          mat.metalness = 0.03;
          mat.envMapIntensity = 0.45;
        } else {
          mat.emissiveMap = null;
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
          mat.roughness = 0.48;
          mat.metalness = 0.04;
          mat.envMapIntensity = 0.48;
        }
        mat.needsUpdate = true;
        obj.material = mat;
        clonedFrontMat = mat;
        frontMatRef.current = mat;
      }
    });

    return () => {
      if (frontMesh && originalFrontMat) {
        frontMesh.material = originalFrontMat;
      }
      if (clonedFrontMat) {
        clonedFrontMat.dispose();
      }
      frontMeshRef.current = null;
      frontMatRef.current = null;
      lockOverlayRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardScene]);

  useEffect(() => {
    if (frontMeshRef.current) {
      frontMeshRef.current.castShadow = !isHandCard;
    }
    if (frontMatRef.current) {
      frontMatRef.current.map = baseTexture;
      frontMatRef.current.emissiveMap = isHandCard ? baseTexture : null;
      if (isHandCard) {
        frontMatRef.current.emissive.set(HAND_EMISSIVE_COLOR);
        frontMatRef.current.emissiveIntensity = HAND_EMISSIVE_INTENSITY;
      } else {
        frontMatRef.current.emissive.set('#000000');
        frontMatRef.current.emissiveIntensity = 0;
      }
      frontMatRef.current.needsUpdate = true;
    }
  }, [baseTexture, isHandCard]);

  useEffect(() => {
    if (lockOverlayRef.current) {
      lockOverlayRef.current.visible = isLocked;
    }
  }, [isLocked]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const grp = groupRef.current;
    if (!grp) return;

    if (lungeTimer.current > 0) lungeTimer.current = Math.max(0, lungeTimer.current - dt);
    if (hitTimer.current > 0) hitTimer.current = Math.max(0, hitTimer.current - dt);
    if (pulseTimer.current > 0) pulseTimer.current = Math.max(0, pulseTimer.current - dt);
    if (rejectTimer.current > 0) rejectTimer.current = Math.max(0, rejectTimer.current - dt);

    // Compute dynamic combat offsets without heap allocation
    let addX = 0;
    let addY = 0;
    let addZ = 0;
    let addRotZ = 0;
    let addScale = 1;

    if (lungeTimer.current > 0) {
      const u = 1 - lungeTimer.current / 0.34;
      if (u < 0.38) {
        // Pullback anticipation
        const p = u / 0.38;
        addY += Math.sin(p * Math.PI * 0.5) * 0.3;
        addZ -= lungeDirZ * 0.24 * p;
      } else if (u < 0.65) {
        // High-speed lunge impact
        const p = (u - 0.38) / 0.27;
        addY += 0.26 * (1 - p * 0.5);
        addZ += lungeDirZ * (-0.24 + 0.78 * p);
      } else {
        // Settle back into slot
        const p = (u - 0.65) / 0.35;
        addY += 0.13 * (1 - p);
        addZ += lungeDirZ * 0.54 * (1 - p);
      }
    }

    if (hitTimer.current > 0) {
      const decay = hitTimer.current / 0.24;
      addX += Math.sin(clock.elapsedTime * 72) * 0.11 * decay;
      addY += 0.08 * decay;
    }

    if (pulseTimer.current > 0) {
      const wave = Math.sin((pulseTimer.current / 0.36) * Math.PI);
      addY += wave * 0.22;
      addScale = 1 + wave * 0.09;
    }

    // Padlock reject-lock shudder (<= 180ms crisp metallic damped vibration)
    if (rejectTimer.current > 0) {
      const u = 1 - rejectTimer.current / 0.175;
      const damp = 1 - u;
      const osc = Math.sin(u * Math.PI * 6);
      addX += osc * 0.11 * damp;
      addRotZ += osc * 0.075 * damp;
    }

    // Smoothly glide base transform via exponential decay (1.5-1.8s when smoothLambda ~2.05)
    // and layer crisp combat/padlock impulses directly on top without low-passing short shakes!
    const k = 1 - Math.exp(-smoothLambda * dt);
    currentBasePos.current.lerp(targetPos.current, k);
    currentBaseRot.current.x = THREE.MathUtils.lerp(currentBaseRot.current.x, targetRot.current.x, k);
    currentBaseRot.current.y = THREE.MathUtils.lerp(currentBaseRot.current.y, targetRot.current.y, k);
    currentBaseRot.current.z = THREE.MathUtils.lerp(currentBaseRot.current.z, targetRot.current.z, k);
    currentBaseScale.current = THREE.MathUtils.lerp(currentBaseScale.current, targetScale.current, k);

    grp.position.set(
      currentBasePos.current.x + addX,
      currentBasePos.current.y + addY,
      currentBasePos.current.z + addZ,
    );
    grp.rotation.set(
      currentBaseRot.current.x,
      currentBaseRot.current.y,
      currentBaseRot.current.z + addRotZ,
    );
    grp.scale.setScalar(currentBaseScale.current * addScale);

    // Hit flash / ongoing shimmer / warm balanced self-lit contrast for hand cards
    if (frontMatRef.current) {
      const baseEmissive = isHandCard ? HAND_EMISSIVE_INTENSITY : 0;
      if (hitTimer.current > 0) {
        const f = hitTimer.current / 0.24;
        frontMatRef.current.emissive.set('#D94B3E');
        frontMatRef.current.emissiveIntensity = baseEmissive + f * 0.72;
      } else if (rejectTimer.current > 0) {
        const f = rejectTimer.current / 0.175;
        frontMatRef.current.emissive.set('#B8342A');
        frontMatRef.current.emissiveIntensity = baseEmissive + f * 0.45;
      } else if (pulseTimer.current > 0) {
        const f = Math.sin((pulseTimer.current / 0.36) * Math.PI);
        frontMatRef.current.emissive.set(isIntl ? '#4E86B5' : '#C9A45A');
        frontMatRef.current.emissiveIntensity = baseEmissive + f * 0.42;
      } else if (isHandCard) {
        frontMatRef.current.emissive.set(HAND_EMISSIVE_COLOR);
        frontMatRef.current.emissiveIntensity = baseEmissive;
      } else if (frontMatRef.current.emissiveIntensity > 0.001) {
        frontMatRef.current.emissiveIntensity = 0;
      }
    }

    if (haloRef.current) {
      const showHalo = highlightMode !== 'none' || pulseTimer.current > 0;
      const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4.8);
      let targetHaloOpacity = 0;
      if (showHalo) {
        if (pulseTimer.current > 0) {
          targetHaloOpacity = 0.55;
        } else if (highlightMode === 'playable') {
          targetHaloOpacity = 0.14;
        } else if (highlightMode === 'tutorial') {
          targetHaloOpacity = 0.28 + pulse * 0.26;
        } else if (highlightMode === 'selected') {
          targetHaloOpacity = 0.46 + pulse * 0.16;
        } else {
          targetHaloOpacity = 0.36 + pulse * 0.16;
        }
      }
      const haloK = 1 - Math.exp(-Math.min(smoothLambda * 1.4, 8) * dt);
      haloOpacityRef.current = THREE.MathUtils.lerp(haloOpacityRef.current, targetHaloOpacity, haloK);
      const nextHex =
        pulseTimer.current > 0
          ? '#FFE28A'
          : highlightMode === 'target_red'
            ? '#FF594A'
            : highlightMode === 'selected'
              ? '#FFEAA6'
              : highlightMode === 'tutorial'
                ? '#FFCF63'
                : highlightMode === 'target_gold'
                  ? '#F2C15A'
                  : '#D4A84E';
      targetHaloColorRef.current.set(nextHex);
      haloColorObjRef.current.lerp(targetHaloColorRef.current, haloK);
      const mat = haloRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = haloOpacityRef.current;
      mat.color.copy(haloColorObjRef.current);
      haloRef.current.visible = haloOpacityRef.current > 0.005;
    }
  });

  return (
    <group
      ref={groupRef}
      position={initialPosRef.current}
      rotation={initialRotRef.current}
      scale={initialScaleRef.current}
    >
      <primitive object={cardScene} />

      {/* Single 2-triangle invisible hitbox (0 draw calls, 0 high-poly GLB raycasting!) */}
      {!disableRaycast && (
        <mesh
          position={[0, 0, 0.012]}
          geometry={sharedPlanes.hitboxGeo}
          material={sharedPlanes.hitboxMat}
          onClick={onClick}
          onPointerDown={onPointerDown}
          onPointerOver={onPointerOver}
          onPointerOut={onPointerOut}
        />
      )}

      {/* Grounded contact shadow directly beneath borderless card */}
      <mesh
        position={[0.02, -0.02, -0.024]}
        geometry={sharedPlanes.shadowGeo}
        material={sharedPlanes.shadowMat}
        raycast={NOOP_RAYCAST}
      />

      {/* Soft Feathered Rounded Outer Glow */}
      <mesh
        ref={haloRef}
        position={[0, 0, -0.014]}
        visible={false}
        geometry={sharedPlanes.haloGeo}
        raycast={NOOP_RAYCAST}
      >
        <meshBasicMaterial
          map={softHaloTex}
          color="#D4A84E"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

useGLTF.preload('./assets/models/card_entity_3d.glb');
