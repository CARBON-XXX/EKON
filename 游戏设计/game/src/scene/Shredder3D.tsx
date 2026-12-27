import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { CardDef, GameEvent, LanguageMode } from '../engine/types';
import { HAND_LIMIT } from '../engine/reducer';
import { audioDirector } from '../audio/AudioDirector';
import { tableLabel } from '../components/tableLabel';
import { Card3D } from './Card3D';
import { preloadDeskProps, useDeskProps } from './deskProps';
import { ANCHOR_POSITIONS } from './spatialAnchors';
import type { ActiveShredSequence } from './useShredderController';

export interface Shredder3DProps {
  lang: LanguageMode;
  handCount: number;
  handLimit?: number;
  /** True when the player is allowed to arm/use the shredder */
  canDiscard: boolean;
  /** True while armed and waiting for the player to mark/confirm hand cards to shred */
  discarding: boolean;
  /** Number of hand cards currently marked with crimson 'X' awaiting confirmation */
  markedCount?: number;
  /** Active close-up sequential card-feeding choreography state */
  activeSequence?: ActiveShredSequence | null;
  /** Optional practice-mode card face overrides */
  practiceFaces?: Record<string, CardDef>;
  /** Latest CARD_DISCARDED event; drives roller burst, beacon strobe & falling paper confetti */
  discarded?: GameEvent;
  /** Resets accumulated scrap-pile growth when a new stage or match starts */
  resetKey?: string;
  reducedMotion?: boolean;
  onToggleDiscard?: () => void;
}

const LABEL = 'card-shredder';
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

/** Shared transform & part pivots matching scripts/props_shredder.py and build_props.py shade() */
export const SHREDDER_ROT_Y = -0.26;
export const SHREDDER_SCALE = 1.02;
const ROLLER_Y = 0.793;
const ROLLER_FRONT: [number, number, number] = [0, ROLLER_Y, 0.114];
const ROLLER_BACK: [number, number, number] = [0, ROLLER_Y, 0.022];
const SCRAPS_ORIGIN: [number, number, number] = [0, 0.17, 0];
const BEACON_ORIGIN: [number, number, number] = [-0.486, 0.780215, 0.278];
const THROAT_LOCAL_X = -0.02;
const THROAT_LOCAL_Z = 0.068;

const STRIP_COUNT = 36;
const SHRED_DURATION = 0.76;
const FEED_CARD_SCALE = 0.385;

/** World-space Y height of the serrated cutter bite line (used for WebGL local clipping of incoming cards). */
const BLADE_CLIP_WORLD_Y = ANCHOR_POSITIONS.shredder[1] + (ROLLER_Y + 0.012) * SHREDDER_SCALE;

/** World-space position right above the shredder feed throat for card-into-shredder flight animations. */
export function getShredderThroatWorldPos(localY = 0.92): [number, number, number] {
  const [ax, ay, az] = ANCHOR_POSITIONS.shredder;
  const c = Math.cos(SHREDDER_ROT_Y);
  const s = Math.sin(SHREDDER_ROT_Y);
  return [
    ax + (THROAT_LOCAL_X * c + THROAT_LOCAL_Z * s) * SHREDDER_SCALE,
    ay + localY * SHREDDER_SCALE,
    az + (-THROAT_LOCAL_X * s + THROAT_LOCAL_Z * c) * SHREDDER_SCALE,
  ];
}

