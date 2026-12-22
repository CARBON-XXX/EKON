import type { PracticeView } from '../data/practiceDesk';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { LanguageMode } from '../engine/types';
import { getOrCreateCardTexture } from './CardTextureCache';
import { createConduitArcMaterial, createShieldRippleMaterial } from './shaders';
import type {
  CardActivationTone,
  CardActivationTrigger,
  CardExitMode,
  CardExitTrigger,
  CardFlightStyle,
  CardFlightTrigger,
  ConduitArcTrigger,
  DustBurstMode,
  DustBurstTrigger,
  FloatingNumberTone,
  FloatingNumberTrigger,
  PaperShatterTrigger,
  ShieldFortifyTrigger,
  ShieldRippleTrigger,
} from '../sequencer/types';

export type { CardFlightTrigger, DustBurstTrigger, PaperShatterTrigger };

export interface CardPlayFX3DProps {
  practice?: PracticeView;
  lang: LanguageMode;
  flight: CardFlightTrigger | null;
  cardExit?: CardExitTrigger | null;
  dustBurst: DustBurstTrigger | null;
  paperShatter: PaperShatterTrigger | null;
  conduitArcs?: ConduitArcTrigger[];
  shieldRipple?: ShieldRippleTrigger | null;
  shieldFortify?: ShieldFortifyTrigger | null;
  cardActivations?: CardActivationTrigger[];
  floatingNumbers?: FloatingNumberTrigger[];
  reducedMotion?: boolean;
  sceneResetKey?: string;
  hitstopNonce?: number;
  hitstopDurationMs?: number;
}

const DUST_PARTICLES = 26;
const SHARD_PARTICLES = 28;
const SPARK_PARTICLES = 16;
const SHRED_STRIPS = 12;
const ACTIVATION_POOL_SIZE = 6;
const ACTIVATION_MOTES_PER_BURST = 14;
const TOTAL_ACTIVATION_MOTES = ACTIVATION_POOL_SIZE * ACTIVATION_MOTES_PER_BURST;
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

let cachedActivationRingTex: THREE.CanvasTexture | null = null;

function getActivationRingTexture(): THREE.CanvasTexture {
  if (cachedActivationRingTex) return cachedActivationRingTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // Subtle soft warm radial halo inside the filigree ring
    const grad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(0.76, 'rgba(255, 255, 255, 0.48)');
    grad.addColorStop(0.88, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Outer antique-brass filigree ring
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 5;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.95)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.39, 0, Math.PI * 2);
    ctx.stroke();

    // Inner delicate ledger-seal hairline ring
    ctx.shadowBlur = 4;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.33, 0, Math.PI * 2);
    ctx.stroke();

    // 8 fine archival seal tick accents along the ring perimeter
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * size * 0.31, cy + Math.sin(a) * size * 0.31);
      ctx.lineTo(cx + Math.cos(a) * size * 0.42, cy + Math.sin(a) * size * 0.42);
      ctx.stroke();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedActivationRingTex = tex;
  return tex;
}

function resolveActivationColors(tone: CardActivationTone): { ring: string; mote: string } {
  switch (tone) {
    case 'emerald':
      return { ring: '#6FD4A4', mote: '#BDF5D8' };
    case 'prussian':
      return { ring: '#69B0E6', mote: '#C2E3FA' };
    case 'ivory':
      return { ring: '#F2D696', mote: '#FFF3D1' };
    case 'crimson':
      return { ring: '#EB8350', mote: '#FFD19C' };
    case 'gold':
    default:
      return { ring: '#F0C764', mote: '#FFEBB0' };
  }
}

interface ActivationPoolSlot {
  active: boolean;
  elapsed: number;
  duration: number;
  origin: THREE.Vector3;
  tone: CardActivationTone;
  compact: boolean;
  intensity: number;
}

/**
 * Pooled 6-Slot Tabletop Golden/Brass/Emerald Activation Ripple & Upward Light Motes Engine:
 * - Zero draw calls when idle, 1 batched InstancedMesh for up to 84 fine upward motes
 * - Strictly elevated clear of tabletop felt (0.019), brass rails (0.045), & slim parchment strip (0.045)
 * - Immediate clean purge on `sceneResetKey` change and full GPU disposal on unmount
 */
