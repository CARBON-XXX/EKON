import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PracticeView } from '../data/practiceDesk';
import type { CardId, LanguageMode } from '../engine/types';
import type { CurseEntry, CurseExit } from '../sequencer/types';
import { CARD_CATALOG } from '../engine/cards';
import { Card3D } from './Card3D';
import { getOrCreateCardTexture, releaseCardTexture, retainCardTexture } from './CardTextureCache';
import { getParticleSystem } from './fx/ParticleSystem3D';
import { ANCHOR_POSITIONS, getHandSize, getHandSlotPose } from './spatialAnchors';

type Props = { effect: CurseExit; lang: LanguageMode; practice?: PracticeView; reducedMotion?: boolean };

// Shared vertical-strip paper-shred / Inscryption incineration boundary controlling the card face.
// `burnProgress` runs 0 -> 1 over the crisp <=400ms incineration window after initial card lift.
const front = `
  uniform float burnProgress;
  uniform bool ash;
  float hash(vec2 p) { return fract(sin(dot(p,vec2(41.3,289.1)))*43758.54); }
  float noise(vec2 p) {
    vec2 q=floor(p), d=fract(p);
    d=d*d*(3.-2.*d);
    return mix(mix(hash(q),hash(q+vec2(1,0)),d.x),
               mix(hash(q+vec2(0,1)),hash(q+vec2(1)),d.x),d.y);
  }
  float stripBoundary(vec2 uv) {
    float stripIdx = floor(uv.x * 9.0);
    float stripStagger = hash(vec2(stripIdx, 13.7)) * 0.22;
    float edgeTorn = 0.085 * (noise(uv * 11.0) - 0.5) + 0.04 * (noise(uv * 34.0) - 0.5);
    float sweep = ash
      ? (uv.y * 0.62 + uv.x * 0.14 + stripStagger)
      : (uv.y * 0.68 + 0.10 * abs(uv.x - 0.5) + stripStagger * 0.85);
    return clamp(0.04 + 0.86 * sweep + edgeTorn, 0.01, 0.96);
  }
`;