/** Soft radial glow sprite for the caged crimson Fresnel warning beacon. */
function createBeaconGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 112, 74, 0.95)');
  grad.addColorStop(0.24, 'rgba(255, 44, 18, 0.50)');
  grad.addColorStop(0.56, 'rgba(220, 26, 12, 0.14)');
  grad.addColorStop(1, 'rgba(200, 20, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Draws the front mechanical rolling-drum readout (`06 / 10` — current hand count / max hand limit)
 * onto the 3D cylindrically curved `shredder_counter` drum mesh (a real raised 3D metal `/` bridge sits in the middle).
 */
function drawHandLimitCounter(
  ctx: CanvasRenderingContext2D,
  displayCount: number,
  handLimit: number,
  hot: boolean,
): void {
  const { width: w, height: h } = ctx.canvas;
  const sx = w / 320;
  const sy = h / 96;

  ctx.save();
  ctx.scale(sx, sy);

  // Recessed machined charcoal drum housing
  ctx.fillStyle = '#12110f';
  ctx.fillRect(0, 0, 320, 96);

  const clampedLimit = Math.max(1, Math.min(99, Math.round(handLimit)));
  const clampedCount = Math.max(0, Math.min(99, displayCount));
  const intCount = Math.floor(clampedCount);
  const frac = clampedCount - intCount;

  const limitStr = String(clampedLimit).padStart(2, '0');
  const curStr = String(intCount).padStart(2, '0');
  const nextStr = String(Math.min(99, intCount + 1)).padStart(2, '0');

  const drumW = 58;
  const drumH = 82;
  const drumY = 7;
  const leftSlots = [12, 74] as const;
  const rightSlots = [188, 250] as const;

  const drawDrum = (
    x: number,
    digit: string,
    nextDigit: string,
    rollFrac: number,
    isLeft: boolean,
  ) => {
    const grad = ctx.createLinearGradient(0, drumY, 0, drumY + drumH);
    if (isLeft && hot) {
      grad.addColorStop(0, '#130705');
      grad.addColorStop(0.22, '#3a1912');
      grad.addColorStop(0.5, '#4e2319');
      grad.addColorStop(0.78, '#34150f');
      grad.addColorStop(1, '#130705');
    } else {
      grad.addColorStop(0, '#090807');
      grad.addColorStop(0.22, '#22201c');
      grad.addColorStop(0.5, '#302c26');
      grad.addColorStop(0.78, '#201e1a');
      grad.addColorStop(1, '#090807');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x, drumY, drumW, drumH);

    // Subtle horizontal drum tick hairlines for mechanical realism in close-up
    ctx.fillStyle = 'rgba(255, 245, 220, 0.045)';
    for (let ty = drumY + 10; ty < drumY + drumH - 6; ty += 12) {
      ctx.fillRect(x + 3, ty, drumW - 6, 1);
    }

    ctx.strokeStyle = '#060505';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, drumY, drumW, drumH);

    ctx.fillStyle = 'rgba(240, 228, 202, 0.10)';
    ctx.fillRect(x + 2, drumY + 2, 2, drumH - 4);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 1, drumY + 1, drumW - 2, drumH - 2);
    ctx.clip();

    ctx.font = 'bold 62px "Courier New", "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isLeft ? (hot ? '#ffd8b2' : '#f3e8cb') : '#d2c7ab';

    const cx = x + drumW * 0.5;
    const cy = drumY + drumH * 0.54;
    if (rollFrac > 0.001 && digit !== nextDigit) {
      ctx.fillText(digit, cx, cy - rollFrac * drumH);
      ctx.fillText(nextDigit, cx, cy + (1 - rollFrac) * drumH);
    } else {
      ctx.fillText(digit, cx, cy);
    }
    ctx.restore();
  };

  const tensRoll = curStr[0] !== nextStr[0] ? frac : 0;
  drawDrum(leftSlots[0], curStr[0], nextStr[0], tensRoll, true);
  drawDrum(leftSlots[1], curStr[1], nextStr[1], frac, true);

  // Center brushed-steel divider backing (underneath the raised 3D `/` metal bar)
  ctx.fillStyle = '#2d2b27';
  ctx.fillRect(138, 6, 44, 84);

  drawDrum(rightSlots[0], limitStr[0], limitStr[0], 0, false);
  drawDrum(rightSlots[1], limitStr[1], limitStr[1], 0, false);

  ctx.restore();
}

