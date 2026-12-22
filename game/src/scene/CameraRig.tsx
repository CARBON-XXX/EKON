import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import {
  ANCHOR_POSITIONS,
  CAMERA_PRESETS,
  getManualCameraPreset,
  getTutorialCameraPreset,
  type CameraPresetId,
  type ManualCameraView,
  type TutorialFocusTarget,
} from './spatialAnchors';
import type { CameraShakeTrigger } from '../sequencer/types';
import type { OutcomeStatus } from '../engine/types';

export interface CameraRigProps {
  attractMode?: boolean;
  cameraMode?: ManualCameraView;
  cameraOverride?: CameraPresetId | null;
  tutorialFocusTarget?: TutorialFocusTarget | null;
  targetingActive?: boolean;
  isAnimating?: boolean;
  reducedMotion?: boolean;
  parallaxLocked?: boolean;
  shakeTrigger?: CameraShakeTrigger | null;
  shakeNonce?: number;
  shockDimNonce?: number;
  lampOn: boolean;
  quality?: 'low' | 'medium' | 'high';
  outcome?: OutcomeStatus;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

/** Tight safe half-extents for manual top-down tabletop framing (2x5 battlefield X∈[-3.00,+2.80] + slim right strip X∈[3.00,+4.12]). */
const TABLETOP_HALF_W_NEEDED = 3.68;
const TABLETOP_HALF_Z_NEEDED = 2.12;

const DUST_COUNT_BY_QUALITY: Record<'low' | 'medium' | 'high', number> = {
  low: 16,
  medium: 28,
  high: 44,
};

/** T08: Restrained hazy fog & existing back-arch grazing wash constants for soft arched window silhouette (zero new lights). */
const BACKGROUND_WINDOW_MOOD = {
  fog: {
    overviewNear: 21.8,
    overviewFar: 42.0,
    tabletopNear: 28.0,
    tabletopFar: 50.0,
  },
  backArchLight: {
    baseIntensity: 1.85,
    angle: 1.44,
    penumbra: 0.95,
    distance: 30,
    decay: 1.35,
    color: '#CFC4B4',
  },
} as const;

function createLampBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#FFD996') },
      uOpacity: { value: 0.095 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.45);
        float verticalFade = smoothstep(0.0, 0.36, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float alpha = fresnel * verticalFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function isEnemySpotlightPreset(id: CameraPresetId): boolean {
  return (
    id === 'enemy_slot_0' ||
    id === 'enemy_slot_1' ||
    id === 'enemy_slot_2' ||
    id === 'enemy_slot_3' ||
    id === 'enemy_slot_4' ||
    id === 'enemy_kill_0' ||
    id === 'enemy_kill_1' ||
    id === 'enemy_kill_2' ||
    id === 'enemy_kill_3' ||
    id === 'enemy_kill_4'
  );
}

function isEnemyKillPreset(id: CameraPresetId): boolean {
  return (
    id === 'enemy_kill_0' ||
    id === 'enemy_kill_1' ||
    id === 'enemy_kill_2' ||
    id === 'enemy_kill_3' ||
    id === 'enemy_kill_4'
  );
}

function isStatuePreset(id: CameraPresetId): boolean {
  return (
    id === 'statue_ct' ||
    id === 'statue_fs' ||
    id === 'statue_ro' ||
    id === 'statue_ct_fs' ||
    id === 'statue_fs_ro' ||
    id === 'statue_ct_ro' ||
    id === 'statue_all' ||
    id === 'statue_group' ||
    id === 'tutorial_statues'
  );
}

/**
 * Two spotlights, one hemisphere light and four point lights.
 * 1. Overhead downward SpotLight directly above desk center (sole shadow caster, crisp center pool)
 * 2. Low-intensity HemisphereLight preventing clipped #000 shadows
 * 3. PointLight #1: Soft warm fill behind the player illuminating bottom hand cards
 * 4. PointLight #2: Warm brass and instrument light
 * 5. PointLight #3: Localized back-right emerald banker-lamp fill illuminating Ongoing Regime slots
 * 6. Low fill on the gloves and chin
 * 7. High, off-axis portrait light on the carved mask and monocle
 */
export const CameraRig: React.FC<CameraRigProps> = ({
  attractMode = false,
  cameraMode = 'overview',
  cameraOverride = null,
  tutorialFocusTarget = null,
  targetingActive = false,
  isAnimating = false,
  reducedMotion = false,
  parallaxLocked = false,
  shakeTrigger = null,
  shakeNonce = 0,
  shockDimNonce = 0,
  lampOn,
  quality = 'medium',
  outcome = 'ongoing',
}) => {
  const { camera, scene } = useThree();
  const pointerTarget = useRef({ x: 0, y: 0 });

  const shakeState = useRef({
    elapsed: 0,
    duration: 0,
    amp: 0,
    fovPunchDeg: 0,
    rollSign: 1,
  });
  const shockDimTimer = useRef(0);

  // Pre-allocated vectors & colors (zero per-frame heap allocations)
  const currentLook = useRef(new THREE.Vector3(-0.51, 1.2, -2.15));
  const desiredPos = useRef(new THREE.Vector3(0.0, 3.58, 10.05));
  const desiredLook = useRef(new THREE.Vector3(-0.51, 1.2, -2.15));
  const camRight = useRef(new THREE.Vector3(1, 0, 0));
  const camUp = useRef(new THREE.Vector3(0, 1, 0));

  const bossBaseColor = useMemo(() => new THREE.Color('#F0C684'), []);
  const bossLoomColor = useMemo(() => new THREE.Color('#FFB86B'), []);

  const keySpotTarget = useRef<THREE.Object3D>(new THREE.Object3D());
  const portraitTarget = useMemo(() => new THREE.Object3D(), []);
  const backArchTarget = useMemo(() => new THREE.Object3D(), []);
  const keySpotRef = useRef<THREE.SpotLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const backArchLightRef = useRef<THREE.SpotLight>(null);
  const handFillLightRef = useRef<THREE.PointLight>(null);
  const instrumentLightRef = useRef<THREE.PointLight>(null);
  const lampOngoingLightRef = useRef<THREE.PointLight>(null);
  const bossUplightRef = useRef<THREE.PointLight>(null);
  const portraitSpotRef = useRef<THREE.SpotLight>(null);
  const enemyHqFillLightRef = useRef<THREE.PointLight>(null);
  const dustRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const dustCount = DUST_COUNT_BY_QUALITY[quality];

  const beamMat = useMemo(() => createLampBeamMaterial(), []);
  const dustGeom = useMemo(() => new THREE.SphereGeometry(0.014, 6, 4), []);
  const dustMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#F5DCB0',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );

  const dustSeeds = useMemo(() => {
    return Array.from({ length: dustCount }, (_, i) => ({
      x: -1.4 + ((i * 29) % 100) * 0.072,
      y: 0.35 + ((i * 43) % 100) * 0.03,
      z: -3.0 + ((i * 61) % 100) * 0.06,
      phase: (i / dustCount) * Math.PI * 2,
      speed: 0.22 + (i % 7) * 0.06,
      scale: 0.5 + (i % 5) * 0.24,
    }));
  }, [dustCount]);

  useEffect(() => {
    keySpotTarget.current.position.set(-0.1, 0.0, 0.15);
    return () => {
      beamMat.dispose();
      dustGeom.dispose();
      dustMat.dispose();
    };
  }, [beamMat, dustGeom, dustMat]);

  useEffect(() => {
    if (shakeTrigger && shakeTrigger.nonce > 0 && !reducedMotion) {
      shakeState.current = {
        elapsed: 0,
        duration: Math.max(0.08, shakeTrigger.durationMs / 1000),
        amp: shakeTrigger.amp,
        fovPunchDeg: shakeTrigger.fovPunchDeg ?? 0,
        rollSign: shakeTrigger.nonce % 2 === 0 ? 1 : -1,
      };
    }
  }, [shakeTrigger, reducedMotion]);

  useEffect(() => {
    if (shakeNonce > 0 && !reducedMotion) {
      shakeState.current = {
        elapsed: 0,
        duration: 0.13,
        amp: 0.085,
        fovPunchDeg: 0,
        rollSign: shakeNonce % 2 === 0 ? 1 : -1,
      };
    }
  }, [shakeNonce, reducedMotion]);

  useEffect(() => {
    if (shockDimNonce > 0 && !reducedMotion) {
      shockDimTimer.current = 0.65;
    }
  }, [shockDimNonce, reducedMotion]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointerTarget.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTarget.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Resolve active preset cleanly (Tutorial focus yields only to active sequencer overrides)
  let activePresetId: CameraPresetId;
  if (attractMode) {
    activePresetId = 'attract';
  } else if (cameraOverride) {
    activePresetId = cameraOverride;
  } else if (tutorialFocusTarget) {
    activePresetId = getTutorialCameraPreset(tutorialFocusTarget);
  } else if (targetingActive) {
    activePresetId = 'tabletop';
  } else {
    activePresetId = getManualCameraPreset(cameraMode);
  }

  const isStatueFocus = isStatuePreset(activePresetId);
  const isEnemyHqFocus =
    activePresetId === 'enemy_hq_closeup' || activePresetId === 'enemy_hq_inspect';
  const isEnemySpotlightFocus = isEnemySpotlightPreset(activePresetId);
  const isManualTopDownTabletop =
    activePresetId === 'tabletop' || activePresetId === 'tabletop_ap_open';
  const isTabletopView =
    isManualTopDownTabletop ||
    isEnemySpotlightFocus ||
    (activePresetId as string) === 'action_demo' ||
    activePresetId === 'tutorial_tabletop_ongoing';

  // Synchronously snap camera position, lookAt, FOV & key spotlight target on initial mount so Frame 0 never drifts
  useLayoutEffect(() => {
    const initialPreset = CAMERA_PRESETS[activePresetId];
    const wideDesk =
      activePresetId === 'overview' ||
      activePresetId === 'overview_ap_open' ||
      activePresetId === 'attract';
    const initialLookX = wideDesk ? -0.51 : initialPreset.lookAt[0];
    currentLook.current.set(initialLookX, initialPreset.lookAt[1], initialPreset.lookAt[2]);
    desiredPos.current.set(...initialPreset.position);
    desiredLook.current.set(initialLookX, initialPreset.lookAt[1], initialPreset.lookAt[2]);
    camera.position.set(...initialPreset.position);
    camera.lookAt(currentLook.current);
    if (camera instanceof THREE.PerspectiveCamera) {
      let initialFov = initialPreset.fov;
      if (wideDesk) {
        initialFov = THREE.MathUtils.clamp(74 / Math.max(0.5, camera.aspect), 41, 47);
      } else if (isManualTopDownTabletop) {
        const effH = Math.max(1.0, initialPreset.position[1] - 0.14);
        const safeAspect = Math.max(0.85, camera.aspect);
        const tanHalfV = Math.max(
          TABLETOP_HALF_Z_NEEDED / effH,
          TABLETOP_HALF_W_NEEDED / (effH * safeAspect),
        );
        initialFov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(tanHalfV)), 38, 54);
      } else if (activePresetId === 'enemy_hq_closeup' && camera.aspect < 1.48) {
        const safeAspect = Math.max(0.85, camera.aspect);
        const tanHalfBase = Math.tan(THREE.MathUtils.degToRad(initialPreset.fov * 0.5));
        const reqTan = tanHalfBase * (1.52 / safeAspect);
        initialFov = THREE.MathUtils.clamp(
          THREE.MathUtils.radToDeg(2 * Math.atan(reqTan)),
          initialPreset.fov,
          40,
        );
      }
      camera.fov = initialFov;
      camera.updateProjectionMatrix();
    }
    keySpotTarget.current.position.set(-0.1, 0.0, 0.15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const preset = CAMERA_PRESETS[activePresetId];
    const wideDesk = activePresetId === 'overview' || activePresetId === 'overview_ap_open' || activePresetId === 'attract';

    if (shockDimTimer.current > 0) {
      shockDimTimer.current = Math.max(0, shockDimTimer.current - dt);
    }
    const shockDimFactor =
      shockDimTimer.current > 0
        ? 1 - 0.52 * Math.sin((shockDimTimer.current / 0.65) * Math.PI)
        : 1;

    let bx = preset.position[0];
    let by = preset.position[1];
    let bz = preset.position[2];
    let lx = wideDesk ? -.51 : preset.lookAt[0];
    let ly = preset.lookAt[1];
    let lz = preset.lookAt[2];

    if (attractMode && !reducedMotion) {
      bx += Math.sin(t * 0.2) * 0.44;
      by += Math.sin(t * 0.26) * 0.14;
      bz += Math.cos(t * 0.17) * 0.28;
      lx += Math.sin(t * 0.15) * 0.16;
    }

    const allowParallax =
      !attractMode &&
      !parallaxLocked &&
      !reducedMotion &&
      !isAnimating &&
      !isStatueFocus &&
      !isEnemyHqFocus &&
      !isEnemySpotlightFocus &&
      !tutorialFocusTarget;
    const px = allowParallax ? pointerTarget.current.x * preset.parallaxX : 0;
    const py = allowParallax ? -pointerTarget.current.y * preset.parallaxY : 0;

    desiredPos.current.set(bx + px, by + py, bz);
    desiredLook.current.set(lx, ly, lz);

    const isKillFocus = isEnemyKillPreset(activePresetId);
    const posLambda = activePresetId === 'policy_refund' ? 14 : reducedMotion
      ? 16
      : isKillFocus
        ? 13.0
        : isEnemySpotlightFocus
          ? 7.4
          : isEnemyHqFocus
            ? 8.8
            : isStatueFocus || tutorialFocusTarget
              ? 8.4
              : 7.8;
    const lookLambda = activePresetId === 'policy_refund' ? 15 : reducedMotion
      ? 18
      : isKillFocus
        ? 14.0
        : isEnemySpotlightFocus
          ? 8.2
          : isEnemyHqFocus
            ? 9.4
            : isStatueFocus || tutorialFocusTarget
              ? 9.2
              : 8.8;
    const kPos = 1 - Math.exp(-posLambda * dt);
    const kLook = 1 - Math.exp(-lookLambda * dt);

    camera.position.lerp(desiredPos.current, kPos);
    currentLook.current.lerp(desiredLook.current, kLook);
    camera.lookAt(currentLook.current);

    // Punchy damped impulse shake + subtle tactile roll micro-impulse in camera right/up plane
    const sh = shakeState.current;
    let fovPunch = 0;
    if (sh.duration > 0 && sh.elapsed < sh.duration && !reducedMotion) {
      sh.elapsed += dt;
      const decay = Math.exp(-21 * sh.elapsed) * sh.amp;
      const sx = Math.sin(sh.elapsed * 78 * Math.PI * 2) * decay;
      const sy = Math.cos(sh.elapsed * 94 * Math.PI * 2) * decay * 0.88;
      camRight.current.set(1, 0, 0).applyQuaternion(camera.quaternion);
      camUp.current.set(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(camRight.current, sx);
      camera.position.addScaledVector(camUp.current, sy);
      const rollAmp = Math.min(0.018, decay * 0.115);
      const roll = Math.sin(sh.elapsed * 42 * Math.PI) * rollAmp * sh.rollSign;
      camera.rotateZ(roll);
      if (sh.fovPunchDeg > 0) {
        const u = Math.min(1, sh.elapsed / sh.duration);
        fovPunch = sh.fovPunchDeg * Math.sin(Math.pow(u, 0.72) * Math.PI);
      }
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      let baseFov = preset.fov;
      if (wideDesk) {
        // Keep the outermost gauges reachable on 16:10 displays as well as widescreen.
        baseFov = THREE.MathUtils.clamp(74 / camera.aspect, 41, 47);
      } else if (isManualTopDownTabletop) {
        // Aspect-adaptive minimum safe FOV so 16:9 and 16:10 viewports hug the 2x5 battlefield (X∈[-3.00,+2.80])
        // + slim right-wing parchment strip (X∈[3.00,+4.12]) tightly without clipping or exposing left statues.
        const effH = Math.max(1.0, preset.position[1] - 0.14);
        const safeAspect = Math.max(0.85, camera.aspect);
        const tanHalfV = Math.max(
          TABLETOP_HALF_Z_NEEDED / effH,
          TABLETOP_HALF_W_NEEDED / (effH * safeAspect),
        );
        const requiredDeg = THREE.MathUtils.radToDeg(2 * Math.atan(tanHalfV));
        baseFov = THREE.MathUtils.clamp(requiredDeg, 38, 54);
      } else if (activePresetId === 'enemy_hq_closeup' && camera.aspect < 1.48) {
        // Aspect-adaptive safe FOV guard for narrow/4:3 displays so the 1.08x Enemy HQ plinth
        // never clips horizontally while preserving exact 30 deg hero framing on 16:10 & 16:9.
        const safeAspect = Math.max(0.85, camera.aspect);
        const tanHalfBase = Math.tan(THREE.MathUtils.degToRad(preset.fov * 0.5));
        const reqTan = tanHalfBase * (1.52 / safeAspect);
        baseFov = THREE.MathUtils.clamp(
          THREE.MathUtils.radToDeg(2 * Math.atan(reqTan)),
          preset.fov,
          40,
        );
      }
      const targetFov = baseFov - fovPunch;
      if (Math.abs(camera.fov - targetFov) > 0.01) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-15.0 * dt));
        camera.updateProjectionMatrix();
      }
    }

    const lightLerp = 1 - Math.exp(-5.0 * dt);
    const isDefeat = !attractMode && outcome === 'defeat';
    const defeatDim = isDefeat ? 0.32 : 1.0;

    // 1. Overhead central desk pool SpotLight
    if (keySpotRef.current) {
      const targetSpot = (isTabletopView ? 28.0 : 23.5) * shockDimFactor * defeatDim;
      keySpotRef.current.intensity = THREE.MathUtils.lerp(
        keySpotRef.current.intensity,
        targetSpot,
        lightLerp,
      );
    }

    // 2. Subtle dark floor HemisphereLight (~0.10 overview, ~0.19 tabletop)
    if (hemiLightRef.current) {
      const targetHemi = (isTabletopView ? 0.19 : 0.10) * shockDimFactor * defeatDim;
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(
        hemiLightRef.current.intensity,
        targetHemi,
        lightLerp,
      );
    }

    // 2b. Ultra-subdued backward grazing wash strictly behind the Boss so only molding/trim edges whisper out of shadow
    if (backArchLightRef.current) {
      const lampMood = lampOn ? 1.0 : 0.72;
      const shockMood = 0.65 + 0.35 * shockDimFactor;
      const viewMood = isTabletopView ? 0.55 : isEnemyHqFocus ? 0.78 : 1.0;
      const targetBackArch =
        BACKGROUND_WINDOW_MOOD.backArchLight.baseIntensity * lampMood * shockMood * viewMood * defeatDim;
      backArchLightRef.current.intensity = THREE.MathUtils.lerp(
        backArchLightRef.current.intensity,
        targetBackArch,
        lightLerp,
      );
    }

    // 3. PointLight #1: Soft warm fill behind player illuminating bottom hand cards
    if (handFillLightRef.current) {
      const showHandPool =
        !attractMode &&
        !isStatueFocus &&
        !isEnemyHqFocus &&
        !isEnemySpotlightFocus &&
        !isManualTopDownTabletop;
      const targetHandI = showHandPool ? (isTabletopView ? 2.4 : 3.4) * shockDimFactor * defeatDim : 0;
      const tx = isTabletopView ? 0.88 : 0.0;
      const ty = isTabletopView ? 3.2 : 2.75;
      const tz = isTabletopView ? 5.95 : 7.35;
      handFillLightRef.current.position.x = THREE.MathUtils.lerp(
        handFillLightRef.current.position.x,
        tx,
        lightLerp,
      );
      handFillLightRef.current.position.y = THREE.MathUtils.lerp(
        handFillLightRef.current.position.y,
        ty,
        lightLerp,
      );
      handFillLightRef.current.position.z = THREE.MathUtils.lerp(
        handFillLightRef.current.position.z,
        tz,
        lightLerp,
      );
      handFillLightRef.current.intensity = THREE.MathUtils.lerp(
        handFillLightRef.current.intensity,
        targetHandI,
        lightLerp,
      );
    }

    // A fixed tungsten key catches the brass and the enamel dials from the front.
    if (instrumentLightRef.current) {
      instrumentLightRef.current.intensity = THREE.MathUtils.lerp(
        instrumentLightRef.current.intensity, (isStatueFocus ? 14 : 11.8) * defeatDim, lightLerp,
      );
    }

    // 5. PointLight #3: Right-back emerald banker-lamp fill illuminating Ongoing Regime slots
    if (lampOngoingLightRef.current) {
      const targetLamp = lampOn ? (isTabletopView ? 6.0 : 5.2) * shockDimFactor * defeatDim : 0;
      beamMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(beamMat.uniforms.uOpacity.value, lampOn ? .095 : 0, lightLerp);
      dustMat.opacity = THREE.MathUtils.lerp(dustMat.opacity, lampOn ? .42 : .06, lightLerp);
      lampOngoingLightRef.current.intensity = THREE.MathUtils.lerp(
        lampOngoingLightRef.current.intensity,
        targetLamp,
        lightLerp,
      );
    }

    // On defeat, dim the high portrait key sharply so upper face/eyes/hat fall into shadow,
    // leaving only the lower half of the face lit by the low uplight below.
    if (portraitSpotRef.current) {
      const targetPortrait = isDefeat ? 1.8 : 55;
      portraitSpotRef.current.intensity = THREE.MathUtils.lerp(
        portraitSpotRef.current.intensity,
        targetPortrait,
        lightLerp,
      );
    }

    // A low fill preserves detail in the gloves without flattening the nose shadow.
    if (bossUplightRef.current) {
      const isBossClose =
        activePresetId === 'boss_loom' ||
        activePresetId === 'tutorial_enemy' ||
        isEnemyHqFocus;
      const targetUplight = isDefeat
        ? 1.45
        : isEnemyHqFocus
          ? 2.65
          : isBossClose
            ? 1.9
            : isTabletopView
              ? 1.2
              : 1.65;
      bossUplightRef.current.intensity = THREE.MathUtils.lerp(
        bossUplightRef.current.intensity,
        targetUplight,
        lightLerp,
      );
      bossUplightRef.current.color.lerp(isBossClose ? bossLoomColor : bossBaseColor, lightLerp);
    }

    // Warm frontal studio fill strictly during Enemy HQ close-up / inspection so brass, mahogany,
    // split-flap numerals, and floating upcoming enemy cards read with museum clarity without blowout.
    if (enemyHqFillLightRef.current) {
      const targetHqFill =
        activePresetId === 'enemy_hq_inspect'
          ? 5.8 * shockDimFactor
          : activePresetId === 'enemy_hq_closeup'
            ? 4.8 * shockDimFactor
            : 0;
      enemyHqFillLightRef.current.intensity = THREE.MathUtils.lerp(
        enemyHqFillLightRef.current.intensity,
        targetHqFill,
        lightLerp,
      );
    }

    if (scene.fog instanceof THREE.Fog) {
      const targetNear = isTabletopView
        ? BACKGROUND_WINDOW_MOOD.fog.tabletopNear
        : BACKGROUND_WINDOW_MOOD.fog.overviewNear;
      const targetFar = isTabletopView
        ? BACKGROUND_WINDOW_MOOD.fog.tabletopFar
        : BACKGROUND_WINDOW_MOOD.fog.overviewFar;
      scene.fog.near = THREE.MathUtils.lerp(scene.fog.near, targetNear, lightLerp);
      scene.fog.far = THREE.MathUtils.lerp(scene.fog.far, targetFar, lightLerp);
    }

    // Lazily drifting dust motes inside the banker lamp beam
    if (dustRef.current) {
      for (let i = 0; i < dustCount; i++) {
        const d = dustSeeds[i];
        const driftX = d.x + Math.sin(t * d.speed + d.phase) * 0.28;
        const driftY = d.y + Math.cos(t * d.speed * 0.8 + d.phase) * 0.2;
        const driftZ = d.z + Math.sin(t * d.speed * 0.65 - d.phase) * 0.24;
        const twinkle = 0.55 + 0.45 * Math.sin(t * 2.4 + d.phase * 2.1);
        dummy.position.set(driftX, driftY, driftZ);
        dummy.scale.setScalar(d.scale * twinkle);
        dummy.updateMatrix();
        dustRef.current.setMatrixAt(i, dummy.matrix);
      }
      dustRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <primitive object={keySpotTarget.current} />

      {/* Subdued Offline PMREM Reflections for metallic brass/gold readability in the dark war-room */}
      <Environment resolution={quality === 'low' ? 64 : 128} frames={1}>
        <Lightformer
          form="rect"
          intensity={0.62}
          color="#F5D7A6"
          scale={[10, 6, 1]}
          position={[0, 9, 1]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="circle"
          intensity={1.55}
          color="#F2C379"
          scale={4}
          position={[-7, 4.5, -2]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.5}
          color="#DFC496"
          scale={[8, 3, 1]}
          position={[2, 3.5, 8]}
          target={[0, 0, 0]}
        />
      </Environment>

      {/* Light 1/6: Ultra-low ambient floor HemisphereLight */}
      <hemisphereLight ref={hemiLightRef} args={['#E8CC9E', '#0D0908', 0.10]} />

      {/* Ultra-subdued backward grazing wash strictly behind the Boss (catches trim/molding edges only) */}
      <primitive object={backArchTarget} position={[-0.1, 3.6, -12.2]} />
      <spotLight
        ref={backArchLightRef}
        position={[-0.1, 6.2, -7.0]}
        target={backArchTarget}
        intensity={BACKGROUND_WINDOW_MOOD.backArchLight.baseIntensity}
        angle={BACKGROUND_WINDOW_MOOD.backArchLight.angle}
        penumbra={BACKGROUND_WINDOW_MOOD.backArchLight.penumbra}
        distance={BACKGROUND_WINDOW_MOOD.backArchLight.distance}
        decay={BACKGROUND_WINDOW_MOOD.backArchLight.decay}
        color={BACKGROUND_WINDOW_MOOD.backArchLight.color}
      />

      {/* Light 2/6: Wide overhead central SpotLight (sole shadow caster, dramatic pool on center desk) */}
      <spotLight
        ref={keySpotRef}
        position={[0.0, 5.9, 0.15]}
        target={keySpotTarget.current}
        angle={0.95}
        penumbra={0.82}
        intensity={23.5}
        distance={16}
        decay={1.6}
        color="#FFE0A8"
        castShadow={quality !== 'low'}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1.0}
        shadow-camera-far={16}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
      />

      {/* Light 3/6 (PointLight #1): Soft warm fill behind player illuminating hand fan */}
      <pointLight
        ref={handFillLightRef}
        position={[0.0, 2.75, 7.35]}
        intensity={3.4}
        distance={6.6}
        decay={1.7}
        color="#FFEDD2"
      />

      {/* Light 4/6: Warm, steady desk fill across the three mechanical instruments. */}
      <pointLight
        ref={instrumentLightRef}
        position={[-3.45, 3.45, 2.25]}
        intensity={11.8}
        distance={9.2}
        decay={1.5}
        color="#fff1dd"
      />

      {/* Light 5/6 (PointLight #3): Localized back-right emerald banker-lamp glow for Ongoing Regime slots */}
      <pointLight
        ref={lampOngoingLightRef}
        position={[5.05, 1.95, -1.35]}
        intensity={5.2}
        distance={7.5}
        decay={1.8}
        color="#f9e3bc"
      />

      {/* The key comes from above the monocle, crossing the face and stopping behind the desk. */}
      <primitive object={portraitTarget} position={[0.08, 2.95, -4.74]} />
      <spotLight
        ref={portraitSpotRef}
        position={[3.15, 5.22, -2.12]}
        target={portraitTarget}
        intensity={55}
        angle={0.315}
        penumbra={0.52}
        distance={7.5}
        decay={1.65}
        color="#FFDFB4"
      />
      <pointLight
        ref={bossUplightRef}
        position={[-0.1, 0.58, -3.55]}
        intensity={1.65}
        distance={7.2}
        decay={1.75}
        color="#F0C684"
      />
      <pointLight
        ref={enemyHqFillLightRef}
        position={[-0.1, 1.75, 0.55]}
        intensity={0}
        distance={7.5}
        decay={1.65}
        color="#FFE5BC"
      />

      {/* Soft Volumetric Warm Beam Cone spilling inward from the Back-Right Banker Lamp */}
      <mesh
        position={[
          ANCHOR_POSITIONS.bankerLamp[0] - 0.98,
          1.38,
          ANCHOR_POSITIONS.bankerLamp[2] + 1.05,
        ]}
        rotation={[0.28, -0.38, -0.56]}
        material={beamMat}
        raycast={NOOP_RAYCAST}
        renderOrder={4}
      >
        <coneGeometry args={[2.0, 3.2, 24, 1, true]} />
      </mesh>

      {/* Quality-Scaled Floating Warm Golden Dust Motes inside the Lamp Beam */}
      <instancedMesh
        key={dustCount}
        ref={dustRef}
        args={[dustGeom, dustMat, dustCount]}
        raycast={NOOP_RAYCAST}
        frustumCulled={false}
        renderOrder={5}
      />
    </>
  );
};
