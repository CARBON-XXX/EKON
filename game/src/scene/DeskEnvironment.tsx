import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CountryId, LanguageMode, StagedPolicyCard, Stats } from '../engine/types';
import { createCountryMap } from './CountryMap';
import { BankWindow } from './BankWindow';
import { BankersLamp } from './BankersLamp';
import { addDeskInstruments, instrumentLayout } from './DeskInstruments';
import {
  ANCHOR_POSITIONS,
  PARCHMENT_LEDGER_BOUNDS,
  STATUE_LAYOUT,
  type ManualCameraView,
} from './spatialAnchors';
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
  country: CountryId;
  lang?: LanguageMode;
  hideUnitLamp?: boolean;
  lampOn: boolean;
  onPull?: () => void;
  refundLamp?: number | null;
  minionPlaysLeft: number;
  policyPlaysLeft: number;
  stagedPolicyCards?: StagedPolicyCard[];
  turnPlayerStatCons?: Stats;
  turnPlayerStatGains?: Stats;
  undoSelecting?: boolean;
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
 *   corner filigree brackets, and diagonal brass guide inlay uniting CT / FS / RO pedestals
 * - Back-left archival cluster (clear behind CT & FS): leather-bound Central Bank ledgers with gold
 *   spine bands, rolled parchment map scroll with crimson silk ribbon & wax seal, antique brass-capped glass ink bottle
 * - Low-profile foreground & outer-left desk instruments (clear of RO & Argentina map):
 *   antique brass magnifying glass & sovereign medallions, carved walnut pen tray with fountain pen,
 *   and brass wax-seal stamp rest with crimson wax stick
 * - Strictly low-profile and non-raycasting so every statue face and numeric gauge stays 100% clear!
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

    // 3A Magnifying glass & 2 medallions sub-positions (group at [-4.42, 3.04], rotY = -0.20)
    const [magLensX, magLensZ] = localToWorldXZ(-4.42, 3.04, -0.2, -0.08, 0);
    const [magHandleX, magHandleZ] = localToWorldXZ(-4.42, 3.04, -0.2, 0.21, 0);
    const [med1X, med1Z] = localToWorldXZ(-4.42, 3.04, -0.2, -0.258, 0.12);
    const [med2X, med2Z] = localToWorldXZ(-4.42, 3.04, -0.2, -0.152, 0.19);

    // 3C Wax-seal stick sub-position (group at [-6.12, 3.08], rotY = 0.20)
    const [waxStickX, waxStickZ] = localToWorldXZ(-6.12, 3.08, 0.2, 0.184, 0.05);

    return [
      // 2A. Stacked ledgers at [-6.16, -2.72]
      { x: -6.18, y: leftY, z: -2.74, rotY: 0.05, sx: 1.16, sz: 0.9 },
      // 2B. Rolled map scroll at [-4.88, -2.92]
      { x: -4.9, y: leftY, z: -2.94, rotY: 0.06, sx: 0.96, sz: 0.26 },
      // 2C. Octagonal glass ink bottle at [-6.36, -1.65]
      { x: -6.38, y: leftY, z: -1.67, rotY: 0, sx: 0.44, sz: 0.44 },
      // 3A. Magnifying glass lens, handle & 2 sovereign medallions at [-4.42, 3.04]
      { x: magLensX - 0.01, y: leftY, z: magLensZ + 0.01, rotY: -0.2, sx: 0.44, sz: 0.44 },
      { x: magHandleX - 0.01, y: leftY, z: magHandleZ + 0.01, rotY: -0.2, sx: 0.4, sz: 0.14 },
      { x: med1X - 0.006, y: leftY, z: med1Z + 0.006, rotY: 0, sx: 0.15, sz: 0.15 },
      { x: med2X - 0.006, y: leftY, z: med2Z + 0.006, rotY: 0, sx: 0.14, sz: 0.14 },
      // 3B. Carved walnut pen tray at [-6.36, 0.94]
      { x: -6.38, y: leftY, z: 0.95, rotY: 0.06, sx: 0.4, sz: 1.04 },
      // 3C. Wax-seal saucer & sealing wax stick at [-6.12, 3.08]
      { x: -6.14, y: leftY, z: 3.1, rotY: 0.2, sx: 0.46, sz: 0.46 },
      { x: waxStickX - 0.008, y: leftY, z: waxStickZ + 0.008, rotY: -0.15, sx: 0.14, sz: 0.36 },
      // Back-right banker lamp base at [5.75, -2.9]
      {
        x: ANCHOR_POSITIONS.bankerLamp[0] + 0.04,
        y: deskY,
        z: ANCHOR_POSITIONS.bankerLamp[2] - 0.03,
        rotY: -0.78,
        sx: 1.38,
        sz: 1.30,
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
      ...Object.entries(instrumentLayout).map(([key,[x,,z]]) => ({
        x, y:deskY, z, rotY: key === 'pen' ? .38 : 0, sx: key === 'pen' ? 1.24 : .88, sz: key === 'pen' ? .19 : .88,
      })),
      { x: 5.86, y: deskY, z: .57, rotY: -.18, sx: .96, sz: .89 },
      { x: 5.8, y: deskY, z: 2.86, rotY: 0, sx: .82, sz: .74 },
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

const ArchivalDeskDecor = ({hideUnitLamp}:{hideUnitLamp:boolean}) => {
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
        color: '#BAA06B',
        roughness: 0.41,
        metalness: 0.69,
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
    const matCX = -5.27;
    const matCZ = 0.16;
    const matW = 2.86;
    const matD = 6.64;
    const hw = matW * 0.5;
    const hd = matD * 0.5;
    const runnerMat4 = makeMatrix([matCX, 0, matCZ]);

    addPart('runnerBorder', new THREE.BoxGeometry(matW + 0.05, 0.007, matD + 0.05), runnerMat4, [0, 0.007, 0]);
    addPart('runnerEmerald', new THREE.BoxGeometry(matW, 0.006, matD), runnerMat4, [0, 0.0095, 0]);

    // Outer Antique-Brass Perimeter Frame Rails
    addPart('antiqueBrass', new THREE.BoxGeometry(matW, 0.004, 0.03), runnerMat4, [0, 0.0135, -hd + 0.016]);
    addPart('antiqueBrass', new THREE.BoxGeometry(matW, 0.004, 0.03), runnerMat4, [0, 0.0135, hd - 0.016]);
    addPart('antiqueBrass', new THREE.BoxGeometry(0.03, 0.004, matD), runnerMat4, [-hw + 0.016, 0.0135, 0]);
    addPart('antiqueBrass', new THREE.BoxGeometry(0.03, 0.004, matD), runnerMat4, [hw - 0.016, 0.0135, 0]);

    // Inner Hairline Antique-Brass Double-Rule Inset (kept cleanly outside all statue frames)
    const innerInset = 0.065;
    addPart('agedBronze', new THREE.BoxGeometry(matW - innerInset * 2, 0.003, 0.012), runnerMat4, [0, 0.0132, -hd + innerInset]);
    addPart('agedBronze', new THREE.BoxGeometry(matW - innerInset * 2, 0.003, 0.012), runnerMat4, [0, 0.0132, hd - innerInset]);
    addPart('agedBronze', new THREE.BoxGeometry(0.012, 0.003, matD - innerInset * 2), runnerMat4, [-hw + innerInset, 0.0132, 0]);
    addPart('agedBronze', new THREE.BoxGeometry(0.012, 0.003, matD - innerInset * 2), runnerMat4, [hw - innerInset, 0.0132, 0]);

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

    // Tight Flush Brass Seating Bezels around CT / FS / RO + Trimmed Gap-Only Connector Inlays
    // (Connector bars stop strictly outside adjacent bezels so NO line passes under any plinth or model!)
    const statueFrames = [
      { st: STATUE_LAYOUT.CT, fw: 1.58, fd: 1.22 },
      { st: STATUE_LAYOUT.FS, fw: 1.58, fd: 1.22 },
      { st: STATUE_LAYOUT.RO, fw: 1.48, fd: 1.12 },
    ] as const;

    statueFrames.forEach(({ st, fw, fd }) => {
      const rail = 0.02;
      const stMat4 = makeMatrix([st.basePos[0], 0.0136, st.basePos[2]], [0, st.rotY, 0]);
      addPart('antiqueBrass', new THREE.BoxGeometry(fw, 0.003, rail), stMat4, [0, 0, -fd * 0.5]);
      addPart('antiqueBrass', new THREE.BoxGeometry(fw, 0.003, rail), stMat4, [0, 0, fd * 0.5]);
      addPart('antiqueBrass', new THREE.BoxGeometry(rail, 0.003, fd + rail), stMat4, [-fw * 0.5, 0, 0]);
      addPart('antiqueBrass', new THREE.BoxGeometry(rail, 0.003, fd + rail), stMat4, [fw * 0.5, 0, 0]);
    });

    // Compute exact ray-box exit distance along unit direction (ux, uz) in statue's local XZ frame
    const frameHalfExtentAlong = (fw: number, fd: number, rotY: number, ux: number, uz: number) => {
      const c = Math.cos(rotY);
      const s = Math.sin(rotY);
      const lx = Math.abs(ux * c - uz * s);
      const lz = Math.abs(ux * s + uz * c);
      const tx = lx > 1e-5 ? (fw * 0.5) / lx : Infinity;
      const tz = lz > 1e-5 ? (fd * 0.5) / lz : Infinity;
      return Math.min(tx, tz);
    };

    for (let i = 0; i < statueFrames.length - 1; i++) {
      const a = statueFrames[i];
      const b = statueFrames[i + 1];
      const dx = b.st.basePos[0] - a.st.basePos[0];
      const dz = b.st.basePos[2] - a.st.basePos[2];
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.01) continue;
      const ux = dx / dist;
      const uz = dz / dist;
      const reveal = 0.05;
      const startOff = frameHalfExtentAlong(a.fw, a.fd, a.st.rotY, ux, uz) + reveal;
      const endOff = frameHalfExtentAlong(b.fw, b.fd, b.st.rotY, ux, uz) + reveal;
      const segLen = dist - startOff - endOff;
      if (segLen > 0.08) {
        const midOff = startOff + segLen * 0.5;
        const mx = a.st.basePos[0] + ux * midOff;
        const mz = a.st.basePos[2] + uz * midOff;
        addPart(
          'agedBronze',
          new THREE.BoxGeometry(0.028, 0.003, segLen),
          undefined,
          [mx, 0.0132, mz],
          [0, Math.atan2(dx, dz), 0],
        );
      }
    }

    addDeskInstruments(addPart, makeMatrix, hideUnitLamp);

    // 2A. Back-Left Stacked Leather-Bound Central Bank Ledgers
    const ledgersMat4 = makeMatrix([-6.16, 0.012, -2.72], [0, 0.05, 0]);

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
    const scrollMat4 = makeMatrix([-4.88, 0.066, -2.92], [0, 0.06, Math.PI / 2]);
    addPart('parchment', new THREE.CylinderGeometry(0.054, 0.054, 0.78, 18), scrollMat4);
    addPart('darkWalnut', new THREE.CylinderGeometry(0.032, 0.032, 0.004, 14), scrollMat4, [0, 0.391, 0]);
    addPart('darkWalnut', new THREE.CylinderGeometry(0.032, 0.032, 0.004, 14), scrollMat4, [0, -0.391, 0]);
    addPart('crimsonWax', new THREE.CylinderGeometry(0.058, 0.058, 0.065, 18), scrollMat4);
    addPart('crimsonWax', new THREE.CylinderGeometry(0.032, 0.035, 0.016, 14), scrollMat4, [0.056, 0, 0.01], [0, 0, Math.PI / 2]);

    // 2C. Back-Left Octagonal Antique Brass-Capped Glass Ink Bottle
    const inkMat4 = makeMatrix([-6.36, 0.012, -1.65]);
    addPart('darkWalnut', new THREE.CylinderGeometry(0.122, 0.132, 0.024, 8), inkMat4, [0, 0.012, 0]);
    addPart('smokedGlass', new THREE.CylinderGeometry(0.108, 0.118, 0.13, 8), inkMat4, [0, 0.088, 0]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.062, 0.082, 0.028, 12), inkMat4, [0, 0.165, 0]);
    addPart('goldLeaf', new THREE.CylinderGeometry(0.054, 0.056, 0.036, 14), inkMat4, [0, 0.195, 0]);
    addPart('antiqueBrass', new THREE.SphereGeometry(0.044, 14, 10), inkMat4, [0, 0.222, 0]);

    // 3A. Foreground-Left Low-Profile Antique Brass Magnifying Glass & Sovereign Gold Medallions
    const magGroupMat4 = makeMatrix([-4.42, 0.012, 3.04], [0, -0.2, 0]);
    const magRimMat4 = makeMatrix([-0.08, 0.02, 0], [0, 0, 0], magGroupMat4);
    addPart('antiqueBrass', new THREE.TorusGeometry(0.135, 0.015, 14, 80), magRimMat4, [0, 0, 0], [Math.PI / 2, 0, 0]);
    addPart('lensGlass', new THREE.CylinderGeometry(0.126, 0.126, 0.008, 72), magRimMat4);
    addPart('goldLeaf', new THREE.TorusGeometry(.129,.0034,8,72),magRimMat4,[0,.011,0],[Math.PI/2,0,0]);
    addPart('agedBronze', new THREE.TorusGeometry(.143,.0025,8,72),magRimMat4,[0,.009,0],[Math.PI/2,0,0]);
    for (const x of [.198,.207,.376,.385]) {
      addPart('antiqueBrass',new THREE.CylinderGeometry(x<.3?.021:.024,x<.3?.021:.024,.005,24),magRimMat4,[x,0,0],[0,0,Math.PI/2]);
    }
    addPart('goldLeaf', new THREE.CylinderGeometry(0.018, 0.021, 0.052, 12), magRimMat4, [0.168, 0, 0], [0, 0, Math.PI / 2]);
    addPart('ebony', new THREE.CylinderGeometry(0.021, 0.016, 0.21, 32), magRimMat4, [0.295, 0, 0], [0, 0, Math.PI / 2]);
    addPart('antiqueBrass', new THREE.SphereGeometry(0.019, 10, 8), magRimMat4, [0.405, 0, 0]);

    addPart('goldLeaf', new THREE.CylinderGeometry(0.046, 0.048, 0.012, 48), magGroupMat4, [-0.258, 0.007, 0.12]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.042, 0.044, 0.011, 48), magGroupMat4, [-0.152, 0.007, 0.19]);

    for (const [x,z,r] of [[-.258,.12,.039],[-.152,.19,.035]]) {
      addPart('goldLeaf',new THREE.TorusGeometry(r,.0019,6,40),magGroupMat4,[x,.014,z],[Math.PI/2,0,0]);
      addPart('agedBronze',new THREE.CylinderGeometry(.018,.019,.002,36),magGroupMat4,[x,.014,z]);
    }

    // 3B. Outer-Left Carved Walnut Pen Tray & Ebonite Gold-Nib Fountain Pen
    const penTrayMat4 = makeMatrix([-6.36, 0.012, 0.94], [0, 0.06, 0]);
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
    const waxGroupMat4 = makeMatrix([-6.12, 0.012, 3.08], [0, 0.2, 0]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.135, 0.115, 0.02, 56), waxGroupMat4, [0, 0.01, 0]);
    addPart('runnerEmerald', new THREE.CylinderGeometry(0.11, 0.11, 0.004, 56), waxGroupMat4, [0, 0.021, 0]);
    addPart('goldLeaf', new THREE.CylinderGeometry(0.036, 0.056, 0.044, 16), waxGroupMat4, [0, 0.044, 0]);
    addPart('antiqueBrass', new THREE.CylinderGeometry(0.024, 0.032, 0.026, 14), waxGroupMat4, [0, 0.078, 0]);
    addPart('ebony', new THREE.CylinderGeometry(0.038, 0.024, 0.105, 14), waxGroupMat4, [0, 0.14, 0]);
    addPart('ebony', new THREE.SphereGeometry(0.04, 14, 10), waxGroupMat4, [0, 0.2, 0]);
    addPart('crimsonWax', new THREE.CylinderGeometry(.018,.018,.24,10), waxGroupMat4, [.184, .018, .05], [Math.PI/2,0,.35]);

    // Batch the small fittings by finish to keep draw calls independent of detail.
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
  }, [hideUnitLamp]);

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