/**
 * V6.2 High-Precision Irreversible Card Shredder (`props_shredder.*`) mounted on the player's right wing:
 * - Clicking arms hand-shred mode (`discarding`, equivalent to `[D]`), or confirms batch shredding when cards are marked
 * - Front 3D curved rolling-drum window shows live `handCount / handLimit` (e.g. `06 / 10`)
 * - Close-up sequential feeding inserts marked cards one by one straight into the sloped steel hopper, where
 *   a hardware clipping plane at the twin 20-disc serrated cutter shafts chews each card down without distortion
 *   while freshly sliced paper & burgundy ribbons rain into the welded wire-mesh catch basket
 */
export const Shredder3D: React.FC<Shredder3DProps> = ({
  lang,
  handCount,
  handLimit = HAND_LIMIT,
  canDiscard,
  discarding,
  markedCount = 0,
  activeSequence = null,
  practiceFaces,
  discarded,
  resetKey = '',
  reducedMotion = false,
  onToggleDiscard,
}) => {
  const { gl } = useThree();
  const { material, part } = useDeskProps('shredder');
  const en = lang === 'en';

  useEffect(() => {
    gl.localClippingEnabled = true;
  }, [gl]);

  const bladeClipPlanes = useMemo(
    () => [new THREE.Plane(new THREE.Vector3(0, 1, 0), -BLADE_CLIP_WORLD_Y)],
    [],
  );

  const bodyGroupRef = useRef<THREE.Group>(null);
  const frontRollerRef = useRef<THREE.Mesh>(null);
  const backRollerRef = useRef<THREE.Mesh>(null);
  const scrapsRef = useRef<THREE.Mesh>(null);
  const glowRef = useRef<THREE.Sprite>(null);
  const stripsRef = useRef<THREE.InstancedMesh>(null);

  const latest = useRef({
    canDiscard,
    discarding,
    markedCount,
    activeSequence,
    handCount,
    handLimit,
    onToggleDiscard,
  });
  latest.current = {
    canDiscard,
    discarding,
    markedCount,
    activeSequence,
    handCount,
    handLimit,
    onToggleDiscard,
  };

  const motion = useRef({
    hovered: false,
    hoverGlow: 0,
    shredTimer: 0,
    shredCount: 0,
    lastSeq: discarded?.seq ?? -1,
    displayCount: handCount,
    lastDrawnCount: -1,
    lastDrawnHot: false,
    lastDrawnLimit: -1,
    rollerSpeed: 0,
    lampIntensity: 0,
    stripClock: 0,
    stripActiveHold: 0,
  });

  // Reset scrap-pile bump on stage/match reset
  useEffect(() => {
    motion.current.shredCount = 0;
    motion.current.shredTimer = 0;
    motion.current.stripActiveHold = 0;
    motion.current.displayCount = latest.current.handCount;
  }, [resetKey]);

  // Trigger active shred burst whenever a new CARD_DISCARDED event lands
  useEffect(() => {
    if (!discarded || discarded.seq === motion.current.lastSeq) return;
    motion.current.lastSeq = discarded.seq;
    motion.current.shredTimer = SHRED_DURATION;
    motion.current.shredCount = Math.min(10, motion.current.shredCount + 1);
  }, [discarded]);

  const bodyMaterial = useMemo(() => {
    const copy = material.clone();
    copy.emissive.set('#ffb070');
    copy.emissiveMap = copy.map;
    copy.emissiveIntensity = 0;
    return copy;
  }, [material]);
  useEffect(() => () => bodyMaterial.dispose(), [bodyMaterial]);

  // High-res 480x144 live odometer canvas, beacon dome material, halo sprite & falling confetti strips
  const live = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 144;
    const ctx = canvas.getContext('2d')!;
    drawHandLimitCounter(ctx, handCount, handLimit, false);
    const digits = new THREE.CanvasTexture(canvas);
    digits.colorSpace = THREE.SRGBColorSpace;
    digits.flipY = false;
    digits.anisotropy = 4;

    const stripGeo = new THREE.BoxGeometry(0.019, 0.115, 0.004);
    const stripMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.02,
    });

    return {
      ctx,
      digits,
      counterMat: new THREE.MeshStandardMaterial({
        map: digits,
        emissiveMap: digits,
        emissive: '#ffe0b2',
        emissiveIntensity: 0.3,
        roughness: 0.32,
        metalness: 0.14,
      }),
      lampMat: new THREE.MeshStandardMaterial({
        color: '#3c0b07',
        emissive: '#ff2612',
        emissiveIntensity: 0.06,
        roughness: 0.18,
      }),
      glowMat: new THREE.SpriteMaterial({
        map: createBeaconGlowTexture(),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
      stripGeo,
      stripMat,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      live.digits.dispose();
      live.counterMat.dispose();
      live.lampMat.dispose();
      live.glowMat.map?.dispose();
      live.glowMat.dispose();
      live.stripGeo.dispose();
      live.stripMat.dispose();
    },
    [live],
  );

  // Deterministic seed parameters for 36 shredded cardstock strips raining continuously inside the wire basket
  const stripSeeds = useMemo(() => {
    const palette = [
      new THREE.Color('#e6dac0'),
      new THREE.Color('#cfbf9a'),
      new THREE.Color('#ede3cb'),
      new THREE.Color('#86221a'),
      new THREE.Color('#baa985'),
      new THREE.Color('#dfd3b6'),
    ];
    return Array.from({ length: STRIP_COUNT }, (_, i) => {
      const s1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 78.233 + 4.56) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const s3 = Math.sin(i * 39.425 + 7.89) * 43758.5453;
      const r3 = s3 - Math.floor(s3);
      return {
        x: THROAT_LOCAL_X - 0.24 + (i / (STRIP_COUNT - 1)) * 0.48 + (r1 - 0.5) * 0.04,
        z: THROAT_LOCAL_Z - 0.08 + r2 * 0.17,
        phaseOffset: i / STRIP_COUNT + r3 * 0.12,
        speed: 0.65 + r1 * 0.35,
        spinX: (r2 - 0.5) * 12,
        spinZ: (r3 - 0.5) * 10,
        sway: (r1 - 0.5) * 0.085,
        color: palette[i % palette.length],
      };
    });
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const mesh = stripsRef.current;
    if (!mesh) return;
    stripSeeds.forEach((s, i) => {
      mesh.setColorAt(i, s.color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [stripSeeds]);

  const labelText = useMemo(() => {
    if (discarding) {
      if (markedCount > 0) {
        return {
          title: en
            ? `Confirm shred (${markedCount} marked)  [Click / Enter]`
            : `确认粉碎（已选 ${markedCount} 张） [点击 / Enter]`,
          note: en
            ? 'Click here or click a marked card again to shred · Esc to cancel'
            : '点击碎纸机或再次点击已打叉手牌统一粉碎 · Esc 取消',
        };
      }
      return {
        title: en ? 'Cancel shred  [Esc]' : '取消碎牌  [Esc]',
        note: en
          ? 'Hover & click cards to mark [X] (Shift/drag for multi-card) · Click marked card again to confirm'
          : '移至手牌预览打叉，点击标记 [✕]（按住 Shift 或连点可多选），再点一次统一特写粉碎',
      };
    }
    return {
      title: en ? 'Card shredder  [D]' : '手牌碎纸机  [D]',
      note: en
        ? `Shred unwanted hand cards · Irreversible (${handCount}/${handLimit})`
        : `粉碎多余手牌 · 不可撤回（当前手牌 ${handCount}/${handLimit}）`,
    };
  }, [en, discarding, markedCount, handCount, handLimit]);

  useEffect(() => {
    if (!motion.current.hovered || activeSequence) {
      if (activeSequence) tableLabel.hide(LABEL);
      return;
    }
    if (canDiscard || discarding) {
      tableLabel.show(LABEL, labelText.title, labelText.note);
    } else {
      tableLabel.hide(LABEL);
    }
  }, [canDiscard, discarding, activeSequence, labelText]);

  useEffect(
    () => () => {
      tableLabel.hide(LABEL);
      if (document.body.style.cursor === 'pointer') {
        document.body.style.cursor = 'auto';
      }
    },
    [],
  );

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const m = motion.current;
    const now = latest.current;
    const seq = now.activeSequence;

    if (m.shredTimer > 0) {
      m.shredTimer = Math.max(0, m.shredTimer - dt);
    }

    const seqChewing =
      Boolean(seq && seq.phase === 'feeding' && seq.cardProgress >= 0.22 && seq.cardProgress <= 0.96);
    const seqRunning = Boolean(seq);
    const legacyGrind = !seqRunning && m.shredTimer > 0.08 && m.shredTimer < SHRED_DURATION - 0.14;
    const activeGrind = seqChewing || legacyGrind;

    if (activeGrind) {
      m.stripActiveHold = 0.26;
    } else if (m.stripActiveHold > 0) {
      m.stripActiveHold = Math.max(0, m.stripActiveHold - dt);
    }

    // Hover warm-up glow on chassis (suppressed during close-up cinema so natural metal shine dominates)
    const interactive = (now.canDiscard || now.discarding) && !seqRunning;
    m.hoverGlow = THREE.MathUtils.damp(
      m.hoverGlow,
      seqRunning ? 0.12 : m.hovered && interactive ? 1 : now.discarding ? 0.38 : 0,
      14,
      dt,
    );
    bodyMaterial.emissiveIntensity = 0.28 * m.hoverGlow;

    // Smooth rolling-wheel hand-count readout (`XX / 10`)
    const hot =
      seqRunning || now.discarding || m.shredTimer > 0 || now.handCount >= now.handLimit;
    if (reducedMotion) {
      m.displayCount = now.handCount;
    } else {
      const diff = now.handCount - m.displayCount;
      if (Math.abs(diff) < 0.012) {
        m.displayCount = now.handCount;
      } else {
        m.displayCount += Math.sign(diff) * Math.min(Math.abs(diff), dt * 7.5);
      }
    }
    if (
      Math.abs(m.displayCount - m.lastDrawnCount) > 0.008 ||
      hot !== m.lastDrawnHot ||
      now.handLimit !== m.lastDrawnLimit
    ) {
      drawHandLimitCounter(live.ctx, m.displayCount, now.handLimit, hot);
      live.digits.needsUpdate = true;
      m.lastDrawnCount = m.displayCount;
      m.lastDrawnHot = hot;
      m.lastDrawnLimit = now.handLimit;
    }

    // Twin counter-rotating 20-disc serrated steel cutter rollers (pull inward & downward)
    const targetSpeed = reducedMotion
      ? 0
      : activeGrind
        ? 30
        : seq && seq.phase !== 'wind_down'
          ? 16
          : seq && seq.phase === 'wind_down'
            ? 3.2
            : now.discarding
              ? now.markedCount > 0
                ? 8.2
                : 5.8
              : m.hovered && now.canDiscard
                ? 2.1
                : 0;
    m.rollerSpeed = THREE.MathUtils.damp(
      m.rollerSpeed,
      targetSpeed,
      targetSpeed > m.rollerSpeed ? 18 : 6.5,
      dt,
    );
    if (frontRollerRef.current) frontRollerRef.current.rotation.x -= m.rollerSpeed * dt;
    if (backRollerRef.current) backRollerRef.current.rotation.x += m.rollerSpeed * dt;

    // Sloped top-left Fresnel crimson warning beacon + radial halo
    const nearFull = now.handCount >= now.handLimit && now.canDiscard;
    let targetLamp = 0.08;
    if (activeGrind || m.shredTimer > 0) {
      targetLamp = reducedMotion ? 2.5 : 2.15 + 1.5 * Math.max(0, Math.sin(t * 28));
    } else if (seqRunning) {
      targetLamp = reducedMotion ? 2.0 : 1.5 + 1.1 * (0.5 + 0.5 * Math.sin(t * 14));
    } else if (now.discarding) {
      const freq = now.markedCount > 0 ? 11.2 : 7.4;
      targetLamp = reducedMotion ? 1.8 : 1.1 + 1.35 * (0.5 + 0.5 * Math.sin(t * freq));
    } else if (m.hovered && now.canDiscard) {
      targetLamp = 0.95;
    } else if (nearFull) {
      targetLamp = reducedMotion ? 0.65 : 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.8));
    }
    m.lampIntensity = THREE.MathUtils.damp(m.lampIntensity, targetLamp, 14, dt);
    live.lampMat.emissiveIntensity = m.lampIntensity;
    if (glowRef.current) {
      const op = Math.min(0.88, Math.max(0, (m.lampIntensity - 0.2) * 0.34));
      live.glowMat.opacity = op;
      glowRef.current.visible = op > 0.01;
    }

    // Tactile cast-iron motor shudder while chewing cardstock + scrap-pile rise & jostle
    if (bodyGroupRef.current) {
      if (!reducedMotion && activeGrind) {
        bodyGroupRef.current.position.set(
          Math.sin(t * 94) * 0.0042,
          Math.abs(Math.cos(t * 78)) * 0.0032,
          Math.cos(t * 68) * 0.0028,
        );
      } else if (!reducedMotion && (now.discarding || seqRunning)) {
        bodyGroupRef.current.position.set(Math.sin(t * 58) * 0.0011, 0, 0);
      } else {
        bodyGroupRef.current.position.set(0, 0, 0);
      }
    }
    if (scrapsRef.current) {
      const targetRise = Math.min(0.095, m.shredCount * 0.012);
      const jostle = !reducedMotion && activeGrind ? Math.sin(t * 66) * 0.0075 : 0;
      const curY = scrapsRef.current.position.y;
      scrapsRef.current.position.y = THREE.MathUtils.damp(
        curY,
        SCRAPS_ORIGIN[1] + targetRise + jostle,
        9,
        dt,
      );
    }

    // Continuous multi-card shredded ribbon shower inside the welded wire-mesh catch basket
    if (stripsRef.current) {
      const showStrips = !reducedMotion && m.stripActiveHold > 0;
      stripsRef.current.visible = showStrips;
      if (showStrips) {
        m.stripClock += dt * 2.15;
        const fadeOutGlobal = Math.min(1, m.stripActiveHold / 0.14);
        for (let i = 0; i < STRIP_COUNT; i++) {
          const s = stripSeeds[i];
          const p = (m.stripClock * s.speed + s.phaseOffset) % 1;
          const y = 0.485 - p * p * 0.275;
          const x = s.x + Math.sin(p * Math.PI * 2.2 + i) * s.sway;
          const z = s.z + Math.cos(p * Math.PI * 1.7 + i) * 0.028;
          dummy.position.set(x, Math.max(0.205, y), z);
          dummy.rotation.set(s.spinX * p, i * 0.7, s.spinZ * p);
          const lifeFade = (p < 0.12 ? p / 0.12 : p > 0.78 ? (1 - p) / 0.22 : 1) * fadeOutGlobal;
          dummy.scale.set(1, Math.max(0.001, lifeFade), 1);
          dummy.updateMatrix();
          stripsRef.current.setMatrixAt(i, dummy.matrix);
        }
        stripsRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6 || latest.current.activeSequence) return;
    if (!latest.current.canDiscard && !latest.current.discarding) {
      audioDirector.playForbiddenBuzz();
      return;
    }
    audioDirector.unlock();
    latest.current.onToggleDiscard?.();
  };

  return (
    <group
      name="card_shredder"
      position={ANCHOR_POSITIONS.shredder}
      rotation={[0, SHREDDER_ROT_Y, 0]}
      scale={SHREDDER_SCALE}
    >
      <group ref={bodyGroupRef}>
        <mesh
          geometry={part('shredder_body')}
          material={bodyMaterial}
          castShadow
          receiveShadow
          raycast={NOOP_RAYCAST}
        />
        <mesh
          ref={frontRollerRef}
          geometry={part('shredder_roller_front')}
          material={material}
          position={ROLLER_FRONT}
          castShadow
          raycast={NOOP_RAYCAST}
        />
        <mesh
          ref={backRollerRef}
          geometry={part('shredder_roller_back')}
          material={material}
          position={ROLLER_BACK}
          castShadow
          raycast={NOOP_RAYCAST}
        />
        <mesh
          ref={scrapsRef}
          geometry={part('shredder_scraps')}
          material={material}
          position={SCRAPS_ORIGIN}
          receiveShadow
          raycast={NOOP_RAYCAST}
        />
        <group position={BEACON_ORIGIN}>
          <mesh
            geometry={part('shredder_lamp')}
            material={live.lampMat}
            raycast={NOOP_RAYCAST}
          />
          <sprite
            ref={glowRef}
            material={live.glowMat}
            position={[0, 0.09, 0.05]}
            scale={1.35}
            visible={false}
            raycast={NOOP_RAYCAST}
          />
        </group>
        <mesh
          geometry={part('shredder_counter')}
          material={live.counterMat}
          receiveShadow
          raycast={NOOP_RAYCAST}
        />
        <instancedMesh
          ref={stripsRef}
          args={[live.stripGeo, live.stripMat, STRIP_COUNT]}
          visible={false}
          frustumCulled={false}
          raycast={NOOP_RAYCAST}
        />
      </group>

      {/* Close-Up Sequential Card-Into-Hopper Feeding Queue (clipped cleanly at the serrated cutter bite plane!) */}
      {activeSequence && !reducedMotion && (
        <ShredderFeedQueue
          sequence={activeSequence}
          lang={lang}
          practiceFaces={practiceFaces}
          clippingPlanes={bladeClipPlanes}
        />
      )}

      {/* Raycast hitbox */}
      <mesh
        name="shredder_button"
        position={[0, 0.52, 0]}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          motion.current.hovered = true;
          if (latest.current.activeSequence) return;
          if (!latest.current.canDiscard && !latest.current.discarding) return;
          document.body.style.cursor = 'pointer';
          tableLabel.show(LABEL, labelText.title, labelText.note);
          audioDirector.playHover(0.76);
        }}
        onPointerOut={() => {
          motion.current.hovered = false;
          document.body.style.cursor = 'auto';
          tableLabel.hide(LABEL);
        }}
      >
        <boxGeometry args={[1.38, 1.06, 1.04]} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  );
};

