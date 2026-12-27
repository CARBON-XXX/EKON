import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SCENERY_ALPHA } from './fx/FilmGrade';
import { houseLights } from './houseLights';
import { preloadPictures, usePictures, useStyledGLTF, useTableVisualStyle } from './tablePictures';
import type { VisualStyle } from '../settings/graphicsSettings';

export interface BackRoomProps {
  /** The banker lamp's pull chain; the room sinks deeper into shadow when it is off */
  lampOn: boolean;
  /** Defeat drowns the room in shadow and subtly reveals emergency red accent */
  dimmed?: boolean;
  reducedMotion?: boolean;
}

const MODEL_URL = './assets/models/back_room.glb';
/** One texture per baked pass: warm desk/main light, red accent/gels, cool cove/dying tube */
const LIGHT_URLS = [
  './assets/models/back_room_main.webp',
  './assets/models/back_room_red.webp',
  './assets/models/back_room_tube.webp',
];

const CLEAN_MIX = { main: 1.15, red: 0.16, tube: 0.68 } as const;
const GRITTY_MIX = { main: 1.7, red: 1.05, tube: 2.7 } as const;

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

/**
 * Strips the 6 overhead ceiling beams/fixture housings (`Y ∈ [7.94, 8.56]`, `|X| < 8.5`, `Z ∈ [-7.35, 6.15]`)
 * from the gritty `back_room.glb` shell so high-angle overview/settlement cameras (`Y ≈ 8.8–12.1`) never clip
 * through or get occluded by them.
 */
function filterGrittyOverheadCeiling(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = source.getAttribute('position');
  const idx = source.getIndex();
  if (!pos || !idx) return source;
  const arr = idx.array;
  const kept: number[] = [];
  for (let i = 0; i < arr.length; i += 3) {
    const a = arr[i];
    const b = arr[i + 1];
    const c = arr[i + 2];
    const minY = Math.min(pos.getY(a), pos.getY(b), pos.getY(c));
    const maxY = Math.max(pos.getY(a), pos.getY(b), pos.getY(c));
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const maxZ = Math.max(pos.getZ(a), pos.getZ(b), pos.getZ(c));
    if (minY >= 7.9 && maxY <= 8.6 && Math.abs(cx) < 8.5 && maxZ > -7.36) continue;
    kept.push(a, b, c);
  }
  if (kept.length === arr.length) return source;
  const trimmed = source.clone();
  trimmed.setIndex(kept);
  return trimmed;
}

