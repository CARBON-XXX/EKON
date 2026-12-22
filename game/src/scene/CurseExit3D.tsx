import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PracticeView } from '../data/practiceDesk';
import type { LanguageMode } from '../engine/types';
import type { CurseExit } from '../sequencer/types';
import { CARD_CATALOG } from '../engine/cards';
import { Card3D } from './Card3D';
import { getOrCreateCardTexture } from './CardTextureCache';

type Props = { effect: CurseExit; lang: LanguageMode; practice?: PracticeView; reducedMotion?: boolean };

// Shared vertical-strip paper-shred / Inscryption incineration boundary controlling both face & ash motes.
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
  varying vec2 coord;
  void main(){
    // Cached card faces use glTF's top-left origin. The exit plane uses bottom-left UVs.
    vec3 ink = texture2D(face, vec2(coord.x, 1.0 - coord.y)).rgb;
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

export function CurseExit3D({ effect, lang, practice, reducedMotion }: Props) {
  const group = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  const ash = effect.action === 'cleanse';
  const practiceFace = practice?.faces[effect.cardId];

  const uniforms = useMemo(
    () => ({
      face: { value: getOrCreateCardTexture({ cardId: effect.cardId, lang, practiceFace }) },
      burnProgress: { value: 0 },
      ash: { value: ash },
      reduced: { value: Boolean(reducedMotion) },
    }),
    [effect.cardId, lang, practiceFace, ash, reducedMotion],
  );

  useEffect(() => {
    elapsed.current = 0;
    uniforms.burnProgress.value = 0;
  }, [effect.nonce, uniforms]);

  const motes = useMemo(() => {
    const count = ash ? 960 : 520;
    const positions = new Float32Array(count * 3);
    // Deterministic seeded distribution for crisp strip-aligned ash & ember motes
    let s = ((effect.nonce * 2654435761) >>> 0) || 1;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0xffffffff;
    };
    for (let i = 0; i < positions.length; i++) positions[i] = rand();
    return positions;
  }, [ash, effect.nonce]);

  const mid = (effect.hand.length - 1) / 2;
  const burnStart = THREE.MathUtils.clamp(
    effect.burnStartRatio ?? (effect.action === 'retain' ? 0.44 : 0.22),
    0.1,
    0.55,
  );
  const burnEnd = effect.action === 'retain' ? 0.94 : 0.90;

  useFrame((_, rawDelta) => {
    if (!group.current) return;
    const dt = Math.min(rawDelta, 0.05);
    elapsed.current += dt * 1000;
    const dur = Math.max(240, effect.durationMs);
    const t = Math.min(1, elapsed.current / dur);
    const liftWindow = Math.min(burnStart, 0.24);
    const lift = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0, liftWindow);
    const x0 = (effect.slot - mid) * 0.9;
    const burnU = THREE.MathUtils.clamp((t - burnStart) / Math.max(0.05, burnEnd - burnStart), 0, 1);

    // Subtle crisp shudder right as ignition catches, zero bouncy overshoot
    const ignitionJitter =
      !reducedMotion && burnU > 0 && burnU < 0.22
        ? Math.sin(burnU * 140) * 0.014 * (1 - burnU / 0.22)
        : 0;

    group.current.position.set(x0 * (1 - lift) + ignitionJitter, 1.27 + 0.5 * lift, 5.82 + 0.38 * lift);
    group.current.scale.setScalar(0.65 + 0.35 * lift);
    uniforms.burnProgress.value = burnU;
    group.current.visible = t < 1;
  });

  return (
    <>
      {effect.hand.map((id, i) =>
        i === effect.slot ? null : (
          <Card3D
            key={i}
            cardId={id}
            lang={lang}
            practiceFace={practice?.faces[id]}
            isHandCard
            position={[(i - mid) * 0.9, 1.03 - 0.04 * (i - mid) ** 2, 5.54]}
            rotation={[-0.3, 0, -0.065 * (i - mid)]}
            scale={0.7}
          />
        ),
      )}
      <group ref={group} rotation={[-0.36, 0, 0]}>
        <mesh renderOrder={20}>
          <planeGeometry args={[1.36, 2.04]} />
          <shaderMaterial
            transparent={Boolean(reducedMotion)}
            uniforms={uniforms}
            toneMapped={false}
            vertexShader={`
              varying vec2 coord;
              void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
            `}
            fragmentShader={paper}
          />
        </mesh>
        {!reducedMotion && (
          <points frustumCulled={false} renderOrder={22}>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[motes, 3]} />
            </bufferGeometry>
            <shaderMaterial
              transparent
              depthWrite={false}
              toneMapped={false}
              uniforms={uniforms}
              vertexShader={
                front +
                `
                varying float alpha;
                varying float seed;
                void main(){
                  seed = position.z;
                  float age = burnProgress - stripBoundary(position.xy);
                  float a = clamp(age / (0.18 + 0.22 * seed), 0.0, 1.0);
                  alpha = step(0.0, age) * (1.0 - a) * (1.0 - smoothstep(0.88, 1.0, burnProgress));
                  vec2 p = (position.xy - 0.5) * vec2(1.36, 2.04);
                  if (ash) {
                    p.x += (0.28 + seed * 0.95) * a * a;
                    p.y += a * (0.48 + 0.52 * seed + 0.12 * sin(7.0 * a + seed * 18.0));
                  } else {
                    p.x += a * (0.14 * sin(seed * 48.0 + 7.0 * a) + (seed - 0.5) * 0.32);
                    p.y += a * (0.42 + seed * 0.96);
                  }
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.035 + 0.28 * a * seed, 1.0);
                  gl_PointSize = (1.0 - 0.55 * a) * (ash ? 1.8 + seed * 3.4 : 1.2 + seed * 2.8);
                }
              `
              }
              fragmentShader={`
                uniform bool ash;
                varying float alpha;
                varying float seed;
                void main(){
                  float r = length(gl_PointCoord - 0.5);
                  vec3 ashCol = mix(vec3(0.24, 0.21, 0.18), vec3(0.62, 0.58, 0.52), seed);
                  vec3 emberCol = mix(vec3(0.18, 0.14, 0.11), vec3(0.95, 0.22, 0.04), step(0.45, seed));
                  vec3 color = ash ? ashCol : emberCol;
                  gl_FragColor = vec4(color, alpha * (1.0 - smoothstep(0.24, 0.5, r)));
                  #include <colorspace_fragment>
                }
              `}
            />
          </points>
        )}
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
          ? 'Held at turn end'
          : '回合末滞留'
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
