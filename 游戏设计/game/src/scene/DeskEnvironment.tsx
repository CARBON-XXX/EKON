import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { CountryId, LanguageMode, StagedPolicyCard, StatKey, Stats } from '../engine/types';
import type { VisualStyle } from '../settings/graphicsSettings';
import { createCountryMap } from './CountryMap';
import type { DeskMapId } from './CountryMapData';
import { BankersLamp } from './BankersLamp';
import { preloadDeskProps, useDeskProps } from './deskProps';
import { preloadPictures, usePictures, useTableMaxTexturePx, useTableVisualStyle } from './tablePictures';
import {
  ANCHOR_POSITIONS,
  PARCHMENT_LEDGER_BOUNDS,
  type ManualCameraView,
} from './spatialAnchors';
import type { PlayerHqHitTrigger } from '../sequencer/types';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
/** Pivots of the hatch's live parts, as built in scripts/props_desk.py */
const HATCH_RING: [number, number, number] = [0, 0.1, -0.04];
const HATCH_GLASS: [number, number, number] = [0, 0.11, -0.04];
/** The baked shade: a sheet just above the mat and the tape, the size of the tabletop (SHADE_AT and SHADE_SIZE in scripts/build_props.py) */
const TABLE_SHADE_URLS = ['./assets/models/props_desk_shade.webp'];
const TABLE_SHADE: { position: [number, number, number]; size: [number, number] } = {
  position: [-0.1, 0.0185, 0.225],
  size: [14.46, 8.13375],
};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;

/**
 * Downscales an embedded GLB texture on the fly to `maxPx` (without modifying the .glb file on disk)
 * and releases CPU backing data after GPU upload. Cuts desk_environment.glb VRAM from ~155MB down to ~28MB.
 */
const downscaledCache = new WeakMap<THREE.Texture, { cap: number; tex: THREE.Texture }>();

function fitEmbeddedTexture(
  tex: THREE.Texture | null | undefined,
  maxPx: number,
  gl: THREE.WebGLRenderer,
  disposables: THREE.Texture[],
): THREE.Texture | null {
  if (!tex) return null;
  const img = tex.image as (HTMLImageElement | ImageBitmap | HTMLCanvasElement) | null | undefined;
  if (!img) return tex;
  const w = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;
  if (!w || !h || Math.max(w, h) <= maxPx) return tex;

  const existing = downscaledCache.get(tex);
  if (existing && existing.cap === maxPx) return existing.tex;

  const scale = maxPx / Math.max(w, h);
  const rw = Math.max(1, Math.round(w * scale));
  const rh = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = rw;
  canvas.height = rh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return tex;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img as CanvasImageSource, 0, 0, rw, rh);

  const next = new THREE.Texture(canvas);
  next.wrapS = tex.wrapS;
  next.wrapT = tex.wrapT;
  next.repeat.copy(tex.repeat);
  next.offset.copy(tex.offset);
  next.flipY = tex.flipY;
  next.colorSpace = tex.colorSpace;
  next.anisotropy = maxPx <= 512 ? 2 : 4;
  next.needsUpdate = true;
  gl.initTexture(next);
  // Release both temporary canvas & original oversized GPU upload
  next.image = null;
  canvas.width = 0;
  canvas.height = 0;
  tex.dispose();
  downscaledCache.set(tex, { cap: maxPx, tex: next });
  disposables.push(next);
  return next;
}

/** The wood was varnished once: satin still in 'clean', in 'gritty' dull, and dark with handling */
function neglectedWood(
  mesh: THREE.Mesh,
  style: VisualStyle,
  maxPx: number,
  gl: THREE.WebGLRenderer,
  disposables: THREE.Texture[],
): THREE.MeshStandardMaterial {
  const { map, normalMap } = mesh.material as THREE.MeshStandardMaterial;
  const gritty = style === 'gritty';
  return new THREE.MeshStandardMaterial({
    map: fitEmbeddedTexture(map, maxPx, gl, disposables),
    normalMap: fitEmbeddedTexture(normalMap, Math.min(maxPx, 1024), gl, disposables),
    color: gritty ? '#8d8078' : '#c8b9a6',
    metalness: 0,
    roughness: gritty ? 0.84 : 0.58,
    envMapIntensity: gritty ? 0.4 : 0.55,
  });
}

/** Red is always there; green belongs to the RO gauge and blue to the FS gauge, which the first lessons leave out */
function tableShade(alphaMap: THREE.Texture) {
  const standing = { value: new THREE.Vector3(1, 1, 1) };
  const material = new THREE.MeshBasicMaterial({ color: '#040201', alphaMap, transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.standing = standing;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 standing;\nvoid main() {')
      .replace(
        '#include <alphamap_fragment>',
        `vec3 light = 1.0 - texture2D(alphaMap, vAlphaMapUv).rgb * standing;
        diffuseColor.a *= 1.0 - light.r * light.g * light.b;`,
      );
  };
  return { material, standing: standing.value };
}

const QUOTA_LIT = 1.1;

/** Cut glass over a small bulb, as on old switchboards: a facet shines when it faces the player and is dark at the rim */
function quotaGlass(): THREE.MeshStandardMaterial {
  const glass = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0, envMapIntensity: 0.7, flatShading: true });
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      'totalEmissiveRadiance *= 0.06 + 1.1 * pow(clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.2);',
    );
  };
  return glass;
}

