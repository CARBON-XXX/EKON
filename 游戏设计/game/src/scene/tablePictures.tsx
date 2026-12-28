import React, { Suspense, createContext, useContext, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { deliver, releaseDelivered, tableIsOrdered } from '../net/delivery';
import { getActiveVisualStyle, type VisualStyle } from '../settings/graphicsSettings';

/**
 * The pictures & GLBs of the table (baked light, prop atlases, and meshes).
 * - Routes style-specific assets between `./assets/models/...` ('clean') and `./assets/models/gritty/...` ('gritty').
 * - Decodes off the main thread, caps runtime GPU texture dimensions to `maxTexPx` without touching original files on disk,
 *   uploads via `gl.initTexture`, and immediately drops CPU bitmaps & delivered Blobs to minimize unified memory usage.
 * - Evicts and disposes inactive style GPU textures & GLTF caches when switching visual style or texture tier.
 */
interface PictureSet {
  urls: readonly string[];
  /** For surfaces whose v runs upwards; what comes out of a .glb runs down */
  upright: boolean;
}

interface Hung {
  style: VisualStyle;
  maxTexPx: number;
  urls: readonly string[];
  upright: boolean;
  textures: THREE.Texture[];
  ready: Promise<void>;
  state: 'coming' | 'there' | 'failed';
  error?: unknown;
}

interface TableDeliveryState {
  style: VisualStyle;
  maxTexPx: number;
}

const TableStyleContext = createContext<TableDeliveryState>({
  style: getActiveVisualStyle(),
  maxTexPx: 1024,
});

const LINEAR = /_(normal|orm)\.webp$/;
const ORM = /_orm\.webp$/;
const MODEL_PREFIX = './assets/models/';

/** Assets that have dedicated `'gritty'` variants under `./assets/models/gritty/` */
const GRITTY_ASSET_FILES = new Set([
  'back_room.glb',
  'back_room_main.webp',
  'back_room_red.webp',
  'back_room_tube.webp',
  'enemy_banker.glb',
  'banker_main.webp',
  'banker_red.webp',
  'banker_eyes.webp',
  'banker_arm.glb',
  'banker_arm_main.webp',
  'banker_arm_red.webp',
  'banker_hand_left.glb',
  'banker_hand_right.glb',
  'banker_glove.webp',
  'banker_glove_normal.webp',
  'props_console.glb',
  'props_console_base.webp',
  'props_console_normal.webp',
  'props_console_orm.webp',
  'props_dealer.glb',
  'props_dealer_base.webp',
  'props_dealer_normal.webp',
  'props_dealer_orm.webp',
  'props_desk.glb',
  'props_desk_base.webp',
  'props_desk_normal.webp',
  'props_desk_orm.webp',
  'props_desk_shade.webp',
  'props_statues.glb',
  'props_statues_base.webp',
  'props_statues_normal.webp',
  'props_statues_orm.webp',
]);

export function resolveStyledAssetUrl(baseUrl: string, style: VisualStyle): string {
  if (style !== 'gritty' || !baseUrl.startsWith(MODEL_PREFIX)) return baseUrl;
  const filename = baseUrl.slice(MODEL_PREFIX.length);
  if (GRITTY_ASSET_FILES.has(filename)) {
    return `${MODEL_PREFIX}gritty/${filename}`;
  }
  return baseUrl;
}

const known = new Map<string, PictureSet>();
const walls = new WeakMap<THREE.WebGLRenderer, Map<string, Hung>>();

/** Safari decodes these, but takes no notice of the options */
const aside =
  typeof createImageBitmap === 'function' &&
  !(/safari/i.test(navigator.userAgent) && !/chrome|chromium|android/i.test(navigator.userAgent));

const setKeyOf = (urls: readonly string[]) => urls.join('|');
const wallKeyOf = (style: VisualStyle, maxTexPx: number, baseKey: string) => `${style}|${maxTexPx}|${baseKey}`;

function targetCapFor(url: string, maxTexPx: number): number {
  if (ORM.test(url)) return Math.min(maxTexPx, 512);
  if (url.endsWith('_shade.webp')) return Math.min(maxTexPx, 1024);
  return maxTexPx;
}

async function hang(
  gl: THREE.WebGLRenderer,
  texture: THREE.Texture,
  actualUrl: string,
  upright: boolean,
  maxTexPx: number,
): Promise<void> {
  const cap = targetCapFor(actualUrl, maxTexPx);
  const blob = await deliver(actualUrl);
  if (aside) {
    let picture = await createImageBitmap(blob, {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
      ...(upright ? { imageOrientation: 'flipY' as const } : {}),
    });
    const maxDim = Math.max(picture.width, picture.height);
    if (cap > 0 && maxDim > cap) {
      const scale = cap / maxDim;
      const rw = Math.max(1, Math.round(picture.width * scale));
      const rh = Math.max(1, Math.round(picture.height * scale));
      const resized = await createImageBitmap(picture, 0, 0, picture.width, picture.height, {
        resizeWidth: rw,
        resizeHeight: rh,
        resizeQuality: 'high',
      });
      picture.close();
      picture = resized;
    }
    texture.image = picture;
    texture.needsUpdate = true;
    gl.initTexture(texture);
    texture.image = null;
    picture.close();
    releaseDelivered(actualUrl);
    return;
  }

  const picture = new Image();
  const objectUrl = URL.createObjectURL(blob);
  try {
    picture.src = objectUrl;
    await picture.decode();
    const maxDim = Math.max(picture.naturalWidth, picture.naturalHeight);
    if (cap > 0 && maxDim > cap) {
      const scale = cap / maxDim;
      const rw = Math.max(1, Math.round(picture.naturalWidth * scale));
      const rh = Math.max(1, Math.round(picture.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = rw;
      canvas.height = rh;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, 0, 0, rw, rh);
        texture.image = canvas;
        texture.flipY = upright;
        texture.needsUpdate = true;
        gl.initTexture(texture);
        texture.image = null;
        canvas.width = 0;
        canvas.height = 0;
      }
    } else {
      texture.image = picture;
      texture.flipY = upright;
      texture.needsUpdate = true;
      gl.initTexture(texture);
      texture.image = null;
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
    picture.src = '';
    releaseDelivered(actualUrl);
  }
}

function hangSet(
  gl: THREE.WebGLRenderer,
  { urls, upright }: PictureSet,
  style: VisualStyle,
  maxTexPx: number,
): Hung {
  const actualUrls = urls.map((u) => resolveStyledAssetUrl(u, style));
  const textures = actualUrls.map((url) => {
    const texture = new THREE.Texture();
    texture.name = url;
    texture.flipY = false;
    texture.anisotropy = maxTexPx <= 512 ? 2 : 4;
    if (!LINEAR.test(url)) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  });
  const hung: Hung = {
    style,
    maxTexPx,
    urls: actualUrls,
    upright,
    textures,
    state: 'coming',
    ready: Promise.resolve(),
  };
  hung.ready = Promise.all(actualUrls.map((url, i) => hang(gl, textures[i], url, upright, maxTexPx))).then(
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

/** Ensures all registered picture sets for `(style, maxTexPx)` exist on this renderer. */
function wallOf(gl: THREE.WebGLRenderer, style: VisualStyle, maxTexPx: number): Map<string, Hung> {
  let wall = walls.get(gl);
  if (!wall) {
    wall = new Map();
    walls.set(gl, wall);
    const hangings = wall;
    // The chip has lost everything it was given
    gl.domElement.addEventListener('webglcontextrestored', () => {
      for (const hung of hangings.values()) {
        hung.urls.forEach((url, i) => void hang(gl, hung.textures[i], url, hung.upright, hung.maxTexPx).catch(() => {}));
      }
    });
  }
  for (const [baseKey, set] of known) {
    const wKey = wallKeyOf(style, maxTexPx, baseKey);
    if (!wall.has(wKey)) {
      wall.set(wKey, hangSet(gl, set, style, maxTexPx));
    }
  }
  return wall;
}

function look(hung: Hung): THREE.Texture[] {
  if (hung.state === 'coming') throw hung.ready;
  if (hung.state === 'failed') throw hung.error;
  return hung.textures;
}

/** Registers a logical picture set; actual download happens only for the active visual style. */
export function preloadPictures(urls: readonly string[], upright = false): void {
  const key = setKeyOf(urls);
  if (!known.has(key)) {
    known.set(key, { urls, upright });
  }
}

export function usePictures(urls: readonly string[]): THREE.Texture[] {
  const gl = useThree((s) => s.gl);
  const { style, maxTexPx } = useContext(TableStyleContext);
  const baseKey = setKeyOf(urls);
  if (!known.has(baseKey)) {
    known.set(baseKey, { urls, upright: false });
  }
  const wKey = wallKeyOf(style, maxTexPx, baseKey);
  return look(wallOf(gl, style, maxTexPx).get(wKey)!);
}

const BASE_MODELS = [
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
  'props_shredder',
  'props_statues',
].map((name) => `${MODEL_PREFIX}${name}.glb`);

/** The loader is given a model's address and finds the delivered ObjectURL */
const unpacked = new Map<string, string>();
THREE.DefaultLoadingManager.setURLModifier((url) => unpacked.get(url) ?? url);

interface CrateBatch {
  urls: string[];
  state: 'coming' | 'there' | 'failed';
  ready: Promise<void>;
  error?: unknown;
}

const crateBatches = new Map<VisualStyle, CrateBatch>();

function ensureCrates(style: VisualStyle): CrateBatch {
  let batch = crateBatches.get(style);
  if (batch) return batch;
  const urls = BASE_MODELS.map((u) => resolveStyledAssetUrl(u, style));
  const created: CrateBatch = {
    urls,
    state: 'coming',
    ready: Promise.resolve(),
  };
  created.ready = Promise.all(
    urls.map(async (url) => {
      if (!unpacked.has(url)) {
        const blob = await deliver(url);
        unpacked.set(url, URL.createObjectURL(blob));
        releaseDelivered(url);
      }
      useGLTF.preload(url);
    }),
  ).then(
    () => {
      created.state = 'there';
    },
    (error: unknown) => {
      created.state = 'failed';
      created.error = error;
    },
  );
  crateBatches.set(style, created);
  return created;
}

/** Disposes all GPU textures and GLTF caches belonging to inactive visual styles or stale texture sizes. */
export function evictInactiveTableAssets(
  gl: THREE.WebGLRenderer,
  activeStyle: VisualStyle,
  activeMaxTexPx: number,
): void {
  const wall = walls.get(gl);
  if (wall) {
    for (const [wKey, hung] of Array.from(wall.entries())) {
      if (hung.style !== activeStyle || hung.maxTexPx !== activeMaxTexPx) {
        for (const tex of hung.textures) tex.dispose();
        wall.delete(wKey);
      }
    }
  }
  const inactiveStyle: VisualStyle = activeStyle === 'clean' ? 'gritty' : 'clean';
  const staleBatch = crateBatches.get(inactiveStyle);
  if (staleBatch) {
    const activeSet = new Set(BASE_MODELS.map((u) => resolveStyledAssetUrl(u, activeStyle)));
    for (const url of staleBatch.urls) {
      if (activeSet.has(url)) continue;
      try {
        useGLTF.clear(url);
      } catch {
        // ignore if already cleared
      }
      const objUrl = unpacked.get(url);
      if (objUrl) {
        URL.revokeObjectURL(objUrl);
        unpacked.delete(url);
      }
    }
    crateBatches.delete(inactiveStyle);
  }
}

/** Hook for components to load a GLTF routed to the active visual style ('clean' or 'gritty'). */
export function useStyledGLTF(baseUrl: string) {
  const { style } = useContext(TableStyleContext);
  return useGLTF(resolveStyledAssetUrl(baseUrl, style));
}

export function useTableVisualStyle(): VisualStyle {
  return useContext(TableStyleContext).style;
}

export function useTableMaxTexturePx(): number {
  return useContext(TableStyleContext).maxTexPx;
}

const Delivered: React.FC<React.PropsWithChildren<{ visualStyle: VisualStyle; maxTexPx: number }>> = ({
  visualStyle,
  maxTexPx,
  children,
}) => {
  const gl = useThree((s) => s.gl);
  const batch = ensureCrates(visualStyle);
  const wall = wallOf(gl, visualStyle, maxTexPx);
  tableIsOrdered();

  if (batch.state === 'coming') throw batch.ready;
  if (batch.state === 'failed') throw batch.error;
  for (const url of batch.urls) useGLTF(url);
  for (const hung of wall.values()) {
    if (hung.style === visualStyle && hung.maxTexPx === maxTexPx) {
      look(hung);
    }
  }

  useEffect(() => {
    evictInactiveTableAssets(gl, visualStyle, maxTexPx);
  }, [gl, visualStyle, maxTexPx]);

  // Also release ObjectURL wrappers once GLTF geometries are parsed into memory
  useEffect(() => {
    for (const url of batch.urls) {
      const objUrl = unpacked.get(url);
      if (objUrl) {
        URL.revokeObjectURL(objUrl);
        unpacked.delete(url);
      }
    }
  }, [batch]);

  return <>{children}</>;
};

/**
 * Lets the table be put together once everything for the active visual style is ready.
 */
export const WhenDelivered: React.FC<
  React.PropsWithChildren<{ visualStyle?: VisualStyle; maxTexPx?: number }>
> = ({ visualStyle, maxTexPx = 1024, children }) => {
  const resolvedStyle = visualStyle ?? getActiveVisualStyle();
  return (
    <TableStyleContext.Provider value={{ style: resolvedStyle, maxTexPx }}>
      <Suspense fallback={null}>
        <Delivered visualStyle={resolvedStyle} maxTexPx={maxTexPx}>
          {children}
        </Delivered>
      </Suspense>
    </TableStyleContext.Provider>
  );
};