const CardActivationFXPool: React.FC<{
  activations: CardActivationTrigger[];
  reducedMotion: boolean;
  sceneResetKey?: string;
}> = ({ activations, reducedMotion, sceneResetKey }) => {
  const ringRefs = useRef<Array<THREE.Mesh | null>>(Array(ACTIVATION_POOL_SIZE).fill(null));
  const motesRef = useRef<THREE.InstancedMesh>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const nextEvictRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  const ringTex = useMemo(() => getActivationRingTexture(), []);
  const ringGeo = useMemo(() => new THREE.PlaneGeometry(1.52, 1.52), []);
  const moteGeo = useMemo(() => new THREE.OctahedronGeometry(0.036, 0), []);
  const ringMats = useMemo(
    () =>
      Array.from(
        { length: ACTIVATION_POOL_SIZE },
        () =>
          new THREE.MeshBasicMaterial({
            map: ringTex,
            color: '#F0C764',
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
      ),
    [ringTex],
  );
  const moteMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );

  const poolRef = useRef<ActivationPoolSlot[]>(
    Array.from({ length: ACTIVATION_POOL_SIZE }, () => ({
      active: false,
      elapsed: 0,
      duration: 0.62,
      origin: new THREE.Vector3(),
      tone: 'gold',
      compact: false,
      intensity: 1,
    })),
  );

  const moteSeeds = useMemo(
    () =>
      Array.from({ length: ACTIVATION_MOTES_PER_BURST }, (_, i) => {
        const angle = (i / ACTIVATION_MOTES_PER_BURST) * Math.PI * 2 + (i % 3) * 0.21;
        const radiusFrac = 0.62 + (i % 4) * 0.14;
        return {
          cos: Math.cos(angle) * radiusFrac,
          sin: Math.sin(angle) * radiusFrac,
          lift: 0.48 + (i % 5) * 0.14,
          swayAmp: 0.045 + (i % 3) * 0.022,
          swayFreq: 4.2 + (i % 4) * 1.3,
          phase: i * 1.17,
          size: 0.68 + (i % 4) * 0.18,
          delay: (i % 4) * 0.045,
        };
      }),
    [],
  );

  // Pre-initialize instance matrices & colors on mount so Three.js never recompiles mid-frame
  useLayoutEffect(() => {
    const mesh = motesRef.current;
    if (!mesh) return;
    dummy.position.set(0, -10, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    tempColor.set('#FFEBB0');
    for (let i = 0; i < TOTAL_ACTIVATION_MOTES; i++) {
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tempColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [dummy, tempColor]);

  // Dispose GPU geometries & materials on unmount (shared cached ringTex stays cached)
  useEffect(() => {
    return () => {
      ringGeo.dispose();
      moteGeo.dispose();
      ringMats.forEach((m) => m.dispose());
      moteMat.dispose();
    };
  }, [ringGeo, moteGeo, ringMats, moteMat]);

  // Immediately clear all active bursts on stage reset / mode switch / skipAll
  useEffect(() => {
    seenIdsRef.current.clear();
    for (let s = 0; s < ACTIVATION_POOL_SIZE; s++) {
      poolRef.current[s].active = false;
      const ring = ringRefs.current[s];
      if (ring) ring.visible = false;
      ringMats[s].opacity = 0;
    }
    if (motesRef.current) motesRef.current.visible = false;
  }, [sceneResetKey, ringMats]);

  // Spawn any newly arrived activation triggers into the 6-slot pool
  useEffect(() => {
    if (activations.length === 0) return;
    if (seenIdsRef.current.size > 96) {
      const keep = new Set(activations.map((a) => a.id));
      seenIdsRef.current = keep;
    }
    for (const act of activations) {
      if (seenIdsRef.current.has(act.id)) continue;
      seenIdsRef.current.add(act.id);

      let slotIdx = poolRef.current.findIndex((s) => !s.active);
      if (slotIdx === -1) {
        slotIdx = nextEvictRef.current % ACTIVATION_POOL_SIZE;
        nextEvictRef.current += 1;
      }
      const slot = poolRef.current[slotIdx];
      slot.active = true;
      slot.elapsed = 0;
      slot.duration = Math.max(0.28, (act.durationMs ?? (reducedMotion ? 320 : 620)) / 1000);
      slot.origin.set(...act.pos);
      slot.tone = act.tone;
      slot.compact = Boolean(act.compact);
      slot.intensity = Math.min(1.4, Math.max(0.7, act.intensity ?? 1));
    }
  }, [activations, reducedMotion]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const motes = motesRef.current;
    let anyActive = false;
    let colorDirty = false;

    for (let s = 0; s < ACTIVATION_POOL_SIZE; s++) {
      const slot = poolRef.current[s];
      const ring = ringRefs.current[s];
      const baseIdx = s * ACTIVATION_MOTES_PER_BURST;

      if (!slot.active) {
        if (ring && ring.visible) ring.visible = false;
        continue;
      }

      slot.elapsed += dt;
      const u = Math.min(1, slot.elapsed / slot.duration);
      if (u >= 1) {
        slot.active = false;
        if (ring) ring.visible = false;
        if (motes) {
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          for (let i = 0; i < ACTIVATION_MOTES_PER_BURST; i++) {
            motes.setMatrixAt(baseIdx + i, dummy.matrix);
          }
        }
        continue;
      }

      anyActive = true;
      const easeOut = 1 - Math.pow(1 - u, 2.5);
      const colors = resolveActivationColors(slot.tone);
      const fadeEnv =
        u < 0.12
          ? u / 0.12
          : Math.pow(Math.max(0, 1 - (u - 0.12) / 0.88), 1.55);

      if (ring) {
        const ringY = slot.compact
          ? Math.max(0.056, slot.origin.y - 0.004)
          : Math.max(0.052, slot.origin.y + 0.008);
        const ringScale = reducedMotion
          ? (slot.compact ? 0.62 + Math.sin(u * Math.PI) * 0.1 : 1.02 + Math.sin(u * Math.PI) * 0.16)
          : (slot.compact ? 0.36 + easeOut * 0.56 : 0.56 + easeOut * 1.12) *
            Math.min(1.22, slot.intensity);

        ring.visible = true;
        ring.position.set(slot.origin.x, ringY, slot.origin.z);
        ring.rotation.set(-Math.PI / 2, 0, reducedMotion ? 0 : u * (slot.compact ? 0.32 : 0.45));
        ring.scale.setScalar(ringScale);
        const mat = ringMats[s];
        mat.color.set(colors.ring);
        mat.opacity = Math.min(0.9, fadeEnv * (reducedMotion ? 0.55 : 0.82) * slot.intensity);
      }

      if (motes) {
        tempColor.set(colors.mote);
        const rx = slot.compact ? 0.3 : 0.48;
        const rz = slot.compact ? 0.46 : 0.7;
        const moteLimit = reducedMotion ? 5 : ACTIVATION_MOTES_PER_BURST;

        for (let i = 0; i < ACTIVATION_MOTES_PER_BURST; i++) {
          if (i >= moteLimit) {
            dummy.scale.setScalar(0);
            dummy.updateMatrix();
            motes.setMatrixAt(baseIdx + i, dummy.matrix);
            continue;
          }
          const seed = moteSeeds[i];
          const lu = THREE.MathUtils.clamp((u - seed.delay) / (1 - seed.delay), 0, 1);
          if (lu <= 0 || lu >= 1) {
            dummy.scale.setScalar(0);
            dummy.updateMatrix();
            motes.setMatrixAt(baseIdx + i, dummy.matrix);
            continue;
          }
          const lEase = 1 - Math.pow(1 - lu, 2.2);
          const sway = reducedMotion
            ? 0
            : Math.sin(clock.elapsedTime * seed.swayFreq + seed.phase) * seed.swayAmp * (1 - lu);
          const spread = 1 + lEase * (reducedMotion ? 0.08 : 0.28);
          const yLift = reducedMotion ? 0.18 * lEase : seed.lift * lEase * Math.min(1.25, slot.intensity);
          const twinkle = 0.72 + 0.28 * Math.sin(clock.elapsedTime * 14 + seed.phase);
          const lifeScale = Math.sin(lu * Math.PI) * seed.size * twinkle * (slot.compact ? 0.82 : 1.0);

          dummy.position.set(
            slot.origin.x + seed.cos * rx * spread + sway,
            Math.max(0.065, slot.origin.y + 0.03 + yLift),
            slot.origin.z + seed.sin * rz * spread + sway * 0.65,
          );
          dummy.rotation.set(lu * 3.2 + seed.phase, lu * 4.1, seed.phase);
          dummy.scale.setScalar(Math.max(0.001, lifeScale));
          dummy.updateMatrix();
          motes.setMatrixAt(baseIdx + i, dummy.matrix);
          motes.setColorAt(baseIdx + i, tempColor);
          colorDirty = true;
        }
      }
    }

    if (motes) {
      if (anyActive) {
        motes.visible = true;
        motes.instanceMatrix.needsUpdate = true;
        if (colorDirty && motes.instanceColor) {
          motes.instanceColor.needsUpdate = true;
        }
      } else if (motes.visible) {
        motes.visible = false;
      }
    }
  });

  return (
    <group>
      {ringMats.map((mat, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            ringRefs.current[idx] = el;
          }}
          geometry={ringGeo}
          material={mat}
          visible={false}
          raycast={NOOP_RAYCAST}
          renderOrder={7}
        />
      ))}
      <instancedMesh
        ref={motesRef}
        args={[moteGeo, moteMat, TOTAL_ACTIVATION_MOTES]}
        visible={false}
        frustumCulled={false}
        raycast={NOOP_RAYCAST}
        renderOrder={8}
      />
    </group>
  );
};

const FONT_SONGTI =
  '"Songti SC", "STSong", "Noto Serif SC", "Kaiti SC", "Times New Roman", Georgia, serif';

/**
 * Single Restrained Archival Causality Conduit Thread (P0-2):
 * Slimmer radius, subdued alpha, strictly unified to Crimson Ink / Matte Gold / Prussian Steel Blue!
 */
const ConduitArcMesh: React.FC<{ arc: ConduitArcTrigger }> = ({ arc }) => {
  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const elapsedRef = useRef(0);

  const { geom, mat } = useMemo(() => {
    const start = new THREE.Vector3(...arc.from);
    const end = new THREE.Vector3(...arc.to);
    const mid = start.clone().lerp(end, 0.5);

    const isLightning = arc.style === 'lightning';
    const isHqConduit = arc.style === 'hq_conduit';
    const liftY = isHqConduit
      ? 0.62
      : arc.style === 'golden_surge'
        ? 0.96
        : isLightning
          ? 0.88
          : 0.68;

    const pts: THREE.Vector3[] = [];
    if (isLightning) {
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const p = new THREE.Vector3().lerpVectors(start, end, u);
        p.y += Math.sin(u * Math.PI) * liftY;
        if (i > 0 && i < steps) {
          const jitter = (i % 2 === 0 ? 1 : -1) * 0.18 * Math.sin(u * Math.PI);
          p.x += jitter;
          p.z += jitter * 0.55;
        }
        pts.push(p);
      }
    } else if (isHqConduit) {
      const p1 = start.clone().lerp(end, 0.34);
      p1.y += 0.44;
      p1.z += 0.36;
      const p2 = start.clone().lerp(end, 0.68);
      p2.y += 0.56;
      p2.z -= 0.28;
      pts.push(start, p1, p2, end);
    } else {
      mid.y += liftY;
      pts.push(start, mid, end);
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    // Slim solemn ink/brass thread (zero mobile-game plasma pipe!)
    const radius = isHqConduit
      ? 0.048
      : isLightning
        ? 0.044
        : arc.style === 'golden_surge'
          ? 0.045
          : 0.034;
    const tubeGeom = new THREE.TubeGeometry(curve, isLightning ? 30 : 26, radius, 7, false);
    const shaderMat = createConduitArcMaterial({
      colorA: arc.colorA,
      colorB: arc.colorB,
      alpha: isLightning ? 0.72 : 0.62,
      tailLength: isLightning ? 0.72 : 0.46,
      turbulence: isLightning ? 1.35 : isHqConduit ? 0.85 : 0.55,
    });
    return { geom: tubeGeom, mat: shaderMat };
  }, [arc]);

  matRef.current = mat;

  useEffect(() => {
    elapsedRef.current = 0;
    return () => {
      geom.dispose();
      mat.dispose();
    };
  }, [geom, mat]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    elapsedRef.current += dt;
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = clock.elapsedTime;
      matRef.current.uniforms.uProgress.value = Math.min(
        1.0,
        elapsedRef.current / Math.max(0.15, arc.durationMs / 1000),
      );
    }
  });

  return <mesh geometry={geom} material={mat} renderOrder={8} />;
};

