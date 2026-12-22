import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PracticeView } from '../data/practiceDesk';
import type { EnemyRole, KillVariant, LanguageMode } from '../engine/types';
import type { EnemyExit } from '../sequencer/types';
import { getOrCreateCardTexture } from './CardTextureCache';

type Props = {
  effect: EnemyExit;
  lang: LanguageMode;
  practice?: PracticeView;
  reducedMotion?: boolean;
};

type ExtendedEnemyExit = EnemyExit & {
  holdMs?: number;
  animDurationMs?: number;
};

type DeathVfxMode =
  | 'precision'
  | 'overkill'
  | 'chain_guard'
  | 'chain_booster'
  | 'chain_spawner'
  | 'multi_sweep'
  | 'boss_shatter';

const CARD_W = 1.04;
const CARD_H = 1.54;
const STRIP_COLS = 4;
const STRIP_ROWS = 4;
const SPARK_COUNT = 54;
const EMBER_COUNT = 26;
const GUARD_RAIL_COUNT = 12;
const GUARD_BOLT_COUNT = 4;
const BOOSTER_ARC_COUNT = 6;
const PRISM_SHARD_COUNT = 16;
const SUNBURST_RAY_COUNT = 12;
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

function deterministicRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function resolveDeathVfxMode(variant: KillVariant, role?: EnemyRole): DeathVfxMode {
  if (variant === 'boss_shatter') return 'boss_shatter';
  if (variant === 'overkill') return 'overkill';
  if (variant === 'multi_sweep') return 'multi_sweep';
  if (variant === 'chain_break') {
    if (role === 'booster') return 'chain_booster';
    if (role === 'spawner') return 'chain_spawner';
    return 'chain_guard';
  }
  return 'precision';
}

interface TimingPhases {
  totalDur: number;
  impactMs: number;
  activeDurMs: number;
  totalU: number;
  preU: number;
  activeAfter: number;
  totalAfter: number;
}

/**
 * Synchronizes contact/detonation strictly to `effect.impactRatio` while separating
 * the main physical destruction window (`activeAfter`) from any trailing post-death
 * settle hold (`totalAfter`) so the closeup remains vivid and readable for ~0.5s.
 */
function computeTimingPhases(
  elapsedMs: number,
  effect: EnemyExit,
  reducedMotion?: boolean,
): TimingPhases {
  const ext = effect as ExtendedEnemyExit;
  const totalDur = Math.max(360, effect.durationMs);
  const impactU = THREE.MathUtils.clamp(
    effect.impactRatio ?? (reducedMotion ? 0.14 : 0.24),
    0.05,
    0.55,
  );
  const impactMs = totalDur * impactU;

  let activeDurMs: number;
  if (typeof ext.animDurationMs === 'number' && ext.animDurationMs > 0) {
    activeDurMs = THREE.MathUtils.clamp(
      ext.animDurationMs,
      Math.min(totalDur, impactMs + 200),
      totalDur,
    );
  } else if (typeof ext.holdMs === 'number' && ext.holdMs > 0) {
    activeDurMs = THREE.MathUtils.clamp(
      totalDur - ext.holdMs,
      Math.min(totalDur, impactMs + 200),
      totalDur,
    );
  } else if (totalDur >= 950) {
    const minusHold = Math.max(380, totalDur - 500);
    activeDurMs = THREE.MathUtils.clamp(
      minusHold,
      Math.min(totalDur * 0.72, Math.max(impactMs + 260, totalDur * 0.62)),
      totalDur * 0.74,
    );
  } else {
    activeDurMs = totalDur;
  }

  const totalU = Math.min(1, elapsedMs / totalDur);
  const preU = THREE.MathUtils.clamp(elapsedMs / Math.max(1, impactMs), 0, 1);
  const activeSpan = Math.max(160, activeDurMs - impactMs);
  const totalAfterSpan = Math.max(160, totalDur - impactMs);
  const activeAfter =
    elapsedMs <= impactMs ? 0 : THREE.MathUtils.clamp((elapsedMs - impactMs) / activeSpan, 0, 1);
  const totalAfter =
    elapsedMs <= impactMs
      ? 0
      : THREE.MathUtils.clamp((elapsedMs - impactMs) / totalAfterSpan, 0, 1);

  return {
    totalDur,
    impactMs,
    activeDurMs,
    totalU,
    preU,
    activeAfter,
    totalAfter,
  };
}

// =============================================================================
// PROCEDURAL TEXTURES (STRICTLY ZERO TEXT — PURE PHYSICAL / ORGANIC GRAPHICS)
// =============================================================================

/**
 * Organic charred obsidian crater + incandescent molten-gold & crimson fissures (`overkill`).
 */
