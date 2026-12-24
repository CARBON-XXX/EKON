import React, { useEffect, useLayoutEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/** Materials that write this alpha are scenery: FilmGrade shows them as coarse pixels. Everything else stays sharp. */
export const SCENERY_ALPHA = 0;

/** Side of one scenery pixel, in CSS pixels */
const SCENERY_PIXEL = 2;

/**
 * The whole picture as it comes off a bad monitor: few colours, ordered dithering, a muddy maroon cast and grain.
 * Draws the scene as usual (own antialiasing and tone mapping), copies that frame, and lays one graded quad over it.
 * Cards and instruments keep full resolution, so their text reads as before.
 */
export const FilmGrade: React.FC<{ reducedMotion?: boolean }> = ({ reducedMotion = false }) => {
  const film = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uFrame: { value: null as THREE.Texture | null },
        uSize: { value: new THREE.Vector2(1, 1) },
        uPixel: { value: 1 },
        uTick: { value: 0 },
      },
      vertexShader: /* glsl */ `
        void main() {
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFrame;
        uniform vec2 uSize;
        uniform float uPixel;
        uniform float uTick;

        float bayer2(vec2 p) {
          p = floor(p);
          return fract(p.x * 0.5 + p.y * p.y * 0.75);
        }
        float bayer4(vec2 p) { return bayer2(p * 0.5) * 0.25 + bayer2(p); }

        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }

        void main() {
          vec4 here = texture2D(uFrame, gl_FragCoord.xy / uSize);
          vec3 col = here.rgb;
          float cell = max(1.0, floor(uPixel + 0.5));
          float levels = 34.0;
          float drain = 0.42;
          if (here.a < 0.5) {
            float block = max(1.0, floor(uPixel * ${SCENERY_PIXEL.toFixed(1)} + 0.5));
            vec4 coarse = texture2D(uFrame, (floor(gl_FragCoord.xy / block) + 0.5) * block / uSize);
            // Never drag a sharp foreground pixel into the scenery
            if (coarse.a < 0.5) col = coarse.rgb;
            cell = block;
            levels = 15.0;
            drain = 0.56;
          }

          // Drain it, then stain it: shadows go to a grey maroon, highlights stay a sickly bone
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 stain = mix(vec3(1.24, 0.92, 0.95), vec3(1.07, 1.0, 0.88), smoothstep(0.05, 0.62, luma));
          col = mix(col, luma * stain, drain);
          // True black stays empty instead of filling with dither dots
          col = max(col - 0.030, 0.0) * 1.075;

          vec2 grid = floor(gl_FragCoord.xy / cell);
          col += (hash(grid + uTick * 41.0) - 0.5) * (0.012 + 0.05 * sqrt(max(luma, 0.0)) * (1.0 - luma));

          float dither = bayer4(grid) + 1.0 / 32.0;
          col = floor(col * levels + dither) / levels;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    return { material, quad, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), size: new THREE.Vector2() };
  }, []);

  useEffect(
    () => () => {
      film.material.uniforms.uFrame.value?.dispose();
      film.material.uniforms.uFrame.value = null;
      film.material.dispose();
      film.quad.geometry.dispose();
    },
    [film],
  );

  // Nothing is drawn before every shader is there (CompileFirst in BankerDeskScene.tsx)
  const stage = useThree((three) => three.scene);
  useLayoutEffect(() => {
    stage.userData.compiling = true;
  }, [stage]);

  // Any positive priority hands the frame over to this component
  useFrame(({ gl, scene, camera, clock }) => {
    if (scene.userData.compiling) return;
    const u = film.material.uniforms;
    gl.info.autoReset = false;
    gl.info.reset();
    gl.render(scene, camera);

    gl.getDrawingBufferSize(film.size);
    if (!u.uFrame.value || u.uSize.value.x !== film.size.x || u.uSize.value.y !== film.size.y) {
      u.uFrame.value?.dispose();
      const frame = new THREE.FramebufferTexture(film.size.x, film.size.y);
      frame.minFilter = frame.magFilter = THREE.NearestFilter;
      frame.generateMipmaps = false;
      u.uFrame.value = frame;
      u.uSize.value.copy(film.size);
    }
    gl.copyFramebufferToTexture(u.uFrame.value);
    u.uPixel.value = gl.getPixelRatio();
    if (!reducedMotion) u.uTick.value = Math.floor(clock.elapsedTime * 14) % 97;

    gl.autoClear = false;
    gl.render(film.scene, film.camera);
    gl.autoClear = true;
  }, 1);

  return null;
};
