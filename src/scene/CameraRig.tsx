import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import {
  ANCHOR_POSITIONS,
  CAMERA_PRESETS,
  STATUE_LAYOUT,
  getManualCameraPreset,
  getTutorialCameraPreset,
  type CameraPresetId,
  type ManualCameraView,
  type TutorialFocusTarget,
} from './spatialAnchors';
import type { CameraShakeTrigger } from '../sequencer/types';

export interface CameraRigProps {
  attractMode?: boolean;
  clipboardOpen?: boolean;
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
  trinityPulseNonce?: number;
  ctHealth: number;
  alarmActive: boolean;
  quality?: 'low' | 'medium' | 'high';
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

const DUST_COUNT_BY_QUALITY: Record<'low' | 'medium' | 'high', number> = {
  low: 16,
  medium: 28,
  high: 44,
};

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
    id === 'tutorial_statues_trinity'
  );
}

/**
 * Inscryption Chiaroscuro Camera & Minimal 6-Light Rig (1 SpotLight + 1 HemisphereLight + 4 PointLights):
 * 1. Overhead downward SpotLight directly above desk center (sole shadow caster, crisp center pool)
 * 2. Low-intensity HemisphereLight preventing clipped #000 shadows
 * 3. PointLight #1: Soft warm fill behind the player illuminating bottom hand cards
 * 4. PointLight #2: Flickering warm CT candle light (blends subtly to crimson pulse on alarm)
 * 5. PointLight #3: Localized back-right emerald banker-lamp fill illuminating Ongoing Regime slots
 * 6. PointLight #4: Dramatic low uplight shining upward onto the Boss mask, spectacles, brim & hands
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
  trinityPulseNonce = 0,
  ctHealth,
  alarmActive,
  quality = 'medium',
}) => {
  const { camera, scene } = useThree();
  const pointerTarget = useRef({ x: 0, y: 0 });

  const shakeState = useRef({
    elapsed: 0,
    duration: 0,
    amp: 0,
    fovPunchDeg: 0,
  });
  const pulseTimer = useRef(0);
  const shockDimTimer = useRef(0);

  // Pre-allocated vectors & colors (zero per-frame heap allocations)
  const currentLook = useRef(new THREE.Vector3(-0.08, 1.2, -2.15));
  const desiredPos = useRef(new THREE.Vector3(0.0, 3.58, 10.05));
  const desiredLook = useRef(new THREE.Vector3(-0.08, 1.2, -2.15));
  const camRight = useRef(new THREE.Vector3(1, 0, 0));
  const camUp = useRef(new THREE.Vector3(0, 1, 0));

  const candleWarmColor = useMemo(() => new THREE.Color('#FF9532'), []);
  const candleAlarmColor = useMemo(() => new THREE.Color('#E03124'), []);
  const bossBaseColor = useMemo(() => new THREE.Color('#F0C684'), []);
  const bossLoomColor = useMemo(() => new THREE.Color('#FFB86B'), []);

  const keySpotTarget = useRef<THREE.Object3D>(new THREE.Object3D());
  const keySpotRef = useRef<THREE.SpotLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const handFillLightRef = useRef<THREE.PointLight>(null);
  const candleLightRef = useRef<THREE.PointLight>(null);
  const lampOngoingLightRef = useRef<THREE.PointLight>(null);
  const bossUplightRef = useRef<THREE.PointLight>(null);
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
      };
    }
  }, [shakeNonce, reducedMotion]);

  useEffect(() => {
    if (shockDimNonce > 0 && !reducedMotion) {
      shockDimTimer.current = 0.65;
    }
  }, [shockDimNonce, reducedMotion]);

  useEffect(() => {
    if (trinityPulseNonce > 0 && !reducedMotion) {
      pulseTimer.current = 0.26;
    }
  }, [trinityPulseNonce, reducedMotion]);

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
  const isTrinityFocus = activePresetId === 'trinity_focus';
  const isManualTopDownTabletop =
    activePresetId === 'tabletop' || activePresetId === 'tabletop_ap_open';
  const isTabletopView =
    isManualTopDownTabletop ||
    (activePresetId as string) === 'action_demo' ||
    activePresetId === 'tutorial_tabletop_ongoing';

  // Synchronously snap camera position, lookAt, FOV & key spotlight target on initial mount so Frame 0 never jumps
  useLayoutEffect(() => {
    const initialPreset = CAMERA_PRESETS[activePresetId];
    currentLook.current.set(...initialPreset.lookAt);
    desiredPos.current.set(...initialPreset.position);
    desiredLook.current.set(...initialPreset.lookAt);
    camera.position.set(...initialPreset.position);
    camera.lookAt(currentLook.current);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = initialPreset.fov;
      camera.updateProjectionMatrix();
    }
    keySpotTarget.current.position.set(-0.1, 0.0, 0.15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const preset = CAMERA_PRESETS[activePresetId];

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
    let lx = preset.lookAt[0];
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
      !isTrinityFocus &&
      !tutorialFocusTarget;
    const px = allowParallax ? pointerTarget.current.x * preset.parallaxX : 0;
    const py = allowParallax ? -pointerTarget.current.y * preset.parallaxY : 0;

    desiredPos.current.set(bx + px, by + py, bz);
    desiredLook.current.set(lx, ly, lz);

    const posLambda = reducedMotion ? 14 : isStatueFocus || isTrinityFocus || tutorialFocusTarget ? 5.8 : 5.4;
    const lookLambda = reducedMotion ? 16 : isStatueFocus || isTrinityFocus || tutorialFocusTarget ? 6.6 : 6.2;
    const kPos = 1 - Math.exp(-posLambda * dt);
    const kLook = 1 - Math.exp(-lookLambda * dt);

    camera.position.lerp(desiredPos.current, kPos);
    currentLook.current.lerp(desiredLook.current, kLook);
    camera.lookAt(currentLook.current);

    // KARDS damped impulse shake in camera right/up plane
    const sh = shakeState.current;
    let fovPunch = 0;
    if (sh.duration > 0 && sh.elapsed < sh.duration && !reducedMotion) {
      sh.elapsed += dt;
      const decay = Math.exp(-18 * sh.elapsed) * sh.amp;
      const sx = Math.sin(sh.elapsed * 72 * Math.PI * 2) * decay;
      const sy = Math.cos(sh.elapsed * 89 * Math.PI * 2) * decay * 0.85;
      camRight.current.set(1, 0, 0).applyQuaternion(camera.quaternion);
      camUp.current.set(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(camRight.current, sx);
      camera.position.addScaledVector(camUp.current, sy);
      if (sh.fovPunchDeg > 0) {
        const u = Math.min(1, sh.elapsed / sh.duration);
        fovPunch = sh.fovPunchDeg * Math.sin(u * Math.PI);
      }
    }

    if (pulseTimer.current > 0) {
      pulseTimer.current = Math.max(0, pulseTimer.current - dt);
      const phase = 1 - pulseTimer.current / 0.26;
      fovPunch = Math.max(fovPunch, 1.4 * Math.sin(phase * Math.PI));
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = preset.fov - fovPunch;
      if (Math.abs(camera.fov - targetFov) > 0.01) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-7.5 * dt));
        camera.updateProjectionMatrix();
      }
    }

    // Minimal 6-light Inscryption chiaroscuro lighting
    const lightLerp = 1 - Math.exp(-5.0 * dt);

    // 1. Overhead central desk pool SpotLight
    if (keySpotRef.current) {
      const targetSpot = (isTabletopView ? 28.0 : 23.5) * shockDimFactor;
      keySpotRef.current.intensity = THREE.MathUtils.lerp(
        keySpotRef.current.intensity,
        targetSpot,
        lightLerp,
      );
    }

    // 2. Subtle dark floor HemisphereLight (~0.08 overview, ~0.18 tabletop)
    if (hemiLightRef.current) {
      const targetHemi = (isTabletopView ? 0.18 : 0.08) * shockDimFactor;
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(
        hemiLightRef.current.intensity,
        targetHemi,
        lightLerp,
      );
    }

    // 3. PointLight #1: Soft warm fill behind player illuminating bottom hand cards
    if (handFillLightRef.current) {
      const showHandPool =
        !attractMode && !isStatueFocus && !isTrinityFocus && !isManualTopDownTabletop;
      const targetHandI = showHandPool ? (isTabletopView ? 2.4 : 3.4) * shockDimFactor : 0;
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

    // 4. PointLight #2: Flickering warm CT candle light (blends to crimson pulse during alarm)
    if (candleLightRef.current) {
      const h = THREE.MathUtils.clamp(ctHealth / 100, 0.05, 1);
      const flick =
        Math.sin(t * 11.3) * 0.16 +
        Math.sin(t * 23.7) * 0.08 +
        (h < 0.3 ? Math.sin(t * 39) * 0.2 : 0);
      const alarmPulse = alarmActive ? 0.5 + 0.5 * Math.sin(t * 6.5) : 0;
      const alarmBlend = alarmActive ? 0.32 + alarmPulse * 0.42 : 0;
      candleLightRef.current.color.copy(candleWarmColor).lerp(candleAlarmColor, alarmBlend);
      const baseIntensity =
        ctHealth <= 0
          ? alarmActive
            ? 0.25 + alarmPulse * 1.15
            : 0.08
          : 2.1 + h * 2.1 + flick + alarmPulse * 0.65;
      candleLightRef.current.intensity = baseIntensity * (isStatueFocus ? 1.25 : 1.0);
    }

    // 5. PointLight #3: Right-back emerald banker-lamp fill illuminating Ongoing Regime slots
    if (lampOngoingLightRef.current) {
      const targetLamp = (isTabletopView ? 6.0 : 5.2) * shockDimFactor;
      lampOngoingLightRef.current.intensity = THREE.MathUtils.lerp(
        lampOngoingLightRef.current.intensity,
        targetLamp,
        lightLerp,
      );
    }

    // 6. PointLight #4: Dramatic low uplight shining UPWARD onto Boss mask, spectacles, brim & hands
    if (bossUplightRef.current) {
      const isBossClose = activePresetId === 'boss_loom' || activePresetId === 'tutorial_enemy';
      const targetUplight = isBossClose ? 7.6 : isTabletopView ? 2.6 : 5.8;
      bossUplightRef.current.intensity = THREE.MathUtils.lerp(
        bossUplightRef.current.intensity,
        targetUplight,
        lightLerp,
      );
      bossUplightRef.current.color.lerp(isBossClose ? bossLoomColor : bossBaseColor, lightLerp);
    }

    if (scene.fog instanceof THREE.Fog) {
      const targetNear = isTabletopView ? 28.0 : 24.5;
      const targetFar = isTabletopView ? 58.0 : 48.0;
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
      <hemisphereLight ref={hemiLightRef} args={['#E8C99B', '#0B0604', 0.08]} />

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

      {/* Light 4/6 (PointLight #2): Flickering warm CT candle glow (blends to crimson on alarm) */}
      <pointLight
        ref={candleLightRef}
        position={[
          STATUE_LAYOUT.CT.basePos[0] + 0.12,
          STATUE_LAYOUT.CT.basePos[1] + 1.5,
          STATUE_LAYOUT.CT.basePos[2] + 0.12,
        ]}
        intensity={3.4}
        distance={6.4}
        decay={1.8}
        color="#FF9532"
      />

      {/* Light 5/6 (PointLight #3): Localized back-right emerald banker-lamp glow for Ongoing Regime slots */}
      <pointLight
        ref={lampOngoingLightRef}
        position={[5.05, 1.95, -1.35]}
        intensity={5.2}
        distance={7.5}
        decay={1.8}
        color="#F5CF8E"
      />

      {/* Light 6/6 (PointLight #4): Dramatic low uplight shining UPWARD onto Boss mask, spectacles, brim & hands */}
      <pointLight
        ref={bossUplightRef}
        position={[-0.1, 0.58, -3.55]}
        intensity={5.8}
        distance={7.2}
        decay={1.75}
        color="#F0C684"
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
