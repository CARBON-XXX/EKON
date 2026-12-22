import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Stats, StatKey } from '../engine/types';
import { createCandleFlameMaterial } from './shaders';
import {
  computeDialRollDurationMs,
  computeSilentDialRollDurationMs,
  createPedestalPanelTexture,
  drawPedestalPanelCanvas,
} from './PedestalCanvasTexture';
import { Flywheel, createSteam, fitEngineDeck } from './FactoryActivity';
import { STATUE_LAYOUT } from './spatialAnchors';
import { audioDirector } from '../audio/AudioDirector';
import type { SequencerSpeed, StatuePulsesMap, StatuePulseTrigger } from '../sequencer/types';

export type VitalDialMode = 'silent_quick' | 'ceremonial';

export interface VitalPedestalsProps {
  stats: Stats;
  visibleStats?: readonly StatKey[];
  costPreview: Partial<Stats>;
  dangerStats: StatKey[];
  statuePulse?: StatuePulseTrigger | null;
  statuePulses?: StatuePulsesMap | null;
  projectedTurnEndNetDamage?: Stats;
  reducedMotion?: boolean;
  sequencerSpeed?: SequencerSpeed;
  /** 'silent_quick': fast smooth silent drum update (play/undo); 'ceremonial': full mechanical ratchet + latch roll */
  dialMode?: VitalDialMode;
  /** True while already inspecting the dedicated statues close-up view (enables 3-click inspection & prevents exit) */
  isStatuesView?: boolean;
  /** True during loading/initialization screens: directly sets values with zero roll animation or sound */
  silentInit?: boolean;
  /** Changes on stage/mode/attract reset or pre-settlement baseline align so wheels snap silently */
  silentResetKey?: string;
  /** Fires when user clicks any 3D statue pedestal to inspect in dedicated Statue Close-Up */
  onClickStatue?: (stat: StatKey) => void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;

const BARS_PER_TIER = 10;
const INGOT_COUNT = 100;
const barCount = (fs: number) => THREE.MathUtils.clamp(Math.round(fs), 0, INGOT_COUNT);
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

// Preserve the GLB relief and wood grain. The score belongs on the printed dial only.
function useDeskFinish(scene: THREE.Group) {
  useLayoutEffect(() => {
    const restore: Array<() => void> = [];
    scene.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
      const key = mesh.name;
      const nickel = ['pedestal_brass_fillets', 'alarm_bulb', 'ruler_ticks', 'cut_preview_ring'].includes(key);
      const glass = key.startsWith('window_group_') || key === 'factory_skylight_glass';
      const brick = key === 'factory_brick_walls' || key === 'factory_brick_trim';
      const stone = key === 'factory_stone_plinth';
      if (!nickel && !glass && !brick && !stone && key !== 'candle_wax_mesh') return;
      const original = mesh.material;
      const mat = original.clone();
      mat.emissive.set(0);
      mat.emissiveIntensity = 0;
      if (nickel || glass) {
        mat.map = null;
        mat.metalnessMap = mat.roughnessMap = null;
        mat.color.set(nickel ? '#E5E3D9' : '#9f8b72');
        mat.metalness = nickel ? 0.65 : 0.1;
        mat.roughness = nickel ? 0.34 : 0.39;
      }
      if (stone) {
        mat.color.set('#aaa9ac');
        mat.normalScale.setScalar(.45);
      }
      if (brick) {
        mat.color.set(key === 'factory_brick_walls' ? '#965443' : '#834939');
        mat.metalness = 0;
        mat.roughness = .88;
        mat.metalnessMap = mat.roughnessMap = null;
        mat.normalScale.setScalar(.26);
        // Separate red clay from neutral mortar in the original texture.
        mat.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
            #ifdef USE_MAP
              vec3 sampleRGB = texture2D(map, vMapUv).rgb;
              float kiln = smoothstep(.20, .59, sampleRGB.r);
              float mortar = smoothstep(.085, .245, sampleRGB.g);
              vec3 clay = mix(vec3(.77,.78,.83), vec3(1.20,1.16,1.12), kiln);
              diffuseColor.rgb *= mix(clay, vec3(1.04,1.57,1.65), mortar);
            #endif
          `);
        };
        mat.customProgramCacheKey = () => 'factoryFiredRedClay';
      }
      mesh.material = mat;
      restore.push(() => {
        mesh.material = original;
        mat.dispose();
      });
    });
    return () => restore.forEach(undo => undo());
  }, [scene]);
}

const PedestalBase: React.FC<{
  stat: StatKey;
  value: number;
  cost: number;
  isDanger: boolean;
  incomingDamage: number;
  pulseNonce: number;
  pulseDelta: number;
  reducedMotion?: boolean;
  sequencerSpeed?: SequencerSpeed;
  dialMode?: VitalDialMode;
  isStatuesView?: boolean;
  silentInit?: boolean;
  silentResetKey?: string;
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
  reducedMotion = false,
  sequencerSpeed = 1,
  dialMode = 'ceremonial',
  isStatuesView = false,
  silentInit = false,
  silentResetKey = '',
  position,
  riserHeight,
  rotationY,
  onClickStatue,
  children,
}) => {
  const gltf = useGLTF('./assets/models/pedestal_quantized.glb');
  const pedestalScene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  useDeskFinish(pedestalScene);
  const rootRef = useRef<THREE.Group>(null);
  const pulseTimer = useRef(0);
  const lastPulseDelta = useRef(0);
  const lastPulseNonceRef = useRef(pulseNonce);
  const inspectShakeTimer = useRef(0);
  const tapNudgeTimer = useRef(0);
  const inspectClicksRef = useRef({ count: 0, lastAtMs: -Infinity, cooldownUntilMs: -Infinity });
  const lastSilentKeyRef = useRef(silentResetKey);
  const metaRef = useRef({ cost, incomingDamage, isDanger });
  metaRef.current = { cost, incomingDamage, isDanger };

  useEffect(() => {
    if (!isStatuesView) {
      inspectClicksRef.current = { count: 0, lastAtMs: -Infinity, cooldownUntilMs: -Infinity };
    }
  }, [isStatuesView]);

  // Mechanical rolling-wheel animation state (supports both 'silent_quick' and full 'ceremonial' modes)
  const rollRef = useRef({
    startVal: value,
    targetVal: value,
    currentVal: value,
    prevVal: value,
    elapsed: 0,
    duration: 0,
    rolling: false,
    isSilent: false,
    direction: 1 as 1 | -1,
    totalSteps: 0,
    stepsCrossed: 0,
    lastIntCrossed: Math.round(value),
    glowTimer: 0,
    glowDuration: 0.4,
    glowSign: 0,
    ratchetKick: 0,
  });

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
    if (pulseNonce === lastPulseNonceRef.current) return;
    lastPulseNonceRef.current = pulseNonce;
    if (pulseNonce > 0 && dialMode !== 'silent_quick') {
      pulseTimer.current = 0.58;
      lastPulseDelta.current = pulseDelta;
      // Also trigger a crisp directional bezel flash even when wheel value stays deferred!
      const r = rollRef.current;
      if (!r.rolling && pulseDelta !== 0) {
        r.glowDuration = 0.48;
        r.glowTimer = 0.48;
        r.glowSign = pulseDelta > 0 ? 1 : -1;
      }
    }
  }, [pulseNonce, pulseDelta, dialMode]);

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
        mat.emissive.set(0);
        mat.emissiveMap = null;
        mat.emissiveIntensity = 0;
        mat.roughness = 0.69;
        mat.metalness = 0.02;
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
  }, [pedestalScene, panelTexBundle]);

  // Trigger magnitude-scaled mechanical wheel roll when stat value changes (direct silent .set() on loading/init/reset!)
  useEffect(() => {
    const r = rollRef.current;
    const clampedNext = THREE.MathUtils.clamp(value, 0, 100);

    if (silentInit || lastSilentKeyRef.current !== silentResetKey) {
      lastSilentKeyRef.current = silentResetKey;
      r.startVal = clampedNext;
      r.targetVal = clampedNext;
      r.currentVal = clampedNext;
      r.prevVal = clampedNext;
      r.elapsed = 0;
      r.duration = 0;
      r.rolling = false;
      r.isSilent = true;
      r.glowTimer = 0;
      r.glowSign = 0;
      r.ratchetKick = 0;
      r.lastIntCrossed = Math.round(clampedNext);
      drawPedestalPanelCanvas(panelTexBundle.canvas, {
        stat,
        value: clampedNext,
        costPreview: cost,
        incomingDamage,
        isDanger,
        rollVelocity: 0,
        rollTone: 0,
      });
      panelTexBundle.texture.needsUpdate = true;
      return;
    }

    if (Math.abs(clampedNext - r.targetVal) < 0.01) {
      // Static metadata update (costPreview / incomingDamage / isDanger) without changing wheel value
      if (!r.rolling) {
        drawPedestalPanelCanvas(panelTexBundle.canvas, {
          stat,
          value: r.currentVal,
          costPreview: cost,
          incomingDamage,
          isDanger,
        });
        panelTexBundle.texture.needsUpdate = true;
      }
      return;
    }

    const delta = clampedNext - r.currentVal;
    const absDelta = Math.abs(delta);
    const dir: 1 | -1 = delta >= 0 ? 1 : -1;
    const totalSteps = Math.max(1, Math.round(absDelta));
    const isSilent = dialMode === 'silent_quick';

    if (reducedMotion) {
      r.startVal = clampedNext;
      r.targetVal = clampedNext;
      r.currentVal = clampedNext;
      r.prevVal = clampedNext;
      r.rolling = false;
      r.isSilent = isSilent;
      r.glowTimer = 0;
      r.ratchetKick = 0;
      r.lastIntCrossed = Math.round(clampedNext);
      drawPedestalPanelCanvas(panelTexBundle.canvas, {
        stat,
        value: clampedNext,
        costPreview: cost,
        incomingDamage,
        isDanger,
      });
      panelTexBundle.texture.needsUpdate = true;
      if (!isSilent) {
        audioDirector.playDialLatch({
          stat,
          delta: dir * totalSteps,
          finalValue: Math.round(clampedNext),
        });
      }
      return;
    }

    // Magnitude-adaptive spin duration synced with sequencerSpeed (1x / 2x)
    const speedDiv = sequencerSpeed === 2 ? 2 : 1;
    const duration = isSilent
      ? computeSilentDialRollDurationMs(absDelta) / (1000 * speedDiv)
      : computeDialRollDurationMs(absDelta) / (1000 * speedDiv);

    r.startVal = r.currentVal;
    r.targetVal = clampedNext;
    r.elapsed = 0;
    r.duration = duration;
    r.rolling = true;
    r.isSilent = isSilent;
    r.direction = dir;
    r.totalSteps = totalSteps;
    r.stepsCrossed = 0;
    r.lastIntCrossed = dir > 0 ? Math.floor(r.currentVal) : Math.ceil(r.currentVal);
    r.glowDuration = duration + (isSilent ? 0.14 : 0.36) / speedDiv;
    r.glowTimer = r.glowDuration;
    r.glowSign = dir;
    if (isSilent) {
      r.ratchetKick = 0;
    } else {
      // Clear any lingering overview hit-pulse so close-up dial settlement is purely numerical
      pulseTimer.current = 0;
    }
  }, [
    panelTexBundle,
    stat,
    value,
    cost,
    incomingDamage,
    isDanger,
    reducedMotion,
    sequencerSpeed,
    dialMode,
    silentInit,
    silentResetKey,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;

    const speedMult = sequencerSpeed === 2 ? 2 : 1;
    if (pulseTimer.current > 0) {
      pulseTimer.current = Math.max(0, pulseTimer.current - dt * speedMult);
    }
    if (inspectShakeTimer.current > 0) {
      inspectShakeTimer.current = Math.max(0, inspectShakeTimer.current - dt);
    }
    if (tapNudgeTimer.current > 0) {
      tapNudgeTimer.current = Math.max(0, tapNudgeTimer.current - dt);
    }

    // Drive continuous 3D rolling-wheel counter canvas + progressive ratchet ticks (ceremonial only)
    const r = rollRef.current;
    if (r.rolling) {
      r.elapsed += dt;
      const u = Math.min(1, r.elapsed / Math.max(0.06, r.duration));
      const prevVal = r.currentVal;
      const targetInt = Math.round(r.targetVal);
      let nextVal: number;

      if (r.isSilent) {
        // Silent quick glide during player card play / undo: zero audio ticks, zero latch, zero violent kick
        const easeOut = 1 - Math.pow(1 - u, 3);
        nextVal = u >= 1 ? r.targetVal : r.startVal + (r.targetVal - r.startVal) * easeOut;
        r.ratchetKick = 0;
      } else {
        if (u < 0.93) {
          // Weighted mechanical flywheel S-curve: deliberate SLOW startup -> brisk FAST mid-spin -> weighty SLOW wind-down
          const p = u / 0.93;
          const easeCubic = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          const easeQuint = p < 0.5 ? 16 * Math.pow(p, 5) : 1 - Math.pow(-2 * p + 2, 5) / 2;
          const easeSlowFastSlow = easeCubic * 0.35 + easeQuint * 0.65;
          const smoothVal = r.startVal + (r.targetVal - r.startVal) * easeSlowFastSlow;

          // Mechanical Ratchet-Tooth Engagement (棘轮啮合步进感)
          const slowEngagement = 1 - Math.sin(p * Math.PI) * 0.68;
          const toothMod = 0.088 * slowEngagement;
          const rawStepped = smoothVal - Math.sin(smoothVal * Math.PI * 2) * toothMod;
          nextVal =
            r.direction > 0
              ? Math.min(r.targetVal, Math.max(r.startVal, rawStepped))
              : Math.max(r.targetVal, Math.min(r.startVal, rawStepped));
        } else if (u < 1) {
          // Crisp mechanical pawl detent lock-in (tiny overshoot then solid snap into resting notch)
          const p = (u - 0.93) / 0.07;
          const overshootAmt = Math.min(0.14, 0.06 + r.totalSteps * 0.005);
          nextVal = THREE.MathUtils.clamp(
            r.targetVal + Math.sin(p * Math.PI) * overshootAmt * r.direction,
            0,
            100,
          );
        } else {
          nextVal = r.targetVal;
        }

        // Detect every integer digit crossed along the drum -> fire mechanical ratchet click + pedestal micro-kick!
        if (r.direction > 0) {
          const crossed = Math.floor(nextVal + 0.0001);
          if (crossed > r.lastIntCrossed && crossed < targetInt) {
            r.stepsCrossed += crossed - r.lastIntCrossed;
            r.lastIntCrossed = crossed;
            r.ratchetKick = 1.0;
            audioDirector.playDialTick({
              stat,
              stepIndex: r.stepsCrossed,
              totalSteps: r.totalSteps,
              direction: 1,
              currentValue: nextVal,
            });
          }
        } else {
          const crossed = Math.ceil(nextVal - 0.0001);
          if (crossed < r.lastIntCrossed && crossed > targetInt) {
            r.stepsCrossed += r.lastIntCrossed - crossed;
            r.lastIntCrossed = crossed;
            r.ratchetKick = 1.0;
            audioDirector.playDialTick({
              stat,
              stepIndex: r.stepsCrossed,
              totalSteps: r.totalSteps,
              direction: -1,
              currentValue: nextVal,
            });
          }
        }

        if (r.ratchetKick > 0) {
          r.ratchetKick = Math.max(0, r.ratchetKick - dt * 15);
        }
      }

      const velocity = (nextVal - prevVal) / Math.max(0.004, dt);
      r.prevVal = prevVal;
      r.currentVal = nextVal;

      if (r.glowTimer > 0) {
        r.glowTimer = Math.max(0, r.glowTimer - dt);
      }
      const glowStrength = r.glowDuration > 0 ? r.glowTimer / r.glowDuration : 0;

      if (u >= 1) {
        r.rolling = false;
        r.currentVal = r.targetVal;
        r.lastIntCrossed = targetInt;
        if (!r.isSilent) {
          r.ratchetKick = 1.35;
          audioDirector.playDialLatch({
            stat,
            delta: r.direction * r.totalSteps,
            finalValue: targetInt,
          });
        }
      }

      const meta = metaRef.current;
      drawPedestalPanelCanvas(panelTexBundle.canvas, {
        stat,
        value: r.currentVal,
        costPreview: meta.cost,
        incomingDamage: meta.incomingDamage,
        isDanger: meta.isDanger,
        rollVelocity: u >= 1 ? 0 : velocity,
        rollTone: r.glowSign * glowStrength * (r.isSilent ? 0.45 : 1),
      });
      panelTexBundle.texture.needsUpdate = true;
    } else if (r.glowTimer > 0) {
      r.glowTimer = Math.max(0, r.glowTimer - dt);
      const glowStrength = r.glowDuration > 0 ? r.glowTimer / r.glowDuration : 0;
      const meta = metaRef.current;
      drawPedestalPanelCanvas(panelTexBundle.canvas, {
        stat,
        value: r.currentVal,
        costPreview: meta.cost,
        incomingDamage: meta.incomingDamage,
        isDanger: meta.isDanger,
        rollVelocity: 0,
        rollTone: r.glowSign * glowStrength,
      });
      panelTexBundle.texture.needsUpdate = true;
    }

    // Decay per-tooth mechanical ratchet kick cleanly even right after final latch
    if (!r.rolling && r.ratchetKick > 0) {
      r.ratchetKick = Math.max(0, r.ratchetKick - dt * 14);
    }

    // Physical pedestal vibration + rocking tremor on damage/cost, proud hydraulic pulse on gains,
    // plus crisp per-tooth mechanical ratchet micro-jolt & 3-click close-up inspection tremor!
    if (rootRef.current) {
      const kickY = !reducedMotion && r.ratchetKick > 0 ? r.ratchetKick * 0.011 * r.direction : 0;
      const kickRotX = !reducedMotion && r.ratchetKick > 0 ? r.ratchetKick * 0.012 * -r.direction : 0;

      // Subtle tactile elastic tremor when triggered via 3 rapid clicks in Statues Close-Up view
      let inspectX = 0;
      let inspectY = 0;
      let inspectZ = 0;
      let inspectRotZ = 0;
      let inspectRotX = 0;
      if (!reducedMotion && inspectShakeTimer.current > 0) {
        const u = inspectShakeTimer.current / 0.42;
        const env = u * u;
        inspectX = Math.sin(t * 72) * 0.018 * env;
        inspectY = Math.sin((1 - u) * Math.PI) * 0.016 * u;
        inspectZ = Math.cos(t * 58) * 0.011 * env;
        inspectRotZ = Math.sin(t * 64) * 0.024 * env;
        inspectRotX = Math.cos(t * 52) * 0.014 * env;
      } else if (!reducedMotion && tapNudgeTimer.current > 0) {
        const u = tapNudgeTimer.current / 0.12;
        inspectY = -Math.sin(u * Math.PI) * 0.008;
        inspectRotZ = Math.sin(u * Math.PI * 2) * 0.006;
      }

      if (!reducedMotion && pulseTimer.current > 0 && lastPulseDelta.current < 0) {
        const u = pulseTimer.current / 0.58;
        const magScale = Math.min(1.5, 0.85 + Math.abs(lastPulseDelta.current) * 0.045);
        const joltX = Math.sin(t * 82) * 0.056 * u * u * magScale;
        const joltZ = Math.cos(t * 67) * 0.032 * u * u * magScale;
        const rockZ = Math.sin(t * 54) * 0.045 * u * u * magScale;
        rootRef.current.position.set(position[0] + joltX + inspectX, position[1] + kickY + inspectY, position[2] + joltZ + inspectZ);
        rootRef.current.rotation.set(kickRotX + inspectRotX, rotationY, rockZ + inspectRotZ);
      } else if (!reducedMotion && pulseTimer.current > 0 && lastPulseDelta.current > 0) {
        const u = 1 - pulseTimer.current / 0.58;
        const lift = Math.sin(u * Math.PI) * 0.042 * (1 - u * 0.5);
        const microThrum = Math.sin(t * 48) * 0.008 * (1 - u);
        rootRef.current.position.set(position[0] + microThrum + inspectX, position[1] + lift + kickY + inspectY, position[2] + inspectZ);
        rootRef.current.rotation.set(kickRotX + inspectRotX, rotationY, inspectRotZ);
      } else {
        rootRef.current.position.set(position[0] + inspectX, position[1] + kickY + inspectY, position[2] + inspectZ);
        rootRef.current.rotation.set(kickRotX + inspectRotX, rotationY, inspectRotZ);
      }
    }

  });

  // A full-height box around the factory also intercepted the vault behind its roof.
  const hitbox = useMemo(() => {
    const deck = riserHeight + .5;
    const regions = [new THREE.BoxGeometry(1.43, deck, 1.04).translate(0,deck/2,0)];
    if(stat==='RO') {
      regions.push(new THREE.BoxGeometry(1.01,.62,.52).translate(0,deck+.31,-.03),
        new THREE.BoxGeometry(.34,.59,.33).translate(-.23,deck+.86,-.14));
    } else if(stat==='FS') {
      regions.push(new THREE.BoxGeometry(1.0,.76,.68).translate(0,deck+.38,-.05));
    } else {
      regions.push(new THREE.BoxGeometry(.78,.98,.57).translate(.05,deck+.49,-.04));
    }
    return mergeGeometries(regions);
  },[stat,riserHeight]);
  useEffect(()=>()=>hitbox.dispose(),[hitbox]);

  return (
    <group>
      <mesh geometry={hitbox}
        position={[position[0], 0, position[2]]}
        rotation={[0, rotationY, 0]}
        visible={Boolean(onClickStatue)}
        raycast={onClickStatue ? DEFAULT_MESH_RAYCAST : NOOP_RAYCAST}
        onClick={(e) => {
          if (!onClickStatue) return;
          e.stopPropagation();
          if (isStatuesView) {
            // Statue inspection SFX + subtle tremor allowed ONLY in Statues Close-Up via 3 rapid clicks
            const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const tracker = inspectClicksRef.current;
            if (nowMs < tracker.cooldownUntilMs) return;
            if (nowMs - tracker.lastAtMs > 1200) {
              tracker.count = 0;
            }
            tracker.count += 1;
            tracker.lastAtMs = nowMs;
            if (tracker.count < 3) {
              tapNudgeTimer.current = 0.12;
              audioDirector.playStatueTap(stat, tracker.count);
            } else {
              tracker.count = 0;
              tracker.cooldownUntilMs = nowMs + 600;
              inspectShakeTimer.current = 0.42;
              audioDirector.playStatueStory(stat);
            }
            return;
          }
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
      </group>
    </group>
  );
};

/**
 * Vital 01: CT Currency Trust Candle (`vital_ct_candle.glb` + `candleFlameShader`)
 * The brass rule tracks wax height. Its nickel collar marks a pending cost.
 */
const CTCandleProp: React.FC<{
  value: number;
  cost: number;
  pulseNonce: number;
  pulseDelta: number;
  sequencerSpeed?: SequencerSpeed;
  silentInit?: boolean;
  silentResetKey?: string;
}> = ({ value, cost, pulseNonce, pulseDelta, sequencerSpeed = 1, silentInit = false, silentResetKey = '' }) => {
  const gltf = useGLTF('./assets/models/vital_ct_candle.glb');
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  useDeskFinish(scene);

  const candleBodyRef = useRef<THREE.Object3D | null>(null);
  const flameMeshRef = useRef<THREE.Mesh | null>(null);
  const cutRingRef = useRef<THREE.Object3D | null>(null);
  const ashRef = useRef<THREE.InstancedMesh>(null);
  const currentScaleY = useRef(Math.max(0.08, value / 100));
  const lastSilentKeyRef = useRef(silentResetKey);
  const prevValueRef = useRef(value);
  const lastPulseNonceRef = useRef(pulseNonce);
  const meltTimer = useRef(0);
  const lastDelta = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (silentInit || lastSilentKeyRef.current !== silentResetKey) {
      lastSilentKeyRef.current = silentResetKey;
      prevValueRef.current = value;
      currentScaleY.current = THREE.MathUtils.clamp(value / 100, 0.08, 1.0);
      meltTimer.current = 0;
      return;
    }
    if (value !== prevValueRef.current) {
      prevValueRef.current = value;
      // Clear residual overview hit-flutter when numerical settlement begins
      meltTimer.current = 0;
    }
  }, [value, silentInit, silentResetKey]);

  const flameMat = useMemo(
    () => createCandleFlameMaterial({ health: 0.74, coreColor: '#F4D6A1', midColor: '#E19D51', rimColor: '#A45D25', baseColor: '#756252' }),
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
    if (pulseNonce === lastPulseNonceRef.current) return;
    lastPulseNonceRef.current = pulseNonce;
    if (pulseNonce > 0) {
      meltTimer.current = 0.56;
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

    const speedMult = sequencerSpeed === 2 ? 2 : 1;
    if (meltTimer.current > 0) meltTimer.current = Math.max(0, meltTimer.current - dt * speedMult);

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
      const flutter =
        meltTimer.current > 0 && lastDelta.current < 0
          ? Math.sin(t * 52) * 0.16 * (meltTimer.current / 0.56)
          : 0;
      const surge =
        meltTimer.current > 0
          ? lastDelta.current > 0
            ? 1 + Math.sin((meltTimer.current / 0.56) * Math.PI) * 0.62
            : 1 - Math.sin((meltTimer.current / 0.56) * Math.PI) * 0.45 + flutter
          : 1;
      const widthScale =
        meltTimer.current > 0 && lastDelta.current > 0
          ? 1 + Math.sin((meltTimer.current / 0.56) * Math.PI) * 0.24
          : 1;
      flameMeshRef.current.scale.set(widthScale, Math.max(0.32, surge), widthScale);
    }

    flameMat.uniforms.uTime.value = t;
    if (ashRef.current) {
      const showAsh = (meltTimer.current > 0 && lastDelta.current < 0) || value <= 0;
      ashRef.current.visible = showAsh;
      if (showAsh) {
        const prog = value <= 0 ? (t * 0.6) % 1 : 1 - meltTimer.current / 0.56;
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
      }
    }
  });

  return (
    <group scale={0.94}>
      <primitive object={scene} />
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

const BAR_HEIGHT = .06;

function createAssayStamp() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,256,256);
  ctx.textAlign = 'center';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.lineWidth = 4;
  ctx.strokeStyle = ctx.fillStyle = '#686868';
  ctx.strokeRect(44,94,168,68);
  ctx.fillText('999.9',128,143);
  return new THREE.CanvasTexture(canvas);
}


// Eight-degree draft with narrow planar bevels and flat stacking faces.
function createBullionBar() {
  const vertices: number[] = [];
  const colors: number[] = [];
  const uv: number[] = [];
  const ring = (y: number, inset: number) => {
    const x = .047 - inset, z = .244 - inset, c = .003;
    return [[-x+c,y,-z], [x-c,y,-z], [x,y,-z+c], [x,y,z-c],
            [x-c,y,z], [-x+c,y,z], [-x,y,z-c], [-x,y,-z+c]];
  };
  const bands = [ring(0,.003), ring(.003,0), ring(BAR_HEIGHT-.004,.0075), ring(BAR_HEIGHT,.011)];
  function triangle(...points: number[][]) {
    const top = points.every(p => p[1] === BAR_HEIGHT);
    for (const point of points) {
      vertices.push(...point);
      const [x,y,z] = point;
      if (top) uv.push(.5+z*2.05, .5-x*5.5);
      else uv.push(.5+(z+x)*1.45, .02+y*2.5);
      const shade = .55 + .45 * y / BAR_HEIGHT;
      colors.push(shade, shade, shade);
    }
  }
  for (let i = 0; i < 8; i++) {
    const j = (i+1)%8;
    for (let k = 0; k < 3; k++) {
      const lower = bands[k], upper = bands[k+1];
      triangle(lower[i], upper[i], upper[j]);
      triangle(lower[i], upper[j], lower[j]);
    }
    triangle([0,0,0], bands[0][i], bands[0][j]);
    triangle([0,BAR_HEIGHT,0], bands[3][j], bands[3][i]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  // A slight crown on each cast face varies reflections without rounding the silhouette.
  const normals = geometry.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    n.fromBufferAttribute(normals, i);
    n.x += vertices[i*3] * 1.25;
    n.y += (vertices[i*3+1] - BAR_HEIGHT/2) * 2.1;
    n.z += vertices[i*3+2] * .48;
    n.normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/**
 * Vital 02: FS Financial Stability Reserve Vault (`vital_fs_vaultbox.glb` + 100 instanced bars)
 * Ten interlocked courses of cast gold sit on the interior tray.
 */
const FSVaultProp: React.FC<{
  value: number;
  cost: number;
  pulseNonce: number;
  pulseDelta: number;
  sequencerSpeed?: SequencerSpeed;
  silentInit?: boolean;
  silentResetKey?: string;
}> = ({ value, cost, pulseNonce, pulseDelta, sequencerSpeed = 1, silentInit = false, silentResetKey = '' }) => {
  const gltf = useGLTF('./assets/models/vital_fs_vaultbox.glb');
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  useDeskFinish(scene);

  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  // Per-bar falling / drop-in physical animation timers + tactile pulse rattle/gleam + dirty flag
  const prevActiveBarsRef = useRef(barCount(value));
  const lastSilentKeyRef = useRef(silentResetKey);
  const lastPulseNonceRef = useRef(pulseNonce);
  const barDropTimersRef = useRef<Float32Array>(new Float32Array(INGOT_COUNT));
  const barFallTimersRef = useRef<Float32Array>(new Float32Array(INGOT_COUNT));
  const pulseTimerRef = useRef(0);
  const pulseDeltaRef = useRef(0);
  const dirtyRef = useRef(true);

  useEffect(() => {
    if (pulseNonce === lastPulseNonceRef.current) return;
    lastPulseNonceRef.current = pulseNonce;
    if (pulseNonce > 0) {
      pulseTimerRef.current = 0.54;
      pulseDeltaRef.current = pulseDelta;
      dirtyRef.current = true;
    }
  }, [pulseNonce, pulseDelta]);

  const { ingotGeom, ingotMat } = useMemo(() => {
    const prototype = scene.getObjectByName('ingot_prototype');
    const grain = prototype instanceof THREE.Mesh ? prototype.material.normalMap : null;
    if (prototype) prototype.visible = false;
    return {
      ingotGeom: createBullionBar(),
      ingotMat: new THREE.MeshStandardMaterial({
        color: '#ffe29c', metalness: .79, roughness: .33, envMapIntensity: 3.25,
        map: createAssayStamp(),
        normalMap: grain, normalScale: new THREE.Vector2(.58,.58),
        vertexColors: true,
      }),
    };
  }, [scene]);

  useLayoutEffect(() => {
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = VAULT_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow = obj.name !== 'glass_case';
    });
  }, [scene]);

  useEffect(() => {
    return () => {
      ingotGeom.dispose();
      ingotMat.map?.dispose();
      ingotMat.dispose();
    };
  }, [ingotGeom, ingotMat]);

  // Two stacks of five across, then ten lengthwise. Both cover the same tray.
  const barSlots = useMemo(() => Array.from({ length: INGOT_COUNT }, (_, i) => {
    const tier = Math.floor(i / BARS_PER_TIER);
    const slot = i % BARS_PER_TIER;
    const crosswise = tier % 2 === 0;
    return {
      x: crosswise ? (slot % 2 ? .248 : -.248) : (slot % 2 ? 1 : -1) * (.5 + Math.floor(slot/2)) * .099,
      z: crosswise ? [0, .099, -.099, .198, -.198][Math.floor(slot/2)] : 0,
      y: tier * BAR_HEIGHT,
      angle: crosswise ? Math.PI / 2 : 0,
    };
  }), []);

  useEffect(() => {
    const nextBars = barCount(value);
    if (silentInit || lastSilentKeyRef.current !== silentResetKey) {
      lastSilentKeyRef.current = silentResetKey;
      barDropTimersRef.current.fill(0);
      barFallTimersRef.current.fill(0);
      prevActiveBarsRef.current = nextBars;
      dirtyRef.current = true;
      return;
    }
    const prevBars = prevActiveBarsRef.current;
    if (nextBars !== prevBars) {
      // Clear any lingering overview hit-clatter when numerical bar settlement updates
      pulseTimerRef.current = 0;
    }
    const stagger = Math.min(.022, .32 / Math.max(1, Math.abs(nextBars - prevBars)));
    if (nextBars < prevBars) {
      for (let i = nextBars; i < prevBars; i++) {
        // Empty each tier from the top, never suspending bars above an empty shelf.
        barFallTimersRef.current[i] = 0.46 + (prevBars - 1 - i) * stagger;
        barDropTimersRef.current[i] = 0;
      }
    } else if (nextBars > prevBars) {
      for (let i = prevBars; i < nextBars; i++) {
        barDropTimersRef.current[i] = 0.34 + (i - prevBars) * stagger;
        barFallTimersRef.current[i] = 0;
      }
    }
    prevActiveBarsRef.current = nextBars;
    dirtyRef.current = true;
  }, [value, silentInit, silentResetKey]);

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
    if (!dirtyRef.current && cost === 0 && !hasActiveTimer && pulseTimerRef.current <= 0) {
      return;
    }

    const dt = Math.min(rawDelta, 0.05);
    const activeBars = barCount(value);
    const afterBars = barCount(value - cost);
    const pulse = cost > 0 ? 0.5 + 0.5 * Math.sin(clock.elapsedTime * 8.0) : 0;

    const speedMult = sequencerSpeed === 2 ? 2 : 1;
    if (pulseTimerRef.current > 0) {
      pulseTimerRef.current = Math.max(0, pulseTimerRef.current - dt * speedMult);
    }
    const pFrac = pulseTimerRef.current / 0.54;
    const isGainPulse = pulseDeltaRef.current > 0;
    // Brief warm golden shimmer on gold bars during gain feedback
    if (pulseTimerRef.current > 0 && isGainPulse) {
      ingotMat.emissive.set('#b59e73');
      ingotMat.emissiveIntensity = Math.sin(pFrac * Math.PI) * 0.26;
    } else if (ingotMat.emissiveIntensity > 0.001) {
      ingotMat.emissiveIntensity = 0;
    }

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
        const progress = THREE.MathUtils.clamp(1 - dropT / 0.34, 0, 1);
        const dropY = Math.min(.28, .75-slot.y) * (1 - progress ** 2);
        const isSacrificed = cost > 0 && i >= afterBars;
        const bob = isSacrificed ? .008 + pulse * .006 : 0;
        let reactY = 0;
        let reactRotX = 0;
        let reactRotZ = 0;
        if (pFrac > 0) {
          const tier = Math.floor(i / BARS_PER_TIER);
          if (isGainPulse) {
            // Tier-by-tier rising golden resonance wave
            const wavePhase = THREE.MathUtils.clamp((1 - pFrac) * 2.2 - tier * 0.112, 0, 1);
            reactY = Math.sin(wavePhase * Math.PI) * 0.034;
          } else {
            // Tactile gold-bar clatter & jitter inside vault cage on cost/hit
            const rattle = pFrac * pFrac;
            reactY = Math.abs(Math.sin(clock.elapsedTime * 56 + i * 1.7)) * 0.024 * rattle;
            reactRotX = Math.sin(clock.elapsedTime * 64 + i * 2.1) * 0.075 * rattle;
            reactRotZ = Math.cos(clock.elapsedTime * 58 + i * 1.3) * 0.065 * rattle;
          }
        }
        dummy.position.set(slot.x, slot.y + bob + dropY + reactY, slot.z);
        dummy.rotation.set(reactRotX, slot.angle, reactRotZ);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        instRef.current.setMatrixAt(i, dummy.matrix);
      } else if (barFallTimersRef.current[i] > 0) {
        const rem = barFallTimersRef.current[i];
        const prog = THREE.MathUtils.clamp(1 - rem / 0.46, 0, 1);
        const fallY = slot.y + 0.14 * prog - 1.45 * prog * prog;
        const fwdZ = slot.z + prog * 0.68;
        const sc = Math.max(0.01, 1 - Math.max(0, prog - 0.65) / 0.35);
        dummy.position.set(slot.x + (i % 2 === 0 ? 0.08 : -0.08) * prog, fallY, fwdZ);
        dummy.rotation.set(prog * 3.2, slot.angle + prog * 1.4, prog * 2.1);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        instRef.current.setMatrixAt(i, dummy.matrix);
      } else {
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        instRef.current.setMatrixAt(i, dummy.matrix);
      }
    }

    instRef.current.instanceMatrix.needsUpdate = true;
    dirtyRef.current = false;
  });

  return (
    <group scale={1.0}>
      <primitive object={scene} />
      <group position={[0, 0.109, 0]}>
        <instancedMesh
          ref={instRef}
          args={[ingotGeom, ingotMat, INGOT_COUNT]}
          castShadow receiveShadow
          raycast={NOOP_RAYCAST}
          frustumCulled={false}
        />
      </group>
    </group>
  );
};

// Output drives steam through the twin chimneys + tactile piston chug / dark-soot shudder on statue feedback.
const ROFactoryProp: React.FC<{
  value: number;
  pulseNonce: number;
  pulseDelta: number;
  sequencerSpeed?: SequencerSpeed;
  reducedMotion: boolean;
}> = ({ value, pulseNonce, pulseDelta, sequencerSpeed = 1, reducedMotion }) => {
  const gltf = useGLTF('./assets/models/vital_ro_factory.glb');
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  useDeskFinish(scene);

  const factoryGrpRef = useRef<THREE.Group>(null);
  const steam = useMemo(createSteam, []);
  const activity = THREE.MathUtils.clamp(value / 100, 0, 1);
  const prevValueRef = useRef(value);
  const lastPulseNonceRef = useRef(pulseNonce);
  const pulseTimerRef = useRef(0);
  const pulseDeltaRef = useRef(0);
  const panes = useRef<Array<{ mat: THREE.MeshStandardMaterial; threshold: number }>>([]);
  useLayoutEffect(() => fitEngineDeck(scene), [scene]);
  useEffect(() => () => { steam.geometry.dispose(); steam.material.dispose(); }, [steam]);
  useLayoutEffect(() => {
    const thresholds = [76, 88, 96, 36, 52, 67, 1, 17, 10, 25, 44, 60];
    panes.current = [];
    scene.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      const match = /^window_group_(\d+)$/.exec(obj.name);
      if (!match && obj.name !== 'factory_skylight_glass') return;
      const mat = obj.material as THREE.MeshStandardMaterial;
      mat.color.set('#494749');
      mat.emissive.set('#ffbf79');
      panes.current.push({mat,threshold:match ? thresholds[Number(match[1])-1] : 80});
    });
  }, [scene]);

  useEffect(() => {
    if (value !== prevValueRef.current) {
      prevValueRef.current = value;
      pulseTimerRef.current = 0;
    }
  }, [value]);

  useEffect(() => {
    if (pulseNonce === lastPulseNonceRef.current) return;
    lastPulseNonceRef.current = pulseNonce;
    if (pulseNonce > 0) {
      pulseTimerRef.current = 0.58;
      pulseDeltaRef.current = pulseDelta;
    }
  }, [pulseNonce, pulseDelta]);

  useLayoutEffect(() => {
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = FACTORY_SHADOW_CASTERS.has(obj.name);
      obj.receiveShadow = true;
    });
  }, [scene]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;

    const speedMult = sequencerSpeed === 2 ? 2 : 1;
    if (pulseTimerRef.current > 0) {
      pulseTimerRef.current = Math.max(0, pulseTimerRef.current - dt * speedMult);
    }
    const pFrac = reducedMotion ? 0 : pulseTimerRef.current / 0.58;
    const isGain = pulseDeltaRef.current > 0;

    // Physical factory vibration (shudder on cost/hit, energetic piston chug on gain)
    if (factoryGrpRef.current) {
      if (pFrac > 0) {
        if (isGain) {
          const chugY = Math.abs(Math.sin(t * 28)) * 0.036 * pFrac;
          factoryGrpRef.current.position.set(0, chugY, 0);
          factoryGrpRef.current.scale.set(1.02 * (1 + chugY * 0.4), 1.02 * (1 + chugY * 1.1), 1.02 * (1 + chugY * 0.4));
        } else {
          const shudder = pFrac * pFrac;
          factoryGrpRef.current.position.set(
            Math.sin(t * 76) * 0.038 * shudder,
            0,
            Math.cos(t * 62) * 0.022 * shudder,
          );
          factoryGrpRef.current.scale.setScalar(1.02);
        }
      } else {
        factoryGrpRef.current.position.set(0, 0, 0);
        factoryGrpRef.current.scale.setScalar(1.02);
      }
    }

    const surge = Math.sin(pFrac * Math.PI) * (isGain ? 1 : -1);
    for (const {mat,threshold} of panes.current) {
      const target = value >= threshold ? .12 + activity*.43 + surge*.08 : 0;
      mat.emissiveIntensity = reducedMotion || value === 0 ? target
        : THREE.MathUtils.damp(mat.emissiveIntensity,target,10,dt);
    }
    const {flow, outputLevel, pulse} = steam.material.uniforms;
    if (!reducedMotion) flow.value += dt * (.32 + activity*.47 + Math.abs(surge)*.18);
    outputLevel.value = activity;
    pulse.value = surge;
  });

  return (
    <group ref={factoryGrpRef} scale={1.02}>
      <primitive object={scene} />
      <Flywheel speed={activity} still={reducedMotion} />
      <mesh visible={activity > 0} geometry={steam.geometry} material={steam.material}
        raycast={NOOP_RAYCAST} frustumCulled={false} />
    </group>
  );
};

/**
 * V3 Left Desk Wing — 3 Prominently Scaled Status Statues (`CT`, `FS`, `RO`):
 * 100% unobstructed by bottom hand cards in BOTH Overview & Tabletop views,
 * with independent hitboxes and instrument dials.
 */
export const VitalPedestals: React.FC<VitalPedestalsProps> = ({
  stats,
  visibleStats,
  costPreview,
  dangerStats,
  statuePulse = null,
  statuePulses = null,
  projectedTurnEndNetDamage,
  reducedMotion = false,
  sequencerSpeed = 1,
  dialMode = 'ceremonial',
  isStatuesView = false,
  silentInit = false,
  silentResetKey = '',
  onClickStatue,
}) => {
  const ctPulseNonce = statuePulses?.CT.nonce || (statuePulse?.stat === 'CT' ? statuePulse.nonce : 0);
  const ctPulseDelta = statuePulses?.CT.nonce ? statuePulses.CT.delta : statuePulse?.stat === 'CT' ? statuePulse.delta : 0;
  const fsPulseNonce = statuePulses?.FS.nonce || (statuePulse?.stat === 'FS' ? statuePulse.nonce : 0);
  const fsPulseDelta = statuePulses?.FS.nonce ? statuePulses.FS.delta : statuePulse?.stat === 'FS' ? statuePulse.delta : 0;
  const roPulseNonce = statuePulses?.RO.nonce || (statuePulse?.stat === 'RO' ? statuePulse.nonce : 0);
  const roPulseDelta = statuePulses?.RO.nonce ? statuePulses.RO.delta : statuePulse?.stat === 'RO' ? statuePulse.delta : 0;

  return (
    <group>
      {(!visibleStats || visibleStats.includes('CT')) && (
        <PedestalBase
          stat="CT"
          value={stats.CT}
          cost={costPreview.CT ?? 0}
          isDanger={dangerStats.includes('CT')}
          incomingDamage={projectedTurnEndNetDamage?.CT ?? 0}
          pulseNonce={ctPulseNonce}
          pulseDelta={ctPulseDelta}
          reducedMotion={reducedMotion}
          sequencerSpeed={sequencerSpeed}
          dialMode={dialMode}
          isStatuesView={isStatuesView}
          silentInit={silentInit}
          silentResetKey={silentResetKey}
          position={STATUE_LAYOUT.CT.basePos}
          riserHeight={STATUE_LAYOUT.CT.riserHeight}
          rotationY={STATUE_LAYOUT.CT.rotY}
          onClickStatue={onClickStatue}
        >
          <CTCandleProp
            value={stats.CT}
            cost={costPreview.CT ?? 0}
            pulseNonce={ctPulseNonce}
            pulseDelta={ctPulseDelta}
            sequencerSpeed={sequencerSpeed}
            silentInit={silentInit}
            silentResetKey={silentResetKey}
          />
        </PedestalBase>
      )}

      {(!visibleStats || visibleStats.includes('FS')) && (
        <PedestalBase
          stat="FS"
          value={stats.FS}
          cost={costPreview.FS ?? 0}
          isDanger={dangerStats.includes('FS')}
          incomingDamage={projectedTurnEndNetDamage?.FS ?? 0}
          pulseNonce={fsPulseNonce}
          pulseDelta={fsPulseDelta}
          reducedMotion={reducedMotion}
          sequencerSpeed={sequencerSpeed}
          dialMode={dialMode}
          isStatuesView={isStatuesView}
          silentInit={silentInit}
          silentResetKey={silentResetKey}
          position={STATUE_LAYOUT.FS.basePos}
          riserHeight={STATUE_LAYOUT.FS.riserHeight}
          rotationY={STATUE_LAYOUT.FS.rotY}
          onClickStatue={onClickStatue}
        >
          <FSVaultProp
            value={stats.FS}
            cost={costPreview.FS ?? 0}
            pulseNonce={fsPulseNonce}
            pulseDelta={fsPulseDelta}
            sequencerSpeed={sequencerSpeed}
            silentInit={silentInit}
            silentResetKey={silentResetKey}
          />
        </PedestalBase>
      )}

      {(!visibleStats || visibleStats.includes('RO')) && (
        <PedestalBase
          stat="RO"
          value={stats.RO}
          cost={costPreview.RO ?? 0}
          isDanger={dangerStats.includes('RO')}
          incomingDamage={projectedTurnEndNetDamage?.RO ?? 0}
          pulseNonce={roPulseNonce}
          pulseDelta={roPulseDelta}
          reducedMotion={reducedMotion}
          sequencerSpeed={sequencerSpeed}
          dialMode={dialMode}
          isStatuesView={isStatuesView}
          silentInit={silentInit}
          silentResetKey={silentResetKey}
          position={STATUE_LAYOUT.RO.basePos}
          riserHeight={STATUE_LAYOUT.RO.riserHeight}
          rotationY={STATUE_LAYOUT.RO.rotY}
          onClickStatue={onClickStatue}
        >
          <ROFactoryProp
            reducedMotion={reducedMotion}
            value={stats.RO}
            pulseNonce={roPulseNonce}
            pulseDelta={roPulseDelta}
            sequencerSpeed={sequencerSpeed}
          />
        </PedestalBase>
      )}
    </group>
  );
};

useGLTF.preload('./assets/models/pedestal_quantized.glb');
useGLTF.preload('./assets/models/vital_ct_candle.glb');
useGLTF.preload('./assets/models/vital_fs_vaultbox.glb');
useGLTF.preload('./assets/models/vital_ro_factory.glb');