function createRoomMaterial([main, red, tube]: THREE.Texture[], style: VisualStyle): THREE.ShaderMaterial {
  const gritty = style === 'gritty';
  const mix = gritty ? GRITTY_MIX : CLEAN_MIX;
  if (gritty) {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uMainMap: { value: main },
        uRedMap: { value: red },
        uTubeMap: { value: tube },
        uMain: { value: mix.main },
        uRed: { value: mix.red },
        uTube: { value: mix.tube },
        uViewport: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMainMap;
        uniform sampler2D uRedMap;
        uniform sampler2D uTubeMap;
        uniform float uMain;
        uniform float uRed;
        uniform float uTube;
        uniform vec2 uViewport;
        varying vec2 vUv;

        // Undoes the encoding in scripts/build_back_room.py (GAIN = 3)
        vec3 light(sampler2D map) {
          return -log(max(vec3(1.0) - texture2D(map, vUv).rgb, vec3(0.003))) / 3.0;
        }

        void main() {
          vec3 col = light(uMainMap) * uMain + light(uRedMap) * uRed + light(uTubeMap) * uTube;
          vec2 lens = gl_FragCoord.xy / uViewport - 0.5;
          col *= mix(0.55, 1.0, smoothstep(0.72, 0.22, length(lens * vec2(0.92, 1.05))));
          // Film toe: the hole behind him stays empty, whatever is lit keeps its contrast
          col = 1.0 - exp(-1.25 * col * col / (col + 0.009));

          gl_FragColor = vec4(col, ${SCENERY_ALPHA.toFixed(1)});
          #include <colorspace_fragment>
        }
      `,
    });
  }

  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMainMap: { value: main },
      uRedMap: { value: red },
      uTubeMap: { value: tube },
      uMain: { value: mix.main },
      uRed: { value: mix.red },
      uTube: { value: mix.tube },
      uViewport: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMainMap;
      uniform sampler2D uRedMap;
      uniform sampler2D uTubeMap;
      uniform float uMain;
      uniform float uRed;
      uniform float uTube;
      uniform vec2 uViewport;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      vec3 light(sampler2D map) {
        return -log(max(vec3(1.0) - texture2D(map, vUv).rgb, vec3(0.003))) / 3.0;
      }

      void main() {
        vec3 col = light(uMainMap) * uMain + light(uRedMap) * uRed + light(uTubeMap) * uTube;
        vec2 lens = gl_FragCoord.xy / uViewport - 0.5;
        col *= mix(0.68, 1.0, smoothstep(0.78, 0.24, length(lens * vec2(0.92, 1.05))));

        float viewDist = length(cameraPosition - vWorldPos);
        float depthDark = mix(1.0, 0.36, smoothstep(13.0, 34.0, viewDist));

        col = 1.0 - exp(-1.15 * col * col / (col + 0.010));
        col *= depthDark;

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Dual-style surroundings behind the card table:
 * - `'clean'`: spacious darkened underground central-bank vault hall (steady atmospheric lighting).
 * - `'gritty'`: cramped brick backroom with dead speakers, spinning tape reel, mains sags, flickering tube, and red gels.
 */
export const BackRoom: React.FC<BackRoomProps> = ({ lampOn, dimmed = false, reducedMotion = false }) => {
  const style = useTableVisualStyle();
  const gritty = style === 'gritty';
  const { nodes } = useStyledGLTF(MODEL_URL) as unknown as { nodes: Record<string, THREE.Mesh> };
  const maps = usePictures(LIGHT_URLS);
  const reelRef = useRef<THREE.Mesh>(null);
  const levels = useRef({ lamp: 1, tubeNext: 3, tubeUntil: 0, dipNext: 9, dipUntil: 0 });

  const material = useMemo(() => createRoomMaterial(maps, style), [maps, style]);
  useEffect(() => () => material.dispose(), [material]);

  const rawShellGeometry = nodes.back_room_shell.geometry;
  const shellGeometry = useMemo(
    () => (gritty ? filterGrittyOverheadCeiling(rawShellGeometry) : rawShellGeometry),
    [gritty, rawShellGeometry],
  );
  useEffect(() => {
    if (shellGeometry !== rawShellGeometry) {
      return () => shellGeometry.dispose();
    }
  }, [shellGeometry, rawShellGeometry]);

  useFrame(({ clock, gl }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const u = material.uniforms;
    const l = levels.current;
    gl.getDrawingBufferSize(u.uViewport.value);
    const house = houseLights.level;

    if (gritty) {
      const gels = THREE.MathUtils.lerp(0.4, 1, house);
      l.lamp = THREE.MathUtils.damp(l.lamp, (lampOn ? 1 : 0.7) * (dimmed ? 0.3 : 1), 5, dt);
      if (reducedMotion) {
        u.uMain.value = GRITTY_MIX.main * l.lamp * house;
        u.uRed.value = GRITTY_MIX.red * l.lamp * gels;
        u.uTube.value = GRITTY_MIX.tube * l.lamp * house;
        return;
      }

      if (t > l.dipNext) {
        l.dipUntil = t + 0.09 + Math.random() * 0.12;
        l.dipNext = l.dipUntil + 9 + Math.random() * 16;
      }
      u.uMain.value = GRITTY_MIX.main * l.lamp * house * (t < l.dipUntil ? 0.72 : 1);

      if (t > l.tubeNext) {
        l.tubeUntil = t + 0.3 + Math.random() * 0.6;
        l.tubeNext = l.tubeUntil + 4 + Math.random() * 9;
      }
      const stutter = Math.sin(t * 91) * Math.sin(t * 37) > 0 ? 1 : 0.12;
      u.uTube.value = GRITTY_MIX.tube * l.lamp * house * (t < l.tubeUntil ? stutter : 0.94 + 0.06 * Math.sin(t * 23));
      u.uRed.value = GRITTY_MIX.red * l.lamp * gels * (0.92 + 0.08 * Math.sin(t * 0.7));

      if (reelRef.current) reelRef.current.rotation.z = -t * 0.7;
      return;
    }

    l.lamp = THREE.MathUtils.damp(l.lamp, (lampOn ? 1 : 0.72) * (dimmed ? 0.38 : 1), 5, dt);
    const redBoost = dimmed ? 1.85 : 1.0;
    if (reducedMotion) {
      u.uMain.value = CLEAN_MIX.main * l.lamp * house;
      u.uRed.value = CLEAN_MIX.red * l.lamp * redBoost;
      u.uTube.value = CLEAN_MIX.tube * l.lamp * house;
      return;
    }

    u.uMain.value = CLEAN_MIX.main * l.lamp * house;
    u.uTube.value = CLEAN_MIX.tube * l.lamp * house * (0.97 + 0.03 * Math.sin(t * 0.45));
    u.uRed.value = CLEAN_MIX.red * l.lamp * redBoost * (0.90 + 0.10 * Math.sin(t * 0.7));
  });

  const reelNode = gritty ? nodes.back_room_reel : undefined;

  return (
    <group name="back_room">
      <mesh geometry={shellGeometry} material={material} raycast={NOOP_RAYCAST} />
      {reelNode && (
        <mesh
          ref={reelRef}
          geometry={reelNode.geometry}
          position={reelNode.position}
          material={material}
          raycast={NOOP_RAYCAST}
        />
      )}
    </group>
  );
};

preloadPictures(LIGHT_URLS);
