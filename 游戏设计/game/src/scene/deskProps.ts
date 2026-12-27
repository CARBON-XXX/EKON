import { useMemo } from 'react';
import * as THREE from 'three';
import type { VisualStyle } from '../settings/graphicsSettings';
import { preloadPictures, usePictures, useStyledGLTF, useTableVisualStyle } from './tablePictures';

/** Built by scripts/build_props.py: the three gauges on the left, the machine that deals, the lever that settles, the card shredder, and everything else on the table */
export type PropSet = 'statues' | 'dealer' | 'console' | 'desk' | 'shredder';

const modelUrl = (set: PropSet) => `./assets/models/props_${set}.glb`;
const textureUrls = (set: PropSet) => ['base', 'normal', 'orm'].map((kind) => `./assets/models/props_${set}_${kind}.webp`);

/** The candle's own light. It reaches these props only, so it needs no real-time lamp and no shadow map. */
export const candleLight = {
  /** World position of the flame */
  position: { value: new THREE.Vector3(0, -50, 0) },
  power: { value: 0 },
};

/** The same for the warning lamp of the dealing machine, which only lights the machine itself */
export const beaconLight = {
  position: { value: new THREE.Vector3(0, -50, 0) },
  /** Colour times strength, black while the lamp is off */
  color: { value: new THREE.Color(0, 0, 0) },
};

const CANDLE_VERTEX = /* glsl */ `
  uniform vec3 uFlamePosition;
  varying vec3 vToFlame;
  #ifdef BEACON
    uniform vec3 uBeaconPosition;
    varying vec3 vToBeacon;
  #endif
`;

const CANDLE_REACH = /* glsl */ `
  vToFlame = (viewMatrix * vec4(uFlamePosition, 1.0)).xyz - mvPosition.xyz;
  #ifdef BEACON
    vToBeacon = (viewMatrix * vec4(uBeaconPosition, 1.0)).xyz - mvPosition.xyz;
  #endif
`;

const CANDLE_FRAGMENT = /* glsl */ `
  uniform float uFlamePower;
  uniform float uWax;
  varying vec3 vToFlame;
  #ifdef BEACON
    uniform vec3 uBeaconColor;
    varying vec3 vToBeacon;
  #endif
`;

const CANDLE_LIGHT = /* glsl */ `
  float flameReach = length(vToFlame);
  // Wax lets some of it through; everything else is lit from the side it faces
  float flameFacing = max(dot(normal, vToFlame / max(flameReach, 0.001)), 0.0);
  float flameLight = mix(flameFacing / (0.05 + flameReach * flameReach * 2.4), 2.6 * exp(-flameReach * 5.5) + 0.35 * flameFacing, uWax);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.50, 0.17) * flameLight * uFlamePower;
  #ifdef BEACON
    float beaconReach = length(vToBeacon);
    float beaconFacing = max(dot(normal, vToBeacon / max(beaconReach, 0.001)), 0.0);
    totalEmissiveRadiance += diffuseColor.rgb * uBeaconColor * beaconFacing / (0.05 + beaconReach * beaconReach * 2.4);
  #endif
`;

export function litByCandle(material: THREE.MeshStandardMaterial, wax = 0): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlamePosition = candleLight.position;
    shader.uniforms.uFlamePower = candleLight.power;
    shader.uniforms.uWax = { value: wax };
    shader.uniforms.uBeaconPosition = beaconLight.position;
    shader.uniforms.uBeaconColor = beaconLight.color;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${CANDLE_VERTEX}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${CANDLE_REACH}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CANDLE_FRAGMENT}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${CANDLE_LIGHT}`);
  };
  material.customProgramCacheKey = () => 'prop-candle';
  return material;
}

/** Weakly keyed to the albedo texture so old materials are GC'd as soon as inactive style textures are disposed */
const atlases = new WeakMap<THREE.Texture, Map<VisualStyle, THREE.MeshStandardMaterial>>();

/** All parts of a set share one atlas, so they share one material too. */
function atlasMaterial(
  set: PropSet,
  [map, normalMap, orm]: THREE.Texture[],
  style: VisualStyle,
): THREE.MeshStandardMaterial {
  let byStyle = atlases.get(map);
  if (!byStyle) {
    byStyle = new Map();
    atlases.set(map, byStyle);
  }
  let material = byStyle.get(style);
  if (!material) {
    const gritty = style === 'gritty';
    material = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: gritty ? new THREE.Vector2(1.0, 1.0) : new THREE.Vector2(0.42, 0.42),
      aoMap: orm,
      aoMapIntensity: gritty ? 1.0 : 0.62,
      roughnessMap: orm,
      metalnessMap: orm,
      roughness: 1,
      metalness: 1,
      // Shredder is unique to this branch; warm-darken slightly in gritty mode so it blends into the rusted desk
      ...(gritty && set === 'shredder' ? { color: new THREE.Color('#cfc2ae') } : {}),
    });
    if (set === 'statues' || set === 'dealer') litByCandle(material);
    if (set === 'dealer') material.defines = { ...material.defines, BEACON: '' };
    byStyle.set(style, material);
  }
  return material;
}

export function useDeskProps(set: PropSet) {
  const style = useTableVisualStyle();
  const { nodes } = useStyledGLTF(modelUrl(set)) as unknown as { nodes: Record<string, THREE.Mesh> };
  const textures = usePictures(textureUrls(set));
  return useMemo(
    () => ({
      material: atlasMaterial(set, textures, style),
      /** Geometry of one part, around the pivot it was built with */
      part: (name: string): THREE.BufferGeometry => nodes[name].geometry,
    }),
    [set, nodes, textures, style],
  );
}

/** Its model is on the list in tablePictures.tsx; registers the texture set for the active style */
export function preloadDeskProps(set: PropSet) {
  preloadPictures(textureUrls(set));
}