function createMoltenCraterTexture(seed: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rng = deterministicRand(seed ^ 0x9e3779b9);
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // Scorched dark crater basin
    const basin = ctx.createRadialGradient(cx, cy, 12, cx, cy, 224);
    basin.addColorStop(0.0, 'rgba(28, 8, 4, 0.94)');
    basin.addColorStop(0.32, 'rgba(38, 12, 6, 0.84)');
    basin.addColorStop(0.62, 'rgba(24, 9, 5, 0.45)');
    basin.addColorStop(1.0, 'rgba(12, 4, 2, 0.0)');
    ctx.fillStyle = basin;
    ctx.beginPath();
    ctx.arc(cx, cy, 226, 0, Math.PI * 2);
    ctx.fill();

    // Molten glowing crater core
    const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, 108);
    core.addColorStop(0.0, 'rgba(255, 232, 152, 0.96)');
    core.addColorStop(0.28, 'rgba(242, 136, 44, 0.88)');
    core.addColorStop(0.58, 'rgba(196, 46, 20, 0.52)');
    core.addColorStop(1.0, 'rgba(120, 18, 10, 0.0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, 112, 0, Math.PI * 2);
    ctx.fill();

    // 11 branching jagged seismic fracture veins
    const rayCount = 11;
    for (let i = 0; i < rayCount; i++) {
      const baseAngle = (i / rayCount) * Math.PI * 2 + (rng() - 0.5) * 0.28;
      const maxLen = 152 + rng() * 76;
      const pts: Array<[number, number]> = [[cx, cy]];
      let curAng = baseAngle;
      const segs = 6;
      for (let s = 1; s <= segs; s++) {
        const r = (s / segs) * maxLen;
        curAng += (rng() - 0.5) * 0.34;
        pts.push([cx + Math.cos(curAng) * r, cy + Math.sin(curAng) * r]);
      }

      const strokePolyline = (
        points: Array<[number, number]>,
        width: number,
        style: string,
        blur: number,
      ) => {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'miter';
        ctx.lineWidth = width;
        ctx.strokeStyle = style;
        if (blur > 0) {
          ctx.shadowColor = style;
          ctx.shadowBlur = blur;
        }
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let k = 1; k < points.length; k++) {
          ctx.lineTo(points[k][0], points[k][1]);
        }
        ctx.stroke();
        ctx.restore();
      };

      // Charred crack rim -> fiery crimson outer glow -> incandescent molten gold heart
      strokePolyline(pts, 14, 'rgba(18, 6, 3, 0.85)', 0);
      strokePolyline(pts, 8.5, 'rgba(224, 62, 22, 0.90)', 10);
      strokePolyline(pts, 3.2, 'rgba(255, 224, 132, 0.96)', 4);

      // Secondary side fork
      if (pts.length >= 4) {
        const forkBase = pts[2 + (i % 2)];
        const forkAng = curAng + (rng() > 0.5 ? 0.52 : -0.52);
        const forkLen = 46 + rng() * 44;
        const midPt: [number, number] = [
          forkBase[0] + Math.cos(forkAng) * forkLen * 0.55,
          forkBase[1] + Math.sin(forkAng) * forkLen * 0.55,
        ];
        const endPt: [number, number] = [
          midPt[0] + Math.cos(forkAng + (rng() - 0.5) * 0.35) * forkLen * 0.45,
          midPt[1] + Math.sin(forkAng + (rng() - 0.5) * 0.35) * forkLen * 0.45,
        ];
        strokePolyline([forkBase, midPt, endPt], 5.5, 'rgba(210, 56, 20, 0.78)', 6);
        strokePolyline([forkBase, midPt, endPt], 2.0, 'rgba(255, 212, 118, 0.92)', 2);
      }
    }

    // Concentric cracked stress fractures inside the crater rim
    ctx.strokeStyle = 'rgba(232, 86, 32, 0.52)';
    ctx.lineWidth = 2.5;
    for (let rIdx = 0; rIdx < 2; rIdx++) {
      const ringR = rIdx === 0 ? 74 : 126;
      ctx.beginPath();
      for (let s = 0; s <= 28; s++) {
        const a = (s / 28) * Math.PI * 2;
        const rr = ringR + (rng() - 0.5) * 14;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Swirling dark-crimson & oxidized-bronze logarithmic vortex disc (`chain_spawner`).
 */
function createVortexSpiralTexture(seed: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rng = deterministicRand(seed ^ 0x517cc1b7);
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // Outer abyssal vortex shadow wash
    const wash = ctx.createRadialGradient(cx, cy, 18, cx, cy, 240);
    wash.addColorStop(0.0, 'rgba(12, 4, 4, 0.96)');
    wash.addColorStop(0.24, 'rgba(54, 12, 10, 0.84)');
    wash.addColorStop(0.58, 'rgba(98, 28, 18, 0.44)');
    wash.addColorStop(0.84, 'rgba(148, 92, 44, 0.16)');
    wash.addColorStop(1.0, 'rgba(20, 8, 6, 0.0)');
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(cx, cy, 242, 0, Math.PI * 2);
    ctx.fill();

    // 7 layered crimson & bronze logarithmic spiral arms
    const armCount = 7;
    for (let i = 0; i < armCount; i++) {
      const startAng = (i / armCount) * Math.PI * 2 + (rng() - 0.5) * 0.16;
      const isBronze = i % 2 === 1;
      ctx.save();
      ctx.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        const steps = 42;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const r = 20 + t * 212;
          const ang = startAng + t * 3.6 + pass * 0.06;
          const x = cx + Math.cos(ang) * r;
          const y = cy + Math.sin(ang) * r;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = isBronze
          ? pass === 0
            ? 'rgba(196, 134, 62, 0.62)'
            : 'rgba(232, 186, 114, 0.42)'
          : pass === 0
            ? 'rgba(164, 34, 24, 0.72)'
            : 'rgba(214, 78, 42, 0.44)';
        ctx.lineWidth = pass === 0 ? 13 : 4.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Crisp dark void eye + bronze accretion rim
    ctx.strokeStyle = 'rgba(218, 158, 82, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.stroke();

    const eye = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    eye.addColorStop(0.0, 'rgba(6, 2, 2, 1.0)');
    eye.addColorStop(0.75, 'rgba(18, 5, 5, 0.96)');
    eye.addColorStop(1.0, 'rgba(110, 22, 16, 0.0)');
    ctx.fillStyle = eye;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Faceted archival gold-crimson sunburst corona (`boss_shatter`).
 */
function createSunburstHaloTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // Radiant golden-crimson atmospheric corona
    const corona = ctx.createRadialGradient(cx, cy, 8, cx, cy, 238);
    corona.addColorStop(0.0, 'rgba(255, 246, 210, 0.98)');
    corona.addColorStop(0.24, 'rgba(244, 198, 96, 0.84)');
    corona.addColorStop(0.55, 'rgba(206, 84, 38, 0.36)');
    corona.addColorStop(1.0, 'rgba(140, 32, 16, 0.0)');
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(cx, cy, 242, 0, Math.PI * 2);
    ctx.fill();

    // 16 alternating long/short sharp faceted sunburst rays
    const rays = 16;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2;
      const isMajor = i % 2 === 0;
      const tipR = isMajor ? 242 : 178;
      const halfSpread = isMajor ? 0.072 : 0.048;
      const grad = ctx.createLinearGradient(
        cx,
        cy,
        cx + Math.cos(a) * tipR,
        cy + Math.sin(a) * tipR,
      );
      grad.addColorStop(0.0, 'rgba(255, 246, 214, 0.96)');
      grad.addColorStop(0.48, isMajor ? 'rgba(238, 186, 82, 0.72)' : 'rgba(218, 92, 42, 0.56)');
      grad.addColorStop(1.0, 'rgba(212, 148, 52, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a - halfSpread) * 48, cy + Math.sin(a - halfSpread) * 48);
      ctx.lineTo(cx + Math.cos(a) * tipR, cy + Math.sin(a) * tipR);
      ctx.lineTo(cx + Math.cos(a + halfSpread) * 48, cy + Math.sin(a + halfSpread) * 48);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp faceted inner diamond ring
    ctx.strokeStyle = 'rgba(255, 236, 178, 0.82)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = cx + Math.cos(a) * 92;
      const y = cy + Math.sin(a) * 92;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// =============================================================================
// CUSTOM 3D GEOMETRY BUILDERS
// =============================================================================

type Pt2 = [number, number];

function clipPolyHalfPlane(poly: Pt2[], evalFn: (p: Pt2) => number): Pt2[] {
  if (poly.length === 0) return [];
  const out: Pt2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = evalFn(a);
    const db = evalFn(b);
    const inA = da >= -1e-6;
    const inB = db >= -1e-6;
    if (inA && inB) {
      out.push(b);
    } else if (inA && !inB) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    } else if (!inA && inB) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      out.push(b);
    }
  }
  return out;
}

interface CardPieceSpec {
  geo: THREE.BufferGeometry;
  baseX: number;
  baseZ: number;
  colNorm: number;
  polarR: number;
  polarAng: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  delay: number;
  isLargeHalf?: boolean;
  halfSign?: number;
}

function createIntactCardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, 1 - uv.getY(i));
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Standard 4x4 pre-curled UV-mapped physical cardstock strip (glTF flipY=false exact match).
 */
function createCardStripGeometry(col: number, row: number): THREE.BufferGeometry {
  const sw = CARD_W / STRIP_COLS;
  const sh = CARD_H / STRIP_ROWS;
  const geo = new THREE.PlaneGeometry(sw * 0.97, sh * 0.97, 2, 4);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  const u0 = col / STRIP_COLS;
  const u1 = (col + 1) / STRIP_COLS;
  const v0 = row / STRIP_ROWS;
  const v1 = (row + 1) / STRIP_ROWS;

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const normY = ly / (sh * 0.485);
    const normX = lx / (sw * 0.485);
    pos.setZ(i, 0.022 * normY * normY + 0.008 * Math.abs(normX));

    const lu = uv.getX(i);
    const lv = uv.getY(i);
    const mappedU = u0 + lu * (u1 - u0);
    const mappedV = 1.0 - (v0 + lv * (v1 - v0));
    uv.setXY(i, mappedU, mappedV);
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds exact UV-mapped clipped cardstock geometry from a list of 2D convex polygons in card-local XY.
 * Centers vertices around the piece's own centroid `(cx, cy)` so rotation tumbles cleanly around CoM.
 */
function buildCardClippedMesh(
  polys: Pt2[][],
  curlFn: (x: number, y: number) => number,
): { geo: THREE.BufferGeometry; baseX: number; baseZ: number } | null {
  let sumX = 0;
  let sumY = 0;
  let areaSum = 0;
  const tris: Array<[Pt2, Pt2, Pt2]> = [];

  for (const poly of polys) {
    if (poly.length < 3) continue;
    for (let k = 1; k < poly.length - 1; k++) {
      const a = poly[0];
      const b = poly[k];
      const c = poly[k + 1];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * 0.5;
      if (area < 1e-6) continue;
      tris.push([a, b, c]);
      sumX += ((a[0] + b[0] + c[0]) / 3) * area;
      sumY += ((a[1] + b[1] + c[1]) / 3) * area;
      areaSum += area;
    }
  }
  if (tris.length === 0 || areaSum < 1e-6) return null;

  const cx = sumX / areaSum;
  const cy = sumY / areaSum;
  const positions = new Float32Array(tris.length * 9);
  const uvs = new Float32Array(tris.length * 6);

  let pIdx = 0;
  let uIdx = 0;
  for (const tri of tris) {
    for (let v = 0; v < 3; v++) {
      const px = tri[v][0];
      const py = tri[v][1];
      positions[pIdx++] = px - cx;
      positions[pIdx++] = py - cy;
      positions[pIdx++] = curlFn(px, py);
      uvs[uIdx++] = (px + CARD_W * 0.5) / CARD_W;
      uvs[uIdx++] = 1.0 - (py + CARD_H * 0.5) / CARD_H;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  // Local +Y maps to world -Z under rotation [-PI/2, 0, 0]
  return { geo, baseX: cx, baseZ: -cy };
}

/**
 * Slices the enemy card cleanly along the twin-blade diagonal cut (`precision`):
 * - Upper-right clean curling half
 * - Lower-left clean curling half
 * - 6 fine trimmed diagonal ash ribbons peeled right out of the central shear seam
 */
function buildDiagonalShearPieces(rng: () => number): CardPieceSpec[] {
  // Slash line from top-left (-x, +y) to bottom-right (+x, -y)
  // Tangent t = (0.588, -0.809), Normal n = (0.809, 0.588) pointing toward upper-right
  const nx = 0.809;
  const ny = 0.588;
  const tx = 0.588;
  const ty = -0.809;
  const bandHalf = 0.052;

  const gx = 6;
  const gy = 8;
  const dx = CARD_W / gx;
  const dy = CARD_H / gy;
  const baseQuads: Pt2[][] = [];
  for (let iy = 0; iy < gy; iy++) {
    const y0 = -CARD_H * 0.5 + iy * dy;
    const y1 = y0 + dy;
    for (let ix = 0; ix < gx; ix++) {
      const x0 = -CARD_W * 0.5 + ix * dx;
      const x1 = x0 + dx;
      baseQuads.push([
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ]);
    }
  }

  const pieces: CardPieceSpec[] = [];

  // 1. Upper-right diagonal half (`d >= +bandHalf`)
  const upperPolys: Pt2[][] = [];
  for (const q of baseQuads) {
    const clipped = clipPolyHalfPlane(q, ([x, y]) => x * nx + y * ny - bandHalf);
    if (clipped.length >= 3) upperPolys.push(clipped);
  }
  const upper = buildCardClippedMesh(upperPolys, (x, y) => {
    const d = Math.max(0, x * nx + y * ny - bandHalf);
    return 0.036 * Math.exp(-d * 4.8);
  });
  if (upper) {
    // Remember world normal for (nx, ny) in card-XY is (nx, 0, -ny) in world XZ
    pieces.push({
      geo: upper.geo,
      baseX: upper.baseX,
      baseZ: upper.baseZ,
      colNorm: 0.7,
      polarR: Math.hypot(upper.baseX, upper.baseZ),
      polarAng: Math.atan2(upper.baseZ, upper.baseX),
      vx: nx * 1.18 + tx * 0.22,
      vy: 0.92,
      vz: -ny * 1.18 - ty * 0.22,
      rx: -1.45,
      ry: 0.75,
      rz: -1.65,
      delay: 0.035,
      isLargeHalf: true,
      halfSign: 1,
    });
  }

  // 2. Lower-left diagonal half (`d <= -bandHalf`)
  const lowerPolys: Pt2[][] = [];
  for (const q of baseQuads) {
    const clipped = clipPolyHalfPlane(q, ([x, y]) => -(x * nx + y * ny) - bandHalf);
    if (clipped.length >= 3) lowerPolys.push(clipped);
  }
  const lower = buildCardClippedMesh(lowerPolys, (x, y) => {
    const d = Math.max(0, -(x * nx + y * ny) - bandHalf);
    return 0.036 * Math.exp(-d * 4.8);
  });
  if (lower) {
    pieces.push({
      geo: lower.geo,
      baseX: lower.baseX,
      baseZ: lower.baseZ,
      colNorm: 0.3,
      polarR: Math.hypot(lower.baseX, lower.baseZ),
      polarAng: Math.atan2(lower.baseZ, lower.baseX),
      vx: -nx * 1.18 - tx * 0.18,
      vy: 0.84,
      vz: ny * 1.18 + ty * 0.18,
      rx: 1.55,
      ry: -0.68,
      rz: 1.72,
      delay: 0.05,
      isLargeHalf: true,
      halfSign: -1,
    });
  }

  // 3. 6 thin sheared ribbon trimmings from between the dual blades
  const ribbonCount = 6;
  const sMin = -0.84;
  const sMax = 0.84;
  const sStep = (sMax - sMin) / ribbonCount;
  for (let r = 0; r < ribbonCount; r++) {
    const s0 = sMin + r * sStep;
    const s1 = s0 + sStep * 0.94;
    const stripPolys: Pt2[][] = [];
    for (const q of baseQuads) {
      let poly = clipPolyHalfPlane(q, ([x, y]) => x * nx + y * ny + bandHalf);
      poly = clipPolyHalfPlane(poly, ([x, y]) => bandHalf - (x * nx + y * ny));
      poly = clipPolyHalfPlane(poly, ([x, y]) => x * tx + y * ty - s0);
      poly = clipPolyHalfPlane(poly, ([x, y]) => s1 - (x * tx + y * ty));
      if (poly.length >= 3) stripPolys.push(poly);
    }
    const strip = buildCardClippedMesh(stripPolys, (x, y) => {
      const d = x * nx + y * ny;
      return 0.026 * (1 - (d / bandHalf) * (d / bandHalf));
    });
    if (strip) {
      const side = r % 2 === 0 ? 1 : -1;
      pieces.push({
        geo: strip.geo,
        baseX: strip.baseX,
        baseZ: strip.baseZ,
        colNorm: r / (ribbonCount - 1),
        polarR: Math.hypot(strip.baseX, strip.baseZ),
        polarAng: Math.atan2(strip.baseZ, strip.baseX),
        vx: tx * (1.2 + rng() * 0.85) + nx * side * (0.45 + rng() * 0.55),
        vy: 1.45 + rng() * 0.95,
        vz: -ty * (1.2 + rng() * 0.85) - ny * side * (0.45 + rng() * 0.55),
        rx: (rng() - 0.5) * 14,
        ry: (rng() - 0.5) * 12,
        rz: (rng() - 0.5) * 16,
        delay: (r / ribbonCount) * 0.075,
        isLargeHalf: false,
      });
    }
  }

  return pieces;
}

/**
 * Slices the enemy card into 16 angular triangular geometric facets (`boss_shatter`).
 */
function buildTriangularPrismCardPieces(rng: () => number): CardPieceSpec[] {
  const cols = 2;
  const rows = 4;
  const cw = CARD_W / cols;
  const ch = CARD_H / rows;
  const pieces: CardPieceSpec[] = [];

  for (let r = 0; r < rows; r++) {
    const y0 = -CARD_H * 0.5 + r * ch;
    const y1 = y0 + ch;
    for (let c = 0; c < cols; c++) {
      const x0 = -CARD_W * 0.5 + c * cw;
      const x1 = x0 + cw;
      const flip = (r + c) % 2 === 0;
      const triA: Pt2[] = flip
        ? [
            [x0, y0],
            [x1, y0],
            [x1, y1],
          ]
        : [
            [x0, y0],
            [x1, y0],
            [x0, y1],
          ];
      const triB: Pt2[] = flip
        ? [
            [x0, y0],
            [x1, y1],
            [x0, y1],
          ]
        : [
            [x1, y0],
            [x1, y1],
            [x0, y1],
          ];

      for (const tri of [triA, triB]) {
        const built = buildCardClippedMesh([tri], () => 0.012);
        if (!built) continue;
        const dist = Math.hypot(built.baseX, built.baseZ) + 0.08;
        const outX = built.baseX / dist;
        const outZ = built.baseZ / dist;
        pieces.push({
          geo: built.geo,
          baseX: built.baseX,
          baseZ: built.baseZ,
          colNorm: (built.baseX + CARD_W * 0.5) / CARD_W,
          polarR: dist,
          polarAng: Math.atan2(built.baseZ, built.baseX),
          vx: outX * (1.85 + rng() * 1.6) + (rng() - 0.5) * 0.5,
          vy: 2.0 + rng() * 1.85 + (1 - Math.min(1, dist)) * 0.8,
          vz: outZ * (1.85 + rng() * 1.6) + (rng() - 0.5) * 0.5,
          rx: (rng() - 0.5) * 16,
          ry: (rng() - 0.5) * 14,
          rz: (rng() - 0.5) * 18,
          delay: dist * 0.045 + rng() * 0.025,
        });
      }
    }
  }
  return pieces;
}

/**
 * Standard 16 UV-mapped curled cardstock strips with mode-tailored velocities.
 */
function buildStandardStripPieces(mode: DeathVfxMode, rng: () => number): CardPieceSpec[] {
  const specs: CardPieceSpec[] = [];
  const sw = CARD_W / STRIP_COLS;
  const sh = CARD_H / STRIP_ROWS;
  const impulseBoost = mode === 'overkill' ? 1.56 : mode === 'chain_guard' ? 1.18 : 1.05;

  for (let r = 0; r < STRIP_ROWS; r++) {
    for (let c = 0; c < STRIP_COLS; c++) {
      const baseX = (c - (STRIP_COLS - 1) * 0.5) * sw;
      const baseZ = ((STRIP_ROWS - 1) * 0.5 - r) * sh;
      const dist = Math.hypot(baseX, baseZ) + 0.1;
      const outX = baseX / dist;
      const outZ = baseZ / dist;
      const colNorm = c / (STRIP_COLS - 1);

      let vx = (outX * (1.28 + rng() * 1.65) + (rng() - 0.5) * 0.65) * impulseBoost;
      let vy = (1.62 + rng() * 1.75 + (1 - Math.min(1, dist)) * 0.72) * (mode === 'overkill' ? 1.32 : 1.0);
      let vz = (outZ * (1.28 + rng() * 1.65) + (rng() - 0.5) * 0.65) * impulseBoost;
      let delay = dist * 0.036 + rng() * 0.024;

      if (mode === 'multi_sweep') {
        // Sheared decisively along +X sweeping golden arc trajectory in progressive left-to-right columns
        vx = 2.15 + rng() * 1.65 + colNorm * 0.55;
        vy = 1.42 + rng() * 1.38;
        vz = outZ * (0.65 + rng() * 0.95) + (rng() - 0.5) * 0.5;
        delay = colNorm * 0.12 + rng() * 0.018;
      }

      specs.push({
        geo: createCardStripGeometry(c, r),
        baseX,
        baseZ,
        colNorm,
        polarR: dist,
        polarAng: Math.atan2(baseZ, baseX),
        vx,
        vy,
        vz,
        rx: (rng() - 0.5) * 15.5 * impulseBoost,
        ry: (rng() - 0.5) * 13.5 * impulseBoost,
        rz: (rng() - 0.5) * 17.5 * impulseBoost,
        delay,
      });
    }
  }
  return specs;
}

/**
 * Sleek 3D curved crescent slash ribbon with tapered razor tips and per-vertex RGB feathering.
 * Lies in XZ plane around radius `radius`, outer edge brighter than trailing inner edge.
 * When `centerOnApex` is true, shifts local origin to the leading cutting crest so mesh position
 * tracks the blade edge directly without radius offset overshoot.
 */
function createCrescentArcGeometry(
  radius: number,
  arcAngle: number,
  maxWidth: number,
  edgeColorHex: string,
  trailColorHex: string,
  helicalLift = 0,
  centerOnApex = false,
): THREE.BufferGeometry {
  const segs = 30;
  const edgeCol = new THREE.Color(edgeColorHex);
  const trailCol = new THREE.Color(trailColorHex);
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const colors = new Float32Array((segs + 1) * 2 * 3);
  const indices: number[] = [];
  const xShift = centerOnApex ? -radius * 0.92 : 0;

  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const a = (s - 0.5) * arcAngle;
    const taper = Math.pow(Math.sin(s * Math.PI), 0.72);
    const tipFade = Math.sin(s * Math.PI);
    const rOut = radius;
    const rIn = Math.max(0.04, radius - maxWidth * taper);
    const yLift = helicalLift * (s - 0.5);
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);

    const vBase = i * 6;
    // Outer razor edge
    positions[vBase] = cosA * rOut + xShift;
    positions[vBase + 1] = yLift + 0.012 * taper;
    positions[vBase + 2] = sinA * rOut;
    colors[vBase] = edgeCol.r * (0.25 + 0.75 * tipFade);
    colors[vBase + 1] = edgeCol.g * (0.25 + 0.75 * tipFade);
    colors[vBase + 2] = edgeCol.b * (0.25 + 0.75 * tipFade);

    // Inner trailing wake edge
    positions[vBase + 3] = cosA * rIn + xShift;
    positions[vBase + 4] = yLift;
    positions[vBase + 5] = sinA * rIn;
    colors[vBase + 3] = trailCol.r * tipFade * 0.45;
    colors[vBase + 4] = trailCol.g * tipFade * 0.45;
    colors[vBase + 5] = trailCol.b * tipFade * 0.45;

    if (i < segs) {
      const idx0 = i * 2;
      indices.push(idx0, idx0 + 1, idx0 + 2);
      indices.push(idx0 + 1, idx0 + 3, idx0 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Razor-sleek longitudinal diagonal blade slash arc (`precision`):
 * Long axis runs cleanly along local X (aligned to the diagonal cut seam), with a subtle
 * scissoring lateral bow and 3D vertical arch so twin blades visibly slice across the cardstock.
 */
function createDiagonalSlashRibbonGeometry(
  length: number,
  maxWidth: number,
  lateralBow: number,
  archHeight: number,
  edgeColorHex: string,
  trailColorHex: string,
): THREE.BufferGeometry {
  const segs = 28;
  const edgeCol = new THREE.Color(edgeColorHex);
  const trailCol = new THREE.Color(trailColorHex);
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const colors = new Float32Array((segs + 1) * 2 * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const sinP = Math.sin(s * Math.PI);
    const taper = Math.pow(sinP, 0.78);
    const x = (s - 0.5) * length;
    const zCenter = sinP * lateralBow;
    const y = sinP * archHeight;
    const halfW = maxWidth * taper;

    const vBase = i * 6;
    // Razor steel/ivory leading edge
    positions[vBase] = x;
    positions[vBase + 1] = y + 0.015 * taper;
    positions[vBase + 2] = zCenter + halfW * 0.35;
    colors[vBase] = edgeCol.r * (0.2 + 0.8 * sinP);
    colors[vBase + 1] = edgeCol.g * (0.2 + 0.8 * sinP);
    colors[vBase + 2] = edgeCol.b * (0.2 + 0.8 * sinP);

    // Antique-brass feathered back bevel
    positions[vBase + 3] = x;
    positions[vBase + 4] = y * 0.72;
    positions[vBase + 5] = zCenter - halfW;
    colors[vBase + 3] = trailCol.r * sinP * 0.52;
    colors[vBase + 4] = trailCol.g * sinP * 0.52;
    colors[vBase + 5] = trailCol.b * sinP * 0.52;

    if (i < segs) {
      const idx0 = i * 2;
      indices.push(idx0, idx0 + 1, idx0 + 2);
      indices.push(idx0 + 1, idx0 + 3, idx0 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Machined antique-bronze notched aura ring (`chain_booster`), extruded & beveled cleanly in XZ.
 */
function createNotchedBronzeRingGeometry(
  innerR: number,
  outerR: number,
  toothDepth: number,
  height: number,
  notchCount: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const steps = notchCount * 4;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const phase = i % 4;
    const r = phase === 1 || phase === 2 ? outerR + toothDepth : outerR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 28,
  });
  geo.translate(0, 0, -height * 0.5);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Crackling jagged bronze-crimson arc filament connecting concentric aura rings (`chain_booster`).
 */
function createCracklingArcGeometry(
  seed: number,
  innerR: number,
  outerR: number,
  angle: number,
  yBase: number,
): THREE.BufferGeometry {
  const rng = deterministicRand(seed);
  const pts: THREE.Vector3[] = [];
  const segs = 6;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const r = THREE.MathUtils.lerp(innerR, outerR, t);
    const jitterAng = i === 0 || i === segs ? 0 : (rng() - 0.5) * 0.24;
    const jitterY = i === 0 || i === segs ? 0 : (rng() - 0.5) * 0.09;
    pts.push(
      new THREE.Vector3(
        Math.cos(angle + jitterAng) * r,
        yBase + Math.sin(t * Math.PI) * 0.08 + jitterY,
        Math.sin(angle + jitterAng) * r,
      ),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 12, 0.011, 5, false);
}

/**
 * Faceted tapered golden sunburst ray blade (`boss_shatter`).
 */
function createSunburstRayGeometry(length: number, halfWidth: number): THREE.BufferGeometry {
  const positions = new Float32Array([
    0, 0, 0,
    -halfWidth, 0, length * 0.22,
    0, 0, length,
    0, 0, 0,
    0, 0, length,
    halfWidth, 0, length * 0.22,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

// =============================================================================
// PHYSICS SPECS
// =============================================================================

interface SparkSpec {
  ang: number;
  speed: number;
  vy: number;
  scale: number;
  delay: number;
  startX: number;
  startZ: number;
}

interface EmberSpec {
  baseX: number;
  baseZ: number;
  driftX: number;
  driftZ: number;
  riseSpeed: number;
  swirlPhase: number;
  scale: number;
  delay: number;
}

interface GuardRailSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  rotY: number;
  len: number;
  thickness: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
}

interface GuardBoltSpec {
  baseX: number;
  baseZ: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
}

interface PrismShardSpec {
  ang: number;
  elev: number;
  speed: number;
  scaleX: number;
  scaleY: number;
  rx: number;
  ry: number;
  rz: number;
  isGold: boolean;
  delay: number;
}

interface SunburstRaySpec {
  ang: number;
  elev: number;
  scaleLen: number;
  delay: number;
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

/**
 * 7-Variant Physical 3D Enemy Liquidation Choreography (ZERO text, ZERO uniform hammer):
 * 1) `precision`: Diagonal Dual-Blade Paper Shear — twin curved steel/brass slash arcs cleanly parting
 *    exact diagonal card halves + curled center shear strips.
 * 2) `overkill`: Molten Crimson-Gold Crater Shock-Burst — glowing branching fracture crater searing
 *    under the slot + molten blast crown + double shockwave rings + high-impulse card burst.
 * 3) `chain_break` (`guard`): Wrought-Iron Barrier Shatter — forged-iron perimeter rails, cross-bars &
 *    hex bolts snap violently outward with sparks FIRST, exposing then shattering the card behind them.
 * 4) `chain_break` (`booster`): Bronze Aura-Ring Reverse Implosion — 3 concentric notched bronze gear
 *    rings spin up with crackling arcs, reverse-collapse inward pulling strips together before dispersing.
 * 5) `chain_break` (`spawner`): Core Vortex Implosion — swirling dark-crimson/bronze vortex funnel
 *    spirals card strips inward into the abyssal core before imploding in a charcoal ash puff.
 * 6) `multi_sweep`: Sweeping Golden Arc Slash — wide antique-gold crescent blade wave slicing
 *    horizontally across the slot, progressively shearing card columns along the sweep trajectory.
 * 7) `boss_shatter`: Golden Sunburst Prism Fracture — octahedral prism core shattering into faceted
 *    gold-crimson shards, 3D sunburst rays, and angular triangular card facets.
 */
export function EnemyExit3D({ effect, lang, practice, reducedMotion }: Props) {
  const intactCardRef = useRef<THREE.Mesh>(null);
  const pieceRefs = useRef<Array<THREE.Mesh | null>>([]);
  const sparksRef = useRef<THREE.InstancedMesh>(null);
  const embersRef = useRef<THREE.InstancedMesh>(null);

  // Mode 1: Precision Dual-Blade Refs
  const precBlade1Ref = useRef<THREE.Group>(null);
  const precBlade2Ref = useRef<THREE.Group>(null);
  const precSeamRef = useRef<THREE.Mesh>(null);

  // Mode 2: Overkill Molten Crater Refs
  const craterPlaneRef = useRef<THREE.Mesh>(null);
  const blastCrownRef = useRef<THREE.Mesh>(null);
  const shockOuterRef = useRef<THREE.Mesh>(null);
  const shockInnerRef = useRef<THREE.Mesh>(null);

  // Mode 3: Guard Wrought-Iron Barrier Refs
  const guardRailRefs = useRef<Array<THREE.Mesh | null>>([]);
  const guardBoltRefs = useRef<Array<THREE.Mesh | null>>([]);
  const guardClaspRef = useRef<THREE.Mesh>(null);
  const guardCardRingRef = useRef<THREE.Mesh>(null);

  // Mode 4: Booster Bronze Aura-Ring Refs
  const boosterRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const boosterArcRefs = useRef<Array<THREE.Mesh | null>>([]);
  const boosterPinchRef = useRef<THREE.Mesh>(null);
  const boosterPopRingRef = useRef<THREE.Mesh>(null);

  // Mode 5: Spawner Core Vortex Refs
  const vortexDiscRef = useRef<THREE.Mesh>(null);
  const vortexRibbonRefs = useRef<Array<THREE.Mesh | null>>([]);
  const vortexCoreRef = useRef<THREE.Mesh>(null);
  const vortexAshRingRef = useRef<THREE.Mesh>(null);

  // Mode 6: Multi-Sweep Golden Arc Refs
  const sweepBladeRef = useRef<THREE.Group>(null);
  const sweepWakeRef = useRef<THREE.Mesh>(null);

  // Mode 7: Boss Shatter Sunburst Prism Refs
  const prismCoreRef = useRef<THREE.Mesh>(null);
  const sunburstHaloRef = useRef<THREE.Mesh>(null);
  const prismShardRefs = useRef<Array<THREE.Mesh | null>>([]);
  const sunburstRayRefs = useRef<Array<THREE.Mesh | null>>([]);
  const bossRingOuterRef = useRef<THREE.Mesh>(null);
  const bossRingInnerRef = useRef<THREE.Mesh>(null);

  // Reduced-motion mode graphic ref
  const reducedMarkRef = useRef<THREE.Mesh>(null);

  const elapsedRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const practiceFace = practice?.faces[effect.cardId];
  const variant: KillVariant = effect.killVariant ?? 'precision';
  const mode = resolveDeathVfxMode(variant, effect.killedRole);
  const sweepLevel = Math.min(3, Math.max(0, effect.sweepIndex ?? 0));

  const cardTex = useMemo(
    () =>
      getOrCreateCardTexture({
        cardId: effect.cardId,
        lang,
        hp: 0,
        incapacitated: true,
        practiceFace,
      }),
    [effect.cardId, lang, practiceFace],
  );

  // Build ALL mode-specific geometries, materials, and local textures inside one tracked bundle
  // so 100% of allocated GPU resources are deterministically disposed on unmount.
  const bundle = useMemo(() => {
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(res: T): T => {
      disposables.push(res);
      return res;
    };

    const seed = hashString(`${effect.instanceId}:${effect.cardId}:${mode}:${sweepLevel}`);
    const rng = deterministicRand(seed);

    const intactGeo = track(createIntactCardGeometry());
    const intactMat = track(
      new THREE.MeshStandardMaterial({
        map: cardTex,
        color: '#EAE0CE',
        roughness: 0.62,
        metalness: 0.06,
        transparent: true,
        opacity: 1,
      }),
    );

    // Card destruction pieces tailored to mode
    const pieceSpecs: CardPieceSpec[] =
      mode === 'precision'
        ? buildDiagonalShearPieces(rng)
        : mode === 'boss_shatter'
          ? buildTriangularPrismCardPieces(rng)
          : buildStandardStripPieces(mode, rng);
    pieceSpecs.forEach((p) => track(p.geo));

    const pieceEmissiveHex =
      mode === 'overkill'
        ? '#E85620'
        : mode === 'boss_shatter'
          ? '#F0BF58'
          : mode === 'multi_sweep'
            ? '#DEA844'
            : mode === 'chain_booster'
              ? '#C47432'
              : mode === 'chain_spawner'
                ? '#9E2B1E'
                : mode === 'chain_guard'
                  ? '#B03824'
                  : '#D4B06A';

    const pieceMat = track(
      new THREE.MeshStandardMaterial({
        map: cardTex,
        color: '#EAE0CE',
        emissive: new THREE.Color(pieceEmissiveHex),
        emissiveIntensity: 0.14,
        roughness: 0.66,
        metalness: 0.08,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
      }),
    );

    // Mode-tailored sparks (high-energy impact phase)
    const sparkColorHex =
      mode === 'overkill'
        ? '#FFB44C'
        : mode === 'boss_shatter'
          ? '#FFE494'
          : mode === 'multi_sweep'
            ? '#FFE084'
            : mode === 'chain_guard'
              ? '#FFBE78'
              : mode === 'chain_booster'
                ? '#E89B4C'
                : mode === 'chain_spawner'
                  ? '#8A3A2E'
                  : '#EFE3C6';

    const sparkSpecs: SparkSpec[] = Array.from({ length: SPARK_COUNT }, (_, idx) => {
      if (mode === 'precision') {
        // Directional metallic glints shooting crisply along the diagonal slash line
        const baseDir = idx % 2 === 0 ? Math.atan2(0.809, 0.588) : Math.atan2(-0.809, -0.588);
        const along = (rng() - 0.5) * 1.15;
        return {
          ang: baseDir + (rng() - 0.5) * 0.44,
          speed: 1.55 + rng() * 2.55,
          vy: 0.75 + rng() * 1.65,
          scale: 0.013 + rng() * 0.017,
          delay: rng() * 0.09,
          startX: along * 0.588,
          startZ: along * 0.809,
        };
      }
      if (mode === 'multi_sweep') {
        // Golden sparks trailing along horizontal +X crescent sweep
        return {
          ang: (rng() - 0.5) * 0.72,
          speed: 2.0 + rng() * 2.9,
          vy: 0.95 + rng() * 1.95,
          scale: 0.016 + rng() * 0.022,
          delay: rng() * 0.14,
          startX: (rng() - 0.5) * 0.95,
          startZ: (rng() - 0.5) * 1.28,
        };
      }
      if (mode === 'chain_guard') {
        // First half burst at barrier snap perimeter, second half on unshielded card shatter
        const isRailSpark = idx < 32;
        const ang = rng() * Math.PI * 2;
        return {
          ang,
          speed: isRailSpark ? 2.1 + rng() * 2.6 : 1.4 + rng() * 2.0,
          vy: isRailSpark ? 1.5 + rng() * 2.2 : 1.2 + rng() * 1.8,
          scale: isRailSpark ? 0.016 + rng() * 0.02 : 0.014 + rng() * 0.018,
          delay: isRailSpark ? rng() * 0.04 : 0.15 + rng() * 0.06,
          startX: isRailSpark ? Math.cos(ang) * 0.48 : (rng() - 0.5) * 0.4,
          startZ: isRailSpark ? Math.sin(ang) * 0.68 : (rng() - 0.5) * 0.5,
        };
      }
      if (mode === 'chain_spawner') {
        // Charcoal & dim-crimson ash puff erupting after core implosion at activeAfter ≈ 0.54
        return {
          ang: rng() * Math.PI * 2,
          speed: 0.85 + rng() * 2.15,
          vy: 0.9 + rng() * 1.9,
          scale: 0.02 + rng() * 0.026,
          delay: 0.52 + rng() * 0.07,
          startX: (rng() - 0.5) * 0.12,
          startZ: (rng() - 0.5) * 0.12,
        };
      }
      if (mode === 'chain_booster') {
        // Crackling sparks from reverse collapse climax (activeAfter ≈ 0.36) + initial ring break
        const isPop = idx >= 20;
        const ang = rng() * Math.PI * 2;
        return {
          ang,
          speed: isPop ? 1.65 + rng() * 2.4 : 1.1 + rng() * 1.6,
          vy: isPop ? 1.3 + rng() * 2.1 : 0.8 + rng() * 1.4,
          scale: 0.015 + rng() * 0.022,
          delay: isPop ? 0.36 + rng() * 0.06 : rng() * 0.08,
          startX: isPop ? 0 : Math.cos(ang) * 0.64,
          startZ: isPop ? 0 : Math.sin(ang) * 0.64,
        };
      }
      const boost = mode === 'overkill' || mode === 'boss_shatter' ? 1.38 : 1.0;
      return {
        ang: rng() * Math.PI * 2,
        speed: (1.55 + rng() * 2.95) * boost,
        vy: (1.4 + rng() * 2.8) * boost,
        scale: (0.017 + rng() * 0.025) * (mode === 'boss_shatter' ? 1.15 : 1.0),
        delay: rng() * 0.065,
        startX: (rng() - 0.5) * 0.36,
        startZ: (rng() - 0.5) * 0.44,
      };
    });

    const sparkGeo = track(
      mode === 'boss_shatter'
        ? new THREE.OctahedronGeometry(0.65, 0)
        : mode === 'chain_spawner'
          ? new THREE.DodecahedronGeometry(0.58, 0)
          : new THREE.BoxGeometry(0.42, 0.42, 2.65),
    );
    const sparkMat = track(
      new THREE.MeshBasicMaterial({
        color: sparkColorHex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );

    // Subtle trailing ash & ember motes that linger gently through the 0.5s post-death settle hold
    const emberColorHex =
      mode === 'overkill'
        ? '#F27D32'
        : mode === 'boss_shatter'
          ? '#F6D37B'
          : mode === 'multi_sweep'
            ? '#E6B85C'
            : mode === 'chain_booster'
              ? '#C98A42'
              : mode === 'chain_spawner'
                ? '#4A2B26'
                : mode === 'chain_guard'
                  ? '#8A5238'
                  : '#544B42';

    const emberSpecs: EmberSpec[] = Array.from({ length: EMBER_COUNT }, () => ({
      baseX: (rng() - 0.5) * (CARD_W * 1.15),
      baseZ: (rng() - 0.5) * (CARD_H * 1.05),
      driftX: mode === 'multi_sweep' ? 0.35 + rng() * 0.45 : (rng() - 0.5) * 0.48,
      driftZ: (rng() - 0.5) * 0.48,
      riseSpeed: mode === 'overkill' || mode === 'boss_shatter' ? 0.48 + rng() * 0.48 : 0.24 + rng() * 0.34,
      swirlPhase: rng() * Math.PI * 2,
      scale: 0.015 + rng() * 0.02,
      delay: rng() * 0.18,
    }));
    const emberGeo = track(new THREE.OctahedronGeometry(0.75, 0));
    const emberMat = track(
      new THREE.MeshBasicMaterial({
        color: emberColorHex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );

    // -------------------------------------------------------------------------
    // MODE-SPECIFIC GEOMETRIES, MATERIALS & LOCAL TEXTURES
    // -------------------------------------------------------------------------

    // Mode 1: Precision Dual-Blade Paper Shear (sleek longitudinal steel & brass twin slash arcs)
    const precBlade1Geo =
      mode === 'precision'
        ? track(createDiagonalSlashRibbonGeometry(2.05, 0.145, 0.09, 0.15, '#FFF8E8', '#C89B4E'))
        : null;
    const precBlade1CoreGeo =
      mode === 'precision'
        ? track(createDiagonalSlashRibbonGeometry(1.92, 0.042, 0.09, 0.155, '#FFFFFF', '#ECE5D6'))
        : null;
    const precBlade2Geo =
      mode === 'precision'
        ? track(createDiagonalSlashRibbonGeometry(1.88, 0.125, -0.085, 0.12, '#F7E7C4', '#B0823C'))
        : null;
    const precBlade1Mat =
      mode === 'precision'
        ? track(
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const precBlade2Mat =
      mode === 'precision'
        ? track(
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const precSeamGeo = mode === 'precision' ? track(new THREE.PlaneGeometry(1.88, 0.038)) : null;
    const precSeamMat =
      mode === 'precision'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#F5DFB0',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;

    // Mode 2: Overkill Molten Crimson-Gold Crater Shock-Burst
    const craterTex = mode === 'overkill' ? track(createMoltenCraterTexture(seed)) : null;
    const craterGeo = mode === 'overkill' ? track(new THREE.PlaneGeometry(2.25, 2.25)) : null;
    const craterMat =
      mode === 'overkill' && craterTex
        ? track(
            new THREE.MeshBasicMaterial({
              map: craterTex,
              color: '#FFFFFF',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;
    const blastCrownGeo =
      mode === 'overkill'
        ? track(new THREE.CylinderGeometry(0.76, 0.24, 0.92, 24, 1, true))
        : null;
    const blastCrownMat =
      mode === 'overkill'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#FF9436',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const shockOuterGeo =
      mode === 'overkill' ? track(new THREE.RingGeometry(0.66, 0.82, 44)) : null;
    const shockInnerGeo =
      mode === 'overkill' ? track(new THREE.RingGeometry(0.46, 0.60, 40)) : null;
    const shockOuterMat =
      mode === 'overkill'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#E0461E',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;
    const shockInnerMat =
      mode === 'overkill'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#FFD068',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;

    // Mode 3: Guard Wrought-Iron Barrier Shatter
    const guardRailGeo = mode === 'chain_guard' ? track(new THREE.BoxGeometry(1, 0.048, 0.048)) : null;
    const guardBoltGeo =
      mode === 'chain_guard' ? track(new THREE.CylinderGeometry(0.052, 0.056, 0.072, 6)) : null;
    const guardClaspGeo =
      mode === 'chain_guard' ? track(new THREE.CylinderGeometry(0.115, 0.135, 0.056, 8)) : null;
    const guardCardRingGeo =
      mode === 'chain_guard' ? track(new THREE.RingGeometry(0.54, 0.68, 36)) : null;
    const guardIronMat =
      mode === 'chain_guard'
        ? track(
            new THREE.MeshStandardMaterial({
              color: '#25211F',
              emissive: new THREE.Color('#8C2814'),
              emissiveIntensity: 0.18,
              roughness: 0.36,
              metalness: 0.88,
              transparent: true,
              opacity: 1,
            }),
          )
        : null;
    const guardBoltMat =
      mode === 'chain_guard'
        ? track(
            new THREE.MeshStandardMaterial({
              color: '#8E6B3A',
              emissive: new THREE.Color('#A8481C'),
              emissiveIntensity: 0.2,
              roughness: 0.34,
              metalness: 0.86,
              transparent: true,
              opacity: 1,
            }),
          )
        : null;
    const guardCardRingMat =
      mode === 'chain_guard'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#C84228',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;

    const guardRails: GuardRailSpec[] =
      mode === 'chain_guard'
        ? [
            // Top perimeter rail (split into left & right snapping halves)
            { baseX: -0.27, baseY: 0.075, baseZ: -0.78, rotY: 0, len: 0.49, thickness: 1, vx: -1.45, vy: 2.1, vz: -2.45, rx: 14, ry: -10, rz: 16 },
            { baseX: 0.27, baseY: 0.075, baseZ: -0.78, rotY: 0, len: 0.49, thickness: 1, vx: 1.5, vy: 2.2, vz: -2.35, rx: -15, ry: 11, rz: -14 },
            // Bottom perimeter rail (split)
            { baseX: -0.27, baseY: 0.075, baseZ: 0.78, rotY: 0, len: 0.49, thickness: 1, vx: -1.55, vy: 2.0, vz: 2.35, rx: -13, ry: -9, rz: 15 },
            { baseX: 0.27, baseY: 0.075, baseZ: 0.78, rotY: 0, len: 0.49, thickness: 1, vx: 1.48, vy: 2.15, vz: 2.4, rx: 16, ry: 12, rz: -13 },
            // Left perimeter rail (split upper & lower)
            { baseX: -0.54, baseY: 0.075, baseZ: -0.39, rotY: Math.PI / 2, len: 0.72, thickness: 1, vx: -2.55, vy: 2.15, vz: -1.15, rx: 12, ry: -14, rz: 18 },
            { baseX: -0.54, baseY: 0.075, baseZ: 0.39, rotY: Math.PI / 2, len: 0.72, thickness: 1, vx: -2.45, vy: 1.95, vz: 1.25, rx: -14, ry: 13, rz: 16 },
            // Right perimeter rail (split upper & lower)
            { baseX: 0.54, baseY: 0.075, baseZ: -0.39, rotY: Math.PI / 2, len: 0.72, thickness: 1, vx: 2.55, vy: 2.25, vz: -1.1, rx: -13, ry: 15, rz: -17 },
            { baseX: 0.54, baseY: 0.075, baseZ: 0.39, rotY: Math.PI / 2, len: 0.72, thickness: 1, vx: 2.48, vy: 2.05, vz: 1.2, rx: 15, ry: -12, rz: -16 },
            // 4 Diagonal cross-lock bars snapping outward from center clasp right to the corner bolts
            { baseX: -0.25, baseY: 0.115, baseZ: -0.36, rotY: -0.965, len: 0.86, thickness: 1.15, vx: -1.95, vy: 2.65, vz: -1.85, rx: 18, ry: -14, rz: 19 },
            { baseX: 0.25, baseY: 0.115, baseZ: 0.36, rotY: -0.965, len: 0.86, thickness: 1.15, vx: 1.95, vy: 2.55, vz: 1.85, rx: -17, ry: 15, rz: -18 },
            { baseX: 0.25, baseY: 0.115, baseZ: -0.36, rotY: 0.965, len: 0.86, thickness: 1.15, vx: 1.9, vy: 2.75, vz: -1.8, rx: -16, ry: -15, rz: -19 },
            { baseX: -0.25, baseY: 0.115, baseZ: 0.36, rotY: 0.965, len: 0.86, thickness: 1.15, vx: -1.9, vy: 2.6, vz: 1.8, rx: 17, ry: 14, rz: 18 },
          ]
        : [];

    const guardBolts: GuardBoltSpec[] =
      mode === 'chain_guard'
        ? [
            { baseX: -0.54, baseZ: -0.78, vx: -2.25, vy: 2.95, vz: -2.1, rx: 22, ry: 14, rz: -18 },
            { baseX: 0.54, baseZ: -0.78, vx: 2.3, vy: 3.1, vz: -2.05, rx: -20, ry: -16, rz: 19 },
            { baseX: -0.54, baseZ: 0.78, vx: -2.2, vy: 2.85, vz: 2.15, rx: -21, ry: 15, rz: 20 },
            { baseX: 0.54, baseZ: 0.78, vx: 2.25, vy: 3.0, vz: 2.1, rx: 19, ry: -14, rz: -21 },
          ]
        : [];

    // Mode 4: Booster Bronze Aura-Ring Reverse Implosion
    const boosterRingGeos =
      mode === 'chain_booster'
        ? [
            track(createNotchedBronzeRingGeometry(0.81, 0.90, 0.055, 0.036, 16)),
            track(createNotchedBronzeRingGeometry(0.61, 0.69, 0.048, 0.034, 12)),
            track(createNotchedBronzeRingGeometry(0.42, 0.49, 0.04, 0.032, 8)),
          ]
        : [];
    const boosterRingMats =
      mode === 'chain_booster'
        ? [
            track(
              new THREE.MeshStandardMaterial({
                color: '#C79244',
                emissive: new THREE.Color('#6E2E14'),
                emissiveIntensity: 0.34,
                roughness: 0.3,
                metalness: 0.86,
                transparent: true,
                opacity: 1,
              }),
            ),
            track(
              new THREE.MeshStandardMaterial({
                color: '#AD6730',
                emissive: new THREE.Color('#8E2B18'),
                emissiveIntensity: 0.42,
                roughness: 0.28,
                metalness: 0.84,
                transparent: true,
                opacity: 1,
              }),
            ),
            track(
              new THREE.MeshStandardMaterial({
                color: '#E2B466',
                emissive: new THREE.Color('#A64C1E'),
                emissiveIntensity: 0.48,
                roughness: 0.24,
                metalness: 0.88,
                transparent: true,
                opacity: 1,
              }),
            ),
          ]
        : [];
    const boosterArcGeos =
      mode === 'chain_booster'
        ? Array.from({ length: BOOSTER_ARC_COUNT }, (_, idx) =>
            track(
              createCracklingArcGeometry(
                seed + idx * 7919,
                0.44,
                0.91,
                (idx / BOOSTER_ARC_COUNT) * Math.PI * 2 + 0.2,
                0.11,
              ),
            ),
          )
        : [];
    const boosterArcMat =
      mode === 'chain_booster'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#F59A42',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const boosterPinchGeo =
      mode === 'chain_booster' ? track(new THREE.SphereGeometry(0.24, 16, 12)) : null;
    const boosterPinchMat =
      mode === 'chain_booster'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#FFD080',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const boosterPopRingGeo =
      mode === 'chain_booster' ? track(new THREE.RingGeometry(0.44, 0.56, 36)) : null;
    const boosterPopRingMat =
      mode === 'chain_booster'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#D47634',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;

    // Mode 5: Spawner Core Vortex Implosion
    const vortexTex = mode === 'chain_spawner' ? track(createVortexSpiralTexture(seed)) : null;
    const vortexDiscGeo = mode === 'chain_spawner' ? track(new THREE.PlaneGeometry(2.22, 2.22)) : null;
    const vortexDiscMat =
      mode === 'chain_spawner' && vortexTex
        ? track(
            new THREE.MeshBasicMaterial({
              map: vortexTex,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;
    const vortexRibbonGeos =
      mode === 'chain_spawner'
        ? [
            track(createCrescentArcGeometry(0.84, 2.4, 0.16, '#C98944', '#6E1812', 0.18)),
            track(createCrescentArcGeometry(0.62, 2.6, 0.14, '#B83622', '#420E0C', -0.15)),
            track(createCrescentArcGeometry(0.42, 2.2, 0.12, '#DF9F56', '#7A2018', 0.12)),
          ]
        : [];
    const vortexRibbonMat =
      mode === 'chain_spawner'
        ? track(
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;
    const vortexCoreGeo =
      mode === 'chain_spawner' ? track(new THREE.IcosahedronGeometry(0.16, 1)) : null;
    const vortexCoreMat =
      mode === 'chain_spawner'
        ? track(
            new THREE.MeshStandardMaterial({
              color: '#170808',
              emissive: new THREE.Color('#A82C1E'),
              emissiveIntensity: 0.72,
              roughness: 0.35,
              metalness: 0.65,
              flatShading: true,
              transparent: true,
              opacity: 1,
            }),
          )
        : null;
    const vortexAshRingGeo =
      mode === 'chain_spawner' ? track(new THREE.RingGeometry(0.32, 0.74, 36)) : null;
    const vortexAshRingMat =
      mode === 'chain_spawner'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#4F342D',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;

    // Mode 6: Multi-Sweep Sweeping Golden Arc Slash (apex-centered so xPos tracks cutting crest exactly)
    const sweepScaleBoost = 1 + sweepLevel * 0.07;
    const sweepBladeOuterGeo =
      mode === 'multi_sweep'
        ? track(createCrescentArcGeometry(1.16 * sweepScaleBoost, 1.98, 0.38, '#FFF2C4', '#C47B24', 0, true))
        : null;
    const sweepBladeCrestGeo =
      mode === 'multi_sweep'
        ? track(createCrescentArcGeometry(1.17 * sweepScaleBoost, 1.88, 0.09, '#FFFFFF', '#FCE39C', 0, true))
        : null;
    const sweepBladeMat =
      mode === 'multi_sweep'
        ? track(
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const sweepWakeGeo =
      mode === 'multi_sweep' ? track(new THREE.PlaneGeometry(2.15, 0.44)) : null;
    const sweepWakeMat =
      mode === 'multi_sweep'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#E8B852',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;

    // Mode 7: Boss Shatter Golden Sunburst Prism Fracture
    const sunburstTex = mode === 'boss_shatter' ? track(createSunburstHaloTexture()) : null;
    const sunburstHaloGeo =
      mode === 'boss_shatter' ? track(new THREE.PlaneGeometry(2.8, 2.8)) : null;
    const sunburstHaloMat =
      mode === 'boss_shatter' && sunburstTex
        ? track(
            new THREE.MeshBasicMaterial({
              map: sunburstTex,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const prismCoreGeo =
      mode === 'boss_shatter' ? track(new THREE.OctahedronGeometry(0.24, 0)) : null;
    const prismGoldMat =
      mode === 'boss_shatter'
        ? track(
            new THREE.MeshStandardMaterial({
              color: '#F2C966',
              emissive: new THREE.Color('#B86E18'),
              emissiveIntensity: 0.62,
              roughness: 0.2,
              metalness: 0.9,
              flatShading: true,
              transparent: true,
              opacity: 1,
            }),
          )
        : null;
    const prismCrimsonMat =
      mode === 'boss_shatter'
        ? track(
            new THREE.MeshStandardMaterial({
              color: '#D43E26',
              emissive: new THREE.Color('#9E2A14'),
              emissiveIntensity: 0.56,
              roughness: 0.24,
              metalness: 0.84,
              flatShading: true,
              transparent: true,
              opacity: 1,
            }),
          )
        : null;
    const prismShardGeo =
      mode === 'boss_shatter' ? track(new THREE.ConeGeometry(0.075, 0.28, 4)) : null;
    const prismShards: PrismShardSpec[] =
      mode === 'boss_shatter'
        ? Array.from({ length: PRISM_SHARD_COUNT }, (_, idx) => ({
            ang: (idx / PRISM_SHARD_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.22,
            elev: 0.24 + rng() * 0.72,
            speed: 1.9 + rng() * 2.1,
            scaleX: 0.78 + rng() * 0.62,
            scaleY: 0.85 + rng() * 0.82,
            rx: (rng() - 0.5) * 14,
            ry: (rng() - 0.5) * 14,
            rz: (rng() - 0.5) * 14,
            isGold: idx % 3 !== 2,
            delay: rng() * 0.045,
          }))
        : [];
    const sunburstRayGeo =
      mode === 'boss_shatter' ? track(createSunburstRayGeometry(1.38, 0.068)) : null;
    const sunburstRayMat =
      mode === 'boss_shatter'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#FFE49A',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const sunburstRays: SunburstRaySpec[] =
      mode === 'boss_shatter'
        ? Array.from({ length: SUNBURST_RAY_COUNT }, (_, idx) => ({
            ang: (idx / SUNBURST_RAY_COUNT) * Math.PI * 2,
            elev: 0.14 + (idx % 3) * 0.2,
            scaleLen: idx % 2 === 0 ? 1.15 : 0.82,
            delay: (idx % 3) * 0.025,
          }))
        : [];
    const bossRingOuterGeo =
      mode === 'boss_shatter' ? track(new THREE.RingGeometry(0.72, 0.84, 44)) : null;
    const bossRingInnerGeo =
      mode === 'boss_shatter' ? track(new THREE.RingGeometry(0.48, 0.58, 36)) : null;
    const bossRingOuterMat =
      mode === 'boss_shatter'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#F5CD6E',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          )
        : null;
    const bossRingInnerMat =
      mode === 'boss_shatter'
        ? track(
            new THREE.MeshBasicMaterial({
              color: '#D64528',
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          )
        : null;

    // Reduced-motion subtle dignified variant accent graphic (ZERO text, ZERO strobe)
    const reducedMarkGeo = reducedMotion
      ? track(
          mode === 'precision'
            ? new THREE.PlaneGeometry(1.74, 0.032)
            : mode === 'multi_sweep'
              ? new THREE.PlaneGeometry(1.72, 0.16)
              : mode === 'chain_guard' || mode === 'chain_booster'
                ? new THREE.RingGeometry(0.58, 0.68, 36)
                : new THREE.CircleGeometry(0.76, 36),
        )
      : null;
    const reducedMarkMat = reducedMotion
      ? track(
          new THREE.MeshBasicMaterial({
            map:
              mode === 'overkill'
                ? craterTex
                : mode === 'chain_spawner'
                  ? vortexTex
                  : mode === 'boss_shatter'
                    ? sunburstTex
                    : null,
            color:
              mode === 'overkill' || mode === 'chain_spawner' || mode === 'boss_shatter'
                ? '#FFFFFF'
                : mode === 'multi_sweep'
                  ? '#E2B454'
                  : mode === 'chain_guard'
                    ? '#4B413C'
                    : mode === 'chain_booster'
                      ? '#C48A3D'
                      : '#DFC690',
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        )
      : null;

    return {
      disposables,
      intactGeo,
      intactMat,
      pieceSpecs,
      pieceMat,
      sparkSpecs,
      sparkGeo,
      sparkMat,
      emberSpecs,
      emberGeo,
      emberMat,
      // Precision
      precBlade1Geo,
      precBlade1CoreGeo,
      precBlade2Geo,
      precBlade1Mat,
      precBlade2Mat,
      precSeamGeo,
      precSeamMat,
      // Overkill
      craterGeo,
      craterMat,
      blastCrownGeo,
      blastCrownMat,
      shockOuterGeo,
      shockInnerGeo,
      shockOuterMat,
      shockInnerMat,
      // Guard
      guardRailGeo,
      guardBoltGeo,
      guardClaspGeo,
      guardCardRingGeo,
      guardIronMat,
      guardBoltMat,
      guardCardRingMat,
      guardRails,
      guardBolts,
      // Booster
      boosterRingGeos,
      boosterRingMats,
      boosterArcGeos,
      boosterArcMat,
      boosterPinchGeo,
      boosterPinchMat,
      boosterPopRingGeo,
      boosterPopRingMat,
      // Spawner
      vortexDiscGeo,
      vortexDiscMat,
      vortexRibbonGeos,
      vortexRibbonMat,
      vortexCoreGeo,
      vortexCoreMat,
      vortexAshRingGeo,
      vortexAshRingMat,
      // Multi-sweep
      sweepBladeOuterGeo,
      sweepBladeCrestGeo,
      sweepBladeMat,
      sweepWakeGeo,
      sweepWakeMat,
      // Boss shatter
      sunburstHaloGeo,
      sunburstHaloMat,
      prismCoreGeo,
      prismGoldMat,
      prismCrimsonMat,
      prismShardGeo,
      prismShards,
      sunburstRayGeo,
      sunburstRayMat,
      sunburstRays,
      bossRingOuterGeo,
      bossRingInnerGeo,
      bossRingOuterMat,
      bossRingInnerMat,
      // Reduced motion
      reducedMarkGeo,
      reducedMarkMat,
    };
  }, [effect.instanceId, effect.cardId, cardTex, mode, sweepLevel, reducedMotion]);

  useEffect(() => {
    elapsedRef.current = 0;
    return () => {
      for (const item of bundle.disposables) {
        item.dispose();
      }
    };
  }, [bundle]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    elapsedRef.current += dt * 1000;
    const {
      impactMs,
      totalU,
      preU,
      activeAfter,
      totalAfter,
    } = computeTimingPhases(elapsedRef.current, effect, reducedMotion);

    // =========================================================================
    // REDUCED MOTION PATH (Calm, dignified, variant-distinct dissolve — zero flash)
    // =========================================================================
    if (reducedMotion) {
      if (intactCardRef.current) {
        const active = elapsedRef.current >= impactMs - 10 && activeAfter < 0.98;
        intactCardRef.current.visible = active;
        intactCardRef.current.position.set(0, 0.022, 0);
        bundle.intactMat.opacity = active ? 1 - THREE.MathUtils.smoothstep(activeAfter, 0.08, 0.94) : 0;
      }
      if (reducedMarkRef.current && bundle.reducedMarkMat) {
        const fadeIn = THREE.MathUtils.smoothstep(totalU, 0.02, Math.max(0.08, impactMs / Math.max(360, effect.durationMs)));
        const fadeOut = 1 - THREE.MathUtils.smoothstep(totalAfter, 0.25, 0.95);
        const alpha = fadeIn * fadeOut;
        reducedMarkRef.current.visible = alpha > 0.01;
        bundle.reducedMarkMat.opacity = alpha * 0.72;
      }
      return;
    }

    // =========================================================================
    // INTACT CARD HANDOFF BRIDGE
    // BattlefieldSlots removes the enemy card at exact `impactMs`.
    // For `chain_guard`, we intentionally hold the exposed card intact for a beat
    // (`activeAfter: 0..0.15`) while the iron guard rails snap away FIRST!
    // =========================================================================
    const guardShatterStart = 0.15;
    if (intactCardRef.current) {
      if (mode === 'chain_guard') {
        const showExposed =
          elapsedRef.current >= impactMs - 14 && activeAfter < guardShatterStart + 0.02;
        intactCardRef.current.visible = showExposed;
        if (showExposed) {
          const tremor =
            activeAfter > 0
              ? Math.sin(activeAfter * 185) * 0.024 * (1 - activeAfter / (guardShatterStart + 0.02))
              : 0;
          intactCardRef.current.position.set(tremor, 0.022, tremor * 0.45);
          bundle.intactMat.opacity = 1;
        }
      } else if (mode === 'overkill') {
        // Subtle seismic lift tremor on the exact handoff frame right at detonation
        const handoff = elapsedRef.current >= impactMs - 14 && activeAfter < 0.045;
        intactCardRef.current.visible = handoff;
        intactCardRef.current.position.set(0, 0.022 + (handoff ? 0.025 : 0), 0);
        bundle.intactMat.opacity = handoff ? 1 : 0;
      } else {
        const handoff = elapsedRef.current >= impactMs - 14 && activeAfter < 0.04;
        intactCardRef.current.visible = handoff;
        intactCardRef.current.position.set(0, 0.022, 0);
        bundle.intactMat.opacity = handoff ? 1 : 0;
      }
    }

    // =========================================================================
    // MODE 1: PRECISION — Diagonal Dual-Blade Paper Shear
    // =========================================================================
    if (mode === 'precision') {
      // Diagonal angle aligned with tangent (0.588, 0.809) in XZ
      const slashRotY = -Math.atan2(0.809, 0.588);

      // Twin gleaming diagonal slash ribbons slicing cleanly top-left -> bottom-right along the exact cut seam
      if (precBlade1Ref.current && bundle.precBlade1Mat) {
        const sweepP =
          elapsedRef.current < impactMs
            ? THREE.MathUtils.clamp((preU - 0.65) / 0.35, 0, 1) * 0.44
            : 0.44 + THREE.MathUtils.clamp(activeAfter / 0.28, 0, 1) * 0.56;
        const visible = sweepP > 0.005 && sweepP < 0.995;
        precBlade1Ref.current.visible = visible;
        if (visible) {
          const ease = 1 - Math.pow(1 - sweepP, 2.2);
          const travel = THREE.MathUtils.lerp(-0.46, 0.52, ease);
          const tx = 0.588;
          const tz = 0.809;
          const nx = 0.809;
          const nz = -0.588;
          precBlade1Ref.current.position.set(
            tx * travel + nx * 0.045,
            0.055 + (1 - Math.sin(sweepP * Math.PI)) * 0.07,
            tz * travel + nz * 0.045,
          );
          precBlade1Ref.current.rotation.set(0.12, slashRotY, 0);
          precBlade1Ref.current.scale.set(
            0.38 + Math.sin(sweepP * Math.PI) * 0.78,
            1,
            0.65 + Math.sin(sweepP * Math.PI) * 0.55,
          );
          bundle.precBlade1Mat.opacity = Math.sin(sweepP * Math.PI) * 0.98;
        }
      }

      if (precBlade2Ref.current && bundle.precBlade2Mat) {
        const p2 = THREE.MathUtils.clamp((activeAfter - 0.045) / 0.26, 0, 1);
        const visible = p2 > 0.005 && p2 < 0.995;
        precBlade2Ref.current.visible = visible;
        if (visible) {
          const ease = 1 - Math.pow(1 - p2, 2.0);
          const travel = THREE.MathUtils.lerp(0.46, -0.48, ease);
          const tx = 0.588;
          const tz = 0.809;
          const nx = 0.809;
          const nz = -0.588;
          precBlade2Ref.current.position.set(
            tx * travel - nx * 0.055,
            0.05 + (1 - Math.sin(p2 * Math.PI)) * 0.06,
            tz * travel - nz * 0.055,
          );
          precBlade2Ref.current.rotation.set(-0.1, slashRotY, 0);
          precBlade2Ref.current.scale.set(
            0.35 + Math.sin(p2 * Math.PI) * 0.76,
            1,
            0.62 + Math.sin(p2 * Math.PI) * 0.52,
          );
          bundle.precBlade2Mat.opacity = Math.sin(p2 * Math.PI) * 0.9;
        }
      }

      // Luminous razor cut hairline on the tabletop cooling gently into a dark scorch seam during the hold
      if (precSeamRef.current && bundle.precSeamMat) {
        const preGlow = THREE.MathUtils.smoothstep(preU, 0.55, 1.0) * 0.45;
        const postFade = 1 - THREE.MathUtils.smoothstep(totalAfter, 0.14, 0.94);
        const op = elapsedRef.current < impactMs ? preGlow : postFade * 0.92;
        precSeamRef.current.visible = op > 0.01;
        if (op > 0.01) {
          const cool = THREE.MathUtils.smoothstep(totalAfter, 0.08, 0.52);
          bundle.precSeamMat.color.setRGB(
            THREE.MathUtils.lerp(0.98, 0.24, cool),
            THREE.MathUtils.lerp(0.88, 0.16, cool),
            THREE.MathUtils.lerp(0.68, 0.12, cool),
          );
          bundle.precSeamMat.opacity = op;
          precSeamRef.current.scale.set(
            elapsedRef.current < impactMs ? 0.3 + 0.7 * preU : 1.0,
            elapsedRef.current < impactMs ? 0.65 : 1.35 - 0.75 * cool,
            1,
          );
        }
      }

      // Diagonal cut halves parting smoothly + fine central trimmed ribbons curling away
      const globalFade = 1 - THREE.MathUtils.smoothstep(activeAfter, 0.56, 0.96);
      bundle.pieceMat.opacity = globalFade;
      bundle.pieceMat.emissiveIntensity =
        activeAfter > 0 ? Math.max(0.03, 0.45 * (1 - Math.min(1, activeAfter / 0.32))) : 0;

      for (let i = 0; i < bundle.pieceSpecs.length; i++) {
        const mesh = pieceRefs.current[i];
        if (!mesh) continue;
        const spec = bundle.pieceSpecs[i];
        const localT = (activeAfter - spec.delay) / Math.max(0.18, 1 - spec.delay);
        if (localT <= 0 || globalFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        if (spec.isLargeHalf) {
          // Crisp parted halves sliding smoothly away perpendicular to the diagonal cut, curling upward
          const easeOut = 1 - Math.pow(1 - Math.min(1, localT), 2.3);
          const sec = easeOut * 0.64;
          const lift = Math.sin(Math.min(1, localT) * Math.PI * 0.75) * 0.34;
          mesh.position.set(
            spec.baseX + spec.vx * sec,
            0.028 + lift,
            spec.baseZ + spec.vz * sec,
          );
          mesh.rotation.set(
            -Math.PI / 2 + spec.rx * easeOut * 0.58,
            spec.ry * easeOut * 0.48,
            spec.rz * easeOut * 0.52,
          );
          const sc = Math.max(0.12, 1 - Math.pow(localT, 2.2) * 0.32);
          mesh.scale.set(sc, sc, sc);
        } else {
          // Fine central paper shear ribbons tumbling briskly along the slash direction
          const sec = localT * 0.66;
          const px = spec.baseX + spec.vx * sec;
          const py = Math.max(0.018, 0.032 + spec.vy * sec - 3.6 * sec * sec);
          const pz = spec.baseZ + spec.vz * sec;
          const sc = Math.max(0.02, 1 - Math.pow(localT, 1.7) * 0.72);
          mesh.position.set(px, py, pz);
          mesh.rotation.set(-Math.PI / 2 + spec.rx * sec, spec.ry * sec, spec.rz * sec);
          mesh.scale.set(sc, sc * (1 - localT * 0.2), sc);
        }
      }
    }

    // =========================================================================
    // MODE 2: OVERKILL — Molten Crimson-Gold Crater Shock-Burst
    // =========================================================================
    else if (mode === 'overkill') {
      // Glowing branching fracture crater searing open beneath the card & cooling slowly over the 0.5s hold
      if (craterPlaneRef.current && bundle.craterMat) {
        if (elapsedRef.current < impactMs) {
          const buildup = THREE.MathUtils.smoothstep(preU, 0.25, 1.0);
          craterPlaneRef.current.visible = buildup > 0.01;
          craterPlaneRef.current.scale.setScalar(0.24 + buildup * 0.34);
          bundle.craterMat.opacity = buildup * 0.65;
          bundle.craterMat.color.set('#FFD480');
        } else {
          const openEase = 1 - Math.pow(1 - Math.min(1, activeAfter / 0.22), 3);
          const holdCoolFade = 1 - THREE.MathUtils.smoothstep(totalAfter, 0.42, 0.98);
          craterPlaneRef.current.visible = holdCoolFade > 0.01;
          craterPlaneRef.current.scale.setScalar(0.58 + openEase * 0.78);
          const cool = THREE.MathUtils.smoothstep(totalAfter, 0.18, 0.85);
          bundle.craterMat.color.setRGB(
            1.0 - cool * 0.38,
            1.0 - cool * 0.62,
            1.0 - cool * 0.75,
          );
          bundle.craterMat.opacity = holdCoolFade * 0.96;
        }
      }

      // Upward molten eruption crown right at detonation
      if (blastCrownRef.current && bundle.blastCrownMat) {
        const p = THREE.MathUtils.clamp(activeAfter / 0.32, 0, 1);
        const visible = activeAfter > 0 && p < 0.99;
        blastCrownRef.current.visible = visible;
        if (visible) {
          const ease = 1 - Math.pow(1 - p, 2.5);
          blastCrownRef.current.position.set(0, 0.14 + ease * 0.42, 0);
          blastCrownRef.current.rotation.y = p * 1.4;
          blastCrownRef.current.scale.set(0.42 + ease * 1.15, 0.35 + Math.sin(p * Math.PI) * 1.15, 0.42 + ease * 1.15);
          bundle.blastCrownMat.opacity = (1 - p) * (1 - p) * 0.72;
        }
      }

      // Double molten shockwave rings
      if (shockOuterRef.current && shockInnerRef.current && bundle.shockOuterMat && bundle.shockInnerMat) {
        if (activeAfter <= 0) {
          shockOuterRef.current.visible = false;
          shockInnerRef.current.visible = false;
        } else {
          const pOut = Math.min(1, activeAfter / 0.48);
          const pIn = Math.min(1, activeAfter / 0.34);
          shockOuterRef.current.visible = pOut < 0.99;
          shockInnerRef.current.visible = pIn < 0.99;
          shockOuterRef.current.scale.setScalar(0.36 + (1 - Math.pow(1 - pOut, 3)) * 1.95);
          shockInnerRef.current.scale.setScalar(0.24 + (1 - Math.pow(1 - pIn, 2.6)) * 1.52);
          bundle.shockOuterMat.opacity = (1 - pOut) * 0.92;
          bundle.shockInnerMat.opacity = (1 - pIn) * 0.95;
        }
      }

      // High-impulse volcanic card strip blast
      const globalFade = 1 - THREE.MathUtils.smoothstep(activeAfter, 0.62, 0.98);
      bundle.pieceMat.opacity = globalFade;
      bundle.pieceMat.emissiveIntensity =
        activeAfter > 0 ? Math.max(0.08, 1.15 * (1 - Math.min(1, activeAfter / 0.44))) : 0;

      for (let i = 0; i < bundle.pieceSpecs.length; i++) {
        const mesh = pieceRefs.current[i];
        if (!mesh) continue;
        const spec = bundle.pieceSpecs[i];
        const localT = (activeAfter - 0.02 - spec.delay) / Math.max(0.18, 0.98 - spec.delay);
        if (localT <= 0 || globalFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        const sec = localT * 0.68;
        const px = spec.baseX + spec.vx * sec;
        const py = Math.max(0.016, 0.036 + spec.vy * sec - 4.4 * sec * sec);
        const pz = spec.baseZ + spec.vz * sec;
        const sc = Math.max(0.02, 1 - Math.pow(localT, 1.8) * 0.72);
        mesh.position.set(px, py, pz);
        mesh.rotation.set(-Math.PI / 2 + spec.rx * sec, spec.ry * sec, spec.rz * sec);
        mesh.scale.set(sc, sc * (1 - localT * 0.24), sc);
      }
    }

    // =========================================================================
    // MODE 3: CHAIN_BREAK (GUARD) — Wrought-Iron Barrier Shatter FIRST, then Card
    // =========================================================================
    else if (mode === 'chain_guard') {
      const ironFade = 1 - THREE.MathUtils.smoothstep(totalAfter, 0.46, 0.92);
      if (bundle.guardIronMat && bundle.guardBoltMat) {
        const preHeat = THREE.MathUtils.smoothstep(preU, 0.35, 1.0);
        const postCool = 1 - Math.min(1, activeAfter / 0.4);
        bundle.guardIronMat.emissiveIntensity =
          elapsedRef.current < impactMs ? 0.14 + preHeat * 0.95 : Math.max(0.08, 0.85 * postCool);
        bundle.guardIronMat.opacity = elapsedRef.current < impactMs ? THREE.MathUtils.smoothstep(preU, 0.0, 0.28) : ironFade;
        bundle.guardBoltMat.opacity = bundle.guardIronMat.opacity;
      }

      // Shake tight during pre-impact tension, then SNAP violently outward at exact impactMs!
      const preJitter =
        elapsedRef.current < impactMs
          ? Math.sin(preU * 88) * 0.018 * THREE.MathUtils.smoothstep(preU, 0.35, 1.0)
          : 0;
      const ironSec = activeAfter * 0.76;

      for (let i = 0; i < bundle.guardRails.length; i++) {
        const mesh = guardRailRefs.current[i];
        if (!mesh) continue;
        const rail = bundle.guardRails[i];
        const visible =
          (elapsedRef.current < impactMs && preU > 0.02) || (elapsedRef.current >= impactMs && ironFade > 0.01);
        mesh.visible = visible;
        if (!visible) continue;

        if (elapsedRef.current < impactMs) {
          const clampIn = 1.12 - 0.12 * THREE.MathUtils.smoothstep(preU, 0, 0.45);
          mesh.position.set(
            rail.baseX * clampIn + preJitter,
            rail.baseY,
            rail.baseZ * clampIn - preJitter * 0.6,
          );
          mesh.rotation.set(0, rail.rotY, 0);
          mesh.scale.set(rail.len, rail.thickness, rail.thickness);
        } else {
          const rawY = rail.baseY + rail.vy * ironSec - 5.6 * ironSec * ironSec;
          const y = rawY < 0.028 ? 0.028 + Math.abs(rawY - 0.028) * 0.22 : rawY;
          mesh.position.set(rail.baseX + rail.vx * ironSec, y, rail.baseZ + rail.vz * ironSec);
          mesh.rotation.set(rail.rx * ironSec, rail.rotY + rail.ry * ironSec, rail.rz * ironSec);
          mesh.scale.set(rail.len, rail.thickness, rail.thickness);
        }
      }

      for (let i = 0; i < bundle.guardBolts.length; i++) {
        const mesh = guardBoltRefs.current[i];
        if (!mesh) continue;
        const bolt = bundle.guardBolts[i];
        const visible =
          (elapsedRef.current < impactMs && preU > 0.02) || (elapsedRef.current >= impactMs && ironFade > 0.01);
        mesh.visible = visible;
        if (!visible) continue;

        if (elapsedRef.current < impactMs) {
          const clampIn = 1.12 - 0.12 * THREE.MathUtils.smoothstep(preU, 0, 0.45);
          mesh.position.set(bolt.baseX * clampIn + preJitter, 0.095, bolt.baseZ * clampIn);
          mesh.rotation.set(0, preU * 0.4, 0);
        } else {
          const rawY = 0.095 + bolt.vy * ironSec - 6.0 * ironSec * ironSec;
          const y = rawY < 0.032 ? 0.032 + Math.abs(rawY - 0.032) * 0.28 : rawY;
          mesh.position.set(bolt.baseX + bolt.vx * ironSec, y, bolt.baseZ + bolt.vz * ironSec);
          mesh.rotation.set(bolt.rx * ironSec, bolt.ry * ironSec, bolt.rz * ironSec);
        }
      }

      if (guardClaspRef.current) {
        const claspVisible =
          (elapsedRef.current < impactMs && preU > 0.04) ||
          (elapsedRef.current >= impactMs && activeAfter < 0.55);
        guardClaspRef.current.visible = claspVisible;
        if (claspVisible) {
          if (elapsedRef.current < impactMs) {
            guardClaspRef.current.position.set(preJitter * 1.4, 0.135, -preJitter);
            guardClaspRef.current.rotation.set(0, preU * 0.3, 0);
            guardClaspRef.current.scale.setScalar(1 + preU * 0.08);
          } else {
            const p = activeAfter / 0.55;
            guardClaspRef.current.position.set(0.35 * p, 0.135 + 1.45 * p - 1.8 * p * p, -0.45 * p);
            guardClaspRef.current.rotation.set(p * 11, p * 8, p * 13);
            guardClaspRef.current.scale.setScalar(Math.max(0.05, 1 - p * 0.65));
          }
        }
      }

      // Secondary shock ring right when the unshielded card shatters (`activeAfter = 0.15`)
      if (guardCardRingRef.current && bundle.guardCardRingMat) {
        const cardRingP = THREE.MathUtils.clamp((activeAfter - guardShatterStart) / 0.36, 0, 1);
        const visible = activeAfter >= guardShatterStart && cardRingP < 0.99;
        guardCardRingRef.current.visible = visible;
        if (visible) {
          guardCardRingRef.current.scale.setScalar(0.32 + (1 - Math.pow(1 - cardRingP, 2.5)) * 1.38);
          bundle.guardCardRingMat.opacity = (1 - cardRingP) * 0.82;
        }
      }

      // Phase 2: Unshielded card shatters cleanly AFTER the iron barrier has snapped outward!
      const cardLocalPhase = THREE.MathUtils.clamp(
        (activeAfter - guardShatterStart) / Math.max(0.2, 1 - guardShatterStart),
        0,
        1,
      );
      const cardFade = 1 - THREE.MathUtils.smoothstep(cardLocalPhase, 0.56, 0.98);
      bundle.pieceMat.opacity = cardFade;
      bundle.pieceMat.emissiveIntensity =
        cardLocalPhase > 0 ? Math.max(0.05, 0.62 * (1 - Math.min(1, cardLocalPhase / 0.4))) : 0;

      for (let i = 0; i < bundle.pieceSpecs.length; i++) {
        const mesh = pieceRefs.current[i];
        if (!mesh) continue;
        const spec = bundle.pieceSpecs[i];
        const localT = (cardLocalPhase - spec.delay) / Math.max(0.18, 1 - spec.delay);
        if (localT <= 0 || cardFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        const sec = localT * 0.62;
        const px = spec.baseX + spec.vx * sec;
        const py = Math.max(0.015, 0.03 + spec.vy * sec - 4.0 * sec * sec);
        const pz = spec.baseZ + spec.vz * sec;
        const sc = Math.max(0.02, 1 - Math.pow(localT, 1.75) * 0.74);
        mesh.position.set(px, py, pz);
        mesh.rotation.set(-Math.PI / 2 + spec.rx * sec, spec.ry * sec, spec.rz * sec);
        mesh.scale.set(sc, sc * (1 - localT * 0.22), sc);
      }
    }

    // =========================================================================
    // MODE 4: CHAIN_BREAK (BOOSTER) — Bronze Aura-Ring Reverse Implosion
    // =========================================================================
    else if (mode === 'chain_booster') {
      const pinchAt = 0.38;
      const ringBaseY = [0.085, 0.12, 0.155];
      const ringSpinDir = [1, -1.45, 2.15];
      const ringStagger = [0.0, 0.05, 0.1];

      for (let r = 0; r < 3; r++) {
        const mesh = boosterRingRefs.current[r];
        const mat = bundle.boosterRingMats[r];
        if (!mesh || !mat) continue;

        if (elapsedRef.current < impactMs) {
          // Spin up rapidly around card
          const fadeIn = THREE.MathUtils.smoothstep(preU, 0.0, 0.32);
          mesh.visible = fadeIn > 0.01;
          const sc = 1.14 - 0.14 * THREE.MathUtils.smoothstep(preU, 0, 0.55);
          mesh.position.set(0, ringBaseY[r], 0);
          mesh.rotation.set(
            Math.sin(preU * 5 + r) * 0.06,
            ringSpinDir[r] * preU * preU * 3.8,
            Math.cos(preU * 5 + r) * 0.06,
          );
          mesh.scale.setScalar(sc);
          mat.opacity = fadeIn * 0.96;
          mat.emissiveIntensity = 0.28 + preU * 0.55;
        } else {
          // Reverse spin & violent inward collapse!
          const colP = THREE.MathUtils.clamp((activeAfter - ringStagger[r]) / 0.32, 0, 1);
          const visible = colP < 0.99;
          mesh.visible = visible;
          if (!visible) continue;
          const easeIn = colP * colP * (2.2 - 1.2 * colP);
          const sc = Math.max(0.04, 1.0 - easeIn * 0.94);
          const tilt = easeIn * (r === 0 ? 0.55 : r === 1 ? -0.68 : 0.42);
          mesh.position.set(0, THREE.MathUtils.lerp(ringBaseY[r], 0.28, easeIn), 0);
          // Reversed spin direction (`-ringSpinDir`) accelerating inward
          mesh.rotation.set(
            tilt,
            ringSpinDir[r] * 3.8 - ringSpinDir[r] * easeIn * 7.6,
            -tilt * 0.72,
          );
          mesh.scale.setScalar(sc);
          mat.opacity = 1 - THREE.MathUtils.smoothstep(colP, 0.74, 1.0);
          mat.emissiveIntensity = 0.65 + colP * 0.9;
        }
      }

      // Crackling bronze-crimson arc sparks between the collapsing rings
      if (bundle.boosterArcMat) {
        const arcActive =
          (elapsedRef.current < impactMs && preU > 0.2) ||
          (elapsedRef.current >= impactMs && activeAfter < pinchAt + 0.08);
        const flicker = 0.55 + 0.45 * Math.sin(elapsedRef.current * 0.095);
        bundle.boosterArcMat.opacity = arcActive
          ? flicker * (elapsedRef.current < impactMs ? preU * 0.85 : 1 - activeAfter / (pinchAt + 0.1))
          : 0;
        const shrink =
          elapsedRef.current < impactMs
            ? 1.0
            : Math.max(0.12, 1.0 - Math.min(1, activeAfter / pinchAt) * 0.86);
        for (let i = 0; i < BOOSTER_ARC_COUNT; i++) {
          const arcMesh = boosterArcRefs.current[i];
          if (!arcMesh) continue;
          arcMesh.visible = arcActive;
          if (arcActive) {
            arcMesh.position.set(0, elapsedRef.current < impactMs ? 0 : activeAfter * 0.45, 0);
            arcMesh.rotation.y =
              (elapsedRef.current < impactMs ? preU * 2.4 : -activeAfter * 7.5) +
              (i % 2 === 0 ? 0.15 : -0.15);
            arcMesh.scale.setScalar(shrink);
          }
        }
      }

      // Core implosion snap flash + dispersing ring right at `pinchAt`
      if (boosterPinchRef.current && bundle.boosterPinchMat) {
        const distFromPinch = Math.abs(activeAfter - pinchAt);
        const pop = Math.max(0, 1 - distFromPinch / 0.12);
        boosterPinchRef.current.visible = pop > 0.01;
        if (pop > 0.01) {
          boosterPinchRef.current.scale.setScalar(0.35 + pop * 1.45);
          bundle.boosterPinchMat.opacity = pop * pop * 0.9;
        }
      }
      if (boosterPopRingRef.current && bundle.boosterPopRingMat) {
        const popP = THREE.MathUtils.clamp((activeAfter - pinchAt) / 0.42, 0, 1);
        boosterPopRingRef.current.visible = activeAfter >= pinchAt && popP < 0.99;
        if (boosterPopRingRef.current.visible) {
          boosterPopRingRef.current.scale.setScalar(0.14 + (1 - Math.pow(1 - popP, 2.6)) * 1.55);
          bundle.boosterPopRingMat.opacity = (1 - popP) * 0.78;
        }
      }

      // Card strips: pulled INWARD into collapsing bronze rings (`0..pinchAt`), then dispersed (`pinchAt..1`)!
      const stripFade = 1 - THREE.MathUtils.smoothstep(activeAfter, 0.64, 0.98);
      bundle.pieceMat.opacity = stripFade;
      bundle.pieceMat.emissiveIntensity =
        activeAfter > 0
          ? activeAfter < pinchAt
            ? 0.24 + (activeAfter / pinchAt) * 0.72
            : Math.max(0.05, 0.96 * (1 - (activeAfter - pinchAt) / 0.45))
          : 0;

      for (let i = 0; i < bundle.pieceSpecs.length; i++) {
        const mesh = pieceRefs.current[i];
        if (!mesh) continue;
        const spec = bundle.pieceSpecs[i];
        if (activeAfter <= 0.02 || stripFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        if (activeAfter < pinchAt) {
          // Reverse inward pull toward center core (0, 0.28, 0)
          const pullP = THREE.MathUtils.clamp((activeAfter - 0.02) / (pinchAt - 0.02), 0, 1);
          const easeIn = pullP * pullP;
          const swirlAng = spec.polarAng - easeIn * 2.1;
          const r = spec.polarR * (1 - easeIn * 0.86);
          mesh.position.set(
            Math.cos(swirlAng) * r,
            THREE.MathUtils.lerp(0.028, 0.28, easeIn),
            Math.sin(swirlAng) * r,
          );
          mesh.rotation.set(
            -Math.PI / 2 + spec.rx * easeIn * 0.45,
            spec.ry * easeIn * 0.65,
            spec.rz * easeIn * 0.45,
          );
          const sc = 1 - easeIn * 0.42;
          mesh.scale.set(sc, sc, sc);
        } else {
          // Dispersal outward from collapsed pinch point
          const dispP = THREE.MathUtils.clamp((activeAfter - pinchAt) / (1 - pinchAt), 0, 1);
          const sec = dispP * 0.56;
          const pinchAng = spec.polarAng - 2.1;
          const startX = Math.cos(pinchAng) * spec.polarR * 0.14;
          const startZ = Math.sin(pinchAng) * spec.polarR * 0.14;
          const px = startX + spec.vx * 0.95 * sec;
          const py = Math.max(0.018, 0.28 + spec.vy * 0.72 * sec - 3.6 * sec * sec);
          const pz = startZ + spec.vz * 0.95 * sec;
          const sc = Math.max(0.02, 0.58 * (1 - Math.pow(dispP, 1.5) * 0.85));
          mesh.position.set(px, py, pz);
          mesh.rotation.set(-Math.PI / 2 + spec.rx * (0.45 + sec), spec.ry * (0.65 + sec), spec.rz * (0.45 + sec));
          mesh.scale.set(sc, sc, sc);
        }
      }
    }

    // =========================================================================
    // MODE 5: CHAIN_BREAK (SPAWNER) — Core Vortex Implosion
    // =========================================================================
    else if (mode === 'chain_spawner') {
      const implosionAt = 0.54;

      // Swirling dark-crimson/bronze tabletop vortex disc
      if (vortexDiscRef.current && bundle.vortexDiscMat) {
        if (elapsedRef.current < impactMs) {
          const openP = THREE.MathUtils.smoothstep(preU, 0.05, 1.0);
          vortexDiscRef.current.visible = openP > 0.01;
          vortexDiscRef.current.scale.setScalar(0.22 + openP * 0.88);
          vortexDiscRef.current.rotation.z = -preU * 3.2;
          bundle.vortexDiscMat.opacity = openP * 0.88;
        } else if (activeAfter < implosionAt + 0.06) {
          const suckP = THREE.MathUtils.clamp(activeAfter / implosionAt, 0, 1);
          const shrink = 1.1 * (1 - Math.pow(suckP, 2.2) * 0.92);
          vortexDiscRef.current.visible = shrink > 0.04;
          vortexDiscRef.current.scale.setScalar(Math.max(0.04, shrink));
          vortexDiscRef.current.rotation.z = -3.2 - suckP * 9.5;
          bundle.vortexDiscMat.opacity = (1 - THREE.MathUtils.smoothstep(suckP, 0.82, 1.0)) * 0.94;
        } else {
          vortexDiscRef.current.visible = false;
        }
      }

      // 3 tilted 3D orbital vortex funnel ribbons
      if (bundle.vortexRibbonMat) {
        const ribbonsVisible = activeAfter < implosionAt + 0.04;
        const ribOp =
          elapsedRef.current < impactMs
            ? preU * 0.82
            : (1 - THREE.MathUtils.smoothstep(activeAfter, implosionAt - 0.1, implosionAt + 0.04)) * 0.92;
        bundle.vortexRibbonMat.opacity = ribbonsVisible ? ribOp : 0;
        const suckP = THREE.MathUtils.clamp(activeAfter / implosionAt, 0, 1);
        const funnelScale =
          elapsedRef.current < impactMs ? 0.35 + preU * 0.68 : Math.max(0.06, 1.03 * (1 - suckP * suckP * 0.92));

        for (let r = 0; r < 3; r++) {
          const mesh = vortexRibbonRefs.current[r];
          if (!mesh) continue;
          mesh.visible = ribbonsVisible && ribOp > 0.01;
          if (!mesh.visible) continue;
          mesh.position.set(0, 0.08 + r * 0.065 + suckP * 0.06, 0);
          mesh.rotation.set(
            (r - 1) * 0.24,
            (elapsedRef.current < impactMs ? preU * (3.2 + r) : 3.2 + r + suckP * (9.2 + r * 2.4)),
            (1 - r) * 0.18,
          );
          mesh.scale.setScalar(funnelScale);
        }
      }

      // Dark abyssal core singularity swelling as it devours the card, then snapping shut
      if (vortexCoreRef.current && bundle.vortexCoreMat) {
        const coreVisible = activeAfter < implosionAt + 0.06;
        vortexCoreRef.current.visible = coreVisible;
        if (coreVisible) {
          let sc: number;
          if (elapsedRef.current < impactMs) {
            sc = 0.25 + preU * 0.72;
          } else if (activeAfter < implosionAt - 0.06) {
            const p = activeAfter / (implosionAt - 0.06);
            sc = 0.97 + Math.sin(p * Math.PI * 0.75) * 0.48;
          } else {
            const pinch = THREE.MathUtils.clamp((activeAfter - (implosionAt - 0.06)) / 0.12, 0, 1);
            sc = Math.max(0.01, 1.3 * (1 - pinch * pinch));
          }
          vortexCoreRef.current.position.set(0, 0.19, 0);
          vortexCoreRef.current.rotation.set(elapsedRef.current * 0.005, elapsedRef.current * 0.009, 0);
          vortexCoreRef.current.scale.setScalar(sc);
          bundle.vortexCoreMat.emissiveIntensity = 0.55 + Math.min(1, activeAfter / implosionAt) * 1.15;
        }
      }

      // Expanding ash puff ring right after core implosion (`activeAfter >= implosionAt`)
      if (vortexAshRingRef.current && bundle.vortexAshRingMat) {
        const puffP = THREE.MathUtils.clamp((totalAfter - implosionAt * 0.72) / (1 - implosionAt * 0.72), 0, 1);
        const visible = activeAfter >= implosionAt - 0.02 && puffP < 0.99;
        vortexAshRingRef.current.visible = visible;
        if (visible) {
          const ease = 1 - Math.pow(1 - puffP, 2.2);
          vortexAshRingRef.current.position.set(0, 0.08 + ease * 0.16, 0);
          vortexAshRingRef.current.scale.setScalar(0.16 + ease * 1.68);
          bundle.vortexAshRingMat.opacity = Math.sin(Math.min(1, puffP * 2.4) * Math.PI * 0.5) * (1 - puffP) * 0.72;
        }
      }

      // Logarithmic spiral inward vortex suction of all 16 card strips right into the core!
      const stripFade = 1 - THREE.MathUtils.smoothstep(activeAfter, implosionAt - 0.08, implosionAt + 0.02);
      bundle.pieceMat.opacity = stripFade;
      bundle.pieceMat.emissiveIntensity =
        activeAfter > 0 ? 0.25 + Math.min(1, activeAfter / implosionAt) * 0.75 : 0;

      for (let i = 0; i < bundle.pieceSpecs.length; i++) {
        const mesh = pieceRefs.current[i];
        if (!mesh) continue;
        const spec = bundle.pieceSpecs[i];
        const localT = THREE.MathUtils.clamp(
          (activeAfter - 0.01 - spec.delay * 0.65) / Math.max(0.24, implosionAt - spec.delay * 0.65),
          0,
          1,
        );
        if (localT <= 0 || localT >= 0.99 || stripFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        const r = spec.polarR * Math.pow(1 - localT, 1.48);
        const theta = spec.polarAng + 5.6 * Math.pow(localT, 1.32);
        const y = 0.028 + 0.24 * Math.sin(localT * Math.PI * 0.85) + 0.11 * localT;
        const sc = Math.max(0.03, 1 - Math.pow(localT, 1.45) * 0.92);
        mesh.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
        mesh.rotation.set(
          -Math.PI / 2 + localT * 3.8 + spec.rx * 0.08 * localT,
          -theta,
          localT * 5.2,
        );
        mesh.scale.set(sc, sc * (1 - localT * 0.3), sc);
      }
    }

    // =========================================================================
    // MODE 6: MULTI_SWEEP — Sweeping Golden Arc Slash
    // =========================================================================
    else if (mode === 'multi_sweep') {
      // Wide sweeping antique-gold crescent blade wave slicing horizontally -X -> +X right across the card slot
      if (sweepBladeRef.current && bundle.sweepBladeMat) {
        const sweepP =
          elapsedRef.current < impactMs
            ? THREE.MathUtils.clamp((preU - 0.56) / 0.44, 0, 1) * 0.44
            : 0.44 + THREE.MathUtils.clamp(activeAfter / 0.36, 0, 1) * 0.56;
        const visible = sweepP > 0.005 && sweepP < 0.995;
        sweepBladeRef.current.visible = visible;
        if (visible) {
          const ease = 1 - Math.pow(1 - sweepP, 2.0);
          const xPos = THREE.MathUtils.lerp(-0.96, 1.18, ease);
          sweepBladeRef.current.position.set(xPos, 0.14 + Math.sin(sweepP * Math.PI) * 0.06, 0);
          // Tilt slightly forward toward the close-up camera so the gleaming crescent bevel reads boldly
          sweepBladeRef.current.rotation.set(0.24, (sweepP - 0.5) * 0.26, -0.12);
          sweepBladeRef.current.scale.set(1.0 + Math.sin(sweepP * Math.PI) * 0.16, 1.0, 1.06);
          bundle.sweepBladeMat.opacity = Math.sin(sweepP * Math.PI) * 0.98;
        }
      }

      // Luminous horizontal golden wake streak across the card slot cooling during the hold
      if (sweepWakeRef.current && bundle.sweepWakeMat) {
        const wakeOp =
          elapsedRef.current < impactMs
            ? THREE.MathUtils.smoothstep(preU, 0.65, 1.0) * 0.42
            : (1 - THREE.MathUtils.smoothstep(totalAfter, 0.1, 0.9)) * 0.72;
        sweepWakeRef.current.visible = wakeOp > 0.01;
        if (wakeOp > 0.01) {
          sweepWakeRef.current.scale.set(
            elapsedRef.current < impactMs ? 0.35 + preU * 0.65 : 1.05 + totalAfter * 0.18,
            1.0 - totalAfter * 0.55,
            1,
          );
          bundle.sweepWakeMat.opacity = wakeOp;
        }
      }

      // Progressive left-to-right column shearing along the golden sweep wave
      const globalFade = 1 - THREE.MathUtils.smoothstep(activeAfter, 0.62, 0.98);
      bundle.pieceMat.opacity = globalFade;
      bundle.pieceMat.emissiveIntensity =
        activeAfter > 0 ? Math.max(0.06, 0.78 * (1 - Math.min(1, activeAfter / 0.38))) : 0;

      for (let i = 0; i < bundle.pieceSpecs.length; i++) {
        const mesh = pieceRefs.current[i];
        if (!mesh) continue;
        const spec = bundle.pieceSpecs[i];
        const localT = (activeAfter - spec.delay) / Math.max(0.18, 1 - spec.delay);
        if (localT <= 0 || globalFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        const sec = localT * 0.65;
        const px = spec.baseX + spec.vx * sec;
        const py = Math.max(0.018, 0.032 + spec.vy * sec - 3.4 * sec * sec);
        const pz = spec.baseZ + spec.vz * sec;
        const sc = Math.max(0.02, 1 - Math.pow(localT, 1.75) * 0.72);
        mesh.position.set(px, py, pz);
        mesh.rotation.set(-Math.PI / 2 + spec.rx * sec, spec.ry * sec, spec.rz * sec);
        mesh.scale.set(sc, sc * (1 - localT * 0.2), sc);
      }
    }

    // =========================================================================
    // MODE 7: BOSS_SHATTER — Golden Sunburst Prism Fracture
    // =========================================================================
    else if (mode === 'boss_shatter') {
      // Faceted octahedral prism core crystallizing pre-impact and shattering cleanly at impactMs
      if (prismCoreRef.current && bundle.prismGoldMat) {
        const preVisible = elapsedRef.current < impactMs || activeAfter < 0.08;
        prismCoreRef.current.visible = preVisible;
        if (preVisible) {
          const rise = THREE.MathUtils.smoothstep(preU, 0.0, 1.0);
          const shatterFade = activeAfter > 0 ? 1 - activeAfter / 0.08 : 1;
          prismCoreRef.current.position.set(0, 0.08 + rise * 0.24, 0);
          prismCoreRef.current.rotation.set(rise * 2.2, rise * 4.6, rise * 1.4);
          prismCoreRef.current.scale.setScalar((0.25 + rise * 0.92) * (1 + (1 - shatterFade) * 0.45));
        }
      }

      // Radiant golden sunburst corona blooming grandly beneath & rotating slowly through the hold
      if (sunburstHaloRef.current && bundle.sunburstHaloMat) {
        if (elapsedRef.current < impactMs) {
          const p = THREE.MathUtils.smoothstep(preU, 0.15, 1.0);
          sunburstHaloRef.current.visible = p > 0.01;
          sunburstHaloRef.current.scale.setScalar(0.28 + p * 0.56);
          sunburstHaloRef.current.rotation.z = preU * 0.5;
          bundle.sunburstHaloMat.opacity = p * 0.65;
        } else {
          const bloom = 1 - Math.pow(1 - Math.min(1, activeAfter / 0.26), 2.5);
          const holdFade = 1 - THREE.MathUtils.smoothstep(totalAfter, 0.34, 0.98);
          sunburstHaloRef.current.visible = holdFade > 0.01;
          sunburstHaloRef.current.scale.setScalar(0.84 + bloom * 0.68);
          sunburstHaloRef.current.rotation.z = 0.5 + totalAfter * 0.85;
          bundle.sunburstHaloMat.opacity = holdFade * 0.94;
        }
      }

      // Dual radiant golden & ruby shockwave rings
      if (bossRingOuterRef.current && bossRingInnerRef.current && bundle.bossRingOuterMat && bundle.bossRingInnerMat) {
        if (activeAfter <= 0) {
          bossRingOuterRef.current.visible = false;
          bossRingInnerRef.current.visible = false;
        } else {
          const pOut = Math.min(1, activeAfter / 0.52);
          const pIn = Math.min(1, activeAfter / 0.36);
          bossRingOuterRef.current.visible = pOut < 0.99;
          bossRingInnerRef.current.visible = pIn < 0.99;
          bossRingOuterRef.current.scale.setScalar(0.32 + (1 - Math.pow(1 - pOut, 3)) * 2.12);
          bossRingInnerRef.current.scale.setScalar(0.24 + (1 - Math.pow(1 - pIn, 2.5)) * 1.56);
          bundle.bossRingOuterMat.opacity = (1 - pOut) * 0.95;
          bundle.bossRingInnerMat.opacity = (1 - pIn) * 0.9;
        }
      }

      // 16 Faceted Geometric Gold-Crimson Prism Shards erupting radially in 3D dome
      const shardFade = 1 - THREE.MathUtils.smoothstep(activeAfter, 0.58, 0.98);
      if (bundle.prismGoldMat && bundle.prismCrimsonMat) {
        bundle.prismGoldMat.opacity = elapsedRef.current < impactMs ? 1 : shardFade;
        bundle.prismCrimsonMat.opacity = shardFade;
      }
      for (let i = 0; i < bundle.prismShards.length; i++) {
        const mesh = prismShardRefs.current[i];
        if (!mesh) continue;
        const sh = bundle.prismShards[i];
        const localT = (activeAfter - sh.delay) / Math.max(0.2, 1 - sh.delay);
        if (localT <= 0 || shardFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        const sec = localT * 0.72;
        const horizSpeed = sh.speed * Math.cos(sh.elev);
        const vy = sh.speed * Math.sin(sh.elev) + 1.4;
        const x = Math.cos(sh.ang) * horizSpeed * sec;
        const y = Math.max(0.03, 0.24 + vy * sec - 4.1 * sec * sec);
        const z = Math.sin(sh.ang) * horizSpeed * sec;
        const shrink = Math.max(0.05, 1 - Math.pow(localT, 2.0) * 0.65);
        mesh.position.set(x, y, z);
        mesh.rotation.set(sh.rx * sec, sh.ry * sec, sh.rz * sec);
        mesh.scale.set(sh.scaleX * shrink, sh.scaleY * shrink, sh.scaleX * shrink);
      }

      // 12 3D Golden Sunburst Ray Blades shooting radially outward
      if (bundle.sunburstRayMat) {
        const rayVisible = activeAfter > 0 && activeAfter < 0.72;
        bundle.sunburstRayMat.opacity = rayVisible
          ? Math.sin(Math.min(1, activeAfter / 0.16) * Math.PI * 0.5) *
            (1 - THREE.MathUtils.smoothstep(activeAfter, 0.22, 0.72)) *
            0.88
          : 0;
        for (let i = 0; i < bundle.sunburstRays.length; i++) {
          const mesh = sunburstRayRefs.current[i];
          if (!mesh) continue;
          const ray = bundle.sunburstRays[i];
          const p = THREE.MathUtils.clamp((activeAfter - ray.delay) / 0.58, 0, 1);
          mesh.visible = rayVisible && p > 0 && p < 0.99;
          if (!mesh.visible) continue;
          const extend = 1 - Math.pow(1 - Math.min(1, p / 0.35), 2.4);
          mesh.position.set(0, 0.18, 0);
          mesh.rotation.set(-ray.elev, ray.ang + p * 0.25, 0, 'YXZ');
          mesh.scale.set(1 - p * 0.55, 1, ray.scaleLen * (0.25 + extend * 1.15));
        }
      }

      // 16 Angular Triangular Card Facets disintegrating radially in golden radiance
      const cardFade = 1 - THREE.MathUtils.smoothstep(activeAfter, 0.56, 0.96);
      bundle.pieceMat.opacity = cardFade;
      bundle.pieceMat.emissiveIntensity =
        activeAfter > 0 ? Math.max(0.12, 1.25 * (1 - Math.min(1, activeAfter / 0.48))) : 0;

      for (let i = 0; i < bundle.pieceSpecs.length; i++) {
        const mesh = pieceRefs.current[i];
        if (!mesh) continue;
        const spec = bundle.pieceSpecs[i];
        const localT = (activeAfter - 0.02 - spec.delay) / Math.max(0.18, 0.98 - spec.delay);
        if (localT <= 0 || cardFade <= 0.01) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        const sec = localT * 0.68;
        const px = spec.baseX + spec.vx * sec;
        const py = Math.max(0.018, 0.035 + spec.vy * sec - 3.9 * sec * sec);
        const pz = spec.baseZ + spec.vz * sec;
        const sc = Math.max(0.02, 1 - Math.pow(localT, 1.75) * 0.74);
        mesh.position.set(px, py, pz);
        mesh.rotation.set(-Math.PI / 2 + spec.rx * sec, spec.ry * sec, spec.rz * sec);
        mesh.scale.set(sc, sc, sc);
      }
    }

    // =========================================================================
    // SHARED BALLISTIC SPARKS (Mode-Tailored Kinematics)
    // =========================================================================
    if (sparksRef.current) {
      const sparkActive = activeAfter > 0 && totalAfter < 0.95;
      sparksRef.current.visible = sparkActive;
      if (sparkActive) {
        for (let i = 0; i < SPARK_COUNT; i++) {
          const sp = bundle.sparkSpecs[i];
          const localP = (activeAfter - sp.delay) / 0.56;
          if (localP <= 0 || localP >= 1) {
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
            sparksRef.current.setMatrixAt(i, dummy.matrix);
            continue;
          }
          const sSec = localP * 0.52;
          const vx = Math.cos(sp.ang) * sp.speed;
          const vz = Math.sin(sp.ang) * sp.speed;
          const x = sp.startX + vx * sSec;
          const gravity = mode === 'chain_spawner' ? 2.4 : 5.6;
          const baseY = mode === 'chain_spawner' ? 0.18 : 0.06;
          const rawY = baseY + sp.vy * sSec - gravity * sSec * sSec;
          const y = rawY < 0.024 ? 0.024 + Math.abs(rawY - 0.024) * 0.32 : rawY;
          const z = sp.startZ + vz * sSec;
          const sc = sp.scale * (1 - localP * localP);
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, -sp.ang + Math.PI / 2, (sp.vy - 2 * gravity * sSec) * 0.18);
          dummy.scale.set(
            sc,
            sc,
            mode === 'boss_shatter' || mode === 'chain_spawner'
              ? sc
              : sc * (1.35 + (1 - localP) * 1.7),
          );
          dummy.updateMatrix();
          sparksRef.current.setMatrixAt(i, dummy.matrix);
        }
        sparksRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // =========================================================================
    // RESIDUAL ASH & EMBER DRIFT (Carries atmosphere gracefully across the 0.5s hold)
    // =========================================================================
    if (embersRef.current) {
      const emberActive = totalAfter > 0.04 && totalAfter < 0.99;
      embersRef.current.visible = emberActive;
      if (emberActive) {
        const envelope =
          THREE.MathUtils.smoothstep(totalAfter, 0.04, 0.24) *
          (1 - THREE.MathUtils.smoothstep(totalAfter, 0.62, 0.98));
        bundle.emberMat.opacity = envelope * 0.78;
        for (let i = 0; i < EMBER_COUNT; i++) {
          const em = bundle.emberSpecs[i];
          const p = THREE.MathUtils.clamp((totalAfter - em.delay * 0.5) / 0.92, 0, 1);
          if (p <= 0 || p >= 1 || envelope <= 0.01) {
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
            embersRef.current.setMatrixAt(i, dummy.matrix);
            continue;
          }
          const sway = Math.sin(p * 7.5 + em.swirlPhase) * 0.09;
          const x = em.baseX + em.driftX * p + sway;
          const y = 0.03 + em.riseSpeed * p + Math.sin(p * Math.PI) * 0.14;
          const z = em.baseZ + em.driftZ * p + Math.cos(p * 6.5 + em.swirlPhase) * 0.07;
          const sc = em.scale * Math.sin(p * Math.PI);
          dummy.position.set(x, y, z);
          dummy.rotation.set(p * 4 + em.swirlPhase, p * 5, p * 3);
          dummy.scale.setScalar(Math.max(0.0001, sc));
          dummy.updateMatrix();
          embersRef.current.setMatrixAt(i, dummy.matrix);
        }
        embersRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group
      name="defeated_enemy"
      position={[effect.origin[0], 0.055, effect.origin[2]]}
    >
      {/* Intact incapacitated card bridges the impact handoff frame, Guard pre-shatter beat & reducedMotion fade */}
      <mesh
        ref={intactCardRef}
        geometry={bundle.intactGeo}
        material={bundle.intactMat}
        position={[0, 0.022, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        raycast={NOOP_RAYCAST}
        renderOrder={10}
      />

      {/* Reduced-motion calm variant accent (ZERO text, ZERO strobe) */}
      {reducedMotion && bundle.reducedMarkGeo && bundle.reducedMarkMat && (
        <mesh
          ref={reducedMarkRef}
          geometry={bundle.reducedMarkGeo}
          material={bundle.reducedMarkMat}
          position={[0, 0.016, 0]}
          rotation={[-Math.PI / 2, 0, mode === 'precision' ? -Math.atan2(0.809, 0.588) : 0]}
          visible={false}
          raycast={NOOP_RAYCAST}
          renderOrder={9}
        />
      )}

      {/* ===================================================================== */}
      {/* MODE 1: PRECISION — Diagonal Dual-Blade Paper Shear                   */}
      {/* ===================================================================== */}
      {!reducedMotion && mode === 'precision' && (
        <>
          {bundle.precSeamGeo && bundle.precSeamMat && (
            <mesh
              ref={precSeamRef}
              geometry={bundle.precSeamGeo}
              material={bundle.precSeamMat}
              position={[0, 0.018, 0]}
              rotation={[-Math.PI / 2, 0, -Math.atan2(0.809, 0.588)]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={9}
            />
          )}
          {bundle.precBlade1Geo && bundle.precBlade1CoreGeo && bundle.precBlade1Mat && (
            <group ref={precBlade1Ref} visible={false}>
              <mesh
                geometry={bundle.precBlade1Geo}
                material={bundle.precBlade1Mat}
                raycast={NOOP_RAYCAST}
                renderOrder={15}
              />
              <mesh
                geometry={bundle.precBlade1CoreGeo}
                material={bundle.precBlade1Mat}
                raycast={NOOP_RAYCAST}
                renderOrder={16}
              />
            </group>
          )}
          {bundle.precBlade2Geo && bundle.precBlade2Mat && (
            <group ref={precBlade2Ref} visible={false}>
              <mesh
                geometry={bundle.precBlade2Geo}
                material={bundle.precBlade2Mat}
                raycast={NOOP_RAYCAST}
                renderOrder={15}
              />
            </group>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* MODE 2: OVERKILL — Molten Crimson-Gold Crater Shock-Burst             */}
      {/* ===================================================================== */}
      {!reducedMotion && mode === 'overkill' && (
        <>
          {bundle.craterGeo && bundle.craterMat && (
            <mesh
              ref={craterPlaneRef}
              geometry={bundle.craterGeo}
              material={bundle.craterMat}
              position={[0, 0.015, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={9}
            />
          )}
          {bundle.blastCrownGeo && bundle.blastCrownMat && (
            <mesh
              ref={blastCrownRef}
              geometry={bundle.blastCrownGeo}
              material={bundle.blastCrownMat}
              position={[0, 0.14, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={14}
            />
          )}
          {bundle.shockOuterGeo && bundle.shockOuterMat && (
            <mesh
              ref={shockOuterRef}
              geometry={bundle.shockOuterGeo}
              material={bundle.shockOuterMat}
              position={[0, 0.025, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={11}
            />
          )}
          {bundle.shockInnerGeo && bundle.shockInnerMat && (
            <mesh
              ref={shockInnerRef}
              geometry={bundle.shockInnerGeo}
              material={bundle.shockInnerMat}
              position={[0, 0.029, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={11}
            />
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* MODE 3: CHAIN_BREAK (GUARD) — Wrought-Iron Barrier Shatter            */}
      {/* ===================================================================== */}
      {!reducedMotion && mode === 'chain_guard' && (
        <>
          {bundle.guardRailGeo &&
            bundle.guardIronMat &&
            Array.from({ length: GUARD_RAIL_COUNT }, (_, idx) => (
              <mesh
                key={`rail_${idx}`}
                ref={(el) => {
                  guardRailRefs.current[idx] = el;
                }}
                geometry={bundle.guardRailGeo!}
                material={bundle.guardIronMat!}
                visible={false}
                raycast={NOOP_RAYCAST}
                renderOrder={13}
              />
            ))}
          {bundle.guardBoltGeo &&
            bundle.guardBoltMat &&
            Array.from({ length: GUARD_BOLT_COUNT }, (_, idx) => (
              <mesh
                key={`bolt_${idx}`}
                ref={(el) => {
                  guardBoltRefs.current[idx] = el;
                }}
                geometry={bundle.guardBoltGeo!}
                material={bundle.guardBoltMat!}
                visible={false}
                raycast={NOOP_RAYCAST}
                renderOrder={14}
              />
            ))}
          {bundle.guardClaspGeo && bundle.guardIronMat && (
            <mesh
              ref={guardClaspRef}
              geometry={bundle.guardClaspGeo}
              material={bundle.guardIronMat}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={14}
            />
          )}
          {bundle.guardCardRingGeo && bundle.guardCardRingMat && (
            <mesh
              ref={guardCardRingRef}
              geometry={bundle.guardCardRingGeo}
              material={bundle.guardCardRingMat}
              position={[0, 0.026, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={11}
            />
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* MODE 4: CHAIN_BREAK (BOOSTER) — Bronze Aura-Ring Reverse Implosion    */}
      {/* ===================================================================== */}
      {!reducedMotion && mode === 'chain_booster' && (
        <>
          {bundle.boosterRingGeos.map((geo, idx) => (
            <mesh
              key={`bring_${idx}`}
              ref={(el) => {
                boosterRingRefs.current[idx] = el;
              }}
              geometry={geo}
              material={bundle.boosterRingMats[idx]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={13}
            />
          ))}
          {bundle.boosterArcMat &&
            bundle.boosterArcGeos.map((geo, idx) => (
              <mesh
                key={`barc_${idx}`}
                ref={(el) => {
                  boosterArcRefs.current[idx] = el;
                }}
                geometry={geo}
                material={bundle.boosterArcMat!}
                visible={false}
                raycast={NOOP_RAYCAST}
                renderOrder={15}
              />
            ))}
          {bundle.boosterPinchGeo && bundle.boosterPinchMat && (
            <mesh
              ref={boosterPinchRef}
              geometry={bundle.boosterPinchGeo}
              material={bundle.boosterPinchMat}
              position={[0, 0.28, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={16}
            />
          )}
          {bundle.boosterPopRingGeo && bundle.boosterPopRingMat && (
            <mesh
              ref={boosterPopRingRef}
              geometry={bundle.boosterPopRingGeo}
              material={bundle.boosterPopRingMat}
              position={[0, 0.028, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={11}
            />
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* MODE 5: CHAIN_BREAK (SPAWNER) — Core Vortex Implosion                 */}
      {/* ===================================================================== */}
      {!reducedMotion && mode === 'chain_spawner' && (
        <>
          {bundle.vortexDiscGeo && bundle.vortexDiscMat && (
            <mesh
              ref={vortexDiscRef}
              geometry={bundle.vortexDiscGeo}
              material={bundle.vortexDiscMat}
              position={[0, 0.017, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={9}
            />
          )}
          {bundle.vortexRibbonMat &&
            bundle.vortexRibbonGeos.map((geo, idx) => (
              <mesh
                key={`vrib_${idx}`}
                ref={(el) => {
                  vortexRibbonRefs.current[idx] = el;
                }}
                geometry={geo}
                material={bundle.vortexRibbonMat!}
                visible={false}
                raycast={NOOP_RAYCAST}
                renderOrder={13}
              />
            ))}
          {bundle.vortexCoreGeo && bundle.vortexCoreMat && (
            <mesh
              ref={vortexCoreRef}
              geometry={bundle.vortexCoreGeo}
              material={bundle.vortexCoreMat}
              position={[0, 0.19, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={14}
            />
          )}
          {bundle.vortexAshRingGeo && bundle.vortexAshRingMat && (
            <mesh
              ref={vortexAshRingRef}
              geometry={bundle.vortexAshRingGeo}
              material={bundle.vortexAshRingMat}
              position={[0, 0.08, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={11}
            />
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* MODE 6: MULTI_SWEEP — Sweeping Golden Arc Slash                       */}
      {/* ===================================================================== */}
      {!reducedMotion && mode === 'multi_sweep' && (
        <>
          {bundle.sweepWakeGeo && bundle.sweepWakeMat && (
            <mesh
              ref={sweepWakeRef}
              geometry={bundle.sweepWakeGeo}
              material={bundle.sweepWakeMat}
              position={[0, 0.022, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={9}
            />
          )}
          {bundle.sweepBladeOuterGeo && bundle.sweepBladeCrestGeo && bundle.sweepBladeMat && (
            <group ref={sweepBladeRef} visible={false}>
              <mesh
                geometry={bundle.sweepBladeOuterGeo}
                material={bundle.sweepBladeMat}
                raycast={NOOP_RAYCAST}
                renderOrder={15}
              />
              <mesh
                geometry={bundle.sweepBladeCrestGeo}
                material={bundle.sweepBladeMat}
                raycast={NOOP_RAYCAST}
                renderOrder={16}
              />
            </group>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* MODE 7: BOSS_SHATTER — Golden Sunburst Prism Fracture                 */}
      {/* ===================================================================== */}
      {!reducedMotion && mode === 'boss_shatter' && (
        <>
          {bundle.sunburstHaloGeo && bundle.sunburstHaloMat && (
            <mesh
              ref={sunburstHaloRef}
              geometry={bundle.sunburstHaloGeo}
              material={bundle.sunburstHaloMat}
              position={[0, 0.017, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={9}
            />
          )}
          {bundle.prismCoreGeo && bundle.prismGoldMat && (
            <mesh
              ref={prismCoreRef}
              geometry={bundle.prismCoreGeo}
              material={bundle.prismGoldMat}
              position={[0, 0.18, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={14}
            />
          )}
          {bundle.prismShardGeo &&
            bundle.prismGoldMat &&
            bundle.prismCrimsonMat &&
            bundle.prismShards.map((sh, idx) => (
              <mesh
                key={`pshard_${idx}`}
                ref={(el) => {
                  prismShardRefs.current[idx] = el;
                }}
                geometry={bundle.prismShardGeo!}
                material={sh.isGold ? bundle.prismGoldMat! : bundle.prismCrimsonMat!}
                visible={false}
                raycast={NOOP_RAYCAST}
                renderOrder={15}
              />
            ))}
          {bundle.sunburstRayGeo &&
            bundle.sunburstRayMat &&
            bundle.sunburstRays.map((_, idx) => (
              <mesh
                key={`sray_${idx}`}
                ref={(el) => {
                  sunburstRayRefs.current[idx] = el;
                }}
                geometry={bundle.sunburstRayGeo!}
                material={bundle.sunburstRayMat!}
                visible={false}
                raycast={NOOP_RAYCAST}
                renderOrder={13}
              />
            ))}
          {bundle.bossRingOuterGeo && bundle.bossRingOuterMat && (
            <mesh
              ref={bossRingOuterRef}
              geometry={bundle.bossRingOuterGeo}
              material={bundle.bossRingOuterMat}
              position={[0, 0.025, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={11}
            />
          )}
          {bundle.bossRingInnerGeo && bundle.bossRingInnerMat && (
            <mesh
              ref={bossRingInnerRef}
              geometry={bundle.bossRingInnerGeo}
              material={bundle.bossRingInnerMat}
              position={[0, 0.029, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              raycast={NOOP_RAYCAST}
              renderOrder={11}
            />
          )}
        </>
      )}

      {/* UV-Mapped Card Destruction Pieces (Diagonal Halves+Ribbons / Triangular Facets / Curled Strips) */}
      {!reducedMotion &&
        bundle.pieceSpecs.map((spec, idx) => (
          <mesh
            key={`piece_${idx}`}
            ref={(el) => {
              pieceRefs.current[idx] = el;
            }}
            geometry={spec.geo}
            material={bundle.pieceMat}
            visible={false}
            raycast={NOOP_RAYCAST}
            renderOrder={12}
          />
        ))}

      {/* Mode-Tailored Ballistic Impact Sparks */}
      {!reducedMotion && (
        <instancedMesh
          ref={sparksRef}
          args={[bundle.sparkGeo, bundle.sparkMat, SPARK_COUNT]}
          visible={false}
          raycast={NOOP_RAYCAST}
          frustumCulled={false}
          renderOrder={15}
        />
      )}

      {/* Subtle Residual Ash & Ember Drift (sustains atmosphere through the 0.5s post-death hold) */}
      {!reducedMotion && (
        <instancedMesh
          ref={embersRef}
          args={[bundle.emberGeo, bundle.emberMat, EMBER_COUNT]}
          visible={false}
          raycast={NOOP_RAYCAST}
          frustumCulled={false}
          renderOrder={14}
        />
      )}
    </group>
  );
}