/** The table's fittings were polished brass once */
function wornSteel(
  mesh: THREE.Mesh,
  style: VisualStyle,
  maxPx: number,
  gl: THREE.WebGLRenderer,
  disposables: THREE.Texture[],
): THREE.MeshStandardMaterial {
  const { normalMap, roughnessMap } = mesh.material as THREE.MeshStandardMaterial;
  return new THREE.MeshStandardMaterial({
    color: style === 'gritty' ? '#6a655c' : '#807a6f',
    metalness: 0.7,
    roughness: style === 'gritty' ? 0.55 : 0.42,
    envMapIntensity: 0.7,
    normalMap: fitEmbeddedTexture(normalMap, Math.min(maxPx, 512), gl, disposables),
    roughnessMap: fitEmbeddedTexture(roughnessMap, Math.min(maxPx, 512), gl, disposables),
  });
}

export interface DeskEnvironmentProps {
  country: CountryId;
  /** Optional override for the tabletop map (e.g., `'ekon_land'` in Random Mode) */
  mapId?: DeskMapId;
  lang?: LanguageMode;
  hideUnitLamp?: boolean;
  /** Gauges on the table; all three unless given */
  visibleStats?: readonly StatKey[];
  lampOn: boolean;
  onPull?: () => void;
  refundLamp?: number | null;
  /** The turn is being settled: no actions, no lamps */
  leverDown?: boolean;
  minionPlaysLeft: number;
  policyPlaysLeft: number;
  stagedPolicyCards?: StagedPolicyCard[];
  turnPlayerStatCons?: Stats;
  turnPlayerStatGains?: Stats;
  undoSelecting?: boolean;
  cameraMode?: ManualCameraView;
  canToggleCamera?: boolean;
  onToggleCameraMode?: () => void;
  playerHqHit?: PlayerHqHitTrigger | null;
  projectedTurnEndNetDamage?: Stats;
}

/** Red light spilling from the ring of the hatch: strongest beside the ring, gone before the edge of the plate */
function hatchGlow(): THREE.BufferGeometry {
  const glow = new THREE.RingGeometry(0.34, 0.86, 48, 10);
  const { position } = glow.attributes;
  const tint = new Float32Array(position.count * 4).fill(1);
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getY(i));
    tint[i * 4 + 3] =
      THREE.MathUtils.smoothstep(r, 0.34, 0.44) * Math.exp(-5.5 * Math.max(0, r - 0.44)) * (1 - THREE.MathUtils.smoothstep(r, 0.6, 0.86));
  }
  glow.setAttribute('color', new THREE.BufferAttribute(tint, 4));
  return glow;
}

/**
 * The player's own headquarters: a hatch in a cast plate at the near edge of the map (`hq_*` in scripts/props_desk.py).
 * The plate jolts when it is hit, its glass keeps a slow pulse, and the ring warns of damage waiting at the end of the turn.
 */