const paper = front + `
  uniform sampler2D face;
  uniform bool reduced;
  uniform float detonate;
  varying vec2 coord;
  void main(){
    // Cached card faces use glTF's top-left origin. The exit plane uses bottom-left UVs.
    vec3 ink = texture2D(face, vec2(coord.x, 1.0 - coord.y)).rgb;

    // Retained curse auto-detonation: card stays intact in hand while a crimson shock ring,
    // fractured ember veins, and scorched flash erupt across the face and fade back out.
    if (detonate > 0.001) {
      vec2 centered = (coord - 0.5) * vec2(1.0, 1.48);
      float radial = length(centered);
      float envelope = smoothstep(0.0, 0.14, detonate) * (1.0 - smoothstep(0.45, 1.0, detonate));
      if (reduced) {
        float edgeGlow = smoothstep(0.15, 0.72, radial);
        vec3 col = mix(ink, ink * vec3(1.18, 0.68, 0.58) + vec3(0.42, 0.06, 0.03), envelope * (0.45 + 0.4 * edgeGlow));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
        return;
      }

      float n1 = noise(coord * 13.0 + vec2(detonate * 2.4, -detonate * 1.8));
      float n2 = noise(coord * 29.0);
      float warpedR = radial + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.06;
      // Expanding detonation shockwave ring
      float waveFront = detonate * 1.08;
      float ring = exp(-pow((warpedR - waveFront) * 10.5, 2.0)) * (1.0 - smoothstep(0.55, 1.0, detonate));
      // Crimson-hot core flash on initial detonation
      float coreFlash = (1.0 - smoothstep(0.0, 0.52, radial)) * smoothstep(0.0, 0.08, detonate) * (1.0 - smoothstep(0.12, 0.55, detonate));
      // Crackling scorched curse veins across the card face
      float veinRidge = 1.0 - smoothstep(0.0, 0.085, abs(n1 - 0.5));
      float veins = veinRidge * envelope * (0.55 + 0.45 * (1.0 - smoothstep(0.1, 0.75, radial)));
      // Charred crimson-black vignette scorching around the rim
      float rimScorch = smoothstep(0.32, 0.82, radial) * envelope;

      vec3 col = mix(ink, ink * vec3(0.52, 0.24, 0.18), rimScorch * 0.62);
      col += vec3(0.95, 0.18, 0.06) * ring * 1.15;
      col += vec3(1.0, 0.56, 0.18) * ring * ring * 0.95;
      col += vec3(0.88, 0.16, 0.05) * veins * 0.9;
      col += vec3(1.0, 0.42, 0.14) * coreFlash * 0.85;
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (reduced) {
      float ashMix = smoothstep(0.0, 0.72, burnProgress);
      vec3 grey = vec3(dot(ink, vec3(0.28, 0.56, 0.16))) * vec3(0.76, 0.71, 0.64);
      vec3 col = mix(ink, grey, ashMix);
      float alpha = 1.0 - smoothstep(0.15, 1.0, burnProgress);
      if (alpha <= 0.01) discard;
      gl_FragColor = vec4(col, alpha);
      #include <colorspace_fragment>
      return;
    }

    float distanceToEdge = stripBoundary(coord) - burnProgress;
    if (distanceToEdge < 0.0) discard;

    // Subtle crisp vertical shred seam darkening right ahead of the burn/ash front
    float seam = 1.0 - smoothstep(0.0, 0.075, abs(fract(coord.x * 9.0) - 0.5));
    float seamMask = (1.0 - smoothstep(0.02, 0.24, distanceToEdge)) * seam;

    if (ash) {
      // Restrained dark umber-to-archival-ash vertical strip dissolution (zero neon glow)
      vec3 dryAsh = vec3(dot(ink, vec3(0.26, 0.58, 0.16)) * 0.72 + 0.08) * vec3(1.02, 0.97, 0.90);
      ink = mix(dryAsh, ink, smoothstep(0.0, 0.13, distanceToEdge));
      ink = mix(ink, vec3(0.12, 0.10, 0.08), seamMask * 0.65);
    } else {
      // Crisp Inscryption charcoal scorch + razor-tight ember lip
      float scorch = smoothstep(0.008, 0.056, distanceToEdge);
      ink = mix(vec3(0.028, 0.012, 0.006), ink, scorch);
      ink = mix(ink, vec3(0.02, 0.01, 0.006), seamMask * 0.72);
      float heat = 1.0 - smoothstep(0.001, 0.018, distanceToEdge);
      ink += vec3(0.95, 0.24, 0.025) * heat + vec3(0.45, 0.34, 0.08) * heat * heat * heat;
    }
    gl_FragColor = vec4(ink, 1.0);
    #include <colorspace_fragment>
  }
`;

