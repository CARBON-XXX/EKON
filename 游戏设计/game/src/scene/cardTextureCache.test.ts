function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

// Minimal DOM canvas stub so CardTextureCache runs deterministically under Node/tsx
function installCanvasStub() {
  (globalThis as unknown as { document: unknown }).document = {
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            save() {},
            restore() {},
            scale() {},
            clearRect() {},
            fillRect() {},
            strokeRect() {},
            rect() {},
            beginPath() {},
            closePath() {},
            moveTo() {},
            lineTo() {},
            arc() {},
            quadraticCurveTo() {},
            clip() {},
            fill() {},
            stroke() {},
            drawImage() {},
            fillText() {},
            translate() {},
            rotate() {},
            measureText(text: string) {
              return { width: text.length * 10 };
            },
            createLinearGradient() {
              return { addColorStop() {} };
            },
            createRadialGradient() {
              return { addColorStop() {} };
            },
          };
        },
      };
    },
  };
}

installCanvasStub();

import type * as THREE from 'three';
import { CARD_CATALOG } from '../engine/cards';
import type { CatalogCardId } from '../engine/types';
import {
  getCardTextureCacheStats,
  getOrCreateCardTexture,
  getOrCreateUndoCardTexture,
  purgeCardTextureCache,
  releaseCardTexture,
  retainCardTexture,
} from './CardTextureCache';

function texSize(tex: THREE.CanvasTexture): [number, number] {
  const img = tex.image as { width: number; height: number };
  return [img.width, img.height];
}

const allIds = Object.keys(CARD_CATALOG) as CatalogCardId[];
check(allIds.length >= 30, 'Catalog must contain >= 30 cards for LRU stress test');

// ---------------------------------------------------------------------------
// 1. Retained live cards (e.g. leftmost retained hand cards + board ongoing + Undo)
//    must NEVER be disposed or zeroed out to 0x0 even after 150+ other card textures
//    are created across a long multi-turn match.
// ---------------------------------------------------------------------------
purgeCardTextureCache();

const liveTextures: THREE.CanvasTexture[] = [];
const disposedFlags = new WeakSet<THREE.CanvasTexture>();

function trackDispose(tex: THREE.CanvasTexture) {
  const orig = tex.dispose.bind(tex);
  tex.dispose = () => {
    disposedFlags.add(tex);
    orig();
  };
}

for (let i = 0; i < 12; i++) {
  const tex = getOrCreateCardTexture({ cardId: allIds[i], lang: 'bilingual' });
  trackDispose(tex);
  retainCardTexture(tex);
  liveTextures.push(tex);
}
const undoTex = getOrCreateUndoCardTexture(0, 'bilingual');
trackDispose(undoTex);
retainCardTexture(undoTex);
liveTextures.push(undoTex);

// Generate 160 distinct transient card texture keys (HP changes, stamped, previews, other cards)
for (let round = 0; round < 6; round++) {
  for (let i = 12; i < 40; i++) {
    getOrCreateCardTexture({
      cardId: allIds[i % allIds.length],
      lang: round % 2 === 0 ? 'bilingual' : 'en',
      hp: 10 + round,
      stamped: round >= 3,
    });
  }
}

for (const [idx, tex] of liveTextures.entries()) {
  check(
    !disposedFlags.has(tex),
    `Retained live card texture #${idx} was prematurely disposed under LRU pressure`,
  );
  const [w, h] = texSize(tex);
  check(
    w === 512 && h === 768,
    `Retained live card texture #${idx} backing canvas was zeroed out (${w}x${h}, would render solid black)`,
  );
}

const midStats = getCardTextureCacheStats();
check(
  midStats.cachedCount <= 96,
  `Idle textures should stay bounded by LRU cap (<= 96), got ${midStats.cachedCount}`,
);
check(
  midStats.retainedCount === liveTextures.length,
  `Expected ${liveTextures.length} retained textures, got ${midStats.retainedCount}`,
);

// ---------------------------------------------------------------------------
// 2. purgeCardTextureCache() while components are still mounted (e.g. React 18
//    parent-before-child cleanup / StrictMode) must defer disposal of retained
//    textures until releaseCardTexture() drops their refCount to 0.
// ---------------------------------------------------------------------------
purgeCardTextureCache();
for (const [idx, tex] of liveTextures.entries()) {
  check(
    !disposedFlags.has(tex),
    `purgeCardTextureCache() must not dispose still-retained texture #${idx}`,
  );
  const [w, h] = texSize(tex);
  check(
    w === 512 && h === 768,
    `Retained texture #${idx} must remain intact until released (got ${w}x${h})`,
  );
}
check(
  getCardTextureCacheStats().pendingDisposeCount === liveTextures.length,
  `Expected pendingDisposeCount=${liveTextures.length}, got ${getCardTextureCacheStats().pendingDisposeCount}`,
);

// Releasing all retained textures must immediately flush every deferred disposal
for (const tex of liveTextures) {
  releaseCardTexture(tex);
}
for (const [idx, tex] of liveTextures.entries()) {
  check(
    disposedFlags.has(tex),
    `Deferred texture #${idx} must be disposed once final releaseCardTexture() completes`,
  );
  const [w, h] = texSize(tex);
  check(w === 0 && h === 0, `Released deferred texture #${idx} canvas should be freed (got ${w}x${h})`);
}

const finalStats = getCardTextureCacheStats();
check(
  finalStats.cachedCount === 0 &&
    finalStats.retainedCount === 0 &&
    finalStats.pendingDisposeCount === 0,
  `Expected clean cache after full release, got ${JSON.stringify(finalStats)}`,
);

console.log(
  '[PASS] CardTextureCache LRU retention, 160-key multi-turn pressure & deferred purge verified (zero black-card evictions)',
);