const PlayerHQCrest3D: React.FC<{
  hitTrigger?: PlayerHqHitTrigger | null;
  totalIncomingDanger: number;
}> = ({ hitTrigger, totalIncomingDanger }) => {
  const { material, part } = useDeskProps('desk');
  const crestGroupRef = useRef<THREE.Group>(null);
  const hitRingRef = useRef<THREE.Mesh>(null);
  const hitRingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const emblemMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const shockwaveRingRef = useRef<THREE.Mesh>(null);
  const glow = useMemo(hatchGlow, []);
  const hitTimer = useRef(0);

  useEffect(() => () => glow.dispose(), [glow]);

  useEffect(() => {
    if (hitTrigger && hitTrigger.nonce > 0) {
      hitTimer.current = 0.48;
    }
  }, [hitTrigger]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    if (hitTimer.current > 0) {
      hitTimer.current = Math.max(0, hitTimer.current - dt);
    }

    const hitWave = hitTimer.current > 0 ? Math.sin((hitTimer.current / 0.48) * Math.PI) : 0;
    const hitProg = hitTimer.current > 0 ? 1 - hitTimer.current / 0.48 : 0;

    if (crestGroupRef.current) {
      crestGroupRef.current.position.y = ANCHOR_POSITIONS.playerHq[1] - hitWave * 0.032;
      crestGroupRef.current.position.x =
        ANCHOR_POSITIONS.playerHq[0] + Math.sin(t * 78) * hitWave * 0.045;
    }

    if (hitRingMatRef.current) {
      const dangerPulse = totalIncomingDanger > 0 ? 0.4 + 0.35 * Math.sin(t * 4.5) : 0.06;
      hitRingMatRef.current.emissive.set(hitWave > 0.05 ? '#FF3B2F' : '#D9533F');
      hitRingMatRef.current.emissiveIntensity =
        hitWave > 0.05 ? 2.0 + hitWave * 3.8 : dangerPulse;
    }
    if (hitRingRef.current) {
      const sc = hitWave > 0.05 ? 1.0 + hitWave * 0.14 : 1.0;
      hitRingRef.current.scale.set(sc, 1.0, sc);
    }
    if (emblemMatRef.current) {
      emblemMatRef.current.emissive.set(hitWave > 0.05 ? '#FF5E4A' : '#E5B454');
      emblemMatRef.current.emissiveIntensity =
        hitWave > 0.05 ? 2.2 : 0.35 + Math.sin(t * 2.2) * 0.1;
    }

    if (shockwaveRingRef.current) {
      const mat = shockwaveRingRef.current.material as THREE.MeshBasicMaterial;
      if (hitTimer.current > 0) {
        shockwaveRingRef.current.visible = true;
        shockwaveRingRef.current.scale.setScalar(0.65 + hitProg * 1.55);
        mat.color.set('#FF4A3D');
        mat.opacity = (1 - hitProg) * 0.92;
      } else if (totalIncomingDanger > 0) {
        shockwaveRingRef.current.visible = true;
        const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
        shockwaveRingRef.current.scale.setScalar(0.95 + pulse * 0.08);
        mat.color.set('#D9382C');
        mat.opacity = 0.24 + pulse * 0.22;
      } else {
        shockwaveRingRef.current.visible = false;
      }
    }
  });

  return (
    <group ref={crestGroupRef} position={ANCHOR_POSITIONS.playerHq}>
      <mesh geometry={part('hq_plate')} material={material} castShadow receiveShadow raycast={NOOP_RAYCAST} />
      <mesh ref={hitRingRef} geometry={part('hq_hit_ring')} position={HATCH_RING} raycast={NOOP_RAYCAST}>
        <meshStandardMaterial ref={hitRingMatRef} color="#4a1410" emissive="#D9533F" emissiveIntensity={0.06} roughness={0.36} />
      </mesh>
      <mesh geometry={part('hq_emblem_core')} position={HATCH_GLASS} raycast={NOOP_RAYCAST}>
        <meshStandardMaterial ref={emblemMatRef} color="#6d4c1e" emissive="#E5B454" emissiveIntensity={0.35} roughness={0.3} />
      </mesh>

      {/* Shockwave of a hit, and a slow warning light while damage is waiting */}
      <mesh
        ref={shockwaveRingRef}
        geometry={glow}
        position={[0, 0.16, -0.04]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        renderOrder={5}
        raycast={NOOP_RAYCAST}
      >
        <meshBasicMaterial vertexColors transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
};

/**
 * Filters out the legacy adding machine triangles occupying the Shredder footprint `[4.65..6.45] x [-0.62..0.98]`
 * from the GitHub gritty `props_desk.glb` clutter mesh so the 3D Card Shredder never clips into it.
 */
function filterClutterForShredder(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = source.getAttribute('position');
  const idx = source.getIndex();
  if (!pos || !idx) return source;
  const arr = idx.array;
  const kept: number[] = [];
  for (let i = 0; i < arr.length; i += 3) {
    const a = arr[i];
    const b = arr[i + 1];
    const c = arr[i + 2];
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    if (cx >= 4.65 && cx <= 6.45 && cz >= -0.62 && cz <= 0.98) continue;
    kept.push(a, b, c);
  }
  const trimmed = source.clone();
  trimmed.setIndex(kept);
  return trimmed;
}

/**
 * Everything that has been left lying on the table, as one mesh. It casts no live shadow; the shade it throws is baked
 * into a picture of the tabletop, together with the grime of light missing around everything else that stands there.
 */
const DeskClutter: React.FC<{ hideUnitLamp: boolean; ro: boolean; fs: boolean }> = ({ hideUnitLamp, ro, fs }) => {
  const visualStyle = useTableVisualStyle();
  const { material, part } = useDeskProps('desk');
  const rawClutter = part('clutter');
  const clutterGeom = useMemo(
    () => (visualStyle === 'gritty' ? filterClutterForShredder(rawClutter) : rawClutter),
    [rawClutter, visualStyle],
  );
  useEffect(() => {
    if (clutterGeom !== rawClutter) {
      return () => clutterGeom.dispose();
    }
  }, [clutterGeom, rawClutter]);
  const [shadeMap] = usePictures(TABLE_SHADE_URLS);
  const shade = useMemo(() => tableShade(shadeMap), [shadeMap]);
  shade.standing.set(1, Number(ro), Number(fs));
  useEffect(() => () => shade.material.dispose(), [shade]);
  return (
    <group>
      <mesh geometry={clutterGeom} material={material} receiveShadow raycast={NOOP_RAYCAST} />
      {!hideUnitLamp && <mesh geometry={part('unit_socket')} material={material} receiveShadow raycast={NOOP_RAYCAST} />}
      <mesh position={TABLE_SHADE.position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2} material={shade.material} raycast={NOOP_RAYCAST}>
        <planeGeometry args={TABLE_SHADE.size} />
      </mesh>
    </group>
  );
};

const LEDGER_FONT_SONGTI = '"Songti SC", "STSong", "Noto Serif SC", "Kaiti SC", Georgia, serif';
const LEDGER_FONT_KAITI = '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", Georgia, serif';
const LEDGER_FONT_TIMES = '"Times New Roman", Georgia, serif';
const LEDGER_FONT_CONDENSED =
  '"Avenir Next Condensed", "DIN Condensed", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';

function fitLedgerFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startPx: number,
  minPx: number,
  font: string,
  weight = 'bold',
): number {
  let px = startPx;
  ctx.font = `${weight} ${px}px ${font}`;
  while (px > minPx && ctx.measureText(text).width > maxWidth) {
    px -= 0.5;
    ctx.font = `${weight} ${px}px ${font}`;
  }
  return px;
}

function wrapLedgerLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const parts = text.split(' · ');
  if (parts.length <= 1) return [text];
  const lines: string[] = [];
  let current = '';
  for (const part of parts) {
    const cand = current ? `${current} · ${part}` : part;
    if (current && ctx.measureText(cand).width > maxWidth) {
      lines.push(current);
      current = part;
    } else {
      current = cand;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildParchmentLedgerTexture(
  lang: LanguageMode,
  stagedPolicyCards: StagedPolicyCard[],
  turnPlayerStatCons: Stats | undefined,
  turnPlayerStatGains: Stats | undefined,
  undoSelecting: boolean,
  style: VisualStyle,
): THREE.CanvasTexture {
  // Exact aspect match to slim vertical strip (1.12 / 3.84 ≈ 0.2916) so typography never squishes!
  const W = 512;
  const H = 1756;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const isEn = lang === 'en';

    // 1. Slate beneath the settlement ledger
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.48, 90, W * 0.5, H * 0.5, H * 0.68);
    bg.addColorStop(0, '#3b3a35');
    bg.addColorStop(0.55, '#34322e');
    bg.addColorStop(0.85, '#2a2725');
    bg.addColorStop(1, '#1f1c1b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Wiped, but never clean: chalk dust smeared around
    if (style === 'gritty') {
      let seed = 7331;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0xffffffff;
      };
      for (let i = 0; i < 42; i++) {
        const bx = rand() * W;
        const by = rand() * H;
        const br = 18 + rand() * 34;
        const g = ctx.createRadialGradient(bx, by, 2, bx, by, br);
        g.addColorStop(0, i % 3 === 0 ? 'rgba(150, 132, 112, 0.05)' : 'rgba(196, 184, 162, 0.055)');
        g.addColorStop(1, 'rgba(150, 132, 112, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Crisp double-line central-bank archival ledger border & undo highlight
    ctx.strokeStyle = undoSelecting ? '#d08a3c' : '#8d8370';
    ctx.lineWidth = undoSelecting ? 7 : 5;
    ctx.strokeRect(18, 22, W - 36, H - 44);
    ctx.strokeStyle = undoSelecting ? 'rgba(182, 132, 46, 0.85)' : 'rgba(200, 188, 164, 0.30)';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 34, W - 60, H - 68);

    // Subtle archival vertical margin rules & faint horizontal accounting lines
    const bodyTop = 204;
    const footTop = H - 224;
    ctx.strokeStyle = 'rgba(196, 87, 74, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(46, bodyTop);
    ctx.lineTo(46, footTop - 8);
    ctx.moveTo(52, bodyTop);
    ctx.lineTo(52, footTop - 8);
    ctx.moveTo(W - 46, bodyTop);
    ctx.lineTo(W - 46, footTop - 8);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(200, 188, 164, 0.09)';
    ctx.lineWidth = 1.2;
    for (let y = bodyTop + 44; y <= footTop - 28; y += 58) {
      ctx.beginPath();
      ctx.moveTo(46, y);
      ctx.lineTo(W - 46, y);
      ctx.stroke();
    }

    // 3. Compact Top Header Plaque ("公文结算台 / TURN LEDGER") clear of corner paperweights
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ded6c2';
    if (isEn) {
      fitLedgerFont(ctx, 'TURN LEDGER', W - 136, 38, 22, LEDGER_FONT_CONDENSED);
      ctx.fillText('TURN LEDGER', W * 0.5, 92);
      ctx.fillStyle = '#9c917b';
      fitLedgerFont(ctx, 'SHORT-TERM DECREES', W - 120, 18, 12, LEDGER_FONT_CONDENSED);
      ctx.fillText('SHORT-TERM DECREES', W * 0.5, 138);
    } else {
      ctx.font = `bold 44px ${LEDGER_FONT_SONGTI}`;
      ctx.fillText('公 文 结 算 台', W * 0.5, 92);
      ctx.fillStyle = '#9c917b';
      fitLedgerFont(ctx, 'TURN LEDGER', W - 120, 19, 13, LEDGER_FONT_CONDENSED);
      ctx.fillText('TURN LEDGER', W * 0.5, 140);
    }

    // Header bronze double divider with center diamond
    ctx.strokeStyle = '#8d8370';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(46, 178);
    ctx.lineTo(W * 0.5 - 16, 178);
    ctx.moveTo(W * 0.5 + 16, 178);
    ctx.lineTo(W - 46, 178);
    ctx.stroke();
    ctx.fillStyle = '#c4574a';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 169);
    ctx.lineTo(W * 0.5 + 9, 178);
    ctx.lineTo(W * 0.5, 187);
    ctx.lineTo(W * 0.5 - 9, 178);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 4. Center Vertical-Strip Watermark / Chronological Guidance
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (stagedPolicyCards.length === 0) {
      ctx.strokeStyle = 'rgba(200, 188, 164, 0.24)';
      ctx.lineWidth = 2;
      ctx.setLineDash([11, 9]);
      ctx.strokeRect(66, 356, W - 132, 980);
      ctx.setLineDash([]);

      const boxInnerW = W - 156;
      ctx.fillStyle = 'rgba(222, 214, 194, 0.66)';
      if (isEn) {
        fitLedgerFont(ctx, 'POLICY STACK', boxInnerW, 27, 18, LEDGER_FONT_CONDENSED);
        ctx.fillText('POLICY STACK', W * 0.5, 742);
        ctx.fillStyle = 'rgba(200, 188, 164, 0.56)';
        const emptyLines = ['Enacted decrees stack', 'top-to-bottom in', 'play order'];
        let subFz = 20;
        for (const l of emptyLines) {
          subFz = Math.min(subFz, fitLedgerFont(ctx, l, boxInnerW, 20, 13, LEDGER_FONT_CONDENSED, '600'));
        }
        ctx.font = `600 ${subFz}px ${LEDGER_FONT_CONDENSED}`;
        emptyLines.forEach((l, i) => ctx.fillText(l, W * 0.5, 804 + i * 34));
      } else {
        ctx.font = `bold 32px ${LEDGER_FONT_KAITI}`;
        ctx.fillText('短期政策暂存', W * 0.5, 742);
        ctx.font = `600 23px ${LEDGER_FONT_KAITI}`;
        ctx.fillStyle = 'rgba(200, 188, 164, 0.56)';
        ctx.fillText('本回合政策公文', W * 0.5, 806);
        ctx.fillText('按出牌顺序自上而下', W * 0.5, 844);
        ctx.fillText('盖章暂存于此', W * 0.5, 882);
      }
    } else if (undoSelecting) {
      ctx.fillStyle = 'rgba(196, 60, 48, 0.16)';
      ctx.fillRect(38, 194, W - 76, footTop - 202);
      ctx.fillStyle = '#e0705f';
      const undoText = isEn ? 'CLICK TO CASCADE UNDO' : '点击公文 · 级联撤回后续';
      fitLedgerFont(
        ctx,
        undoText,
        W - 112,
        isEn ? 20 : 22,
        14,
        isEn ? LEDGER_FONT_CONDENSED : LEDGER_FONT_SONGTI,
      );
      ctx.fillText(undoText, W * 0.5, footTop - 28);
    }
    ctx.restore();

    // 5. Bottom Live Settlement Tally Strip
    ctx.save();
    ctx.fillStyle = 'rgba(200, 188, 164, 0.06)';
    ctx.fillRect(36, footTop, W - 72, H - footTop - 36);
    ctx.strokeStyle = '#8d8370';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(36, footTop);
    ctx.lineTo(W - 36, footTop);
    ctx.stroke();

    // Aggregate tallies from staged policies + turn player stat deltas
    let totalDamage = 0;
    let totalPDelta = 0;
    const netStats: Stats = { CT: 0, FS: 0, RO: 0 };
    let hasStagedDeltas = false;
    for (const card of stagedPolicyCards) {
      if (typeof card.damageDealt === 'number') totalDamage += card.damageDealt;
      if (typeof card.pDelta === 'number') totalPDelta += card.pDelta;
      if (card.statDeltas) {
        hasStagedDeltas = true;
        netStats.CT += card.statDeltas.CT ?? 0;
        netStats.FS += card.statDeltas.FS ?? 0;
        netStats.RO += card.statDeltas.RO ?? 0;
      }
    }
    if (!hasStagedDeltas && (turnPlayerStatCons || turnPlayerStatGains)) {
      netStats.CT = (turnPlayerStatGains?.CT ?? 0) + (turnPlayerStatCons?.CT ?? 0);
      netStats.FS = (turnPlayerStatGains?.FS ?? 0) + (turnPlayerStatCons?.FS ?? 0);
      netStats.RO = (turnPlayerStatGains?.RO ?? 0) + (turnPlayerStatCons?.RO ?? 0);
    }

    const footSafeW = W - 116;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ded6c2';
    const enactedText = isEn
      ? `ENACTED: ${stagedPolicyCards.length}`
      : `已签发：${stagedPolicyCards.length} 项公文`;
    fitLedgerFont(
      ctx,
      enactedText,
      footSafeW,
      isEn ? 24 : 27,
      16,
      isEn ? LEDGER_FONT_CONDENSED : LEDGER_FONT_SONGTI,
    );
    ctx.fillText(enactedText, W * 0.5, footTop + 36);

    const statParts: string[] = [];
    (['CT', 'FS', 'RO'] as const).forEach((k) => {
      if (netStats[k] !== 0) {
        statParts.push(`${k} ${netStats[k] > 0 ? '+' : ''}${netStats[k]}`);
      }
    });
    const combatParts: string[] = [];
    if (totalDamage > 0) {
      combatParts.push(isEn ? `DMG ${totalDamage}` : `打击 ${totalDamage}`);
    }
    if (totalPDelta !== 0) {
      combatParts.push(`P ${totalPDelta > 0 ? '+' : ''}${totalPDelta}`);
    }
    const line2 =
      [...statParts, ...combatParts].join(' · ') ||
      (isEn ? 'Awaiting decrees' : '待签发短期政策');

    const line2Font = isEn ? LEDGER_FONT_CONDENSED : LEDGER_FONT_TIMES;
    let line2Fz = isEn ? 20 : 21;
    ctx.font = `bold ${line2Fz}px ${line2Font}`;
    let line2Rows = wrapLedgerLine(ctx, line2, footSafeW);
    if (line2Rows.length > 2) {
      line2Fz = 16;
      ctx.font = `bold ${line2Fz}px ${line2Font}`;
      line2Rows = wrapLedgerLine(ctx, line2, footSafeW);
    }
    line2Rows.forEach((row) => {
      line2Fz = Math.min(line2Fz, fitLedgerFont(ctx, row, footSafeW, line2Fz, 14, line2Font));
    });
    ctx.font = `bold ${line2Fz}px ${line2Font}`;
    ctx.fillStyle =
      totalPDelta < 0 || totalDamage > 0
        ? '#e0705f'
        : statParts.length > 0
          ? '#a9c48c'
          : '#a59a84';
    if (line2Rows.length <= 1) {
      ctx.fillText(line2, W * 0.5, footTop + 92);
    } else {
      ctx.fillText(line2Rows[0], W * 0.5, footTop + 78);
      ctx.fillText(line2Rows.slice(1).join(' · '), W * 0.5, footTop + 106);
    }

    const footSub = isEn ? 'Clears on End Turn' : '回合末统一清算';
    fitLedgerFont(
      ctx,
      footSub,
      footSafeW,
      isEn ? 17 : 19,
      12,
      isEn ? LEDGER_FONT_CONDENSED : LEDGER_FONT_KAITI,
      '600',
    );
    ctx.fillStyle = '#8d8370';
    ctx.fillText(footSub, W * 0.5, footTop + 148);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** The slate the turn is settled on. Four nuts among the clutter hold its corners down. */
const ParchmentSettlementLedger3D: React.FC<{
  lang: LanguageMode;
  stagedPolicyCards: StagedPolicyCard[];
  turnPlayerStatCons?: Stats;
  turnPlayerStatGains?: Stats;
  undoSelecting: boolean;
}> = ({ lang, stagedPolicyCards, turnPlayerStatCons, turnPlayerStatGains, undoSelecting }) => {
  const sheetGeo = useMemo(() => {
    const { width, depth } = PARCHMENT_LEDGER_BOUNDS;
    const geo = new THREE.PlaneGeometry(width, depth, 18, 36);
    geo.rotateX(-Math.PI / 2);

    // Subtle organic paper wave + corner curls pinned down softly at the corners
    const pos = geo.getAttribute('position');
    const hw = width * 0.5;
    const hd = depth * 0.5;
    const pinX = hw - 0.095;
    const pinZ = hd - 0.105;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = x / hw; // [-1..1]
      const nz = z / hd; // [-1..1]
      const edgeX = Math.max(0, Math.abs(nx) - 0.84) / 0.16;
      const edgeZ = Math.max(0, Math.abs(nz) - 0.86) / 0.14;
      const cornerPin = Math.exp(-((Math.abs(x) - pinX) ** 2 + (Math.abs(z) - pinZ) ** 2) * 34);
      const curl = (edgeX * edgeX * 0.0065 + edgeZ * edgeZ * 0.009) * (1 - cornerPin * 0.85);
      const ripple = Math.sin(z * 2.1 + x * 1.4) * 0.0014 * (1 - cornerPin);
      pos.setY(i, Math.max(0, curl + ripple));
    }
    geo.computeVertexNormals();

    return geo;
  }, []);

  const ledgerKey = useMemo(
    () =>
      `${lang}|${undoSelecting ? 1 : 0}|${stagedPolicyCards
        .map((c) => `${c.playId}:${c.damageDealt ?? 0}:${c.pDelta ?? 0}`)
        .join(',')}|${turnPlayerStatCons?.CT ?? 0},${turnPlayerStatCons?.FS ?? 0},${turnPlayerStatCons?.RO ?? 0}|${turnPlayerStatGains?.CT ?? 0},${turnPlayerStatGains?.FS ?? 0},${turnPlayerStatGains?.RO ?? 0}`,
    [lang, undoSelecting, stagedPolicyCards, turnPlayerStatCons, turnPlayerStatGains],
  );

  const visualStyle = useTableVisualStyle();
  const ledgerTex = useMemo(
    () =>
      buildParchmentLedgerTexture(
        lang,
        stagedPolicyCards,
        turnPlayerStatCons,
        turnPlayerStatGains,
        undoSelecting,
        visualStyle,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ledgerKey, visualStyle],
  );

  useEffect(() => {
    return () => {
      ledgerTex.dispose();
    };
  }, [ledgerTex]);

  useEffect(() => {
    return () => {
      sheetGeo.dispose();
    };
  }, [sheetGeo]);

  return (
    <group
      position={[
        PARCHMENT_LEDGER_BOUNDS.centerX,
        PARCHMENT_LEDGER_BOUNDS.y,
        PARCHMENT_LEDGER_BOUNDS.centerZ,
      ]}
    >
      <mesh geometry={sheetGeo} castShadow={false} receiveShadow={false} raycast={NOOP_RAYCAST}>
        <meshStandardMaterial
          map={ledgerTex}
          color="#FFFFFF"
          roughness={0.89}
          metalness={0.02}
          envMapIntensity={0.18}
        />
      </mesh>
    </group>
  );
};

/**
 * The table and what stands on it, apart from the gauges, the clock and the cards:
 * - `desk_environment.glb`: tabletop, legs, map and the four lamps that count the plays left this turn
 * - `props_desk.*`: lamp, bank plate and clutter
 * - Clicking the bare edge of the table switches between the overview and the view from above
 */
export const DeskEnvironment: React.FC<DeskEnvironmentProps> = ({
  country,
  mapId,
  lang = 'bilingual',
  hideUnitLamp = false,
  visibleStats,
  lampOn, onPull,
  refundLamp,
  leverDown = false,
  minionPlaysLeft,
  policyPlaysLeft,
  stagedPolicyCards = [],
  turnPlayerStatCons,
  turnPlayerStatGains,
  undoSelecting = false,
  cameraMode = 'overview',
  canToggleCamera = true,
  onToggleCameraMode,
  playerHqHit = null,
  projectedTurnEndNetDamage,
}) => {
  const gl = useThree((s) => s.gl);
  const visualStyle = useTableVisualStyle();
  const maxTexPx = useTableMaxTexturePx();
  const deskGltf = useGLTF('./assets/models/desk_environment.glb');
  const activeMapId: DeskMapId = mapId ?? country;
  const mapTex = useMemo(() => createCountryMap(activeMapId), [activeMapId]);
  useEffect(() => () => mapTex.dispose(), [mapTex]);

  const deskScene = useMemo(() => deskGltf.scene.clone(true), [deskGltf.scene]);
  const isEdgeHoveredRef = useRef(false);
  const quotaLampsRef = useRef<{
    minion: THREE.MeshStandardMaterial | null;
    policies: Array<THREE.MeshStandardMaterial | null>;
  }>({ minion: null, policies: [null, null, null] });

  useLayoutEffect(() => {
    mapTex.flipY = false;
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = maxTexPx <= 512 ? 2 : 4;
    mapTex.needsUpdate = true;

    const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const createdMaterials: THREE.Material[] = [];
    const createdTextures: THREE.Texture[] = [];

    const assignMeshMaterial = (mesh: THREE.Mesh, nextMat: THREE.Material) => {
      if (!originalMaterials.has(mesh)) {
        originalMaterials.set(mesh, mesh.material);
      }
      createdMaterials.push(nextMat);
      mesh.material = nextMat;
    };

    deskScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      // Its shade on the table is baked (DeskClutter), and four flat hitboxes stand in for its edge
      obj.raycast = NOOP_RAYCAST;
      obj.castShadow = false;
      obj.receiveShadow = true;
      const lamp = /^quota_lamp_(?:minion|policy_(\d))$/.exec(obj.name);
      if (lamp) {
        const glass = quotaGlass();
        assignMeshMaterial(obj, glass);
        if (lamp[1]) quotaLampsRef.current.policies[Number(lamp[1]) - 1] = glass;
        else quotaLampsRef.current.minion = glass;
      } else if (obj.name === 'argentina_map_mesh') {
        assignMeshMaterial(obj, new THREE.MeshStandardMaterial({ map: mapTex, color: '#fbf9f3', roughness: 0.93, metalness: 0.01 }));
      } else if (obj.name === 'walnut_tabletop') {
        assignMeshMaterial(obj, neglectedWood(obj, visualStyle, maxTexPx, gl, createdTextures));
      } else if (obj.name === 'desk_plank_inlays' || obj.name === 'desk_brass_corner_plates') {
        assignMeshMaterial(obj, wornSteel(obj, visualStyle, maxTexPx, gl, createdTextures));
      } else {
        // Cap any other embedded GLB mesh textures too
        const mat = obj.material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.isMeshStandardMaterial) {
          if (mat.map) mat.map = fitEmbeddedTexture(mat.map, Math.min(maxTexPx, 512), gl, createdTextures);
          if (mat.normalMap) mat.normalMap = fitEmbeddedTexture(mat.normalMap, Math.min(maxTexPx, 512), gl, createdTextures);
          if (mat.roughnessMap) mat.roughnessMap = fitEmbeddedTexture(mat.roughnessMap, Math.min(maxTexPx, 512), gl, createdTextures);
        }
      }
    });

    return () => {
      quotaLampsRef.current.minion = null;
      quotaLampsRef.current.policies = [null, null, null];
      originalMaterials.forEach((origMat, mesh) => {
        mesh.material = origMat;
      });
      createdMaterials.forEach((mat) => mat.dispose());
    };
  }, [deskScene, mapTex, visualStyle, maxTexPx, gl]);

  useLayoutEffect(() => {
    const domes = new THREE.SphereGeometry(.07,14,8);
    domes.scale(1,.78,1);
    const restore: Array<() => void> = [];
    deskScene.traverse(node => {
      if (node instanceof THREE.Mesh && /^quota_lamp_(minion|policy_\d)$/.test(node.name)) {
        const original = node.geometry;
        node.geometry = domes;
        restore.push(()=>{node.geometry=original;});
      }
    });
    return () => {restore.forEach(fn=>fn());domes.dispose();};
  }, [deskScene]);

  useEffect(() => {
    const lamp = deskScene.getObjectByName('quota_lamp_minion');
    if (lamp) lamp.visible = !hideUnitLamp;
  }, [deskScene, hideUnitLamp]);

  // Drive the 4 centered brass action quota lamps (`quota_lamp_minion` + `quota_lamp_policy_1..3`)
  useEffect(() => {
    const mMat = quotaLampsRef.current.minion;
    if (mMat) {
      const active = !leverDown && minionPlaysLeft > 0;
      mMat.color.set(active ? '#0f2a44' : '#10151a');
      mMat.emissive.set(active ? '#3f97ff' : '#000000');
      mMat.emissiveIntensity = active ? QUOTA_LIT : 0;
    }
    quotaLampsRef.current.policies.forEach((pMat, idx) => {
      if (!pMat) return;
      const active = !leverDown && idx < policyPlaysLeft;
      pMat.color.set(active ? '#4a2206' : '#1a100b');
      pMat.emissive.set(active ? '#ff8a1e' : '#000000');
      pMat.emissiveIntensity = active ? QUOTA_LIT : 0;
    });
  }, [minionPlaysLeft, policyPlaysLeft, refundLamp, leverDown, mapTex]);

  const glow = useRef<THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>>(null);
  const relightAge = useRef(0);
  useLayoutEffect(() => { relightAge.current = 0; }, [refundLamp]);
  useFrame((_,dt) => {
    if (!refundLamp || !glow.current) return;
    const mat = quotaLampsRef.current.policies[refundLamp-1];
    if (!mat) return;
    relightAge.current += dt;
    const t = Math.min(1,relightAge.current/.6);
    const pulse = THREE.MathUtils.smoothstep(t,0,.21)*(1-THREE.MathUtils.smoothstep(t,.25,1));
    mat.color.set('#4a2206');
    mat.emissive.set('#ff8a1e');
    mat.emissiveIntensity = QUOTA_LIT * t + 2.8 * pulse;
    glow.current.material.uniforms.strength.value = pulse;
  });

  const edgeHitboxResources = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    // material.visible = false skips WebGL draw calls entirely while keeping Raycaster hits active!
    const mat = new THREE.MeshBasicMaterial({
      visible: false,
      side: THREE.DoubleSide,
    });
    return { geo, mat };
  }, []);

  useEffect(() => {
    return () => {
      edgeHitboxResources.geo.dispose();
      edgeHitboxResources.mat.dispose();
      if (
        document.body.style.cursor === 'zoom-in' ||
        document.body.style.cursor === 'zoom-out'
      ) {
        document.body.style.cursor = 'auto';
      }
    };
  }, [edgeHitboxResources]);

  const edgeToggleActive = Boolean(canToggleCamera && onToggleCameraMode);

  useEffect(() => {
    if (!edgeToggleActive) {
      isEdgeHoveredRef.current = false;
      if (
        document.body.style.cursor === 'zoom-in' ||
        document.body.style.cursor === 'zoom-out'
      ) {
        document.body.style.cursor = 'auto';
      }
    } else if (isEdgeHoveredRef.current) {
      document.body.style.cursor = cameraMode === 'overview' ? 'zoom-in' : 'zoom-out';
    }
  }, [edgeToggleActive, cameraMode]);

  const handleEdgeClick = (e: ThreeEvent<MouseEvent>) => {
    if (!edgeToggleActive || !onToggleCameraMode) return;
    if (e.delta < 6) {
      onToggleCameraMode();
    }
  };

  const handleEdgePointerOver = () => {
    if (!edgeToggleActive) return;
    isEdgeHoveredRef.current = true;
    document.body.style.cursor = cameraMode === 'overview' ? 'zoom-in' : 'zoom-out';
  };

  const handleEdgePointerOut = () => {
    isEdgeHoveredRef.current = false;
    if (
      document.body.style.cursor === 'zoom-in' ||
      document.body.style.cursor === 'zoom-out'
    ) {
      document.body.style.cursor = 'auto';
    }
  };

  const totalIncomingDanger = projectedTurnEndNetDamage
    ? projectedTurnEndNetDamage.CT + projectedTurnEndNetDamage.FS + projectedTurnEndNetDamage.RO
    : 0;

  return (
    <group>
      <primitive object={deskScene} />
      {refundLamp && <mesh ref={glow} position={[-.2+.35*(refundLamp-1),.192,3.24]}
        rotation={[-Math.PI/2,0,0]} raycast={NOOP_RAYCAST} renderOrder={8}>
        <planeGeometry args={[.72,.72]} />
        <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending}
          uniforms={{strength:{value:0}}}
          vertexShader="varying vec2 v; void main(){ v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }"
          fragmentShader="varying vec2 v; uniform float strength; void main(){
            float a=pow(max(0.,1.-2.*length(v-.5)),2.4);
            gl_FragColor=vec4(1.,.58,.13,a*strength);
          }" />
      </mesh>}

      {/* 4 Flat Invisible Desk-Edge Hitbox Planes (8 tris total vs 39,992-tri GLB!) aligned cleanly outside slim parchment strip */}
      <group
        onClick={handleEdgeClick}
        onPointerOver={handleEdgePointerOver}
        onPointerOut={handleEdgePointerOut}
      >
        {(() => {
          const leftSplitX = -3.75;
          const rightSplitX =
            PARCHMENT_LEDGER_BOUNDS.centerX + PARCHMENT_LEDGER_BOUNDS.width * 0.5 + 0.08;
          const deskRightX = 7.13;
          const rightW = deskRightX - rightSplitX;
          const rightCenterX = (rightSplitX + deskRightX) * 0.5;
          const midW = rightSplitX - leftSplitX;
          const midCenterX = (leftSplitX + rightSplitX) * 0.5;
          return [
            // Left strip: X ∈ [-7.33, -3.75], Z ∈ [-3.83, 4.28]
            { key: 'edge-left', pos: [-5.54, 0.014, 0.225], scale: [3.58, 1, 8.11] },
            // Right outer strip (outside slim parchment strip): X ∈ [rightSplitX, 7.13], Z ∈ [-3.83, 4.28]
            { key: 'edge-right', pos: [rightCenterX, 0.014, 0.225], scale: [rightW, 1, 8.11] },
            // Front center strip: X ∈ [-3.75, rightSplitX], Z ∈ [3.15, 4.28]
            { key: 'edge-front', pos: [midCenterX, 0.014, 3.715], scale: [midW, 1, 1.13] },
            // Back center strip: X ∈ [-3.75, rightSplitX], Z ∈ [-3.83, -2.95]
            { key: 'edge-back', pos: [midCenterX, 0.014, -3.39], scale: [midW, 1, 0.88] },
          ] as const;
        })().map((strip) => (
          <mesh
            key={strip.key}
            position={[strip.pos[0], strip.pos[1], strip.pos[2]]}
            scale={[strip.scale[0], strip.scale[1], strip.scale[2]]}
            geometry={edgeHitboxResources.geo}
            material={edgeHitboxResources.mat}
            raycast={edgeToggleActive ? DEFAULT_MESH_RAYCAST : NOOP_RAYCAST}
          />
        ))}
      </group>

      <DeskClutter
        hideUnitLamp={hideUnitLamp}
        ro={!visibleStats || visibleStats.includes('RO')}
        fs={!visibleStats || visibleStats.includes('FS')}
      />

      <ParchmentSettlementLedger3D
        lang={lang}
        stagedPolicyCards={stagedPolicyCards}
        turnPlayerStatCons={turnPlayerStatCons}
        turnPlayerStatGains={turnPlayerStatGains}
        undoSelecting={undoSelecting}
      />

      <BankersLamp on={lampOn} onPull={onPull} />

      <PlayerHQCrest3D
        hitTrigger={playerHqHit}
        totalIncomingDanger={totalIncomingDanger}
      />
    </group>
  );
};

preloadDeskProps('desk');
preloadPictures(TABLE_SHADE_URLS, true);