const LEDGER_FONT_SONGTI = '"Songti SC", "STSong", "Noto Serif SC", "Kaiti SC", Georgia, serif';
const LEDGER_FONT_KAITI = '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", Georgia, serif';
const LEDGER_FONT_TIMES = '"Times New Roman", Georgia, serif';

function buildParchmentLedgerTexture(
  lang: LanguageMode,
  stagedPolicyCards: StagedPolicyCard[],
  turnPlayerStatCons: Stats | undefined,
  turnPlayerStatGains: Stats | undefined,
  undoSelecting: boolean,
): THREE.CanvasTexture {
  // Exact aspect match to slim vertical strip (1.12 / 3.84 ≈ 0.2916) so typography never squishes!
  const W = 512;
  const H = 1756;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const isEn = lang === 'en';

    // 1. Clean warm archival bond-parchment base (even illumination, zero dark edge shadow vignette)
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.48, 90, W * 0.5, H * 0.5, H * 0.68);
    bg.addColorStop(0, '#F4ECD9');
    bg.addColorStop(0.55, '#ECE0C5');
    bg.addColorStop(0.85, '#E2D3B2');
    bg.addColorStop(1, '#D8C6A2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle fine deterministic parchment fiber grain (kept bright & whisper-light to avoid dark blotches)
    let seed = 7331;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 42; i++) {
      const bx = rand() * W;
      const by = rand() * H;
      const br = 18 + rand() * 34;
      const g = ctx.createRadialGradient(bx, by, 2, bx, by, br);
      g.addColorStop(0, i % 3 === 0 ? 'rgba(136, 108, 68, 0.032)' : 'rgba(255, 252, 244, 0.055)');
      g.addColorStop(1, 'rgba(136, 108, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Crisp double-line central-bank archival ledger border & undo highlight
    ctx.strokeStyle = undoSelecting ? '#9E6E24' : '#7D633E';
    ctx.lineWidth = undoSelecting ? 7 : 5;
    ctx.strokeRect(18, 22, W - 36, H - 44);
    ctx.strokeStyle = undoSelecting ? 'rgba(182, 132, 46, 0.85)' : 'rgba(125, 99, 62, 0.48)';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 34, W - 60, H - 68);

    // Subtle archival vertical margin rules & faint horizontal accounting lines
    const bodyTop = 204;
    const footTop = H - 224;
    ctx.strokeStyle = 'rgba(138, 44, 34, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(46, bodyTop);
    ctx.lineTo(46, footTop - 8);
    ctx.moveTo(52, bodyTop);
    ctx.lineTo(52, footTop - 8);
    ctx.moveTo(W - 46, bodyTop);
    ctx.lineTo(W - 46, footTop - 8);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(104, 82, 52, 0.13)';
    ctx.lineWidth = 1.2;
    for (let y = bodyTop + 44; y <= footTop - 28; y += 58) {
      ctx.beginPath();
      ctx.moveTo(46, y);
      ctx.lineTo(W - 46, y);
      ctx.stroke();
    }

    // 3. Compact Top Header Plaque ("公文结算台 / TURN LEDGER") clear of corner paperweights
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#241B12';
    if (isEn) {
      ctx.font = `bold 38px ${LEDGER_FONT_TIMES}`;
      ctx.fillText('TURN LEDGER', W * 0.5, 92, W - 124);
      ctx.fillStyle = '#6A5334';
      ctx.font = `bold 17px ${LEDGER_FONT_TIMES}`;
      ctx.fillText('SHORT-TERM DECREES', W * 0.5, 138, W - 108);
    } else {
      ctx.font = `bold 44px ${LEDGER_FONT_SONGTI}`;
      ctx.fillText('公 文 结 算 台', W * 0.5, 92, W - 124);
      ctx.fillStyle = '#6A5334';
      ctx.font = `bold 18px ${LEDGER_FONT_TIMES}`;
      ctx.fillText('TURN LEDGER', W * 0.5, 140, W - 108);
    }

    // Header bronze double divider with center diamond
    ctx.strokeStyle = '#7E6139';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(46, 178);
    ctx.lineTo(W * 0.5 - 16, 178);
    ctx.moveTo(W * 0.5 + 16, 178);
    ctx.lineTo(W - 46, 178);
    ctx.stroke();
    ctx.fillStyle = '#8E1B16';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 169);
    ctx.lineTo(W * 0.5 + 9, 178);
    ctx.lineTo(W * 0.5, 187);
    ctx.lineTo(W * 0.5 - 9, 178);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 4. Center Vertical-Strip Watermark / Chronological Guidance
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (stagedPolicyCards.length === 0) {
      ctx.strokeStyle = 'rgba(116, 92, 58, 0.24)';
      ctx.lineWidth = 2;
      ctx.setLineDash([11, 9]);
      ctx.strokeRect(66, 356, W - 132, 980);
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(72, 56, 36, 0.56)';
      ctx.font = `bold ${isEn ? 26 : 32}px ${isEn ? LEDGER_FONT_TIMES : LEDGER_FONT_KAITI}`;
      ctx.fillText(
        isEn ? 'POLICY STACK' : '短期政策暂存',
        W * 0.5,
        742,
        W - 156,
      );
      ctx.font = `600 ${isEn ? 20 : 23}px ${isEn ? LEDGER_FONT_TIMES : LEDGER_FONT_KAITI}`;
      ctx.fillStyle = 'rgba(92, 72, 46, 0.5)';
      if (isEn) {
        ctx.fillText('Enacted decrees stack', W * 0.5, 804, W - 156);
        ctx.fillText('top-to-bottom in', W * 0.5, 838, W - 156);
        ctx.fillText('play order', W * 0.5, 872, W - 156);
      } else {
        ctx.fillText('本回合政策公文', W * 0.5, 806, W - 156);
        ctx.fillText('按出牌顺序自上而下', W * 0.5, 844, W - 156);
        ctx.fillText('盖章暂存于此', W * 0.5, 882, W - 156);
      }
    } else if (undoSelecting) {
      ctx.fillStyle = 'rgba(142, 27, 22, 0.085)';
      ctx.fillRect(38, 194, W - 76, footTop - 202);
      ctx.fillStyle = '#7D1914';
      ctx.font = `bold ${isEn ? 18 : 22}px ${isEn ? LEDGER_FONT_TIMES : LEDGER_FONT_SONGTI}`;
      ctx.fillText(
        isEn ? 'CLICK TO CASCADE UNDO' : '点击公文 · 级联撤回后续',
        W * 0.5,
        footTop - 28,
        W - 88,
      );
    }
    ctx.restore();

    // 5. Bottom Live Settlement Tally Strip
    ctx.save();
    ctx.fillStyle = 'rgba(92, 70, 40, 0.055)';
    ctx.fillRect(36, footTop, W - 72, H - footTop - 36);
    ctx.strokeStyle = '#7E6139';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(36, footTop);
    ctx.lineTo(W - 36, footTop);
    ctx.stroke();

    // Aggregate tallies from staged policies + turn player stat deltas
    let totalDamage = 0;
    let totalPDelta = 0;
    const netStats: Stats = { CT: 0, FS: 0, RO: 0 };
    let hasStagedDeltas = false;
    for (const card of stagedPolicyCards) {
      if (typeof card.damageDealt === 'number') totalDamage += card.damageDealt;
      if (typeof card.pDelta === 'number') totalPDelta += card.pDelta;
      if (card.statDeltas) {
        hasStagedDeltas = true;
        netStats.CT += card.statDeltas.CT ?? 0;
        netStats.FS += card.statDeltas.FS ?? 0;
        netStats.RO += card.statDeltas.RO ?? 0;
      }
    }
    if (!hasStagedDeltas && (turnPlayerStatCons || turnPlayerStatGains)) {
      netStats.CT = (turnPlayerStatGains?.CT ?? 0) + (turnPlayerStatCons?.CT ?? 0);
      netStats.FS = (turnPlayerStatGains?.FS ?? 0) + (turnPlayerStatCons?.FS ?? 0);
      netStats.RO = (turnPlayerStatGains?.RO ?? 0) + (turnPlayerStatCons?.RO ?? 0);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#261C12';
    ctx.font = `bold ${isEn ? 24 : 27}px ${isEn ? LEDGER_FONT_TIMES : LEDGER_FONT_SONGTI}`;
    ctx.fillText(
      isEn
        ? `ENACTED: ${stagedPolicyCards.length}`
        : `已签发：${stagedPolicyCards.length} 项公文`,
      W * 0.5,
      footTop + 42,
      W - 88,
    );

    const statParts: string[] = [];
    (['CT', 'FS', 'RO'] as const).forEach((k) => {
      if (netStats[k] !== 0) {
        statParts.push(`${k} ${netStats[k] > 0 ? '+' : ''}${netStats[k]}`);
      }
    });
    const combatParts: string[] = [];
    if (totalDamage > 0) {
      combatParts.push(isEn ? `DMG ${totalDamage}` : `打击 ${totalDamage}`);
    }
    if (totalPDelta !== 0) {
      combatParts.push(`P ${totalPDelta > 0 ? '+' : ''}${totalPDelta}`);
    }
    const line2 =
      [...statParts, ...combatParts].join(' · ') ||
      (isEn ? 'Awaiting decrees' : '待签发短期政策');

    ctx.font = `bold ${isEn ? 20 : 22}px ${LEDGER_FONT_TIMES}`;
    ctx.fillStyle =
      totalPDelta < 0 || totalDamage > 0
        ? '#7D1914'
        : statParts.length > 0
          ? '#1E4335'
          : '#685640';
    ctx.fillText(line2, W * 0.5, footTop + 96, W - 88);

    ctx.font = `600 ${isEn ? 16 : 19}px ${isEn ? LEDGER_FONT_TIMES : LEDGER_FONT_KAITI}`;
    ctx.fillStyle = '#5C4A34';
    ctx.fillText(
      isEn ? 'Clears on End Turn' : '回合末统一清算',
      W * 0.5,
      footTop + 144,
      W - 128,
    );
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Right-Wing Slim Vertical Archival Parchment Settlement Strip (`羊皮纸公文长条`):
 * - Gently curled parchment strip pinned by 4 compact antique-brass corner paperweights
 * - Live canvas-drawn header + bottom tally strip matching exact narrow-strip aspect ratio
 */
const ParchmentSettlementLedger3D: React.FC<{
  lang: LanguageMode;
  stagedPolicyCards: StagedPolicyCard[];
  turnPlayerStatCons?: Stats;
  turnPlayerStatGains?: Stats;
  undoSelecting: boolean;
}> = ({ lang, stagedPolicyCards, turnPlayerStatCons, turnPlayerStatGains, undoSelecting }) => {
  const { sheetGeo, weightsGeo, basesGeo, brassMat, bronzeMat } = useMemo(() => {
    const { width, depth } = PARCHMENT_LEDGER_BOUNDS;
    const geo = new THREE.PlaneGeometry(width, depth, 18, 36);
    geo.rotateX(-Math.PI / 2);

    // Subtle organic paper wave + corner curls pinned down softly at the 4 compact corner paperweights
    const pos = geo.getAttribute('position');
    const hw = width * 0.5;
    const hd = depth * 0.5;
    const pinX = hw - 0.095;
    const pinZ = hd - 0.105;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = x / hw; // [-1..1]
      const nz = z / hd; // [-1..1]
      const edgeX = Math.max(0, Math.abs(nx) - 0.84) / 0.16;
      const edgeZ = Math.max(0, Math.abs(nz) - 0.86) / 0.14;
      const cornerPin = Math.exp(-((Math.abs(x) - pinX) ** 2 + (Math.abs(z) - pinZ) ** 2) * 34);
      const curl = (edgeX * edgeX * 0.0065 + edgeZ * edgeZ * 0.009) * (1 - cornerPin * 0.85);
      const ripple = Math.sin(z * 2.1 + x * 1.4) * 0.0014 * (1 - cornerPin);
      pos.setY(i, Math.max(0, curl + ripple));
    }
    geo.computeVertexNormals();

    // 4 compact sculpted antique-brass corner paperweights sized cleanly for the slim vertical strip
    const brassParts: THREE.BufferGeometry[] = [];
    const bronzeParts: THREE.BufferGeometry[] = [];
    const corners: ReadonlyArray<[number, number]> = [
      [-pinX, -pinZ],
      [pinX, -pinZ],
      [-pinX, pinZ],
      [pinX, pinZ],
    ];
    for (const [cx, cz] of corners) {
      const base = new THREE.CylinderGeometry(0.056, 0.062, 0.015, 24);
      base.translate(cx, 0.01, cz);
      bronzeParts.push(base);

      const collar = new THREE.CylinderGeometry(0.043, 0.052, 0.018, 24);
      collar.translate(cx, 0.026, cz);
      brassParts.push(collar);

      const knob = new THREE.SphereGeometry(0.022, 14, 10);
      knob.scale(1, 0.78, 1);
      knob.translate(cx, 0.045, cz);
      brassParts.push(knob);
    }

    const mergedBrass = mergeGeometries(brassParts, false) ?? new THREE.BoxGeometry(0.01, 0.01, 0.01);
    const mergedBronze = mergeGeometries(bronzeParts, false) ?? new THREE.BoxGeometry(0.01, 0.01, 0.01);
    brassParts.forEach((g) => g.dispose());
    bronzeParts.forEach((g) => g.dispose());

    return {
      sheetGeo: geo,
      weightsGeo: mergedBrass,
      basesGeo: mergedBronze,
      brassMat: new THREE.MeshStandardMaterial({
        color: '#C7A96D',
        roughness: 0.34,
        metalness: 0.78,
        envMapIntensity: 0.72,
      }),
      bronzeMat: new THREE.MeshStandardMaterial({
        color: '#6C5332',
        roughness: 0.48,
        metalness: 0.74,
        envMapIntensity: 0.5,
      }),
    };
  }, []);

  const ledgerKey = useMemo(
    () =>
      `${lang}|${undoSelecting ? 1 : 0}|${stagedPolicyCards
        .map((c) => `${c.playId}:${c.damageDealt ?? 0}:${c.pDelta ?? 0}`)
        .join(',')}|${turnPlayerStatCons?.CT ?? 0},${turnPlayerStatCons?.FS ?? 0},${turnPlayerStatCons?.RO ?? 0}|${turnPlayerStatGains?.CT ?? 0},${turnPlayerStatGains?.FS ?? 0},${turnPlayerStatGains?.RO ?? 0}`,
    [lang, undoSelecting, stagedPolicyCards, turnPlayerStatCons, turnPlayerStatGains],
  );

  const ledgerTex = useMemo(
    () =>
      buildParchmentLedgerTexture(
        lang,
        stagedPolicyCards,
        turnPlayerStatCons,
        turnPlayerStatGains,
        undoSelecting,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ledgerKey],
  );

  useEffect(() => {
    return () => {
      ledgerTex.dispose();
    };
  }, [ledgerTex]);

  useEffect(() => {
    return () => {
      sheetGeo.dispose();
      weightsGeo.dispose();
      basesGeo.dispose();
      brassMat.dispose();
      bronzeMat.dispose();
    };
  }, [sheetGeo, weightsGeo, basesGeo, brassMat, bronzeMat]);

  return (
    <group
      position={[
        PARCHMENT_LEDGER_BOUNDS.centerX,
        PARCHMENT_LEDGER_BOUNDS.y,
        PARCHMENT_LEDGER_BOUNDS.centerZ,
      ]}
    >
      <mesh geometry={sheetGeo} castShadow={false} receiveShadow={false} raycast={NOOP_RAYCAST}>
        <meshStandardMaterial
          map={ledgerTex}
          color="#FFFFFF"
          roughness={0.89}
          metalness={0.02}
          envMapIntensity={0.18}
        />
      </mesh>
      <mesh geometry={basesGeo} material={bronzeMat} castShadow={false} receiveShadow={false} raycast={NOOP_RAYCAST} />
      <mesh geometry={weightsGeo} material={brassMat} castShadow={false} receiveShadow={false} raycast={NOOP_RAYCAST} />
    </group>
  );
};