function createFloatingNumberTexture(
  text: string,
  tone: FloatingNumberTone,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 128);
    let fillHex = '#E56355';
    let plateTint = 'rgba(26, 12, 10, 0.76)';
    let borderTint = 'rgba(150, 42, 34, 0.72)';

    if (tone === 'stat_gain' || tone === 'boss_down') {
      fillHex = '#E8CA82';
      plateTint = 'rgba(22, 18, 12, 0.78)';
      borderTint = 'rgba(176, 144, 86, 0.72)';
    } else if (tone === 'shield') {
      fillHex = '#B5D6C4';
      plateTint = 'rgba(14, 24, 22, 0.78)';
      borderTint = 'rgba(128, 166, 146, 0.72)';
    } else if (tone === 'intl') {
      fillHex = '#9CC6E6';
      plateTint = 'rgba(12, 22, 32, 0.8)';
      borderTint = 'rgba(66, 118, 158, 0.78)';
    } else if (tone === 'boss_up') {
      fillHex = '#E97768';
      plateTint = 'rgba(28, 11, 10, 0.8)';
      borderTint = 'rgba(154, 40, 32, 0.76)';
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let fz = text.length > 9 ? 40 : text.length > 6 ? 46 : 52;
    ctx.font = `bold ${fz}px ${FONT_SONGTI}`;
    while (fz > 28 && ctx.measureText(text).width > 446) {
      fz -= 2;
      ctx.font = `bold ${fz}px ${FONT_SONGTI}`;
    }

    const tw = ctx.measureText(text).width;
    const pillW = Math.min(488, tw + 48);
    const pillH = 74;
    const px = (512 - pillW) * 0.5;
    const py = (128 - pillH) * 0.5;

    ctx.fillStyle = plateTint;
    ctx.fillRect(px, py, pillW, pillH);
    ctx.strokeStyle = borderTint;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(px + 1, py + 1, pillW - 2, pillH - 2);

    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(10, 8, 6, 0.92)';
    ctx.lineWidth = 6;
    ctx.strokeText(text, 256, 65);
    ctx.fillStyle = fillHex;
    ctx.fillText(text, 256, 65);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Dignified Archival World-Space Floating Delta Plate (`护盾 +10`, `危机压力 -6`, `通胀控制 -9`)
 */
const FloatingNumberSprite: React.FC<{ item: FloatingNumberTrigger }> = ({ item }) => {
  const spriteRef = useRef<THREE.Sprite>(null);
  const matRef = useRef<THREE.SpriteMaterial>(null);
  const elapsedRef = useRef(0);

  const tex = useMemo(
    () => createFloatingNumberTexture(item.text, item.tone),
    [item.text, item.tone],
  );

  useEffect(() => {
    return () => tex.dispose();
  }, [tex]);

  const isLoss = item.tone === 'damage' || item.tone === 'stat_loss' || item.tone === 'boss_up';

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    elapsedRef.current += dt;
    const u = Math.min(1, elapsedRef.current / 1.22);

    if (spriteRef.current) {
      // Punchy elastic pop-in (0.40 -> 1.28 overshoot -> 1.0 settled) with generous readable hang time
      let pop: number;
      if (u < 0.12) {
        const p = u / 0.12;
        pop = 0.4 + (1 - Math.pow(1 - p, 3)) * 0.88;
      } else if (u < 0.28) {
        const p = (u - 0.12) / 0.16;
        pop = 1.28 - Math.sin(p * Math.PI * 0.5) * 0.28;
      } else {
        pop = 1.0 - Math.max(0, (u - 0.74) / 0.26) * 0.08;
      }
      const yOffset = isLoss
        ? 0.3 * Math.sin(Math.min(1, u * 2.2) * Math.PI * 0.5) - Math.max(0, u - 0.48) * 0.36
        : (1 - Math.pow(1 - u, 2.2)) * 0.82;
      spriteRef.current.position.set(item.pos[0], item.pos[1] + yOffset, item.pos[2]);
      spriteRef.current.scale.set(2.26 * pop, 0.58 * pop, 1);
    }
    if (matRef.current) {
      matRef.current.opacity = u < 0.75 ? 1.0 : Math.max(0, (1 - u) / 0.25);
    }
  });

  return (
    <sprite ref={spriteRef} position={item.pos} scale={[2.05, 0.52, 1]} renderOrder={10}>
      <spriteMaterial
        ref={matRef}
        map={tex}
        transparent
        depthTest={false}
        depthWrite={false}
      />
    </sprite>
  );
};

