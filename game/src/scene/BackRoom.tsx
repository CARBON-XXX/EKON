import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SCENERY_ALPHA } from './fx/FilmGrade';
import { houseLights } from './houseLights';
import { preloadPictures, usePictures } from './tablePictures';

export interface BackRoomProps {
  /** The banker lamp's pull chain; the room sinks a little when it is off */
  lampOn: boolean;
  /** Defeat drowns the room in shadow */
  dimmed?: boolean;
  reducedMotion?: boolean;
}

const MODEL_URL = './assets/models/back_room.glb';
/** One texture per light, so each can fade or flicker on its own: lamp over the table, red gels, dying house light */
const LIGHT_URLS = [
  './assets/models/back_room_main.webp',
  './assets/models/back_room_red.webp',
  './assets/models/back_room_tube.webp',
];

/** How much of each baked light reaches the lens. The table must stay the brightest thing in the frame. */
const MIX = { main: 1.7, red: 1.05, tube: 2.7 } as const;

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

/**
 * Shows the baked light through a lens, darkest in the corners. Grain, dithering and pixels come later, in FilmGrade.
 */
function createRoomMaterial([main, red, tube]: THREE.Texture[]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMainMap: { value: main },
      uRedMap: { value: red },
      uTubeMap: { value: tube },
      uMain: { value: MIX.main },
      uRed: { value: MIX.red },
      uTube: { value: MIX.tube },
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

/**
 * The table's surroundings: dead speakers, theatre lamps and brick around a hole in the dark, in place of the bank hall.
 * Modelled and path-traced offline by scripts/build_back_room.py; here it is two unlit draw calls and no real-time light.
 */
export const BackRoom: React.FC<BackRoomProps> = ({ lampOn, dimmed = false, reducedMotion = false }) => {
  const { nodes } = useGLTF(MODEL_URL) as unknown as { nodes: Record<string, THREE.Mesh> };
  const maps = usePictures(LIGHT_URLS);
  const reelRef = useRef<THREE.Mesh>(null);
  const levels = useRef({ lamp: 1, tubeNext: 3, tubeUntil: 0, dipNext: 9, dipUntil: 0 });

  const material = useMemo(() => createRoomMaterial(maps), [maps]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ clock, gl }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const u = material.uniforms;
    const l = levels.current;
    gl.getDrawingBufferSize(u.uViewport.value);
    const house = houseLights.level;
    const gels = THREE.MathUtils.lerp(0.4, 1, house);
    l.lamp = THREE.MathUtils.damp(l.lamp, (lampOn ? 1 : 0.7) * (dimmed ? 0.3 : 1), 5, dt);
    if (reducedMotion) {
      u.uMain.value = MIX.main * l.lamp * house;
      u.uRed.value = MIX.red * l.lamp * gels;
      u.uTube.value = MIX.tube * l.lamp * house;
      return;
    }

    // Now and then the mains sag for a moment
    if (t > l.dipNext) {
      l.dipUntil = t + 0.09 + Math.random() * 0.12;
      l.dipNext = l.dipUntil + 9 + Math.random() * 16;
    }
    u.uMain.value = MIX.main * l.lamp * house * (t < l.dipUntil ? 0.72 : 1);

    // The tube holds for a few seconds, then stutters
    if (t > l.tubeNext) {
      l.tubeUntil = t + 0.3 + Math.random() * 0.6;
      l.tubeNext = l.tubeUntil + 4 + Math.random() * 9;
    }
    const stutter = Math.sin(t * 91) * Math.sin(t * 37) > 0 ? 1 : 0.12;
    u.uTube.value = MIX.tube * l.lamp * house * (t < l.tubeUntil ? stutter : 0.94 + 0.06 * Math.sin(t * 23));

    // The red gels breathe
    u.uRed.value = MIX.red * l.lamp * gels * (0.92 + 0.08 * Math.sin(t * 0.7));

    if (reelRef.current) reelRef.current.rotation.z = -t * 0.7;
  });

  return (
    <group name="back_room">
      <mesh geometry={nodes.back_room_shell.geometry} material={material} raycast={NOOP_RAYCAST} />
      <mesh
        ref={reelRef}
        geometry={nodes.back_room_reel.geometry}
        position={nodes.back_room_reel.position}
        material={material}
        raycast={NOOP_RAYCAST}
      />
    </group>
  );
};

useGLTF.preload(MODEL_URL);
preloadPictures(LIGHT_URLS);