/**
 * V3 Desk Environment:
 * - Loads refined `desk_environment.glb` (with centered `quota_lamp_console` & 4 glowing `quota_lamp_*`)
 * - Positions the shaded lamp and inkstand on the rear right of the desk
 * - Mounts sculptural `player_hq_crest.glb` cleanly at south edge of the scenario map
 * - Clickable Empty Desk Edge hotzone toggling Overview <-> Tabletop cleanly without drag misfires!
 */
export const DeskEnvironment: React.FC<DeskEnvironmentProps> = ({
  country,
  lang = 'bilingual',
  hideUnitLamp = false,
  lampOn, onPull,
  refundLamp,
  minionPlaysLeft,
  policyPlaysLeft,
  stagedPolicyCards = [],
  turnPlayerStatCons,
  turnPlayerStatGains,
  undoSelecting = false,
  cameraMode = 'overview',
  canToggleCamera = true,
  onToggleCameraMode,
  playerHqHit = null,
  projectedTurnEndNetDamage,
}) => {
  const deskGltf = useGLTF('./assets/models/desk_environment.glb');
  const mapTex = useMemo(() => createCountryMap(country), [country]);
  useEffect(() => () => mapTex.dispose(), [mapTex]);

  const deskScene = useMemo(() => deskGltf.scene.clone(true), [deskGltf.scene]);
  const isEdgeHoveredRef = useRef(false);
  const quotaLampsRef = useRef<{
    minion: THREE.MeshStandardMaterial | null;
    policies: Array<THREE.MeshStandardMaterial | null>;
  }>({ minion: null, policies: [null, null, null] });

  useLayoutEffect(() => {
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
      if (['clipboard_stand','desk_brass_trim','prop_inkwell_glass','prop_inkwell_fluid',
        'prop_fountain_pen','prop_compass_dividers'].includes(obj.name)) {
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
        const [x,y,z] = instrumentLayout.watch;
        obj.position.set(x, y+.09, z);
        obj.rotation.set(-Math.PI/2,0,.25);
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
        mat.color.set('#5E4E42');
        mat.roughness = 0.94;
        mat.roughnessMap = null;
        mat.metalness = 0.01;
        mat.envMapIntensity = 0.05;
        mat.emissive.set('#473A30');
        mat.emissiveIntensity = 0.11;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
          mat.clearcoatRoughness = 1;
          mat.specularIntensity = 0.05;
        }
        mat.needsUpdate = true;
        assignMeshMaterial(obj, mat);
      } else if (/^office_(window_|mullions_|fluted_|sconce_|wall_sconces|side_drapes)/.test(obj.name)) {
        obj.visible = false;
      } else if (obj.name.startsWith('office_')) {
        obj.castShadow = false;
        obj.receiveShadow = true;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          if (obj.name === 'office_ledger_books') {
            mat.color.set('#4E443A');
            mat.emissive.set('#3C3127');
            mat.emissiveIntensity = 0.08;
            mat.roughness = Math.max(mat.roughness, 0.84);
            mat.envMapIntensity = 0.10;
          } else if (obj.name === 'office_bookshelves_wood') {
            mat.color.multiplyScalar(0.41);
            mat.emissive.set('#46382E');
            mat.emissiveIntensity = 0.11;
            mat.roughness = Math.max(mat.roughness, 0.93);
            mat.envMapIntensity = 0.06;
          } else {
            mat.color.multiplyScalar(0.34);
            mat.emissive.set('#3D2B1F');
            mat.emissiveIntensity = 0.08;
            mat.roughness = Math.max(mat.roughness, 0.85);
            mat.envMapIntensity = 0.08;
          }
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
        mat.color.set('#fbf9f3');
        mat.normalMap = null;
        mat.roughnessMap = mat.metalnessMap = null;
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

  useLayoutEffect(() => {
    const domes = new THREE.SphereGeometry(.07,36,20);
    domes.scale(1,.78,1);
    const restore: Array<() => void> = [];
    deskScene.traverse(node => {
      if (node instanceof THREE.Mesh && /^quota_lamp_(minion|policy_\d)$/.test(node.name)) {
        const original = node.geometry;
        node.geometry = domes;
        restore.push(()=>{node.geometry=original;});
      }
    });
    return () => {restore.forEach(fn=>fn());domes.dispose();};
  }, [deskScene]);

  useEffect(() => {
    const lamp = deskScene.getObjectByName('quota_lamp_minion');
    if (lamp) lamp.visible = !hideUnitLamp;
  }, [deskScene, hideUnitLamp]);

  // Drive the 4 centered brass action quota lamps (`quota_lamp_minion` + `quota_lamp_policy_1..3`)
  useEffect(() => {
    const mMat = quotaLampsRef.current.minion;
    if (mMat) {
      const active = minionPlaysLeft > 0;
      mMat.color.set(active ? '#4FA3FF' : '#262C34');
      mMat.emissive.set(active ? '#376785' : '#000000');
      mMat.emissiveIntensity = active ? 0.5 : 0.05;
    }
    quotaLampsRef.current.policies.forEach((pMat, idx) => {
      if (!pMat) return;
      const active = idx < policyPlaysLeft;
      pMat.color.set(active ? '#D9A658' : '#302220');
      pMat.emissive.set(active ? '#A46530' : '#000000');
      pMat.emissiveIntensity = active ? 0.6 : 0.05;
    });
  }, [minionPlaysLeft, policyPlaysLeft, refundLamp, mapTex]);

  const glow = useRef<THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>>(null);
  const relightAge = useRef(0);
  useLayoutEffect(() => { relightAge.current = 0; }, [refundLamp]);
  useFrame((_,dt) => {
    if (!refundLamp || !glow.current) return;
    const mat = quotaLampsRef.current.policies[refundLamp-1];
    if (!mat) return;
    relightAge.current += dt;
    const t = Math.min(1,relightAge.current/.6);
    const pulse = THREE.MathUtils.smoothstep(t,0,.21)*(1-THREE.MathUtils.smoothstep(t,.25,1));
    mat.emissive.set('#ff9e31');
    mat.emissiveIntensity = .42+2.8*pulse;
    glow.current.material.uniforms.strength.value = pulse;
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
      <BankWindow />
      {refundLamp && <mesh ref={glow} position={[-.2+.35*(refundLamp-1),.192,3.24]}
        rotation={[-Math.PI/2,0,0]} raycast={NOOP_RAYCAST} renderOrder={8}>
        <planeGeometry args={[.72,.72]} />
        <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending}
          uniforms={{strength:{value:0}}}
          vertexShader="varying vec2 v; void main(){ v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }"
          fragmentShader="varying vec2 v; uniform float strength; void main(){
            float a=pow(max(0.,1.-2.*length(v-.5)),2.4);
            gl_FragColor=vec4(1.,.58,.13,a*strength);
          }" />
      </mesh>}

      {/* 4 Flat Invisible Desk-Edge Hitbox Planes (8 tris total vs 39,992-tri GLB!) aligned cleanly outside slim parchment strip */}
      <group
        onClick={handleEdgeClick}
        onPointerOver={handleEdgePointerOver}
        onPointerOut={handleEdgePointerOut}
      >
        {(() => {
          const leftSplitX = -3.75;
          const rightSplitX =
            PARCHMENT_LEDGER_BOUNDS.centerX + PARCHMENT_LEDGER_BOUNDS.width * 0.5 + 0.08;
          const deskRightX = 7.13;
          const rightW = deskRightX - rightSplitX;
          const rightCenterX = (rightSplitX + deskRightX) * 0.5;
          const midW = rightSplitX - leftSplitX;
          const midCenterX = (leftSplitX + rightSplitX) * 0.5;
          return [
            // Left strip: X ∈ [-7.33, -3.75], Z ∈ [-3.83, 4.28]
            { key: 'edge-left', pos: [-5.54, 0.014, 0.225], scale: [3.58, 1, 8.11] },
            // Right outer strip (outside slim parchment strip): X ∈ [rightSplitX, 7.13], Z ∈ [-3.83, 4.28]
            { key: 'edge-right', pos: [rightCenterX, 0.014, 0.225], scale: [rightW, 1, 8.11] },
            // Front center strip: X ∈ [-3.75, rightSplitX], Z ∈ [3.15, 4.28]
            { key: 'edge-front', pos: [midCenterX, 0.014, 3.715], scale: [midW, 1, 1.13] },
            // Back center strip: X ∈ [-3.75, rightSplitX], Z ∈ [-3.83, -2.95]
            { key: 'edge-back', pos: [midCenterX, 0.014, -3.39], scale: [midW, 1, 0.88] },
          ] as const;
        })().map((strip) => (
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
      <ArchivalDeskDecor hideUnitLamp={hideUnitLamp} />

      {/* Right-Wing Unrolled Archival Parchment Settlement Sheet (`羊皮纸公文结算台`) */}
      <ParchmentSettlementLedger3D
        lang={lang}
        stagedPolicyCards={stagedPolicyCards}
        turnPlayerStatCons={turnPlayerStatCons}
        turnPlayerStatGains={turnPlayerStatGains}
        undoSelecting={undoSelecting}
      />

      {/* Grounded Soft Contact Shadow Decals (`阴影底片`) — 1 single InstancedMesh draw call */}
      <DeskContactShadowDecals />

      <BankersLamp on={lampOn} onPull={onPull} />

      {/* Sculptural Central Bank Player HQ Crest seated at [-0.10, 0.00, 2.85] */}
      <PlayerHQCrest3D
        hitTrigger={playerHqHit}
        totalIncomingDanger={totalIncomingDanger}
      />
    </group>
  );
};

useGLTF.preload('./assets/models/desk_environment.glb');
useGLTF.preload('./assets/models/player_hq_crest.glb');
