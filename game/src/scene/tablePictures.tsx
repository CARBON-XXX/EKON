import React, { Suspense } from 'react';
import { useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { deliver } from '../net/delivery';

/**
 * The pictures of the table (its baked light and the surfaces of its props). An <img> is only decoded when it is handed to
 * the graphics chip, on the page's own thread: twenty of them at once held everything up for most of a second. These are
 * decoded aside, handed over one at a time, and let go again, so they take no memory beside the chip's.
 */
interface PictureSet {
  urls: readonly string[];
  /** For surfaces whose v runs upwards; what comes out of a .glb runs down */
  upright: boolean;
}

interface Hung {
  textures: THREE.Texture[];
  ready: Promise<void>;
  state: 'coming' | 'there' | 'failed';
  error?: unknown;
}

const LINEAR = /_(normal|orm)\.webp$/;
const known = new Map<string, PictureSet>();
const walls = new WeakMap<THREE.WebGLRenderer, Map<string, Hung>>();

/** Safari decodes these, but takes no notice of the options */
const aside =
  typeof createImageBitmap === 'function' && !(/safari/i.test(navigator.userAgent) && !/chrome|chromium|android/i.test(navigator.userAgent));

const keyOf = (urls: readonly string[]) => urls.join('|');

async function hang(gl: THREE.WebGLRenderer, texture: THREE.Texture, url: string, upright: boolean): Promise<void> {
  if (aside) {
    const picture = await createImageBitmap(await deliver(url), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
      ...(upright ? { imageOrientation: 'flipY' as const } : {}),
    });
    texture.image = picture;
    texture.needsUpdate = true;
    gl.initTexture(texture);
    texture.image = null;
    picture.close();
    return;
  }
  const picture = new Image();
  const file = URL.createObjectURL(await deliver(url));
  picture.src = file;
  await picture.decode();
  URL.revokeObjectURL(file);
  texture.image = picture;
  texture.flipY = upright;
  texture.needsUpdate = true;
  gl.initTexture(texture);
}

function hangSet(gl: THREE.WebGLRenderer, { urls, upright }: PictureSet): Hung {
  const textures = urls.map((url) => {
    const texture = new THREE.Texture();
    texture.name = url;
    texture.flipY = false;
    texture.anisotropy = 4;
    if (!LINEAR.test(url)) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  });
  const hung: Hung = { textures, state: 'coming', ready: Promise.resolve() };
  hung.ready = Promise.all(urls.map((url, i) => hang(gl, textures[i], url, upright))).then(
    () => {
      hung.state = 'there';
    },
    (error: unknown) => {
      hung.state = 'failed';
      hung.error = error;
    },
  );
  return hung;
}

/** All pictures known by now, on this renderer. The first call starts them all, so none waits for another. */
function wallOf(gl: THREE.WebGLRenderer): Map<string, Hung> {
  let wall = walls.get(gl);
  if (!wall) {
    wall = new Map();
    walls.set(gl, wall);
    const hangings = wall;
    // The chip has lost everything it was given
    gl.domElement.addEventListener('webglcontextrestored', () => {
      for (const [key, hung] of hangings) {
        const { urls, upright } = known.get(key)!;
        urls.forEach((url, i) => void hang(gl, hung.textures[i], url, upright).catch(() => {}));
      }
    });
  }
  for (const [key, set] of known) if (!wall.has(key)) wall.set(key, hangSet(gl, set));
  return wall;
}

function look(hung: Hung): THREE.Texture[] {
  if (hung.state === 'coming') throw hung.ready;
  if (hung.state === 'failed') throw hung.error;
  return hung.textures;
}

/** Fetched while the player is still in the menus */
export function preloadPictures(urls: readonly string[], upright = false): void {
  known.set(keyOf(urls), { urls, upright });
  for (const url of urls) void deliver(url).catch(() => {});
}

export function usePictures(urls: readonly string[]): THREE.Texture[] {
  const gl = useThree((s) => s.gl);
  const key = keyOf(urls);
  if (!known.has(key)) throw new Error(`Not preloaded: ${key}`);
  return look(wallOf(gl).get(key)!);
}

const MODELS = [
  'card_entity_3d',
  'desk_environment',
  'back_room',
  'enemy_banker',
  'banker_arm',
  'banker_hand_left',
  'banker_hand_right',
  'props_desk',
  'props_console',
  'props_dealer',
  'props_statues',
].map((name) => `./assets/models/${name}.glb`);

/** The loader is given a model's address and finds the file that has already come */
const unpacked = new Map<string, string>();
THREE.DefaultLoadingManager.setURLModifier((url) => unpacked.get(url) ?? url);

const crates: Hung = { textures: [], state: 'coming', ready: Promise.resolve() };
crates.ready = Promise.all(
  MODELS.map(async (url) => {
    unpacked.set(url, URL.createObjectURL(await deliver(url)));
    useGLTF.preload(url);
  }),
).then(
  () => {
    crates.state = 'there';
  },
  (error: unknown) => {
    crates.state = 'failed';
    crates.error = error;
  },
);

const Delivered: React.FC<React.PropsWithChildren> = ({ children }) => {
  const gl = useThree((s) => s.gl);
  const wall = wallOf(gl);
  look(crates);
  for (const url of MODELS) useGLTF(url);
  for (const hung of wall.values()) look(hung);
  return <>{children}</>;
};

/**
 * Lets the table be put together once everything for it is here. If one of its parts had to wait for a file, React would
 * throw away what it has done so far and start over, once for every such file.
 */
export const WhenDelivered: React.FC<React.PropsWithChildren> = ({ children }) => (
  <Suspense fallback={null}>
    <Delivered>{children}</Delivered>
  </Suspense>
);