const paperVertex = `
  varying vec2 coord;
  void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;

/** One of each material that a curse brings along (Understudies.tsx) */
export const createCurseSamples = (map: THREE.Texture): THREE.Material[] => [
  new THREE.MeshBasicMaterial({ map, toneMapped: false }),
  new THREE.ShaderMaterial({
    uniforms: {
      face: { value: map },
      burnProgress: { value: 0 },
      ash: { value: false },
      reduced: { value: false },
      detonate: { value: 0 },
    },
    vertexShader: paperVertex,
    fragmentShader: paper,
    toneMapped: false,
  }),
];

const CARD_PLANE: [number, number] = [1.2, 1.8];

/** The rest of the fan, drawn exactly where the live hand leaves it. */
function HandAround({
  hand, skip, slotCount, lang, practice,
}: { hand: CardId[]; skip: number; slotCount: number; lang: LanguageMode; practice?: PracticeView }) {
  return (
    <>
      {hand.map((id, i) => {
        if (i === skip) return null;
        const pose = getHandSlotPose(i, slotCount);
        return (
          <Card3D
            key={i}
            cardId={id}
            lang={lang}
            practiceFace={practice?.faces[id]}
            isHandCard
            position={pose.position}
            rotation={pose.rotation}
            scale={getHandSize().rest}
          />
        );
      })}
    </>
  );
}

/**
 * Burns a curse where it sits in the hand. The sheet never leaves its slot: it swells slightly as it
 * catches, chars from the bottom edge up, and the shared particle system lifts embers and dark ash off it.
 */
export function CurseExit3D({ effect, lang, practice, reducedMotion }: Props) {
  const group = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  const ignited = useRef(false);
  const ash = effect.action === 'cleanse';
  const practiceFace = practice?.faces[effect.cardId];

  const exitMap = useMemo(
    () => getOrCreateCardTexture({ cardId: effect.cardId, lang, practiceFace }),
    [effect.cardId, lang, practiceFace],
  );

  useEffect(() => {
    retainCardTexture(exitMap);
    return () => releaseCardTexture(exitMap);
  }, [exitMap]);

  const uniforms = useMemo(
    () => ({
      face: { value: exitMap },
      burnProgress: { value: 0 },
      ash: { value: ash },
      reduced: { value: Boolean(reducedMotion) },
      detonate: { value: 0 },
    }),
    [exitMap, ash, reducedMotion],
  );

  useEffect(() => {
    elapsed.current = 0;
    ignited.current = false;
    uniforms.burnProgress.value = 0;
    uniforms.detonate.value = 0;
  }, [effect.nonce, uniforms]);

  // The live hand keeps a permanent undo card at its right end outside practice mode.
  const slotCount = effect.hand.length + (practice ? 0 : 1);
  const pose = getHandSlotPose(effect.slot, slotCount);
  const burnStart = THREE.MathUtils.clamp(
    effect.burnStartRatio ?? (effect.action === 'retain' ? 0.34 : 0.22),
    0.1,
    0.55,
  );
  const burnEnd = effect.action === 'retain' ? 0.84 : 0.9;

  useFrame((_, rawDelta) => {
    if (!group.current) return;
    elapsed.current += Math.min(rawDelta, 0.05) * 1000;
    const dur = Math.max(240, effect.durationMs);
    const t = Math.min(1, elapsed.current / dur);

    if (effect.action === 'retain') {
      // Retained curse auto-detonation in hand:
      // 1) Telegraph lift & forward surge with building tremor (0 -> burnStart)
      // 2) Detonation burst: crimson shockwave shader + GPU spark/shock/ash burst + violent recoil (burnStart -> burnEnd)
      // 3) Heavy settle back into the hand slot since retained curses remain in hand (burnEnd -> 1)
      const chargeU = THREE.MathUtils.clamp(t / Math.max(0.08, burnStart), 0, 1);
      const detU = THREE.MathUtils.clamp((t - burnStart) / Math.max(0.08, burnEnd - burnStart), 0, 1);
      const settleU = THREE.MathUtils.clamp((t - burnEnd) / Math.max(0.06, 1 - burnEnd), 0, 1);

      const liftProfile =
        t < burnStart
          ? 1 - Math.pow(1 - chargeU, 2.4)
          : t < burnEnd
            ? 1 + Math.sin(detU * Math.PI) * 0.16 * (1 - detU * 0.5)
            : 1 - settleU * settleU * (3 - 2 * settleU);

      const liftY = (reducedMotion ? 0.14 : 0.36) * liftProfile;
      const liftZ = (reducedMotion ? 0.08 : 0.26) * liftProfile;

      if (t >= burnStart && !ignited.current) {
        ignited.current = true;
        if (!reducedMotion) {
          getParticleSystem().curseDetonate(
            [pose.position[0], pose.position[1] + liftY, pose.position[2] + liftZ + 0.05],
            CARD_PLANE[0] * getHandSize().rest * 1.18,
            CARD_PLANE[1] * getHandSize().rest * 1.18,
            dur * (burnEnd - burnStart),
          );
        }
      }

      const preTremor =
        !reducedMotion && t < burnStart && chargeU > 0.35
          ? Math.sin(t * 210) * 0.012 * ((chargeU - 0.35) / 0.65)
          : 0;
      const blastDecay = detU > 0 && detU < 0.7 ? Math.pow(1 - detU / 0.7, 1.7) : 0;
      const blastX = !reducedMotion ? Math.sin(detU * 190) * 0.045 * blastDecay : 0;
      const blastY = !reducedMotion ? Math.cos(detU * 155) * 0.028 * blastDecay : 0;
      const blastRotZ = !reducedMotion ? Math.sin(detU * 165) * 0.085 * blastDecay : 0;

      const scaleBoost = reducedMotion
        ? 0.06 * liftProfile
        : 0.16 * liftProfile + (detU > 0 ? Math.sin(Math.min(1, detU * 3.2) * Math.PI) * 0.13 * (1 - detU) : 0);

      group.current.position.set(
        pose.position[0] + preTremor + blastX,
        pose.position[1] + liftY + blastY,
        pose.position[2] + 0.04 + liftZ,
      );
      group.current.rotation.set(
        THREE.MathUtils.lerp(pose.rotation[0], -0.28, liftProfile * 0.65),
        pose.rotation[1] * (1 - liftProfile * 0.5),
        pose.rotation[2] * (1 - liftProfile * 0.5) + blastRotZ,
      );
      group.current.scale.setScalar(getHandSize().rest * (1 + scaleBoost));
      group.current.visible = true;
      uniforms.burnProgress.value = 0;
      uniforms.detonate.value = t < burnStart ? chargeU * 0.09 : detU;
      return;
    }

    const burnU = THREE.MathUtils.clamp((t - burnStart) / Math.max(0.05, burnEnd - burnStart), 0, 1);

    if (burnU > 0 && !ignited.current) {
      ignited.current = true;
      if (!reducedMotion) {
        getParticleSystem().curseIncinerate(
          [pose.position[0], pose.position[1], pose.position[2] + 0.04],
          CARD_PLANE[0] * getHandSize().rest,
          CARD_PLANE[1] * getHandSize().rest,
          dur * (burnEnd - burnStart),
          0,
          ash,
        );
      }
    }

    const swell = reducedMotion ? 0 : THREE.MathUtils.smoothstep(t, 0, burnStart) * 0.05;
    const shudder =
      !reducedMotion && burnU > 0 && burnU < 0.22 ? Math.sin(burnU * 140) * 0.01 * (1 - burnU / 0.22) : 0;
    group.current.position.set(pose.position[0] + shudder, pose.position[1], pose.position[2] + 0.03);
    group.current.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
    group.current.scale.setScalar(getHandSize().rest * (1 + swell));
    group.current.visible = t < 1;
    uniforms.burnProgress.value = burnU;
    uniforms.detonate.value = 0;
  });

  return (
    <>
      <HandAround hand={effect.hand} skip={effect.slot} slotCount={slotCount} lang={lang} practice={practice} />
      <group ref={group} rotation={pose.rotation}>
        <mesh renderOrder={20}>
          <planeGeometry args={CARD_PLANE} />
          <shaderMaterial
            transparent={Boolean(reducedMotion)}
            uniforms={uniforms}
            toneMapped={false}
            vertexShader={paperVertex}
            fragmentShader={paper}
          />
        </mesh>
      </group>
    </>
  );
}

/** Point on the hand close-up's view axis where the curse is held up to be read. */
const ENTRY_HOLD: readonly [number, number, number] = [0, 2.24, 7.12];

type EntryProps = { effect: CurseEntry; lang: LanguageMode; practice?: PracticeView; reducedMotion?: boolean };

/** A curse arriving: thrown from the enemy desk, held up close in dark red mist, then dropped into its slot. */
export function CurseEntry3D({ effect, lang, practice, reducedMotion }: EntryProps) {
  const group = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  const misted = useRef(false);
  const practiceFace = practice?.faces[effect.cardId];
  const slotCount = effect.hand.length + (practice ? 0 : 1);
  const pose = getHandSlotPose(effect.slot, slotCount);
  const map = useMemo(
    () => getOrCreateCardTexture({ cardId: effect.cardId, lang, practiceFace }),
    [effect.cardId, lang, practiceFace],
  );
  useEffect(() => {
    retainCardTexture(map);
    return () => releaseCardTexture(map);
  }, [map]);
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(CARD_PLANE[0], CARD_PLANE[1]);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    elapsed.current = 0;
    misted.current = false;
  }, [effect.nonce]);

  useFrame((_, rawDelta) => {
    const g = group.current;
    if (!g) return;
    elapsed.current += Math.min(rawDelta, 0.05) * 1000;
    const t = Math.min(1, elapsed.current / Math.max(240, effect.durationMs));
    const { holdStartRatio: a, holdEndRatio: b } = effect;
    const [hx, hy, hz] = ENTRY_HOLD;
    if (t < a) {
      const u = reducedMotion ? 1 : 1 - Math.pow(1 - t / a, 3);
      const [fx, fy, fz] = ANCHOR_POSITIONS.enemyHqBeam;
      g.position.set(
        THREE.MathUtils.lerp(fx, hx, u),
        THREE.MathUtils.lerp(fy + 0.4, hy, u) + Math.sin(u * Math.PI) * 0.7,
        THREE.MathUtils.lerp(fz, hz, u),
      );
      g.rotation.set(THREE.MathUtils.lerp(-1.2, -0.36, u), 0, (1 - u) * 0.5);
      g.scale.setScalar(THREE.MathUtils.lerp(0.55, 1, u));
    } else if (t < b) {
      if (!misted.current) {
        misted.current = true;
        getParticleSystem().curseMist([hx, hy, hz], effect.durationMs * (b - a));
      }
      const u = (t - a) / (b - a);
      g.position.set(hx, hy + (reducedMotion ? 0 : Math.sin(u * Math.PI) * 0.035), hz);
      g.rotation.set(-0.36, 0, 0);
      g.scale.setScalar(1 + (reducedMotion ? 0 : 0.045 * Math.sin(u * Math.PI)));
    } else {
      const u = (t - b) / Math.max(0.01, 1 - b);
      const e = u * u * (3 - 2 * u);
      g.position.set(
        THREE.MathUtils.lerp(hx, pose.position[0], e),
        THREE.MathUtils.lerp(hy, pose.position[1], e),
        THREE.MathUtils.lerp(hz, pose.position[2] + 0.03, e),
      );
      g.rotation.set(
        THREE.MathUtils.lerp(-0.36, pose.rotation[0], e),
        pose.rotation[1] * e,
        pose.rotation[2] * e,
      );
      g.scale.setScalar(THREE.MathUtils.lerp(1, getHandSize().rest, e));
    }
  });

  return (
    <>
      <HandAround hand={effect.hand} skip={effect.slot} slotCount={slotCount} lang={lang} practice={practice} />
      <group ref={group} position={[ENTRY_HOLD[0], -20, ENTRY_HOLD[2]]}>
        <mesh geometry={geometry} renderOrder={20}>
          <meshBasicMaterial map={map} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

export function CurseCaption({ effect, lang, practice }: Props) {
  const en = lang === 'en';
  const def =
    practice?.faces[effect.cardId] ??
    (effect.cardId === 'ar2_corralito_gate' ? null : CARD_CATALOG[effect.cardId]);
  const title =
    effect.action === 'cleanse'
      ? en
        ? 'Removed by policy'
        : '政策清除'
      : effect.action === 'retain'
        ? en
          ? 'Retained curse detonated'
          : '滞留引爆'
        : en
          ? 'Played to remove'
          : '打出清除';
  return (
    <aside
      data-testid="curse-caption"
      data-action={effect.action}
      role="status"
      className="fixed top-[32%] left-[5%] z-30 pointer-events-none font-songti px-5 py-4 rounded border border-[#987e54] bg-[#102021] text-[#f2e6cd]"
    >
      <b className="text-xl">{en ? def?.name.en : def?.name.zh}</b>
      <p className="mt-2 text-lg">{title}</p>
      <p
        className="font-num mt-1 text-xl"
        style={{ color: effect.action === 'cleanse' ? '#c4d3c4' : '#ecac81' }}
      >
        {effect.action === 'cleanse' ? (en ? 'No hold penalty' : '未触发滞留扣减') : effect.cost}
      </p>
    </aside>
  );
}