/**
 * Renders the queued hand cards in close-up as they stack beside the hopper and feed one after another
 * straight down into the counter-rotating serrated cutter blades without distorting aspect ratio.
 */
const ShredderFeedQueue: React.FC<{
  sequence: ActiveShredSequence;
  lang: LanguageMode;
  practiceFaces?: Record<string, CardDef>;
  clippingPlanes: THREE.Plane[];
}> = ({ sequence, lang, practiceFaces, clippingPlanes }) => {
  const seqRef = useRef(sequence);
  seqRef.current = sequence;

  const total = sequence.items.length;

  return (
    <group name="shredder_feed_queue">
      {sequence.items.map((item, idx) => {
        if (idx < sequence.activeIndex) return null;
        return (
          <Card3D
            key={item.uid}
            cardId={item.cardId}
            practiceFace={practiceFaces?.[item.cardId]}
            lang={lang}
            isHandCard
            disableRaycast
            shredMarkState="marked"
            shredMarkOrder={total > 1 ? item.order : 0}
            clippingPlanes={clippingPlanes}
            position={[THROAT_LOCAL_X, 1.24, THROAT_LOCAL_Z]}
            rotation={[-0.14, 0, 0]}
            scale={FEED_CARD_SCALE}
            flight={(grp) => {
              const cur = seqRef.current;
              const activeIdx = cur.activeIndex;
              if (idx < activeIdx) {
                grp.scale.setScalar(0.0001);
                return true;
              }

              // Staging deck pose just upper-left of the brushed-steel hopper mouth
              const queueRank = idx - activeIdx;
              const waitX = -0.38 - Math.min(4, Math.max(0, queueRank - 1)) * 0.055;
              const waitY = 1.26 + Math.min(4, Math.max(0, queueRank - 1)) * 0.036;
              const waitZ = 0.22 - Math.min(4, Math.max(0, queueRank - 1)) * 0.032;

              if (cur.phase === 'zoom_in') {
                // Smoothly gather above the hopper while the camera glides into close-up
                const targetX = idx === 0 ? THROAT_LOCAL_X - 0.14 : waitX;
                const targetY = idx === 0 ? 1.28 : waitY;
                const targetZ = idx === 0 ? THROAT_LOCAL_Z + 0.06 : waitZ;
                grp.position.set(targetX, targetY, targetZ);
                grp.rotation.set(-0.16, idx === 0 ? 0.04 : 0.14, idx === 0 ? 0.03 : 0.08);
                grp.scale.setScalar(FEED_CARD_SCALE);
                return true;
              }

              if (idx > activeIdx) {
                // Waiting cards step smoothly toward the hopper lip as the active card feeds down
                const stepUp = THREE.MathUtils.smoothstep(cur.cardProgress, 0.35, 0.95);
                const nextRank = Math.max(0, queueRank - 1);
                const nx =
                  nextRank === 0
                    ? THROAT_LOCAL_X - 0.16
                    : -0.38 - Math.min(4, nextRank - 1) * 0.055;
                const ny =
                  nextRank === 0 ? 1.28 : 1.26 + Math.min(4, nextRank - 1) * 0.036;
                const nz =
                  nextRank === 0
                    ? THROAT_LOCAL_Z + 0.06
                    : 0.22 - Math.min(4, nextRank - 1) * 0.032;
                grp.position.set(
                  THREE.MathUtils.lerp(waitX, nx, stepUp),
                  THREE.MathUtils.lerp(waitY, ny, stepUp),
                  THREE.MathUtils.lerp(waitZ, nz, stepUp),
                );
                grp.rotation.set(
                  -0.16,
                  THREE.MathUtils.lerp(0.14, 0.05, stepUp),
                  THREE.MathUtils.lerp(0.08, 0.03, stepUp),
                );
                grp.scale.setScalar(FEED_CARD_SCALE);
                return true;
              }

              // Active feeding card (idx === activeIdx)
              const p = cur.cardProgress;
              if (p <= 0.26) {
                // Stage A: Center over hopper throat and drop bottom edge cleanly onto the serrated roller nip
                const u = THREE.MathUtils.smoothstep(p, 0, 0.26);
                const fromX = THROAT_LOCAL_X - 0.14;
                const fromY = 1.28;
                const fromZ = THROAT_LOCAL_Z + 0.06;
                grp.position.set(
                  THREE.MathUtils.lerp(fromX, THROAT_LOCAL_X, u),
                  THREE.MathUtils.lerp(fromY, 1.155, u) + 0.035 * Math.sin(u * Math.PI),
                  THREE.MathUtils.lerp(fromZ, THROAT_LOCAL_Z - 0.008, u),
                );
                grp.rotation.set(
                  THREE.MathUtils.lerp(-0.16, -0.14, u),
                  THREE.MathUtils.lerp(0.04, 0, u),
                  THREE.MathUtils.lerp(0.03, 0, u),
                );
                grp.scale.setScalar(FEED_CARD_SCALE);
              } else {
                // Stage B: Counter-rotating hooked cutter teeth bite and draw the card down along the -0.14 rad chute angle;
                // bladeClipPlanes cleanly slices away everything below ROLLER_Y with zero aspect distortion!
                const feed = THREE.MathUtils.clamp((p - 0.26) / 0.74, 0, 1);
                const bite = THREE.MathUtils.clamp(
                  feed + 0.02 * Math.sin(feed * Math.PI * 10) * (1 - feed * 0.5),
                  0,
                  1,
                );
                const travel = bite * 0.76;
                const jitter = Math.sin(feed * 115) * 0.0042 * (1 - feed * 0.35);
                grp.position.set(
                  THROAT_LOCAL_X + jitter,
                  1.155 - travel,
                  THROAT_LOCAL_Z - 0.008 - travel * Math.sin(0.14),
                );
                grp.rotation.set(-0.14, 0, jitter * 1.8);
                grp.scale.setScalar(FEED_CARD_SCALE);
              }
              return true;
            }}
          />
        );
      })}
    </group>
  );
};

preloadDeskProps('shredder');