function resolveDustColor(mode: DustBurstMode | undefined, fallbackColor?: string): string {
  if (fallbackColor) return fallbackColor;
  switch (mode) {
    case 'crimson_ink':
      return '#611411';
    case 'dark_ink':
      return '#221C19';
    case 'ash':
      return '#3F3834';
    case 'prussian_ink':
      return '#264E6E';
    case 'paper_dust':
    default:
      return '#C7B596';
  }
}

/**
 * V3.4 Restrained KARDS x Inscryption Physical VFX Suite:
 * 1. Four distinct card flight physical grammars (`policy`, `pierce`, `unit`, `regime`, `shock`)
 *    100% locked to sequencer `durationMs` & `impactRatio`
 * 2. Matte Paper Dust / Dark Crimson Ink Flecks / Ash Flakes + Optional Shock Ink Wave (ZERO additive neon orbs!)
 * 3. 12-Strip Vertical Paper Shred / Wax Fracture / Orderly Retract / Violent Unchain Exit Animation (0.40s)
 * 4. 18 Curled Burnt-Paper / Metallic Chain Shards
 * 5. Low-Saturation Matte Antique-Brass Heraldic Shield Fortify Frame (ZERO neon rings!)
 * 6. Patinated Steel-Brass Shield Intercept Barrier + Matte Iron Sparks
 * 7. Slim 3-Tone Archival Conduit Threads + Dignified Chinese/English Floating Deltas
 */
