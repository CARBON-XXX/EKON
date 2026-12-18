import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ThreeEvent, useFrame, useLoader } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Stats } from '../engine/types';
import { ANCHOR_POSITIONS, STATUE_LAYOUT, type ManualCameraView } from './spatialAnchors';
import type { PlayerHqHitTrigger } from '../sequencer/types';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;

/**
 * Strips costly clearcoat pass on MeshPhysicalMaterial if present, cloning only when needed.
 */
function stripClearcoatMaterial(
  mesh: THREE.Mesh,
  assignMeshMaterial: (m: THREE.Mesh, nextMat: THREE.Material) => void,
): void {
  if (mesh.material instanceof THREE.MeshPhysicalMaterial && mesh.material.clearcoat > 0) {
    const cloned = mesh.material.clone();
    cloned.clearcoat = 0;
    cloned.clearcoatRoughness = 1;
    cloned.needsUpdate = true;
    assignMeshMaterial(mesh, cloned);
  }
}

export interface DeskEnvironmentProps {
  minionPlaysLeft: number;
  policyPlaysLeft: number;
  cameraMode?: ManualCameraView;
  canToggleCamera?: boolean;
  onToggleCameraMode?: () => void;
  playerHqHit?: PlayerHqHitTrigger | null;
  projectedTurnEndNetDamage?: Stats;
}

/**
 * Loads `player_hq_crest.glb` seated flush at [-0.10, 0.00, 2.85] behind `quota_lamp_console`.
 * Animates `hq_crest_root` recoil, `hq_emblem_core` glow, and `hq_hit_ring` crimson impact shockwave!
 */