export const CardPlayFX3D: React.FC<CardPlayFX3DProps> = ({
  lang,
  practice,
  flight,
  cardExit = null,
  dustBurst,
  paperShatter,
  conduitArcs = [],
  shieldRipple = null,
  shieldFortify = null,
  cardActivations = [],
  floatingNumbers = [],
  reducedMotion = false,
  sceneResetKey,
  hitstopNonce = 0,
  hitstopDurationMs = 0,
}) => {
  const flightMeshRef = useRef<THREE.Mesh>(null);
  const flightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const dustRef = useRef<THREE.InstancedMesh>(null);
  const dustMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const inkWaveRef = useRef<THREE.Mesh>(null);
  const shardRef = useRef<THREE.InstancedMesh>(null);
  const shardMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const shredRef = useRef<THREE.InstancedMesh>(null);
  const shredMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const hexMeshRef = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);
  const fortifyFrameRef = useRef<THREE.Group>(null);
  const hitstopTimerRef = useRef(0);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const hexMat = useMemo(
    () =>
      createShieldRippleMaterial({
        colorPrimary: '#6E8DA4',
        colorRim: '#A88D5B',
        opacity: 0.64,
      }),
    [],
  );

  const flightState = useRef<{
    active: boolean;
    elapsed: number;
    duration: number;
    impactSec: number;
    style: CardFlightStyle;
    from: THREE.Vector3;
    to: THREE.Vector3;
  }>({
    active: false,
    elapsed: 0,
    duration: 0.55,
    impactSec: 0.34,
    style: 'policy',
    from: new THREE.Vector3(),
    to: new THREE.Vector3(),
  });

  const dustState = useRef({
    active: false,
    elapsed: 0,
    duration: 0.46,
    inkWave: false,
    color: '#C7B596',
    origin: new THREE.Vector3(),
  });

  const shardState = useRef({
    active: false,
    elapsed: 0,
    duration: 0.72,
    origin: new THREE.Vector3(),
  });

  const exitState = useRef<{
    active: boolean;
    elapsed: number;
    duration: number;
    mode: CardExitMode;
    origin: THREE.Vector3;
  }>({
    active: false,
    elapsed: 0,
    duration: 0.4,
    mode: 'wax_fracture',
    origin: new THREE.Vector3(),
  });

  const rippleState = useRef({
    active: false,
    elapsed: 0,
    duration: 0.34,
    origin: new THREE.Vector3(),
  });

  const fortifyState = useRef({
    active: false,
    elapsed: 0,
    duration: 0.42,
    origin: new THREE.Vector3(),
  });

  const dustDirs = useMemo(() => {
    return Array.from({ length: DUST_PARTICLES }, (_, i) => {
      const a = (i / DUST_PARTICLES) * Math.PI * 2 + (i % 3) * 0.14;
      const spd = 0.72 + (i % 4) * 0.22;
      return {
        dir: new THREE.Vector3(Math.cos(a) * spd, 0.24 + (i % 3) * 0.14, Math.sin(a) * spd),
        rotSpd: new THREE.Vector3(3 + (i % 4) * 2, 4 + (i % 3) * 2, 5 + (i % 5)),
      };
    });
  }, []);

  const shardSeeds = useMemo(() => {
    return Array.from({ length: SHARD_PARTICLES }, (_, i) => {
      const a = (i / SHARD_PARTICLES) * Math.PI * 2 + (i % 3) * 0.19;
      const spd = 1.05 + (i % 5) * 0.32;
      return {
        vel: new THREE.Vector3(Math.cos(a) * spd, 2.15 + (i % 4) * 0.44, Math.sin(a) * spd),
        rotSpd: new THREE.Vector3(7 + (i % 4) * 3.5, 6 + (i % 3) * 4, 8 + (i % 5) * 2.5),
        scale: 0.72 + (i % 4) * 0.22,
      };
    });
  }, []);

  const shredSeeds = useMemo(() => {
    return Array.from({ length: SHRED_STRIPS }, (_, i) => {
      const frac = (i / (SHRED_STRIPS - 1)) * 2 - 1; // [-1..1] across card width
      return {
        offsetX: frac * 0.46,
        stagger: (i % 4) * 0.035,
        driftX: frac * 0.22 + ((i % 2 === 0 ? 1 : -1) * 0.06),
        dropY: 0.38 + (i % 3) * 0.14,
        twist: (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 3) * 0.45),
      };
    });
  }, []);

  const sparkDirs = useMemo(() => {
    return Array.from({ length: SPARK_PARTICLES }, (_, i) => {
      const a = (i / SPARK_PARTICLES) * Math.PI * 2 + 0.15;
      const spd = 0.92 + (i % 4) * 0.26;
      return new THREE.Vector3(Math.cos(a) * spd, 0.7 + (i % 3) * 0.32, Math.sin(a) * spd);
    });
  }, []);

  const flightGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(1.18, 1.77);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, 1 - uv.getY(i));
    }
    uv.needsUpdate = true;
    return g;
  }, []);

  const flakeGeom = useMemo(() => new THREE.BoxGeometry(1.0, 0.18, 0.72), []);

  const shardGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.16, 0.2, 2, 1);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, Math.abs(pos.getX(i)) * 0.18);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const shredGeom = useMemo(() => new THREE.BoxGeometry(0.085, 1.38, 0.012), []);

  const fortifyMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#9C814E',
        metalness: 0.72,
        roughness: 0.44,
        transparent: true,
        opacity: 0.92,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      flightGeom.dispose();
      flakeGeom.dispose();
      shardGeom.dispose();
      shredGeom.dispose();
      hexMat.dispose();
      fortifyMat.dispose();
    };
  }, [flightGeom, flakeGeom, shardGeom, shredGeom, hexMat, fortifyMat]);

  useEffect(() => {
    if (!flight || flight.nonce === 0) {
      flightState.current.active = false;
      if (flightMeshRef.current) flightMeshRef.current.visible = false;
      return;
    }
    const totalSec = Math.max(0.32, (flight.durationMs ?? 720) / 1000);
    const impactRatio = THREE.MathUtils.clamp(flight.impactRatio ?? 0.56, 0.35, 0.85);
    flightState.current.active = true;
    flightState.current.elapsed = 0;
    flightState.current.duration = totalSec;
    flightState.current.impactSec = totalSec * impactRatio;
    flightState.current.style = flight.flightStyle ?? 'policy';
    flightState.current.from.set(...flight.fromPos);
    flightState.current.to.set(...flight.toPos);

    if (flightMatRef.current) {
      flightMatRef.current.map = getOrCreateCardTexture({
        cardId: flight.cardId,
        practiceFace: practice?.faces[flight.cardId],
        lang,
        stamped: flight.flightStyle !== 'unit' && flight.flightStyle !== 'shock',
      });
      flightMatRef.current.needsUpdate = true;
    }
  }, [flight, lang, practice]);

  useEffect(() => {
    if (!cardExit || cardExit.nonce === 0) {
      exitState.current.active = false;
      if (shredRef.current) shredRef.current.visible = false;
      return;
    }
    exitState.current.active = true;
    exitState.current.elapsed = 0;
    exitState.current.duration = 0.4;
    exitState.current.mode = cardExit.mode;
    exitState.current.origin.set(...cardExit.pos);

    if (shredMatRef.current) {
      if (cardExit.mode === 'orderly_retract') {
        shredMatRef.current.color.set('#3E6787');
        shredMatRef.current.roughness = 0.68;
        shredMatRef.current.metalness = 0.18;
      } else if (cardExit.mode === 'violent_unchain') {
        shredMatRef.current.color.set('#443D39');
        shredMatRef.current.roughness = 0.45;
        shredMatRef.current.metalness = 0.65;
      } else {
        // wax_fracture: crimson-wax seal fracture strips
        shredMatRef.current.color.set('#7A2A22');
        shredMatRef.current.roughness = 0.72;
        shredMatRef.current.metalness = 0.08;
      }
      shredMatRef.current.opacity = 0.94;
    }
  }, [cardExit]);

  useEffect(() => {
    if (!dustBurst || dustBurst.nonce === 0) {
      dustState.current.active = false;
      if (dustRef.current) dustRef.current.visible = false;
      if (inkWaveRef.current) inkWaveRef.current.visible = false;
      return;
    }
    const resolvedColor = resolveDustColor(dustBurst.mode, dustBurst.color);
    dustState.current.active = true;
    dustState.current.elapsed = 0;
    dustState.current.duration = dustBurst.inkWave ? 0.64 : 0.48;
    dustState.current.inkWave = Boolean(dustBurst.inkWave);
    dustState.current.color = resolvedColor;
    dustState.current.origin.set(...dustBurst.pos);

    if (dustMatRef.current) {
      dustMatRef.current.color.set(resolvedColor);
    }
  }, [dustBurst]);

  useEffect(() => {
    if (!paperShatter || paperShatter.nonce === 0) {
      shardState.current.active = false;
      if (shardRef.current) shardRef.current.visible = false;
      return;
    }
    shardState.current.active = true;
    shardState.current.elapsed = 0;
    shardState.current.duration = 0.85;
    shardState.current.origin.set(...paperShatter.pos);

    if (shardMatRef.current) {
      if (paperShatter.metallic) {
        shardMatRef.current.color.set('#56514C');
        shardMatRef.current.roughness = 0.42;
        shardMatRef.current.metalness = 0.72;
        shardMatRef.current.emissive.set('#000000');
        shardMatRef.current.emissiveIntensity = 0;
      } else {
        shardMatRef.current.color.set(paperShatter.burning ? '#B37A48' : '#C8B696');
        shardMatRef.current.roughness = 0.86;
        shardMatRef.current.metalness = 0.04;
        shardMatRef.current.emissive.set(paperShatter.burning ? '#8C2B14' : '#181008');
        shardMatRef.current.emissiveIntensity = paperShatter.burning ? 0.42 : 0.05;
      }
    }
  }, [paperShatter]);

  useEffect(() => {
    if (hitstopNonce > 0 && hitstopDurationMs > 0) {
      hitstopTimerRef.current = Math.min(0.085, hitstopDurationMs / 1000);
    }
  }, [hitstopNonce, hitstopDurationMs]);

  useEffect(() => {
    if (!shieldRipple || shieldRipple.nonce === 0) {
      rippleState.current.active = false;
      if (hexMeshRef.current) hexMeshRef.current.visible = false;
      if (sparksRef.current) sparksRef.current.visible = false;
      return;
    }
    rippleState.current.active = true;
    rippleState.current.elapsed = 0;
    rippleState.current.duration = 0.34;
    rippleState.current.origin.set(...shieldRipple.pos);
    hexMat.uniforms.uShatter.value = shieldRipple.broken ? 1.0 : 0.0;
    hexMat.uniforms.uColorPrimary.value.set(shieldRipple.broken ? '#8E3629' : '#6E8DA4');
  }, [shieldRipple, hexMat]);

  useEffect(() => {
    if (!shieldFortify || shieldFortify.nonce === 0) {
      fortifyState.current.active = false;
      if (fortifyFrameRef.current) fortifyFrameRef.current.visible = false;
      return;
    }
    fortifyState.current.active = true;
    fortifyState.current.elapsed = 0;
    fortifyState.current.duration = 0.42;
    fortifyState.current.origin.set(...shieldFortify.pos);
  }, [shieldFortify]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const inHitstop = hitstopTimerRef.current > 0;
    if (inHitstop) {
      hitstopTimerRef.current = Math.max(0, hitstopTimerRef.current - dt);
    }
    const motionDt = inHitstop ? dt * 0.1 : dt;

    // 1. KARDS x Inscryption 5-Grammar Synchronized Card Flight
    if (flightMeshRef.current) {
      const f = flightState.current;
      if (f.active) {
        f.elapsed += motionDt;
        const uImpact = Math.min(1, f.elapsed / Math.max(0.12, f.impactSec));
        const uAll = Math.min(1, f.elapsed / f.duration);
        flightMeshRef.current.visible = true;

        if (f.style === 'unit' || f.style === 'regime') {
          // KARDS low heavy damped slide (easeOutQuart) straight into slot!
          const easeQuart = 1 - Math.pow(1 - uImpact, 4);
          const lowLift = f.style === 'regime' ? 0.14 : 0.28;
          flightMeshRef.current.position.lerpVectors(f.from, f.to, easeQuart);
          flightMeshRef.current.position.y += Math.sin(uImpact * Math.PI) * lowLift;
          flightMeshRef.current.rotation.set(
            THREE.MathUtils.lerp(-0.55, -Math.PI / 2, easeQuart),
            0,
            (1 - easeQuart) * 0.08,
          );
          flightMeshRef.current.scale.setScalar(
            THREE.MathUtils.lerp(0.92, f.style === 'regime' ? 0.72 : 0.86, easeQuart),
          );
        } else if (f.style === 'shock') {
          // Shock Policy: rise -> tense overhead pause -> sudden brutal tabletop slam!
          if (uImpact < 0.45) {
            const p = uImpact / 0.45;
            const ease = 1 - Math.pow(1 - p, 3);
            flightMeshRef.current.position.lerpVectors(f.from, f.to, ease);
            flightMeshRef.current.position.y = THREE.MathUtils.lerp(f.from.y, 2.35, ease);
            flightMeshRef.current.rotation.set(THREE.MathUtils.lerp(-0.4, -1.18, ease), 0, 0);
            flightMeshRef.current.scale.setScalar(THREE.MathUtils.lerp(1.0, 1.18, ease));
          } else if (uImpact < 0.78) {
            // Brief suspended tension tremor above desk center
            const tremor = Math.sin(f.elapsed * 58) * 0.018;
            flightMeshRef.current.position.set(f.to.x + tremor, 2.35, f.to.z);
            flightMeshRef.current.rotation.set(-1.18, 0, tremor * 0.5);
            flightMeshRef.current.scale.setScalar(1.18);
          } else {
            const p = (uImpact - 0.78) / 0.22;
            const slam = p * p * p * p;
            flightMeshRef.current.position.set(
              f.to.x,
              THREE.MathUtils.lerp(2.35, f.to.y, slam),
              f.to.z,
            );
            flightMeshRef.current.rotation.set(
              THREE.MathUtils.lerp(-1.18, -Math.PI / 2, slam),
              0,
              0,
            );
            flightMeshRef.current.scale.setScalar(THREE.MathUtils.lerp(1.18, 0.94, slam));
          }
        } else {
          // POLICY (crisp center display -> weighted cubic snap) or PIERCE (high arch over enemy frontline)
          const peakY = f.style === 'pierce' ? 2.55 : 1.32;
          if (uImpact < 0.5) {
            const p = uImpact / 0.5;
            const ease = 1 - Math.pow(1 - p, 3);
            flightMeshRef.current.position.lerpVectors(f.from, f.to, ease);
            flightMeshRef.current.position.y += Math.sin(p * Math.PI * 0.5) * peakY;
            flightMeshRef.current.rotation.set(
              THREE.MathUtils.lerp(-0.42, -1.15, ease),
              0,
              (1 - ease) * 0.14,
            );
            flightMeshRef.current.scale.setScalar(THREE.MathUtils.lerp(1.0, 1.07, ease));
          } else if (uImpact < 0.74) {
            // Crisp display beat so player reads enacted card cleanly without dragging
            flightMeshRef.current.position.set(f.to.x, f.to.y + peakY * 0.8, f.to.z);
            flightMeshRef.current.rotation.set(-1.15, 0, 0);
            flightMeshRef.current.scale.setScalar(1.07);
          } else {
            const p = (uImpact - 0.74) / 0.26;
            const drop = p * p * p;
            flightMeshRef.current.position.set(
              f.to.x,
              THREE.MathUtils.lerp(f.to.y + peakY * 0.8, f.to.y, drop),
              f.to.z,
            );
            flightMeshRef.current.rotation.set(
              THREE.MathUtils.lerp(-1.15, -Math.PI / 2, drop),
              0,
              0,
            );
            flightMeshRef.current.scale.setScalar(THREE.MathUtils.lerp(1.07, 0.88, drop));
          }
        }

        if (flightMatRef.current) {
          flightMatRef.current.opacity = uAll > 0.84 ? Math.max(0, (1 - uAll) / 0.16) : 1;
        }
        if (uAll >= 1) {
          f.active = false;
          flightMeshRef.current.visible = false;
        }
      } else {
        flightMeshRef.current.visible = false;
      }
    }

    // 2. Matte Paper Dust / Crimson Ink Flecks / Ash Flakes + Shock Ink Wave (NormalBlending!)
    if (dustRef.current) {
      const d = dustState.current;
      if (d.active) {
        d.elapsed += dt;
        const u = Math.min(1, d.elapsed / d.duration);
        const ease = 1 - Math.pow(1 - u, 2.4);
        dustRef.current.visible = true;
        if (dustMatRef.current) {
          dustMatRef.current.opacity = (1 - u) * 0.78;
        }
        for (let i = 0; i < DUST_PARTICLES; i++) {
          const item = dustDirs[i];
          dummy.position.set(
            d.origin.x + item.dir.x * ease * 1.15,
            Math.max(0.02, d.origin.y + item.dir.y * ease * 0.62 - u * u * 0.35),
            d.origin.z + item.dir.z * ease * 1.15,
          );
          dummy.rotation.set(
            item.rotSpd.x * d.elapsed,
            item.rotSpd.y * d.elapsed,
            item.rotSpd.z * d.elapsed,
          );
          const sc = Math.max(0.001, (0.055 + ease * 0.04) * (1 - u * 0.65));
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          dustRef.current.setMatrixAt(i, dummy.matrix);
        }
        dustRef.current.instanceMatrix.needsUpdate = true;

        if (inkWaveRef.current) {
          if (d.inkWave) {
            inkWaveRef.current.visible = true;
            inkWaveRef.current.position.set(d.origin.x, 0.05, d.origin.z);
            inkWaveRef.current.scale.setScalar(0.48 + ease * 3.15);
            const mat = inkWaveRef.current.material as THREE.MeshBasicMaterial;
            mat.color.set(
              d.color === '#264E6E'
                ? '#2B5B82'
                : d.color === '#C7B596'
                  ? '#B59352'
                  : '#6E1612',
            );
            mat.opacity = (1 - u) * 0.72;
          } else {
            inkWaveRef.current.visible = false;
          }
        }

        if (u >= 1) {
          d.active = false;
          dustRef.current.visible = false;
          if (inkWaveRef.current) inkWaveRef.current.visible = false;
        }
      } else {
        dustRef.current.visible = false;
        if (inkWaveRef.current) inkWaveRef.current.visible = false;
      }
    }

    // 3. 12-Strip Vertical Paper Shred / Ash Dissolve / Orderly Retract / Violent Unchain (0.40s)
    if (shredRef.current) {
      const ex = exitState.current;
      if (ex.active) {
        ex.elapsed += dt;
        const u = Math.min(1, ex.elapsed / ex.duration);
        shredRef.current.visible = true;
        if (shredMatRef.current) {
          shredMatRef.current.opacity = Math.max(0, (1 - u * u) * 0.94);
        }
        for (let i = 0; i < SHRED_STRIPS; i++) {
          const s = shredSeeds[i];
          const localU = THREE.MathUtils.clamp((u - s.stagger) / (1 - s.stagger), 0, 1);
          if (ex.mode === 'orderly_retract') {
            // Smooth calm Prussian-blue slide-retract to right edge
            const ease = 1 - Math.pow(1 - localU, 3);
            dummy.position.set(
              ex.origin.x + s.offsetX + ease * 0.72,
              ex.origin.y + 0.06,
              ex.origin.z,
            );
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(1, Math.max(0.01, 1 - ease * 0.85), 1);
          } else if (ex.mode === 'violent_unchain') {
            // Violent forged-iron snap outward
            dummy.position.set(
              ex.origin.x + s.offsetX + s.driftX * localU * 3.2,
              Math.max(0.04, ex.origin.y + 0.14 + Math.sin(localU * Math.PI) * 0.55),
              ex.origin.z + (i % 2 === 0 ? 1 : -1) * localU * 0.55,
            );
            dummy.rotation.set(
              -Math.PI / 2 + localU * s.twist * 2.2,
              localU * 2.4,
              localU * s.twist * 1.8,
            );
            dummy.scale.setScalar(Math.max(0.01, 1 - localU * 0.85));
          } else {
            // Vertical shred strips peeling downward/outward (`wax_fracture`)
            dummy.position.set(
              ex.origin.x + s.offsetX + s.driftX * localU * 1.15,
              ex.origin.y + 0.18 + (i % 2 === 0 ? 0.12 : -0.08) * localU - localU * localU * s.dropY,
              ex.origin.z + localU * (i % 2 === 0 ? 0.22 : -0.18),
            );
            dummy.rotation.set(
              -Math.PI / 2 + localU * 0.7,
              localU * s.twist * 0.65,
              localU * s.twist * 0.9,
            );
            dummy.scale.set(1 - localU * 0.35, Math.max(0.01, 1 - localU * 0.72), 1);
          }
          dummy.updateMatrix();
          shredRef.current.setMatrixAt(i, dummy.matrix);
        }
        shredRef.current.instanceMatrix.needsUpdate = true;

        if (u >= 1) {
          ex.active = false;
          shredRef.current.visible = false;
        }
      } else {
        shredRef.current.visible = false;
      }
    }

    // 4. 18 Tumbling Curled Paper / Metallic Shards
    if (shardRef.current) {
      const s = shardState.current;
      if (s.active) {
        s.elapsed += dt;
        const t = s.elapsed;
        const u = Math.min(1, t / s.duration);
        shardRef.current.visible = true;
        for (let i = 0; i < SHARD_PARTICLES; i++) {
          const seed = shardSeeds[i];
          const py = Math.max(0.02, s.origin.y + seed.vel.y * t - 3.6 * t * t);
          dummy.position.set(s.origin.x + seed.vel.x * t, py, s.origin.z + seed.vel.z * t);
          dummy.rotation.set(seed.rotSpd.x * t, seed.rotSpd.y * t, seed.rotSpd.z * t);
          dummy.scale.setScalar(Math.max(0.001, seed.scale * (1 - u * 0.75)));
          dummy.updateMatrix();
          shardRef.current.setMatrixAt(i, dummy.matrix);
        }
        shardRef.current.instanceMatrix.needsUpdate = true;
        if (u >= 1) {
          s.active = false;
          shardRef.current.visible = false;
        }
      } else {
        shardRef.current.visible = false;
      }
    }

    // 5. Subdued Patinated Steel-Brass Shield Intercept Barrier + Matte Iron Sparks
    if (hexMeshRef.current && sparksRef.current) {
      const r = rippleState.current;
      if (r.active) {
        r.elapsed += dt;
        const u = Math.min(1, r.elapsed / r.duration);
        hexMeshRef.current.visible = true;
        hexMeshRef.current.position.set(r.origin.x, r.origin.y + 0.28, r.origin.z);
        hexMeshRef.current.scale.setScalar(1.22 + u * 0.42);
        hexMat.uniforms.uTime.value = clock.elapsedTime;
        hexMat.uniforms.uProgress.value = u;

        sparksRef.current.visible = true;
        for (let i = 0; i < SPARK_PARTICLES; i++) {
          const d = sparkDirs[i];
          dummy.position.set(
            r.origin.x + d.x * u * 0.68,
            r.origin.y + 0.16 + d.y * u * 0.56 - u * u * 0.42,
            r.origin.z + d.z * u * 0.68,
          );
          dummy.rotation.set(u * 6, u * 5, i);
          dummy.scale.setScalar(Math.max(0.001, (1 - u) * 0.045));
          dummy.updateMatrix();
          sparksRef.current.setMatrixAt(i, dummy.matrix);
        }
        sparksRef.current.instanceMatrix.needsUpdate = true;

        if (u >= 1) {
          r.active = false;
          hexMeshRef.current.visible = false;
          sparksRef.current.visible = false;
        }
      } else {
        hexMeshRef.current.visible = false;
        sparksRef.current.visible = false;
      }
    }

    // 6. Low-Saturation Matte Antique-Brass Heraldic Guard Frame Rising Around Shield Card
    if (fortifyFrameRef.current) {
      const ft = fortifyState.current;
      if (ft.active) {
        ft.elapsed += dt;
        const u = Math.min(1, ft.elapsed / ft.duration);
        const ease = 1 - Math.pow(1 - u, 3);
        fortifyFrameRef.current.visible = true;
        fortifyFrameRef.current.position.set(
          ft.origin.x,
          ft.origin.y + 0.04 + ease * 0.32,
          ft.origin.z,
        );
        fortifyFrameRef.current.scale.setScalar(1.06 - ease * 0.06);
        fortifyMat.opacity = u < 0.65 ? 0.92 : Math.max(0, ((1 - u) / 0.35) * 0.92);

        if (u >= 1) {
          ft.active = false;
          fortifyFrameRef.current.visible = false;
        }
      } else {
        fortifyFrameRef.current.visible = false;
      }
    }
  });

  return (
    <group>
      {/* Synchronized Flying Card Proxy */}
      <mesh ref={flightMeshRef} geometry={flightGeom} visible={false} renderOrder={6}>
        <meshStandardMaterial
          ref={flightMatRef}
          color="#FFFFFF"
          transparent
          roughness={0.44}
          metalness={0.04}
        />
      </mesh>

      {/* Matte Paper Dust / Crimson Ink Flecks / Ash Flakes (NormalBlending — ZERO magic glow!) */}
      <instancedMesh
        ref={dustRef}
        args={[flakeGeom, undefined, DUST_PARTICLES]}
        visible={false}
        frustumCulled={false}
      >
        <meshStandardMaterial
          ref={dustMatRef}
          color="#C7B596"
          transparent
          opacity={0.75}
          roughness={0.94}
          metalness={0.02}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Matte Expanding Dark Crimson Ink Wave (Shock Policy Slam) */}
      <mesh
        ref={inkWaveRef}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        renderOrder={6}
      >
        <ringGeometry args={[0.36, 0.56, 36]} />
        <meshBasicMaterial
          color="#5C120F"
          transparent
          opacity={0.6}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 12-Strip Vertical Paper Shred / Ash Dissolve / Unchain Exit */}
      <instancedMesh
        ref={shredRef}
        args={[shredGeom, undefined, SHRED_STRIPS]}
        visible={false}
        frustumCulled={false}
      >
        <meshStandardMaterial
          ref={shredMatRef}
          color="#2C2522"
          transparent
          opacity={0.92}
          roughness={0.9}
          metalness={0.05}
        />
      </instancedMesh>

      {/* 18 Tumbling Curled Paper / Metallic Shards */}
      <instancedMesh
        ref={shardRef}
        args={[shardGeom, undefined, SHARD_PARTICLES]}
        visible={false}
        frustumCulled={false}
      >
        <meshStandardMaterial
          ref={shardMatRef}
          color="#C8B696"
          roughness={0.86}
          metalness={0.05}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {/* Subdued Patinated Steel-Brass Shield Intercept Barrier */}
      <mesh
        ref={hexMeshRef}
        rotation={[-Math.PI / 2 + 0.28, 0, 0]}
        material={hexMat}
        visible={false}
        renderOrder={8}
      >
        <planeGeometry args={[1.55, 1.55, 12, 12]} />
      </mesh>

      {/* 14 Matte Cast-Iron Shield Deflection Filings */}
      <instancedMesh
        ref={sparksRef}
        args={[undefined, undefined, SPARK_PARTICLES]}
        visible={false}
        frustumCulled={false}
      >
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#B29E78" metalness={0.7} roughness={0.42} />
      </instancedMesh>

      {/* Low-Saturation Matte Antique-Brass Architectural Shield Guard Frame (NO neon rings!) */}
      <group ref={fortifyFrameRef} visible={false} renderOrder={7}>
        {/* Top & Bottom Horizontal Brass Guard Rails */}
        <mesh position={[0, 0, -0.78]} material={fortifyMat}>
          <boxGeometry args={[1.08, 0.045, 0.055]} />
        </mesh>
        <mesh position={[0, 0, 0.78]} material={fortifyMat}>
          <boxGeometry args={[1.08, 0.045, 0.055]} />
        </mesh>
        {/* Left & Right Vertical Brass Guard Rails */}
        <mesh position={[-0.54, 0, 0]} material={fortifyMat}>
          <boxGeometry args={[0.055, 0.045, 1.56]} />
        </mesh>
        <mesh position={[0.54, 0, 0]} material={fortifyMat}>
          <boxGeometry args={[0.055, 0.045, 1.56]} />
        </mesh>
        {/* Corner Cast-Iron Rivet Bosses */}
        {[
          [-0.54, -0.78],
          [0.54, -0.78],
          [-0.54, 0.78],
          [0.54, 0.78],
        ].map(([cx, cz], i) => (
          <mesh key={i} position={[cx, 0.015, cz]} material={fortifyMat}>
            <boxGeometry args={[0.11, 0.065, 0.11]} />
          </mesh>
        ))}
      </group>

      {/* Pooled Tabletop Golden/Emerald/Prussian Activation Ripples & Upward Light Motes */}
      <CardActivationFXPool
        activations={cardActivations}
        reducedMotion={reducedMotion}
        sceneResetKey={sceneResetKey}
      />

      {/* Slim 3-Tone Archival Causality Conduit Threads */}
      {conduitArcs.map((arc) => (
        <ConduitArcMesh key={arc.id} arc={arc} />
      ))}

      {/* Dignified Localized Floating Delta Plates */}
      {floatingNumbers.map((item) => (
        <FloatingNumberSprite key={item.id} item={item} />
      ))}
    </group>
  );
};