const PlayerHQCrest3D: React.FC<{
  hitTrigger?: PlayerHqHitTrigger | null;
  totalIncomingDanger: number;
}> = ({ hitTrigger, totalIncomingDanger }) => {
  const gltf = useGLTF('./assets/models/player_hq_crest.glb');
  const crestScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const crestGroupRef = useRef<THREE.Group>(null);
  const hitRingObjRef = useRef<THREE.Object3D | null>(null);
  const hitRingMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const emblemMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const shockwaveRingRef = useRef<THREE.Mesh>(null);
  const hitTimer = useRef(0);

  useEffect(() => {
    const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const createdMaterials: THREE.Material[] = [];

    const assignMeshMaterial = (mesh: THREE.Mesh, nextMat: THREE.Material) => {
      if (!originalMaterials.has(mesh)) {
        originalMaterials.set(mesh, mesh.material);
      }
      createdMaterials.push(nextMat);
      mesh.material = nextMat;
    };

    crestScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      // Only main plinth casts dynamic shadow; relief details use grounded contact shadow decal
      obj.castShadow = obj.name === 'hq_plinth_iron';
      obj.receiveShadow = true;

      if (obj.name === 'hq_hit_ring') {
        hitRingObjRef.current = obj;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.emissive = new THREE.Color('#FF453A');
        mat.emissiveIntensity = 0.08;
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
        hitRingMatRef.current = mat;
      } else if (obj.name === 'hq_emblem_core') {
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
        emblemMatRef.current = mat;
      } else {
        stripClearcoatMaterial(obj, assignMeshMaterial);
      }
    });

    return () => {
      hitRingObjRef.current = null;
      hitRingMatRef.current = null;
      emblemMatRef.current = null;
      originalMaterials.forEach((origMat, mesh) => {
        mesh.material = origMat;
      });
      createdMaterials.forEach((mat) => mat.dispose());
    };
  }, [crestScene]);

  useEffect(() => {
    if (hitTrigger && hitTrigger.nonce > 0) {
      hitTimer.current = 0.48;
    }
  }, [hitTrigger]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    if (hitTimer.current > 0) {
      hitTimer.current = Math.max(0, hitTimer.current - dt);
    }

    const hitWave = hitTimer.current > 0 ? Math.sin((hitTimer.current / 0.48) * Math.PI) : 0;
    const hitProg = hitTimer.current > 0 ? 1 - hitTimer.current / 0.48 : 0;

    if (crestGroupRef.current) {
      crestGroupRef.current.position.y = ANCHOR_POSITIONS.playerHq[1] - hitWave * 0.032;
      crestGroupRef.current.position.x =
        ANCHOR_POSITIONS.playerHq[0] + Math.sin(t * 78) * hitWave * 0.045;
    }

    if (hitRingMatRef.current) {
      const dangerPulse = totalIncomingDanger > 0 ? 0.4 + 0.35 * Math.sin(t * 4.5) : 0.06;
      hitRingMatRef.current.emissive.set(hitWave > 0.05 ? '#FF3B2F' : '#D9533F');
      hitRingMatRef.current.emissiveIntensity =
        hitWave > 0.05 ? 2.0 + hitWave * 3.8 : dangerPulse;
    }
    if (hitRingObjRef.current) {
      const sc = hitWave > 0.05 ? 1.0 + hitWave * 0.14 : 1.0;
      hitRingObjRef.current.scale.set(sc, 1.0, sc);
    }
    if (emblemMatRef.current) {
      emblemMatRef.current.emissive.set(hitWave > 0.05 ? '#FF5E4A' : '#E5B454');
      emblemMatRef.current.emissiveIntensity =
        hitWave > 0.05 ? 2.2 : 0.35 + Math.sin(t * 2.2) * 0.1;
    }

    if (shockwaveRingRef.current) {
      const mat = shockwaveRingRef.current.material as THREE.MeshBasicMaterial;
      if (hitTimer.current > 0) {
        shockwaveRingRef.current.visible = true;
        shockwaveRingRef.current.scale.setScalar(0.65 + hitProg * 1.55);
        mat.color.set('#FF4A3D');
        mat.opacity = (1 - hitProg) * 0.92;
      } else if (totalIncomingDanger > 0) {
        shockwaveRingRef.current.visible = true;
        const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
        shockwaveRingRef.current.scale.setScalar(0.95 + pulse * 0.08);
        mat.color.set('#D9382C');
        mat.opacity = 0.24 + pulse * 0.22;
      } else {
        shockwaveRingRef.current.visible = false;
      }
    }
  });

  return (
    <group ref={crestGroupRef} position={ANCHOR_POSITIONS.playerHq}>
      <primitive object={crestScene} />

      {/* Matte Expanding Crimson Ink Impact & Incoming Danger Ring centered on hq_hit_ring */}
      <mesh
        ref={shockwaveRingRef}
        position={[0, 0.16, -0.04]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        renderOrder={5}
        raycast={NOOP_RAYCAST}
      >
        <ringGeometry args={[0.42, 0.56, 36]} />
        <meshBasicMaterial
          color="#7D1B18"
          transparent
          opacity={0.7}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

/**
 * Ceremonial Left-Wing Central Bank Desk Decor (`X ∈ [-6.63, -3.89]`, `Z ∈ [-3.16, +3.60]`):
 * - Flush dark hunter-emerald leather runner mat with double-line antique-brass perimeter rails,
 *   corner filigree brackets, and diagonal brass guide inlay uniting CT / FS / RO pedestals & Trinity Plaque
 * - Back-left archival cluster (clear behind CT & FS): leather-bound Central Bank ledgers with gold
 *   spine bands, rolled parchment map scroll with crimson silk ribbon & wax seal, antique brass-capped glass ink bottle
 * - Low-profile foreground & outer-left desk instruments (clear of RO, Trinity & Argentina map):
 *   antique brass magnifying glass & sovereign medallions, carved walnut pen tray with fountain pen,
 *   and brass wax-seal stamp rest with crimson wax stick
 * - Strictly low-profile and non-raycasting so every statue face, numeric gauge, and Trinity click stays 100% clear!
 */
type DecorMatKey =
  | 'runnerEmerald'
  | 'runnerBorder'
  | 'antiqueBrass'
  | 'agedBronze'
  | 'goldLeaf'
  | 'darkWalnut'
  | 'ebony'
  | 'leatherOxblood'
  | 'leatherEmerald'
  | 'leatherEspresso'
  | 'parchment'
  | 'crimsonWax'
  | 'smokedGlass'
  | 'lensGlass';

interface ContactShadowSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
  sx: number;
  sz: number;
}

function localToWorldXZ(
  gx: number,
  gz: number,
  rotY: number,
  lx: number,
  lz: number,
): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [gx + lx * c + lz * s, gz - lx * s + lz * c];
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;
    const half = size * 0.5;
    for (let py = 0; py < size; py++) {
      const ny = (py + 0.5) / half - 1;
      for (let px = 0; px < size; px++) {
        const nx = (px + 0.5) / half - 1;
        // Soft superellipse (p=2.3): circular on 1:1 props, softly rounded-rect on books/trays
        const d = Math.pow(
          Math.pow(Math.abs(nx), 2.3) + Math.pow(Math.abs(ny), 2.3),
          1 / 2.3,
        );
        const idx = (py * size + px) * 4;
        if (d < 1.0) {
          const edgeT = Math.min(1, Math.max(0, (1.0 - d) / 0.44));
          const smoothEdge = edgeT * edgeT * (3 - 2 * edgeT);
          const core = Math.exp(-2.5 * d * d);
          const alpha = Math.min(1, core * smoothEdge * 0.92);
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = Math.round(alpha * 255);
        } else {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = 0;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single-draw-call InstancedMesh of soft feathered grounded contact shadow decals (`阴影底片`)
 * beneath every left-wing archival prop cluster, back-right banker lamp base, player HQ crest,
 * quota console, and static right-wing desktop props.
 */
const DeskContactShadowDecals: React.FC = () => {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const specs = useMemo<ContactShadowSpec[]>(() => {
    const leftY = 0.0131; // Flush atop left-wing emerald runner mat (top y = 0.0125)
    const deskY = 0.0114; // Flush atop walnut tabletop (top y = 0.0105)

    // 3A Magnifying glass & 2 medallions sub-positions (group at [-4.36, 1.46], rotY = -0.22)
    const [magLensX, magLensZ] = localToWorldXZ(-4.36, 1.46, -0.22, -0.08, 0);
    const [magHandleX, magHandleZ] = localToWorldXZ(-4.36, 1.46, -0.22, 0.21, 0);
    const [med1X, med1Z] = localToWorldXZ(-4.36, 1.46, -0.22, -0.22, 0.12);
    const [med2X, med2Z] = localToWorldXZ(-4.36, 1.46, -0.22, -0.14, 0.16);

    // 3C Wax-seal stick sub-position (group at [-6.12, 2.76], rotY = 0.22)
    const [waxStickX, waxStickZ] = localToWorldXZ(-6.12, 2.76, 0.22, 0.145, 0.05);

    return [
      // 2A. Stacked ledgers at [-6.12, -2.42]
      { x: -6.16, y: leftY, z: -2.45, rotY: 0.24, sx: 1.22, sz: 0.96 },
      // 2B. Rolled map scroll at [-5.18, -3.06]
      { x: -5.2, y: leftY, z: -3.08, rotY: 0.12, sx: 0.96, sz: 0.28 },
      // 2C. Octagonal glass ink bottle at [-6.48, -1.62]
      { x: -6.51, y: leftY, z: -1.64, rotY: 0, sx: 0.46, sz: 0.46 },
      // 3A. Magnifying glass lens, handle & 2 sovereign medallions at [-4.36, 1.46]
      { x: magLensX - 0.01, y: leftY, z: magLensZ + 0.01, rotY: -0.22, sx: 0.44, sz: 0.44 },
      { x: magHandleX - 0.01, y: leftY, z: magHandleZ + 0.01, rotY: -0.22, sx: 0.4, sz: 0.14 },
      { x: med1X - 0.006, y: leftY, z: med1Z + 0.006, rotY: 0, sx: 0.15, sz: 0.15 },
      { x: med2X - 0.006, y: leftY, z: med2Z + 0.006, rotY: 0, sx: 0.14, sz: 0.14 },
      // 3B. Carved walnut pen tray at [-6.34, 1.86]
      { x: -6.36, y: leftY, z: 1.87, rotY: 0.1, sx: 0.42, sz: 1.06 },
      // 3C. Wax-seal saucer & sealing wax stick at [-6.12, 2.76]
      { x: -6.14, y: leftY, z: 2.78, rotY: 0.22, sx: 0.46, sz: 0.46 },
      { x: waxStickX - 0.008, y: leftY, z: waxStickZ + 0.008, rotY: -0.13, sx: 0.14, sz: 0.36 },
      // Back-right banker lamp base at [5.75, -2.9]
      {
        x: ANCHOR_POSITIONS.bankerLamp[0] + 0.04,
        y: deskY,
        z: ANCHOR_POSITIONS.bankerLamp[2] - 0.03,
        rotY: -0.78,
        sx: 1.84,
        sz: 1.62,
      },
      // Sculptural Player HQ crest at [-0.10, 2.85]
      {
        x: ANCHOR_POSITIONS.playerHq[0] - 0.015,
        y: deskY,
        z: ANCHOR_POSITIONS.playerHq[2] - 0.02,
        rotY: 0,
        sx: 2.86,
        sz: 1.06,
      },
      // Quota lamp console at [-0.10, 3.24]
      { x: -0.1, y: deskY, z: 3.25, rotY: 0, sx: 2.24, sz: 0.54 },
      // Static right-wing desktop props (inkwell, fountain pen, pocket watch, compass, wax seals)
      { x: 5.84, y: deskY, z: -2.26, rotY: 0, sx: 0.78, sz: 0.78 },
      { x: 5.6, y: deskY, z: -1.23, rotY: 0.38, sx: 1.06, sz: 0.26 },
      { x: 5.93, y: deskY, z: -0.35, rotY: 0, sx: 0.76, sz: 0.76 },
      { x: 5.86, y: deskY, z: 1.28, rotY: -0.18, sx: 0.72, sz: 1.56 },
      { x: 5.8, y: deskY, z: 2.86, rotY: 0, sx: 0.82, sz: 0.74 },
    ];
  }, []);

  const resources = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const tex = createContactShadowTexture();
    const mat = new THREE.MeshBasicMaterial({
      color: '#040201',
      map: tex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    return { geo, tex, mat };
  }, []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    specs.forEach((s, idx) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(s.sx, 1, s.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [specs]);

  useEffect(() => {
    return () => {
      resources.geo.dispose();
      resources.mat.dispose();
      resources.tex.dispose();
    };
  }, [resources]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[resources.geo, resources.mat, specs.length]}
      renderOrder={2}
      frustumCulled={false}
      raycast={NOOP_RAYCAST}
    />
  );
};

const LeftWingArchivalDecor: React.FC = () => {
  const { mats, mergedBatches } = useMemo(() => {
    const materials: Record<DecorMatKey, THREE.MeshStandardMaterial> = {
      runnerEmerald: new THREE.MeshStandardMaterial({
        color: '#11251C',
        roughness: 0.86,
        metalness: 0.04,
        envMapIntensity: 0.25,
      }),
      runnerBorder: new THREE.MeshStandardMaterial({
        color: '#20150E',
        roughness: 0.78,
        metalness: 0.06,
        envMapIntensity: 0.22,
      }),
      antiqueBrass: new THREE.MeshStandardMaterial({
        color: '#A5844A',
        roughness: 0.38,
        metalness: 0.82,
        envMapIntensity: 0.65,
      }),
      agedBronze: new THREE.MeshStandardMaterial({
        color: '#765C36',
        roughness: 0.46,
        metalness: 0.76,
        envMapIntensity: 0.5,
      }),
      goldLeaf: new THREE.MeshStandardMaterial({
        color: '#CCA559',
        roughness: 0.3,
        metalness: 0.88,
        envMapIntensity: 0.75,
      }),
      darkWalnut: new THREE.MeshStandardMaterial({
        color: '#26170F',
        roughness: 0.68,
        metalness: 0.06,
        envMapIntensity: 0.25,
      }),
      ebony: new THREE.MeshStandardMaterial({
        color: '#141110',
        roughness: 0.42,
        metalness: 0.1,
        envMapIntensity: 0.35,
      }),
      leatherOxblood: new THREE.MeshStandardMaterial({
        color: '#461A16',
        roughness: 0.76,
        metalness: 0.05,
        envMapIntensity: 0.24,
      }),
      leatherEmerald: new THREE.MeshStandardMaterial({
        color: '#163129',
        roughness: 0.78,
        metalness: 0.05,
        envMapIntensity: 0.24,
      }),
      leatherEspresso: new THREE.MeshStandardMaterial({
        color: '#311E14',
        roughness: 0.74,
        metalness: 0.05,
        envMapIntensity: 0.24,
      }),
      parchment: new THREE.MeshStandardMaterial({
        color: '#C9B996',
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.16,
      }),
      crimsonWax: new THREE.MeshStandardMaterial({
        color: '#841C1A',
        roughness: 0.44,
        metalness: 0.06,
        envMapIntensity: 0.32,
      }),
      smokedGlass: new THREE.MeshStandardMaterial({
        color: '#1A2A2E',
        roughness: 0.14,
        metalness: 0.12,
        transparent: true,
        opacity: 0.84,
        envMapIntensity: 0.9,
      }),
      lensGlass: new THREE.MeshStandardMaterial({
        color: '#283B3F',
        roughness: 0.08,
        metalness: 0.15,
        transparent: true,
        opacity: 0.56,
        envMapIntensity: 1.0,
      }),
    };

    const buckets = new Map<DecorMatKey, THREE.BufferGeometry[]>();
    const unitScale = new THREE.Vector3(1, 1, 1);
    const tmpPos = new THREE.Vector3();
    const tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
    const tmpQuat = new THREE.Quaternion();

    const makeMatrix = (
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
      parent?: THREE.Matrix4,
    ): THREE.Matrix4 => {
      tmpPos.set(pos[0], pos[1], pos[2]);
      tmpEuler.set(rot[0], rot[1], rot[2], 'XYZ');
      tmpQuat.setFromEuler(tmpEuler);
      const m = new THREE.Matrix4().compose(tmpPos, tmpQuat, unitScale);
      return parent ? new THREE.Matrix4().multiplyMatrices(parent, m) : m;
    };

    const addPart = (
      matKey: DecorMatKey,
      geom: THREE.BufferGeometry,
      parent?: THREE.Matrix4,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
    ) => {
      geom.applyMatrix4(makeMatrix(pos, rot, parent));
      const list = buckets.get(matKey);
      if (list) list.push(geom);
      else buckets.set(matKey, [geom]);
    };

    // 1. Flush Ceremonial Inlaid Emerald-Leather Left-Wing Runner Mat & Antique-Brass Trim
    const matCX = -5.26;
    const matCZ = 0.22;
    const matW = 2.74;
    const matD = 6.76;
    const hw = matW * 0.5;
    const hd = matD * 0.5;
    const runnerMat4 = makeMatrix([matCX, 0, matCZ]);

    addPart('runnerBorder', new THREE.BoxGeometry(matW + 0.05, 0.007, matD + 0.05), runnerMat4, [0, 0.007, 0]);
    addPart('runnerEmerald', new THREE.BoxGeometry(matW, 0.006, matD), runnerMat4, [0, 0.0095, 0]);

    // Outer Antique-Brass Perimeter Frame Rails
    addPart('antiqueBrass', new THREE.BoxGeometry(matW, 0.004, 0.032), runnerMat4, [0, 0.0135, -hd + 0.018]);
    addPart('antiqueBrass', new THREE.BoxGeometry(matW, 0.004, 0.032), runnerMat4, [0, 0.0135, hd - 0.018]);
    addPart('antiqueBrass', new THREE.BoxGeometry(0.032, 0.004, matD), runnerMat4, [-hw + 0.018, 0.0135, 0]);
    addPart('antiqueBrass', new THREE.BoxGeometry(0.032, 0.004, matD), runnerMat4, [hw - 0.018, 0.0135, 0]);

    // Inner Hairline Antique-Brass Double-Rule Inset
    addPart('agedBronze', new THREE.BoxGeometry(matW - 0.18, 0.003, 0.013), runnerMat4, [0, 0.0132, -hd + 0.1]);
    addPart('agedBronze', new THREE.BoxGeometry(matW - 0.18, 0.003, 0.013), runnerMat4, [0, 0.0132, hd - 0.1]);
    addPart('agedBronze', new THREE.BoxGeometry(0.013, 0.003, matD - 0.18), runnerMat4, [-hw + 0.1, 0.0132, 0]);
    addPart('agedBronze', new THREE.BoxGeometry(0.013, 0.003, matD - 0.18), runnerMat4, [hw - 0.1, 0.0132, 0]);

    // 4 Ornate L-Shaped Stepped Antique-Brass Corner Brackets & Rivets
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const cornerMat4 = makeMatrix([sx * (hw - 0.01), 0.0155, sz * (hd - 0.01)], [0, 0, 0], runnerMat4);
      addPart('goldLeaf', new THREE.BoxGeometry(0.24, 0.004, 0.055), cornerMat4, [-sx * 0.11, 0, -sz * 0.025]);
      addPart('goldLeaf', new THREE.BoxGeometry(0.055, 0.004, 0.24), cornerMat4, [-sx * 0.025, 0, -sz * 0.11]);
      addPart('antiqueBrass', new THREE.CylinderGeometry(0.014, 0.016, 0.006, 10), cornerMat4, [-sx * 0.055, 0.003, -sz * 0.055]);
    }

    // Flush Diagonal Brass Instrument Inlay Linking CT -> FS -> RO Pedestals
    const diagDX = STATUE_LAYOUT.RO.basePos[0] - STATUE_LAYOUT.CT.basePos[0];
    const diagDZ = STATUE_LAYOUT.RO.basePos[2] - STATUE_LAYOUT.CT.basePos[2];
    const diagLen = Math.hypot(diagDX, diagDZ);
    const diagMidX = (STATUE_LAYOUT.CT.basePos[0] + STATUE_LAYOUT.RO.basePos[0]) * 0.5;
    const diagMidZ = (STATUE_LAYOUT.CT.basePos[2] + STATUE_LAYOUT.RO.basePos[2]) * 0.5;
    const diagRotY = Math.atan2(diagDX, diagDZ);

    addPart('agedBronze', new THREE.BoxGeometry(0.038, 0.003, diagLen), undefined, [diagMidX, 0.0132, diagMidZ], [0, diagRotY, 0]);

    ([STATUE_LAYOUT.CT, STATUE_LAYOUT.FS, STATUE_LAYOUT.RO] as const).forEach((st, idx) => {
      const fw = idx === 2 ? 1.54 : 1.64;
      const fd = idx === 2 ? 1.18 : 1.28;
      const rail = 0.024;
      const stMat4 = makeMatrix([st.basePos[0], 0.0136, st.basePos[2]], [0, st.rotY, 0]);
      addPart('antiqueBrass', new THREE.BoxGeometry(fw, 0.003, rail), stMat4, [0, 0, -fd * 0.5]);
      addPart('antiqueBrass', new THREE.BoxGeometry(fw, 0.003, rail), stMat4, [0, 0, fd * 0.5]);
      addPart('antiqueBrass', new THREE.BoxGeometry(rail, 0.003, fd + rail), stMat4, [-fw * 0.5, 0, 0]);
      addPart('antiqueBrass', new THREE.BoxGeometry(rail, 0.003, fd + rail), stMat4, [fw * 0.5, 0, 0]);
    });

    addPart(
      'agedBronze',
      new THREE.RingGeometry(0.8, 0.84, 32),
      undefined,
      [ANCHOR_POSITIONS.trinityPlaque[0], 0.0136, ANCHOR_POSITIONS.trinityPlaque[2]],
      [-Math.PI / 2, 0, 0.32],
    );

    // 2A. Back-Left Stacked Leather-Bound Central Bank Ledgers
    const ledgersMat4 = makeMatrix([-6.12, 0.012, -2.42], [0, 0.24, 0]);

    const botLedgerMat4 = makeMatrix([0, 0.055, 0], [0, 0, 0], ledgersMat4);
    addPart('leatherOxblood', new THREE.BoxGeometry(0.84, 0.11, 0.6), botLedgerMat4);
    addPart('parchment', new THREE.BoxGeometry(0.8, 0.088, 0.56), botLedgerMat4, [0.025, 0, 0.01]);
    for (const bz of [-0.22, -0.075, 0.075, 0.22]) {
      addPart('goldLeaf', new THREE.BoxGeometry(0.012, 0.104, 0.024), botLedgerMat4, [-0.422, 0, bz]);
    }

    const midLedgerMat4 = makeMatrix([0.02, 0.157, -0.01], [0, -0.1, 0], ledgersMat4);
    addPart('leatherEmerald', new THREE.BoxGeometry(0.76, 0.095, 0.54), midLedgerMat4);
    addPart('parchment', new THREE.BoxGeometry(0.72, 0.074, 0.5), midLedgerMat4, [0.022, 0, 0.01]);
    for (const bz of [-0.18, 0, 0.18]) {
      addPart('antiqueBrass', new THREE.BoxGeometry(0.012, 0.088, 0.022), midLedgerMat4, [-0.382, 0, bz]);
    }

    const topLedgerMat4 = makeMatrix([-0.01, 0.245, 0.015], [0, 0.08, 0], ledgersMat4);
    addPart('leatherEspresso', new THREE.BoxGeometry(0.66, 0.08, 0.48), topLedgerMat4);
    addPart('parchment', new THREE.BoxGeometry(0.625, 0.06, 0.445), topLedgerMat4, [0.018, 0, 0.008]);
    addPart('goldLeaf', new THREE.BoxGeometry(0.26, 0.004, 0.14), topLedgerMat4, [0.02, 0.041, 0]);
    addPart('antiqueBrass', new THREE.BoxGeometry(0.016, 0.05, 0.065), topLedgerMat4, [0.332, 0, 0]);

    // 2B. Back-Left Rolled Archival Map Scroll tied with Crimson Silk Ribbon & Wax Seal
    const scrollMat4 = makeMatrix([-5.18, 0.066, -3.06], [0, 0.12, Math.PI / 2]);
    addPart('parchment', new THREE.CylinderGeometry(0.054, 0.054, 0.78, 18), scrollMat4);
    addPart('darkWalnut', new THREE.CylinderGeometry(0.032, 0.032, 0.004, 14), scrollMat4, [0, 0.391, 0]);
    addPart('darkWalnut', new THREE.CylinderGeometry(0.032, 0.032, 0.004, 14), scrollMat4, [0, -0.391, 0]);
    addPart('crimsonWax', new THREE.CylinderGeometry(0.058, 0.058, 0.065, 18), scrollMat4);
    addPart('crimsonWax', new THREE.CylinderGeometry(0.032, 0.035, 0.016, 14), scrollMat4, [0.056, 0, 0.01], [0, 0, Math.PI / 2]);

    // 2C. Back-Left Octagonal Antique Brass-Capped Glass Ink Bottle
    const inkMat4 = makeMatrix([-6.48, 0.012, -1.62]);
    addPart('darkWalnut', new THREE.CylinderGeometry(0.122, 0.132, 0.024, 8), inkMat4, [0, 0.012, 0]);
    addPart('smokedGlass', new THREE.CylinderGeometry(0.108, 0.118, 0.13, 8), inkMat4, [0, 0.088, 0]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.062, 0.082, 0.028, 12), inkMat4, [0, 0.165, 0]);
    addPart('goldLeaf', new THREE.CylinderGeometry(0.054, 0.056, 0.036, 14), inkMat4, [0, 0.195, 0]);
    addPart('antiqueBrass', new THREE.SphereGeometry(0.044, 14, 10), inkMat4, [0, 0.222, 0]);

    // 3A. Foreground-Left Low-Profile Antique Brass Magnifying Glass & Sovereign Gold Medallions
    const magGroupMat4 = makeMatrix([-4.36, 0.012, 1.46], [0, -0.22, 0]);
    const magRimMat4 = makeMatrix([-0.08, 0.02, 0], [0, 0, 0], magGroupMat4);
    addPart('antiqueBrass', new THREE.TorusGeometry(0.135, 0.016, 12, 28), magRimMat4, [0, 0, 0], [Math.PI / 2, 0, 0]);
    addPart('lensGlass', new THREE.CylinderGeometry(0.126, 0.126, 0.008, 24), magRimMat4);
    addPart('goldLeaf', new THREE.CylinderGeometry(0.018, 0.021, 0.052, 12), magRimMat4, [0.168, 0, 0], [0, 0, Math.PI / 2]);
    addPart('ebony', new THREE.CylinderGeometry(0.021, 0.016, 0.21, 14), magRimMat4, [0.295, 0, 0], [0, 0, Math.PI / 2]);
    addPart('antiqueBrass', new THREE.SphereGeometry(0.019, 10, 8), magRimMat4, [0.405, 0, 0]);

    addPart('goldLeaf', new THREE.CylinderGeometry(0.046, 0.048, 0.012, 18), magGroupMat4, [-0.22, 0.007, 0.12]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.042, 0.044, 0.011, 18), magGroupMat4, [-0.14, 0.007, 0.16]);

    // 3B. Outer-Left Carved Walnut Pen Tray & Ebonite Gold-Nib Fountain Pen
    const penTrayMat4 = makeMatrix([-6.34, 0.012, 1.86], [0, 0.1, 0]);
    addPart('darkWalnut', new THREE.BoxGeometry(0.22, 0.022, 0.84), penTrayMat4, [0, 0.011, 0]);
    addPart('darkWalnut', new THREE.BoxGeometry(0.03, 0.016, 0.84), penTrayMat4, [-0.095, 0.026, 0]);
    addPart('darkWalnut', new THREE.BoxGeometry(0.03, 0.016, 0.84), penTrayMat4, [0.095, 0.026, 0]);
    addPart('antiqueBrass', new THREE.BoxGeometry(0.226, 0.028, 0.026), penTrayMat4, [0, 0.022, -0.415]);
    addPart('antiqueBrass', new THREE.BoxGeometry(0.226, 0.028, 0.026), penTrayMat4, [0, 0.022, 0.415]);

    const penMat4 = makeMatrix([0.005, 0.034, -0.02], [Math.PI / 2, 0, 0.04], penTrayMat4);
    addPart('ebony', new THREE.CylinderGeometry(0.016, 0.013, 0.56, 12), penMat4);
    addPart('goldLeaf', new THREE.CylinderGeometry(0.018, 0.018, 0.028, 12), penMat4, [0, 0.04, 0]);
    addPart('goldLeaf', new THREE.ConeGeometry(0.013, 0.085, 8), penMat4, [0, -0.32, 0]);

    // 3C. Outer-Left Antique Brass Wax-Seal Stamp Rest & Sealing Wax Stick
    const waxGroupMat4 = makeMatrix([-6.12, 0.012, 2.76], [0, 0.22, 0]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.135, 0.115, 0.02, 20), waxGroupMat4, [0, 0.01, 0]);
    addPart('runnerEmerald', new THREE.CylinderGeometry(0.11, 0.11, 0.004, 20), waxGroupMat4, [0, 0.021, 0]);
    addPart('goldLeaf', new THREE.CylinderGeometry(0.036, 0.056, 0.044, 16), waxGroupMat4, [0, 0.044, 0]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.024, 0.032, 0.026, 14), waxGroupMat4, [0, 0.078, 0]);
    addPart('ebony', new THREE.CylinderGeometry(0.038, 0.024, 0.105, 14), waxGroupMat4, [0, 0.14, 0]);
    addPart('ebony', new THREE.SphereGeometry(0.04, 14, 10), waxGroupMat4, [0, 0.2, 0]);
    addPart('crimsonWax', new THREE.BoxGeometry(0.038, 0.032, 0.24), waxGroupMat4, [0.145, 0.018, 0.05], [0, -0.35, 0]);

    // Bake each material bucket into 1 merged BufferGeometry (83 draw calls -> 14 draw calls!)
    const batches: Array<{ key: DecorMatKey; geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> = [];
    buckets.forEach((geoms, key) => {
      const merged = mergeGeometries(geoms, false);
      geoms.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
        batches.push({ key, geometry: merged, material: materials[key] });
      }
    });

    return { mats: materials, mergedBatches: batches };
  }, []);

  useEffect(() => {
    return () => {
      mergedBatches.forEach((b) => b.geometry.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats, mergedBatches]);

  return (
    <group>
      {mergedBatches.map((batch) => (
        <mesh
          key={batch.key}
          geometry={batch.geometry}
          material={batch.material}
          castShadow={false}
          receiveShadow={!batch.material.transparent}
          raycast={NOOP_RAYCAST}
        />
      ))}
    </group>
  );
};

/**
 * V3 Desk Environment:
 * - Loads refined `desk_environment.glb` (with centered `quota_lamp_console` & 4 glowing `quota_lamp_*`)
 * - Mounts `banker_lamp.glb` behind the Left-Wing status statues
 * - Mounts sculptural `player_hq_crest.glb` cleanly at south edge of the Argentina map
 * - Clickable Empty Desk Edge hotzone toggling Overview <-> Tabletop cleanly without drag misfires!
 */
export const DeskEnvironment: React.FC<DeskEnvironmentProps> = ({
  minionPlaysLeft,
  policyPlaysLeft,
  cameraMode = 'overview',
  canToggleCamera = true,
  onToggleCameraMode,
  playerHqHit = null,
  projectedTurnEndNetDamage,
}) => {
  const deskGltf = useGLTF('./assets/models/desk_environment.glb');
  const lampGltf = useGLTF('./assets/models/banker_lamp.glb');
  const mapTex = useLoader(THREE.TextureLoader, './assets/art/map_argentina_parchment.webp');

  const deskScene = useMemo(() => deskGltf.scene.clone(true), [deskGltf.scene]);
  const lampScene = useMemo(() => lampGltf.scene.clone(true), [lampGltf.scene]);

  const pullChainRef = useRef<THREE.Object3D | null>(null);
  const isEdgeHoveredRef = useRef(false);
  const quotaLampsRef = useRef<{
    minion: THREE.MeshStandardMaterial | null;
    policies: Array<THREE.MeshStandardMaterial | null>;
  }>({ minion: null, policies: [null, null, null] });

  useEffect(() => {
    mapTex.flipY = false;
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = 8;
    mapTex.needsUpdate = true;

    const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const createdMaterials: THREE.Material[] = [];

    const assignMeshMaterial = (mesh: THREE.Mesh, nextMat: THREE.Material) => {
      if (!originalMaterials.has(mesh)) {
        originalMaterials.set(mesh, mesh.material);
      }
      createdMaterials.push(nextMat);
      mesh.material = nextMat;
    };

    deskScene.traverse((obj) => {
      if (obj.name === 'clipboard_stand') {
        obj.visible = false;
        if (obj instanceof THREE.Mesh) obj.raycast = NOOP_RAYCAST;
        return;
      }
      // Mirror lamp cable cleanly to back-right corner matching relocated Banker Lamp (#84)
      if (obj.name === 'prop_lamp_cable') {
        obj.scale.x = -1;
        obj.position.x = -0.2;
        obj.castShadow = false;
        obj.receiveShadow = true;
        if (obj instanceof THREE.Mesh) {
          obj.raycast = NOOP_RAYCAST;
          stripClearcoatMaterial(obj, assignMeshMaterial);
        }
        return;
      }
      // Shift pocket watch slightly forward cleanly clear of back-right Banker Lamp base (#84)
      if (obj.name === 'prop_pocket_watch_dial') {
        obj.position.set(5.92, 0.1, -0.35);
      }
      if (!(obj instanceof THREE.Mesh)) return;

      // Eliminate 40k-tri GLB raycasting — desk edge toggle uses 4 flat 2-tri hitbox planes instead
      obj.raycast = NOOP_RAYCAST;

      if (
        obj.name === 'walnut_tabletop' ||
        obj.name === 'desk_leather_inlay' ||
        obj.name === 'desk_plank_inlays'
      ) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        stripClearcoatMaterial(obj, assignMeshMaterial);
      } else if (obj.name === 'back_wainscot_wall') {
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.color.set('#B8AEA6');
        mat.roughness = 0.9;
        mat.roughnessMap = null;
        mat.metalness = 0.02;
        mat.envMapIntensity = 0.1;
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
          mat.specularIntensity = 0.12;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (obj.name === 'office_window_panes') {
        // Pure matte pitch-black behind all 5 arched windows (zero emissive, zero specular, zero white)
        obj.castShadow = false;
        obj.receiveShadow = false;
        const blackPaneMat = new THREE.MeshBasicMaterial({
          color: '#000000',
          fog: false,
        });
        assignMeshMaterial(obj, blackPaneMat);
      } else if (obj.name === 'office_mullions_and_arch') {
        // Uniformly darkened matte espresso-charcoal window mullions, transoms & arched fanlight bars
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.map = null;
        mat.roughnessMap = null;
        mat.metalnessMap = null;
        mat.color.set('#1B1714');
        mat.roughness = 0.9;
        mat.metalness = 0.05;
        mat.envMapIntensity = 0.12;
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (obj.name === 'office_window_stone_trim') {
        // Heavily darkened charcoal-bronze window sills, archivolts & keystones (eliminates pale limestone glare)
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.map = null;
        mat.roughnessMap = null;
        mat.metalnessMap = null;
        mat.color.set('#1E1A17');
        mat.roughness = 0.92;
        mat.metalness = 0.04;
        mat.envMapIntensity = 0.12;
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (obj.name === 'office_fluted_pilasters') {
        // Harmonize flanking pilasters & dentil cornice smoothly with darkened window frames
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.roughnessMap = null;
        mat.metalnessMap = null;
        mat.color.set('#8C7E73');
        mat.roughness = 0.88;
        mat.metalness = 0.04;
        mat.envMapIntensity = 0.12;
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (obj.name === 'office_sconce_globes') {
        // Warm deep-amber subdued sconce globes so ACES Filmic tone mapping never clips to white
        obj.castShadow = false;
        obj.receiveShadow = false;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.color.set('#5A3214');
        mat.emissive.set('#C97A28');
        mat.emissiveIntensity = 0.65;
        mat.roughness = 0.65;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.1;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (obj.name === 'office_wall_sconces') {
        // Soften antique brass sconce mounts near windows to prevent white specular hotspots
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.color.set('#967B52');
        mat.roughness = 0.62;
        mat.roughnessMap = null;
        mat.envMapIntensity = 0.18;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (obj.name.startsWith('office_')) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          if (obj.name === 'office_ledger_books') {
            mat.color.set('#7A6E64');
          }
          mat.envMapIntensity = Math.min(mat.envMapIntensity, 0.12);
          if (mat instanceof THREE.MeshPhysicalMaterial) {
            mat.clearcoat = 0;
            mat.clearcoatRoughness = 1;
          }
          mat.needsUpdate = true;
          assignMeshMaterial(obj, mat);
        }
      } else if (obj.name === 'argentina_map_mesh') {
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        mat.map = mapTex;
        mat.color.set('#EAE0C8');
        mat.roughness = 0.93;
        mat.metalness = 0.01;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (obj.name === 'quota_lamp_minion') {
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        assignMeshMaterial(obj, mat);
        quotaLampsRef.current.minion = mat;
      } else if (obj.name === 'quota_lamp_policy_1') {
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        assignMeshMaterial(obj, mat);
        quotaLampsRef.current.policies[0] = mat;
      } else if (obj.name === 'quota_lamp_policy_2') {
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        assignMeshMaterial(obj, mat);
        quotaLampsRef.current.policies[1] = mat;
      } else if (obj.name === 'quota_lamp_policy_3') {
        obj.castShadow = false;
        obj.receiveShadow = true;
        const mat = (obj.material as THREE.MeshStandardMaterial).clone();
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
        }
        assignMeshMaterial(obj, mat);
        quotaLampsRef.current.policies[2] = mat;
      } else {
        // Static trim, apron/legs, pins, console & small desktop props: zero shadow-pass cost (grounded via decals)
        obj.castShadow = false;
        obj.receiveShadow = true;
        stripClearcoatMaterial(obj, assignMeshMaterial);
      }
    });

    return () => {
      quotaLampsRef.current.minion = null;
      quotaLampsRef.current.policies = [null, null, null];
      originalMaterials.forEach((origMat, mesh) => {
        mesh.material = origMat;
      });
      createdMaterials.forEach((mat) => mat.dispose());
    };
  }, [deskScene, mapTex]);

  useEffect(() => {
    const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const createdMaterials: THREE.Material[] = [];

    const assignMeshMaterial = (mesh: THREE.Mesh, nextMat: THREE.Material) => {
      if (!originalMaterials.has(mesh)) {
        originalMaterials.set(mesh, mesh.material);
      }
      createdMaterials.push(nextMat);
      mesh.material = nextMat;
    };

    lampScene.traverse((obj) => {
      if (obj.name === 'pull_chain') {
        pullChainRef.current = obj;
      }
      if (obj instanceof THREE.Mesh) {
        obj.raycast = NOOP_RAYCAST;
        obj.castShadow = obj.name === 'lamp_shade' || obj.name === 'lamp_brass_stand';
        obj.receiveShadow = true;
        if (obj.name === 'lamp_shade') {
          const mat = (obj.material as THREE.MeshStandardMaterial).clone();
          if (mat instanceof THREE.MeshPhysicalMaterial) {
            mat.clearcoat = 0;
            mat.clearcoatRoughness = 1;
          }
          mat.emissive.set('#144A2C');
          mat.emissiveIntensity = 0.56;
          mat.needsUpdate = true;
          assignMeshMaterial(obj, mat);
        } else if (obj.name === 'lamp_inner_bulb') {
          const mat = (obj.material as THREE.MeshStandardMaterial).clone();
          if (mat instanceof THREE.MeshPhysicalMaterial) {
            mat.clearcoat = 0;
            mat.clearcoatRoughness = 1;
          }
          mat.emissive.set('#FFE6AD');
          mat.emissiveIntensity = 2.4;
          mat.needsUpdate = true;
          assignMeshMaterial(obj, mat);
        } else {
          stripClearcoatMaterial(obj, assignMeshMaterial);
        }
      }
    });

    return () => {
      pullChainRef.current = null;
      originalMaterials.forEach((origMat, mesh) => {
        mesh.material = origMat;
      });
      createdMaterials.forEach((mat) => mat.dispose());
    };
  }, [lampScene]);

  // Drive the 4 centered brass action quota lamps (`quota_lamp_minion` + `quota_lamp_policy_1..3`)
  useEffect(() => {
    const mMat = quotaLampsRef.current.minion;
    if (mMat) {
      const active = minionPlaysLeft > 0;
      mMat.color.set(active ? '#4FA3FF' : '#262C34');
      mMat.emissive.set(active ? '#1E70FF' : '#000000');
      mMat.emissiveIntensity = active ? 2.2 : 0.05;
    }
    quotaLampsRef.current.policies.forEach((pMat, idx) => {
      if (!pMat) return;
      const active = idx < policyPlaysLeft;
      pMat.color.set(active ? '#F05344' : '#302220');
      pMat.emissive.set(active ? '#D92618' : '#000000');
      pMat.emissiveIntensity = active ? 2.1 : 0.05;
    });
  }, [minionPlaysLeft, policyPlaysLeft]);

  useFrame(({ clock }) => {
    if (pullChainRef.current) {
      pullChainRef.current.rotation.z = Math.sin(clock.elapsedTime * 1.15) * 0.03;
    }
  });

  const edgeHitboxResources = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    // material.visible = false skips WebGL draw calls entirely while keeping Raycaster hits active!
    const mat = new THREE.MeshBasicMaterial({
      visible: false,
      side: THREE.DoubleSide,
    });
    return { geo, mat };
  }, []);

  useEffect(() => {
    return () => {
      edgeHitboxResources.geo.dispose();
      edgeHitboxResources.mat.dispose();
      if (
        document.body.style.cursor === 'zoom-in' ||
        document.body.style.cursor === 'zoom-out'
      ) {
        document.body.style.cursor = 'auto';
      }
    };
  }, [edgeHitboxResources]);

  const edgeToggleActive = Boolean(canToggleCamera && onToggleCameraMode);

  useEffect(() => {
    if (!edgeToggleActive) {
      isEdgeHoveredRef.current = false;
      if (
        document.body.style.cursor === 'zoom-in' ||
        document.body.style.cursor === 'zoom-out'
      ) {
        document.body.style.cursor = 'auto';
      }
    } else if (isEdgeHoveredRef.current) {
      document.body.style.cursor = cameraMode === 'overview' ? 'zoom-in' : 'zoom-out';
    }
  }, [edgeToggleActive, cameraMode]);

  const handleEdgeClick = (e: ThreeEvent<MouseEvent>) => {
    if (!edgeToggleActive || !onToggleCameraMode) return;
    if (e.delta < 6) {
      onToggleCameraMode();
    }
  };

  const handleEdgePointerOver = () => {
    if (!edgeToggleActive) return;
    isEdgeHoveredRef.current = true;
    document.body.style.cursor = cameraMode === 'overview' ? 'zoom-in' : 'zoom-out';
  };

  const handleEdgePointerOut = () => {
    isEdgeHoveredRef.current = false;
    if (
      document.body.style.cursor === 'zoom-in' ||
      document.body.style.cursor === 'zoom-out'
    ) {
      document.body.style.cursor = 'auto';
    }
  };

  const totalIncomingDanger = projectedTurnEndNetDamage
    ? projectedTurnEndNetDamage.CT + projectedTurnEndNetDamage.FS + projectedTurnEndNetDamage.RO
    : 0;

  return (
    <group>
      <primitive object={deskScene} />

      {/* 4 Flat Invisible Desk-Edge Hitbox Planes (8 tris total vs 39,992-tri GLB!) covering |x|>3.75 || z>3.15 || z<-2.95 */}
      <group
        onClick={handleEdgeClick}
        onPointerOver={handleEdgePointerOver}
        onPointerOut={handleEdgePointerOut}
      >
        {(
          [
            // Left strip: X ∈ [-7.33, -3.75], Z ∈ [-3.83, 4.28]
            { key: 'edge-left', pos: [-5.54, 0.014, 0.225], scale: [3.58, 1, 8.11] },
            // Right strip: X ∈ [3.75, 7.13], Z ∈ [-3.83, 4.28]
            { key: 'edge-right', pos: [5.44, 0.014, 0.225], scale: [3.38, 1, 8.11] },
            // Front center strip: X ∈ [-3.75, 3.75], Z ∈ [3.15, 4.28]
            { key: 'edge-front', pos: [0.0, 0.014, 3.715], scale: [7.5, 1, 1.13] },
            // Back center strip: X ∈ [-3.75, 3.75], Z ∈ [-3.83, -2.95]
            { key: 'edge-back', pos: [0.0, 0.014, -3.39], scale: [7.5, 1, 0.88] },
          ] as const
        ).map((strip) => (
          <mesh
            key={strip.key}
            position={[strip.pos[0], strip.pos[1], strip.pos[2]]}
            scale={[strip.scale[0], strip.scale[1], strip.scale[2]]}
            geometry={edgeHitboxResources.geo}
            material={edgeHitboxResources.mat}
            raycast={edgeToggleActive ? DEFAULT_MESH_RAYCAST : NOOP_RAYCAST}
          />
        ))}
      </group>

      {/* Ceremonial Left-Wing Archival Runner Mat & Merged Antique Central Bank Desk Props (14 draw calls) */}
      <LeftWingArchivalDecor />

      {/* Grounded Soft Contact Shadow Decals (`阴影底片`) — 1 single InstancedMesh draw call */}
      <DeskContactShadowDecals />

      {/* Emerald Banker Lamp relocated cleanly to back-right corner unobstructed by left statues (#84) */}
      <primitive
        object={lampScene}
        position={ANCHOR_POSITIONS.bankerLamp}
        rotation={[0, -0.78, 0]}
        scale={1.08}
      />

      {/* Sculptural Central Bank Player HQ Crest seated at [-0.10, 0.00, 2.85] */}
      <PlayerHQCrest3D
        hitTrigger={playerHqHit}
        totalIncomingDanger={totalIncomingDanger}
      />
    </group>
  );
};

useGLTF.preload('./assets/models/desk_environment.glb');
useGLTF.preload('./assets/models/banker_lamp.glb');
useGLTF.preload('./assets/models/player_hq_crest.glb');
